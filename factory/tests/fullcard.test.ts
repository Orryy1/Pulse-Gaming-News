// 4 Dec 2026: the release-journey timeline sat on the "SLAY THE SPIRE" lower third.
import test from "node:test";
import assert from "node:assert/strict";
import { fullCardSpan, underFullCard } from "../src/render/Long.tsx";

test("a moment that shares the screen with an entry's full lower third is known; one after it collapses is not", () => {
  const card = fullCardSpan(1000, 900);
  assert.deepEqual(card, [1000, 1254]);
  assert.deepEqual(fullCardSpan(0, 100), [0, 84], "a short entry's card collapses early");
  assert.equal(underFullCard(1030, 150, [card]), true);
  assert.equal(underFullCard(900, 150, [card]), true, "begun before the card, still up as it lands");
  assert.equal(underFullCard(1254, 150, [card]), false);
  assert.equal(underFullCard(800, 200, [card]), false);
});
