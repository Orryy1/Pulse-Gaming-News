import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { FFMPEG, FFPROBE } from "../src/lib/bin.ts";
import {
  cutArgs,
  evictionPlan,
  failureIsFinal,
  footageDay,
  laneWideFailure,
  libraries,
  noteVideoDuration,
  parseSectionCall,
  pruneLibrary,
  servesCall,
  summariseDay,
  viaWholeVideo,
  wholeDownloadArgs,
  wholeSettings,
  type Library,
  type WholeEntry,
  type WholeSettings,
} from "../src/lib/ytwhole.ts";
import {
  cutsceneDownloadArgs,
  CUTSCENE_VIDEO_FORMAT,
  pickCutsceneUpload,
} from "../src/assets/cutscenes.ts";
import { quoteDownloadArgs } from "../src/assets/quoteclip.ts";
import { sectionArgs } from "../src/sceneindex/build.ts";
import { pinRetryAt, PIN_RETRY_MS } from "../src/callbackstep.ts";
import { YtPausedError, cacheKey } from "../src/lib/ytguard.ts";
import { guardWouldAnswer, wholeTimeoutMs } from "../src/lib/ytwhole.ts";
import { spawn } from "node:child_process";

const ID = "AbCdEfGhIjK";
const URL = `https://www.youtube.com/watch?v=${ID}`;
const YTDLP = "/opt/homebrew/bin/yt-dlp";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ytwhole-"));

function settings(
  root: string,
  over: Partial<WholeSettings> = {},
): WholeSettings {
  return {
    ...wholeSettings({ DATA_DIR: root, YT_WHOLE_VIDEO: "true" }),
    ...over,
  };
}

const entry = (over: Partial<WholeEntry> = {}): WholeEntry => ({
  videoId: ID,
  file: `${ID}.mp4`,
  height: 1080,
  duration: 600,
  audio: true,
  bytes: 1000,
  at: "2026-12-05T00:00:00.000Z",
  ...over,
});

// ---------------------------------------------------------------- reading calls

test("every caller's section call is read into the same parts", () => {
  const cut = parseSectionCall(
    YTDLP,
    cutsceneDownloadArgs(
      { videoId: ID, title: "", uploader: "", duration: 900 },
      12.5,
      20,
      "/w/a.download.mp4",
    ),
  );
  assert.ok(cut);
  assert.equal(cut.videoId, ID);
  assert.equal(cut.from, 12.5);
  assert.equal(cut.to, 20);
  assert.equal(cut.out, "/w/a.download.mp4");
  assert.equal(cut.muxer, "mp4");
  assert.equal(cut.video, true);
  assert.equal(cut.audio, false);
  assert.equal(cut.heightCap, 1080);

  const heard = parseSectionCall(
    YTDLP,
    cutsceneDownloadArgs(
      { videoId: ID, title: "", uploader: "", duration: 900 },
      1,
      5,
      "/w/b.mp4",
      true,
    ),
  )!;
  assert.equal(heard.audio, true);
  assert.equal(
    heard.silentOk,
    true,
    "the heard format ends with a picture-only choice",
  );

  const sound = parseSectionCall(YTDLP, [
    "--no-playlist",
    "--no-warnings",
    "-f",
    "ba[ext=m4a]/ba",
    "--download-sections",
    "*3.00-9.00",
    "-o",
    "/w/x.download",
    URL,
  ])!;
  assert.equal(sound.video, false);
  assert.equal(sound.audio, true);
  assert.equal(sound.muxer, "mp4");

  const quote = parseSectionCall(
    YTDLP,
    quoteDownloadArgs(ID, 4, 9, "/w/q.src.mkv", "/opt/ffmpeg/bin"),
  )!;
  assert.equal(quote.muxer, "matroska");
  assert.equal(quote.heightCap, 2160);
  assert.equal(quote.audio, true);
  assert.ok(
    quote.keep.includes("--ffmpeg-location"),
    "the merge tool goes with the whole download",
  );
  assert.ok(!quote.keep.includes("--force-keyframes-at-cuts"));

  const scene = parseSectionCall(YTDLP, [
    "--cookies",
    "/c.txt",
    ...sectionArgs(ID, 300, 600, 480, "/w/s.mp4"),
  ])!;
  assert.equal(scene.heightCap, 480);
  assert.deepEqual(
    scene.keep.slice(0, 2),
    ["--cookies", "/c.txt"],
    "the signed-in lane is kept",
  );
});

