// "Shows what is said" (5 Dec 2026): each non-generic line of a long ranking is judged on the frame in its middle
// against its brief, and with LONG_SHOWS_SAID_MIN above 0 a video under the share is held for re-sourcing.
import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import {
  checkShowsSaid,
  lineTimes,
  mediaAt,
  showsPrompt,
  showsSaidSummary,
  verdictOf,
  missedMedia,
} from "../src/qa/showssaid.ts";
import { gateDecision, SHOWS_SAID_MIN_LINES } from "../src/qa/releaseGate.ts";
import type { LineBrief } from "../src/editorial/linebrief.ts";
import type { Segment } from "../src/render/timeline.ts";

const segs: Segment[] = [
  {
    kind: "hook",
    text: "Nine games ranked. Every placement follows one rule.",
    start: 0,
    end: 4,
  },
  {
    kind: "beat",
    text: "Blue Shift is ninth. In Half-Life's tram ride, a guard bangs on a door.",
    start: 4,
    end: 10,
  },
];
const words = [
  ["Nine", 0],
  ["games", 0.5],
  ["ranked.", 1],
  ["Every", 2],
  ["placement", 2.4],
  ["follows", 2.8],
  ["one", 3.2],
  ["rule.", 3.5],
  ["Blue", 4],
  ["Shift", 4.4],
  ["is", 4.8],
  ["ninth.", 5],
  ["In", 6],
  ["Half-Life's", 6.3],
  ["tram", 6.9],
  ["ride,", 7.2],
  ["a", 7.6],
  ["guard", 7.8],
  ["bangs", 8.2],
  ["on", 8.6],
  ["a", 8.8],
  ["door.", 9],
].map(([text, start]) => ({
  text: text as string,
  start: start as number,
  end: (start as number) + 0.3,
}));
const brief = (
  segment: number,
  sentence: number,
  kind: LineBrief["kind"],
  show: string,
  game?: string,
): LineBrief => ({
  segment,
  sentence,
  text: `line ${segment}.${sentence}`,
  ...(game ? { game } : {}),
  games: game ? [game] : [],
  show,
  keywords: [],
  kind,
});
const briefs = [
  brief(0, 0, "generic", "Nine games ranked."),
  brief(0, 1, "generic", "Every placement follows one rule."),
  brief(1, 0, "moment", "Barney at the door", "Half-Life: Blue Shift"),
  brief(1, 1, "moment", "Gordon's tram ride", "Half-Life"),
];
const plan = {
  fps: 30,
  shots: [
    {
      start: 0,
      end: 120,
      segment: 0,
      media: { type: "image" as const, index: 0 },
      move: "pushIn" as const,
    },
    {
      start: 120,
      end: 180,
      segment: 1,
      media: { type: "filler" as const, index: 0 },
      move: "settle" as const,
    },
    {
      start: 180,
      end: 300,
      segment: 1,
      media: { type: "clip" as const, index: 0 },
      move: "pushPan" as const,
    },
  ],
};

test("each line is timed by its words, and the plan says what is on screen in its middle", () => {
  const t = lineTimes(briefs, segs, words);
  assert.deepEqual(t[0], { start: 0, end: 2 });
  assert.deepEqual(t[1], { start: 2, end: 4 });
  assert.deepEqual(t[2], { start: 4, end: 6 });
  assert.deepEqual(t[3], { start: 6, end: 10 });
  assert.equal(mediaAt(plan, 5), "filler");
  assert.equal(mediaAt(plan, 8), "clip");
  assert.equal(mediaAt(plan, 99), undefined);
});

