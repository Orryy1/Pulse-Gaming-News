// A fresh review of the scene index unstick (10 Dec 2026) found six gaps; these pin the fixes. The archive's lane gate
// stood before its turn choice, so one gone record kept every full index waiting; cookies YouTube refused (or a
// missing file) filed games "no clean upload" instead of waiting; a game held back for days was never mentioned;
// the signed-in check read the guard's state once per game; and a video asking again was logged as a new game.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpDir, testConfig } from "./helpers.ts";
import { forgetOwnChannel } from "../src/lib/ytown.ts";
import { chooseSource, fetcherRun } from "../src/sceneindex/build.ts";
import {
  HELD_ALERT_MS,
  afterTurn,
  heldEpisode,
  heldTooLong,
  pickTurn,
  queueGame,
  readQueue,
  requestSceneIndex,
  sceneIndexTick,
  writeQueue,
  type QueuedGame,
} from "../src/sceneindex/job.ts";
import {
  ARCHIVE_BACKLOG,
  archiveTick,
  nextArchiveTurn,
  rankBacklog,
  writeArchive,
  type ArchiveBook,
} from "../src/sceneindex/archive.ts";
import * as guard from "../src/lib/ytguard.ts";
import { sceneSlug as slug } from "../src/sceneindex/schema.ts";
import type { CutsceneUpload } from "../src/assets/cutscenes.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = new Date("2026-12-10T12:00:00Z");
const later = (ms: number) => new Date(at.getTime() + ms);
const GAME = "Half-Life: Blue Shift";
const MOVIE: CutsceneUpload = {
  videoId: "mmmmmmmmmmm",
  title: "Half-Life: Blue Shift All Cutscenes Full Movie",
  uploader: "Game Cinema",
  duration: 9000,
  height: 1080,
  viewCount: 1000,
};
const S = { ytdlp: "yt-dlp", maxHours: 12 };
const held = () => new guard.YtPausedError("share", undefined, "signed");
const game = (name: string, extra: Partial<QueuedGame> = {}): QueuedGame => ({
  game: name,
  reason: "a video about it",
  requestedAt: "2026-11-12T00:00:00Z",
  ...extra,
});

// ------------------------------------------------------------------ 1. the archive's full requests

test("with the anonymous lane closed a full index is still handed over, though a gone record ranks first", () => {
  const book: ArchiveBook = {
    games: [
      {
        game: "Half-Life",
        slug: "half-life",
        rank: 1,
        full: false,
        status: "gone",
      },
      { game: "Portal", slug: "portal", rank: 2, full: true, status: "light" },
      { game: "Halo", slug: "halo", rank: 3, full: false, status: "waiting" },
    ],
  };
  assert.equal(
    nextArchiveTurn(book, at)?.kind,
    "light",
    "open: the gone record goes first, as before",
  );
  const shut = nextArchiveTurn(book, at, { lightOpen: false });
  assert.equal(shut?.kind, "full");
  assert.equal(shut?.rec.slug, "portal");
  const queued: ArchiveBook = {
    games: book.games.map((g) =>
      g.slug === "portal" ? { ...g, fullQueuedAt: at.toISOString() } : g,
    ),
  };
  assert.equal(
    nextArchiveTurn(queued, at, { lightOpen: false }),
    undefined,
    "nothing but light work left: no turn",
  );
});

