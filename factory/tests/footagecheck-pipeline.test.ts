// LONG_FOOTAGE_PRECHECK in the pipeline: a long video that cannot be pictured is dropped before the narrator is asked
// (three long videos died on the empty slate after hours of narration, 10-11 Dec 2026), its slot goes back, and the
// long ranking pick leaves its topic out for LONG_FOOTAGE_SKIP_DAYS.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  advance,
  docScriptedFactcheck,
  episodeDir,
  FOOTAGE_DROPS_PER_SLOT,
  footageDropAllowed,
  maybeSelectDocumentary,
  maybeSelectLongform,
  type Services,
} from "../src/pipeline.ts";
import { excludeSkipped, type DocScore } from "../src/docpick.ts";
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

/** A long ranking the picker chose: the only kind the precheck may drop (footageDropAllowed). */
const PICKED = { topic: { theme: "The Legend of Zelda on the DS", title_idea: "Zelda on the DS, Ranked", criterion: "c" } };

async function rigVoice(
  findGame: Services["findGame"],
  archive: () => Promise<number> = async () => 0,
  factcheck: unknown = PICKED,
  strictFind?: Services["findGame"],
) {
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
    footageProbes: () => ({ scene: async () => 0, own: async () => 0, archive, ...(strictFind ? { findGame: strictFind } : {}) }),
    synthesise: async () => {
      voiced++;
      throw new Error("no narrator available (local: local voice server is not running at http://10.77.0.1:8766)");
    },
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, factcheck_json, lane, slot_at)
     VALUES ('ep_long', 'h_long', 'scripted', $1, $2, $3, 'longform', '2026-12-12T17:00:00Z')`,
    [
      JSON.stringify({ headline: "Zelda on the DS, Ranked", gameHint: "The Legend of Zelda on the DS", items: [] }),
      JSON.stringify(ranking()),
      JSON.stringify(factcheck),
    ],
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
  const [ev] = await db.query<{ detail: { theme: string; stage: string; share: number; slot_at: string } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_skipped' AND episode_id = 'ep_long'`,
  );
  assert.equal(ev!.detail.theme, "The Legend of Zelda on the DS");
  assert.equal(ev!.detail.slot_at, "2026-12-12T17:00:00.000Z", "the slot, for the drop cap");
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
    assert.equal(loadConfig().longFootagePrecheckMin, 0.5, "0.5 by default, whatever LONG_MOVING_MIN is");
    process.env.LONG_FOOTAGE_PRECHECK_MIN = "0.4";
    assert.equal(loadConfig().longFootagePrecheckMin, 0.4);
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

// Review of 11 Dec 2026: what may be dropped, what never is, and how often one slot may lose a topic.

test("only a picked long video may be dropped for footage: a planned or series film never is", () => {
  assert.equal(footageDropAllowed(PICKED), true, "a ranking the picker chose");
  assert.equal(footageDropAllowed({ doc: true, topic: { franchise: "Cyberpunk 2077", kind: "story" } }), true, "a picked documentary");
  assert.equal(footageDropAllowed({ doc: true, fixed_slot: true, topic: { franchise: "Cyberpunk 2077" } }), false, "planned for its slot");
  for (const k of ["format", "planned", "roster", "recap", "guide", "retro"])
    assert.equal(footageDropAllowed({ doc: true, topic: { franchise: "X", [k]: k === "format" ? "everygame" : {} } }), false, k);
  assert.equal(footageDropAllowed({ recap: true, stories: ["a"] }), false, "a weekly recap");
  assert.equal(footageDropAllowed({ explained: true, story: {} }), false, "an explainer");
  assert.equal(footageDropAllowed({ gta_guide: { kind: "cars" } }), false, "a GTA guide");
  assert.equal(footageDropAllowed({}), false, "no topic");
  // As written by the documentary step: a run's documentary keeps its reason even without the mark.
  assert.equal(
    footageDropAllowed({ doc: true, topic: { franchise: "Cyberpunk 2077", kind: "story", franchise_index: -1, story_index: -1, reason: "Planned in the launch run" }, words: 4000, sources: [], warnings: [] }),
    false,
    "a run's documentary once written",
  );
  assert.equal(footageDropAllowed(null), false);
});

