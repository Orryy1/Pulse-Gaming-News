import { test } from "node:test";
import assert from "node:assert/strict";
import { breakCost, phrasePages } from "../src/render/captionphrases.ts";
import type { Word } from "../src/voice/elevenlabs.ts";

const say = (text: string, step = 0.3): Word[] =>
  text.split(" ").map((w, i) => ({ text: w, start: i * step, end: i * step + step }));
const pages = (text: string, step?: number) => phrasePages(say(text, step)).map((p) => p.words.map((w) => w.text).join(" "));

test("no page ends on a joining word and a name stays whole", () => {
  assert.deepEqual(pages("How was it planned for Grand Theft Auto?").at(-1), "Grand Theft Auto?");
  const out = pages("The best part of Call of Duty is the campaign");
  for (const p of out.slice(0, -1)) assert.ok(!/(^| )(the|of|is)$/i.test(p), `${p} in ${out.join(" / ")}`);
});

test("a name keeps its number and a figure its unit", () => {
  assert.ok(breakCost("Evil", "4") > 0);
  assert.ok(breakCost("40", "percent") > 0);
  assert.equal(breakCost("ends.", "Then", true), 0);
  assert.ok(pages("They finally remade Resident Evil 4").some((p) => p.includes("Evil 4")));
});

test("the plain pager's limits hold and every word appears once in order", () => {
  const text = "Every player's progress counts toward one shared total, and the prize is new artwork. Go now.";
  const out = phrasePages(say(text));
  assert.equal(out.flatMap((p) => p.words.map((w) => w.text)).join(" "), text);
  for (const p of out) {
    assert.ok(p.words.length <= 3);
    if (p.words.length > 1) assert.ok(p.words.map((w) => w.text).join(" ").length <= 22);
  }
});

test("pages end at punctuation and pauses and are held until the next one", () => {
  const w = say("Wait for it now");
  w[2] = { text: "it", start: 2, end: 2.3 };
  w[3] = { text: "now", start: 2.3, end: 2.6 };
  const out = phrasePages(w);
  assert.equal(out[0]!.words.at(-1)!.text, "for");
  const close = phrasePages(say("Stop here. Then go"));
  assert.equal(close[0]!.end, close[1]!.start);
  assert.deepEqual(phrasePages([]), []);
});

test("a short opener does not flash up alone, and the pronoun I is no numeral", () => {
  const first = phrasePages(say("Still, it works.", 0.2))[0]!;
  assert.ok(first.end - first.start >= 0.33, JSON.stringify(first));
  assert.equal(breakCost("Yesterday", "I"), 0);
  assert.equal(breakCost("Yesterday", "I'm"), 0);
  assert.ok(breakCost("Fantasy", "VII.") > 0);
});