test("anything but one plain section file goes exactly as before", () => {
  assert.equal(
    parseSectionCall(YTDLP, ["-f", "b", "-o", "/w/a.mp4", URL]),
    undefined,
    "a whole download",
  );
  assert.equal(
    parseSectionCall(YTDLP, [
      "--download-sections",
      "*1-2",
      "-o",
      "/w/%(id)s.%(ext)s",
      URL,
    ]),
    undefined,
    "a template",
  );
  assert.equal(
    parseSectionCall(YTDLP, [
      "--download-sections",
      "*1-2",
      "-o",
      "/w/a.webm",
      URL,
    ]),
    undefined,
    "WebM",
  );
  assert.equal(
    parseSectionCall(YTDLP, [
      "--download-sections",
      "*1-2",
      "-o",
      "/w/a.mp4",
      "ytsearch5:gta",
    ]),
    undefined,
    "a search",
  );
  assert.equal(
    parseSectionCall(YTDLP, [
      "--download-sections",
      "*1-2",
      "--exec",
      "x",
      "-o",
      "/w/a.mp4",
      URL,
    ]),
    undefined,
  );
  assert.equal(
    parseSectionCall(YTDLP, [
      "--download-sections",
      "*5-2",
      "-o",
      "/w/a.mp4",
      URL,
    ]),
    undefined,
    "backwards",
  );
  assert.equal(
    parseSectionCall("ffmpeg", [
      "--download-sections",
      "*1-2",
      "-o",
      "/w/a.mp4",
      URL,
    ]),
    undefined,
  );
});

test("the whole download keeps the call's sign-in and asks for one whole file inside the length filter", () => {
  const call = parseSectionCall(YTDLP, [
    "--cookies",
    "/c.txt",
    ...sectionArgs(ID, 1, 2, 360, "/w/s.mp4"),
  ])!;
  const a = wholeDownloadArgs(call, "/lib/ID.dl", {
    maxHeight: 1080,
    maxSeconds: 14400,
  });
  assert.deepEqual(a.slice(0, 2), ["--cookies", "/c.txt"]);
  assert.ok(
    !a.includes("--download-sections") &&
      !a.includes("--force-keyframes-at-cuts"),
  );
  assert.equal(a.filter((x) => x === "--no-playlist").length, 1);
  assert.equal(
    a[a.indexOf("--match-filter") + 1],
    "duration <= 14400 & !is_live",
  );
  assert.equal(a[a.indexOf("-o") + 1], "/lib/ID.dl.%(ext)s");
  assert.match(a[a.indexOf("-f") + 1]!, /^bv\*\[height<=1080\]/);
  assert.equal(a.at(-1), URL);
});

// ---------------------------------------------------------------- the rules

test("a copy serves only what the section download would have given", () => {
  const call = parseSectionCall(
    YTDLP,
    quoteDownloadArgs(ID, 4, 9, "/w/q.mkv"),
  )!; // 2160 with sound
  assert.equal(
    servesCall(entry({ height: 1080 }), call).ok,
    false,
    "4K asked for, 1080 kept, taller unknown",
  );
  assert.equal(
    servesCall(entry({ height: 1080, sourceHeight: 1080 }), call).ok,
    true,
    "1080 is all the video has",
  );
  assert.equal(
    servesCall(
      entry({ height: 720 }),
      parseSectionCall(
        YTDLP,
        cutsceneDownloadArgs(
          { videoId: ID, title: "", uploader: "", duration: 1 },
          1,
          2,
          "/w/a.mp4",
        ),
      )!,
    ).ok,
    false,
  );
  assert.equal(
    servesCall(entry({ audio: false }), call).ok,
    false,
    "sound asked for, none kept",
  );
  const silentOk = parseSectionCall(
    YTDLP,
    cutsceneDownloadArgs(
      { videoId: ID, title: "", uploader: "", duration: 1 },
      1,
      2,
      "/w/a.mp4",
      true,
    ),
  )!;
  assert.equal(servesCall(entry({ audio: false }), silentOk).ok, true);
  assert.equal(
    servesCall(
      entry({ duration: 3 }),
      parseSectionCall(YTDLP, [
        "--download-sections",
        "*5-9",
        "-o",
        "/w/a.mp4",
        URL,
      ])!,
    ).ok,
    false,
  );
});

test("the cut is frame-accurate re-encoding at the caller's height, sound and container", () => {
  const video = parseSectionCall(YTDLP, [
    "-f",
    CUTSCENE_VIDEO_FORMAT.replaceAll("1080", "720"),
    "--download-sections",
    "*10-14",
    "-o",
    "/w/a.mp4",
    URL,
  ])!;
  const a = cutArgs("/lib/x.mp4", entry(), video, false);
  assert.deepEqual(a.slice(3, 9), [
    "-ss",
    "10.000",
    "-i",
    "/lib/x.mp4",
    "-t",
    "4.000",
  ]);
  assert.ok(a.includes("scale=-2:720"));
  assert.ok(a.includes("-an") && a.includes("libx264"));
  assert.deepEqual(a.slice(-3), ["-f", "mp4", "/w/a.mp4"]);
  const sound = parseSectionCall(YTDLP, [
    "-f",
    "ba",
    "--download-sections",
    "*1-3",
    "-o",
    "/w/x.download",
    URL,
  ])!;
  const b = cutArgs("/lib/x.mp4", entry(), sound, false);
  assert.ok(b.includes("-vn") && b.includes("aac") && !b.includes("libx264"));
  const mkv = cutArgs(
    "/lib/x.mp4",
    entry({ duration: 5 }),
    parseSectionCall(YTDLP, quoteDownloadArgs(ID, 4, 9, "/w/q.mkv"))!,
    false,
  );
  assert.ok(!mkv.includes("+faststart") && mkv.includes("matroska"));
  assert.equal(
    mkv[mkv.indexOf("-t") + 1],
    "1.000",
    "clipped at the video's end",
  );
});

