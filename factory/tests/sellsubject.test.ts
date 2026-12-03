import { test } from "node:test";
import assert from "node:assert/strict";
import { storySubject } from "../src/discovery/storysize.ts";

test("selling an item inside a game is not sales news (2 Dec: a music-budget story counted as made by a weapons Short)", () => {
  assert.notEqual(storySubject("GTA 6 Can You Sell Weapons? Not Confirmed Yet").subject, "commercial");
  assert.notEqual(storySubject("How to sell cars in GTA 6").subject, "commercial");
  assert.equal(storySubject("GTA 6 sells 40 million copies").subject, "commercial");
  assert.equal(storySubject("GTA 6 expected to sell more than GTA 5").subject, "commercial");
  assert.equal(storySubject("GTA 6 could sell 40 million in a day").subject, "commercial");
  assert.equal(storySubject("GTA 6 Music Reportedly Cost Between $11 and $16 Million").subject, "commercial");
});
