// The scene index stopped growing on 8 Dec 2026 (10 Dec: 43 "no-source" turns, 0 built). Every search the guard held
// back (the Data API's background share used up, the anonymous lane retired) and every details call the signed-in
// ration held back was filed as "no clean upload": a try counted, twelve hours' rest, and the retried games sorted
// ahead of games never tried, so Final Fantasy IX, the KOTOR Remake and the rest never had a turn. These pin the fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tmpDir, testConfig } from "./helpers.ts";
import { buildStep, chooseSource } from "../src/sceneindex/build.ts";
import {
  afterTurn,
  heldUntilOf,
  nextJob,
  pickTurn,
  queueGame,
  sceneIndexTick,
  writeQueue,
  type QueuedGame,
  type SceneQueue,
} from "../src/sceneindex/job.ts";
import {
  afterLightTurn,
  archiveTick,
  nextArchiveTurn,
  type ArchiveBook,
} from "../src/sceneindex/archive.ts";
import { YtPausedError, isYtPaused } from "../src/lib/ytguard.ts";
import type { CutsceneUpload } from "../src/assets/cutscenes.ts";

const GAME = "Half-Life: Blue Shift";
const up = (videoId: string, title: string): CutsceneUpload => ({
  videoId,
  title,
  uploader: "Game Cinema",
  duration: 9000,
  height: 1080,
  viewCount: 1000,
});
const MOVIE = up(
  "mmmmmmmmmmm",
  "Half-Life: Blue Shift All Cutscenes Full Movie",
);
const S = { ytdlp: "yt-dlp", maxHours: 12 };
const retired = () => new YtPausedError("retired", undefined, "anon");

test("every search held back by the guard is not 'no clean upload': chooseSource says the guard held it", async () => {
  await assert.rejects(
    chooseSource(
      GAME,
      S,
      { complete: true },
      {
        search: async () => {
          throw retired();
        },
        details: async (u) => u,
      },
    ),
    (err) => isYtPaused(err),
  );
});

test("a clean upload found but its details held back by the signed-in ration: the guard held it, not no-source", async () => {
  await assert.rejects(
    chooseSource(
      GAME,
      S,
      { complete: true },
      {
        search: async () => [MOVIE],
        details: async () => {
          throw new YtPausedError("busy", Date.now() + 300_000, "signed");
        },
      },
    ),
    (err) => isYtPaused(err),
  );
});

test("searches that answer with nothing clean are still no-source (undefined)", async () => {
  const chosen = await chooseSource(
    GAME,
    S,
    { complete: true },
    {
      search: async () => [up("xxxxxxxxxxx", "Some Other Game Trailer")],
      details: async (u) => u,
    },
  );
  assert.equal(chosen, undefined);
});

test("a build whose searches the guard held waits (no try counted) instead of filing no-source", async () => {
  const dataDir = await tmpDir();
  const r = await buildStep(
    GAME,
    {
      ...S,
      dataDir,
      whisperPython: "",
      proxyHeight: 480,
      ocrFps: 2,
      chunkSeconds: 600,
    },
    { complete: true },
    {
      search: async () => {
        throw retired();
      },
      details: async (u) => u,
      names: async () => ({ cast: [], places: [] }),
    },
  );
  assert.equal(r.did, "waiting");
  const now = new Date("2026-12-10T12:00:00Z");
  const q = afterTurn(
    queueGame({ games: [] }, GAME, "a video about it", now),
    GAME,
    r.did,
    now,
  );
  assert.equal(q.games[0]!.state, "waiting");
  assert.equal(q.games[0]!.tries ?? 0, 0);
});

test("the source search is never signed in: searchUploads takes no cookies file", () => {
  const src = fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "src",
      "sceneindex",
      "build.ts",
    ),
    "utf8",
  );
  const start = src.indexOf("async function searchUploads(");
  assert.ok(start > 0);
  const body = src.slice(start, src.indexOf("\nasync function ", start + 10));
  assert.doesNotMatch(body, /cookiesFile/);
  assert.doesNotMatch(src, /searchUploads\([^)]*cookiesFile/);
});

const at = new Date("2026-12-10T12:00:00Z");
const game = (name: string, extra: Partial<QueuedGame> = {}): QueuedGame => ({
  game: name,
  reason: "a video about it",
  requestedAt: "2026-11-12T00:00:00Z",
  ...extra,
});

