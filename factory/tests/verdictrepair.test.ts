// FACT_REPAIR in the Buy, Wait or Skip lane (src/verdictstep.ts), through the step itself with a fake model (no paid
// calls). On 10 Dec 2026 "Hollow Knight at $7.49: buy, wait or skip?" (ep_20261210_220c4501) was thrown away because
// the voice says "$2.99" as "three dollars" and the checker wanted "about three dollars": the verdict lane passed no
// fix to the fact-check, so the repair the other lanes get never ran. A rounded price is now mended and checked
// again; a wrong figure still fails the episode.
import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, type Services } from "../src/pipeline.ts";
import { getEpisode } from "../src/episodes.ts";
import type { VerdictData } from "../src/editorial/verdict.ts";
import { stepScriptVerdict, verdictSelection } from "../src/verdictstep.ts";
import { offerFixes, standingFixed, type Fix, type Resolution } from "../src/factvault/check.ts";
import { FactVault } from "../src/factvault/store.ts";
import { FatalError } from "../src/lib/util.ts";
import { testConfig, testDb, tmpDir } from "./helpers.ts";

const HOLLOW: VerdictData = {
  appId: 367520,
  name: "Hollow Knight",
  year: 2017,
  usd: { final: "$7.49", initial: "$14.99", pct: 50 },
  gbp: "£5.49",
  eur: "7,49€",
  rating: 97,
  reviews: 400_000,
  lowest: "$2.99",
  lowestDate: "2024-06-27",
  checkedAt: "2026-12-10T12:00:00Z",
};

const draft = (lowLine: string) => ({
  hook: "Hollow Knight is $7.49 on Steam right now. Buy, wait or skip?",
  what_you_get:
    "You get a hand-drawn bug kingdom packed with hard bosses, hidden paths and a map you have to earn the slow way.",
  price_line: `Steam has it at $7.49, half off the usual $14.99. ${lowLine}`,
  score_line:
    "Steam reviews sit at 97 percent positive, from around 400,000 players who mostly kept coming back.",
  buy_if: "You love hard bosses",
  pass_if: "You want a gentle story",
  buy_pass_line:
    "Buy it if you love hard bosses and getting lost on purpose. Pass if you want a short and gentle story.",
  verdict_line:
    "At half price, I'd buy it today, because the deepest cut barely saves you more.",
  loop_line: "So is a whole bug kingdom worth less than a lunch?",
  description:
    "Hollow Knight is $7.49 on Steam, half off $14.99. Is it worth it at that price?",
  tags: ["hollow knight"],
});

/** The 10 Dec blocker, word for word. */
const ROUNDED = {
  severity: "blocker",
  quote: "the lowest price CheapShark has ever tracked is three dollars.",
  problem:
    "The supplied historical low is $2.99 across stores. Say '$2.99' or 'about three dollars'; the exact historical price is not shown on screen.",
};

/**
 * The fake model: the writer always returns the same draft (the real failure: the rewrite kept the line), and the
 * fact-check reads the spoken script it is given and blocks the lowest-price line until it is right.
 */
function services(
  db: Services["db"],
  cfg: Services["cfg"],
  lowLine: string,
  check: (spoken: string) => Record<string, unknown> | undefined,
  patch: Partial<ReturnType<typeof draft>> = {},
) {
  const sites: string[] = [];
  const llm = {
    async structured(o: Record<string, unknown>) {
      sites.push(String(o.site));
      if (o.site === "verdict.write") return { ...draft(lowLine), ...patch };
      if (o.site === "factcheck.ranking") {
        const spoken =
          String(o.content ?? "").match(/Script \(spoken\):\n([^\n]*)/)?.[1] ??
          "";
        const issue = check(spoken);
        return issue
          ? { verdict: "fail", issues: [issue], summary: "a figure" }
          : { verdict: "pass", issues: [], summary: "ok" };
      }
      return {};
    },
  };
  const s = {
    db,
    cfg,
    llm,
    now: () => new Date("2026-12-10T12:00:00Z"),
    notify: async () => true,
    findGame: async () => undefined,
    gameFacts: async () => undefined,
    research: async () => undefined,
  } as unknown as Services;
  return { s, sites };
}

