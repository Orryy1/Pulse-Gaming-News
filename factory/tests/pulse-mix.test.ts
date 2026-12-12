import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { shortMix, entryMix } from "../src/render/pulseMix.ts";
import { inKey, LEVEL } from "../src/render/soundscape.ts";
import { bedVolume, clipVolume } from "../src/render/StreamWeekly.tsx";

const base = {
  fps: 30, durationInFrames: 600, turns: [90, 420],
  cameraMoveFrames: [30, 241], statCardFrames: [310],
  showLiveProofBadge: true,
  existingCues: [{ file: "sfx/v3/sting.mp3", frame: 0, volume: 0.43 }],
};

test("a sparse edit stays silent even with animated overlays and turn cuts", () => {
  assert.deepEqual(shortMix({ ...base, soundPlan: "sparse", existingCues: [] }), []);
  const cue = { file: "sfx/foley/page.mp3", frame: 90, volume: 0.15 };
  assert.deepEqual(shortMix({ ...base, soundPlan: "sparse", existingCues: [cue] }), [cue]);
});


test("one opening motif, one sweep peaking on the turn and no sound through the quote", () => {
  const cues = shortMix({ ...base, quiet: [{ from: 420, to: 490 }] });
  assert.equal(cues.filter(c => c.frame < 33).length, 1);
  assert.equal(cues[0]?.file, "sfx/pulse/open.mp3");
  assert.ok(cues.some(c => c.frame === 84 && c.file === "sfx/pulse/slice.mp3"));
  assert.ok(!cues.some(c => c.frame > 390 && c.frame < 490));
  for (const music of ["music_1.mp3", "music_3.mp3"]) {
    const file = inKey(cues[0]!.file, music);
    assert.equal(file, music === "music_1.mp3" ? "sfx/pulse/open-D.mp3" : "sfx/pulse/open-E.mp3");
    for (const cue of cues) assert.ok(existsSync("public/" + inKey(cue.file, music)));
  }
});

test("custom signatures survive and a planned whoosh is replaced in place, without a second hit", () => {
  const ident = { file: "sfx/signature/why.mp3", frame: 0, volume: 0.2 };
  const air = { file: "sfx/v3/air-1.mp3", frame: 86, volume: 0.19 };
  const mix = shortMix({ ...base, existingCues: [ident, air], statCardFrames: [91] });
  assert.deepEqual(mix[0], ident);
  assert.deepEqual(mix.filter(c => Math.abs(90-c.frame)<30).map(c=>c.file), ["sfx/pulse/slice.mp3"]);
  assert.deepEqual(air, { file: "sfx/v3/air-1.mp3", frame: 86, volume: 0.19 });
});

test("chapters, ranks and the winner each get one distinct landing and a soft lead-in", () => {
  const chosen = [
    entryMix("chapter", 1, false), entryMix("rank", 3, false), entryMix("rank", 1, false),
  ];
  assert.deepEqual(chosen.map(m => m.land), ["pulse/chapter", "pulse/rank", "pulse/win"]);
  assert.equal(chosen[0]!.landVolume, LEVEL.landLong);
  for (const [i, cue] of [
    entryMix("chapter", 1, true), entryMix("rank", 3, true), entryMix("rank", 1, true),
  ].entries()) {
    assert.equal(cue.land, chosen[i]!.land);
    assert.equal(cue.swell, "pulse/rise");
    assert.equal(cue.landVolume, LEVEL.buttonLong);
  }
  for (const cue of chosen) {
    for (const src of ["music_1.mp3", "music_4.mp3"])
      for (const name of [cue.swell, cue.land]) assert.ok(existsSync("public/sfx/"+inKey(name,src)+".mp3"));
  }
});

test("weekly recap music eases under the voice and mutes have clean edges", () => {
  const v = [{ at: 10, len: 3 }];
  const before = bedVolume(9.8, 25, v);
  const after = bedVolume(13.4, 25, v);
  assert.ok(before > .06 && before < .11);
  assert.ok(after > .06 && after < .11);
  assert.equal(bedVolume(10, 25, v), .06);
  const c = { len: 22, ducked: [], muted: [{ from: 8, to: 10 }] };
  assert.ok(clipVolume(7.97, c, .16) < 1);
  assert.equal(clipVolume(8.01, c, .16), 0);
  assert.ok(clipVolume(10.03, c, .16) < 1);
});

test("the mixed cue sheet keeps shot frames, de-clutters the opener and protects a pause", () => {
  const mix = shortMix({
    ...base, cameraMoveFrames: [3, 196, 330], statCardFrames: [],
    quiet: [{ from: 346, to: 367 }],
  });
  assert.deepEqual(mix.filter(c => c.file.includes("camera-whoosh")).map(c => c.frame), [196]);
});

test("the kit ships in both keys with exact rights records for every audible file", () => {
  const rows = JSON.parse(readFileSync("public/sfx/pulse/rights.json", "utf8")).sfx;
  const files = new Set(rows.map((row: { file: string }) => row.file));
  assert.equal(files.size, 11);
  for (const name of ["open", "chapter", "rise", "rank", "win"]) {
    for (const k of ["D", "E"]) assert.ok(files.has("pulse/" + name + "-" + k + ".mp3"));
  }
  assert.ok(files.has("pulse/slice.mp3"));
  for (const row of rows) {
    const hash = createHash("sha256").update(readFileSync("public/sfx/" + row.file)).digest("hex");
    assert.equal(hash, row.sha256);
  }
});