test("a game never tried goes before a no-source game's retry of the same priority", () => {
  const q: SceneQueue = {
    games: [
      game("The Elder Scrolls V: Skyrim", {
        state: "no-source",
        tries: 24,
        lastTry: "2026-12-09T17:00:00Z",
      }),
      game("Final Fantasy IX", { requestedAt: "2026-12-10T07:13:20Z" }),
    ],
  };
  assert.equal(nextJob(q, at)?.game, "Final Fantasy IX");
  // With nothing else ready the retry still comes round.
  assert.equal(
    nextJob({ games: [q.games[0]!] }, at)?.game,
    "The Elder Scrolls V: Skyrim",
  );
});

test("while no search can be answered, no turn that must search is started; work on an index still runs", () => {
  const light = game("Final Fantasy IX");
  const building = game("Ocarina (gameplay)", {
    state: "building",
    lastTry: "2026-12-10T10:00:00Z",
  });
  const base = {
    freeGb: 100,
    floorGb: 40,
    archiveBacklog: true,
    hasProxy: () => true,
  };
  const closed = pickTurn({ games: [light, building] }, at, {
    ...base,
    hasIndex: (g) => g === building,
    searchOpen: false,
  });
  assert.equal(closed.job?.game, building.game);
  assert.equal(closed.light ?? false, false);
  const none = pickTurn({ games: [light] }, at, {
    ...base,
    hasIndex: () => false,
    searchOpen: false,
  });
  assert.equal(none.job, undefined);
  assert.equal(none.held, true);
  const open = pickTurn({ games: [light] }, at, {
    ...base,
    hasIndex: () => false,
    searchOpen: true,
  });
  assert.equal(open.job?.game, light.game);
  assert.equal(open.light, true);
});

test("the job starts no search turn while the guard cannot answer a search", async () => {
  const dataDir = await tmpDir();
  await writeQueue(
    dataDir,
    queueGame({ games: [] }, "Final Fantasy IX", "a video about it", at),
  );
  const cfg = testConfig(dataDir, {
    sceneIndex: true,
    archiveBacklog: true,
    macMinFreeGb: 40,
  });
  let ran = 0;
  const run = async () => {
    ran++;
    return { stdout: "no-source\n", code: 0 };
  };
  const out = await sceneIndexTick(cfg, [], {
    now: () => at,
    run,
    freeGb: async () => 90,
    searchOpen: () => false,
  });
  assert.equal(out, undefined);
  assert.equal(ran, 0);
  await sceneIndexTick(cfg, [], {
    now: () => at,
    run,
    freeGb: async () => 90,
    searchOpen: () => true,
  });
  assert.equal(ran, 1);
});

test("the archive's anonymous turns wait while the anonymous lane is closed (no Data API searches spent)", async () => {
  const dataDir = await tmpDir();
  const cfg = {
    dataDir,
    sceneIndex: true,
    archiveBacklog: true,
    archiveFullTop: 0,
    archiveHours: "all",
    archiveComments: 0,
    ytdlpPath: "yt-dlp",
    macMinFreeGb: 0,
  };
  let ran = 0;
  const run = async () => {
    ran++;
    return { stdout: "no-source\n", code: 0 };
  };
  assert.equal(
    await archiveTick(cfg, { run, anonOpen: () => false }),
    "waiting",
  );
  assert.equal(ran, 0);
  assert.equal(
    await archiveTick(cfg, { run, anonOpen: () => true }),
    "no-source",
  );
  assert.equal(ran, 1);
});

test("an archive light turn the guard held is not recorded as a failure", () => {
  const book: ArchiveBook = {
    games: [
      {
        game: "Half-Life",
        slug: "half-life",
        rank: 1,
        full: false,
        status: "waiting",
      },
    ],
  } as ArchiveBook;
  const after = afterLightTurn(book, "half-life", { outcome: "waiting" }, at);
  assert.deepEqual(after.games[0], { ...book.games[0], lastTry: at.toISOString() }, "no try counted, status kept");
  // It rests an hour instead of taking every tick.
  assert.equal(nextArchiveTurn(after, new Date(at.getTime() + 10 * 60_000)), undefined);
  assert.equal(nextArchiveTurn(after, new Date(at.getTime() + 61 * 60_000))?.rec.game, "Half-Life");
});

