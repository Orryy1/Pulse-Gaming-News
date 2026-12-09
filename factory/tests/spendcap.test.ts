import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { createCodexLlm, isUsageLimit } from "../src/editorial/codex.ts";
import type { Llm } from "../src/editorial/llm.ts";
import {
  createMaxLlm,
  maxFailureKind,
  reviewerWhileCodexOut,
  type MaxReply,
  type MaxRequest,
} from "../src/editorial/maxplan.ts";
import {
  ALLOWANCE_WAIT_HOURS,
  AllowanceWaitError,
  allowanceMessage,
  allowanceRetryAt,
  apiFirst,
  isAllowanceWait,
  lacksAllowance,
  localAllowed,
  pace,
  paceLine,
  readSpend,
  rethrowIfWaiting,
  spendDirFor,
  spendReader,
  IN_FLIGHT_USD,
  isOutOfCredit,
  withSpendCap,
  type Spend,
} from "../src/editorial/spendcap.ts";
import { getEpisode } from "../src/episodes.ts";
import { loadConfig } from "../src/config.ts";
import type { Services } from "../src/pipeline.ts";
import { goodScript, testConfig, testDb, tmpDir } from "./helpers.ts";

const Answer = z.object({ title: z.string() });
const text = {
  system: "You rate things.",
  content: "Rate this.",
  schema: Answer,
  site: "doc.chapter",
};
const picture = [
  {
    type: "image" as const,
    source: {
      type: "base64" as const,
      media_type: "image/png" as const,
      data: "AAAA",
    },
  },
  { type: "text" as const, text: "what is this" },
];

function fake(title: string, fail?: Error) {
  const calls: Array<{ site?: string; tier?: string }> = [];
  const llm: Llm = {
    structured: async (o) => {
      calls.push({ site: o.site, tier: o.tier });
      if (fail) throw fail;
      return { title } as never;
    },
  };
  return { llm, calls };
}

// The owner's numbers on 5 Dec 2026: $200 a cycle from the 25th, $10 kept back, $144.96 spent since 25 Nov.
const NOW = new Date("2026-12-05T12:00:00Z");
const PACER = { cycleUsd: 200, reserveUsd: 10, renewDay: 25 };
const spend = (cycle: number, today: number): Spend => ({ cycle, today });
const cap = (
  s: Spend,
  extra: Partial<Parameters<typeof withSpendCap>[1]> = {},
) => {
  const api = fake("api");
  const local = fake("local");
  const llm = withSpendCap(api.llm, {
    ...PACER,
    spent: () => s,
    local: local.llm,
    now: () => NOW,
    ...extra,
  });
  return { api, local, llm };
};
const MSG = allowanceMessage(
  pace(spend(147.3, 2.34), NOW, PACER),
  "doc.chapter",
);

test("the pacer: what is left divided by the days left, today's spend not counted twice, a quiet day rolled forward", () => {
  const p = pace(spend(144.96, 0), NOW, PACER);
  assert.equal(p.budget, 190);
  assert.equal(p.daysLeft, 20);
  assert.equal(Math.round(p.allowance * 100) / 100, 2.25);
  assert.equal(p.open, true);
  assert.equal(p.cycleStart, "2026-11-25");
  assert.equal(p.renews, "2026-12-25");
  // Spending today does not shrink today's allowance; going past it closes the key until tomorrow.
  const spentToday = pace(spend(144.96 + 2.3, 2.3), NOW, PACER);
  assert.equal(Math.round(spentToday.allowance * 100) / 100, 2.25);
  assert.equal(spentToday.open, false);
  assert.equal(spentToday.reopens.toISOString(), "2026-12-06T00:00:00.000Z");
  // Nothing spent tomorrow: tomorrow's share is a little larger.
  const tomorrow = pace(
    spend(144.96, 0),
    new Date("2026-12-06T09:00:00Z"),
    PACER,
  );
  assert.ok(tomorrow.allowance > p.allowance);
  // The budget spent: closed until the cycle renews.
  const spent = pace(spend(191, 0), NOW, PACER);
  assert.equal(spent.open, false);
  assert.equal(spent.reopens.toISOString(), "2026-12-25T00:00:00.000Z");
  // Unreadable: closed (fail closed).
  assert.equal(pace(spend(Infinity, Infinity), NOW, PACER).open, false);
  assert.match(
    paceLine(p),
    /^API key: \$0\.00 spent today of \$2\.25 allowed; this cycle \(2026-11-25 to 2026-12-25\) \$144\.96 spent of \$190\.00, \$45\.04 left, 20 days to go\.$/,
  );
});

