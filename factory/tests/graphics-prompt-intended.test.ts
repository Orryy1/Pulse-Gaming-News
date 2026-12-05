import { test } from "node:test";
import assert from "node:assert/strict";
import { GRAPHICS_VISION_PROMPT } from "../src/qa/vision.ts";

// 4 Dec 2026, ep_20261203_be9ec446: the finished-video graphics check faulted a "5 MILLION COPIES" card for its
// deliberate backdrop of the same words repeated in rows and cropped at the edges, and a calendar's "Xbox arrival"
// pin for covering the dates beside it, which cost a full re-render. Both are the design, not faults.
test("the graphics check treats a repeated-word backdrop and a calendar pin as intended, with guards", () => {
  assert.match(GRAPHICS_VISION_PROMPT, /backdrop of the card's own words repeated in rows/);
  assert.match(GRAPHICS_VISION_PROMPT, /the main figure itself stays whole inside the frame/);
  assert.match(GRAPHICS_VISION_PROMPT, /pin label pointing at a date on a calendar/);
  assert.match(GRAPHICS_VISION_PROMPT, /date it points at and the label's own words stay whole and readable/);
  // The closing rule names exactly these three exceptions; everything else clipped or overlapping stays a fault.
  assert.ok(
    GRAPHICS_VISION_PROMPT.includes(
      "Apart from that ticker, that repeated-word backdrop and that calendar pin, clipped, overlapping, off-edge or unreadable text stays a fault wherever it appears.",
    ),
  );
});
