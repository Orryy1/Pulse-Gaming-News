import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  BACK_ALERT,
  PAUSED_ALERT,
  GUARD_ALERT,
  GUARD_LONG_ALERT,
  GUARD_STUCK_ALERT,
  BACK_ALERT as BACK_ALERT_G,
  VisionPausedError,
  createVisionRelay,
  hasImages,
  isVisionPaused,
  whenVisionPaused,
  withVisionGuard,
} from "../src/assets/visionrelay.ts";
import {
  createModelCheck,
  hasVisionModel,
  localVisionDown,
  relayModels,
} from "../src/assets/localvision.ts";
import { createCodexLlm, type CodexRequest } from "../src/editorial/codex.ts";
import type { Llm, LlmContent } from "../src/editorial/llm.ts";
import { VISION_SKIPPED, visionQa } from "../src/qa/vision.ts";
import { scoreShots, type GateShot } from "../src/qa/releaseGate.ts";

const Answer = z.object({ title: z.string(), score: z.number() });

const picture: LlmContent = [
  { type: "text", text: "Frame 1 of 1" },
  {
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: "/9j/" },
  },
];

/** A paid-Claude stand-in that counts every call that reached it. */
function paidClaude(reply: unknown = { title: "claude", score: 1 }) {
  const calls: unknown[] = [];
  const llm: Llm = {
    structured: async (o) => {
      calls.push(o);
      return reply as never;
    },
  };
  return { llm, calls };
}

const down = async () => true;
const up = async () => false;

test("images are told apart from text-only calls", () => {
  assert.equal(hasImages("plain text"), false);
  assert.equal(hasImages([{ type: "text", text: "x" }]), false);
  assert.equal(hasImages(picture), true);
});

test("guard: a picture call never reaches paid Claude while the relay is down", async () => {
  const claude = paidClaude();
  const llm = withVisionGuard(claude.llm, {
    paidFallback: false,
    relayDown: down,
  });
  await assert.rejects(
    llm.structured({ system: "S", content: picture, schema: Answer }),
    (err) => isVisionPaused(err),
  );
  assert.equal(claude.calls.length, 0);
  // Text work is never held back by the relay.
  await llm.structured({ system: "S", content: "words", schema: Answer });
  assert.equal(claude.calls.length, 1);
});

test("guard: pictures go to Claude while the relay answers, or with VISION_PAID_FALLBACK on", async () => {
  const claude = paidClaude();
  await withVisionGuard(claude.llm, {
    paidFallback: false,
    relayDown: up,
  }).structured({ system: "S", content: picture, schema: Answer });
  await withVisionGuard(claude.llm, {
    paidFallback: true,
    relayDown: down,
  }).structured({ system: "S", content: picture, schema: Answer });
  assert.equal(claude.calls.length, 2);
});

test("guard: a relay check that throws counts as down, never as a licence to spend", async () => {
  const claude = paidClaude();
  const llm = withVisionGuard(claude.llm, {
    paidFallback: false,
    relayDown: async () => {
      throw new Error("probe broke");
    },
  });
  await assert.rejects(
    llm.structured({ system: "S", content: picture, schema: Answer }),
    VisionPausedError,
  );
  assert.equal(claude.calls.length, 0);
});

