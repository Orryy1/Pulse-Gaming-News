import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  readdir,
  writeFile,
  rm,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { clipSound } from "./find-highlights.mjs";
import { tagsPerSecond } from "./soundtags.mjs";
import {
  probe,
  loudnessPerSecond,
  motionPerSecond,
  excitement,
  pickWindows,
  reviewTimes,
  prepareClip,
  replaceJSON,
  readJSON,
  existingClip,
  deliverClip,
} from "./highlight-media.mjs";

test("Apple speech tags and spans use the cut duration for both long and whole recordings", () => {
  const windows = [8, 48, 58].map((t) => ({ t, d: 4, top: [["speech", 0.9]] }));
  const tags = tagsPerSecond(windows, 90);
  assert.deepEqual(clipSound(windows, tags, { start: 10 }, 90), {
    tags: { speech: 2 },
    speech: [{ from: 0, to: 1 }, { from: 39, to: 40 }],
    speech_share: 0.05,
  });
  assert.deepEqual(clipSound(windows, tags, { start: 0, whole: true }, 12), {
    tags: { speech: 2 },
    speech: [{ from: 9, to: 11 }],
    speech_share: 0.17,
  });
});

async function temp(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "pulse-review-fixture-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function ffmpeg(...args) {
  execFileSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", ...args], {
    windowsHide: true,
  });
}

for (const rate of [8000, 44100, 48000]) {
  test("impulse at 67s is measured at 67s at " + rate + " Hz", async (t) => {
    const dir = await temp(t);
    const file = path.join(dir, "synthetic audio.wav");
    ffmpeg(
      "-f",
      "lavfi",
      "-i",
      "aevalsrc='sin(2*PI*440*t)*if(between(t,67.1,67.9),0.7,0.006)':s=" +
        rate +
        ":d=98.45",
      file,
    );
    const levels = await loudnessPerSecond(file);
    assert.equal(levels.length, 99);
    assert.equal(levels.indexOf(Math.max(...levels)), 67);
    const moving = new Array(99).fill(0.12);
    const w = pickWindows(excitement(levels, moving), 98.45);
    assert.equal(w.length, 1);
    assert.equal(w[0].peakAt, 67);
    assert.equal(w[0].start, 53);
  });
}

test("rank the actual clips with the gap after recentring and replace already used moments", () => {
  const score = new Array(602).fill(0);
  for (const [i, s] of [
    [14, 4],
    [103, 3],
    [191, 2],
    [407, 1.5],
    [601, 3],
  ])
    score[i] = s;
  const full = pickWindows(score, 601.5);
  assert.equal(full[0].start, 0);
  assert.ok(full.some((w) => w.peakAt === 601 && w.start <= 561.5));
  const next = pickWindows(score, 601.5, [
    [0, 40],
    [562, 602],
  ]);
  assert.equal(next.length, 2);
  assert.deepEqual(
    next.map((w) => w.peakAt),
    [103, 407],
  );
  for (let seed = 3; seed < 88; seed++) {
    const n = 1920 + seed / 127;
    const a = Array.from(
      { length: Math.ceil(n) },
      (_, i) => Math.sin(i * seed) ** 32 * 4,
    );
    const wins = pickWindows(a, n);
    assert.ok(wins.length >= 2 && wins.length <= 12);
    for (const [i, w] of wins.entries()) {
      assert.ok(w.peakAt >= w.start && w.peakAt < w.start + 40);
      assert.ok(w.start >= 0 && w.start + 40 <= n);
      if (i) assert.ok(w.start - wins[i - 1].start >= 90);
    }
  }
});

test("silence, menus and isolated sound spikes cannot outrank a moving sequence", () => {
  const volume = new Array(340).fill(-32);
  const motion = new Array(340).fill(0);
  volume[42] = -4;
  motion[42] = 0.92;
  for (let i = 215; i < 247; i++) motion[i] = 0.16;
  volume[230] = -6;
  const w = pickWindows(excitement(volume, motion), volume.length);
  assert.equal(w[0].peakAt, 230);
  assert.deepEqual(
    pickWindows(
      excitement(
        volume.map(() => -90),
        motion,
      ),
      340,
    ),
    [],
  );
  assert.deepEqual(
    pickWindows(
      excitement(
        volume,
        motion.map(() => 0),
      ),
      340,
    ),
    [],
  );
});

test("an actual peak and the tail of the outcome get frames within the same eight images", () => {
  for (const d of [3, 12.82, 40, 74.9]) {
    for (const peak of [null, 0, Math.floor(0.45 * d), d - 0.1]) {
      const times = reviewTimes(d, peak);
      assert.equal(times.length, 8);
      assert.ok(times[0] >= 0 && times[7] < d && times[7] > d - 0.8);
      for (let i = 1; i < 8; i++) assert.ok(times[i] > times[i - 1]);
      if (peak != null) assert.ok(times.some((t) => Math.abs(t - peak) < 0.8));
    }
  }
});

test("bad probes do not turn broken files into a completed no-highlight result", async (t) => {
  const dir = await temp(t);
  const broken = path.join(dir, "bad.mkv");
  await writeFile(broken, "broken media");
  await assert.rejects(probe(broken));
  await assert.rejects(loudnessPerSecond(broken));
  await assert.rejects(motionPerSecond(broken, 40));
});

