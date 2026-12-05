import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fillWithFootage,
  freeStretches,
  freeToFill,
  JL_FRAMES,
  matchedShare,
  momentAtFrame,
  splitRoom,
  thinChapters,
  type FillClip,
} from "../src/render/movingfill.ts";
import type { LongShot } from "../src/render/longplan.ts";
import type { Segment } from "../src/render/timeline.ts";
import { movingShare } from "../src/qa/movingshare.ts";
import { longClipMax, longHarvest } from "../src/pipeline.ts";

// A cold open (hook) and two ranking entries (beats 0 and 1): 0-10 s, 10-40 s, 40-70 s, then the closing line (70-75 s).
const segments: Segment[] = [
  { kind: "hook", text: "hook", start: 0, end: 10 },
  { kind: "beat", text: "one", start: 10, end: 40, visual: { kind: "rank" } as Segment["visual"] },
  { kind: "beat", text: "two", start: 40, end: 70, visual: { kind: "rank" } as Segment["visual"] },
  { kind: "loop", text: "bye", start: 70, end: 75 },
];
const still = (start: number, end: number, segment: number, index = 0): LongShot => ({
  start,
  end,
  segment,
  media: { type: "image", index },
  move: "pushIn",
});
// Each chapter opens on its rank-card picture (left alone), and the film ends on its own last shot (left alone).
const opener = (e: 0 | 1) => still(e === 0 ? 300 : 1200, e === 0 ? 330 : 1230, e + 1, 9);
const ending = (at = 2100): LongShot => still(at, at + 150, 3, 9);
const opts = (clips: FillClip[], images: object[] = [{ kind: "screenshot" }]) => ({
  segments,
  clips,
  images: images as never,
  accentFrames: 75,
  minClipFrames: 39,
  maxClipFrames: 240,
});
const covered = (shots: LongShot[]) => {
  for (let i = 1; i < shots.length; i++) assert.equal(shots[i]!.start, shots[i - 1]!.end, `gap or overlap at shot ${i}`);
};

test("freeStretches: the unseen parts of a clip, longest first, kept clear of what was shown", () => {
  assert.deepEqual(freeStretches(300, []), [[0, 300]]);
  assert.deepEqual(freeStretches(300, [[0, 100]], 6), [[106, 300]]);
  assert.deepEqual(freeStretches(300, [[100, 150]], 6), [
    [156, 300],
    [0, 94],
  ]);
  assert.deepEqual(freeStretches(100, [[0, 100]], 6), []);
  assert.deepEqual(freeStretches(100, [[-18, 40]], 6), [[46, 100]]);
});

test("splitRoom: pieces between the shortest and longest shot, never a sliver left", () => {
  assert.deepEqual(splitRoom(100, [300], 39, 240), { pieces: [100], left: 0 });
  assert.deepEqual(splitRoom(260, [300], 39, 240).pieces[0], 221);
  assert.deepEqual(splitRoom(100, [20, 120], 39, 240), { pieces: [100], left: 0 });
});

test("freeToFill: the planner's last-resort rules", () => {
  assert.equal(freeToFill({}, 3), true);
  assert.equal(freeToFill({ stock: true }, 3), false);
  assert.equal(freeToFill({ role: "hook" }, 3), false);
  assert.equal(freeToFill({ placed: true }, 3), false);
  assert.equal(freeToFill({ cutsceneMatch: { targetKey: "beat:0#m2" } }, 3), false);
  // A clip matched to a sentence: on it, or once it has gone by; never ahead of it, nor when the line is unknown.
  assert.equal(freeToFill({ moment: 3 }, 3), true);
  assert.equal(freeToFill({ moment: 2 }, 3), true);
  assert.equal(freeToFill({ moment: 5 }, 3), false);
  assert.equal(freeToFill({ moment: 2 }, undefined), false);
});

