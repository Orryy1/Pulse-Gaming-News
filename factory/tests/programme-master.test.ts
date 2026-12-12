import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
import { FFMPEG, FFPROBE } from "../src/lib/bin.ts";
import { loudness, normaliseLoudness, technicalQa } from "../src/qa/media.ts";

const run = promisify(execFile);

async function source(t: TestContext, audio: string, seconds = 2) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-master-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const raw = path.join(dir, "raw.mkv");
  const out = path.join(dir, "master.mp4");
  await run(FFMPEG, [
    "-v", "error", "-f", "lavfi", "-i", "color=blue:s=96x54:r=10",
    "-f", "lavfi", "-i", audio, "-t", String(seconds),
    "-c:v", "libx264", "-threads", "1", "-c:a", "pcm_f32le",
    "-metadata", "title=Programme test", "-metadata:s:a:0", "language=eng", raw,
  ]);
  return { raw, out, dir };
}

async function level(file: string, from: number) {
  const { stderr } = await run(FFMPEG, [
    "-hide_banner", "-ss", String(from), "-i", file, "-t", "1",
    "-vn", "-af", "volumedetect", "-f", "null", "-",
  ]);
  return Number(stderr.match(/mean_volume: ([\d.-]+)/)?.[1]);
}

test("a deliberately quiet intro stays 9.5 dB below the reveal with no gain riding", async (t) => {
  const { raw, out } = await source(t, "aevalsrc='sin(2*PI*500*t)*if(lt(t,5),0.04,0.12)':s=48000", 12);
  await normaliseLoudness(raw, out);
  const contrast = await level(out, 9) - await level(out, 1);
  assert.ok(Math.abs(contrast - 9.54) < 0.3, "contrast " + contrast + " dB");
  const lufs = await loudness(out);
  assert.ok(Math.abs(lufs + 16) <= 0.3, "integrated " + lufs + " LUFS");
  t.diagnostic(JSON.stringify({ contrastDb: Number(contrast.toFixed(1)), lufs }));
});

test("a short stereo transient leaves headroom after AAC while speech-level content stays audible", async (t) => {
  const { raw, out } = await source(t, "aevalsrc='0.05*sin(2*PI*500*t)+if(between(t,1,1.004),0.9*sin(2*PI*2500*t),0)|0.05*sin(2*PI*700*t)':s=44100", 4);
  await fs.writeFile(out, "replace me only after verification");
  await normaliseLoudness(raw, out);
  // Independent check of the decoded file using loudnorm's input metering.
  const { stderr } = await run(FFMPEG, [
    "-hide_banner", "-i", out, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-",
  ]);
  const peak = Number(stderr.match(/"input_tp"\s*:\s*"([^"]+)"/)?.[1]);
  const lufs = Number(stderr.match(/"input_i"\s*:\s*"([^"]+)"/)?.[1]);
  assert.ok(peak <= -1 && peak >= -5, "decoded peak " + peak + " dBTP");
  assert.ok(Math.abs(lufs + 16) < 1, "decoded integrated " + lufs + " LUFS");
  const { stdout } = await run(FFPROBE, [
    "-v", "error", "-show_streams", "-show_format", "-of", "json", out,
  ]);
  const info = JSON.parse(stdout);
  const audio = info.streams.find((s: { codec_type: string }) => s.codec_type === "audio");
  assert.equal(info.format.tags.title, "Programme test");
  assert.equal(audio.tags.language, "eng");
  assert.equal(audio.codec_name, "aac");
  assert.equal(audio.channels, 2);
  assert.equal(audio.sample_rate, "48000");
  assert.ok(Math.abs(Number(audio.duration) - 4) < 0.025);
  assert.equal(Number(audio.start_time), 0);
  t.diagnostic(JSON.stringify({ peakDbtp: peak, lufs, seconds: Number(audio.duration) }));
});

test("silent or noise-floor audio cannot replace an existing deliverable", async (t) => {
  for (const audio of ["anullsrc=cl=stereo:r=48000", "aevalsrc=0.0005*sin(2*PI*500*t):s=48000"]) {
    const { raw, out, dir } = await source(t, audio);
    await fs.writeFile(out, "prior deliverable");
    await assert.rejects(normaliseLoudness(raw, out), /unusable programme audio/i);
    assert.equal(await fs.readFile(out, "utf8"), "prior deliverable");
    assert.deepEqual((await fs.readdir(dir)).sort(), ["master.mp4", "raw.mkv"]);
  }
});

test("technical QA records decoded peaks and catches overload even at normal loudness", async (t) => {
  const { raw, out } = await source(t, "aevalsrc='0.22*sin(2*PI*500*t)+if(between(t,1,1.002),0.95*sin(2*PI*2500*t),0)':s=48000");
  const band = { width: 96, height: 54, minSeconds: 1, maxSeconds: 3 };
  const before = await technicalQa(raw, 2, band);
  assert.ok(Math.abs(before.loudnessLufs + 16) < 1);
  assert.match(before.problems.join(" "), /true peak/i);
  await normaliseLoudness(raw, out);
  const after = await technicalQa(out, 2, band);
  assert.ok(after.ok, after.problems.join(" "));
  assert.ok(after.truePeakDbtp! <= -1);
  const videoHash = async (file: string) => (await run(FFMPEG, [
    "-v", "error", "-i", file, "-map", "0:v:0", "-c:v", "copy", "-f", "hash", "-",
  ])).stdout.trim();
  assert.equal(await videoHash(raw), await videoHash(out));
});

test("a missing soundtrack is a QA failure and cannot leave a replacement master", async (t) => {
  const { raw, out, dir } = await source(t, "anullsrc=cl=stereo:r=48000");
  const videoOnly = path.join(dir, "video-only.mp4");
  await run(FFMPEG, ["-v", "error", "-i", raw, "-an", "-c:v", "copy", videoOnly]);
  // The Mac worker collects its silent-render verdict separately from the final master.
  assert.ok(Number.isNaN(await loudness(videoOnly)));
  const qa = await technicalQa(videoOnly, 2, { width: 96, height: 54, minSeconds: 1, maxSeconds: 3 });
  assert.equal(qa.ok, false);
  assert.ok(qa.problems.includes("No audio stream."));
  await assert.rejects(normaliseLoudness(videoOnly, out));
  assert.deepEqual((await fs.readdir(dir)).sort(), ["raw.mkv", "video-only.mp4"]);
});

test("failed replacement cleans up only its own candidate", async (t) => {
  const { raw, out, dir } = await source(t, "sine=frequency=500:sample_rate=48000");
  await fs.mkdir(out);
  await assert.rejects(normaliseLoudness(raw, out));
  await assert.rejects(normaliseLoudness(raw, raw), /must differ/);
  assert.ok((await fs.stat(out)).isDirectory());
  assert.ok((await fs.stat(raw)).size > 0);
  assert.deepEqual((await fs.readdir(dir)).sort(), ["master.mp4", "raw.mkv"]);
});