async function run(
  lowLine: string,
  check: (spoken: string) => Record<string, unknown> | undefined,
  overrides: Partial<Services["cfg"]> = {},
  patch: Partial<ReturnType<typeof draft>> = {},
  before?: (db: Services["db"]) => Promise<void>,
) {
  const db = await testDb();
  await before?.(db);
  const cfg = testConfig(await tmpDir(), overrides);
  const { s, sites } = services(db, cfg, lowLine, check, patch);
  const pick = verdictSelection([HOLLOW], []);
  assert.ok(pick, "the test game is a valid verdict pick");
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, factcheck_json)
     VALUES ('ep_v', 'series:verdict:2026-12-10', 'selected', $1, 'evergreen', $2)`,
    [
      JSON.stringify({
        headline: pick!.topic.title_idea,
        items: [],
        sources: ["Steam", "CheapShark"],
        hash: "series:verdict:2026-12-10",
        gameHint: "Hollow Knight",
      }),
      JSON.stringify(pick),
    ],
  );
  await advance(s, (await getEpisode(db, "ep_v"))!).catch(() => undefined);
  const ep = (await getEpisode(db, "ep_v"))!;
  const events = await db.query<{
    kind: string;
    data: Record<string, unknown>;
  }>(
    `SELECT kind, detail AS data FROM events WHERE episode_id = 'ep_v' ORDER BY id`,
  );
  return { db, ep, events, sites };
}

const blocksUnhedged = (spoken: string) =>
  /tracked is three dollars/i.test(spoken) ? ROUNDED : undefined;

test("verdict: a price the voice rounds is mended with 'about', checked again and scripted (10 Dec)", async () => {
  const { db, ep, events, sites } = await run(
    "And the lowest price CheapShark has ever tracked is $2.99.",
    blocksUnhedged,
  );
  try {
    assert.equal(ep.status, "scripted", ep.last_error ?? "");
    const script = ep.script_json as unknown as {
      beats: Array<{ narration: string }>;
    };
    assert.equal(
      script.beats[1]!.narration,
      "Steam has it at $7.49, half off the usual $14.99. And the lowest price CheapShark has ever tracked is about $2.99.",
    );
    // Attempt 0, the rewrite's check, and the re-check of the mended script: nothing ships unchecked.
    assert.equal(sites.filter((x) => x === "factcheck.ranking").length, 3);
    const repair = events.find((e) => e.kind === "fact_repair");
    assert.equal(repair?.data.outcome, "repaired");
  } finally {
    await db.close();
  }
});

test("verdict: the same blocker on a figure written in words is mended too", async () => {
  const { db, ep } = await run(
    "And the lowest price CheapShark has ever tracked is three dollars.",
    blocksUnhedged,
  );
  try {
    assert.equal(ep.status, "scripted", ep.last_error ?? "");
    const script = ep.script_json as unknown as {
      beats: Array<{ narration: string }>;
    };
    assert.match(
      script.beats[1]!.narration,
      /tracked is about three dollars\.$/,
    );
  } finally {
    await db.close();
  }
});

test("verdict: a wrong figure is never just hedged, so the episode still fails", async () => {
  const WRONG = {
    severity: "blocker",
    quote: "the lowest price CheapShark has ever tracked is two dollars.",
    problem:
      "The supplied historical low is $2.99. This is not a rounding difference: two dollars is wrong. Say '$2.99' or 'about three dollars'.",
  };
  const { db, ep, events } = await run(
    "And the lowest price CheapShark has ever tracked is two dollars.",
    (spoken) => (/two dollars/i.test(spoken) ? WRONG : undefined),
  );
  try {
    assert.notEqual(ep.status, "scripted");
    assert.match(
      ep.last_error ?? "",
      /fact-check still failing after a rewrite/,
    );
    assert.ok(
      !events.some(
        (e) => e.kind === "fact_repair" && e.data.outcome === "repaired",
      ),
    );
  } finally {
    await db.close();
  }
});

test("verdict: FACT_REPAIR off, the rounded price fails as it did on 10 Dec", async () => {
  const { db, ep } = await run(
    "And the lowest price CheapShark has ever tracked is $2.99.",
    blocksUnhedged,
    { factRepair: false },
  );
  try {
    assert.notEqual(ep.status, "scripted");
    assert.match(
      ep.last_error ?? "",
      /fact-check still failing after a rewrite/,
    );
  } finally {
    await db.close();
  }
});

test("verdict: a wrong figure with no word about rounding is never hedged and never ships", async () => {
  const WRONG = {
    severity: "blocker",
    quote: "the lowest price CheapShark has ever tracked is two dollars.",
    problem:
      "Two dollars is wrong; the supplied historical low is $2.99. Say '$2.99' or 'about three dollars'.",
  };
  const { db, ep, events } = await run(
    "And the lowest price CheapShark has ever tracked is two dollars.",
    (spoken) => (/two dollars/i.test(spoken) ? WRONG : undefined),
  );
  try {
    const repairs = events
      .filter((e) => e.kind === "fact_repair")
      .flatMap((e) => (e.data.repairs ?? []) as Array<{ kind: string }>);
    assert.ok(!repairs.some((r) => r.kind === "rounding"), JSON.stringify(repairs));
    // FACT_REPAIR cuts the wrong side sentence (as in the other lanes) and the re-check passes: never kept or hedged.
    assert.equal(ep.status, "scripted", ep.last_error ?? "");
    assert.deepEqual(repairs.map((r) => r.kind), ["drop_sentence"]);
    const script = ep.script_json as unknown as { beats: Array<{ narration: string }> };
    assert.equal(script.beats[1]!.narration, "Steam has it at $7.49, half off the usual $14.99.");
    assert.doesNotMatch(JSON.stringify(ep.script_json), /two dollars/);
  } finally {
    await db.close();
  }
});

test("verdict: the Fact Vault's fixes are refused, so the draft keeps only what was checked", async () => {
  const db = await testDb();
  const cfg = testConfig(await tmpDir());
  const lowLine = "And the lowest price CheapShark has ever tracked is $2.99.";
  const { s } = services(db, cfg, lowLine, () => undefined);
  const pick = verdictSelection([HOLLOW], [])!;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, factcheck_json)
     VALUES ('ep_vv', 'series:verdict:x', 'selected', $1, 'evergreen', $2)`,
    [JSON.stringify({ headline: "x", items: [], sources: [], hash: "series:verdict:x" }), JSON.stringify(pick)],
  );
  const took: number[] = [];
  try {
    await stepScriptVerdict(s, (await getEpisode(db, "ep_vv"))!, async (_script, _attempt, _data, fix) => {
      took.push(fix([{ from: lowLine, to: "And the lowest price is $7.49.", factId: 1, why: "vault: store price" }]));
      return [];
    });
    assert.deepEqual(took, [0]);
    const ep = (await getEpisode(db, "ep_vv"))!;
    assert.equal(ep.status, "scripted");
    const script = ep.script_json as unknown as { beats: Array<{ narration: string }> };
    assert.match(script.beats[1]!.narration, /tracked is \$2\.99\.$/);
  } finally {
    await db.close();
  }
});

