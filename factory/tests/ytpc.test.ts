// The Mac's side of the PC's second tier (YT_PC_TIER, src/lib/ytwhole.ts): copies the PC holds leave the Mac's library
// first, a video the PC holds is asked back before a request is spent on it, a Short never waits longer than before, and
// the day's numbers count what came back.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { FFMPEG } from "../src/lib/bin.ts";
import {
  evictionPlan,
  footageDay,
  pcAlive,
  pcMirrored,
  pcWaitMs,
  pruneLibrary,
  summariseDay,
  viaWholeVideo,
  wholeSettings,
  wholeTimeoutAfterWait,
  type Library,
  type WholeEntry,
  type WholeSettings,
} from "../src/lib/ytwhole.ts";
import { cutsceneDownloadArgs } from "../src/assets/cutscenes.ts";
import type { YtPriority } from "../src/lib/ytguard.ts";

const ID = "PcTierVid01";
const YTDLP = "/opt/homebrew/bin/yt-dlp";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ytpc-"));
const settings = (
  root: string,
  over: Partial<WholeSettings> = {},
): WholeSettings => ({
  ...wholeSettings({
    DATA_DIR: root,
    YT_WHOLE_VIDEO: "true",
    YT_PC_TIER: "true",
  }),
  minFreeBytes: 0,
  ...over,
});
const entry = (id: string, over: Partial<WholeEntry> = {}): WholeEntry => ({
  videoId: id,
  file: `${id}.mp4`,
  height: 360,
  sourceHeight: 360,
  duration: 10,
  audio: true,
  bytes: 1000,
  at: "2026-12-05T00:00:00.000Z",
  ...over,
});
const pcDir = (s: WholeSettings) => path.join(s.stateDir, "pc");
function pcHolds(s: WholeSettings, entries: WholeEntry[], ms = Date.now()) {
  fs.mkdirSync(pcDir(s), { recursive: true });
  fs.writeFileSync(
    path.join(pcDir(s), "mirrored.json"),
    JSON.stringify({
      ms,
      videos: Object.fromEntries(entries.map((e) => [e.videoId, e])),
    }),
  );
}
function pcRunning(s: WholeSettings, ms = Date.now()) {
  fs.mkdirSync(pcDir(s), { recursive: true });
  fs.writeFileSync(path.join(pcDir(s), "pc.json"), JSON.stringify({ ms }));
}

test("the settings: off unless YT_PC_TIER, waits of 15 minutes, 5 minutes and 60 seconds", () => {
  assert.equal(wholeSettings({}).pcTier, false);
  const s = wholeSettings({ YT_PC_TIER: "true" });
  assert.equal(s.pcTier, true);
  assert.equal(s.pcWaitMs, 15 * 60_000);
  assert.equal(s.pcLongWaitMs, 5 * 60_000);
  assert.equal(s.pcShortWaitMs, 60_000);
  assert.equal(
    wholeSettings({ YT_PC_SHORT_WAIT_SECONDS: "30" }).pcShortWaitMs,
    30_000,
  );
});

test("copies the PC holds leave first, least recently used among them; the Mac's only copies still leave when needed", () => {
  const e = (id: string, usedAt: number, mirrored: boolean, busy = false) => ({
    id,
    bytes: 100,
    usedAt,
    busy,
    mirrored,
  });
  assert.deepEqual(
    evictionPlan(
      [e("old-only", 1, false), e("new-pc", 9, true), e("mid-pc", 5, true)],
      200,
    ),
    ["mid-pc"],
    "the PC's oldest first, not the oldest overall",
  );
  assert.deepEqual(
    evictionPlan(
      [
        e("old-only", 1, false),
        e("new-pc", 9, true),
        e("mid-pc", 5, true, true),
      ],
      0,
    ),
    ["new-pc", "old-only"],
    "a busy copy stays; then the Mac's only copy goes, so the Mac never fills",
  );
  assert.deepEqual(
    evictionPlan([e("a", 1, false), e("b", 2, false)], 100),
    ["a"],
    "without the PC: as before",
  );
});