test("the least recently used copies leave first, never one being read", () => {
  const plan = evictionPlan(
    [
      { id: "a", bytes: 10, usedAt: 1, busy: true },
      { id: "b", bytes: 10, usedAt: 2, busy: false },
      { id: "c", bytes: 10, usedAt: 3, busy: false },
      { id: "d", bytes: 10, usedAt: 4, busy: false },
    ],
    25,
  );
  assert.deepEqual(plan, ["b", "c"]);
  assert.deepEqual(
    evictionPlan([{ id: "a", bytes: 5, usedAt: 1, busy: false }], 25),
    [],
  );
});

test("which failures reach the caller and which say nothing about the video", () => {
  assert.equal(
    failureIsFinal(new YtPausedError("blocked", Date.now() + 1000, "signed")),
    true,
  );
  assert.equal(
    laneWideFailure(new YtPausedError("blocked", undefined, "signed")),
    true,
  );
  assert.equal(
    failureIsFinal(
      Object.assign(new Error("x"), {
        stderr: "ERROR: Sign in to confirm you’re not a bot",
      }),
    ),
    true,
  );
  assert.equal(
    laneWideFailure(
      Object.assign(new Error("x"), {
        stderr: "ERROR: Sign in to confirm you’re not a bot",
      }),
    ),
    true,
  );
  assert.equal(failureIsFinal(new Error("HTTP Error 403: Forbidden")), true);
  assert.equal(laneWideFailure(new Error("HTTP Error 403: Forbidden")), false);
  assert.equal(failureIsFinal(new Error("yt-dlp killed after 3600s")), false);
});

test("the day's numbers: requests, seconds per request, hits", () => {
  const d = summariseDay(
    "2026-12-06",
    [
      { k: "whole", id: "a", got: 1200, bytes: 9 },
      { k: "hit", id: "a", s: 6 },
      { k: "hit", id: "a", s: 4, proxy: true },
      { k: "section", id: "b", s: 30, got: 30 },
    ],
    4,
  );
  assert.equal(d.wholeDownloads, 1);
  assert.equal(d.sectionDownloads, 1);
  assert.equal(d.cacheHits, 2);
  assert.equal(d.proxyHits, 1);
  assert.equal(d.servedSeconds, 40);
  assert.equal(d.fetchedSeconds, 1230);
  assert.equal(d.secondsPerCall, 307.5);
  assert.equal(d.secondsPerDownload, 615);
});

test("a callback pin refused by a pause is asked again when the pause ends, not every hour", () => {
  const now = Date.parse("2026-12-05T08:00:00Z");
  const until = Date.parse("2026-12-05T15:31:00Z");
  assert.equal(
    pinRetryAt(new YtPausedError("blocked", until, "signed"), now),
    until + 60_000,
  );
  assert.equal(pinRetryAt(new Error("other"), now), now + PIN_RETRY_MS);
  assert.equal(
    pinRetryAt(
      new YtPausedError("blocked", now + 10 * 86_400_000, "signed"),
      now,
    ),
    now + 2 * 86_400_000,
  );
});

test("of two equally fitting cutscene uploads, the one already kept wins; a better fit still wins", () => {
  const up = (videoId: string, viewCount: number, duration = 1500) => ({
    videoId,
    title: "Grand Theft Auto VI All Cutscenes Movie",
    uploader: "x",
    duration,
    height: 1080,
    viewCount,
  });
  const kept = (id: string) => id === "keptkeptkep";
  assert.equal(
    pickCutsceneUpload(
      [up("popularpopu", 900), up("keptkeptkep", 10)],
      "Grand Theft Auto VI",
      { cached: kept },
    )?.videoId,
    "keptkeptkep",
  );
  assert.equal(
    pickCutsceneUpload(
      [up("popularpopu", 900), up("keptkeptkep", 10, 600)],
      "Grand Theft Auto VI",
      { cached: kept },
    )?.videoId,
    "popularpopu",
    "a 20-minute compilation beats a short kept one",
  );
  assert.equal(
    pickCutsceneUpload(
      [up("popularpopu", 900), up("keptkeptkep", 10)],
      "Grand Theft Auto VI",
      { cached: () => false },
    )?.videoId,
    "popularpopu",
  );
});

