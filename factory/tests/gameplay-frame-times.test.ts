import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { reviewClip, type GameplayMeta } from "../src/gameplay.ts";
import type { Llm } from "../src/editorial/llm.ts";

async function run(times?: number[], omit = -1) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-frame-sample-"));
  const frames = Array.from({ length: 8 }, (_, i) => i + 1 + ".jpg");
  const meta: GameplayMeta = {
    id: "test",
    status: "new",
    created_at: "2026-12-01",
    source: { file: "fixture.mp4", title: "A test", kind: "twitch_vod" },
    clip: { file: "clip.mp4", seconds: 40, peak_in_clip: 14 },
    frames,
    frame_times: times,
  };
  let text = "";
  const llm: Llm = {
    async structured({ content }) {
      text = JSON.stringify(content);
      throw new Error("stop before any provider request");
    },
  };
  try {
    for (const [i, f] of frames.entries())
      if (i !== omit) await fs.writeFile(path.join(dir, f), "fixture-image");
    await assert.rejects(
      reviewClip(llm, dir, meta, "", []),
      /stop before any provider request/,
    );
    return text;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("new finder shows the peak and final observation in clip time", async () => {
  const text = await run([2.5, 7.5, 14.35, 17.5, 22.5, 27.5, 32.5, 39.5]);
  assert.match(text, /Frame 3 of 8 at 14.35 s/);
  assert.match(text, /Frame 8 of 8 at 39.50 s/);
  assert.equal(text.match(/image\/jpeg/g)?.length, 8);
});

test("old inbox frames keep ordinal labels without invented timestamps", async () => {
  const text = await run();
  assert.ok(text.includes('"Frame 3 of 8"'));
  assert.ok(!text.includes("Frame 3 of 8 at"));
});

test("no incomplete or implausible timing arrays are trusted", async () => {
  for (const stamps of [
    [1],
    [1, 2, 3, 4, 5, 6, 7, 40],
    [1, 2, 3, NaN, 5, 6, 7, 8],
    [1, 2, 5, 4, 5, 6, 7, 8],
  ]) {
    assert.ok(!(await run(stamps)).includes("Frame 1 of 8 at"));
  }
});

test("missing images leave gaps and do not imply an outcome", async () => {
  const text = await run([2.5, 7.5, 14.35, 17.5, 22.5, 27.5, 32.5, 39.5], 3);
  assert.match(text, /Frame 5 of 8 at 22.50 s/);
  assert.ok(!text.includes("Frame 4 of 8"));
  assert.match(text, /Missing frames: 4/);
});

test("the reviewer only receives local image evidence, never an adjacent clip or a text file", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-frame-"));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const dir = path.join(root, "gp_1");
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, "note.txt"), "fixture");
  await fs.writeFile(path.join(root, "unrelated.jpg"), "fixture");
  await fs.writeFile(path.join(dir, "01.jpg"), "fixture");
  const llm: Llm = { async structured() {throw new Error("unexpected provider request")} };
  for (const frames of [["01.jpg","note.txt"],["../unrelated.jpg"],["01.jpg","01.jpg"]]) {
    await assert.rejects(reviewClip(llm, dir, {
      id:"gp_1",status:"new",created_at:"2026-12-01",frames,
      source:{file:"a.mp4", title:"Test", kind:"xbox_clip"},clip:{file:"clip.mp4",seconds:20},
    }, "", []), /gameplay frame|review image/i);
  }
});