test("generic lines are not checked, a sentence's graphic counts half without asking, and the model judges footage", async () => {
  const asked: string[] = [];
  const r = await checkShowsSaid({
    briefs,
    segments: segs,
    words,
    plan,
    frame: async (sec, dest) => `${dest}@${sec}`,
    workDir: path.join(os.tmpdir(), "showssaid-test"),
    ask: async (frame, b) => {
      asked.push(`${b.show}|${frame.split("@")[1]}`);
      return { verdict: "yes", seen: "the tram" };
    },
  });
  assert.deepEqual(asked, ["Gordon's tram ride|8"]);
  assert.equal(r.checked, 2);
  assert.equal(r.judged, 2);
  assert.equal(r.share, 0.75);
  assert.equal(r.movingExact, 1);
  assert.equal(r.lines[2]!.verdict, "partly");
});

test("a partial match counts half; an unreadable answer is no verdict and stays out of the share", () => {
  assert.deepEqual(verdictOf({ shows: "partly", seen: "Black Mesa" }), {
    verdict: "partly",
    seen: "Black Mesa",
  });
  assert.equal(verdictOf({ shows: "maybe" }).verdict, undefined);
  const lines = [
    {
      ...briefs[2]!,
      start: 0,
      end: 1,
      verdict: "partly" as const,
      media: "clip" as const,
    },
    {
      ...briefs[3]!,
      start: 1,
      end: 2,
      verdict: "yes" as const,
      media: "image" as const,
    },
    { ...briefs[3]!, start: 2, end: 3 },
  ];
  const s = showsSaidSummary(lines);
  assert.equal(s.judged, 2);
  assert.equal(s.share, 0.75);
  assert.equal(s.movingExact, 0);
  assert.match(showsPrompt(briefs[3]!), /Gordon's tram ride/);
});

test("the release decision holds a video under LONG_SHOWS_SAID_MIN, and only with enough lines judged", () => {
  const stats = { shots: 10, mean: 2.6, zeroShare: 0, weakShare: 0 } as never;
  const visuals = (share: number, judged: number) => ({
    planSlate: 0,
    footage: 0.9,
    footagePlenty: true,
    placeholders: 0,
    showsSaid: { share, judged, checked: judged, movingExact: 0 },
  });
  const limits = { minMean: 2, maxZero: 0.1, minShowsSaid: 0.6 };
  const held = gateDecision(stats, limits, [], visuals(0.4, 40));
  assert.equal(held.pass, false);
  assert.match(
    held.reasons[0]!,
    /40% of the lines checked show what they say \(needs 60%\)/,
  );
  assert.equal(gateDecision(stats, limits, [], visuals(0.7, 40)).pass, true);
  assert.equal(
    gateDecision(stats, limits, [], visuals(0.1, SHOWS_SAID_MIN_LINES - 1))
      .pass,
    true,
  );
  assert.equal(
    gateDecision(stats, { minMean: 2, maxZero: 0.1 }, [], visuals(0.1, 40))
      .pass,
    true,
    "off by default",
  );
});

test("a paragraph voiced with a different sentence count is not timed, and its lines are not judged", async () => {
  const voiced: Segment[] = [segs[0]!, { ...segs[1]!, text: "Blue Shift is ninth versus the rest. In Half-Life's tram ride, a guard bangs on a door. Extra." }];
  const t = lineTimes(briefs, voiced, words);
  assert.equal(t[2]!.end - t[2]!.start, 0);
  const asked: string[] = [];
  await checkShowsSaid({
    briefs,
    segments: voiced,
    words,
    plan,
    frame: async (_s, dest) => dest,
    workDir: path.join(os.tmpdir(), "showssaid-test2"),
    ask: async (_f, b) => {
      asked.push(b.show);
      return { verdict: "yes", seen: "" };
    },
  });
  assert.deepEqual(asked, []);
});

test("after three lines in a row the model could not judge, the rest are left unjudged", async () => {
  let calls = 0;
  const many = Array.from({ length: 6 }, (_, k) => brief(1, k, "moment", `thing ${k}`, "Half-Life"));
  const six: Segment[] = [segs[0]!, { kind: "beat", text: "One a. Two b. Three c. Four d. Five e. Six f.", start: 4, end: 10 }];
  const sixWords = ["One","a.","Two","b.","Three","c.","Four","d.","Five","e.","Six","f."].map((text, k) => ({ text, start: 4 + k * 0.5, end: 4.3 + k * 0.5 }));
  const r = await checkShowsSaid({
    briefs: many,
    segments: six,
    words: sixWords,
    plan,
    frame: async (_s, dest) => dest,
    workDir: path.join(os.tmpdir(), "showssaid-test3"),
    ask: async () => {
      calls++;
      throw new Error("down");
    },
  });
  assert.equal(calls, 3);
  assert.equal(r.lines.filter((l) => l.verdict && l.media !== "filler").length, 0);
  assert.match(r.lines.at(-1)!.seen ?? "", /did not answer/);
});

test("the recut drops the media behind lines that miss more often than they show their thing", () => {
  const line = (verdict: "yes" | "no", type: string, index: number, entry?: number) =>
    ({ ...briefs[2]!, start: 0, end: 1, verdict, shot: { type, index, ...(entry !== undefined ? { entry } : {}) } }) as never;
  const m = missedMedia(
    [line("no", "clip", 0), line("no", "clip", 0), line("yes", "clip", 0), line("no", "image", 1), line("yes", "image", 0), line("no", "filler", 4, 2)],
    { longPlanVisualInputs: { files: ["c0.mp4"] }, clips: [{ file: "other.mp4" }], images: [{ file: "i0.jpg" }, { file: "i1.jpg" }] },
  );
  assert.deepEqual(m, { files: ["c0.mp4", "i1.jpg"], fillers: [] });
});

test("a sentence's graphic is never sent to the recut from here, nor the art under an entry's card, and the card line is not judged", async () => {
  const ruled = { ...briefs[2]!, start: 0, end: 1, verdict: "partly" as const, ruled: true, shot: { type: "filler", index: 4, entry: 2 } };
  assert.deepEqual(missedMedia([ruled as never], {}), { files: [], fillers: [] });
  // The entry's art is on its card (sentence 0, never judged) and misses two later lines: it stays.
  const card = { ...briefs[3]!, entry: 1, sentence: 0, start: 0, end: 1, shot: { type: "image", index: 0, entry: 1 } };
  const miss = (sentence: number) => ({ ...briefs[3]!, entry: 1, sentence, start: 1, end: 2, verdict: "no" as const, shot: { type: "image", index: 0, entry: 1 } });
  assert.deepEqual(missedMedia([card, miss(1), miss(2)] as never, { images: [{ file: "art.jpg" }] }), { files: [], fillers: [] });
  const asked: string[] = [];
  await checkShowsSaid({
    briefs: [{ ...briefs[3]!, entry: 0, sentence: 0 }, { ...briefs[3]!, entry: 0, sentence: 1 }],
    segments: segs,
    words,
    plan,
    frame: async (_s, dest) => dest,
    workDir: path.join(os.tmpdir(), "showssaid-test4"),
    ask: async (_f, b) => {
      asked.push(String(b.sentence));
      return { verdict: "yes", seen: "" };
    },
  });
  assert.deepEqual(asked, ["1"]);
});

test("the empty plate is left unjudged: no recut can source it, so it never counts against the share", async () => {
  const plated = { ...plan, shots: plan.shots.map((x) => (x.media.type === "filler" ? { ...x, media: { type: "plate" as const, index: 0 } } : x)) };
  const r = await checkShowsSaid({
    briefs,
    segments: segs,
    words,
    plan: plated,
    frame: async (_s, dest) => dest,
    workDir: path.join(os.tmpdir(), "showssaid-test5"),
    ask: async () => ({ verdict: "yes", seen: "" }),
  });
  assert.equal(r.lines[2]!.verdict, undefined);
  assert.match(r.lines[2]!.seen ?? "", /plate/);
  assert.equal(r.judged, 1);
  assert.equal(r.share, 1);
});
