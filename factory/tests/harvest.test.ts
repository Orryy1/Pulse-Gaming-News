import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CANDIDATE_STEP,
  HARVEST_GAP,
  HARVEST_MIN_SECONDS,
  harvestCandidates,
  harvestRoom,
  harvestTail,
  harvestWindow,
  SCENE_MIN_LUMA,
} from "../src/assets/clipscore.ts";

const kf = (index: number, time: number, motion = 10, luma = 90, movie = 0) => ({ index, movie, time, motion, luma });

test("harvestWindow: past the opening boards, clear of the end slate, dark scenes kept, black frames not", () => {
  const all = [kf(0, 2), kf(1, 9), kf(2, 16), kf(3, 50), kf(4, 85), kf(5, 30, 10, 20), kf(6, 40, 10, 30)];
  // A 90 s trailer: 9 s of opening, 8 s of end slate.
  assert.deepEqual(
    harvestWindow(all, 90).map((c) => c.index),
    [1, 2, 3, 6],
  );
  // A later round takes the stretch after the first few seconds too.
  assert.deepEqual(
    harvestWindow(all, 90, true).map((c) => c.index),
    [1, 2, 3, 6],
  );
  assert.ok(harvestWindow([kf(0, 4)], 90, true).length === 1);
  assert.equal(harvestTail(90), 8);
  assert.equal(harvestTail(45), 6);
  assert.equal(harvestTail(90, true), 4);
  assert.ok(SCENE_MIN_LUMA < 38, "a dark game's scenes count");
});

test("harvestCandidates: never inside a stretch already cut, never blocked, liveliest first", () => {
  const pool = [kf(0, 10, 5), kf(1, 20, 30), kf(2, 30, 20), kf(3, 40, 40), kf(4, 50, 0.5), kf(1, 20, 30)];
  const got = harvestCandidates(pool, [{ movie: 0, time: 28, end: 36 }], new Set([3]));
  assert.deepEqual(
    got.map((c) => c.index),
    [1, 0],
  );
  // Another trailer's stretch does not count.
  assert.equal(harvestCandidates([kf(9, 30, 10, 90, 1)], [{ movie: 0, time: 28, end: 36 }], new Set()).length, 1);
});

test("harvestRoom: up to the longest cut, stopping before the next cut stretch and before words on screen", () => {
  const c = { movie: 0, time: 10 };
  assert.equal(harvestRoom(c, 8, 80, [], [], new Set()), 8);
  // The trailer's usable end.
  assert.equal(harvestRoom(c, 8, 15, [], [], new Set()), 5);
  // The next stretch already cut, with the gap kept.
  assert.equal(harvestRoom(c, 8, 80, [{ movie: 0, time: 14, end: 20 }], [], new Set()), Math.round((4 - HARVEST_GAP) * 30) / 30);
  // A keyframe with words at 16 s: stop half a step before it.
  assert.equal(harvestRoom(c, 8, 80, [], [kf(7, 16)], new Set([7])), Math.round((6 - CANDIDATE_STEP / 2) * 30) / 30);
  // Another trailer's words do not stop it.
  assert.equal(harvestRoom(c, 8, 80, [], [kf(7, 16, 10, 90, 1)], new Set([7])), 8);
  assert.ok(HARVEST_MIN_SECONDS >= 1.6);
});

test("harvestWithin: no stretch another chapter cut is cut again; fewer tries once half the gather's time is gone", async () => {
  const { harvestWithin } = await import("../src/pipeline.ts");
  const h = { seconds: 100, clipSeconds: 8 };
  const clips = [
    { sourceUrl: "https://steam/a.m3u8", startSeconds: 20, durationSeconds: 6 },
    { sourceUrl: "", startSeconds: 3, durationSeconds: 2 },
    { sourceUrl: "https://steam/b.m3u8" },
  ];
  assert.deepEqual(harvestWithin(h, clips)!.avoid, [{ url: "https://steam/a.m3u8", start: 20, end: 26 }]);
  assert.equal(harvestWithin(h, [], { maxMinutes: 45, elapsedMinutes: () => 10 })!.tries, undefined);
  assert.equal(harvestWithin(h, [], { maxMinutes: 45, elapsedMinutes: () => 30 })!.tries, 20);
  assert.equal(harvestWithin(undefined, clips), undefined);
});

test("officialMedia: a harvest-only round never reaches the YouTube search", async () => {
  const { officialMedia } = await import("../src/assets/officialTrailer.ts");
  let asked = 0;
  const got = await officialMedia({
    gameTitle: "Minecraft",
    episodeDir: "unused",
    targets: [{ key: "beat:9", text: "Minecraft", want: "gameplay", energy: "medium", keywords: [] }],
    maxClips: 1,
    token: async () => "",
    ytdlp: "yt-dlp",
    quotaOk: async () => {
      asked++;
      return false;
    },
    fill: { harvest: { seconds: 60, clipSeconds: 8, only: true } },
  } as never);
  assert.deepEqual(got, { clips: [], stills: [] });
  assert.equal(asked, 0);
});