test("standingFixed: a vault fix the draft did not take leaves its blocker standing", () => {
  const fx = (from: string) => ({ from, to: "x", factId: 1, why: "vault" });
  const a = fx("a");
  const b = fx("b");
  const res = (fixes: Array<ReturnType<typeof fx>>) =>
    ({ blocker: { quote: "q", problem: "p" }, status: "fixed", judged: [], fixes, why: "" }) as unknown as Resolution;
  const ra = res([a]);
  const rb = res([b]);
  assert.deepEqual(standingFixed([ra, rb], new Set([b])), [rb]);
  assert.deepEqual(standingFixed([ra, rb], new Set()), []);
  assert.deepEqual(standingFixed([ra, rb], undefined), [ra, rb]);
});

test("verdict: a wrong figure on a line that cannot be cut fails the episode", async () => {
  const WRONG = {
    severity: "blocker",
    quote: "the lowest price ever tracked was two dollars.",
    problem: "Two dollars is wrong; the supplied historical low is $2.99. Say '$2.99' or 'about three dollars'.",
  };
  const { db, ep } = await run(
    "",
    (spoken) => (/two dollars/i.test(spoken) ? WRONG : undefined),
    {},
    {
      price_line: "Steam has it at $7.49, half off the usual $14.99.",
      loop_line: "And the lowest price ever tracked was two dollars.",
    },
  );
  try {
    assert.equal(ep.status, "failed");
    assert.match(ep.last_error ?? "", /fact-check still failing after a rewrite/);
  } finally {
    await db.close();
  }
});

