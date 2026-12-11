// Shot bounds after the planner's own passes (1-11 Dec 2026): RETENTION_BOOST and LOOP_SEAM run on the finished Short
// plan and cut 30-44 frame slivers (shots_out_of_bounds red, "rubric still red after rebuild" on most Shorts), and a
// rebuild with another variant planned the same slivers. Every pass now keeps a shot at MIN_SHOT or more. And a clip
// chosen for a sentence (SHORT_EXACT_SHOTS) plays over the whole sentence as consecutive shots of the same clip.
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPlan,
  carriesOn,
  maxShotFor,
  MIN_SHOT,
  STING_FRAMES,
  type RenderPlan,
  type Shot,
} from "../src/render/plan.ts";
import {
  applyRetentionBoost,
  clipShare,
} from "../src/render/retentionBoost.ts";
import { applyLoopSeamAndOverlayTake } from "../src/render/loopSeam.ts";
import { scorePlan } from "../src/qa/rubric.ts";
import type { Segment } from "../src/render/timeline.ts";

// Frames: hook 0-120, beat 120-420, take 420-720, loop 720-840.
const segments: Segment[] = [
  { kind: "hook", text: "a", start: 0, end: 4 },
  { kind: "beat", text: "b", start: 4, end: 14 },
  { kind: "take", text: "c", start: 14, end: 24 },
  { kind: "loop", text: "d", start: 24, end: 28 },
];
const shot = (
  start: number,
  end: number,
  segment: number,
  media: Shot["media"],
): Shot => ({
  start,
  end,
  segment,
  media,
  move: "pushIn",
  framed: false,
  luma: 100,
});
const clip = (index: number, trimFrom = 0): Shot["media"] => ({
  type: "clip",
  index,
  trimFrom,
});
const image = (index: number): Shot["media"] => ({ type: "image", index });
const planOf = (
  shots: Shot[],
  totalFrames = 840,
  tailFrames = 30,
): RenderPlan =>
  ({
    fps: 30,
    totalFrames,
    tailFrames,
    shots,
    sfx: [],
    turns: [],
    shelf: [],
  }) as unknown as RenderPlan;
const outOfBounds = (plan: RenderPlan, segs: Segment[] = segments) =>
  plan.shots.filter((s, k) => {
    const len = s.end - s.start;
    return (
      (len < MIN_SHOT && !(k === 0 && len === STING_FRAMES)) ||
      len > maxShotFor(segs[s.segment]?.kind ?? "beat")
    );
  });
const frames = (n: number) => ({ durationSeconds: n / 30 });
const images = [
  { kind: "hero", aspect: 16 / 9 },
  { kind: "screenshot", aspect: 16 / 9 },
];
// The beat on three spent clips (0-2), the take's footage on two more (3, 4), all in bounds.
const beatShots = () => [
  shot(120, 250, 1, clip(0)),
  shot(250, 335, 1, clip(1)),
  shot(335, 420, 1, clip(2)),
];
const spent = [frames(130), frames(85), frames(85)];

test("clipShare: the whole shot, a lead that leaves a full shot, or nothing; never a sliver either side", () => {
  assert.equal(
    clipShare(120, 115),
    120,
    "within the freeze tolerance the clip takes the shot",
  );
  assert.equal(clipShare(120, 60), 60);
  assert.equal(clipShare(120, 100), 75, "the picture keeps MIN_SHOT");
  assert.equal(clipShare(120, 41), undefined, "a 41-frame clip would flash");
  assert.equal(
    clipShare(79, 60),
    undefined,
    "60 + 19 or 34 + 45: one side is a sliver either way",
  );
  assert.equal(clipShare(90, 50), 45);
  assert.equal(clipShare(0, 50), undefined);
  for (let dur = 45; dur <= 160; dur++)
    for (let av = 0; av <= 170; av++) {
      const t = clipShare(dur, av);
      if (t === undefined) continue;
      assert.ok(
        t === dur || (t >= MIN_SHOT && dur - t >= MIN_SHOT && t <= av),
        `${dur}/${av} -> ${t}`,
      );
    }
});

