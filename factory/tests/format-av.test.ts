import test from "node:test";
import assert from "node:assert/strict";
import { bedVolume } from "../src/render/CallbackShort.tsx";
import { buildCompilationFfmpegArgs } from "../src/analytics/megaCompilationRender.ts";

test("nearby creator clips keep their sound clear of music across the loop", () => {
  const clips = [{start:1,end:2,words:"A"},{start:2.08,end:3,words:"B"}];
  assert.equal(bedVolume(2.1,clips),0);
  assert.ok(bedVolume(2.07,clips)<0.01);
  assert.equal(bedVolume(4,clips),.09);
});
test("compilation intermediate keeps lossless stereo and leaves mastering to the shared final pass", () => {
  const args=buildCompilationFfmpegArgs(["a.mp4","b.mp4"], "combined.mp4", true);
  assert.ok(args.includes("alac"));
  assert.ok(!args.join(" ").includes("loudnorm"));
  assert.match(args.join(" "),/aresample=48000/);
});
