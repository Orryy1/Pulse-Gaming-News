import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { FFMPEG } from "../src/lib/bin.ts";
import { edgeFaults, renderedEdgeText, shotsAt } from "../src/qa/edgetext.ts";

const page = (text: string, bottom = 0.99) => ({
  width: 1080,
  height: 154,
  words: text.split(" ").filter(Boolean).map((t, i) => ({ text: t, x: i * 90, y: bottom * 154 - 24, w: 80, h: 24 })),
});

test("a cut-off subtitle line along the bottom edge faults, as read off the 2 Dec GTA 6 Short", () => {
  // Real readings (Apple Vision, 3 Dec): half-cut letters come back as nonsense.
  assert.deepEqual(edgeFaults([page(""), page(""), page("hay kau whaat"), page(""), page(""), page(""), page("CIAhin")]), [2]);
  assert.deepEqual(edgeFaults([page("WHAO"), page("WAHAtD")]), [0, 1]);
});

test("clean Shorts, one stray reading, digits and lettering clear of the edge do not fault", () => {
  assert.deepEqual(edgeFaults([page(""), undefined, page("AYAUYY"), page("")]), []);
  assert.deepEqual(edgeFaults([page("63 63"), page("63 63")]), []);
  assert.deepEqual(edgeFaults([page("Hell no, I'm goin", 0.86), page("Put Grove", 0.78)]), []);
});

test("the shot on screen at a faulted time is the one swapped", () => {
  const shots = [{ start: 0, end: 60 }, { start: 60, end: 120 }];
  assert.deepEqual(shotsAt(shots, 30, [1]), [shots[0]]);
  assert.deepEqual(shotsAt(shots, 30, [2]), [shots[1]]);
});

test("a real video is read on exact frames: the reading just after a cut belongs to the clip after it", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "edge-"));
  const file = path.join(dir, "v.mp4");
  // Black for 31 frames, white after: sample 2 (frame 30) is black, sample 3 (frame 45) is white.
  execFileSync(FFMPEG, ["-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=90x160:r=30", "-f", "lavfi", "-i", "color=white:s=90x160:r=30", "-filter_complex", "[0]trim=end_frame=31[a];[1]trim=end_frame=29[b];[a][b]concat=n=2[v]", "-map", "[v]", "-pix_fmt", "yuv420p", file]);
  const sizes: number[] = [];
  const times = await renderedEdgeText(file, dir, 30, async (files) => {
    const out = new Map();
    for (const f of files) {
      const raw = execFileSync(FFMPEG, ["-loglevel", "error", "-i", f, "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
      sizes.push(raw[0]!);
      out.set(f, raw[0]! > 128 ? page("hay kau whaat") : page(""));
    }
    return out;
  });
  assert.equal(sizes.length, 4);
  assert.deepEqual(times, [1.5]);
  assert.deepEqual(await renderedEdgeText(path.join(dir, "missing.mp4"), dir, 30), []);
});