test("fallback order: relay down sends a picture to Codex (CODEX_VISION on) even off CODEX_CALLS", async () => {
  const claude = paidClaude();
  const seen: CodexRequest[] = [];
  const llm = createCodexLlm(
    withVisionGuard(claude.llm, { paidFallback: false, relayDown: down }),
    {
      enabled: true,
      sites: ["doc"],
      vision: true,
      outage: down,
      tmpDir: await fs.mkdtemp(path.join(os.tmpdir(), "vg-")),
      run: async (req) => {
        seen.push(req);
        return '{"title":"codex","score":2}';
      },
    },
  );
  const r = await llm.structured({
    site: "clipscore",
    system: "S",
    content: picture,
    schema: Answer,
  });
  assert.deepEqual(r, { title: "codex", score: 2 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.images?.length, 1);
  assert.equal(claude.calls.length, 0);
});

test("fallback order: Codex failing on a picture is skipped, not passed to paid Claude", async () => {
  const claude = paidClaude();
  let runs = 0;
  const llm = createCodexLlm(
    withVisionGuard(claude.llm, { paidFallback: false, relayDown: down }),
    {
      enabled: true,
      sites: ["*"],
      vision: true,
      outage: down,
      tmpDir: await fs.mkdtemp(path.join(os.tmpdir(), "vg-")),
      run: async () => {
        runs++;
        throw new Error("codex exec failed (exit 1)");
      },
    },
  );
  await assert.rejects(
    llm.structured({
      site: "vision",
      system: "S",
      content: picture,
      schema: Answer,
    }),
    (err) => isVisionPaused(err),
  );
  assert.ok(runs >= 1);
  assert.equal(claude.calls.length, 0);
});

test("fallback order: with CODEX_VISION off a picture is skipped outright while the relay is down", async () => {
  const claude = paidClaude();
  let runs = 0;
  const llm = createCodexLlm(
    withVisionGuard(claude.llm, { paidFallback: false, relayDown: down }),
    {
      enabled: true,
      sites: ["*"],
      vision: false,
      outage: down,
      run: async () => {
        runs++;
        return '{"title":"codex","score":2}';
      },
    },
  );
  await assert.rejects(
    llm.structured({
      site: "vision",
      system: "S",
      content: picture,
      schema: Answer,
    }),
    (err) => isVisionPaused(err),
  );
  assert.equal(runs, 0);
  assert.equal(claude.calls.length, 0);
  // Text calls are routed exactly as before.
  await llm.structured({
    site: "doc.chapter",
    system: "S",
    content: "t",
    schema: Answer,
  });
  assert.equal(runs, 1);
});

test("fallback order: relay up, an unlisted picture call is Claude's as before", async () => {
  const claude = paidClaude();
  let runs = 0;
  const llm = createCodexLlm(
    withVisionGuard(claude.llm, { paidFallback: false, relayDown: up }),
    {
      enabled: true,
      sites: ["doc"],
      vision: true,
      outage: up,
      run: async () => {
        runs++;
        return '{"title":"codex","score":2}';
      },
    },
  );
  await llm.structured({
    site: "clipscore",
    system: "S",
    content: picture,
    schema: Answer,
  });
  assert.equal(runs, 0);
  assert.equal(claude.calls.length, 1);
});

test("whenVisionPaused gives the fallback for a paused call and rethrows anything else", async () => {
  assert.equal(
    await Promise.reject(new VisionPausedError()).catch(
      whenVisionPaused("rule"),
    ),
    "rule",
  );
  await assert.rejects(
    Promise.reject(new Error("overloaded")).catch(whenVisionPaused("rule")),
    /overloaded/,
  );
});

test("callers: the final picture check is skipped as a pass with a note, never a hold", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "vg-"));
  const f = path.join(dir, "f.jpg");
  await fs.writeFile(f, "jpeg");
  const claude = paidClaude({ verdict: "fail", problems: ["x"], notes: "" });
  const llm = withVisionGuard(claude.llm, {
    paidFallback: false,
    relayDown: down,
  });
  const r = await visionQa(llm, [f], { headline: "h", gameTitle: "g" });
  assert.deepEqual(r, VISION_SKIPPED);
  assert.equal(r.verdict, "pass");
  assert.match(r.notes, /Not checked/);
  assert.equal(claude.calls.length, 0);
  // Any other failure is still the caller's to handle, as before.
  const broken: Llm = {
    structured: async () => {
      throw new Error("overloaded");
    },
  };
  await assert.rejects(
    visionQa(broken, [f], { headline: "h", gameTitle: "g" }),
    /overloaded/,
  );
});

