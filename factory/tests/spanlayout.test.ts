import { test } from "node:test";
import assert from "node:assert/strict";
import {
  spanLabelLayout,
  SPAN_LABEL_GAP,
} from "../src/render/components/codescene/spanlayout.ts";

const W = 1080;
const BOX = Math.min(340, W / 3);
const left = 96;
const width = W - 2 * left;
const xOf = (y: number, a: number, b: number) =>
  left + ((y - a) / (b - a)) * width;

function clashes(xs: number[]) {
  const spots = spanLabelLayout(xs, W, BOX);
  const out: string[] = [];
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++) {
      const p = spots[i]!;
      const q = spots[j]!;
      if (p.lane !== q.lane) continue;
      if (
        p.lx < q.lx + BOX + SPAN_LABEL_GAP &&
        q.lx < p.lx + BOX + SPAN_LABEL_GAP
      )
        out.push(`${i}/${j}`);
    }
  return { spots, out };
}

test("Chinatown Wars ruler: 2004, DS 2009, PSP 2009, iOS 2010 labels never overlap", () => {
  // The 4 Dec 2026 failure: pins 1 and 3 both went below the line a few px apart.
  const years = [2004.8, 2009.2, 2009.8, 2010.05];
  const xs = years.map((y) => xOf(y, years[0]!, years.at(-1)!));
  const { out } = clashes(xs);
  assert.deepEqual(out, []);
});

test("well-spread pins keep the old above/below alternation", () => {
  const xs = [2000, 2010, 2020].map((y) => xOf(y, 2000, 2020));
  const { spots, out } = clashes(xs);
  assert.deepEqual(out, []);
  assert.deepEqual(
    spots.map((s) => s.lane),
    [0, 1, 0],
  );
});

test("five evenly spread pins on a Short board use the second row instead of touching", () => {
  const xs = [2000, 2005, 2010, 2015, 2020].map((y) => xOf(y, 2000, 2020));
  assert.deepEqual(clashes(xs).out, []);
});

test("four pins bunched at the end still find separate lanes", () => {
  const years = [1997, 2013.1, 2013.5, 2013.9];
  const xs = years.map((y) => xOf(y, years[0]!, years.at(-1)!));
  assert.deepEqual(clashes(xs).out, []);
});

test("boxes stay inside the board and align to the edge they hug", () => {
  const { spots } = clashes([96, 540, 984]);
  assert.equal(spots[0]!.lx, 32);
  assert.equal(spots[0]!.align, "left");
  assert.equal(spots[2]!.lx, W - BOX - 32);
  assert.equal(spots[2]!.align, "right");
  assert.equal(spots[1]!.align, "center");
});

import {
  spanFits,
  spanLabelSize,
  SPAN_LANE_STEP,
  SPAN_LABEL_LINE,
} from "../src/render/components/codescene/spanlayout.ts";

test("the second row clears the first: a year plus two label lines fits the lane step", () => {
  const tallest = 62 * 1.05 + 2 * 34 * SPAN_LABEL_LINE;
  assert.ok(tallest < SPAN_LANE_STEP - 8, `box ${tallest} px vs step ${SPAN_LANE_STEP}`);
  // Row 2 below starts at axisY 470 + 42 + step and must end inside the 870 px scene.
  assert.ok(470 + 42 + SPAN_LANE_STEP + tallest <= 870);
});

test("a label too long for two lines has no size, and the planner refuses that ruler", () => {
  const long = "The definitive edition with every downloadable episode and the remastered soundtrack";
  assert.equal(spanLabelSize(long, BOX), undefined);
  assert.equal(
    spanFits([
      { date: "2004", label: "San Andreas" },
      { date: "2009", label: long },
      { date: "2012", label: "GTA V" },
    ]),
    false,
  );
  assert.ok(spanLabelSize("Chinatown Wars on Nintendo DS", BOX)! >= 24);
});

test("the Chinatown Wars ruler passes the planner's fit check", () => {
  assert.equal(
    spanFits([
      { date: "2004-10", label: "San Andreas on PS2" },
      { date: "2009-03", label: "Chinatown Wars on Nintendo DS" },
      { date: "2009-10", label: "Ported to PSP" },
      { date: "2010-01", label: "Lands on iOS" },
    ]),
    true,
  );
});

test("more bunched pins than lanes: layout reports not clear and the planner refuses it", () => {
  const years = [2010, 2019.6, 2019.8, 2019.9, 2020];
  const xs = years.map((y) => xOf(y, 2010, 2020));
  assert.equal(spanLabelLayout(xs, W, BOX).clear, false);
  assert.equal(
    spanFits(["2010-01", "2019-07", "2019-09", "2019-11", "2020-01"].map((date, i) => ({ date, label: `Stop ${i}` }))),
    false,
  );
});

test("boxes stacked in one column read in date order from the top down", () => {
  const years = [1997, 2013.1, 2013.5, 2013.9];
  const xs = years.map((y) => xOf(y, years[0]!, years.at(-1)!));
  const spots = spanLabelLayout(xs, W, BOX);
  assert.deepEqual(
    spots.slice(1).map((s) => s.lane),
    [0, 1, 2],
  );
});