test("archiveTick queues the full index while the anonymous lane is closed and a gone record ranks above it", async () => {
  const dataDir = await tmpDir();
  const ranking = rankBacklog(ARCHIVE_BACKLOG, [], { fullTop: 1 });
  const top = ranking.find((r) => r.full)!;
  const other = ranking.find(
    (r) => !r.full && r.rank < top.rank + 5 && r.game !== top.game,
  )!;
  // A gone record (light work, whatever its rank: the ranking sets it) was chosen before any full hand-over, so the
  // old gate after the choice returned "waiting" and the full index was never queued.
  const book: ArchiveBook = {
    games: [
      {
        game: other.game,
        slug: slug(other.game),
        rank: 0,
        full: false,
        status: "gone",
      },
      {
        game: top.game,
        slug: slug(top.game),
        rank: top.rank,
        full: true,
        status: "light",
      },
    ],
  };
  await writeArchive(dataDir, book);
  const cfg = {
    dataDir,
    sceneIndex: true,
    archiveBacklog: true,
    archiveFullTop: 1,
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
  const first = await archiveTick(cfg, {
    run,
    anonOpen: () => false,
    now: () => at,
  });
  assert.equal(first, "full-queued");
  assert.equal(ran, 0, "no anonymous turn ran");
  const q = await readQueue(dataDir);
  assert.ok(
    q.games.some(
      (g) => g.game === top.game && g.reason === "archive: full index",
    ),
  );
  // Next tick: only light work is left, and it waits for the lane.
  assert.equal(
    await archiveTick(cfg, { run, anonOpen: () => false, now: () => at }),
    "waiting",
  );
  assert.equal(ran, 0);
});

// ------------------------------------------------------------------ 2. cookies that cannot be used

test("a build whose cookies cannot be used is held, not failed: fetcherRun throws the guard's hold", async () => {
  process.env.DATA_DIR = await tmpDir();
  const missing = path.join(process.env.DATA_DIR, "no-such-cookies.txt");
  const err = await fetcherRun({ ytdlp: "yt-dlp", cookiesFile: missing }, [
    "--dump-single-json",
    "https://www.youtube.com/watch?v=mmmmmmmmmmm",
  ]).then(
    () => undefined,
    (e: unknown) => e,
  );
  assert.ok(guard.isYtPaused(err), `held, not a plain error: ${String(err)}`);
  assert.equal((err as guard.YtPausedError).reason, "cookies");
  assert.equal((err as guard.YtPausedError).lane, "signed");
});

test("chooseSource with unusable cookies says the guard held it (waiting), never 'no clean upload'", async () => {
  process.env.DATA_DIR = await tmpDir();
  const missing = path.join(process.env.DATA_DIR, "no-such-cookies.txt");
  await assert.rejects(
    chooseSource(
      GAME,
      { ...S, cookiesFile: missing },
      { complete: true },
      { search: async () => [MOVIE] },
    ),
    (err: unknown) => guard.isYtPaused(err),
  );
});

test("backgroundSignedOpen is shut while the cookies are missing or refused, open again with a newer export", async () => {
  const NOW = Date.parse("2026-12-10T18:00:00Z");
  const dataDir = await tmpDir();
  fs.mkdirSync(path.join(dataDir, "ytguard"), { recursive: true });
  const cookies = path.join(dataDir, "cookies.txt");
  fs.writeFileSync(cookies, "# Netscape HTTP Cookie File\n");
  const state = (trouble?: object) =>
    fs.writeFileSync(
      path.join(dataDir, "ytguard", "state.json"),
      JSON.stringify(trouble ? { cookieTrouble: trouble } : {}),
    );
  const env = {
    DATA_DIR: dataDir,
    YT_ANON_LANE: "off",
    YTDLP_COOKIES_FILE: cookies,
  };
  state();
  fs.utimesSync(cookies, new Date(NOW - 3 * HOUR), new Date(NOW - 3 * HOUR));
  assert.equal(
    guard.backgroundSignedOpen("library", env, NOW),
    true,
    "control: good cookies, nothing used",
  );
  // YouTube refused the cookies an hour ago; the file is older than the refusal.
  state({ reason: "signed-out", since: NOW - HOUR, warnedAt: NOW - HOUR });
  assert.equal(guard.backgroundSignedOpen("library", env, NOW), false);
  assert.equal(guard.backgroundSignedOpen("movie", env, NOW), false);
  // The owner exported a newer file: open.
  fs.utimesSync(
    cookies,
    new Date(NOW - 10 * 60_000),
    new Date(NOW - 10 * 60_000),
  );
  assert.equal(guard.backgroundSignedOpen("library", env, NOW), true);
  // A missing file: shut.
  state();
  assert.equal(
    guard.backgroundSignedOpen(
      "library",
      { ...env, YTDLP_COOKIES_FILE: path.join(dataDir, "gone.txt") },
      NOW,
    ),
    false,
  );
});

// ------------------------------------------------------------------ 3. held for days: told once, never given up

test("held turns in a row keep their first moment; a turn that goes clears it; three days is too long", () => {
  const until = later(HOUR).toISOString();
  let q = { games: [game("Final Fantasy IX", { state: "waiting" })] };
  q = afterTurn(q, "Final Fantasy IX", "waiting", at, true, until);
  assert.equal(q.games[0]!.heldSince, at.toISOString());
  q = afterTurn(
    q,
    "Final Fantasy IX",
    "waiting",
    later(2 * DAY),
    true,
    later(2 * DAY + HOUR).toISOString(),
  );
  assert.equal(
    q.games[0]!.heldSince,
    at.toISOString(),
    "kept from the first held turn",
  );
  assert.equal(heldTooLong(q.games[0], later(2 * DAY)), false);
  assert.equal(heldTooLong(q.games[0], later(HELD_ALERT_MS)), true);
  assert.equal(
    heldTooLong({ ...q.games[0]!, heldWarned: true }, later(HELD_ALERT_MS)),
    false,
    "told once",
  );
  assert.notEqual(
    q.games[0]!.state,
    "no-source",
    "never given up for being held",
  );
  assert.equal(q.games[0]!.tries ?? 0, 0);
  // A turn that went (the vision model was down: waiting, but not held by the guard) starts the count again.
  const went = afterTurn(
    { games: [{ ...q.games[0]!, heldWarned: true }] },
    "Final Fantasy IX",
    "waiting",
    later(3 * DAY),
    true,
    undefined,
  );
  assert.equal(went.games[0]!.heldSince, undefined);
  assert.equal(went.games[0]!.heldWarned, undefined);
});

test("the tick sends one alert for a game held back three days, and keeps it queued", async () => {
  const dataDir = await tmpDir();
  await writeQueue(dataDir, {
    games: [
      game("Final Fantasy IX", {
        state: "waiting",
        lastTry: later(-2 * HOUR).toISOString(),
        heldSince: later(-4 * DAY).toISOString(),
        heldUntil: later(-HOUR).toISOString(),
      }),
    ],
  });
  const cfg = testConfig(dataDir, {
    sceneIndex: true,
    archiveBacklog: false,
    macMinFreeGb: 0,
  });
  const alerts: string[] = [];
  const deps = {
    run: async () => ({
      stdout: `waiting {"youtube":"share","until":${later(3 * HOUR).getTime()}}\n`,
      code: 0,
    }),
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => true,
    signedOpen: () => true,
    alert: async (title: string) => {
      alerts.push(title);
    },
  };
  assert.equal(
    await sceneIndexTick(cfg, [], { ...deps, now: () => at }),
    "waiting",
  );
  assert.equal(alerts.length, 1);
  assert.match(alerts[0]!, /Final Fantasy IX/);
  let g = (await readQueue(dataDir)).games[0]!;
  assert.equal(g.heldWarned, true);
  assert.equal(g.heldSince, later(-4 * DAY).toISOString());
  assert.equal(g.state, "waiting");
  // Its next held turn sends nothing more.
  await sceneIndexTick(cfg, [], { ...deps, now: () => later(4 * HOUR) });
  assert.equal(alerts.length, 1);
  g = (await readQueue(dataDir)).games[0]!;
  assert.equal(g.state, "waiting");
});

test("the tick sends one alert when no new source could be searched for three days, and starts again after a turn", async () => {
  const dataDir = await tmpDir();
  await writeQueue(
    dataDir,
    queueGame({ games: [] }, "Final Fantasy IX", "a video about it", at),
  );
  const cfg = testConfig(dataDir, {
    sceneIndex: true,
    archiveBacklog: false,
    macMinFreeGb: 0,
  });
  const alerts: string[] = [];
  let ran = 0;
  const deps = (open: boolean) => ({
    run: async () => {
      ran++;
      return { stdout: "stretch {}\n", code: 0 };
    },
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => open,
    signedOpen: () => true,
    alert: async (title: string) => {
      alerts.push(title);
    },
  });
  await sceneIndexTick(cfg, [], { ...deps(false), now: () => at });
  await sceneIndexTick(cfg, [], { ...deps(false), now: () => later(2 * DAY) });
  assert.equal(alerts.length, 0);
  await sceneIndexTick(cfg, [], {
    ...deps(false),
    now: () => later(HELD_ALERT_MS + 60_000),
  });
  assert.equal(alerts.length, 1);
  await sceneIndexTick(cfg, [], {
    ...deps(false),
    now: () => later(HELD_ALERT_MS + 20 * 60_000),
  });
  assert.equal(alerts.length, 1, "once an episode");
  assert.equal(ran, 0);
  // A turn goes: the episode ends, and a new hold starts its own three days.
  await sceneIndexTick(cfg, [], {
    ...deps(true),
    now: () => later(HELD_ALERT_MS + 30 * 60_000),
  });
  assert.equal(ran, 1);
  await sceneIndexTick(cfg, [], {
    ...deps(false),
    now: () => later(HELD_ALERT_MS + 2 * HOUR),
  });
  await sceneIndexTick(cfg, [], {
    ...deps(false),
    now: () => later(HELD_ALERT_MS + 3 * HOUR),
  });
  assert.equal(alerts.length, 1);
});

// ------------------------------------------------------------------ 4. the signed-in check once per purpose a tick

test("pickTurn asks the signed-in check once per purpose, however many games are ready", () => {
  const asked: string[] = [];
  const games = Array.from({ length: 6 }, (_, i) =>
    game(
      `Game ${i}`,
      i === 5
        ? {
            reason: "launch",
            fetch: { notBefore: "2026-12-01T00:00:00Z" } as QueuedGame["fetch"],
          }
        : {},
    ),
  );
  const picked = pickTurn({ games }, at, {
    freeGb: 90,
    floorGb: 0,
    archiveBacklog: true,
    hasIndex: () => false,
    hasProxy: () => false,
    searchOpen: true,
    signedOpen: (p) => {
      asked.push(p);
      return false;
    },
  });
  assert.equal(picked.held, true);
  assert.deepEqual([...asked].sort(), ["library", "movie"]);
});

// ------------------------------------------------------------------ 5. a video asking again is not a new game

test("requestSceneIndex says queued for a new game, asked for a video asking again, nothing otherwise", async () => {
  const dataDir = await tmpDir();
  const cfg = { dataDir, sceneIndex: true };
  assert.equal(
    await requestSceneIndex(
      cfg,
      "Final Fantasy IX",
      "a video about it",
      false,
      at,
    ),
    "queued",
  );
  assert.equal(
    await requestSceneIndex(
      cfg,
      "Final Fantasy IX",
      "a video about it",
      false,
      later(HOUR),
    ),
    "asked",
  );
  assert.equal(
    await requestSceneIndex(
      cfg,
      "Final Fantasy IX",
      "launch",
      false,
      later(2 * HOUR),
    ),
    undefined,
  );
  const q = await readQueue(dataDir);
  assert.equal(q.games.length, 1);
  assert.equal(q.games[0]!.askedAt, later(HOUR).toISOString());
});

// ------------------------------------------------------------------ mixed: some searches answer, some are held

test("some searches held, another answers with a clean upload: that upload is picked", async () => {
  let n = 0;
  const pick = await chooseSource(
    GAME,
    S,
    { complete: true },
    {
      search: async () => {
        if (n++ === 0) throw held();
        return [MOVIE];
      },
      details: async (u) => u,
    },
  );
  assert.equal(pick?.videoId, MOVIE.videoId);
});

test("some searches held and the rest answer with nothing clean: held (waiting), not 'no clean upload'", async () => {
  let n = 0;
  await assert.rejects(
    chooseSource(
      GAME,
      S,
      { complete: true },
      {
        search: async () => {
          if (n++ === 0) throw held();
          return [];
        },
        details: async (u) => u,
      },
    ),
    (err: unknown) => guard.isYtPaused(err),
  );
});

test("pickTurn counts the games held back for a new source even when a made index takes the turn", () => {
  const made = game("Ocarina of Time", { state: "building", lastTry: "2026-12-09T00:00:00Z" });
  const fresh = game("Final Fantasy IX");
  const picked = pickTurn({ games: [made, fresh] }, at, {
    freeGb: 90,
    floorGb: 0,
    archiveBacklog: false,
    hasIndex: (g) => g.game === made.game,
    hasProxy: () => true,
    searchOpen: true,
    signedOpen: () => false,
  });
  assert.equal(picked.job?.game, made.game);
  assert.equal(picked.gated, 1);
  assert.equal(picked.held, undefined);
});

// ------------------------------------------------------------------ second review: own channel, keep the clock, one alert

test("Pulse's own channel is no hold: fetcherRun refuses it outright and the picker moves on", async () => {
  process.env.DATA_DIR = await tmpDir();
  const cookies = path.join(process.env.DATA_DIR, "cookies.txt");
  fs.writeFileSync(cookies, "# Netscape HTTP Cookie File\n");
  fs.mkdirSync(path.join(process.env.DATA_DIR, "ytguard"), { recursive: true });
  fs.writeFileSync(path.join(process.env.DATA_DIR, "ytguard", "own_videos.json"), JSON.stringify({ ids: ["ooooooooooo"] }));
  forgetOwnChannel();
  const err = await fetcherRun({ ytdlp: "yt-dlp", cookiesFile: cookies }, ["--dump-single-json", "https://www.youtube.com/@PulseGMG/streams"]).then(
    () => undefined,
    (e: unknown) => e,
  );
  assert.ok(err, "refused");
  assert.equal(guard.isYtPaused(err), false, "not a hold");
  // The only clean candidate is Pulse's own stream archive: no clean upload (not a hold that never ends).
  const own: CutsceneUpload = { ...MOVIE, videoId: "ooooooooooo" };
  const pick = await chooseSource(GAME, { ...S, cookiesFile: cookies }, { complete: true }, { search: async () => [own] });
  assert.equal(pick, undefined);
  forgetOwnChannel();
});

test("a turn that never ran (the Mac busy, or a crash) keeps a hold's first moment", () => {
  const since = later(-2 * DAY).toISOString();
  const q = { games: [game("Final Fantasy IX", { state: "waiting" as const, heldSince: since, heldWarned: true })] };
  const kept = afterTurn(q, "Final Fantasy IX", "waiting", at, true, undefined, true);
  assert.equal(kept.games[0]!.heldSince, since);
  assert.equal(kept.games[0]!.heldWarned, true);
  // A turn that ran and made progress ends it.
  assert.equal(afterTurn(q, "Final Fantasy IX", "stretch", at, true, undefined, false).games[0]!.heldSince, undefined);
  assert.equal(afterTurn(q, "Final Fantasy IX", "stretch", at, true, undefined, true).games[0]!.heldSince, undefined);
});

test("the tick keeps the hold's clock through a turn the Mac's turn-taker refused (exit 75)", async () => {
  const dataDir = await tmpDir();
  const since = later(-2 * DAY).toISOString();
  await writeQueue(dataDir, {
    games: [game("Final Fantasy IX", { state: "waiting", lastTry: later(-2 * HOUR).toISOString(), heldSince: since })],
  });
  const cfg = testConfig(dataDir, { sceneIndex: true, archiveBacklog: false, macMinFreeGb: 0 });
  await sceneIndexTick(cfg, [], {
    run: async () => ({ stdout: "", code: 75 }),
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => true,
    signedOpen: () => true,
    alert: async () => undefined,
    now: () => at,
  });
  assert.equal((await readQueue(dataDir)).games[0]!.heldSince, since);
});

test("games held three days are told in one alert, and no more than one such alert a day", async () => {
  const dataDir = await tmpDir();
  const long = (name: string) =>
    game(name, { state: "waiting", lastTry: later(-2 * HOUR).toISOString(), heldSince: later(-4 * DAY).toISOString(), heldUntil: later(-HOUR).toISOString() });
  await writeQueue(dataDir, { games: [long("Final Fantasy IX"), long("Chrono Trigger"), long("Xenogears")] });
  const cfg = testConfig(dataDir, { sceneIndex: true, archiveBacklog: false, macMinFreeGb: 0 });
  const alerts: string[] = [];
  const deps = {
    run: async () => ({ stdout: `waiting {"youtube":"share","until":${later(3 * HOUR).getTime()}}\n`, code: 0 }),
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => true,
    signedOpen: () => true,
    alert: async (title: string, detail: string) => {
      alerts.push(`${title}\n${detail}`);
    },
  };
  await sceneIndexTick(cfg, [], { ...deps, now: () => at });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0]!, /3 games/);
  assert.match(alerts[0]!, /Chrono Trigger/);
  assert.ok((await readQueue(dataDir)).games.every((g) => g.heldWarned));
  // A fourth game crosses three days the same day: it waits for tomorrow's alert, still unwarned.
  await writeQueue(dataDir, { games: [...(await readQueue(dataDir)).games, long("Vagrant Story")] });
  await sceneIndexTick(cfg, [], { ...deps, now: () => later(2 * HOUR) });
  assert.equal(alerts.length, 1);
  assert.equal((await readQueue(dataDir)).games.find((g) => g.game === "Vagrant Story")!.heldWarned, undefined);
});