test("callers: the release gate stops asking after the first paused batch and leaves the rest unscored", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "vg-"));
  const shots: GateShot[] = Array.from({ length: 20 }, (_, i) => ({
    index: i,
    start: i * 5,
    end: i * 5 + 5,
    seconds: 5,
    frame: i * 150 + 75,
    words: `line ${i}`,
    chapter: "GTA (2001)",
  }));
  let asked = 0;
  let framed = 0;
  const llm: Llm = {
    structured: async () => {
      asked++;
      throw new VisionPausedError();
    },
  };
  const scored = await scoreShots(shots, {
    llm,
    headline: "h",
    game: "g",
    frame: async (s) => {
      framed++;
      const f = path.join(dir, `s${s.index}.jpg`);
      await fs.writeFile(f, "jpeg");
      return f;
    },
  });
  assert.equal(asked, 1);
  assert.equal(framed, 8);
  assert.equal(scored.length, 20);
  assert.ok(
    scored.every((s) => s.score === undefined && s.reason === "not scored"),
  );
});

test("relay: one alert when it goes down and one when it is back, however many checks in between", async () => {
  let t = 0;
  let answering = false;
  let probes = 0;
  const alerts: string[] = [];
  let ups = 0;
  const relay = createVisionRelay({
    probe: async () => {
      probes++;
      return answering;
    },
    alert: (text) => alerts.push(text),
    onUp: () => ups++,
    now: () => t,
    probeEveryMs: 60_000,
  });
  assert.equal(relay.state(), "unknown");
  assert.equal(await relay.down(), true);
  assert.deepEqual(alerts, [PAUSED_ALERT]);
  // Within the minute the answer stands: no new probe, no new alert.
  for (let i = 0; i < 5; i++) assert.equal(await relay.down(), true);
  assert.equal(probes, 1);
  // A day of checks and failed calls: still the one alert.
  for (let i = 0; i < 50; i++) {
    t += 61_000;
    await relay.down();
    relay.report(false, "connection refused");
  }
  assert.deepEqual(alerts, [PAUSED_ALERT]);
  // Back: one alert, and local screening resumes.
  answering = true;
  relay.report(true);
  assert.equal(await relay.down(), false);
  assert.deepEqual(alerts, [PAUSED_ALERT, BACK_ALERT]);
  assert.equal(ups, 1);
  for (let i = 0; i < 10; i++) {
    t += 61_000;
    await relay.down();
    relay.report(true);
  }
  assert.deepEqual(alerts, [PAUSED_ALERT, BACK_ALERT]);
  // A later outage is a new one, alerted once again.
  answering = false;
  t += 61_000;
  await relay.down();
  await relay.down();
  assert.deepEqual(alerts, [PAUSED_ALERT, BACK_ALERT, PAUSED_ALERT]);
});

test("relay: coming up quietly from unknown sends nothing; concurrent checks share one probe", async () => {
  let probes = 0;
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => {
      probes++;
      await new Promise((r) => setTimeout(r, 5));
      return true;
    },
    alert: (text) => alerts.push(text),
  });
  const answers = await Promise.all([relay.down(), relay.down(), relay.down()]);
  assert.deepEqual(answers, [false, false, false]);
  assert.equal(probes, 1);
  assert.deepEqual(alerts, []);
});

test("relay: a failed real call keeps it down even when the server answers the probe, until a call works", async () => {
  let t = 0;
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => true,
    alert: (text) => alerts.push(text),
    now: () => t,
  });
  relay.report(false, "ollama 500: out of memory");
  t += 120_000;
  assert.equal(await relay.down(), true);
  assert.deepEqual(alerts, [PAUSED_ALERT]);
  relay.report(true);
  assert.equal(await relay.down(), false);
  assert.deepEqual(alerts, [PAUSED_ALERT, BACK_ALERT]);
});

test("relay: a probe that throws is a down relay, and an alert that throws stops nothing", async () => {
  const relay = createVisionRelay({
    probe: async () => {
      throw new Error("ECONNREFUSED");
    },
    alert: () => {
      throw new Error("discord down");
    },
  });
  assert.equal(await relay.down(), true);
});

test("the production relay check stays out of the way under test and with LOCAL_VISION off", async () => {
  assert.equal(await localVisionDown(), false);
});