test("retention boost: a take still split across two stills leaves the second at MIN_SHOT or more", () => {
  // ep_20261211_de061d33: a 4 s take still became 90 + 30 frames ("Springfield." on a 1 s flash).
  const plan = planOf([
    shot(0, 120, 0, image(0)),
    ...beatShots(),
    shot(420, 540, 2, image(1)),
    shot(540, 670, 2, clip(3)),
    shot(670, 720, 2, clip(4)),
    shot(720, 840, 3, image(0)),
  ]);
  assert.deepEqual(outOfBounds(plan), []);
  const out = applyRetentionBoost(
    plan,
    segments,
    [...spent, frames(130), frames(50)],
    images,
  ).plan;
  const take = out.shots.filter(
    (s) => s.segment === 2 && s.media.type === "image",
  );
  assert.deepEqual(outOfBounds(out), []);
  assert.deepEqual(
    take.map((s) => [s.media.index, s.end - s.start]),
    [
      [1, 75],
      [0, 45],
    ],
    "the take still is still split in two, the second a full shot",
  );
});

test("retention boost: no clip hand-off shorter than MIN_SHOT, and no still left behind shorter than it", () => {
  // ep_20261211_04a5cc13: 41 frames of clip under "months before launch beats". Clip 0 has 41 frames to spare.
  const plan = planOf([
    shot(0, 120, 0, image(0)),
    ...beatShots(),
    shot(420, 540, 2, image(1)),
    shot(540, 670, 2, clip(3)),
    shot(670, 720, 2, clip(4)),
  ]);
  const out = applyRetentionBoost(
    plan,
    segments,
    [frames(171), ...spent.slice(1), frames(130), frames(50)],
    images,
  ).plan;
  assert.deepEqual(outOfBounds(out), []);
  assert.equal(
    out.shots.filter(
      (s) => s.segment === 2 && s.media.type === "clip" && s.media.index === 0,
    ).length,
    0,
  );
  // A long still with 60 frames of footage to spare: 60 + 19 or 34 + 45 would both flash, so the still stays.
  const still = planOf([
    shot(0, 120, 0, clip(0)),
    shot(120, 199, 1, image(1)),
    shot(199, 329, 1, clip(1)),
    shot(329, 420, 1, clip(1, 130)),
  ]);
  const kept = applyRetentionBoost(
    still,
    segments,
    [frames(120), frames(221 + 60)],
    images,
  ).plan;
  assert.deepEqual(outOfBounds(kept), []);
  assert.deepEqual(kept.shots, still.shots);
  // With 100 frames to spare the clip takes its share and the still keeps a full shot.
  const roomy = planOf([
    shot(0, 120, 0, clip(0)),
    shot(120, 240, 1, image(1)),
    shot(240, 330, 1, clip(1)),
    shot(330, 420, 1, clip(2)),
  ]);
  const swapped = applyRetentionBoost(
    roomy,
    segments,
    [frames(120 + 100), frames(90), frames(90)],
    images,
  ).plan;
  assert.deepEqual(outOfBounds(swapped), []);
  assert.deepEqual(
    swapped.shots.slice(1, 3).map((s) => [s.media.type, s.end - s.start]),
    [
      ["clip", 75],
      ["image", 45],
    ],
  );
});

test("loop seam: no sliver of clip under the take, and the tail never cuts the last shot under MIN_SHOT", () => {
  // Clip 0 has 32 frames left: the old seam played them under the 77-frame take still and left 45 of the still.
  const plan = planOf(
    [
      shot(0, 120, 0, clip(0)),
      ...beatShots().map((s) => ({ ...s, media: clip(s.media.index + 1) })),
      shot(420, 497, 2, image(1)),
      shot(497, 627, 2, clip(4)),
      shot(627, 720, 2, clip(5)),
      shot(720, 789, 3, image(0)),
    ],
    789,
    30,
  );
  assert.deepEqual(outOfBounds(plan), []);
  const clips = [frames(152), ...spent, frames(130), frames(93)];
  const out = applyLoopSeamAndOverlayTake(plan, segments, clips).plan;
  assert.deepEqual(outOfBounds(out), []);
  assert.deepEqual(
    out.shots[4]!.media,
    image(1),
    "a 32-frame remainder does not go under the take",
  );
  // ep_20261211_865960a2: the loop line's 69-frame closing shot was cut to 41 by the 28-frame tail trim.
  const last = out.shots.at(-1)!;
  assert.equal(last.end - last.start, MIN_SHOT);
  assert.equal(out.totalFrames, 720 + MIN_SHOT);
  assert.equal(
    out.totalFrames - out.tailFrames,
    plan.totalFrames - plan.tailFrames,
    "speech still ends where it did",
  );
  // A long closing shot still loses the whole tail to the seam.
  const long = planOf(
    [shot(0, 120, 0, image(0)), shot(120, 240, 3, image(1))],
    240,
    30,
  );
  const seamed = applyLoopSeamAndOverlayTake(long, segments, []).plan;
  assert.equal(seamed.totalFrames, 212);
  assert.equal(seamed.tailFrames, 2);
});