test("the library is on the external drive only when it can be written; the Mac's own disk always", () => {
  const s = settings("/data", { dir: path.resolve("/Volumes/Storage/pulse-ytlibrary") });
  const yes = libraries(s, () => true);
  assert.deepEqual(
    yes.map((l) => [l.dir, l.external]),
    [
      [path.resolve("/Volumes/Storage/pulse-ytlibrary"), true],
      [path.join(path.resolve("/data"), "ytwhole", "files"), false],
    ],
  );
  assert.equal(yes[0]!.cap, 150 * 1024 ** 3);
  assert.equal(yes[1]!.cap, 25 * 1024 ** 3);
  assert.deepEqual(
    libraries(s, () => false).map((l) => l.external),
    [false],
  );
  assert.deepEqual(
    libraries(settings("/data"), () => true).map((l) => l.external),
    [false],
    "no drive set",
  );
});

// ---------------------------------------------------------------- the real thing, with ffmpeg

/** A 10-second 640x360 test video with sound, its frame number burnt into the picture's brightness steps. */
function fixture(dir: string): string {
  const file = path.join(dir, "fixture.mp4");
  execFileSync(FFMPEG, [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=640x360:rate=30:duration=10",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=10",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-g",
    "300",
    "-c:a",
    "aac",
    "-shortest",
    file,
  ]);
  return file;
}

const duration = (file: string) =>
  Number(
    execFileSync(
      FFPROBE,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        file,
      ],
      { encoding: "utf8" },
    ).trim(),
  );
const streams = (file: string) =>
  execFileSync(
    FFPROBE,
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,height",
      "-of",
      "csv=p=0",
      file,
    ],
    { encoding: "utf8" },
  ).trim();

function rig(root: string, src: string, over: Partial<WholeSettings> = {}) {
  const s = settings(root, { minFreeBytes: 0, ...over });
  const lib: Library = {
    dir: path.join(root, "lib"),
    cap: 10 * 1024 ** 3,
    external: true,
  };
  const calls = { whole: 0, section: 0 };
  let wholeImpl = async (args: string[]): Promise<unknown> => {
    const base = args[args.indexOf("-o") + 1]!.replace(".%(ext)s", "");
    fs.copyFileSync(src, `${base}.mp4`);
    fs.writeFileSync(
      `${base}.info.json`,
      JSON.stringify({ formats: [{ height: 360 }, { height: 240 }] }),
    );
    return { stdout: "", stderr: "" };
  };
  const deps = {
    settings: s,
    libraries: [
      lib,
      { dir: path.join(s.stateDir, "files"), cap: 1024 ** 3, external: false },
    ],
    section: async (args: string[]) => {
      calls.section++;
      fs.writeFileSync(args[args.indexOf("-o") + 1]!, "section");
      return { stdout: "section", stderr: "" };
    },
    whole: async (args: string[]) => {
      calls.whole++;
      return wholeImpl(args);
    },
  };
  return {
    s,
    lib,
    calls,
    deps,
    setWhole: (f: typeof wholeImpl) => (wholeImpl = f),
  };
}

test("one request fetches the whole video; every later section is cut from it, frame-accurate, with no request", async () => {
  const root = tmp();
  const src = fixture(root);
  const { s, lib, calls, deps } = rig(root, src);
  const out1 = path.join(root, "out", "a.download.mp4");
  await viaWholeVideo(
    YTDLP,
    cutsceneDownloadArgs(
      { videoId: ID, title: "", uploader: "", duration: 10 },
      2,
      4.5,
      out1,
    ),
    deps,
  );
  assert.deepEqual(calls, { whole: 1, section: 0 });
  assert.ok(
    Math.abs(duration(out1) - 2.5) < 0.1,
    `2.5 s cut, got ${duration(out1)}`,
  );
  assert.equal(
    streams(out1),
    "video,360",
    "pictures only, as the caller's format asked",
  );
  const kept = JSON.parse(
    fs.readFileSync(path.join(lib.dir, `${ID}.json`), "utf8"),
  ) as WholeEntry;
  assert.equal(kept.height, 360);
  assert.equal(kept.sourceHeight, 360);
  assert.equal(kept.audio, true);
  assert.ok(
    !fs.readdirSync(lib.dir).some((n) => n.includes(".dl.")),
    "no partial files left",
  );

  const out2 = path.join(root, "out", "b.download");
  await viaWholeVideo(
    YTDLP,
    [
      "--no-playlist",
      "-f",
      "ba[ext=m4a]/ba",
      "--download-sections",
      "*5.00-8.00",
      "-o",
      out2,
      URL,
    ],
    deps,
  );
  const out3 = path.join(root, "out", "c.mkv");
  await viaWholeVideo(YTDLP, quoteDownloadArgs(ID, 1, 3, out3), deps);
  assert.deepEqual(calls, { whole: 1, section: 0 }, "no further request");
  assert.match(streams(out2), /^audio,?$/);
  assert.ok(Math.abs(duration(out2) - 3) < 0.1);
  assert.match(
    streams(out3),
    /video,360[\s\S]*audio/,
    "4K asked for, the video's best (360) given, with sound",
  );
  const day = footageDay(new Date().toISOString().slice(0, 10), s.stateDir);
  assert.equal(day.wholeDownloads, 1);
  assert.equal(day.cacheHits, 2, "the first clip came from the copy fetched for it");
  assert.equal(day.clipsFromFreshCopies, 1);
  assert.equal(day.fetchedSeconds, 10);
  assert.ok(Math.abs(day.servedSeconds - 7.5) < 0.01);
});