test("the relay fails closed when its model list lacks LOCAL_VISION_MODEL: down, alerted once, no paid calls, cached", async () => {
  assert.deepEqual(relayModels({ models: [{ name: "llama3:8b", model: "llama3:8b" }] }), ["llama3:8b", "llama3:8b"]);
  assert.deepEqual(relayModels("nonsense"), []);
  assert.equal(hasVisionModel(["qwen3-vl:8b"], "qwen3-vl:8b"), true);
  assert.equal(hasVisionModel(["Qwen3-VL:8B"], "qwen3-vl:8b"), true);
  assert.equal(hasVisionModel(["qwen3-vl"], "qwen3-vl:latest"), true);
  assert.equal(hasVisionModel(["qwen3-vl:32b", "llava:7b"], "qwen3-vl:8b"), false);

  // Last night's case: some other Ollama on the same port, answering with other models.
  let clock = 0;
  let listed = ["llama3.1:8b", "mistral:7b"];
  let asked = 0;
  const check = createModelCheck({
    model: "qwen3-vl:8b",
    now: () => clock,
    ttlMs: 180_000,
    fetchTags: async () => {
      asked++;
      return { ok: true, json: async () => ({ models: listed.map((name) => ({ name })) }) };
    },
  });
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => (await check()) === undefined,
    alert: (t) => alerts.push(t),
    now: () => clock,
    probeEveryMs: 60_000,
  });
  const claude = paidClaude();
  const guarded = withVisionGuard(claude.llm, { paidFallback: false, relayDown: () => relay.down() });
  await assert.rejects(guarded.structured({ system: "", content: picture, schema: Answer } as never), VisionPausedError);
  assert.equal(claude.calls.length, 0, "nothing reaches the paid API");
  assert.deepEqual(alerts, [PAUSED_ALERT], "the same outage alert as a dead relay");
  assert.match((await check())!, /does not list qwen3-vl:8b/);
  assert.equal(asked, 1, "the list is cached");

  // The right model comes back: after the cache and the probe's minute, the relay is up and the alert says so.
  listed = ["qwen3-vl:8b"];
  clock += 120_000;
  assert.equal(await relay.down(), true, "still cached as missing inside the few minutes");
  clock += 120_000;
  assert.equal(await relay.down(), false);
  assert.equal(asked, 2);
  assert.deepEqual(alerts, [PAUSED_ALERT, BACK_ALERT]);

  // A relay that does not answer the list at all is down too.
  const dead = createModelCheck({ model: "qwen3-vl:8b", fetchTags: async () => { throw new Error("ECONNREFUSED"); } });
  assert.match((await dead())!, /did not answer: ECONNREFUSED/);
  const refused = createModelCheck({ model: "qwen3-vl:8b", fetchTags: async () => ({ ok: false, status: 404, json: async () => ({}) }) });
  assert.match((await refused())!, /answered 404/);
});

