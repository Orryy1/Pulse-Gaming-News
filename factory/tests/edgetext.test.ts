import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeFaults, shotsAt } from "../src/qa/edgetext.ts";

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