test("a video the length filter refuses keeps sections, and is not asked for whole again", async () => {
  const root = tmp();
  const { calls, deps, setWhole } = rig(root, "");
  setWhole(async () => ({
    stdout: `[download] x does not pass filter (duration <= 14400 & !is_live), skipping ..`,
    stderr: "",
  }));
  const args = (n: number) => [
    "-f",
    "bv*",
    "--download-sections",
    `*${n}-${n + 2}`,
    "-o",
    path.join(root, `s${n}.mp4`),
    URL,
  ];
  await viaWholeVideo(YTDLP, args(1), deps);
  assert.deepEqual(calls, { whole: 1, section: 1 });
  await viaWholeVideo(YTDLP, args(5), deps);
  assert.deepEqual(calls, { whole: 1, section: 2 });
});

test("a caller that knows the video is too long spends no request on a whole download", async () => {
  const root = tmp();
  const { s, calls, deps } = rig(root, "");
  noteVideoDuration(ID, 5 * 3600, s);
  await viaWholeVideo(
    YTDLP,
    [
      "-f",
      "bv*",
      "--download-sections",
      "*1-3",
      "-o",
      path.join(root, "s.mp4"),
      URL,
    ],
    deps,
  );
  assert.deepEqual(calls, { whole: 0, section: 1 });
});

test("a pause met by the whole download hands the section call back to the guard, and leaves no note: whole again after the pause", async () => {
  const root = tmp();
  const src = fixture(root);
  const { calls, deps, setWhole } = rig(root, src);
  const orig = deps.whole;
  setWhole(async () => {
    throw new YtPausedError("blocked", Date.now() + 3_600_000, "signed");
  });
  const args = [
    "-f",
    "bv*",
    "--download-sections",
    "*1-3",
    "-o",
    path.join(root, "s.mp4"),
    URL,
  ];
  // The section call goes to the guard as before (here the stub serves it, as the guard's file cache would).
  await viaWholeVideo(YTDLP, args, deps);
  assert.deepEqual(calls, { whole: 1, section: 1 });
  deps.whole = orig;
  setWhole(async (a: string[]) => {
    const base = a[a.indexOf("-o") + 1]!.replace(".%(ext)s", "");
    fs.copyFileSync(src, `${base}.mp4`);
    return {};
  });
  await viaWholeVideo(YTDLP, args, deps);
  assert.deepEqual(calls, { whole: 2, section: 1 });
});

test("a section the guard answers itself (its file cache, a recent failure) never becomes a whole request", async () => {
  for (const answer of ["kept", "failed"] as const) {
    const root = tmp();
    const { s, calls, deps } = rig(root, "");
    await viaWholeVideo(YTDLP, ["-f", "bv*", "--download-sections", "*1-3", "-o", path.join(root, "s.mp4"), URL], {
      ...deps,
      guardAnswers: () => answer,
    });
    assert.deepEqual(calls, { whole: 0, section: 1 }, answer);
    const day = footageDay(new Date().toISOString().slice(0, 10), s.stateDir);
    assert.equal(answer === "kept" ? day.guardCacheHits : day.sectionDownloads, 1);
  }
});

test("a 4K section with no copy that serves it keeps its section download: a 1080 whole copy could not serve it", async () => {
  const root = tmp();
  const { calls, deps } = rig(root, "");
  await viaWholeVideo(YTDLP, quoteDownloadArgs(ID, 4, 9, path.join(root, "q.mkv")), deps);
  assert.deepEqual(calls, { whole: 0, section: 1 });
});

