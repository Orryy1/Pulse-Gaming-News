// Exact shots (5 Dec 2026, the Half-Life ranking's tram ride): each line's moment from its game's scene index, cut from
// a local copy and played over its whole sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import {exactCutArgs,
  exactPicks,
  gatherExactShots,
  pinExactShots, runLength, sameGamePins, clipGame } from "../src/assets/exactshots.ts";
import {
  emptySceneIndex,
  type SceneIndex,
  type SceneShot,
} from "../src/sceneindex/schema.ts";
import type { LineBrief } from "../src/editorial/linebrief.ts";
import type { LongPlan } from "../src/render/longplan.ts";

const shot = (
  id: number,
  start: number,
  end: number,
  desc: string,
  tags: string[] = [],
): SceneShot => ({
  id,
  start,
  end,
  keyframes: [start + 1],
  desc,
  who: [],
  where: "",
  mood: "",
  tags,
  text: "",
  luma: 90,
  motion: 12,
});

function halfLife(): SceneIndex {
  const ix = emptySceneIndex(
    "Half-Life",
    {
      videoId: "hlhlhlhlhl1",
      title: "Half-Life Full Walkthrough",
      uploader: "Someone",
      duration: 3600,
      kind: "playthrough",
      pickedAt: "2026-12-05T00:00:00Z",
    },
    new Date("2026-12-05T00:00:00Z"),
  );
  ix.coverage = [{ from: 0, to: 3600 }];
  ix.shots = [
    shot(
      0,
      0,
      40,
      "Gordon Freeman rides the tram through the Black Mesa transit system",
      ["tram", "train", "monorail"],
    ),
    shot(
      1,
      40,
      80,
      "A security guard knocks on a locked door as the tram passes",
      ["guard", "door", "tram"],
    ),
    shot(
      2,
      600,
      640,
      "Gordon fights headcrabs with a crowbar in a dark corridor",
      ["crowbar", "headcrab"],
    ),
    shot(
      3,
      900,
      940,
      "A scientist pushes a sample cart into the anomalous materials test chamber",
      ["scientist", "cart", "laboratory"],
    ),
  ];
  return ix;
}

const brief = (
  segment: number,
  sentence: number,
  text: string,
  show: string,
  game?: string,
  kind: LineBrief["kind"] = "moment",
  entry?: number,
): LineBrief => ({
  segment,
  sentence,
  text,
  ...(game ? { game } : {}),
  games: game ? [game] : [],
  show,
  keywords: game ? [game] : [],
  kind,
  ...(entry !== undefined ? { entry } : {}),
});

test("each line gets its own moment of its game, never one moment twice, and generic lines none", () => {
  const ix = new Map([["Half-Life", halfLife()]]);
  const briefs = [
    brief(
      0,
      0,
      "Every placement follows one rule.",
      "Every placement follows one rule.",
      undefined,
      "generic",
    ),
    brief(
      1,
      1,
      "In Half-Life's opening tram ride, a guard bangs on a door.",
      "security guard knocking on the door as the tram passes",
      "Half-Life",
    ),
    brief(
      1,
      2,
      "You ride the tram into Black Mesa.",
      "Gordon riding the Black Mesa tram",
      "Half-Life",
    ),
    brief(
      1,
      3,
      "Blue Shift plays fine.",
      "Barney in the freight yard",
      "Half-Life: Blue Shift",
    ),
  ];
  const times = briefs.map((_, i) => ({ start: i * 5, end: i * 5 + 5 }));
  const picks = exactPicks(briefs, times, ix);
  assert.deepEqual(
    picks.map((p) => p.line),
    [1, 2],
  );
  assert.equal(
    picks[0]!.from >= 40 && picks[0]!.from < 80,
    true,
    `guard shot, got ${picks[0]!.from}`,
  );
  assert.equal(
    picks[1]!.from < 40,
    true,
    `tram ride shot, got ${picks[1]!.from}`,
  );
  assert.equal(picks[0]!.seconds, 5);
});