test("a planned film short of footage is never dropped: noted once, then made, and not measured again", async () => {
  const { db, s, notes, voiced } = await rigVoice(async () => undefined, async () => 0, {
    doc: true,
    fixed_slot: true,
    topic: { franchise: "The Legend of Zelda", title_idea: "t", angle: "a", reason: "r", kind: "story", franchise_index: -1, story_index: -1 },
  });
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted");
  assert.equal(voiced(), 1, "the narrator is asked");
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(voiced(), 2);
  assert.equal(notes.filter((n) => /made anyway/.test(n)).length, 1, "one note");
  const checks = await db.query<{ detail: { kept?: boolean; pass: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_check' AND episode_id = 'ep_long'`,
  );
  assert.deepEqual(checks.map((c) => [c.detail.pass, c.detail.kept]), [[false, true]], "measured once");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_skipped'`)).length, 0);
  await db.close();
});

test("a finished narration is never dropped: its voice file or a voice event is enough", async () => {
  {
    const { db, s, voiced } = await rigVoice(async () => undefined);
    const dir = episodeDir(s.cfg, "ep_long");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "voice.mp3"), "x");
    await advance(s, (await getEpisode(db, "ep_long"))!);
    assert.notEqual((await getEpisode(db, "ep_long"))!.status, "rejected");
    assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_check'`)).length, 0, "not measured");
    assert.ok(voiced() <= 1);
    await db.close();
  }
  {
    const { db, s } = await rigVoice(async () => undefined);
    await db.query(`INSERT INTO events (episode_id, kind, detail) VALUES ('ep_long', 'voice', '{}')`);
    await advance(s, (await getEpisode(db, "ep_long"))!);
    assert.notEqual((await getEpisode(db, "ep_long"))!.status, "rejected");
    assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_check'`)).length, 0, "not measured");
    await db.close();
  }
});

test("the strict Steam lookup is used, and its inconclusive answer is kept 6 hours before Steam is asked again", async () => {
  let loose = 0;
  let strict = 0;
  const { db, s, voiced } = await rigVoice(
    // The loose lookup would say "a page with trailers": it must not be the one asked.
    async (term) => (loose++, { appId: 1, name: term, details: { movies: Array.from({ length: 12 }, () => ({})) } }),
    async () => 0,
    PICKED,
    async () => {
      strict++;
      throw new Error("Steam search answered HTTP 429");
    },
  );
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(loose, 0, "the loose lookup is not asked");
  assert.ok(strict > 0);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted", "a refused Steam is not 'no page'");
  assert.equal(voiced(), 1);
  const [ev] = await db.query<{ detail: { inconclusive: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_check' AND episode_id = 'ep_long'`,
  );
  assert.equal(ev!.detail.inconclusive, true);
  const asked = strict;
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(strict, asked, "a retry inside 6 hours does not ask Steam again");
  (s as { now: () => Date }).now = () => new Date("2026-12-11T15:00:00Z");
  await db.query(`UPDATE events SET created_at = '2026-12-11T08:00:00Z' WHERE kind = 'long_footage_check'`);
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.ok(strict > asked, "after 6 hours it is measured again");
  await db.close();
});

test("a long ranking whose plan cannot be pictured is dropped after its plan, before any entry is written", async () => {
  const db = await testDb();
  const cfg = testConfig(await tmpDir(), { longformEnabled: true, longFootagePrecheck: true });
  const sites: string[] = [];
  const plan = {
    theme: "Zelda",
    title: "Every Zelda Game, Ranked",
    criterion: "How well each one plays today",
    intro: { narration: "A sword in a cave.", on_screen: "Hyrule's best" },
    outro: { narration: "G1 wins.", on_screen: "G1 wins" },
    youtube: { title: "Every Zelda Game, Ranked", description: "Every Zelda game ranked.", tags: [], thumb_text: "NOT OCARINA?" },
    entries: [3, 2, 1].map((rank) => ({
      rank,
      game_title: `G${rank}`,
      steam_search_term: `G${rank}`,
      year: 2010,
      platforms: "Switch",
      verdict_chip: "Holds up",
      angle: "a",
    })),
  };
  const notes: string[] = [];
  const s = {
    db,
    cfg,
    llm: {
      async structured(o: { site: string }) {
        sites.push(o.site);
        return o.site === "longform.plan" ? plan : {};
      },
    },
    now: () => new Date("2026-12-11T08:00:00Z"),
    notify: async (n: { content: string }) => (notes.push(n.content), true),
    findGame: async () => undefined,
    gameFacts: async () => undefined,
    research: async () => undefined,
    footageProbes: () => ({ scene: async () => 0, own: async () => 0, findGame: async () => undefined }),
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, factcheck_json, slot_at)
     VALUES ('ep_lf', 'longform:lf', 'selected', $1, 'longform', $2, '2026-12-12T17:00:00Z')`,
    [
      JSON.stringify({ headline: "Zelda", items: [], sources: [], hash: "longform:lf", gameHint: "Zelda" }),
      JSON.stringify({ topic: { theme: "Zelda", title_idea: "Every Zelda Game, Ranked", criterion: "c", format: "ranking" } }),
    ],
  );
  await advance(s, (await getEpisode(db, "ep_lf"))!).catch(() => undefined);
  const ep = (await getEpisode(db, "ep_lf"))!;
  assert.equal(ep.status, "rejected");
  assert.match(ep.last_error ?? "", /not enough footage after its plan/);
  assert.equal(sites.filter((x) => x === "longform.write").length, 0, "no entry is written");
  const [ev] = await db.query<{ detail: { stage: string; theme: string; slot_at: string } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_skipped' AND episode_id = 'ep_lf'`,
  );
  assert.deepEqual([ev!.detail.stage, ev!.detail.theme, ev!.detail.slot_at], ["after its plan", "Zelda", "2026-12-12T17:00:00.000Z"]);
  assert.equal(notes.filter((n) => /no narrator time spent/.test(n)).length, 1);
  await db.close();
});

