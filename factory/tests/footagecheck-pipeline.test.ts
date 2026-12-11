// LONG_FOOTAGE_PRECHECK in the pipeline: a long video that cannot be pictured is dropped before the narrator is asked
// (three long videos died on the empty slate after hours of narration, 10-11 Dec 2026), its slot goes back, and the
// long ranking pick leaves its topic out for LONG_FOOTAGE_SKIP_DAYS.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { advance, episodeDir, maybeSelectLongform, type Services } from "../src/pipeline.ts";
import { getEpisode } from "../src/episodes.ts";
import type { Llm } from "../src/editorial/llm.ts";
import { goodScript, testConfig, testDb, tmpDir } from "./helpers.ts";

const ranking = () => {
  const base = goodScript();
  return {
    ...base,
    evergreen_format: "ranking" as const,
    runtime: "long" as const,
    entries: [
      { rank: 2, game_title: "The Legend of Zelda: Spirit Tracks", steam_search_term: "Spirit Tracks", year: 2009, platforms: "Nintendo DS" },
      { rank: 1, game_title: "The Legend of Zelda: Phantom Hourglass", steam_search_term: "Phantom Hourglass", year: 2007, platforms: "Nintendo DS" },
    ],
  };
};

async function rigVoice(findGame: Services["findGame"], archive: () => Promise<number> = async () => 0) {
  const db = await testDb();
  const cfg = testConfig(await tmpDir(), { longformEnabled: true, longFootagePrecheck: true, longMovingMin: 0.85 });
  const notes: string[] = [];
  let voiced = 0;
  const s = {
    db,
    cfg,
    now: () => new Date("2026-12-11T08:00:00Z"),
    notify: async (n: { content: string }) => (notes.push(n.content), true),
    findGame,
    footageProbes: () => ({ scene: async () => 0, own: async () => 0, archive }),
    synthesise: async () => {
      voiced++;
      throw new Error("no narrator available (local: local voice server is not running at http://10.77.0.1:8766)");
    },
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, factcheck_json, lane, slot_at)
     VALUES ('ep_long', 'h_long', 'scripted', $1, $2, '{}', 'longform', '2026-12-12T17:00:00Z')`,
    [JSON.stringify({ headline: "Zelda on the DS, Ranked", gameHint: "The Legend of Zelda on the DS", items: [] }), JSON.stringify(ranking())],
  );
  return { db, s, notes, voiced: () => voiced };
}

test("a written long ranking with nothing to show is dropped before the narrator, its slot released", async () => {
  const { db, s, notes, voiced } = await rigVoice(async () => undefined);
  await advance(s, (await getEpisode(db, "ep_long"))!);
  const ep = (await getEpisode(db, "ep_long"))!;
  assert.equal(ep.status, "rejected");
  assert.match(ep.last_error ?? "", /not enough footage before the voice/);
  assert.equal(voiced(), 0, "no narrator time is spent");
  const [ev] = await db.query<{ detail: { theme: string; stage: string; share: number } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_skipped' AND episode_id = 'ep_long'`,
  );
  assert.equal(ev!.detail.theme, "The Legend of Zelda on the DS");
  assert.equal(ev!.detail.stage, "before the voice");
  assert.equal(ev!.detail.share, 0);
  assert.equal(notes.filter((n) => /no narrator time spent/.test(n)).length, 1);
  await db.close();
});

test("a written long ranking with footage to be had goes on to the narrator, and is measured once", async () => {
  let asked = 0;
  const { db, s, voiced } = await rigVoice(async (term) => {
    asked++;
    return {
      appId: 1,
      name: term,
      details: { release_date: { date: /Spirit/.test(term) ? "7 Dec, 2009" : "1 Oct, 2007" }, movies: Array.from({ length: 12 }, () => ({})) },
    };
  });
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1);
  const checks = await db.query<{ detail: { pass: boolean; stage: string } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_check' AND episode_id = 'ep_long'`,
  );
  assert.deepEqual(checks.map((c) => [c.detail.stage, c.detail.pass]), [["voice", true]]);
  const n = asked;
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(asked, n, "a passed video is not measured again while it waits for a narrator");
  await db.close();
});

