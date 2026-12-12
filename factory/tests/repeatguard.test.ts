import { test } from "node:test";
import assert from "node:assert/strict";
import { repeatGuardArm, repeats } from "../src/editorial/humanise/repeats.ts";
import {
  humaniseSegments,
  humaniseShort,
  humaniseShortProblems,
} from "../src/editorial/humanise/humanise.ts";
import { goodScript } from "./helpers.ts";

const ctx = (guard?: "count" | "note", fix = true) => ({
  fix,
  format: "short" as const,
  ...(guard ? { guard } : {}),
});

test("off by default: no guard, no findings and nothing changes", () => {
  const segs = [
    "Blue Shift came out in 2001.",
    "Blue Shift came out in 2001. It was made by Gearbox.",
  ];
  const r = repeats(segs, ctx());
  assert.deepEqual(r.findings, []);
  assert.equal(r.segments, segs);
  const h = humaniseSegments(segs, { mode: "fix", format: "short" });
  assert.equal(h.before.counts["repetition.sentence"], 0);
});

test("a sentence said twice is dropped on both arms when its line keeps another sentence", () => {
  const segs = [
    "Blue Shift came out on PC in 2001.",
    "Blue Shift came out on PC in 2001. It was made by Gearbox, the Opposing Force studio.",
    "You play a guard.",
    "Barney finally gets his day.",
  ];
  for (const guard of ["count", "note"] as const) {
    const r = repeats(segs, ctx(guard));
    assert.equal(
      r.findings.filter((f) => f.rule === "repetition.sentence").length,
      1,
    );
    assert.equal(r.segments[0], segs[0]);
    assert.equal(
      r.segments[1],
      "It was made by Gearbox, the Opposing Force studio.",
    );
    assert.equal(r.findings[0]!.note, undefined);
  }
});

test("a repeated sentence that is a whole line goes to the writer instead; the loop echoing the hook is exempt", () => {
  const segs = [
    "Twin Peaks is back.",
    "Twin Peaks is back.",
    "The take.",
    "Twin Peaks is back.",
  ];
  const r = repeats(segs, ctx("count"));
  assert.deepEqual(r.segments, segs);
  const s = r.findings.filter((f) => f.rule === "repetition.sentence");
  assert.equal(s.length, 1);
  assert.ok(s.every((f) => f.note?.includes("said twice")));
});

test("check mode counts a repeated sentence but changes nothing", () => {
  const segs = [
    "One two three four.",
    "One two three four. Five six seven eight.",
    "x",
    "y",
  ];
  const r = repeats(segs, ctx("note", false));
  assert.deepEqual(r.segments, segs);
  assert.equal(r.findings.length >= 1, true);
});

test("a three-word phrase said again carries a note on the guard's arm only", () => {
  const segs = [
    "Minecraft is the best-selling video game ever made.",
    "Mojang built it in a garage.",
    "And yes, it is still the best-selling video game anyone has shipped.",
    "Not bad for blocks.",
  ];
  const a = repeats(segs, ctx("count")).findings.filter(
    (f) => f.rule === "repetition.phrase",
  );
  const b = repeats(segs, ctx("note")).findings.filter(
    (f) => f.rule === "repetition.phrase",
  );
  assert.equal(a.length, 1);
  assert.equal(a[0]!.note, undefined);
  assert.equal(b.length, 1);
  assert.match(b[0]!.note!, /says again/);
});

test("a repeated game title is a name, left to the naming rule", () => {
  const segs = [
    "Persona 4 Golden came out in 2012.",
    "Persona 4 Golden wins the list.",
  ];
  const r = repeats(segs, ctx("note"));
  assert.equal(
    r.findings.filter((f) => f.rule === "repetition.phrase").length,
    0,
  );
});

test("one name said three times in a Short is counted, not in a long video", () => {
  const segs = [
    "GTA 5 sold 11 million copies without PC players.",
    "A PC couldn't play it at all.",
    "Leaving out PC sounds like money left on the table.",
    "Still no PC copy.",
  ];
  const r = repeats(segs, ctx("note"));
  const n = r.findings.filter((f) => f.rule === "repetition.name");
  assert.equal(n.length, 1);
  assert.match(n[0]!.text, /"PC" 4 times/);
  assert.match(n[0]!.note!, /said 4 times/);
  const long = repeats(segs, { ...ctx("note"), format: "long" });
  assert.equal(
    long.findings.filter((f) => f.rule === "repetition.name").length,
    0,
  );
});