/** The long ranking pick of the skip-days test, on a fresh database. */
async function rankingPick() {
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
  let asked = 0;
  const s = {
    db,
    cfg,
    llm: {
      async structured() {
        asked++;
        return {
          candidate_index: 0,
          format: "ranking",
          theme: "Resident Evil",
          title_idea: "Ranking EVERY Resident Evil Game",
          criterion: "how well each one holds up today",
          reason: "a big series",
        } as never;
      },
    },
    now: () => new Date("2026-12-11T12:00:00Z"),
    notify: async () => undefined,
    trending: async () => [],
    discoverEvergreen: async () => [{ name: "Resident Evil", source: "franchise seed" }],
    searchDemand: async () => [],
  } as unknown as Services;
  const drop = (slot: string, extra: Record<string, unknown> = {}) =>
    db.query(`INSERT INTO events (episode_id, kind, detail, created_at) VALUES (NULL, 'long_footage_skipped', $1, '2026-12-11T10:00:00Z')`, [
      JSON.stringify({ theme: `Topic ${Math.random()}`, stage: "before the voice", slot_at: slot, ...extra }),
    ]);
  return { db, s, drop, asked: () => asked };
}

test("a slot that lost three topics to footage is left empty, with one event, and no more picks", async () => {
  assert.equal(FOOTAGE_DROPS_PER_SLOT, 3);
  const slot = "2026-12-11T17:00:00.000Z";
  {
    const { db, s, drop, asked } = await rankingPick();
    for (let i = 0; i < FOOTAGE_DROPS_PER_SLOT; i++) await drop(slot);
    assert.equal(await maybeSelectLongform(s), undefined);
    assert.equal(await maybeSelectLongform(s), undefined);
    assert.equal(asked(), 0, "no topic is asked for");
    const left = await db.query<{ detail: { slot_at: string; drops: number } }>(`SELECT detail FROM events WHERE kind = 'long_footage_slot_left'`);
    assert.deepEqual(left.map((l) => [l.detail.slot_at, l.detail.drops]), [[slot, 3]], "one event");
    await db.close();
  }
  {
    // Two drops at this slot (and one at another) leave it open.
    const { db, s, drop } = await rankingPick();
    await drop(slot);
    await drop(slot);
    await drop("2026-12-10T17:00:00.000Z");
    assert.ok(await maybeSelectLongform(s), "the slot is picked for again");
    await db.close();
  }
});

test("a documentary drop never takes a ranking of its series off the long ranking pick", async () => {
  const { db, s } = await rankingPick();
  await db.query(`INSERT INTO events (episode_id, kind, detail, created_at) VALUES (NULL, 'long_footage_skipped', $1, '2026-12-10T12:00:00Z')`, [
    JSON.stringify({ theme: "Resident Evil", stage: "before the voice", documentary: true }),
  ]);
  const id = await maybeSelectLongform(s);
  assert.ok(id);
  const [ep] = await db.query<{ hint: string }>(`SELECT story_json->>'gameHint' AS hint FROM episodes WHERE id = $1`, [id]);
  assert.equal(ep!.hint, "Resident Evil");
  await db.close();
});

