import assert from "node:assert/strict";
import { test } from "node:test";
import { textWidth } from "../src/render/components/packs/fit.ts";
import { CONTENT_WIDTH, LOW_WIDTH } from "../src/render/layout.ts";
import {
  reviewBeat,
  reviewTypography,
  sampleReviewFrame,
  validateReview,
} from "../src/render/gameplay-review.ts";

const base = {
  game: "GTA V",
  cues: [
    { from: 4, to: 6, text: "The first turn." },
    { from: 10, to: 13, text: "Where is the train?" },
  ],
};
const input = {
  durationSeconds: 25.5,
  hookEnd: 3.2,
  payoffAt: 23.8,
  resultLine: "Clean landing",
  hook: "Can I land here?",
};

test("callouts use half-open intervals, with space for the hook and result", () => {
  const cues = validateReview(base, input);
  assert.equal(reviewBeat(cues, 3.99), undefined);
  assert.equal(reviewBeat(cues, 4)?.text, base.cues[0]!.text);
  assert.equal(reviewBeat(cues, 6), undefined);
  assert.equal(reviewBeat(cues, 10)?.text, base.cues[1]!.text);
  assert.equal(reviewBeat(cues, 23.8), undefined);
});

test("impossible cue clocks and unbounded copy fail before rendering", () => {
  for (const invalid of [
    [{ from: 3, to: 5, text: "early" }],
    [
      { from: 4, to: 5, text: "first" },
      { from: 4.5, to: 6, text: "overlap" },
    ],
    [{ from: 10, to: 24, text: "over the outcome" }],
    [{ from: 10, to: 12, text: "x".repeat(58) }],
    [{ from: 10, to: NaN, text: "invalid" }],
    [{ from: 10, to: 10, text: "invisible" }],
    [{ from: 11, to: 12, text: " " }],
  ])
    assert.throws(() => validateReview({ ...base, cues: invalid }, input));
  for (const patch of [
    { hookEnd: 0 },
    { hook: "" },
    { payoffAt: 25.5 },
    { payoffAt: NaN },
    { durationSeconds: 19 },
    { durationSeconds: 36 },
    { resultLine: "x".repeat(44) },
  ])
    assert.throws(() => validateReview(base, { ...input, ...patch }));
});

test("a proof poster samples a visible result within the last frame", () => {
  assert.equal(sampleReviewFrame(25.5, 23.8, 30), 729);
  assert.equal(sampleReviewFrame(26, 25.9, 30), 779);
  assert.equal(sampleReviewFrame(25.5, 24.5, 60), 1500);
});

test("an opening excerpt cannot reveal the result or cover the entire hook", () => {
  const teaser = {at:17.4, seconds:1.4};
  assert.doesNotThrow(() => validateReview({...base,teaser},input));
  for (const bad of [{at:22.7,seconds:1.5},{at:4,seconds:4},{at:-1,seconds:1},{at:4,seconds:NaN}])
    assert.throws(() => validateReview({...base,teaser:bad},input));
});

test("question, result, teasers and notes remain visible on the actual frame clock", () => {
  assert.throws(() => validateReview(base, {...input, hookEnd: 0.25}), /read|frame/i);
  assert.throws(() => validateReview(base, {...input, payoffAt: 25.49}), /read|frame/i);
  assert.throws(() => validateReview({...base, teaser: {at: 7, seconds: 0.3}}, input), /frame/i);
  assert.throws(() => validateReview({...base, teaser: {at: 7, seconds: 3.18}}, input), /frame/i);
  for (const cue of [
    {from:4, to:4.29, text:"Turn"},
    {from:4, to:4.8, text:"The score changed on the last turn."},
  ]) assert.throws(() => validateReview({...base,cues:[cue]}, input), /read|frame/i);
  assert.doesNotThrow(() => validateReview({...base, cues:[{from:4,to:4.8,text:"Lap 2"}]}, input));
});

test("the review fit accounts for wide glyphs, identity label, reaction pop and button rail", () => {
  const edit = {game:"W".repeat(24), cues:[{from:6,to:10,text:"Wide moment on the motorway near the exit"}]};
  const clock = {...input, hook:"W".repeat(24)+"\nWhat now?", resultLine:"W".repeat(12)+" "+"W".repeat(12)};
  const layout = reviewTypography(edit,clock);
  assert.ok(textWidth(edit.game,"inter",layout.gameSize,1.1) +
    textWidth("@PulseGMG","inter",31,1.1) + 68 <= CONTENT_WIDTH);
  assert.ok(textWidth("W".repeat(24),"anton",layout.hookSize)+12 <= LOW_WIDTH);
  assert.ok(layout.result.lines.length === 2);
  for (const line of layout.result.lines)
    assert.ok((textWidth(line,"anton",layout.result.size)+52)*1.03 <= LOW_WIDTH);
  const cue = layout.cues[0]!;
  assert.equal(cue.lines.join(" "),edit.cues[0]!.text);
  assert.ok(cue.lines.length <= 2);
  for (const line of cue.lines)
    assert.ok(textWidth(line,"inter",cue.size)+54 <= LOW_WIDTH);
  assert.throws(() => validateReview({...base, cues:[{from:4,to:9,text:"W".repeat(42)}]},input), /fit|wide/i);
});

test("wide punctuation in Anton and Inter stays inside the phone button rail", () => {
  for (const [glyph, advance] of [["#", 0.546], ["@", 0.864], ["%", 1.057]] as const) {
    const text = glyph.repeat(17);
    const layout = reviewTypography(base, {hook: text, resultLine: text});
    assert.ok(layout.hookSize * advance * text.length + 12 <= LOW_WIDTH);
    assert.ok((layout.result.size * advance * text.length + 52) * 1.03 <= LOW_WIDTH);
  }
  const wide = reviewTypography({...base,cues:[{from:4,to:7,text:"W".repeat(19)}]},input);
  assert.ok(wide.cues[0]!.size * 1.059 * 19 + 54 <= LOW_WIDTH);
  assert.throws(() => validateReview(base, {...input, hook:"%".repeat(22)}), /fit|wide/i);
});

test("editorial line breaks balance the card while keeping a measurement together", () => {
  const edit = {game:"Test",cues:[{from:4,to:9,text:"The marker moved on the final bend."}]};
  const layout = reviewTypography(edit,{hook:"Result?", resultLine:"0.18 seconds faster"});
  const [first,second] = layout.cues[0]!.lines;
  assert.equal(first, "The marker moved");
  assert.equal(second, "on the final bend.");
  assert.deepEqual(layout.result.lines, ["0.18 SECONDS", "FASTER"]);
});

test("tabs cannot turn a fitted phrase into a wider game label or title", () => {
  assert.throws(() => validateReview({...base,game:"Sample\tgame"},input), /line|text|space/i);
  assert.throws(() => validateReview(base,{...input,resultLine:"50\tFPS"}), /line|text|space/i);
});