test("quoted words are never edited or counted as a repeat", () => {
  const segs = [
    'He said "gaming is no longer a niche hobby" on stage.',
    'Then again: "gaming is no longer a niche hobby" was the line.',
    "x",
    "y",
  ];
  const r = repeats(segs, ctx("note"));
  assert.equal(
    r.findings.filter((f) => f.rule === "repetition.phrase").length,
    0,
  );
  assert.deepEqual(r.segments, segs);
});

test("the arm split is stable, off at 0 and all on at 1", () => {
  assert.equal(repeatGuardArm("ep_1", 0), undefined);
  assert.equal(repeatGuardArm("ep_1", Number.NaN), undefined);
  assert.equal(repeatGuardArm("ep_1", 1), "note");
  assert.equal(repeatGuardArm("ep_x", 0.5), repeatGuardArm("ep_x", 0.5));
  const arms = Array.from({ length: 400 }, (_, i) =>
    repeatGuardArm(`ep_${i}`, 0.5),
  );
  const notes = arms.filter((a) => a === "note").length;
  assert.ok(notes > 150 && notes < 250, `note arm ${notes}/400`);
});

test("on a Short, the repeated sentence goes and the fact guard still passes", () => {
  const s = goodScript({
    hook: "Starfield's second expansion is late.",
    beats: [
      {
        narration:
          "Starfield's second expansion is late. Bethesda confirmed the move on Xbox Wire this morning.",
        visual: { kind: "date", primary: "Early 2027", secondary: "" },
      },
      {
        narration: "It was due this December.",
        visual: { kind: "stat", primary: "3+ months", secondary: "" },
      },
    ],
  });
  const off = humaniseShort(s, { mode: "fix" });
  assert.match(
    off.script.beats[0]!.narration,
    /^Starfield's second expansion is late\./,
  );
  const on = humaniseShort(s, { mode: "fix", repeatGuard: "count" });
  assert.equal(on.result.before.counts["repetition.sentence"], 1);
  assert.equal(
    on.script.beats[0]!.narration,
    "Bethesda confirmed the move on Xbox Wire this morning.",
  );
  assert.deepEqual(
    humaniseShortProblems(s, on.script, on.result.removedFigures),
    [],
  );
});

test("different quotations in two lines are never read as one sentence", () => {
  const segs = [
    "Hook line here.",
    'Valve said "we are finished with it" about the next game. More words here now.',
    'Valve said "a totally different thing" about the next game. Another line follows.',
    "Loop.",
  ];
  const r = repeats(segs, ctx("note"));
  assert.deepEqual(r.segments, segs);
  assert.equal(r.findings.filter((f) => f.rule === "repetition.sentence").length, 0);
  assert.ok(r.findings.every((f) => !/[]/.test(`${f.text}${f.note ?? ""}`)));
});

test("a line that repeats an earlier line whole keeps one sentence and the fact guard passes", () => {
  const s = goodScript({
    hook: "Starfield's expansion is late.",
    beats: [
      {
        narration: "The price is sixty dollars now. It ships in March this year.",
        visual: { kind: "stat", primary: "$60", secondary: "" },
      },
      {
        narration: "The price is sixty dollars now. It ships in March this year.",
        visual: { kind: "date", primary: "March", secondary: "" },
      },
    ],
  });
  const on = humaniseShort(s, { mode: "fix", repeatGuard: "count" });
  assert.equal(on.result.before.counts["repetition.sentence"], 2);
  assert.ok(on.script.beats[1]!.narration.trim().length > 0);
  assert.deepEqual(humaniseShortProblems(s, on.script, on.result.removedFigures), []);
  // The copy left in place goes to the writer as a note.
  assert.ok(on.result.after.notes.some((n) => /said twice/.test(n)));
});

test("the loop line echoing the hook is not a repeat", () => {
  const segs = ["The Scooter Brothers are back in GTA 6.", "Beat one is here.", "The take.", "And the Scooter Brothers are back in GTA 6."];
  const r = repeats(segs, ctx("note"));
  assert.equal(r.findings.filter((f) => f.rule !== "repetition.name").length, 0);
});

test("a drop keeps the rest of the line as written", () => {
  const segs = ["Blue Shift came out in 2001 on PC.", "it was quiet.  Blue Shift came out in 2001 on PC. Then more.", "x", "y"];
  const r = repeats(segs, ctx("count"));
  assert.equal(r.segments[1], "it was quiet.  Then more.");
});