test("the breakout picker leaves out a subject dropped for footage, as it does a film already made", () => {
  const score = (subject: string, total: number, aliases: string[] = []) =>
    ({ candidate: { subject, aliases, kind: "story", index: 0, angle: "", steam: "" }, total, parts: {}, notes: [] }) as unknown as DocScore;
  const ranked = [score("Cyberpunk 2077", 9, ["Cyberpunk"]), score("Half-Life 2", 8), score("Halo", 7)];
  const out = excludeSkipped(ranked, ["cyberpunk"]);
  assert.deepEqual(out.map((x) => [x.candidate.subject, !!x.excluded]), [["Half-Life 2", false], ["Halo", false], ["Cyberpunk 2077", true]]);
  assert.match(out[2]!.excluded ?? "", /footage/);
  assert.equal(excludeSkipped(ranked, []), ranked);
});

test("a picked documentary is not measured at its pick; a dropped franchise is left out and three drops leave the slot", async () => {
  const run = async (dropsAtSlot: number) => {
    const db = await testDb();
    const cfg = testConfig(await tmpDir(), {
      longformEnabled: true,
      docEnabled: true,
      docBreakoutPicker: false,
      docDays: ["fri"],
      docWeeks: [1, 2, 3, 4, 5],
      docSlot: "19:00",
      surplusDocDays: [],
      longFootagePrecheck: true,
      longFootageSkipDays: 14,
    });
    const prompts: string[] = [];
    let lookups = 0;
    const s = {
      db,
      cfg,
      now: () => new Date("2026-12-11T10:00:00Z"),
      notify: async () => true,
      findGame: async () => (lookups++, undefined),
      footageProbes: () => (lookups++, {}),
      trending: async () => [],
      searchDemand: async () => [],
      discover: async () => [],
      llm: {
        async structured(o: { content?: string; system?: string }) {
          prompts.push(`${o.system ?? ""}\n${o.content ?? ""}`);
          // A story of one game (Grand Theft Auto VI): the old pick-time check would have measured it.
          return { kind: "story", franchise_index: -1, story_index: 0, title_idea: "The Story", angle: "a", reason: "r" };
        },
      },
    } as unknown as Services;
    await db.query(`INSERT INTO events (episode_id, kind, detail, created_at) VALUES (NULL, 'long_footage_skipped', $1, '2026-12-10T12:00:00Z')`, [
      JSON.stringify({ theme: "Cyberpunk 2077", stage: "before the voice", documentary: true }),
    ]);
    for (let i = 0; i < dropsAtSlot; i++)
      await db.query(`INSERT INTO events (episode_id, kind, detail) VALUES (NULL, 'long_footage_skipped', $1)`, [
        JSON.stringify({ theme: `Doc ${i}`, stage: "before the voice", documentary: true, slot_at: "2026-12-11T19:00:00.000Z" }),
      ]);
    const id = await maybeSelectDocumentary(s);
    const fc = id ? ((await getEpisode(db, id))!.factcheck_json as { fixed_slot?: boolean }) : undefined;
    await db.close();
    return { id, prompts, fc, lookups };
  };
  const open = await run(0);
  assert.ok(open.id, "a documentary is picked");
  assert.equal(open.lookups, 0, "no footage lookup at the pick");
  assert.equal(open.fc?.fixed_slot, undefined, "a picked one may be dropped before the voice");
  assert.ok(open.prompts.some((p) => p.includes("Cyberpunk 2077")), "the dropped franchise is named as covered");
  const spent = await run(3);
  assert.equal(spent.id, undefined, "three drops at the slot: no documentary is begun");
  assert.equal(spent.prompts.length, 0, "and no topic is asked for");
});