test("boost and seam over many plans: never a shot outside the bounds the rubric holds", () => {
  // A seeded sweep of plans the planner could hand over (shots 45 frames up to their kind's longest) with clips of every
  // length: neither pass may leave a shot out of bounds, a gap, or a shot past the end.
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  let edited = 0;
  for (let k = 0; k < 400; k++) {
    const shots: Shot[] = [];
    let at = 0;
    for (const [i, g] of segments.entries()) {
      const end = Math.round(g.end * 30);
      const max = maxShotFor(g.kind);
      while (at < end) {
        let len = MIN_SHOT + rnd(max - MIN_SHOT + 1);
        if (end - at - len < MIN_SHOT) len = end - at;
        if (len > max) len = Math.ceil((end - at) / 2);
        shots.push(
          shot(at, at + len, i, rnd(3) === 0 ? clip(rnd(3)) : image(rnd(2))),
        );
        at += len;
      }
    }
    const plan = planOf(shots, at, 30);
    assert.deepEqual(outOfBounds(plan), [], `fixture ${k}`);
    const clips = [0, 1, 2].map(() => frames(rnd(400)));
    const boosted = applyRetentionBoost(plan, segments, clips, images);
    const seamed = applyLoopSeamAndOverlayTake(
      boosted.plan,
      segments,
      clips,
    ).plan;
    edited += boosted.edits;
    assert.deepEqual(outOfBounds(boosted.plan), [], `boost, plan ${k}`);
    assert.deepEqual(outOfBounds(seamed), [], `seam, plan ${k}`);
    for (let i = 1; i < seamed.shots.length; i++)
      assert.equal(
        seamed.shots[i]!.start,
        seamed.shots[i - 1]!.end,
        `gapless, plan ${k}`,
      );
    assert.equal(seamed.shots.at(-1)!.end, seamed.totalFrames);
  }
  assert.ok(
    edited > 100,
    `the boost still works on most plans (${edited} edits)`,
  );
});

test("an exact clip over a long sentence plays on across shots to the sentence's end, each within the shot bounds", () => {
  // SHORT_EXACT_SHOTS: a 9 s clip chosen for one 9 s sentence. It showed for one shot, then the line cut to other
  // footage while its words were still being said; it now carries on (trimFrom continuing), no shot past MAX_SHOT.
  const sentence =
    "You ride the tram past the test chamber while the announcer reads the safety rules and the doors open onto the lab floor";
  const segs: Segment[] = [
    { kind: "hook", text: "Black Mesa opens on a tram", start: 0, end: 3 },
    { kind: "beat", text: sentence, start: 3, end: 12 },
    {
      kind: "take",
      text: "It is still the best opening in the series",
      start: 12,
      end: 16,
    },
    { kind: "loop", text: "Which ride do you remember", start: 16, end: 18 },
  ];
  const words = segs.flatMap((s) => {
    const ws = s.text.split(" ");
    const step = (s.end - s.start) / ws.length;
    return ws.map((text, i) => ({
      text,
      start: s.start + i * step,
      end: s.start + (i + 1) * step - 0.02,
    }));
  });
  const clips = [
    { durationSeconds: 6, motion: 0.8 },
    { durationSeconds: 9, motion: 0.6, beatIndex: 0, forWords: sentence },
    { durationSeconds: 6, motion: 0.7 },
  ];
  for (const [retentionBoost, loopSeam] of [
    [false, false],
    [true, true],
  ])
    for (const variant of [0, 1, 2, 3]) {
      const plan = buildPlan({
        segments: segs,
        words,
        durationSeconds: 19,
        images,
        clips,
        storyType: "news",
        isRumour: false,
        attribution: "Official",
        variant,
        openOnClip: true,
        footageFirst: true,
        retentionBoost,
        loopSeam,
      });
      assert.deepEqual(outOfBounds(plan, segs), [], `variant ${variant}`);
      const exact = plan.shots.filter(
        (s) => s.media.type === "clip" && s.media.index === 1,
      );
      assert.ok(
        exact.length >= 2,
        `the exact clip spans more than one shot (variant ${variant})`,
      );
      for (const s of exact)
        assert.equal(s.segment, 1, "it plays on its own line");
      for (let i = 1; i < exact.length; i++)
        assert.ok(
          carriesOn(exact[i - 1], exact[i]!),
          "each shot carries on where the last stopped",
        );
      assert.equal(exact[0]!.start, 90);
      assert.equal(exact.at(-1)!.end, 360, "to the end of its sentence");
      // One picture to the rubric, not a repeat.
      const r = scorePlan({
        plan,
        segments: segs,
        words,
        footageSeconds: 15,
        footageBudgetSeconds: 30,
        hookWords: 6,
        plateShareMax: 0.1,
        plateFirstSeconds: 1,
        shelfOptional: true,
      } as Parameters<typeof scorePlan>[0]);
      assert.equal(
        r.metrics.find((m) => m.name === "adjacent_repeats")?.value,
        0,
      );
      assert.equal(
        r.metrics.find((m) => m.name === "shots_out_of_bounds")?.value,
        0,
      );
    }
});