test("off: no pacer and no local-first, the key itself", () => {
  const api = fake("api");
  assert.equal(
    withSpendCap(api.llm, { cycleUsd: 0, spent: () => spend(1000, 1000) }),
    api.llm,
  );
  assert.equal(
    apiFirst(fake("max").llm, api.llm, { enabled: true }) !== undefined,
    true,
  );
  assert.equal(loadConfig().apiCycleUsd, 0);
  assert.equal(loadConfig().apiReserveUsd, 0);
});

test("allowance open: the strongest work goes to the key, simple work to the free fallback first", async () => {
  const { api, local, llm } = cap(spend(144.96, 0.5));
  assert.equal((await llm.structured({ ...text, tier: "top" })).title, "api");
  assert.equal(
    (await llm.structured({ ...text, tier: "mid", content: picture })).title,
    "api",
    "pictures never go local",
  );
  assert.equal((await llm.structured({ ...text, tier: "low" })).title, "local");
  assert.equal((await llm.structured({ ...text, tier: "mid" })).title, "local");
  assert.equal(api.calls.length, 2);
  assert.equal(local.calls.length, 2);
});

test("allowance open: simple work the free fallback fails uses the key as its last resort", async () => {
  const api = fake("api");
  const llm = withSpendCap(api.llm, {
    ...PACER,
    spent: () => spend(144.96, 0),
    local: fake("x", new Error("busy")).llm,
    now: () => NOW,
  });
  assert.equal((await llm.structured({ ...text, tier: "low" })).title, "api");
});

test("allowance used up: nothing reaches the key, simple work goes local, the strongest work waits", async () => {
  const seen: string[] = [];
  const { api, local, llm } = cap(spend(147.3, 2.34), {
    onCapped: (p) => seen.push(p.reopens.toISOString()),
  });
  assert.equal((await llm.structured({ ...text, tier: "low" })).title, "local");
  for (const o of [
    { ...text, tier: "top" as const },
    { ...text },
    { ...text, tier: "mid" as const, content: picture },
  ])
    await assert.rejects(
      llm.structured(o),
      (err: Error) =>
        err instanceof AllowanceWaitError && lacksAllowance(err.message),
    );
  assert.equal(api.calls.length, 0);
  assert.equal(local.calls.length, 1);
  assert.equal(seen[0], "2026-12-06T00:00:00.000Z");
  assert.equal(llm.capped?.(), true);
});

test("allowance used up: a failed local answer waits, never the key", async () => {
  const api = fake("api");
  const llm = withSpendCap(api.llm, {
    ...PACER,
    spent: () => spend(147.3, 2.34),
    local: fake("x", new Error("down")).llm,
    now: () => NOW,
  });
  await assert.rejects(
    llm.structured({ ...text, tier: "low" }),
    AllowanceWaitError,
  );
  assert.equal(api.calls.length, 0);
});

test("with the pacer off, local-first still sends simple work local while Max and Codex are both out", async () => {
  const api = fake("api");
  const local = fake("local");
  let out = true;
  const llm = withSpendCap(api.llm, {
    cycleUsd: 0,
    spent: () => spend(0, 0),
    local: local.llm,
    localFirst: () => out,
  });
  assert.equal((await llm.structured({ ...text, tier: "low" })).title, "local");
  assert.equal((await llm.structured({ ...text, tier: "top" })).title, "api");
  out = false;
  assert.equal((await llm.structured({ ...text, tier: "low" })).title, "api");
});

test("the tiers the free fallback may take", () => {
  assert.equal(localAllowed("low", false), true);
  assert.equal(localAllowed("low", true), true);
  assert.equal(localAllowed("mid", false), true);
  assert.equal(localAllowed("mid", true), false);
  assert.equal(localAllowed("top", false), false);
  assert.equal(localAllowed(undefined, false), false);
});