test("fillWithFootage: a chapter's stills become its own unplayed footage; cold open, openers and the ending stay", () => {
  const shots = [still(0, 300, 0), opener(0), still(330, 600, 1), still(600, 1200, 1), opener(1), still(1230, 2100, 2), ending()];
  const clips: FillClip[] = [
    { durationSeconds: 8, beatIndex: 0 },
    { durationSeconds: 8, beatIndex: 0 },
    { durationSeconds: 6, beatIndex: 1 },
  ];
  const r = fillWithFootage({ shots, fps: 30 }, opts(clips));
  covered(r.shots);
  assert.equal(r.shots[0], shots[0], "the cold open keeps its picture");
  assert.ok(r.shots.includes(shots[1]!) && r.shots.includes(shots[4]!), "each chapter's opener stays");
  assert.equal(r.shots.at(-1), shots.at(-1), "the ending stays");
  const ch0 = r.shots.filter((s) => s.segment === 1 && s.media.type === "clip");
  assert.ok(ch0.reduce((n, s) => n + s.end - s.start, 0) >= 470);
  for (const s of r.shots.filter((x) => x.media.type === "clip")) assert.equal(clips[s.media.index]!.beatIndex, s.segment === 1 ? 0 : 1);
  assert.ok(r.replaced >= 2);
});

test("fillWithFootage: no stretch of a clip is shown twice, and a clip only carries straight on", () => {
  const shots: LongShot[] = [
    opener(0),
    { start: 330, end: 390, segment: 1, media: { type: "clip", index: 0 }, move: "pushIn" },
    still(390, 1200, 1),
    ending(1200),
  ];
  const clips: FillClip[] = [
    { durationSeconds: 10, beatIndex: 0 },
    { durationSeconds: 4, beatIndex: 0 },
  ];
  const r = fillWithFootage({ shots, fps: 30 }, opts(clips));
  covered(r.shots);
  const seen = new Map<number, Array<[number, number]>>();
  for (const s of r.shots) {
    if (s.media.type !== "clip") continue;
    const from = s.media.from ?? 0;
    const list = seen.get(s.media.index) ?? [];
    for (const [a, b] of list) assert.ok(from >= b || from + (s.end - s.start) <= a, "a stretch shown twice");
    list.push([from, from + (s.end - s.start)]);
    seen.set(s.media.index, list);
    assert.ok(from + (s.end - s.start) <= Math.floor(clips[s.media.index]!.durationSeconds! * 30), "past the clip's end");
  }
  for (let i = 1; i < r.shots.length; i++) {
    const a = r.shots[i - 1]!,
      b = r.shots[i]!;
    if (a.media.type === "clip" && b.media.type === "clip" && a.media.index === b.media.index)
      assert.equal(b.media.from, (a.media.from ?? 0) + (a.end - a.start), "a clip may only carry straight on");
  }
  // The unplayed clip comes before the rest of the first.
  assert.equal(r.shots.find((x, i) => i > 1 && x.media.type === "clip")!.media.index, 1);
});

test("fillWithFootage: a clip with its own sound keeps clear of a J or L cut and never carries straight on", () => {
  const shots: LongShot[] = [
    opener(0),
    { start: 330, end: 390, segment: 1, media: { type: "clip", index: 0 }, move: "pushIn" },
    still(390, 600, 1),
    ending(600),
  ];
  const r = fillWithFootage({ shots, fps: 30 }, opts([{ durationSeconds: 10, beatIndex: 0, audio: true }]));
  const next = r.shots.find((s, i) => i > 1 && s.media.type === "clip");
  assert.ok(!next || (next.media.from ?? 0) >= 60 + 2 * JL_FRAMES, "too close to the first stretch");
});

test("fillWithFootage: a named character keeps a brief accent; filler graphics and stock are untouched", () => {
  const shots: LongShot[] = [
    opener(0),
    still(330, 510, 1, 0),
    { start: 510, end: 600, segment: 1, media: { type: "filler", index: 2, entry: 0 }, move: "pushIn" },
    ending(600),
  ];
  const clips: FillClip[] = [
    { durationSeconds: 8, beatIndex: 0, stock: true },
    { durationSeconds: 8, beatIndex: 0 },
  ];
  const r = fillWithFootage({ shots, fps: 30 }, opts(clips, [{ kind: "character", named: "Hornet" }]));
  covered(r.shots);
  assert.deepEqual(r.shots[1], { ...shots[1], end: 405 });
  assert.equal(r.shots[2]!.media.type, "clip");
  assert.equal(r.shots[2]!.media.index, 1, "never the stock clip");
  assert.equal(r.shots[3]!.media.type, "filler");
  assert.equal(r.accents, 1);
});