test("pruning reads the PC's list: a copy at the same size counts, a different one does not, and off means as before", () => {
  const root = tmp();
  const s = settings(root);
  const lib: Library = {
    dir: path.join(root, "lib"),
    cap: 2500,
    external: true,
  };
  fs.mkdirSync(lib.dir, { recursive: true });
  fs.writeFileSync(path.join(lib.dir, ".pulse-ytlibrary"), "");
  const ids = ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"];
  ids.forEach((id, i) => {
    fs.writeFileSync(path.join(lib.dir, `${id}.mp4`), Buffer.alloc(1000));
    fs.writeFileSync(
      path.join(lib.dir, `${id}.json`),
      JSON.stringify(entry(id)),
    );
    const t = new Date(Date.now() - (10 - i) * 60_000);
    fs.utimesSync(path.join(lib.dir, `${id}.json`), t, t);
  });
  // The PC holds the newest (c) at the same size, and b at another size (a different copy).
  pcHolds(s, [entry("ccccccccccc"), entry("bbbbbbbbbbb", { bytes: 999 })]);
  assert.deepEqual(
    pruneLibrary({ ...s, pcTier: false }, { ...lib, cap: 1e9 }),
    [],
    "under the cap: nothing",
  );
  assert.deepEqual(
    pruneLibrary(s, lib),
    ["ccccccccccc"],
    "the copy the PC holds, though the newest",
  );
  assert.ok(fs.existsSync(path.join(lib.dir, "aaaaaaaaaaa.mp4")));
  const s2 = settings(tmp(), { pcTier: false });
  fs.writeFileSync(path.join(lib.dir, "ccccccccccc.mp4"), Buffer.alloc(1000));
  fs.writeFileSync(
    path.join(lib.dir, "ccccccccccc.json"),
    JSON.stringify(entry("ccccccccccc")),
  );
  assert.deepEqual(
    pruneLibrary(s2, lib),
    ["aaaaaaaaaaa"],
    "off: the least recently used, as before",
  );
});

test("the PC's list is trusted only when on, fresh and the library's own records", () => {
  const root = tmp();
  const s = settings(root);
  pcHolds(s, [
    entry("aaaaaaaaaaa"),
    entry("bbbbbbbbbbb", { file: "../x.mp4" }),
    entry("short", {}),
  ]);
  assert.deepEqual([...pcMirrored(s).keys()], ["aaaaaaaaaaa"]);
  assert.equal(pcMirrored({ ...s, pcTier: false }).size, 0);
  pcHolds(s, [entry("aaaaaaaaaaa")], Date.now() - 8 * 24 * 3_600_000);
  assert.equal(pcMirrored(s).size, 0, "a week-old list");
  assert.equal(pcAlive(s), false);
  pcRunning(s);
  assert.equal(pcAlive(s), true);
  pcRunning(s, Date.now() - 4 * 60_000);
  assert.equal(pcAlive(s), false, "a heartbeat four minutes old");
});

test("how long a call waits for the PC, and a Short's whole download shortened by its wait", () => {
  const s = wholeSettings({ YT_PC_TIER: "true" });
  assert.equal(pcWaitMs(s, "background", true), 15 * 60_000);
  assert.equal(pcWaitMs(s, "long", true), 5 * 60_000);
  assert.equal(pcWaitMs(s, "short", true), 60_000);
  assert.equal(
    pcWaitMs(s, "background", false),
    0,
    "the PC's job not running: no wait",
  );
  assert.equal(
    wholeTimeoutAfterWait(s, "short", 60_000),
    9 * 60_000,
    "10 minutes today, one of them spent waiting",
  );
  assert.equal(wholeTimeoutAfterWait(s, "short", 0), 10 * 60_000);
  assert.equal(wholeTimeoutAfterWait(s, "long", 60_000), 10 * 60_000);
  assert.equal(wholeTimeoutAfterWait(s, "background", 60_000), 30 * 60_000);
});