test("another process fetching the same video: its copy is waited for, never a second request", async () => {
  const root = tmp();
  const { s, calls, deps } = rig(root, "", { shareWaitMs: 0 });
  fs.mkdirSync(path.join(s.stateDir, "locks"), { recursive: true });
  fs.writeFileSync(path.join(s.stateDir, "locks", `${ID}.lock`), JSON.stringify({ pid: process.pid, at: Date.now(), token: "other" }));
  await viaWholeVideo(YTDLP, ["-f", "bv*", "--download-sections", "*1-3", "-o", path.join(root, "s.mp4"), URL], deps);
  assert.deepEqual(calls, { whole: 0, section: 1 });
});

test("a cut that times out keeps the library copy; a copy ffmpeg cannot read is dropped", async () => {
  const root = tmp();
  const src = fixture(root);
  const { lib, calls, deps } = rig(root, src);
  const args = (n: number) => ["-f", "bv*", "--download-sections", `*${n}-${n + 1}`, "-o", path.join(root, `c${n}.mp4`), URL];
  await viaWholeVideo(YTDLP, args(1), deps);
  assert.deepEqual(calls, { whole: 1, section: 0 });
  await viaWholeVideo(YTDLP, args(2), { ...deps, cut: async () => { throw Object.assign(new Error("ffmpeg killed"), { killed: true, signal: "SIGKILL" }); } });
  assert.deepEqual(calls, { whole: 1, section: 1 });
  assert.ok(fs.existsSync(path.join(lib.dir, `${ID}.mp4`)), "a slow cut never costs the copy");
  assert.ok(!fs.existsSync(path.join(root, "ytwhole", "notes", `${ID}.skip.json`)));
  fs.writeFileSync(path.join(lib.dir, `${ID}.mp4`), "broken");
  await viaWholeVideo(YTDLP, args(3), deps);
  assert.deepEqual(calls, { whole: 1, section: 2 });
  assert.ok(!fs.existsSync(path.join(lib.dir, `${ID}.mp4`)), "an unreadable copy is dropped, to be fetched again another time");
});

test("a proxy that fails to cut is dropped without a note, so the video can still be fetched whole", async () => {
  const root = tmp();
  const src = fixture(root);
  const { calls, deps } = rig(root, src);
  const idx = path.join(root, "sceneindex", "g");
  fs.mkdirSync(idx, { recursive: true });
  fs.copyFileSync(src, path.join(idx, "proxy.mp4"));
  fs.appendFileSync(path.join(idx, "proxy.mp4"), Buffer.alloc(1_100_000));
  fs.writeFileSync(path.join(idx, "index.json"), JSON.stringify({ source: { videoId: ID, duration: 10 }, proxy: { file: "proxy.mp4", height: 360 } }));
  let cuts = 0;
  const failing = { ...deps, cut: async () => { cuts++; throw new Error("Invalid data found when processing input"); } };
  await viaWholeVideo(YTDLP, sectionArgs(ID, 1, 3, 360, path.join(root, "a.mp4")), failing);
  assert.equal(cuts, 1);
  assert.deepEqual(calls, { whole: 0, section: 1 });
  assert.ok(!fs.existsSync(path.join(root, "ytwhole", "notes", `${ID}.skip.json`)));
  assert.ok(fs.existsSync(path.join(idx, "proxy.mp4")), "a proxy is never removed");
  await viaWholeVideo(YTDLP, sectionArgs(ID, 1, 3, 360, path.join(root, "b.mp4")), deps);
  assert.deepEqual(calls, { whole: 1, section: 1 }, "the dropped proxy no longer stands in the way");
});

test("the guard's own answer is found under the very keys the guard keeps: its file cache and its failure memory", () => {
  const dir = tmp();
  const args = cutsceneDownloadArgs({ videoId: ID, title: "", uploader: "", duration: 900 }, 12.5, 20, "/w/a.download.mp4");
  const o = { active: true, dir, signedForm: false, cookiesFile: "/c.txt" };
  assert.equal(guardWouldAnswer(args, o), undefined);
  assert.equal(guardWouldAnswer(args, { ...o, active: false }), undefined, "the guard off answers nothing");
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  // The signed-in form, as signedPull sends it: counted only when signedPull would send it.
  fs.writeFileSync(path.join(dir, "files", cacheKey(["--cookies", "/c.txt", ...args]) + ".mp4"), "x");
  assert.equal(guardWouldAnswer(args, o), undefined);
  assert.equal(guardWouldAnswer(args, { ...o, signedForm: true }), "kept");
  // The anonymous form, whatever the output file's name (the guard keys outputs by extension only).
  const elsewhere = cutsceneDownloadArgs({ videoId: ID, title: "", uploader: "", duration: 900 }, 12.5, 20, "/other/b.download.mp4");
  fs.writeFileSync(path.join(dir, "files", cacheKey(args) + ".mp4"), "x");
  assert.equal(guardWouldAnswer(elsewhere, o), "kept");
  const failing = cutsceneDownloadArgs({ videoId: ID, title: "", uploader: "", duration: 900 }, 30, 40, "/w/c.mp4");
  fs.writeFileSync(
    path.join(dir, "state.json"),
    JSON.stringify({ calls: [], failures: { [`anon:k:${cacheKey(failing)}`]: { until: Date.now() + 3_600_000, why: "HTTP Error 500" } } }),
  );
  assert.equal(guardWouldAnswer(failing, o), "failed");
  assert.equal(guardWouldAnswer(failing, { ...o, now: Date.now() + 2 * 3_600_000 }), undefined, "an ended failure is not");
});