test("fillWithFootage: what footage cannot fill joins the accent, so a picture is never shown either side", () => {
  const shots: LongShot[] = [opener(0), still(330, 630, 1, 0), ending(630)];
  const r = fillWithFootage({ shots, fps: 30 }, opts([{ durationSeconds: 3, beatIndex: 0 }], [{ kind: "photo" }]));
  covered(r.shots);
  assert.equal(r.shots.filter((s) => s.media.type === "image" && s.media.index === 0).length, 1);
});

test("fillWithFootage: a matched clip comes first, a clip for a later line never plays early", () => {
  const shots = [opener(0), still(330, 450, 1), ending(450)];
  const clips: FillClip[] = [
    { durationSeconds: 6, beatIndex: 0, moment: 7 },
    { durationSeconds: 6, beatIndex: 0 },
    { durationSeconds: 6, beatIndex: 0, moment: 3 },
  ];
  const r = fillWithFootage({ shots, fps: 30 }, { ...opts(clips), momentAt: () => 3 });
  assert.equal(r.shots[1]!.media.index, 2);
  assert.ok(!r.shots.some((s) => s.media.type === "clip" && s.media.index === 0));
});

test("fillWithFootage: held lines (a named person, another game) and spent twins are left alone", () => {
  const shots = [opener(0), still(330, 450, 1), still(450, 600, 1), ending(600)];
  const clips: FillClip[] = [
    { durationSeconds: 8, beatIndex: 0 },
    { durationSeconds: 8, beatIndex: 0 },
  ];
  const r = fillWithFootage(
    { shots, fps: 30 },
    { ...opts(clips), momentAt: (f) => (f < 450 ? 0 : 1), held: (_e, m) => m === 0, twins: [[1], [0]] },
  );
  assert.equal(r.shots[1], shots[1], "the held line keeps its picture");
  const played = r.shots.filter((s) => s.media.type === "clip").map((s) => s.media.index);
  assert.equal(new Set(played).size, 1, "a twin of a spent clip is spent too");
});

test("fillWithFootage: a versus video is left as the planner made it", () => {
  const shots = [opener(0), still(330, 450, 1)];
  const r = fillWithFootage({ shots, fps: 30 }, opts([{ durationSeconds: 6, beatIndex: 0, old: true }]));
  assert.equal(r.skipped, "versus video");
  assert.equal(r.shots, shots);
});

test("fillWithFootage raises the measured moving share", () => {
  const shots = [still(0, 300, 0), opener(0), still(330, 1200, 1), opener(1), still(1230, 2100, 2), ending()];
  const words = Array.from({ length: 140 }, (_, i) => ({ start: i * 0.5, end: i * 0.5 + 0.4 }));
  const clips: FillClip[] = Array.from({ length: 8 }, (_, i) => ({ durationSeconds: 8, beatIndex: i % 2 }));
  const before = movingShare({ shots, fps: 30, words, clips }).movingShare;
  const r = fillWithFootage({ shots, fps: 30 }, opts(clips));
  const after = movingShare({ shots: r.shots, fps: 30, words, clips }).movingShare;
  assert.equal(before, 0);
  assert.ok(after > 0.6, `moving share ${after}`);
});

test("matchedShare: chapter time on media chosen for the sentence on screen", () => {
  const shots: LongShot[] = [
    still(0, 300, 0),
    { start: 300, end: 600, segment: 1, media: { type: "clip", index: 0 }, move: "pushIn" },
    still(600, 1200, 1, 0),
  ];
  const got = matchedShare({ shots, fps: 30 }, { segments, momentAt: () => 2, clips: [{ moment: 2 }], images: [{ moment: 1 }] });
  assert.equal(got, 0.333);
});

test("momentAtFrame: the sentence whose window holds the frame", () => {
  const at = momentAtFrame(
    [
      { entry: 0, moment: 0, start: 10, end: 14 },
      { entry: 0, moment: 1, start: 14, end: 20 },
      { entry: 1, moment: 0, start: 40, end: 44 },
    ],
    30,
  );
  assert.equal(at(12 * 30, 0), 0);
  assert.equal(at(15 * 30, 0), 1);
  assert.equal(at(5 * 30, 0), undefined);
  assert.equal(at(41 * 30, 1), 0);
});