/** stepScriptVerdict on its own, with the adjudicator given (the writer returns the test draft, patched). */
async function direct(
  adjudicate: Parameters<typeof stepScriptVerdict>[2],
  patch: Partial<ReturnType<typeof draft>> = {},
) {
  const db = await testDb();
  const lowLine = "And the lowest price CheapShark has ever tracked is $2.99.";
  const { s, sites } = services(db, testConfig(await tmpDir()), lowLine, () => undefined, patch);
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, factcheck_json)
     VALUES ('ep_d', 'series:verdict:d', 'selected', $1, 'evergreen', $2)`,
    [JSON.stringify({ headline: "x", items: [], sources: [], hash: "series:verdict:d" }), JSON.stringify(verdictSelection([HOLLOW], [])!)],
  );
  const error = await stepScriptVerdict(s, (await getEpisode(db, "ep_d"))!, adjudicate).then(
    () => undefined,
    (e: unknown) => e as Error,
  );
  return { db, ep: (await getEpisode(db, "ep_d"))!, error, sites };
}

test("verdict: blockers left at the last check fail the step; no rewrite ships unchecked", async () => {
  const { db, ep, error, sites } = await direct(async (_s, attempt) => [`Fact-check: "x" - still wrong ${attempt}`]);
  try {
    assert.ok(error instanceof FatalError, String(error));
    assert.match(error!.message, /still failing after a rewrite: Fact-check: "x" - still wrong 1/);
    assert.equal(ep.status, "selected");
    // The first draft and one rewrite after attempt 0; none after the last check.
    assert.equal(sites.filter((x) => x === "verdict.write").length, 2);
  } finally {
    await db.close();
  }
});

test("verdict: a fact repair that lands nowhere does not count as a repair", async () => {
  const { db, error } = await direct(
    async (_s, attempt, _d, fix) => {
      if (attempt === 0) assert.equal(fix([{ from: "not in the draft", to: "x", factId: 0, why: "fact repair" }]), 0);
      return [];
    },
    // A hook without the price fails the last house check, so the step throws with its reason.
    { hook: "Hollow Knight is on sale on Steam right now. Buy, wait or skip?" },
  );
  try {
    assert.match(error?.message ?? "", /^verdict script not fit to voice: /);
  } finally {
    await db.close();
  }
});

test("offerFixes: the same fix from two resolutions lands once and is not counted as missed", () => {
  const fx = (from: string, to: string): Fix => ({ from, to, factId: 1, why: "vault" });
  const a1 = fx("two dollars", "$1.99");
  const a2 = fx("two dollars", "$1.99");
  const clash = fx("two dollars", "$2.49");
  let text = "It costs two dollars.";
  const apply = (f: Fix[]) => {
    const n = text.split(f[0]!.from).length - 1;
    text = text.split(f[0]!.from).join(f[0]!.to);
    return n;
  };
  const r = offerFixes([a1, a2, clash], apply);
  assert.equal(text, "It costs $1.99.");
  assert.deepEqual(r.landed, [a1]);
  assert.deepEqual([...r.missed], [clash]);
  const res = (fixes: Fix[]) =>
    ({ blocker: { quote: "q", problem: "p" }, status: "fixed", judged: [], fixes, why: "" }) as unknown as Resolution;
  const [ra, rb, rc] = [res([a1]), res([a2]), res([clash])];
  assert.deepEqual(standingFixed([ra, rb, rc], r.missed), [rc]);
});

test("verdict: under FACT_VAULT=enforce the vault's fix is refused through the real fact-check, so its blocker stands", async () => {
  const BLOCK = {
    severity: "blocker",
    quote: "Hollow Knight brings better value at two dollars",
    problem: "The supplied price is $7.49. Use that price or explicitly qualify $2 as approximate.",
  };
  const { db, ep, events } = await run(
    "And the lowest price CheapShark has ever tracked is $2.99.",
    (spoken) => (/value at two dollars/i.test(spoken) ? BLOCK : undefined),
    { factVault: "enforce", factRepair: false },
    {
      what_you_get:
        "Hollow Knight brings better value at two dollars. You get a hand-drawn bug kingdom packed with hard bosses and hidden paths.",
    },
    async (db) => {
      await new FactVault(db).addFact({
        entity: { kind: "game", name: "Hollow Knight" },
        kind: "price",
        claim: "Hollow Knight costs $7.49",
        value: "$7.49",
        valueJson: { amount: 7.49, currency: "USD" },
        sourceUrl: "https://store.steampowered.com/app/367520/",
        sourceType: "store_page",
        origin: "seed",
        confidence: 0.9,
        checkedAt: new Date("2026-12-10T12:00:00Z"),
      });
    },
  );
  try {
    // The vault did settle the blocker with a fix (so enforce really ran)...
    const vault = events.filter((e) => e.kind === "factvault");
    assert.ok(vault.length >= 1, "the vault settled the blocker");
    assert.ok(((vault[0]!.data.fixes ?? []) as unknown[]).length >= 1, JSON.stringify(vault[0]!.data));
    // ...and the verdict lane refused it: the blocker stood through both checks and the episode failed.
    assert.equal(ep.status, "failed");
    assert.match(ep.last_error ?? "", /fact-check still failing after a rewrite: Fact-check: "Hollow Knight brings better value/);
  } finally {
    await db.close();
  }
});