test("an outage during the check never drops a video: it goes on to the narrator", async () => {
  const { db, s, voiced } = await rigVoice(
    async () => undefined,
    async () => {
      throw new Error("archive.org HTTP 503");
    },
  );
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1);
  const [ev] = await db.query<{ detail: { pass: boolean; inconclusive: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_check' AND episode_id = 'ep_long'`,
  );
  assert.deepEqual([ev!.detail.pass, ev!.detail.inconclusive], [false, true]);
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_skipped'`)).length, 0);
  await db.close();
});

test("a video with narration already made is never dropped by the check", async () => {
  const { db, s, voiced } = await rigVoice(async () => undefined);
  const takes = path.join(episodeDir(s.cfg, "ep_long"), "takes");
  await fs.mkdir(takes, { recursive: true });
  await fs.writeFile(path.join(takes, "take_0.wav"), "x");
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1);
  await db.close();
});

test("the switch off leaves a long video to the narrator as before", async () => {
  const { db, s, voiced } = await rigVoice(async () => undefined);
  (s.cfg as { longFootagePrecheck: boolean }).longFootagePrecheck = false;
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1);
  await db.close();
});

test("the long ranking pick leaves out a topic dropped for want of footage, for LONG_FOOTAGE_SKIP_DAYS", async () => {
  const db = await testDb();
  const cfg = testConfig(await tmpDir(), {
    longformEnabled: true,
    longformDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    longformSlot: "17:00",
    longLeadMinutes: 30 * 60,
    timezone: "Europe/London",
    demandCheck: false,
    sequelWinners: false,
    longFootagePrecheck: true,
    longFootageSkipDays: 14,
  });
  const llm: Llm = {
    async structured() {
      return {
        candidate_index: 0,
        format: "ranking",
        theme: "The Legend of Zelda",
        title_idea: "Ranking EVERY Zelda Game",
        criterion: "how well each one holds up today",
        reason: "a big series",
      } as never;
    },
  };
  const s = {
    db,
    cfg,
    llm,
    now: () => new Date("2026-12-11T12:00:00Z"),
    notify: async () => undefined,
    trending: async () => [],
    discoverEvergreen: async () => [
      { name: "The Legend of Zelda", source: "franchise seed" },
      { name: "Resident Evil", source: "franchise seed" },
    ],
    searchDemand: async () => [],
  } as unknown as Services;
  // Dropped ten days ago: past the two days a failure is left out for, inside the fourteen.
  await db.query(
    `INSERT INTO events (episode_id, kind, detail, created_at) VALUES (NULL, 'long_footage_skipped', $1, '2026-12-01T12:00:00Z')`,
    [JSON.stringify({ theme: "The Legend of Zelda, the top-down games (1986 original through Echoes of Wisdom)", stage: "after its plan" })],
  );
  const id = await maybeSelectLongform(s);
  assert.ok(id);
  const [ep] = await db.query<{ hint: string }>(`SELECT story_json->>'gameHint' AS hint FROM episodes WHERE id = $1`, [id]);
  assert.equal(ep!.hint, "Resident Evil");
  await db.close();
});

test("LONG_FOOTAGE_PRECHECK_MIN sets the precheck's bar apart from the render's LONG_MOVING_MIN", async () => {
  const { loadConfig } = await import("../src/config.ts");
  const keep = process.env.LONG_FOOTAGE_PRECHECK_MIN;
  try {
    delete process.env.LONG_FOOTAGE_PRECHECK_MIN;
    assert.equal(loadConfig().longFootagePrecheckMin, undefined);
    process.env.LONG_FOOTAGE_PRECHECK_MIN = "0.5";
    assert.equal(loadConfig().longFootagePrecheckMin, 0.5);
  } finally {
    if (keep === undefined) delete process.env.LONG_FOOTAGE_PRECHECK_MIN;
    else process.env.LONG_FOOTAGE_PRECHECK_MIN = keep;
  }
  // Half the entries pictured: under LONG_MOVING_MIN 0.85, over a precheck bar of 0.4.
  const { db, s, voiced } = await rigVoice(async (term) =>
    /Spirit/.test(term)
      ? { appId: 1, name: term, details: { release_date: { date: "7 Dec, 2009" }, movies: Array.from({ length: 12 }, () => ({})) } }
      : undefined,
  );
  (s.cfg as { longFootagePrecheckMin?: number; longFootageBareMax: number }).longFootagePrecheckMin = 0.4;
  (s.cfg as { longFootageBareMax: number }).longFootageBareMax = 0.5;
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1);
  await db.close();
});