test("thinChapters: chapters under the share, thinnest first, never the cold open", () => {
  const got = thinChapters(
    [
      { entry: null, seconds: 50, movingShare: 0 },
      { entry: 0, seconds: 80, movingShare: 0.7 },
      { entry: 1, seconds: 80, movingShare: 0.1 },
      { entry: 2, seconds: 90, movingShare: 0.1 },
      { entry: 3, seconds: 70, movingShare: 0.3 },
    ],
    0.6,
    2,
  );
  assert.deepEqual(
    got.map((c) => c.entry),
    [2, 1],
  );
});

test("longHarvest: the narration's spoken length times the factor; off at 0", () => {
  const narration = Array.from({ length: 270 }, () => "word").join(" ");
  assert.deepEqual(
    longHarvest(
      { longHarvestFactor: 1.3, longHarvestClipSeconds: 8 },
      narration,
    ),
    {
      seconds: 130,
      clipSeconds: 8,
      maxTrailers: 8,
    },
  );
  assert.equal(
    longHarvest({ longHarvestFactor: 0, longHarvestClipSeconds: 8 }, narration),
    undefined,
  );
  assert.equal(
    longHarvest({ longHarvestFactor: 1.3, longHarvestClipSeconds: 8 }, ""),
    undefined,
  );
  assert.equal(
    longClipMax({ longHarvestFactor: 1.3, longHarvestClipSeconds: 8 }),
    8,
  );
  assert.equal(
    longClipMax({ longHarvestFactor: 0, longHarvestClipSeconds: 8 }),
    4.8,
  );
});

test("moreChapterFootage: harvests only the chapter's own Steam page, past what was cut, never another game", async () => {
  const { moreChapterFootage } = await import("../src/pipeline.ts");
  const { testConfig, tmpDir } = await import("./helpers.ts");
  const dir = await tmpDir();
  const cfg = testConfig(dir, { footage: true, longHarvestFactor: 1.3, longHarvestClipSeconds: 8 });
  const script = {
    entries: [{ rank: 1, game_title: "Hollow Knight", steam_search_term: "Hollow Knight", year: 2017 }],
  } as never;
  const existing = [
    {
      file: "entry_0/assets/clip_0.mp4",
      beatIndex: 0,
      durationSeconds: 4,
      startSeconds: 50,
      sourceUrl: "https://steam/t1.m3u8",
      provenance: 'Official Steam trailer "Release" for "Hollow Knight" (app 367520), 4s at 50s, muted',
    },
  ];
  const asked: unknown[] = [];
  const app = (appId: number, name: string) => ({ appId, name, details: { release_date: { date: "Feb 24, 2017" } } });
  const s = (found: ReturnType<typeof app>) =>
    ({
      cfg,
      findGame: async () => found,
      fetchClips: async (_a: unknown, _d: string, _t: unknown, max: number, _s: unknown, fill: unknown) => {
        asked.push({ max, fill });
        return [{ kind: "clip", file: "assets/clip_harvestr1_0.mp4", durationSeconds: 7.5, startSeconds: 12, sourceUrl: "https://steam/t1.m3u8", reason: "harvest: clean stretch of the trailer" }];
      },
    }) as never;
  const got = await moreChapterFootage(s(app(367520, "Hollow Knight")), script, 0, dir, 60, 1, existing as never);
  assert.equal(got.length, 1);
  assert.equal(got[0]!.file.split(String.fromCharCode(92)).join("/"), "entry_0/assets/clip_harvestr1_0.mp4");
  assert.equal(got[0]!.durationSeconds, 7.5);
  assert.equal(got[0]!.moment, undefined);
  const fill = (asked[0] as { fill: { harvest: Record<string, unknown> } }).fill.harvest;
  assert.equal(fill.only, true);
  assert.equal(fill.relaxed, cfg.shortClipTextCheck);
  assert.equal(fill.round, 1);
  assert.deepEqual(fill.avoid, [{ url: "https://steam/t1.m3u8", start: 50, end: 54 }]);
  // A store page other than the one the chapter's footage came from: nothing is fetched.
  asked.length = 0;
  assert.deepEqual(await moreChapterFootage(s(app(999, "Hollow Knight: Silksong")), script, 0, dir, 60, 1, existing as never), []);
  assert.equal(asked.length, 0);
});