test("the day's numbers count the videos the PC sent back and the clips cut from them", () => {
  const d = summariseDay(
    "2026-12-05",
    [
      { k: "pc", id: "a" },
      { k: "pc", id: "b" },
      { k: "hit", id: "a", s: 4, pc: true },
      { k: "hit", id: "c", s: 4 },
    ],
    0,
  );
  assert.equal(d.pcReturns, 2);
  assert.equal(d.clipsFromPc, 1);
  assert.equal(d.cacheHits, 2);
});

// ---------------------------------------------------------------- a call, with ffmpeg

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
    "-c:a",
    "aac",
    "-shortest",
    file,
  ]);
  return file;
}

function rig(
  root: string,
  priority: YtPriority,
  over: Partial<WholeSettings> = {},
) {
  const s = settings(root, over);
  const src = fixture(root);
  const lib: Library = {
    dir: path.join(root, "lib"),
    cap: 10 * 1024 ** 3,
    external: true,
  };
  fs.mkdirSync(lib.dir, { recursive: true });
  let clock = Date.now();
  const calls = { whole: 0, section: 0, slept: 0, wholeTimeout: 0 };
  let onSleep = () => {};
  const deps = {
    settings: s,
    libraries: [
      lib,
      { dir: path.join(s.stateDir, "files"), cap: 1024 ** 3, external: false },
    ],
    now: () => clock,
    sleep: async (ms: number) => {
      calls.slept += ms;
      clock += ms;
      onSleep();
    },
    priority: () => priority,
    guardAnswers: () => undefined,
    section: async (args: string[]) => {
      calls.section++;
      fs.writeFileSync(args[args.indexOf("-o") + 1]!, "section");
      return { stdout: "", stderr: "" };
    },
    whole: async (args: string[], timeoutMs: number) => {
      calls.whole++;
      calls.wholeTimeout = timeoutMs;
      const base = args[args.indexOf("-o") + 1]!.replace(".%(ext)s", "");
      fs.copyFileSync(src, `${base}.mp4`);
      fs.writeFileSync(`${base}.info.json`, JSON.stringify({ formats: [{ height: 360 }] }));
      return { stdout: "", stderr: "" };
    },
  };
  /** The PC sending the video back as windows/ytlibrary-sync.mjs does: the file, then the record. */
  const sendBack = () => {
    fs.copyFileSync(src, path.join(lib.dir, `${ID}.mp4`));
    fs.writeFileSync(
      path.join(lib.dir, `${ID}.json`),
      JSON.stringify(
        entry(ID, {
          bytes: fs.statSync(src).size,
          fromPc: new Date().toISOString(),
        }),
      ),
    );
  };
  const held = entry(ID, { bytes: fs.statSync(src).size });
  return {
    s,
    lib,
    calls,
    deps,
    sendBack,
    held,
    setOnSleep: (f: () => void) => (onSleep = f),
  };
}

const callArgs = (out: string) =>
  cutsceneDownloadArgs(
    { videoId: ID, title: "", uploader: "", duration: 10 },
    2,
    4,
    out,
  );
const asked = (s: WholeSettings) => {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(pcDir(s), "wanted", `${ID}.json`), "utf8"),
    ) as {
      dir: string;
      priority: string;
    };
  } catch {
    return undefined;
  }
};

test("a video the PC holds is asked back and cut when it arrives: no request at all, counted as from the PC", async () => {
  const root = tmp();
  const r = rig(root, "long");
  pcHolds(r.s, [r.held]);
  pcRunning(r.s, r.deps.now());
  let polls = 0;
  r.setOnSleep(() => {
    if (++polls === 3) r.sendBack();
  });
  const out = path.join(root, "out", "a.mp4");
  await viaWholeVideo(YTDLP, callArgs(out), r.deps);
  assert.deepEqual(
    { whole: r.calls.whole, section: r.calls.section },
    { whole: 0, section: 0 },
  );
  assert.equal(
    asked(r.s)?.dir,
    r.lib.dir,
    "asked into the library a whole download would use",
  );
  assert.equal(asked(r.s)?.priority, "long");
  assert.equal(r.calls.slept, 15_000, "polled every 5 seconds until it came");
  assert.ok(fs.statSync(out).size > 1000);
  const day = footageDay(new Date().toISOString().slice(0, 10), r.s.stateDir);
  assert.equal(day.clipsFromPc, 1);
  assert.equal(day.wholeDownloads, 0);
});