test("the plan plays the pinned clip over its whole sentence, keeping what lies outside", () => {
  const plan: LongPlan = {
    version: 1,
    fps: 30,
    totalFrames: 600,
    tailFrames: 0,
    shots: [
      {
        start: 0,
        end: 200,
        segment: 1,
        media: { type: "image", index: 0 },
        move: "pushIn",
      },
      {
        start: 200,
        end: 400,
        segment: 1,
        media: { type: "clip", index: 3 },
        move: "pushPan",
      },
      {
        start: 400,
        end: 600,
        segment: 1,
        media: { type: "image", index: 1 },
        move: "pushIn",
      },
    ],
  };
  const out = pinExactShots(plan, [{ start: 5, end: 10, clip: 9 }]);
  assert.deepEqual(
    out.shots.map((s) => [
      s.start,
      s.end,
      s.media.type,
      s.media.index,
      s.media.from ?? 0,
    ]),
    [
      [0, 150, "image", 0, 0],
      [150, 300, "clip", 9, 0],
      [300, 400, "clip", 3, 100],
      [400, 600, "image", 1, 0],
    ],
  );
  // A sliver under half a second is taken into the pin, and a window under a second is left alone.
  const s2 = pinExactShots(plan, [{ start: 0.3, end: 6.4, clip: 9 }]).shots;
  assert.deepEqual(
    s2.map((s) => [s.start, s.end, s.media.index]),
    [
      [0, 200, 9],
      [200, 400, 3],
      [400, 600, 1],
    ],
  );
  assert.equal(
    pinExactShots(plan, [{ start: 1, end: 1.5, clip: 9 }]).shots.length,
    3,
  );
});

test("gather: games without an index are listed missing, an entry's first sentence keeps its card art, clips are pinned by file", async () => {
  const briefs = [
    brief(
      1,
      0,
      "Number 9 is Blue Shift.",
      "Blue Shift box art",
      "Half-Life",
      "moment",
      0,
    ),
    brief(
      1,
      1,
      "In Half-Life's opening tram ride, a guard bangs on a door.",
      "security guard knocking on the door as the tram passes",
      "Half-Life",
      "moment",
      0,
    ),
    brief(
      1,
      2,
      "Blue Shift plays fine.",
      "Barney in the freight yard",
      "Half-Life: Blue Shift",
      "moment",
      0,
    ),
  ];
  const times = [
    { start: 50, end: 53 },
    { start: 53, end: 59 },
    { start: 59, end: 63 },
  ];
  const got = await gatherExactShots({
    briefs,
    times,
    dataDir: "/nowhere",
    episodeDir: "/ep",
    loadIndex: async (g) => (g === "Half-Life" ? halfLife() : undefined),
    sourceOf: async () => "/lib/hl.mp4",
    cut: async (p) => `/ep/exact/exact_${p.line}.mp4`,
  });
  assert.deepEqual(got.games, {
    indexed: ["Half-Life"],
    missing: ["Half-Life: Blue Shift"],
  });
  assert.equal(got.clips.length, 1);
  assert.equal(got.clips[0]!.file, "exact/exact_1.mp4");
  assert.equal(got.clips[0]!.beatIndex, 0);
  assert.equal(got.clips[0]!.moment, 1);
  assert.deepEqual(got.pins, [
    { start: 53, end: 59, file: "exact/exact_1.mp4" },
  ]);
  assert.match(
    got.clips[0]!.provenance,
    /Exact shot .*Half-Life Full Walkthrough/,
  );
});

test("the cut is frame-accurate, muted and at most 1080 lines", () => {
  const a = exactCutArgs("/lib/x.mp4", 12.345, 6, "/ep/x.mp4");
  assert.deepEqual(a.slice(a.indexOf("-ss"), a.indexOf("-ss") + 2), [
    "-ss",
    "12.35",
  ]);
  assert.ok(a.includes("-an"));
  assert.match(a[a.indexOf("-vf") + 1]!, /min\(1080,ih\)/);
});

test("a pin never plays past its clip, and a clip runs on past its cut only into more of the moment", () => {
  const plan: LongPlan = {
    version: 1,
    fps: 30,
    totalFrames: 600,
    tailFrames: 0,
    shots: [
      { start: 0, end: 200, segment: 1, media: { type: "image", index: 0 }, move: "pushIn" },
      { start: 200, end: 600, segment: 1, media: { type: "image", index: 1 }, move: "pushIn" },
    ],
  };
  // A 0.3-6.4 s window on a 6.2 s clip: the sliver before it stays with its still, and the pin stops at the clip's end.
  const out = pinExactShots(plan, [{ start: 0.3, end: 6.4, clip: 9, frames: 186 }]).shots;
  const pin = out.find((s) => s.media.index === 9)!;
  assert.ok(pin.end - pin.start <= 186, `${pin.start}-${pin.end}`);
  assert.equal(out[0]!.media.index, 0);
  const ix = halfLife();
  ix.shots.push({ ...ix.shots[0]!, id: 9, start: 43, end: 44, blank: true, desc: "" });
  assert.equal(runLength(ix, 40, 9), 3);
  assert.equal(runLength(ix, 600, 9), 9);
  assert.equal(runLength({ ...ix, source: { ...ix.source, duration: 604 } }, 600, 9), 4);
});

