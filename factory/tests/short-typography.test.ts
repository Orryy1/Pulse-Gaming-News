import assert from "node:assert/strict";
import { test } from "node:test";
import { BANDS, CONTENT_WIDTH, LOW_WIDTH } from "../src/render/layout.ts";
import { STRIP_HEIGHT, STRIP_TOP } from "../src/render/seriesstrip.ts";
import { captionAt, lowerTitleSize, shortCaption, shortTitle } from "../src/render/shortTypography.ts";
import { turnSweep } from "../src/render/motion.ts";

test("a Short's title preserves every word between the series strip and evidence shelf", () => {
  for (const headline of [
    "A New World",
    "Where Did All Those Wii Remotes Go?",
    "Nintendo Rules Out Another Switch 2 Hike, For Now",
    "WWWWWWWWWWWWWWWWWWWWWWWW",
    "One Week. £59.99. Is It Worth It?",
  ]) {
    const plan = shortTitle(headline, "Wii");
    assert.equal(plan.lines.join(" "), headline.toUpperCase());
    assert.ok(plan.top >= STRIP_TOP + STRIP_HEIGHT);
    assert.ok(plan.top + plan.lineHeight * plan.lines.length <= BANDS.shelf[0]);
    assert.ok(plan.lines.length <= 3);
    assert.ok(plan.width <= CONTENT_WIDTH);
    assert.ok(plan.focus >= 0 && plan.focus < plan.lines.length);
  }
});

test("caption words use at most two rows, stay clear of controls and carry the original timing", () => {
  for (const phrase of ["Mouthwashing is", "Forty-five thousand", "Wii Wheel Wednesday", "WWW WWW WWW WWW", "£49.99", "‘Whatever’!"]) {
    const words = phrase.split(" ").map((text, i) => ({ text, start: i, end: i + 1 }));
    const plan = shortCaption(words);
    assert.ok(plan.rows.length <= 2);
    assert.ok(plan.width <= LOW_WIDTH);
    assert.ok(plan.rows.length * plan.lineHeight <= 180);
    assert.deepEqual(plan.rows.flat().map((w) => w.start), words.map((w) => w.start));
  }
});

test("a currency value and decimal points survive caption cleaning", () => {
  const plan = shortCaption([{ text: "“£49.99,”", start: 0, end: 1 }]);
  assert.equal(plan.rows[0]![0]!.text, "£49.99");
});

test("the next page and word take over at speech onset even when timestamp tails overlap", () => {
  const pages = [
    { start: 0, end: 1, words: [{ text: "Two", start: 0, end: 1.08 }] },
    { start: 1, end: 2, words: [{ text: "games", start: 1, end: 1.53 }, { text: "left", start: 1.5, end: 2 }] },
  ];
  assert.equal(captionAt(pages, 0.92)?.active?.text, "TWO");
  assert.equal(captionAt(pages, 1)?.active?.text, "GAMES");
  assert.equal(captionAt(pages, 1.5)?.active?.text, "LEFT");
  assert.equal(captionAt(pages, 2.2), undefined);
});

test("a very wide run of capitals still fits the original 880 px lower-third allowance", () => {
  const title = "W".repeat(27);
  const size = lowerTitleSize(title, 58);
  assert.ok(size > 0 && size * 27 * 0.71 <= 880);
  assert.equal(lowerTitleSize("NEW DATE", 76), 76);
});

test("a lower third stays inside the frame including the two slanted ends and entrance offset", () => {
  const text = "W".repeat(19);
  const size = lowerTitleSize(text, 70);
  const slant = (size * 1.05 + 26) * Math.tan(Math.PI * 7 / 180) / 2;
  assert.ok((1458 / 2048) * size * text.length + 64 + 8 + slant <= CONTENT_WIDTH);
});

test("the picture wipe crosses centre on each planned turn, leaving the opening and the rest clean", () => {
  const turns = [0, 90, 342];
  for (const frame of [0, 24, 83, 97, 270, 360]) assert.equal(turnSweep(turns, frame), undefined);
  for (const frame of [90, 342]) {
    assert.equal(turnSweep(turns, frame), 0.5);
    assert.ok(turnSweep(turns, frame - 3)! < 0.5);
    assert.ok(turnSweep(turns, frame + 3)! > 0.5);
  }
});