test("the PC's job not running: asked for later, no wait, and fetched exactly as before", async () => {
  const root = tmp();
  const r = rig(root, "background");
  pcHolds(r.s, [r.held]);
  await viaWholeVideo(YTDLP, callArgs(path.join(root, "out", "a.mp4")), r.deps);
  assert.equal(r.calls.slept, 0);
  assert.equal(r.calls.whole, 1, "today's whole download");
  assert.equal(r.calls.wholeTimeout, 30 * 60_000);
  assert.ok(asked(r.s), "the ask stays for when the PC's job runs");
});

test("a Short waits at most its minute, and that minute comes off its whole download's time", async () => {
  const root = tmp();
  const r = rig(root, "short");
  pcHolds(r.s, [r.held]);
  pcRunning(r.s, r.deps.now());
  await viaWholeVideo(YTDLP, callArgs(path.join(root, "out", "a.mp4")), r.deps);
  assert.equal(r.calls.slept, 60_000);
  assert.equal(r.calls.whole, 1);
  assert.equal(
    r.calls.wholeTimeout,
    9 * 60_000,
    "10 minutes in all, as before",
  );
});

test("a video the PC does not hold, or holds in a copy that cannot serve, is never asked for; off, nothing changes", async () => {
  const root = tmp();
  const r = rig(root, "long");
  pcRunning(r.s, r.deps.now());
  pcHolds(r.s, [{ ...r.held, duration: 1 }]); // the section starts after the PC's copy ends
  await viaWholeVideo(YTDLP, callArgs(path.join(root, "out", "a.mp4")), r.deps);
  assert.equal(asked(r.s), undefined);
  assert.equal(r.calls.slept, 0);
  assert.equal(r.calls.whole, 1);

  const root2 = tmp();
  const off = rig(root2, "long", { pcTier: false });
  pcHolds(off.s, [off.held]);
  pcRunning(off.s, off.deps.now());
  await viaWholeVideo(
    YTDLP,
    callArgs(path.join(root2, "out", "a.mp4")),
    off.deps,
  );
  assert.equal(asked(off.s), undefined);
  assert.equal(off.calls.slept, 0);
  assert.equal(off.calls.whole, 1);
});

test("an ask the PC clears without sending the video (it no longer holds it, no room) ends the wait at once", async () => {
  const root = tmp();
  const r = rig(root, "background");
  pcHolds(r.s, [r.held]);
  pcRunning(r.s, r.deps.now());
  let polls = 0;
  r.setOnSleep(() => {
    if (++polls === 2) fs.rmSync(path.join(pcDir(r.s), "wanted", `${ID}.json`));
  });
  await viaWholeVideo(YTDLP, callArgs(path.join(root, "out", "a.mp4")), r.deps);
  assert.equal(r.calls.slept, 10_000, "two polls, not 15 minutes");
  assert.equal(r.calls.whole, 1, "then fetched as before");
});

test("another process already fetching the video: asked, but not waited for (its copy comes anyway)", async () => {
  const root = tmp();
  const r = rig(root, "long", { shareWaitMs: 0 });
  pcHolds(r.s, [r.held]);
  pcRunning(r.s, r.deps.now());
  fs.mkdirSync(path.join(r.s.stateDir, "locks"), { recursive: true });
  fs.writeFileSync(
    path.join(r.s.stateDir, "locks", `${ID}.lock`),
    JSON.stringify({ pid: process.pid, at: r.deps.now(), token: "other" }),
  );
  fs.mkdirSync(path.join(root, "out"), { recursive: true });
  await viaWholeVideo(YTDLP, callArgs(path.join(root, "out", "a.mp4")), r.deps);
  assert.equal(r.calls.slept, 0);
  assert.ok(asked(r.s));
  assert.equal(r.calls.whole, 0, "no second request while another holds the lock");
});

