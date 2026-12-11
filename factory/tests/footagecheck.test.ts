import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ENTRY_SECONDS,
  TRAILER_USABLE_SECONDS,
  probeSupply,
  projectFootage,
  projectionLines,
  type EntrySupply,
} from "../src/assets/footagecheck.ts";
import { footagePrecheckApplies, scriptSupplyEntries } from "../src/pipeline.ts";
import { goodScript } from "./helpers.ts";

const O = { min: 0.85, bareMax: 0.25, archiveWindows: 4, archiveWindowSeconds: 150 };
const entry = (game: string, x: Partial<EntrySupply> = {}): EntrySupply => ({ game, seconds: 100, trailerCapSeconds: 180, ...x });

test("footage precheck: the Zelda ranking of 11 Dec, with only Echoes of Wisdom's store trailers, is skipped", () => {
  const games = [
    "The Legend of Zelda: Tri Force Heroes",
    "The Legend of Zelda: Spirit Tracks",
    "The Legend of Zelda",
    "The Legend of Zelda: Phantom Hourglass",
    "The Legend of Zelda: Four Swords Adventures",
    "The Legend of Zelda: The Minish Cap",
    "The Legend of Zelda: Oracle of Ages",
    "The Legend of Zelda: Oracle of Seasons",
    "The Legend of Zelda: Echoes of Wisdom",
    "The Legend of Zelda: Link's Awakening",
    "The Legend of Zelda: A Link Between Worlds",
    "The Legend of Zelda: A Link to the Past",
  ];
  const p = projectFootage(
    games.map((g) => entry(g, /Echoes/.test(g) ? { storeVideos: 3 } : {})),
    O,
  );
  assert.equal(p.pass, false);
  assert.equal(p.bare, 11);
  assert.ok(p.share < 0.1, String(p.share));
  assert.equal(p.reasons.length, 2);
  assert.match(projectionLines(p)[0]!, /Tri Force Heroes: 0s of 100s \(nothing moving\)/);
  assert.match(projectionLines(p)[8]!, /Echoes of Wisdom: 100s of 100s \(trailers 100s\)/);
});

test("footage precheck: longplays for most entries still leave too many bare and too little moving", () => {
  const p = projectFootage(
    [
      ...["A", "B", "C", "D", "E", "F"].map((g) => entry(`Old ${g}`, { archiveSeconds: 20_000 })),
      entry("Echoes", { storeVideos: 3 }),
      ...["G", "H", "I", "J", "K"].map((g) => entry(`None ${g}`)),
    ],
    O,
  );
  assert.equal(p.pass, false);
  assert.equal(p.bare, 5);
  assert.ok(p.share > 0.5 && p.share < 0.85, String(p.share));
});

test("footage precheck: a ranking of games with longplays and Steam trailers passes", () => {
  const p = projectFootage(
    [
      ...Array.from({ length: 10 }, (_, i) => entry(`Final Fantasy ${i + 1}`, { archiveSeconds: 30_000 })),
      entry("Final Fantasy XV", { steamMovies: 6 }),
      entry("Final Fantasy XVI", { steamMovies: 1, archiveSeconds: 0 }),
    ],
    O,
  );
  // The last has one trailer (40 s of 100 s): not bare, and the whole video is well over 85%.
  assert.equal(p.entries.at(-1)!.moving, TRAILER_USABLE_SECONDS);
  assert.equal(p.bare, 0);
  assert.equal(p.pass, true);
  assert.deepEqual(p.reasons, []);
});

test("footage precheck: chapters of one game share its trailers, capped per chapter (the Cyberpunk documentary)", () => {
  // Nine three-minute chapters of one game with twelve Steam trailers: 480 usable seconds for 1620 narrated.
  const chapters = Array.from({ length: 9 }, () => entry("Cyberpunk 2077", { seconds: 180, steamMovies: 12 }));
  const p = projectFootage(chapters, O);
  assert.equal(p.entries[0]!.moving, 180);
  assert.equal(p.entries.reduce((n, e) => n + e.moving, 0), 12 * TRAILER_USABLE_SECONDS);
  assert.equal(p.pass, false);
  assert.ok(Math.abs(p.share - 480 / 1620) < 0.002, String(p.share));
  // A whole local playthrough of the game (an unreleased scene index proxy) carries it.
  const withCopy = projectFootage(
    Array.from({ length: 9 }, () => entry("Cyberpunk 2077", { seconds: 180, steamMovies: 12, sceneSeconds: 6 * 3600 })),
    O,
  );
  assert.equal(withCopy.pass, true);
  assert.equal(withCopy.entries[0]!.from.scene, 180);
});