test("relay refusals with the PC up are announced as the render guard, and only a long pause as an outage", async () => {
  let t = 0;
  let answering = false;
  let pc = true;
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => answering,
    alert: (text) => alerts.push(text),
    pcUp: async () => pc,
    now: () => t,
    probeEveryMs: 60_000,
    guardMaxMs: 3 * 3_600_000,
  });
  assert.equal(await relay.down(), true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts, [GUARD_ALERT]);
  // Still paused two hours on: no new alert.
  t += 2 * 3_600_000;
  assert.equal(await relay.down(), true);
  assert.deepEqual(alerts, [GUARD_ALERT]);
  // Back within the guard's time: routine, no "back" alert.
  answering = true;
  t += 120_000;
  assert.equal(await relay.down(), false);
  assert.deepEqual(alerts, [GUARD_ALERT]);
  // A second pause that outlasts three hours becomes an outage, and its end is announced.
  answering = false;
  t += 120_000;
  assert.equal(await relay.down(), true);
  await new Promise((r) => setImmediate(r));
  // 2 Dec 2026: past three hours with the PC's guard still on (a long Orryy render) is still expected.
  const tick = async () => {
    await relay.down();
    await new Promise((r) => setImmediate(r));
  };
  t += 3 * 3_600_000 + 1;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT]);
  t += 5 * 3_600_000;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT]);
  // The guard goes off: a grace period first (the relay is often seen back a few minutes later).
  pc = false;
  t += 60_000;
  await tick();
  t += 10 * 60_000;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT]);
  // Still refusing 15 minutes after the guard went off: an outage, said once.
  t += 6 * 60_000;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT, GUARD_LONG_ALERT]);
  t += 60_000;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT, GUARD_LONG_ALERT]);
  pc = true;
  answering = true;
  t += 120_000;
  assert.equal(await relay.down(), false);
  assert.deepEqual(alerts.at(-1), BACK_ALERT_G);
  // The PC itself silent: an outage from the start.
  const alerts2: string[] = [];
  pc = false;
  const relay2 = createVisionRelay({ probe: async () => false, alert: (x) => alerts2.push(x), pcUp: async () => pc });
  await relay2.down();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts2, [PAUSED_ALERT]);
});

test("the PC's /vision-guard view says guard on only for a fresh reading", async () => {
  const { visionGuardView } = await import("../src/assets/gamelibserve.ts");
  const now = 1_795_797_300;
  assert.deepEqual(visionGuardView(JSON.stringify({ guard: true, why: "orryy render", at: now - 30 }), now), {
    guard: true, why: "orryy render", at: now - 30, stale: false,
  });
  // Older than 150 s: the relay may be dead, so never "guard on".
  assert.equal(visionGuardView(JSON.stringify({ guard: true, why: "x", at: now - 151 }), now)?.guard, false);
  assert.equal(visionGuardView(JSON.stringify({ guard: true, why: "x", at: now - 151 }), now)?.stale, true);
  assert.equal(visionGuardView(JSON.stringify({ guard: false, why: "", at: now }), now)?.guard, false);
  assert.equal(visionGuardView(JSON.stringify({ guard: true, why: "x", at: now + 600 }), now)?.guard, false);
  assert.equal(visionGuardView(undefined, now), undefined);
  assert.equal(visionGuardView("not json", now), undefined);
});

test("a long render's end: the guard drops and the relay is back within the grace, so no outage and no 'back' alert", async () => {
  let t = 0;
  let answering = false;
  let pc = true;
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => answering,
    alert: (text) => alerts.push(text),
    pcUp: async () => pc,
    now: () => t,
  });
  const tick = async () => {
    const d = await relay.down();
    await new Promise((r) => setImmediate(r));
    return d;
  };
  await tick();
  t += 4 * 3_600_000;
  await tick();
  pc = false;
  t += 60_000;
  await tick();
  t += 5 * 60_000;
  answering = true;
  assert.equal(await tick(), false);
  assert.deepEqual(alerts, [GUARD_ALERT]);
});

test("a guard still on after 12 hours is called stuck, once; a pcUp that throws never jams the check", async () => {
  let t = 0;
  const alerts: string[] = [];
  const relay = createVisionRelay({ probe: async () => false, alert: (x) => alerts.push(x), pcUp: async () => true, now: () => t });
  const tick = async () => {
    await relay.down();
    await new Promise((r) => setImmediate(r));
  };
  await tick();
  t += 13 * 3_600_000;
  await tick();
  t += 60_000;
  await tick();
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_STUCK_ALERT]);
  let calls = 0;
  let t2 = 0;
  const alerts2: string[] = [];
  const relay2 = createVisionRelay({
    probe: async () => false,
    alert: (x) => alerts2.push(x),
    pcUp: (() => {
      calls++;
      if (calls > 1) throw new Error("sync throw");
      return Promise.resolve(true);
    }) as () => Promise<boolean>,
    now: () => t2,
  });
  await relay2.down();
  await new Promise((r) => setImmediate(r));
  for (const step of [3 * 3_600_000 + 1, 60_000, 16 * 60_000]) {
    t2 += step;
    await relay2.down();
    await new Promise((r) => setImmediate(r));
  }
  assert.deepEqual(alerts2, [GUARD_ALERT, GUARD_LONG_ALERT]);
});

