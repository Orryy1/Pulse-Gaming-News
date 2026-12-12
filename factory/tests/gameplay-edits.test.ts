import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { FFMPEG } from "../src/lib/bin.ts";
import type { Llm } from "../src/editorial/llm.ts";
import { probe } from "../src/qa/media.ts";
import {
  directClip, directCut, directFilter, directFrames, directProblems, directTiming, fitLines,
} from "../src/gameplaydirect.ts";

test("a tiny narration overrun gets a real replay including the outcome and its reaction", () => {
  // Breath ends at 8.9. With an answer of 1.05 the edit needs only 0.05 more seconds.
  const timing = directTiming(10, 8, 3, 1.05);
  const filter = directFilter(
    { segments: [{ start: 0, end: 10 }], seconds: 10, payoffAt: 8 },
    { tone: "", focusStart: .5, focusPayoff: .5, replaySource: timing.replaySource },
  );
  const replay = /\[jv2\]trim=start=([\d.]+):end=([\d.]+)/.exec(filter);
  assert.ok(replay, "the answer needs more room than the original footage");
  assert.ok(Number(replay[1]) < 8 && Number(replay[2]) >= 8.4, replay[0]);
  assert.ok(timing.answerAt + 1.05 <= timing.seconds);
});

test("a five-second answer survives a late payoff intact without a second replay", () => {
  const timing = directTiming(8, 7, 3.8, 5);
  assert.ok(timing.answerAt >= 7.9);
  assert.ok(timing.replaySource > 0 && timing.replaySource <= 3);
  assert.ok(timing.seconds >= timing.answerAt + 5, JSON.stringify(timing));
  assert.ok(timing.seconds <= 14);
});

test("an impossible voice length stops before the mix can trim the final words", () => {
  assert.throws(() => directTiming(8, 7, 3, 11), /narration|answer/i);
  for (const duration of [0, NaN, Infinity, -1])
    assert.throws(() => directTiming(8, 5, duration, 2), /duration|timing|voice/i);
});

test("no visible payoff means no directed cut, including black or discarded flash frames", () => {
  const d = { action_start_seconds: 1, payoff_seconds: 8, payoff_end_seconds: 10, dead_spans: [] };
  assert.throws(() => directCut(d, [{start:7, end:8.5}], 12), /payoff|outcome/i);
  assert.throws(() => directCut(d, [{start:7, end:7.8},{start:8.2,end:9}], 12), /payoff|outcome/i);
  assert.throws(() => directCut({ ...d, payoff_seconds: 14 }, [], 12), /payoff|outcome/i);
});

test("sentence trimming cannot turn a decimal or an abbreviation into a new claim", () => {
  const hook = "Can you do this?";
  assert.equal(fitLines({ hook, setup: "It takes 3.5 seconds. Keep going." }, 2.42).setup, "");
  assert.equal(fitLines({ hook, setup: "Look. Dr. Jones has the lead." }, 2.42).setup, "Look.");
  assert.equal(fitLines({ hook, setup: "It takes 3.5 seconds. Keep going." }, 2.8).setup, "It takes 3.5 seconds.");
});

test("invalid or missing voice timing cannot pass final gameplay checks", () => {
  const good = { blacks: [], firstWordAt: .1, payoffAt: 7, answerAt: 8, seconds: 11, loopLine: "Next time" };
  for (const bad of [
    { firstWordAt: NaN }, { firstWordAt: -1 }, { answerAt: 11 }, { payoffAt: NaN }, { seconds: NaN },
  ]) assert.ok(directProblems({...good, ...bad}).length, JSON.stringify(bad));
});

test("a silent source supplies a timed audio bed for the spoken edit", () => {
  const options = { tone: "", focusStart: .5, focusPayoff: .5, replaySource: 0, hasAudio: false };
  const filter = directFilter(
    { segments: [{start: .2, end: 1.2}], seconds: 1, payoffAt: .5 },
    options,
  );
  // One synthetic frame to the null sink exercises the real filter graph without rendering an episode.
  assert.doesNotThrow(() => execFileSync(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-filter_complex_threads", "1",
    "-f", "lavfi", "-i", "color=size=160x90:rate=5:duration=1.5",
    "-filter_complex", filter, "-map", "[vout]", "-map", "[aout]",
    "-frames:v", "1", "-threads", "1", "-f", "null", "-",
  ], { stdio: "pipe", timeout: 10000, windowsHide: true }));
});

test("one probe distinguishes HDR and a missing audio stream before the voice is bought", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-gameplay-input-"));
  t.after(() => fs.rm(dir, {recursive: true, force: true}));
  const file = path.join(dir, "fixture.mp4");
  execFileSync(FFMPEG, [
    "-v", "error", "-f", "lavfi", "-i", "color=size=160x90:rate=2:duration=1",
    "-c:v", "libx264", "-threads", "1", "-color_trc", "smpte2084", file,
  ], { stdio: "pipe", timeout: 10000, windowsHide: true });
  const media = await probe(file);
  assert.equal(media.hasAudio, false);
  assert.equal(media.colorTransfer, "smpte2084");
});

test("the second look labels actual sampled frames including a late result, never a prior edit", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gp-second-look-"));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  const file = path.join(dir, "clip.mp4");
  execFileSync(FFMPEG, [
    "-v","error","-f","lavfi","-i","testsrc2=size=64x36:rate=4:duration=46.5",
    "-c:v","libx264","-threads","1",file,
  ], {stdio:"pipe", timeout:10000, windowsHide:true});
  await fs.writeFile(path.join(dir, "999.jpg"), "stale attempt");
  const frames = await directFrames(file,46.5,dir);
  assert.ok(!frames.some(f => path.basename(f.file) === "999.jpg"));
  assert.ok(frames.length > 20 && frames.length <= 45);
  assert.equal(frames[0]!.at,0);
  assert.equal(frames.at(-1)!.at,46.25);
  for (const [n,frame] of frames.entries()) {
    assert.ok(n === 0 || frame.at > frames[n - 1]!.at);
    assert.ok(Number.isInteger(frame.at * 4), "the label must be an observed source frame");
    assert.ok((await fs.stat(frame.file)).size > 0);
  }
});

test("the director cannot confirm a result from text alone or from repeated observations", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gp-no-result-"));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  const file = path.join(dir, "frame.jpg");
  await fs.writeFile(file, "fixture");
  const llm: Llm = {async structured() {throw new Error("unexpected provider request");}};
  const review = {question:"Test?",result:"Scene",result_line:"Result",real_test:true,game_title:"Game"};
  for (const frames of [[], [{at:1,file}], [{at:1,file},{at:1,file}], [{at:0,file},{at:1,file:path.join(dir,"missing.jpg")}]])
    await assert.rejects(directClip(llm,frames,review,[]), /frame|evidence/i);
});