test("footage precheck: a publisher's tight allowance caps its trailers, and an entry never counts past its narration", () => {
  const p = projectFootage([entry("GTA", { steamMovies: 10, trailerCapSeconds: 10, seconds: 60 }), entry("Short", { seconds: 20, archiveSeconds: 9000 })], {
    ...O,
    min: 0.5,
  });
  assert.equal(p.entries[0]!.moving, 10);
  assert.equal(p.entries[1]!.moving, 20);
  assert.ok(Math.abs(p.share - 30 / 80) < 0.002);
  assert.equal(p.pass, false);
  assert.deepEqual(projectFootage([], O).reasons[0], "no entries to picture");
});

test("footage precheck: the lookups are asked once per game, a failing one counts as nothing", async () => {
  let scenes = 0;
  const supply = await probeSupply(
    [
      { game_title: "Cyberpunk 2077", steam_search_term: "Cyberpunk 2077", seconds: 180 },
      { game_title: "Cyberpunk 2077", steam_search_term: "Cyberpunk 2077", seconds: 180 },
      { game_title: "The Legend of Zelda: The Minish Cap", year: 2004, platforms: "Game Boy Advance" },
    ],
    {
      steam: async (e) => (/Cyberpunk/.test(e.game_title) ? { movies: 12, capSeconds: 180 } : undefined),
      store: async () => {
        throw new Error("store down");
      },
      scene: async () => {
        scenes++;
        return 0;
      },
      archive: async (e) => (/Minish/.test(e.game_title) ? 26493 : 0),
      defaultCapSeconds: 34,
    },
  );
  assert.equal(scenes, 2);
  assert.deepEqual(supply[0], {
    game: "Cyberpunk 2077",
    seconds: 180,
    steamMovies: 12,
    trailerCapSeconds: 180,
    sceneSeconds: 0,
    ownSeconds: 0,
    archiveSeconds: 0,
  });
  assert.equal(supply[2]!.seconds, DEFAULT_ENTRY_SECONDS);
  assert.equal(supply[2]!.trailerCapSeconds, 34);
  assert.equal(supply[2]!.archiveSeconds, 26493);
  assert.equal(supply[2]!.storeVideos, undefined);
});

test("footage precheck: a written ranking's entries carry their narrated seconds; guides and recaps are left alone", () => {
  const base = goodScript();
  const script = {
    ...base,
    evergreen_format: "ranking" as const,
    beats: [
      { ...base.beats[0]!, narration: Array.from({ length: 270 }, () => "word").join(" ") },
      { ...base.beats[0]!, narration: "" },
    ],
    entries: [
      { rank: 2, game_title: "Low", steam_search_term: "low", year: 2001, platforms: "PC" },
      { rank: 1, game_title: "Top", steam_search_term: "top", year: 2004, platforms: "Game Boy Advance" },
    ],
  };
  const e = scriptSupplyEntries(script);
  assert.equal(e[0]!.game_title, "Low");
  assert.equal(Math.round(e[0]!.seconds!), 100);
  assert.equal(e[1]!.seconds, DEFAULT_ENTRY_SECONDS);
  assert.equal(e[1]!.platforms, "Game Boy Advance");
  assert.equal(footagePrecheckApplies(script), true);
  assert.equal(footagePrecheckApplies({ ...script, evergreen_format: "weekly_recap" }), false);
  assert.equal(footagePrecheckApplies({ ...script, gta_guide: {} as never }), false);
  assert.equal(footagePrecheckApplies({ ...script, entries: [{ ...script.entries[0]!, from_episode: "ep_x" }] }), false);
});