test("the wait message: read back, not a usage limit or a Max refusal, retried hourly until the allowance reopens", () => {
  assert.match(
    MSG,
    /^waiting for allowance until 2026-12-06T00:00:00\.000Z: the API key has spent \$2\.34 of today's \$2\.\d\d allowance \(cycle: \$147\.30 of \$190\.00, 20 days left\) \(API_CYCLE_USD\)/,
  );
  assert.equal(lacksAllowance(MSG), true);
  assert.equal(lacksAllowance(`script failed: ${MSG}`), true);
  assert.equal(lacksAllowance("codex circuit open until x (y)"), false);
  assert.equal(isAllowanceWait(new AllowanceWaitError(MSG)), true);
  assert.throws(
    () => rethrowIfWaiting(new AllowanceWaitError(MSG)),
    AllowanceWaitError,
  );
  rethrowIfWaiting(new Error("boom"));
  // Codex's router would otherwise move the call to its emergency fallback (top tier going local).
  assert.equal(isUsageLimit(new Error(MSG)), false);
  assert.equal(maxFailureKind(MSG), undefined);
  assert.equal(
    allowanceRetryAt(MSG, NOW).toISOString(),
    "2026-12-05T13:00:00.000Z",
  );
  assert.equal(
    allowanceRetryAt(MSG, NOW, 4).toISOString(),
    "2026-12-05T16:00:00.000Z",
  );
  assert.equal(
    allowanceRetryAt(MSG, new Date("2026-12-05T23:30:00Z")).toISOString(),
    "2026-12-06T00:01:00.000Z",
  );
  assert.match(
    allowanceMessage(pace(spend(191, 0), NOW, PACER)),
    /spent \$191\.00 of this cycle's \$190\.00; it reopens 2026-12-25/,
  );
  assert.match(
    allowanceMessage(pace(spend(Infinity, Infinity), NOW, PACER)),
    /could not be read, so it counts as spent/,
  );
});

test("the spend: this cycle and today from the usage logs, sandboxes in, other cycles, Gemini and free lines out", async () => {
  const dir = await tmpDir();
  const usage = path.join(dir, "usage");
  fs.mkdirSync(usage, { recursive: true });
  const line = (o: object) =>
    `${JSON.stringify({ t: "x", job: "j", cacheRead: 0, cacheWrite: 0, ...o })}\n`;
  // Opus: $4 per million in, $20 per million out.
  fs.writeFileSync(
    path.join(usage, "2026-11-25.jsonl"),
    line({ model: "claude-opus-5-5", in: 1_000_000, out: 0 }),
  );
  fs.writeFileSync(
    path.join(usage, "2026-12-05.jsonl"),
    line({ model: "claude-opus-5-5", in: 0, out: 100_000 }) +
      line({ model: "claude-opus-5-5", in: 9e9, out: 0, provider: "max" }) +
      line({ model: "gemini:flash", in: 9e9, out: 0, provider: "gemini" }) +
      "{torn",
  );
  fs.writeFileSync(
    path.join(usage, "2026-11-24.jsonl"),
    line({ model: "claude-opus-5-5", in: 9e9, out: 0 }),
  );
  fs.mkdirSync(path.join(dir, "smoke", "s1", "usage"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "smoke", "s1", "usage", "2026-12-05.jsonl"),
    line({ model: "claude-opus-5-5", in: 250_000, out: 0 }),
  );
  assert.deepEqual(readSpend(dir, NOW, 25), { cycle: 7, today: 3 });
  let reads = 0;
  let clock = NOW;
  const read = spendReader(dir, 25, {
    now: () => clock,
    read: (d, n, r) => (reads++, readSpend(d, n, r)),
  });
  assert.deepEqual(read(), { cycle: 7, today: 3 });
  read();
  assert.equal(reads, 1, "cached");
  clock = new Date(NOW.getTime() + 2 * 60_000);
  read();
  assert.equal(reads, 2, "read again after the cache");
  clock = new Date("2026-12-25T00:00:10Z");
  assert.deepEqual(
    read(),
    { cycle: 0, today: 0 },
    "a new cycle starts at nothing",
  );
});