test("a documentary planned for its slot is marked fixed, so the precheck never drops it", async () => {
  const db = await testDb();
  const data = await tmpDir();
  const runFile = path.join(data, "run.json");
  await fs.writeFile(
    runFile,
    JSON.stringify([
      { kind: "doc", date: "2026-12-11", slot: "17:00", make_hours_before: 16, title: "The Story of a Game", franchise: "Cyberpunk 2077", wiki: "Cyberpunk 2077", angle: "How it was made" },
    ]),
  );
  const cfg = testConfig(data, { longformEnabled: true, docEnabled: true, docBreakoutPicker: false, docWeeks: [], surplusDocDays: [], shortRunFile: runFile, longFootagePrecheck: true });
  const s = {
    db,
    cfg,
    now: () => new Date("2026-12-11T02:00:00Z"),
    notify: async () => true,
    findGame: async () => assert.fail("no Steam lookup at the pick"),
  } as unknown as Services;
  // Even three drops at its slot never stop a planned film.
  for (let i = 0; i < 3; i++)
    await db.query(`INSERT INTO events (episode_id, kind, detail) VALUES (NULL, 'long_footage_skipped', $1)`, [
      JSON.stringify({ theme: `Doc ${i}`, stage: "before the voice", slot_at: "2026-12-11T17:00:00.000Z" }),
    ]);
  const id = await maybeSelectDocumentary(s);
  assert.ok(id);
  const fc = (await getEpisode(db, id!))!.factcheck_json;
  assert.equal((fc as { fixed_slot?: boolean }).fixed_slot, true);
  assert.equal(footageDropAllowed(fc), false);
  await db.close();
});

test("the documentary step keeps a planned film's mark when it writes the script", () => {
  const fields = { doc: true, topic: { franchise: "Cyberpunk 2077" }, words: 4000 };
  const planned = docScriptedFactcheck({ doc: true, fixed_slot: true, topic: {} }, fields);
  assert.equal(planned.fixed_slot, true);
  assert.equal(footageDropAllowed(planned), false);
  const picked = docScriptedFactcheck({ doc: true, topic: {} }, fields);
  assert.equal(picked.fixed_slot, undefined);
  assert.equal(footageDropAllowed(picked), true);
});

test("the breakout picker, through the documentary pick, leaves out a subject dropped for footage", async () => {
  const { pickBreakoutDoc } = await import("../src/docpick.ts");
  const base = {
    now: () => new Date("2026-12-11T10:00:00Z"),
    findGame: async () => undefined,
    gameFacts: async () => undefined,
    research: async () => undefined,
  };
  const db0 = await testDb();
  const first = await pickBreakoutDoc({ db: db0, cfg: { docPickLookups: 0 }, ...base } as never);
  await db0.close();
  assert.ok(first);
  const top = first!.topic.franchise;
  const again = await (async () => {
    const db = await testDb();
    const cfg = testConfig(await tmpDir(), {
      longformEnabled: true,
      docEnabled: true,
      docBreakoutPicker: true,
      docPickLookups: 0,
      docDays: ["fri"],
      docWeeks: [1, 2, 3, 4, 5],
      docSlot: "19:00",
      surplusDocDays: [],
      longFootagePrecheck: true,
      longFootageSkipDays: 14,
      sequelWinners: false,
    });
    await db.query(`INSERT INTO events (episode_id, kind, detail, created_at) VALUES (NULL, 'long_footage_skipped', $1, '2026-12-10T12:00:00Z')`, [
      JSON.stringify({ theme: top, stage: "before the voice", documentary: true }),
    ]);
    const s = {
      db,
      cfg,
      ...base,
      notify: async () => true,
      trending: async () => [],
      searchDemand: async () => [],
      discover: async () => [],
      llm: { structured: async () => assert.fail("the breakout picker decides, no model call") },
    } as unknown as Services;
    const id = await maybeSelectDocumentary(s);
    const fc = id ? ((await getEpisode(db, id))!.factcheck_json as unknown as { topic: { franchise: string } }) : undefined;
    await db.close();
    return fc?.topic.franchise;
  })();
  assert.ok(again, "a documentary is picked");
  assert.notEqual(again, top, "not the subject dropped for footage");
});

// 11 Dec 2026: the projection could not yet tell failed videos from published ones, so "log" is the default mode.