test("footage precheck: a lookup that failed makes a failing projection inconclusive, never a drop (review, 11 Dec)", async () => {
  const supply = await probeSupply(
    [
      { game_title: "Spirit Tracks", year: 2009 },
      { game_title: "Phantom Hourglass", year: 2007 },
    ],
    {
      steam: async (e) => {
        if (/Spirit/.test(e.game_title)) throw new Error("Steam search answered HTTP 429");
        return undefined;
      },
      archive: async () => {
        throw new Error("archive.org HTTP 503");
      },
      defaultCapSeconds: 34,
    },
  );
  assert.deepEqual(supply[0]!.unknown, ["steam", "archive"]);
  assert.deepEqual(supply[1]!.unknown, ["archive"]);
  const p = projectFootage(supply, O);
  assert.equal(p.pass, false);
  assert.equal(p.unknown, 2);
  assert.equal(p.inconclusive, true);
  assert.match(projectionLines(p)[0]!, /\[lookup failed: steam, archive\]/);
  // Every lookup answered and nothing there: a plain fail.
  const sure = projectFootage([entry("Spirit Tracks")], O);
  assert.equal(sure.inconclusive, false);
  assert.equal(sure.unknown, 0);
});

test("footage precheck: a documentary's chapter is its beats from one chapter card to the next", () => {
  const base = goodScript();
  const beat = (n: number, chapter = false) => ({
    ...base.beats[0]!,
    narration: Array.from({ length: n }, () => "word").join(" "),
    visual: chapter ? { kind: "chapter", primary: "", secondary: "" } : { kind: "none", primary: "", secondary: "" },
  });
  const doc = {
    ...base,
    evergreen_format: "documentary" as const,
    beats: [beat(135, true), beat(135), beat(270), beat(270, true)] as typeof base.beats,
    entries: [
      { rank: 2, game_title: "Cyberpunk 2077", steam_search_term: "Cyberpunk 2077", year: 2020, platforms: "PC" },
      { rank: 1, game_title: "Cyberpunk 2077", steam_search_term: "Cyberpunk 2077", year: 2020, platforms: "PC" },
    ],
  };
  assert.deepEqual(scriptSupplyEntries(doc).map((e) => Math.round(e.seconds!)), [200, 100]);
});

test("every lookup is made once per game and year; a remake of the same name is asked about on its own", async () => {
  const asked: Record<string, string[]> = { steam: [], store: [], archive: [], scene: [], own: [] };
  const supply = await probeSupply(
    [
      ...Array.from({ length: 4 }, () => ({ game_title: "Cyberpunk 2077", year: 2020, steam_search_term: "Cyberpunk 2077", seconds: 180 })),
      { game_title: "Resident Evil 2", year: 1998, steam_search_term: "Resident Evil 2" },
      { game_title: "Resident Evil 2", year: 2019, steam_search_term: "Resident Evil 2" },
    ],
    {
      steam: async (e) => (asked.steam!.push(`${e.game_title} ${e.year}`), e.year === 2019 || e.year === 2020 ? { movies: 8, capSeconds: 45 } : undefined),
      store: async (e) => (asked.store!.push(`${e.game_title} ${e.year}`), 0),
      archive: async (e) => (asked.archive!.push(`${e.game_title} ${e.year}`), e.year === 1998 ? 20_000 : 0),
      scene: async (g) => (asked.scene!.push(g), 0),
      own: async (g) => (asked.own!.push(g), 0),
      defaultCapSeconds: 30,
    },
  );
  assert.deepEqual(asked.steam, ["Cyberpunk 2077 2020", "Resident Evil 2 1998", "Resident Evil 2 2019"]);
  assert.deepEqual(asked.archive, ["Cyberpunk 2077 2020", "Resident Evil 2 1998", "Resident Evil 2 2019"]);
  assert.deepEqual(asked.store, ["Resident Evil 2 1998"], "the stores only without a Steam page");
  const re = supply.filter((x) => x.game === "Resident Evil 2");
  assert.deepEqual(re.map((x) => [x.year, x.steamMovies, x.archiveSeconds]), [[1998, undefined, 20_000], [2019, 8, 0]]);
  // And the projection keeps their footage apart: the remake gets its own trailers (45 s a chapter), never the
  // original's longplay, which would picture all of it if the two shared one pool.
  const p = projectFootage(re.map((x) => ({ ...x, seconds: 100 })), { min: 0.5, bareMax: 0.25 });
  assert.deepEqual(p.entries.map((x) => x.moving), [100, 45]);
});