test("fail closed: spend that cannot be read keeps everything off the key", async () => {
  const live = await tmpDir();
  assert.deepEqual(
    readSpend(live, NOW, 25, true),
    { cycle: 0, today: 0 },
    "the named live folder with no usage yet is nothing spent",
  );
  assert.throws(() => readSpend(live, NOW, 25), "anywhere else a missing usage folder is not nothing spent");
  assert.deepEqual(spendReader(live, 25, { now: () => NOW })(), { cycle: Infinity, today: Infinity }, "a helper's sandbox fails closed");
  const dir = path.join(live, "missing");
  assert.throws(() => readSpend(dir, NOW, 25, true), "a missing data folder is not nothing spent");
  const read = spendReader(dir, 25, { now: () => NOW });
  assert.deepEqual(read(), { cycle: Infinity, today: Infinity });
  const api = fake("api");
  const llm = withSpendCap(api.llm, { ...PACER, spent: read, now: () => NOW });
  await assert.rejects(
    llm.structured({ ...text, tier: "top" }),
    /could not be read/,
  );
  assert.equal(api.calls.length, 0);
});

test("top-tier text spends today's allowance before Max, then Max, then the wait", async () => {
  let s = spend(144.96, 0);
  const api = fake("api");
  const key = withSpendCap(api.llm, {
    ...PACER,
    spent: () => s,
    local: fake("local").llm,
    now: () => NOW,
  });
  const max = fake("max");
  const llm = apiFirst(max.llm, key, { enabled: true });
  assert.equal((await llm.structured({ ...text, tier: "top" })).title, "api");
  assert.equal(
    (await llm.structured({ ...text })).title,
    "api",
    "no tier is the top tier",
  );
  assert.equal(
    (await llm.structured({ ...text, tier: "mid" })).title,
    "max",
    "simple work keeps its routing",
  );
  assert.equal(
    (await llm.structured({ ...text, tier: "top", content: picture })).title,
    "max",
    "pictures keep their routing",
  );
  s = spend(147.3, 2.34);
  assert.equal(
    (await llm.structured({ ...text, tier: "top" })).title,
    "max",
    "allowance used up: Max",
  );
  assert.equal(api.calls.length, 2);
  // A key that fails hands the call to Max.
  const broken = withSpendCap(fake("x", new Error("overloaded")).llm, {
    ...PACER,
    spent: () => spend(0, 0),
    now: () => NOW,
  });
  assert.equal(
    (
      await apiFirst(max.llm, broken, { enabled: true }).structured({
        ...text,
        tier: "top",
      })
    ).title,
    "max",
  );
  // Off, or no pacer on the key: Max itself.
  assert.equal(apiFirst(max.llm, key, { enabled: false }), max.llm);
  assert.equal(apiFirst(max.llm, api.llm, { enabled: true }), max.llm);
});

test("under Codex's router the wait goes to Codex when it can, and otherwise up as it is, never to the emergency fallback", async () => {
  const local = fake("local");
  const capped = withSpendCap(fake("api").llm, {
    ...PACER,
    spent: () => spend(191, 0),
    now: () => NOW,
  });
  const failing = createCodexLlm(capped, {
    enabled: true,
    sites: [],
    emergencyFallback: local.llm,
    run: async () => {
      throw new Error("codex runner exit 1: boom");
    },
  });
  await assert.rejects(
    failing.structured({ ...text, tier: "top" }),
    AllowanceWaitError,
  );
  assert.equal(local.calls.length, 0);
  const answering = createCodexLlm(capped, {
    enabled: true,
    sites: [],
    emergencyFallback: local.llm,
    run: async () => JSON.stringify({ title: "codex" }),
  });
  assert.equal(
    (await answering.structured({ ...text, tier: "top" })).title,
    "codex",
  );
  assert.equal(local.calls.length, 0);
});

