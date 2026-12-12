import { test } from "node:test";
import assert from "node:assert/strict";
import { rebindMisfitsToPeople, sentenceOf } from "../src/qa/retry.ts";
import { pictureForWords } from "../src/render/plan.ts";

// The Minecraft why Short (ep_20261202_5f3f4377), 2-3 Dec 2026: the shot reviewer twice rejected generic Minecraft
// footage under this line, and the retry kept filling it with more footage.
const NARRATION =
  "Minecraft's sale to Microsoft started with its creator's own tweet. The best-selling game of all time started as Markus Persson's own project. After facing criticism, he went on Twitter and asked a corporation to buy that stake.";
const LINE =
  "After facing criticism, he went on Twitter and asked a corporation to buy that stake.";

const photos = () => [
  { kind: "screenshot", file: "a.jpg" },
  {
    kind: "photo",
    file: "person_0.jpg",
    label: "Markus Persson",
    beatIndex: 1,
  },
  { kind: "photo", file: "person_1.jpg", label: "Markus Persson" },
];

test("a rejected 'he' line about a named person gets that person's free photo", () => {
  const images = photos();
  const moved = rebindMisfitsToPeople(images, [{ words: LINE }], NARRATION);
  // The photo not already placed on a line of its own is used first.
  assert.deepEqual(moved, [2]);
  assert.equal((images[2] as { forWords?: string }).forWords, LINE);
  assert.equal((images[1] as { forWords?: string }).forWords, undefined);
});

test("the planner then places that photo on the rejected line", () => {
  const images = photos();
  rebindMisfitsToPeople(images, [{ words: LINE }], NARRATION);
  const words = LINE.split(" ").map((text, i) => ({
    text,
    start: 24 + i * 0.3,
    end: 24.25 + i * 0.3,
  }));
  const at = pictureForWords(
    images.map((i) => ({
      kind: i.kind,
      aspect: 16 / 9,
      forWords: (i as { forWords?: string }).forWords,
    })),
    words,
    { start: 24 * 30, end: 28 * 30 }, // frames at 30 fps
    images.map(() => 0),
  );
  assert.equal(at, 2);
});

test("a surname in the line is enough, without a pronoun", () => {
  const images = photos();
  assert.deepEqual(
    rebindMisfitsToPeople(
      images,
      [{ words: "Persson kept his stake." }],
      "Persson kept his stake.",
    ),
    [2],
  );
});

test("a line about nobody the Short has a photo of moves nothing", () => {
  const images = photos();
  assert.deepEqual(
    rebindMisfitsToPeople(
      images,
      [{ words: "Microsoft bought Mojang for $2.5 billion." }],
      NARRATION,
    ),
    [],
  );
  // A pronoun alone is not enough when the narration never names the person.
  assert.deepEqual(
    rebindMisfitsToPeople(
      photos(),
      [{ words: "He sold it." }],
      "He sold it. Someone bought it.",
    ),
    [],
  );
});

test("a photo already chosen for other words, or a then photo, is never taken; one photo serves one line", () => {
  const images = [
    {
      kind: "photo",
      file: "p0.jpg",
      label: "Markus Persson",
      forWords: "Markus Persson's own project",
    },
    { kind: "photo", file: "p1.jpg", label: "Markus Persson", then: true },
    { kind: "photo", file: "p2.jpg", label: "Markus Persson" },
  ];
  const moved = rebindMisfitsToPeople(
    images,
    [{ words: LINE }, { words: "He handed over the code." }],
    NARRATION,
  );
  assert.deepEqual(moved, [2]);
  assert.equal(images[0]!.forWords, "Markus Persson's own project");
});
test("a photo tied to an entry or line is never borrowed (a ranking's other person)", () => {
  const images = [
    { kind: "photo", file: "p0.jpg", label: "Markus Persson", beatIndex: 1 },
    { kind: "photo", file: "p1.jpg", label: "Jens Bergensten", beatIndex: 3 },
  ];
  assert.deepEqual(
    rebindMisfitsToPeople(images, [{ words: LINE }], NARRATION),
    [],
  );
});

test("a short shot's photo is pointed at its whole sentence", () => {
  const images = photos();
  rebindMisfitsToPeople(images, [{ words: "he went on Twitter" }], NARRATION);
  assert.equal((images[2] as { forWords?: string }).forWords, LINE);
  assert.equal(sentenceOf("he went on Twitter", NARRATION), LINE);
});

test("the person the rejected shot already showed is not offered again for that line", () => {
  const images = photos();
  assert.deepEqual(
    rebindMisfitsToPeople(
      images,
      [{ words: LINE, shownLabel: "Markus Persson" }],
      NARRATION,
    ),
    [],
  );
});