test("a turn the guard held rests until the guard's time (no try counted), then comes round again", () => {
  const out = "waiting youtube share 1797012000000\n";
  const until = heldUntilOf(out, at)!;
  assert.equal(until, new Date(Math.min(1797012000000, at.getTime() + 24 * 3_600_000)).toISOString());
  assert.equal(heldUntilOf('waiting {"youtube":"retired"} in 0 s\n', at), new Date(at.getTime() + 2 * 3_600_000).toISOString());
  assert.equal(heldUntilOf("waiting {} in 0 s\n", at), undefined, "the vision model, not YouTube");
  assert.equal(heldUntilOf("no-source\n", at), undefined);
  const q = afterTurn(queueGame({ games: [] }, "Final Fantasy IX", "a video about it", at), "Final Fantasy IX", "waiting", at, true, until);
  assert.equal(q.games[0]!.heldUntil, until);
  assert.equal(q.games[0]!.tries ?? 0, 0);
  assert.equal(nextJob(q, new Date(at.getTime() + 3 * 3_600_000)), undefined);
  assert.equal(nextJob(q, new Date(Date.parse(until) + 60_000))?.game, "Final Fantasy IX");
  const next = afterTurn(q, "Final Fantasy IX", "done", new Date(Date.parse(until) + 60_000));
  assert.equal(next.games[0]!.heldUntil, undefined, "cleared by a turn that went");
});

test("while the signed-in share would hold the details call, no turn that must confirm a new source goes", () => {
  const light = game("Final Fantasy IX");
  const launch = game("Monster Hunter Wilds", {
    fetch: { searchEveryHours: 3, recheckEveryHours: 24, recheckUntil: "2027-01-01T00:00:00Z", priority: 40 },
  });
  const base = { freeGb: 100, floorGb: 40, archiveBacklog: true, hasProxy: () => false, hasIndex: () => false };
  const libraryShut = pickTurn({ games: [light, launch] }, at, { ...base, signedOpen: (p) => p === "movie" });
  assert.equal(libraryShut.job?.game, launch.game, "a launch plan counts as movie");
  const allShut = pickTurn({ games: [light, launch] }, at, { ...base, signedOpen: () => false });
  assert.equal(allShut.job, undefined);
  assert.equal(allShut.held, true);
});

test("the games a video is waiting on go first, newest request first; no-source retries stay behind", () => {
  const old = game("Monster Hunter Tri", { requestedAt: "2026-12-01T06:19:11Z" });
  const archive = game("Grand Theft Auto: Vice City Stories", { reason: "archive: full index", requestedAt: "2026-11-13T22:40:05Z" });
  const fresh = game("Final Fantasy IX", { requestedAt: "2026-12-10T07:13:20Z" });
  const retried = game("The Elder Scrolls V: Skyrim", { state: "no-source", tries: 3, lastTry: "2026-12-09T17:00:00Z" });
  const q: SceneQueue = { games: [retried, archive, old, fresh] };
  const order: string[] = [];
  let rest = q;
  for (let g = nextJob(rest, at); g; g = nextJob(rest, at)) {
    order.push(g.game);
    rest = { games: rest.games.filter((x) => x !== g) };
  }
  assert.deepEqual(order, [fresh.game, old.game, archive.game, retried.game]);
});

test("a video asking again for a game it still waits on moves it up; a built or failed game is left alone", () => {
  const q0: SceneQueue = {
    games: [
      game("Monster Hunter Tri", { requestedAt: "2026-12-01T06:19:11Z" }),
      game("Final Fantasy IX", { requestedAt: "2026-12-10T07:13:20Z" }),
    ],
  };
  const q1 = queueGame(q0, "monster hunter tri", "a video about it", at);
  assert.equal(q1.games[0]!.askedAt, at.toISOString());
  assert.equal(nextJob(q1, at)?.game, "Monster Hunter Tri");
  const failed: SceneQueue = { games: [game("Bully", { state: "no-source", tries: 1, lastTry: "2026-12-09T00:00:00Z" })] };
  assert.equal(queueGame(failed, "Bully", "a video about it", at), failed);
});