const ok = (title: string): MaxReply => ({
  type: "result",
  subtype: "success",
  is_error: false,
  structured_output: { title },
});
const maxBase = {
  enabled: true,
  models: {
    top: "claude-opus-5-5",
    mid: "claude-sonnet-5-5",
    low: "claude-haiku-5-5",
  },
};

function fakeRun(replies: Array<MaxReply | Error>) {
  const seen: MaxRequest[] = [];
  return {
    seen,
    run: async (req: MaxRequest) => {
      seen.push(req);
      const r = replies.shift() ?? new Error("no reply left");
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

test("with the key's allowance used up, Max takes pictures even while Codex is up", async () => {
  const below = fake("below");
  const cli = fakeRun([ok("max")]);
  let keyCapped = false;
  const max = createMaxLlm(below.llm, {
    ...maxBase,
    codexOut: () => false,
    keyCapped: () => keyCapped,
    run: cli.run,
  });
  await max.structured({ ...text, site: "vision", content: picture });
  assert.equal(cli.seen.length, 0);
  keyCapped = true;
  assert.equal(
    (await max.structured({ ...text, site: "vision", content: picture })).title,
    "max",
  );
  assert.deepEqual(cli.seen[0]!.content, picture);
});

test("the release gate's reviewer: Codex as always, Max while Codex is out, its fallback only when Max cannot", async () => {
  const codexReviewer = fake("codex-or-local");
  const cli = fakeRun([]);
  let out = false;
  const max = createMaxLlm(fake("api").llm, {
    ...maxBase,
    codexOut: () => out,
    run: cli.run,
  });
  const reviewer = reviewerWhileCodexOut(codexReviewer.llm, {
    max,
    codexOut: () => out,
  });
  const gate = {
    ...text,
    site: "releasegate",
    tier: "mid" as const,
    content: picture,
  };
  assert.equal((await reviewer.structured(gate)).title, "codex-or-local");
  assert.equal(cli.seen.length, 0, "Codex available: untouched");
  out = true;
  const replies = fakeRun([ok("max")]);
  const max2 = createMaxLlm(fake("api").llm, {
    ...maxBase,
    codexOut: () => out,
    run: replies.run,
  });
  const reviewer2 = reviewerWhileCodexOut(codexReviewer.llm, {
    max: max2,
    codexOut: () => out,
  });
  assert.equal((await reviewer2.structured(gate)).title, "max");
  assert.deepEqual(replies.seen[0]!.content, picture);
  assert.equal(replies.seen[0]!.model, "claude-sonnet-5-5");
  // Max failing hands the call to the reviewer's own route (Codex paused, so its free fallback).
  assert.equal(
    (await reviewer2.structured({ ...gate, site: "vision" })).title,
    "codex-or-local",
  );
  // An unlisted step keeps the reviewer's own route.
  assert.equal(
    (await reviewer2.structured({ ...text, site: "doc.chapter" })).title,
    "codex-or-local",
  );
  assert.equal(codexReviewer.calls.length, 3);
});

test("without Max the reviewer is the Codex reviewer itself, and services wire it all in", () => {
  const codexReviewer = fake("codex");
  const off = createMaxLlm(fake("api").llm, { ...maxBase, enabled: false });
  assert.equal(
    reviewerWhileCodexOut(codexReviewer.llm, {
      max: off,
      codexOut: () => true,
    }),
    codexReviewer.llm,
  );
  const services = fs.readFileSync(
    path.join(import.meta.dirname, "../src/services.ts"),
    "utf8",
  );
  assert.match(
    services,
    /reviewerWhileCodexOut\(codexOnly\("releasegate"\), \{ max: maxed, codexOut: \(\) => governor\.codex\.isOpen\(\) \}\)/,
  );
  assert.match(services, /withSpendCap\(\s*withVisionGuard\(/);
  assert.match(
    services,
    /cycleUsd: cfg\.apiCycleUsd, reserveUsd: cfg\.apiReserveUsd, renewDay: cfg\.claudeCreditRenewDay/,
  );
  assert.match(
    services,
    /localFirst: \(\) => !codexHere \|\| governor\.codex\.isOpen\(\),/,
  );
  assert.match(
    services,
    /keyCapped: \(\) => claude\.capped\?\.\(\) \?\? false,/,
  );
  assert.match(
    services,
    /withVoiceTags\(\s*apiFirst\(maxed, claude, \{ enabled: cfg\.apiCycleUsd > 0, when: /,
  );
  const localize = fs.readFileSync(
    path.join(import.meta.dirname, "../src/youtube/autoLocalize.ts"),
    "utf8",
  );
  assert.match(
    localize,
    /site: "translate\.localize",\s*\/\/[^\n]*\n\s*tier: "low",/,
  );
});

test("catches that would carry on without a critic pass the wait up", () => {
  const clarity = fs.readFileSync(
    path.join(import.meta.dirname, "../src/editorial/clarity.ts"),
    "utf8",
  );
  assert.equal((clarity.match(/rethrowIfWaiting\(err\)/g) ?? []).length, 3);
  const pipeline = fs.readFileSync(
    path.join(import.meta.dirname, "../src/pipeline.ts"),
    "utf8",
  );
  for (const what of [
    "payoff cold read failed; the draft goes on unread",
    "first-second panel failed; the opening stands",
    "payoff cold read failed; recorded without it",
    "trailer frames not ranked",
  ]) {
    const at = pipeline.indexOf(what);
    assert.ok(at > 0, what);
    assert.match(
      pipeline.slice(at - 400, at),
      /rethrowIfWaiting\(err\);\s*(?:\/\/[^\n]*\n\s*)*log\("warn", "$/,
      what,
    );
  }
});

async function run(
  tries: number,
  opts: { lane?: string; slotAt?: string | null } = {},
) {
  const { advance } = await import("../src/pipeline.ts");
  const db = await testDb();
  let clock = new Date("2026-12-05T12:00:00Z");
  const notes: string[] = [];
  const s = {
    db,
    cfg: testConfig(await tmpDir(), {}),
    now: () => clock,
    notify: async (m: { content: string }) => (notes.push(m.content), true),
    // The step's first outside call meets the used-up allowance.
    synthesise: async () => {
      throw new AllowanceWaitError(
        allowanceMessage(pace(spend(191, 0), clock, PACER), "voice"),
      );
    },
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, lane, slot_at)
     VALUES ('ep_a', 'h_a', 'scripted', '{"headline":"A Short","items":[]}', $1, $3, $2)`,
    [JSON.stringify(goodScript()), opts.slotAt ?? null, opts.lane ?? "news"],
  );
  for (let i = 0; i < tries; i++) {
    await advance(s, (await getEpisode(db, "ep_a"))!);
    clock = new Date(clock.getTime() + 61 * 60_000);
  }
  const ep = (await getEpisode(db, "ep_a"))!;
  const events = await db.query<{ kind: string; detail: { text?: string } }>(
    "SELECT kind, detail FROM events WHERE kind IN ('allowance_wait', 'note') ORDER BY id",
  );
  await db.close();
  return { ep, events, notes };
}

test("a video waiting for allowance keeps its tries, near its slot and in breaking news too, with one note a day", async () => {
  const { ep, events, notes } = await run(6, {
    slotAt: "2026-12-05T13:00:00Z",
  });
  assert.equal(ep.status, "scripted");
  assert.equal(ep.attempts, 0);
  assert.ok(lacksAllowance(ep.last_error ?? ""));
  assert.equal(events.filter((e) => e.kind === "allowance_wait").length, 1);
  const dayNotes = events.filter((e) => e.kind === "note");
  assert.equal(dayNotes.length, 1, "six hourly tries on one day, one note");
  assert.match(
    dayNotes[0]!.detail.text ?? "",
    /1 video is waiting for paid allowance: "[^"]+" \(news, scripted\)\. Why: the API key has spent \$191\.00 of this cycle's \$190\.00; it reopens 2026-12-25.*or when the API allowance reopens on 2026-12-25\.$/,
  );
  assert.equal(notes.length, 1);
  assert.equal((await run(3, { lane: "news_breaking" })).ep.attempts, 0);
});

test("past the long wait it counts its tries again, as before", async () => {
  const { ep, events } = await run(ALLOWANCE_WAIT_HOURS + 4);
  assert.equal(ep.status, "failed");
  assert.ok(lacksAllowance(ep.last_error ?? ""));
  assert.ok(
    events.filter((e) => e.kind === "note").length >= 8,
    "a note on each day it waited",
  );
});

test("the hourly watch never calls a waiting video stuck, Short or long, and the long lane does not rush it", async () => {
  const { stuckFaults } = await import("../src/handsoff/pulsewatch.ts");
  const { isUrgentLong } = await import("../src/longlane.ts");
  const now = new Date("2026-12-08T12:00:00Z");
  const ep = (lane: string, hoursOld: number, last_error: string | null) =>
    ({
      id: "ep_a",
      status: "scripted",
      lane,
      last_error,
      created_at: new Date(now.getTime() - hoursOld * 3_600_000).toISOString(),
    }) as never;
  const count = (e: never) => stuckFaults([e], {}, now).faults.length;
  assert.equal(count(ep("news", 50, MSG)), 0);
  assert.equal(count(ep("longform", 80, MSG)), 0);
  assert.equal(count(ep("news", 50, "boom")), 1);
  assert.equal(count(ep("longform", 80, "boom")), 1);
  // Older than the longest wait and a spare: looked at again, in case the worker stopped picking it up.
  // In the same step longer than the longest wait and a spare: looked at again, in case the worker stopped.
  const old = {
    ep_a: {
      status: "scripted",
      since: new Date(
        now.getTime() - (ALLOWANCE_WAIT_HOURS + 13) * 3_600_000,
      ).toISOString(),
    },
  };
  assert.equal(
    stuckFaults([ep("news", ALLOWANCE_WAIT_HOURS + 20, MSG)], old, now).faults
      .length,
    1,
  );
  assert.equal(
    count(ep("news", ALLOWANCE_WAIT_HOURS + 20, MSG)),
    0,
    "a long-lived video newly waiting at this step is not",
  );
  const long = {
    id: "ep_l",
    status: "scripted",
    lane: "longform",
    slot_at: now.toISOString(),
    last_error: MSG,
  } as never;
  assert.equal(isUrgentLong(long, now), false);
});

test("a key with no credit left closes until the cycle renews and the call waits, never a usage limit", async () => {
  const api = fake(
    "api",
    new Error(
      "400 invalid_request_error: Your credit balance is too low to access the Anthropic API.",
    ),
  );
  const llm = withSpendCap(api.llm, {
    ...PACER,
    spent: () => spend(144.96, 0),
    now: () => NOW,
  });
  assert.equal(
    isOutOfCredit(new Error("Your credit balance is too low")),
    true,
  );
  await assert.rejects(
    llm.structured({ ...text, tier: "top" }),
    (err: Error) => {
      assert.ok(err instanceof AllowanceWaitError);
      assert.match(
        err.message,
        /^waiting for allowance until 2026-12-25T00:00:00\.000Z: the API key refused for lack of credit/,
      );
      assert.equal(
        isUsageLimit(err),
        false,
        "Codex's router must not read it as Claude's usage limit",
      );
      return true;
    },
  );
  assert.equal(llm.capped?.(), true);
  await assert.rejects(
    llm.structured({ ...text, tier: "top" }),
    AllowanceWaitError,
  );
  assert.equal(api.calls.length, 1, "closed: the key is not asked again");
});

test("a failed key call is never paid for twice: Max's fallback to the key gives back its error, a counted try", async () => {
  const keyCalls: number[] = [];
  const failingKey: Llm = {
    structured: async () => {
      keyCalls.push(1);
      throw new Error("model output hit max_tokens");
    },
  };
  const key = withSpendCap(failingKey, {
    ...PACER,
    spent: () => spend(144.96, 0),
    now: () => NOW,
  });
  // Max held: straight to the key below, as its fallback does.
  const maxThenKey: Llm = { structured: (o) => key.structured(o) };
  await assert.rejects(
    apiFirst(maxThenKey, key, { enabled: true }).structured({
      ...text,
      tier: "top",
    }),
    (err: Error) => /max_tokens/.test(err.message) && !isAllowanceWait(err),
  );
  assert.equal(keyCalls.length, 1);
  // Outside that call the key answers as usual.
  await assert.rejects(key.structured({ ...text, tier: "top" }), /max_tokens/);
  assert.equal(keyCalls.length, 2);
});

test("apiFirst only while Codex is out", async () => {
  const api = fake("api");
  const key = withSpendCap(api.llm, {
    ...PACER,
    spent: () => spend(144.96, 0),
    now: () => NOW,
  });
  let out = false;
  const llm = apiFirst(fake("max").llm, key, {
    enabled: true,
    when: () => out,
  });
  assert.equal((await llm.structured({ ...text, tier: "top" })).title, "max");
  out = true;
  assert.equal((await llm.structured({ ...text, tier: "top" })).title, "api");
});

test("calls side by side are held against the allowance while they run", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const api: Llm = {
    structured: async () => (await gate, { title: "api" } as never),
  };
  // $2.25 allowed today, $1.80 spent: room for one top-tier call in flight, not two.
  const llm = withSpendCap(api, {
    ...PACER,
    spent: () => spend(144.96 + 1.8, 1.8),
    now: () => NOW,
  });
  assert.equal(IN_FLIGHT_USD.top, 0.5);
  const first = llm.structured({ ...text, tier: "top" });
  const second = llm.structured({ ...text, tier: "top" });
  await assert.rejects(second, AllowanceWaitError);
  release();
  assert.equal((await first).title, "api");
});

test("the reopening is spread across the waiting videos, and a sandbox reads the live spend", () => {
  const msg = allowanceMessage(pace(spend(147.3, 2.34), NOW, PACER));
  const late = new Date("2026-12-05T23:30:00Z");
  const times = new Set(
    ["ep_a", "ep_b", "ep_c", "ep_d", "ep_e"].map((k) =>
      allowanceRetryAt(msg, late, 1, k).toISOString(),
    ),
  );
  assert.ok(times.size > 1, "not all at the same minute");
  for (const at of times)
    assert.ok(
      at >= "2026-12-06T00:01:00.000Z" && at < "2026-12-06T00:31:00.000Z",
      at,
    );
  assert.equal(
    allowanceRetryAt(msg, late, 1, "ep_a").toISOString(),
    allowanceRetryAt(msg, late, 1, "ep_a").toISOString(),
  );
  assert.equal(
    spendDirFor(path.join("/x", "data", "smoke", "s1")),
    path.resolve("/x", "data"),
  );
  assert.equal(
    spendDirFor(path.join("/x", "data")),
    path.resolve("/x", "data"),
  );
  const services = fs.readFileSync(
    path.join(import.meta.dirname, "../src/services.ts"),
    "utf8",
  );
  assert.match(
    services,
    /const spendDir = cfg\.apiSpendDir \|\| spendDirFor\(cfg\.dataDir\);\s*const spentOnKey = spendReader\(spendDir, cfg\.claudeCreditRenewDay, \{/,
  );
  assert.match(
    services,
    /apiFirst\(maxed, claude, \{ enabled: cfg\.apiCycleUsd > 0, when: \(\) => !codexHere \|\| governor\.codex\.isOpen\(\) \}\)/,
  );
});

test("the Codex router's wait is only for real unavailability: a format too big and a bad Codex answer stand", async () => {
  const local = fake("local");
  const router = createCodexLlm(fake("x", new Error("400: The compiled grammar is too large")).llm, {
    enabled: true,
    sites: [],
    grammarFallback: true,
    emergencyFallback: local.llm,
    run: async () => "not json at all",
  });
  await assert.rejects(router.structured({ ...text, tier: "top" }), (err: Error) => !isAllowanceWait(err) && /schema|JSON/i.test(err.message));
  assert.equal(local.calls.length, 0);
});

test("the account's own API usage limit closes the key until the date it names", async () => {
  const { isOutOfCredit, keyReopensAt } = await import("../src/editorial/spendcap.ts");
  const err = new Error('400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."}}');
  assert.equal(isOutOfCredit(err), true);
  assert.equal(keyReopensAt(err)?.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(keyReopensAt(new Error("credit balance is too low")), undefined);
});
