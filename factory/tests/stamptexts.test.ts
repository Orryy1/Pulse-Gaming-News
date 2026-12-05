import { test } from "node:test";
import assert from "node:assert/strict";
import { stampFrameNotes } from "../src/qa/vision.ts";

// 4 Dec 2026: ep_20261204_7480e91a failed three times on its own stamp "ALL UPDATES" / "OUT NOW", read as trailer lettering.
test("a stamp is named only for the frames it is on screen in", () => {
  const notes = stampFrameNotes([{ at: 5, text: "ALL UPDATES", sub: "OUT NOW" }], [1.5, 5.2, 8, 9]);
  assert.deepEqual(notes, ['Frame 2: our word stamp "ALL UPDATES" over "OUT NOW", one large styled block of words mid-frame']);
});

test("the same words in a frame away from the stamp are not excused", () => {
  assert.deepEqual(stampFrameNotes([{ at: 20, text: "OUT NOW" }], [1.5, 10, 30]), []);
});

test("half a second of grace before the stamp's moment; blank stamps add nothing", () => {
  assert.equal(stampFrameNotes([{ at: 5, text: "2004" }], [4.6]).length, 1);
  assert.deepEqual(stampFrameNotes([{ at: 5, text: " ", sub: "" }], [5]), []);
});
