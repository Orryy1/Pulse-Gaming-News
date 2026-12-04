// 4 Dec 2026: the Iron Man disc Short went out with "collect" spoken before "Disc collectors" in both takes.
import test from "node:test";
import assert from "node:assert/strict";
import { heardAgain } from "../src/qa/narration.ts";

test("a word the line never meant, heard again at the same place in the take before, is confirmed; a different slip is not", () => {
  const before = [{ at: 29, meant: "Disc", heard: "collect. This" }];
  const [x] = heardAgain([{ at: 28, meant: "", heard: "collect." }], before);
  assert.equal(x!.confirmed, true);
  // Elsewhere in the file, or a different word: a mishearing as far as this knows.
  assert.equal(heardAgain([{ at: 40, meant: "", heard: "collect." }], before)[0]!.confirmed, undefined);
  assert.equal(heardAgain([{ at: 28, meant: "", heard: "gather." }], before)[0]!.confirmed, undefined);
  // A word the line did mean is no evidence, nor a short one.
  assert.equal(heardAgain([{ at: 28, meant: "collect", heard: "collect it" }], [{ at: 28, meant: "collect", heard: "collect it" }])[0]!.confirmed, undefined);
  assert.equal(heardAgain([{ at: 5, meant: "", heard: "the" }], [{ at: 5, meant: "", heard: "the" }])[0]!.confirmed, undefined);
  // A name misheard the same way twice is Whisper's, not the voice's.
  assert.equal(heardAgain([{ at: 12, meant: "Persona", heard: "person" }], [{ at: 12, meant: "Persona", heard: "person" }])[0]!.confirmed, undefined);
  assert.deepEqual(heardAgain([], before), []);
});
