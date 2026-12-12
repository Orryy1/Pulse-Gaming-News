// The Short writer is asked for the search tile's words (9 Dec 2026). The schema once said thumb_text was for long
// videos only, so 104 of 121 Shorts in 30 days had no words, missed the designed search tile even with
// SHORT_SEARCH_THUMB_SHARE=1 and showed a raw, often motion-blurred frame instead.
import test from "node:test";
import assert from "node:assert/strict";
import { ScriptSchema } from "../src/editorial/schema.ts";
import { thumbWords } from "../src/shortthumb.ts";
import { EvergreenScriptSchema } from "../src/editorial/evergreen.ts";

const thumbField = () => ScriptSchema.shape.youtube.shape.thumb_text;

test("the writer is asked for thumb words on Shorts, not told they are for long videos only", () => {
  const d = thumbField().description ?? "";
  assert.doesNotMatch(d, /long videos only/i);
  assert.match(d, /Shorts?:/);
  assert.match(d, /search tile/);
});

test("the limits the writer is given are the limits the tile accepts", () => {
  const d = thumbField().description ?? "";
  const words = Number(d.match(/1-(\d+) words/)?.[1]);
  const chars = Number(d.match(/(\d+) characters at most/)?.[1]);
  assert.equal(words, 4);
  assert.equal(chars, 26);
  // At the limits the tile keeps the words; one past either limit it drops them (and the Short shows its first frame).
  assert.equal(thumbWords("ONE TWO THREE FOUR"), "ONE TWO THREE FOUR");
  assert.equal(thumbWords("A".repeat(chars)), "A".repeat(chars));
  assert.equal(thumbWords("ONE TWO THREE FOUR FIVE"), undefined);
  assert.equal(thumbWords("A".repeat(chars + 1)), undefined);
  // Every example in the instruction is one the tile would use.
  for (const ex of d.match(/"([^"]+)"/g) ?? [])
    assert.ok(thumbWords(ex.slice(1, -1)), ex);
});

test("evergreen Shorts (deals, rankings) are asked for the same words", () => {
  const field = EvergreenScriptSchema.shape.youtube.shape.thumb_text;
  assert.ok(field.description?.startsWith(thumbField().description ?? "-"));
  assert.match(field.description ?? "", /never name number one/);
  assert.equal(EvergreenScriptSchema.shape.youtube.safeParse({ title: "t", description: "d", tags: [], thumb_text: "$27.99: BUY OR WAIT?" }).data?.thumb_text, "$27.99: BUY OR WAIT?");
});