test("no stretch of a source plays twice: what the video already holds counts", () => {
  const ix = new Map([["Half-Life", halfLife()]]);
  const b = brief(1, 1, "You ride the tram into Black Mesa.", "Gordon riding the Black Mesa tram", "Half-Life");
  const t = [{ start: 0, end: 5 }];
  assert.equal(exactPicks([b], t, ix).length, 1);
  assert.equal(exactPicks([b], t, ix, { taken: [{ videoId: "hlhlhlhlhl1", from: 0, to: 80 }] }).filter((p) => p.from < 80).length, 0);
  // The publisher's allowance: none for a stills-only publisher.
  assert.equal(exactPicks([b], t, ix, { capSeconds: () => 0 }).length, 0);
  // An untimed line (its paragraph split differently when voiced) gets nothing.
  assert.equal(exactPicks([b], [{ start: 3, end: 3 }], ix).length, 0);
});

test("the same-game fallback: the game's own unplayed footage, never stock or a sketch, never twice in a chapter", () => {
  const plan = {
    fps: 30,
    shots: [
      { start: 0, end: 150, segment: 1, media: { type: "image" as const, index: 0 }, move: "pushIn" as const },
      { start: 150, end: 300, segment: 1, media: { type: "clip" as const, index: 0 }, move: "pushPan" as const },
      { start: 300, end: 450, segment: 1, media: { type: "image" as const, index: 1 }, move: "pushIn" as const },
    ],
  };
  const briefs = [
    brief(1, 1, "Portal lands in the middle.", "Portal test chamber", "Portal", "moment", 0),
    brief(1, 2, "Portal again.", "Portal portal gun", "Portal", "moment", 0),
    brief(1, 3, "Portal once more.", "Portal cake", "Portal", "moment", 0),
  ];
  const times = [{ start: 0, end: 5 }, { start: 5, end: 10 }, { start: 10, end: 15 }];
  const clips = [
    { game: "Portal", seconds: 4.8 },
    { game: "Portal", seconds: 3, usable: false },
    { game: "Portal", seconds: 3.6 },
    { game: "Portal 2", seconds: 5 },
  ];
  const pins = sameGamePins(plan, briefs, times, clips);
  // Line 0 shows a still: the unplayed Portal clip 2 (clip 1 is stock or a sketch). Line 1 already plays Portal. Line 2:
  // clip 0 already plays in this chapter and clip 2 was just used, so nothing.
  assert.deepEqual(pins.map((p) => [p.line, p.clip]), [[0, 2]]);
  assert.ok(pins[0]!.end - pins[0]!.start <= 3.6);
  assert.equal(pins[0]!.frames, Math.floor(3.4 * 30));
});

test("a clip's game comes from its own record before its chapter", () => {
  const chapter = (b: number) => ["Half-Life: Blue Shift"][b];
  assert.equal(clipGame({ provenance: 'Cutscenes for "Half-Life": x', beatIndex: 0 }, chapter), "Half-Life");
  assert.equal(clipGame({ provenance: 'Official Steam trailer "T" for "Portal" (app 400), 4.8s', beatIndex: 0 }, chapter), "Portal");
  assert.equal(clipGame({ provenance: 'Exact shot of "Half-Life" for "line": y', beatIndex: 0 }, chapter), "Half-Life");
  assert.equal(clipGame({ provenance: "Gameplay by someone", beatIndex: 0 }, chapter), "Half-Life: Blue Shift");
  assert.equal(clipGame({ provenance: "Gameplay by someone" }, chapter), undefined);
});

test("a cut the screen or the picture check refuses is dropped and counted", async () => {
  const got = await gatherExactShots({
    briefs: [brief(1, 1, "You ride the tram into Black Mesa.", "Gordon riding the Black Mesa tram", "Half-Life", "moment", 0)],
    times: [{ start: 10, end: 15 }],
    dataDir: "/nowhere",
    episodeDir: "/ep",
    loadIndex: async () => halfLife(),
    sourceOf: async () => "/lib/hl.mp4",
    cut: async (p) => `/ep/exact/exact_${p.line}.mp4`,
    check: async () => false,
  });
  assert.equal(got.clips.length, 0);
  assert.equal(got.refused, 1);
});

test("a pick the check could not judge (vision paused) is counted unchecked, not refused", async () => {
  const got = await gatherExactShots({
    briefs: [brief(1, 1, "You ride the tram into Black Mesa.", "Gordon riding the Black Mesa tram", "Half-Life", "moment", 0)],
    times: [{ start: 10, end: 15 }],
    dataDir: "/nowhere",
    episodeDir: "/ep",
    loadIndex: async () => halfLife(),
    sourceOf: async () => "/lib/hl.mp4",
    cut: async (p) => `/ep/exact/exact_${p.line}.mp4`,
    check: async () => undefined,
  });
  assert.deepEqual([got.clips.length, got.refused, got.unchecked], [0, 0, 1]);
});