test("a non-MP4 owner clip is converted to real H.264/AAC with eight frames", async (t) => {
  const dir = await temp(t);
  const source = path.join(dir, "clip.mkv");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=256x144:rate=25:duration=7",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=880:sample_rate=44100:duration=7",
    "-g",
    "25",
    "-c:v",
    "mpeg4",
    "-c:a",
    "pcm_s16le",
    source,
  );
  const info = await probe(source);
  assert.equal(info.seconds, 7);
  const motion = await motionPerSecond(source, info.seconds);
  assert.equal(motion.length, 7);
  assert.ok(motion.some((x) => x > 0));
  const out = path.join(dir, "fixture");
  const prepared = await prepareClip(
    source,
    info,
    { start: 0, whole: true },
    out,
    { cpuOnly: true },
  );
  const clip = await probe(path.join(out, "clip.mp4"));
  assert.equal(clip.video.codec_name, "h264");
  assert.equal(clip.audio.codec_name, "aac");
  assert.equal(prepared.frames.length, 8);
  assert.equal(prepared.frame_times.length, 8);
  for (const file of prepared.frames)
    assert.ok((await readFile(path.join(out, file))).length > 200);
});

test("state replacement is complete and bad or non-existent files are different", async (t) => {
  const dir = await temp(t);
  const p = path.join(dir, "state.json");
  assert.equal(await readJSON(p, null), null);
  await writeFile(p, "{");
  await assert.rejects(readJSON(p, null));
  assert.equal(await readFile(p, "utf8"), "{");
  await replaceJSON(p, { n: 1 });
  await replaceJSON(p, { n: 2 });
  assert.deepEqual(await readJSON(p, null), { n: 2 });
  assert.deepEqual(await readdir(dir), ["state.json"]);
});

test("a review owned by the factory cannot be silently reset on retry", async (t) => {
  const root = await temp(t);
  const dir = path.join(root, "gp_0123456789");
  assert.equal(await existingClip(dir), false);
  await mkdir(dir);
  await assert.rejects(existingClip(dir));
  await replaceJSON(path.join(dir, "meta.json"), {
    id: path.basename(dir),
    status: "rejected",
  });
  assert.equal(await existingClip(dir), true);
  assert.equal(
    (await readJSON(path.join(dir, "meta.json"))).status,
    "rejected",
  );
});

test("an interrupted new cut cannot leak a partial inbox folder or overwrite an edit", async (t) => {
  const folder = await temp(t),
    inbox = path.join(folder, "inbox"),
    id = "gp_0123456789";
  await mkdir(inbox);
  await assert.rejects(
    deliverClip(inbox, id, async (dir) => {
      await writeFile(path.join(dir, "clip.mp4"), "partial");
      throw Error("cancelled");
    }),
    /cancelled/,
  );
  assert.deepEqual(await readdir(folder), ["inbox"]);
  assert.deepEqual(await readdir(inbox), []);
  assert.equal(
    await deliverClip(inbox, id, async () => ({ id, status: "new" })),
    true,
  );
  const f = path.join(inbox, id, "meta.json");
  await replaceJSON(f, { id, status: "picked" });
  assert.equal(
    await deliverClip(inbox, id, async () => assert.fail("ran twice")),
    false,
  );
  assert.equal((await readJSON(f)).status, "picked");
});

import { fileURLToPath } from "node:url";

test("dry first run, a real isolated import, and a retry preserve approval state", async (t) => {
  const folder = await temp(t);
  const root = path.join(folder, "Game Inbox");
  const watch = path.join(folder, "My records");
  await mkdir(watch);
  const { utimes } = await import("node:fs/promises");
  const input = path.join(watch, "2026-09-01 Experiment [v140].mp4");
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=25:duration=8",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=8",
    "-g",
    "25",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    input,
  );
  await utimes(input, 1, 1);
  const run = (...extra) =>
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL("find-highlights.mjs", import.meta.url)),
        "--watch-only",
        ...extra,
      ],
      {
        windowsHide: true,
        encoding: "utf8",
        env: {
          ...process.env,
          GAMEPLAY_WATCH: watch,
          GAMEPLAY_ROOT: root,
          APPLE_SOUND_TAGS: "0",
        },
      },
    );
  assert.match(run("--dry"), /would cut/);
  await assert.rejects(readdir(root), { code: "ENOENT" });
  run("--include-existing");
  const inbox = path.join(root, "inbox");
  const files = await readdir(inbox);
  assert.equal(files.length, 1);
  const p = path.join(inbox, files[0], "meta.json");
  const meta = await readJSON(p);
  assert.equal(meta.status, "new");
  assert.equal(meta.frames.length, 8);
  assert.equal(meta.frame_times.length, 8);
  assert.equal(meta.source.title, "Experiment");
  assert.equal(meta.clip.peak_in_clip, null);
  await replaceJSON(p, { ...meta, status: "picked" });
  await replaceJSON(path.join(root, "state.json"), { done: {} });
  run();
  assert.equal((await readJSON(p)).status, "picked");
  const state = await readJSON(path.join(root, "state.json"));
  assert.equal(Object.keys(state.done).length, 1);
  assert.ok(!state.unnotified);
});

test("overlapping finder runs do not process the same recording twice", async (t) => {
  const { withLock } = await import("./highlight-media.mjs");
  const folder = await temp(t);
  const lock = path.join(folder, ".finder.lock");
  await withLock(lock, async () => {
    await withLock(lock, () => assert.fail("second run"));
  });
  await assert.rejects(
    withLock(lock, () => {
      throw Error("cut failed");
    }),
    /cut failed/,
  );
  assert.deepEqual(await readdir(folder), []);
});
