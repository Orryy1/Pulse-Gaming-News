// Source notes on Short cards (src/editorial/shortrules.ts cardNoteProblems). 11 Dec 2026: a platform card read
// "No Switch 2 mention" and failed the picture check three times.
import test from "node:test";
import assert from "node:assert/strict";
import { cardFigureProblems, cardNoteProblems } from "../src/editorial/shortrules.ts";

const beat = (primary: string, secondary?: string, items?: string[]) => ({
  narration: "It's only on PS5, Xbox and PC.",
  visual: { kind: "platforms", primary, secondary, items },
});

test("the 11 Dec platform card is sent back", () => {
  const p = cardNoteProblems([beat("Beta platforms", "No Switch 2 mention", ["PS5", "Xbox Series X|S", "PC"])]);
  assert.equal(p.length, 1);
  assert.match(p[0] ?? "", /No Switch 2 mention/);
  assert.equal(cardFigureProblems([beat("Beta platforms", "No Switch 2 mention")]).length, 1);
});

test("other source notes on cards are sent back", () => {
  assert.equal(cardNoteProblems([beat("Price not mentioned")]).length, 1);
  assert.equal(cardNoteProblems([beat("Launch", "Per the source")]).length, 1);
  assert.equal(cardNoteProblems([beat("Dates", undefined, ["March 2", "According to the article"])]).length, 1);
});

test("ordinary cards pass", () => {
  for (const c of ["Beta platforms", "No Switch 2 beta", "No price yet", "Release: TBA", "PS5, Xbox, PC", "Mentions in chat", "Free to keep until Dec 17", "Open source engine"])
    assert.deepEqual(cardNoteProblems([beat(c)]), [], c);
});