test("10 Dec 18:12: the first guard ask times out and the retry says guard on, so the render guard alert, not 'down'", async () => {
  const { askPcGuard } = await import("../src/assets/localvision.ts");
  let calls = 0;
  const get = async () => {
    calls++;
    if (calls === 1) throw new Error("The operation was aborted due to timeout");
    return new Response(JSON.stringify({ guard: true, why: "waiting for a gpu lease", at: 1796926320, stale: false }));
  };
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => false,
    alert: (x) => alerts.push(x),
    pcUp: () => askPcGuard(get, "http://pc:8793/vision-guard", 0),
  });
  assert.equal(await relay.down(), true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls, 2);
  assert.deepEqual(alerts, [GUARD_ALERT]);
});

test("the PC's guard ask: a missed answer, a 5xx or a 404 is asked once more; junk, stale or guard off is no at once", async () => {
  const { askPcGuard } = await import("../src/assets/localvision.ts");
  const on = () => new Response(JSON.stringify({ guard: true, why: "x", at: 1, stale: false }));
  const count = (first: () => Response | Promise<Response>, then: () => Response) => {
    let n = 0;
    const get = async () => (++n === 1 ? first() : then());
    return { get, calls: () => n };
  };
  for (const first of [
    () => Promise.reject(new Error("ECONNREFUSED")),
    () => new Response("", { status: 503 }),
    () => new Response("", { status: 404 }),
  ]) {
    const c = count(first, on);
    assert.equal(await askPcGuard(c.get, "u", 0), true);
    assert.equal(c.calls(), 2);
  }
  const dead = count(() => Promise.reject(new Error("ECONNREFUSED")), () => {
    throw new Error("ECONNREFUSED");
  });
  assert.equal(await askPcGuard(dead.get, "u", 0), false);
  assert.equal(dead.calls(), 2);
  for (const answer of [
    () => new Response("not json"),
    () => new Response(JSON.stringify({ guard: false, why: "", at: 1, stale: true })),
    () => new Response(JSON.stringify({ guard: false, why: "", at: 1, stale: false })),
    () => new Response("", { status: 403 }),
  ]) {
    const c = count(answer, on);
    assert.equal(await askPcGuard(c.get, "u", 0), false);
    assert.equal(c.calls(), 1);
  }
  // The retry waits its turn.
  const slow = count(() => new Response("", { status: 503 }), on);
  const t0 = Date.now();
  assert.equal(await askPcGuard(slow.get, "u", 60), true);
  assert.ok(Date.now() - t0 >= 50, "waited before asking again");
});

test("a slow guard answer: never two asks at once, and an answer from an earlier pause is dropped", async () => {
  let t = 0;
  let answering = false;
  const pending: ((guardOn: boolean) => void)[] = [];
  const alerts: string[] = [];
  const relay = createVisionRelay({
    probe: async () => answering,
    alert: (x) => alerts.push(x),
    pcUp: () => new Promise((r) => pending.push(r)),
    now: () => t,
  });
  await relay.down();
  pending[0]!(true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts, [GUARD_ALERT]);
  // Past three hours the PC is asked again each minute; a slow answer is not asked over.
  t += 3 * 3_600_000;
  for (let i = 0; i < 5; i++) {
    t += 61_000;
    await relay.down();
  }
  assert.equal(pending.length, 2, "one ask in flight, however many checks");
  // The relay comes back and a new pause starts before that answer lands.
  answering = true;
  t += 61_000;
  assert.equal(await relay.down(), false);
  answering = false;
  t += 61_000;
  await relay.down();
  assert.equal(pending.length, 3, "the new pause asks for itself");
  pending[1]!(false);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts, [GUARD_ALERT], "the old pause's answer is dropped");
  pending[2]!(true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(alerts, [GUARD_ALERT, GUARD_ALERT]);
});