test("LONG_FOOTAGE_PRECHECK reads log (the default), true and false", async () => {
  const { precheckMode, loadConfig } = await import("../src/config.ts");
  for (const v of [undefined, "", "log", "LOG", "maybe"]) assert.equal(precheckMode(v), "log", String(v));
  for (const v of ["true", "1", "yes", "on", "drop", "TRUE"]) assert.equal(precheckMode(v), "drop", v);
  for (const v of ["false", "0", "no", "off"]) assert.equal(precheckMode(v), "off", v);
  const keep = process.env.LONG_FOOTAGE_PRECHECK;
  try {
    delete process.env.LONG_FOOTAGE_PRECHECK;
    assert.deepEqual([loadConfig().longFootagePrecheck, loadConfig().longFootagePrecheckMode], [true, "log"]);
    process.env.LONG_FOOTAGE_PRECHECK = "false";
    assert.deepEqual([loadConfig().longFootagePrecheck, loadConfig().longFootagePrecheckMode], [false, "off"]);
    process.env.LONG_FOOTAGE_PRECHECK = "true";
    assert.deepEqual([loadConfig().longFootagePrecheck, loadConfig().longFootagePrecheckMode], [true, "drop"]);
  } finally {
    if (keep === undefined) delete process.env.LONG_FOOTAGE_PRECHECK;
    else process.env.LONG_FOOTAGE_PRECHECK = keep;
  }
});

test("log mode never drops: it records the projection and would_drop once, with no note", async () => {
  let asked = 0;
  const { db, s, notes, voiced } = await rigVoice(async () => (asked++, undefined));
  (s.cfg as { longFootagePrecheckMode: string }).longFootagePrecheckMode = "log";
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal((await getEpisode(db, "ep_long"))!.status, "scripted", "not dropped");
  assert.equal(voiced(), 1, "the narrator is asked");
  const [ev] = await db.query<{ detail: { mode: string; would_drop: boolean; pass: boolean; share: number; entries: string[] } }>(
    `SELECT detail FROM events WHERE kind = 'long_footage_check' AND episode_id = 'ep_long'`,
  );
  assert.deepEqual([ev!.detail.mode, ev!.detail.would_drop, ev!.detail.pass, ev!.detail.share], ["log", true, false, 0]);
  assert.equal(ev!.detail.entries.length, 2, "per-entry counts");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_skipped'`)).length, 0, "no skip list entry");
  assert.deepEqual(notes.filter((x) => /footage/i.test(x)), [], "no footage note");
  const n = asked;
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(asked, n, "measured once per episode");
  await db.close();
});

test("log mode: a planned film records would_drop false and no note", async () => {
  const { db, s, notes } = await rigVoice(async () => undefined, async () => 0, { doc: true, fixed_slot: true, topic: { franchise: "Zelda" } });
  (s.cfg as { longFootagePrecheckMode: string }).longFootagePrecheckMode = "log";
  await advance(s, (await getEpisode(db, "ep_long"))!);
  const [ev] = await db.query<{ detail: { would_drop: boolean; kept?: boolean } }>(`SELECT detail FROM events WHERE kind = 'long_footage_check'`);
  assert.deepEqual([ev!.detail.would_drop, ev!.detail.kept], [false, undefined]);
  assert.deepEqual(notes.filter((x) => /footage/i.test(x)), [], "no footage note");
  await db.close();
});

test("log mode leaves the skip lists and the slot cap alone", async () => {
  const { db, s, drop } = await rankingPick();
  (s.cfg as { longFootagePrecheckMode: string }).longFootagePrecheckMode = "log";
  for (let i = 0; i < FOOTAGE_DROPS_PER_SLOT; i++) await drop("2026-12-11T17:00:00.000Z");
  await drop("2026-12-11T17:00:00.000Z", { theme: "Resident Evil" });
  const id = await maybeSelectLongform(s);
  assert.ok(id, "picked despite the drops at its slot and its theme's skip");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'long_footage_slot_left'`)).length, 0);
  await db.close();
  // The same in drop mode: the slot is left.
  const d = await rankingPick();
  for (let i = 0; i < FOOTAGE_DROPS_PER_SLOT; i++) await d.drop("2026-12-11T17:00:00.000Z");
  assert.equal(await maybeSelectLongform(d.s), undefined);
  await d.db.close();
});

test("a precheck that cannot run never stops the video: it goes on to the narrator (final review, 11 Dec)", async () => {
  const { db, s, voiced } = await rigVoice(async () => undefined);
  const query = db.query.bind(db);
  (s as { db: unknown }).db = new Proxy(db, {
    get: (t, k) =>
      k === "query"
        ? (sql: string, params?: unknown[]) => {
            if (/kind = 'long_footage_check'/.test(sql)) throw new Error("database went away");
            return query(sql, params as never);
          }
        : Reflect.get(t, k),
  });
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(voiced(), 1, "the narrator was asked");
  assert.notEqual((await getEpisode(db, "ep_long"))!.status, "rejected");
  await db.close();
});