test("a video's own call waits less for a whole download than background library work", () => {
  const s = { timeoutMs: 30 * 60_000, urgentTimeoutMs: 10 * 60_000 };
  assert.equal(wholeTimeoutMs(s, "short"), 10 * 60_000);
  assert.equal(wholeTimeoutMs(s, "long"), 10 * 60_000);
  assert.equal(wholeTimeoutMs(s, "background"), 30 * 60_000);
});

test("a whole download that ran out of time is not tried whole again for days: no request wasted every few hours", async () => {
  const root = tmp();
  let clock = Date.now();
  const { calls, deps, setWhole } = rig(root, "");
  setWhole(async () => {
    throw Object.assign(new Error("yt-dlp killed after 600s"), { killed: true, signal: "SIGKILL" });
  });
  const args = (n: number) => ["-f", "bv*", "--download-sections", `*${n}-${n + 1}`, "-o", path.join(root, `t${n}.mp4`), URL];
  const d = { ...deps, now: () => clock };
  await viaWholeVideo(YTDLP, args(1), d);
  clock += 7 * 3_600_000;
  await viaWholeVideo(YTDLP, args(2), d);
  assert.deepEqual(calls, { whole: 1, section: 2 });
  clock += 3 * 86_400_000;
  await viaWholeVideo(YTDLP, args(3), d);
  assert.deepEqual(calls, { whole: 2, section: 3 });
});

test("a lock held by another living process means its copy, never a second request; a dead holder's lock is taken", async () => {
  const root = tmp();
  const src = fixture(root);
  const { s, calls, deps } = rig(root, src, { shareWaitMs: 0 });
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
  try {
    fs.mkdirSync(path.join(s.stateDir, "locks"), { recursive: true });
    const lock = path.join(s.stateDir, "locks", `${ID}.lock`);
    fs.writeFileSync(lock, JSON.stringify({ pid: other.pid, at: Date.now(), token: "other" }));
    await viaWholeVideo(YTDLP, ["-f", "bv*", "--download-sections", "*1-2", "-o", path.join(root, "a.mp4"), URL], deps);
    assert.deepEqual(calls, { whole: 0, section: 1 });
    other.kill();
    await new Promise((r) => other.once("exit", r));
    await viaWholeVideo(YTDLP, ["-f", "bv*", "--download-sections", "*1-2", "-o", path.join(root, "b.mp4"), URL], deps);
    assert.deepEqual(calls, { whole: 1, section: 1 });
    assert.ok(!fs.existsSync(lock), "released after the download");
  } finally {
    other.kill();
  }
});

test("a cut that fails while ffprobe cannot finish either (a slow drive) keeps the copy", async () => {
  const root = tmp();
  const src = fixture(root);
  const { lib, calls, deps } = rig(root, src);
  const args = (n: number) => ["-f", "bv*", "--download-sections", `*${n}-${n + 1}`, "-o", path.join(root, `p${n}.mp4`), URL];
  await viaWholeVideo(YTDLP, args(1), deps);
  await viaWholeVideo(YTDLP, args(2), {
    ...deps,
    cut: async () => {
      throw new Error("Invalid data found when processing input");
    },
    probe: async () => {
      throw Object.assign(new Error("ffprobe killed"), { killed: true, signal: "SIGKILL" });
    },
  });
  assert.deepEqual(calls, { whole: 1, section: 1 });
  assert.ok(fs.existsSync(path.join(lib.dir, `${ID}.mp4`)));
});

test("records that are not the library's own are never trusted, and a folder without the library's mark is never pruned", () => {
  const root = tmp();
  const s = settings(root);
  const lib: Library = { dir: path.join(root, "lib"), cap: 0, external: true };
  fs.mkdirSync(lib.dir, { recursive: true });
  fs.writeFileSync(path.join(root, "precious.mp4"), Buffer.alloc(10));
  fs.writeFileSync(path.join(lib.dir, `${ID}.json`), JSON.stringify(entry({ file: "../precious.mp4" })));
  fs.writeFileSync(path.join(lib.dir, "bbbbbbbbbbb.mp4"), Buffer.alloc(10));
  fs.writeFileSync(path.join(lib.dir, "bbbbbbbbbbb.json"), JSON.stringify(entry({ videoId: "bbbbbbbbbbb", file: "bbbbbbbbbbb.mp4" })));
  assert.deepEqual(pruneLibrary(s, lib), [], "no mark: not ours to prune");
  fs.writeFileSync(path.join(lib.dir, ".pulse-ytlibrary"), "");
  assert.deepEqual(pruneLibrary(s, lib), ["bbbbbbbbbbb"]);
  assert.ok(fs.existsSync(path.join(root, "precious.mp4")), "a record naming a path outside is ignored");
});