test("missing cookies: the hold's alert comes within the hour and says what to do", async () => {
  const dataDir = await tmpDir();
  await writeQueue(dataDir, queueGame({ games: [] }, "Final Fantasy IX", "a video about it", at));
  const cfg = testConfig(dataDir, { sceneIndex: true, archiveBacklog: false, macMinFreeGb: 0 });
  const alerts: string[] = [];
  const deps = {
    run: async () => ({ stdout: "stretch {}\n", code: 0 }),
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => true,
    signedOpen: () => false,
    cookieTrouble: () => "missing" as const,
    alert: async (title: string, detail: string) => {
      alerts.push(`${title}\n${detail}`);
    },
  };
  await sceneIndexTick(cfg, [], { ...deps, now: () => at });
  assert.equal(alerts.length, 0);
  await sceneIndexTick(cfg, [], { ...deps, now: () => later(HOUR + 60_000) });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0]!, /cookies/);
  assert.match(alerts[0]!, /ytcookies\.sh/);
  assert.doesNotMatch(alerts[0]!, /YT_API_SEARCHES_PER_DAY/);
});

test("a held.json that is not a record is read as no hold and written again", async () => {
  const dataDir = await tmpDir();
  fs.mkdirSync(path.join(dataDir, "sceneindex"), { recursive: true });
  fs.writeFileSync(path.join(dataDir, "sceneindex", "held.json"), "null");
  await writeQueue(dataDir, queueGame({ games: [] }, "Final Fantasy IX", "a video about it", at));
  const cfg = testConfig(dataDir, { sceneIndex: true, archiveBacklog: false, macMinFreeGb: 0 });
  await sceneIndexTick(cfg, [], {
    run: async () => ({ stdout: "stretch {}\n", code: 0 }),
    freeGb: async () => 90,
    platform: "linux",
    searchOpen: () => false,
    alert: async () => undefined,
    now: () => at,
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, "sceneindex", "held.json"), "utf8")), { since: at.toISOString() });
  assert.deepEqual(heldEpisode({ gameAlertAt: "x" }, false, at), { rec: { gameAlertAt: "x" }, alert: false });
});