test("carriesOn: only the same clip on the same line from the frame the last shot stopped", () => {
  const a = shot(90, 220, 1, clip(1, 0));
  assert.equal(carriesOn(a, shot(220, 315, 1, clip(1, 130))), true);
  assert.equal(
    carriesOn(a, shot(220, 315, 1, clip(1, 0))),
    false,
    "a replay of the same frames is a repeat",
  );
  assert.equal(
    carriesOn(a, shot(220, 315, 2, clip(1, 130))),
    false,
    "another line",
  );
  assert.equal(carriesOn(a, shot(220, 315, 1, clip(2, 130))), false);
  assert.equal(carriesOn(undefined, shot(220, 315, 1, clip(1, 130))), false);
  assert.equal(
    carriesOn(shot(0, 90, 1, image(0)), shot(90, 120, 1, image(0))),
    false,
  );
});

test("loop seam: a closing shot the trim would cut short takes the frames from the shot before it on its line", () => {
  // The boost leaves the loop line a 75-frame clip and the 45-frame hero; the old seam cut the hero to 17 frames.
  const plan = planOf(
    [shot(0, 120, 0, image(0)), shot(120, 420, 1, clip(0)), shot(420, 720, 2, clip(1)), shot(720, 795, 3, clip(2)), shot(795, 840, 3, image(0))],
    840,
    30,
  );
  const out = applyLoopSeamAndOverlayTake(plan, segments, [frames(300), frames(300), frames(75)]).plan;
  assert.equal(out.tailFrames, 2, "the seam keeps its 2-frame tail");
  assert.equal(out.totalFrames, 812);
  assert.deepEqual(
    out.shots.slice(-2).map((s) => [s.start, s.end]),
    [
      [720, 767],
      [767, 812],
    ],
  );
  assert.deepEqual(out.shots.at(-1)!.media, image(0), "the closing picture is still the hero");
});

test("loop seam: a carried-on clip closing the loop line keeps playing from where the shot before it now stops", () => {
  const plan = planOf(
    [shot(0, 120, 0, image(0)), shot(120, 420, 1, clip(0)), shot(420, 720, 2, clip(1)), shot(720, 780, 3, clip(2)), shot(780, 840, 3, clip(2, 60))],
    840,
    30,
  );
  const out = applyLoopSeamAndOverlayTake(plan, segments, [frames(300), frames(300), frames(120)]).plan;
  const [a, b] = out.shots.slice(-2);
  assert.deepEqual([a!.start, a!.end, b!.start, b!.end], [720, 767, 767, 812]);
  assert.equal(b!.media.type === "clip" && b!.media.trimFrom, 47, "no frames of the moment skipped");
  assert.ok(carriesOn(a, b!), "still one continuous picture");
});