test("a whole download that times out falls back to the section in the same call", async () => {
  const root = tmp();
  const { calls, deps, setWhole } = rig(root, "");
  setWhole(async () => {
    throw Object.assign(new Error("yt-dlp killed after 3600s"), {
      killed: true,
    });
  });
  const out = path.join(root, "s.mp4");
  await viaWholeVideo(
    YTDLP,
    ["-f", "bv*", "--download-sections", "*1-3", "-o", out, URL],
    deps,
  );
  assert.deepEqual(calls, { whole: 1, section: 1 });
  assert.equal(fs.readFileSync(out, "utf8"), "section");
});

test("off, every call is exactly today's download", async () => {
  const root = tmp();
  const { calls, deps } = rig(root, "", { on: false });
  const args = [
    "-f",
    "bv*",
    "--download-sections",
    "*1-3",
    "-o",
    path.join(root, "s.mp4"),
    URL,
  ];
  const seen: string[][] = [];
  await viaWholeVideo(YTDLP, args, {
    ...deps,
    section: async (a) => (seen.push(a), { stdout: "", stderr: "" }),
  });
  assert.deepEqual(seen, [args]);
  assert.equal(calls.whole, 0);
});

test("a scene index proxy as good as the caller asked for serves with no request; a taller ask fetches the whole video", async () => {
  const root = tmp();
  const src = fixture(root);
  const { calls, deps } = rig(root, src);
  const idx = path.join(root, "sceneindex", "some-game");
  fs.mkdirSync(idx, { recursive: true });
  fs.copyFileSync(src, path.join(idx, "proxy.mp4"));
  // Big enough to count as a proxy.
  fs.appendFileSync(path.join(idx, "proxy.mp4"), Buffer.alloc(1_100_000));
  fs.writeFileSync(
    path.join(idx, "index.json"),
    JSON.stringify({
      source: { videoId: ID, duration: 10 },
      proxy: { file: "proxy.mp4", height: 360 },
    }),
  );
  const low = path.join(root, "low.mp4");
  await viaWholeVideo(YTDLP, sectionArgs(ID, 1, 3, 360, low), deps);
  assert.deepEqual(calls, { whole: 0, section: 0 });
  assert.ok(Math.abs(duration(low) - 2) < 0.1);
  const high = path.join(root, "high.mp4");
  await viaWholeVideo(
    YTDLP,
    cutsceneDownloadArgs(
      { videoId: ID, title: "", uploader: "", duration: 10 },
      1,
      3,
      high,
    ),
    deps,
  );
  assert.deepEqual(calls, { whole: 1, section: 0 });
});

test("pruning keeps the library under its cap and never removes a copy another process is reading", () => {
  const root = tmp();
  const s = settings(root);
  const lib: Library = {
    dir: path.join(root, "lib"),
    cap: 2500,
    external: true,
  };
  fs.mkdirSync(lib.dir, { recursive: true });
  const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"];
  ids.forEach((id, i) => {
    fs.writeFileSync(path.join(lib.dir, `${id}.mp4`), Buffer.alloc(1000));
    fs.writeFileSync(
      path.join(lib.dir, `${id}.json`),
      JSON.stringify(entry({ videoId: id, file: `${id}.mp4`, bytes: 1000 })),
    );
    const t = new Date(Date.now() - (10 - i) * 60_000);
    fs.utimesSync(path.join(lib.dir, `${id}.json`), t, t);
  });
  fs.writeFileSync(path.join(lib.dir, "unrelated.mp4"), "not ours");
  fs.writeFileSync(path.join(lib.dir, ".pulse-ytlibrary"), "");
  // The oldest is being read by a living process (this one).
  fs.mkdirSync(path.join(s.stateDir, "use"), { recursive: true });
  fs.writeFileSync(
    path.join(s.stateDir, "use", `aaaaaaaaaaa.${process.pid}.x`),
    "1",
  );
  assert.deepEqual(pruneLibrary(s, lib), ["bbbbbbbbbbb"]);
  assert.ok(fs.existsSync(path.join(lib.dir, "aaaaaaaaaaa.mp4")));
  assert.ok(
    fs.existsSync(path.join(lib.dir, "unrelated.mp4")),
    "nothing outside the library's own files",
  );
});
