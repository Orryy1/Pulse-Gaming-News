import { test } from "node:test";
import assert from "node:assert/strict";
import { checkNarration, countsAgainst, faultsFirst, heardAgain, joinFigures, LOST_RELISTENS, lostRun, narrationSummary, relistenUnscripted, tokens, wordFaults } from "../src/qa/narration.ts";
import { earlierFaults } from "../src/narratorwait.ts";
import { testDb } from "./helpers.ts";

const say = (text: string, from = 0, step = 0.35) =>
  text.split(" ").map((t, i) => ({
    text: t,
    start: from + i * step,
    end: from + i * step + 0.3,
  }));

test("formatting is not a fault: figures, Roman numerals, compounds and hyphens", () => {
  const meant = say(
    "In nineteen ninety-seven Rockstar made GTA 5 feel like a touch-screen dream for fifty-nine dollars ninety-nine with eight thousand forty-nine reviews and a three-lead story",
  );
  const heard = say(
    "In 1997 rock star made GTA V feel like a touch screen dream for $59 .99 with 8 ,049 reviews and a three lead story",
  );
  const c = checkNarration(meant, heard);
  assert.deepEqual(c.issues, []);
  assert.equal(c.ok, true);
});

test("the GTA ranking's real faults are caught", () => {
  const meant = say(
    "The back half's tone wanders. The controls are pure PS2 and the Definitive Edition sits low. Then GTA 5 then San Andreas. Fans will argue.",
  );
  const heard = say(
    "The back half's tone wanders. The Contrapurps 2 and the Definitive Edition sits low. Then GTA then Sayus. We'll argue.",
  );
  const c = checkNarration(meant, heard);
  assert.equal(c.ok, false);
  const said = c.issues.map((x) => `${x.meant} > ${x.heard}`);
  assert.ok(
    said.some((x) => /controls are pure PS2/.test(x)),
    said.join(" | "),
  );
  assert.ok(
    said.some((x) => /San Andreas/.test(x) && /Sayus/.test(x)),
    said.join(" | "),
  );
  assert.ok(
    said.some((x) => /^5/.test(x)),
    said.join(" | "),
  );
  assert.ok(
    said.some((x) => /Fans will/.test(x)),
    said.join(" | "),
  );
});

test("one misheard word is Whisper's slip, not the voice's", () => {
  const c = checkNarration(
    say("his name is Huang Lee and he plants a seed"),
    say("his name is Huang Li and he plants a seat"),
  );
  assert.equal(c.ok, true);
});

test("timings that drift away from the audio fail the check", () => {
  const words = Array.from({ length: 600 }, (_, i) => `word${i % 50}`).join(
    " ",
  );
  const meant = say(words, 0, 0.5);
  // The audio runs steadily ahead of the timings: a second by the end.
  const heard = meant.map((w, i) => ({
    ...w,
    start: w.start - (i / meant.length) * 1.05,
  }));
  const c = checkNarration(meant, heard);
  assert.ok(c.drift > 0.6, `drift ${c.drift}`);
  assert.equal(c.ok, false);
  const steady = checkNarration(
    meant,
    meant.map((w) => ({ ...w, start: w.start - 0.05 })),
  );
  assert.equal(steady.ok, true);
});

test("an ordinal read aloud is no fault, but a different ordinal is", () => {
  const ok = checkNarration(
    say("the 2nd patch and the 6th and 7th expansions on March 14 and 29th"),
    say(
      "the second patch and the sixth and seventh expansions on March fourteenth and twenty ninth",
    ),
    99,
  );
  assert.deepEqual(ok.issues, []);
  const bad = checkNarration(
    say("the 2nd patch landed well"),
    say("the third patch landed well"),
    99,
  );
  assert.equal(bad.issues.length, 1);
});

test("tokens and split figures", () => {
  assert.deepEqual(tokens("1997,"), ["nineteen", "ninety", "seven"]);
  assert.deepEqual(tokens("V,"), ["five"]);
  assert.deepEqual(tokens("I"), ["i"]);
  assert.deepEqual(tokens("29th"), ["twenty", "nine"]);
  assert.deepEqual(
    joinFigures(say("8 ,049 reviews")).map((w) => w.text),
    ["8,049", "reviews"],
  );
});

test("a changed figure, status word or platform is never forgiven as a mishearing (audit, 24 Oct 2026)", () => {
  const bad = (meant: string, heard: string) =>
    assert.equal(
      checkNarration(say(meant), say(heard)).ok,
      false,
      `${meant} > ${heard}`,
    );
  bad(
    "It costs fifteen dollars on Steam today",
    "It costs fifty dollars on Steam today",
  );
  bad(
    "The sequel is confirmed for next year",
    "The sequel is cancelled for next year",
  );
  bad("It launches on PlayStation first", "It launches on Xbox first");
  bad("GTA 6 arrives in November", "GTA 5 arrives in November");
  bad("The studio is not making a sequel", "The studio is now making a sequel");
  // Ordinary mishearings still pass.
  assert.equal(
    checkNarration(
      say("he plants a seed in the garden"),
      say("he plants a seat in the garden"),
    ).ok,
    true,
  );
});

test("a half-second gap where the script has no punctuation is reported as a mid-sentence pause", async () => {
  const { midSentencePauses } = await import("../src/qa/narration.ts");
  const meant = [
    { text: "Modern", start: 0 },
    { text: "Warfare", start: 0.45 },
    { text: "4's", start: 0.9 },
    { text: "first", start: 1.2 },
    { text: "DLC.", start: 1.5 },
    { text: "He's", start: 2.6 },
    { text: "Kyle", start: 2.9 },
  ];
  const heard = [
    { text: "Modern", start: 0, end: 0.42 },
    { text: "Warfare,", start: 0.44, end: 0.88 },
    { text: "4's", start: 1.4, end: 1.7 },
    { text: "first", start: 1.72, end: 2.0 },
    { text: "DLC.", start: 2.02, end: 2.6 },
    { text: "He's", start: 3.2, end: 3.4 },
    { text: "Kyle", start: 3.42, end: 3.6 },
  ];
  const pauses = midSentencePauses(meant, heard);
  assert.equal(
    pauses.length,
    1,
    "the pause after 'DLC.' is a sentence end and is fine",
  );
  assert.equal(pauses[0]!.before, "Warfare");
  assert.equal(pauses[0]!.after, "4's");
  assert.ok(pauses[0]!.seconds >= 0.5);
});

test("a word shuffled either side of a figure, or a figure-only gap, is not a narration fault", async () => {
  const { dropShuffles } = await import("../src/qa/narration.ts");
  const shuffles = [
    { at: 8.1, meant: "million", heard: "" },
    { at: 7.96, meant: "", heard: "million" },
    { at: 13.4, meant: "", heard: "$1" },
    { at: 14.3, meant: "dollars.", heard: "" },
  ];
  assert.deepEqual(dropShuffles(shuffles), []);
  const real = [{ at: 25.4, meant: "Kan Gao's", heard: "Congos" }];
  assert.deepEqual(dropShuffles(real), real);
});

test("'a hundred' for 100 and '30fps' for '30 fps' are not narration faults (QA notes, 26 Oct 2026)", () => {
  assert.ok(
    checkNarration(say("over 100 players"), say("over a hundred players")).ok,
  );
  assert.ok(checkNarration(say("runs at 30 fps"), say("runs at 30fps")).ok);
  assert.deepEqual(tokens("4GB"), ["four", "gigabytes"]);
  assert.deepEqual(tokens("21st"), ["twenty", "one"]);
  // A changed figure is still a fault.
  assert.equal(
    checkNarration(say("over 100 players"), say("over a thousand players")).ok,
    false,
  );
});

test("a figure's or a Roman numeral's possessive is the same word however Whisper writes it", () => {
  assert.deepEqual(tokens("64's"), ["sixty", "fours"]);
  assert.deepEqual(tokens("sixty-four's"), ["sixty", "fours"]);
  assert.deepEqual(tokens("V's"), ["fives"]);
  assert.deepEqual(tokens("five's"), ["fives"]);
  assert.deepEqual(tokens("VI’s,"), tokens("six's"));
  // The written year still goes through the voice's own reading.
  assert.deepEqual(tokens("2018's"), tokens("twenty eighteen's"));
  assert.deepEqual(tokens("Vs"), ["vs"]);
  // The two real false alarms (2 and 3 Nov 2026).
  assert.deepEqual(
    checkNarration(
      say("Super Mario sixty-four's backflips feel great"),
      say("Super Mario 64's backflips feel great"),
    ).issues,
    [],
  );
  assert.deepEqual(
    checkNarration(
      say("Street Fighter five's V-Gauge gives you options"),
      say("Street Fighter V's V-Gauge gives you options"),
    ).issues,
    [],
  );
  assert.deepEqual(
    checkNarration(
      say("Street Fighter five's V-Gauge gives you options"),
      say("Street Fighter V's V gauge gives you options"),
    ).issues,
    [],
  );
});

test("a wrong number in a possessive is still a fault", () => {
  assert.equal(
    checkNarration(
      say("Super Mario sixty-four's backflips feel great"),
      say("Super Mario 65's backflips feel great"),
    ).ok,
    false,
  );
  assert.equal(
    checkNarration(
      say("Street Fighter five's V-Gauge gives you options"),
      say("Street Fighter four's V-Gauge gives you options"),
    ).ok,
    false,
  );
});

test("US and UK spellings of one word are the same word to the narration check", async () => {
  const { usUk } = await import("../src/qa/narration.ts");
  const pairs: Array<[string, string]> = [
    ["rumored", "rumoured"],
    ["realize", "realise"],
    ["center", "centre"],
    ["traveled", "travelled"],
    ["favorite", "favourite"],
    ["analyze", "analyse"],
  ];
  for (const [a, b] of pairs) assert.equal(usUk(a), usUk(b), `${a}/${b}`);
  assert.notEqual(usUk("rumored"), usUk("rumor"));
});

test("a figure and its word, split or hyphenated anywhere, are the same to the narration check", async () => {
  const { spellDigits, checkNarration } = await import("../src/qa/narration.ts");
  assert.equal(spellDigits("gtasix's"), spellDigits("gta6's"));
  assert.equal(spellDigits("line-up"), spellDigits("lineup"));
  assert.notEqual(spellDigits("gtasix"), spellDigits("gta7"));
  const w = (text: string, start: number) => ({ text, start, end: start + 0.3 });
  const meant = [w("GTA", 0), w("six's", 0.4), w("rumored", 0.8), w("lineup", 1.2)];
  const heard = [w("GT", 0), w("A6's", 0.4), w("rumoured", 0.8), w("line", 1.2), w("-up", 1.4)];
  const c = checkNarration(meant, heard);
  assert.deepEqual(c.issues, []);
});

test("Whisper's own spelling of the same sounds is no voice fault: Mount Kalaga written as Mt. Calaga (20 Nov)", async () => {
  const { soundKey } = await import("../src/qa/narration.ts");
  assert.equal(soundKey(["mount", "kalaga"]), soundKey(["mt", "calaga"]));
  assert.equal(soundKey(["kronos"]), soundKey(["cronos"]));
  assert.notEqual(soundKey(["kalaga"]), soundKey(["kaluga"]));
  assert.notEqual(soundKey(["city"]), soundKey(["kity"]));
});

// Cyberpunk 2077 documentary, 25 Nov 2026: three false alarms that cost a second voicing of a 35-minute film.
test("money with a scale word is one figure, as the voice reads it", () => {
  const c = checkNarration(
    say("sales of one point eight five billion dollars in a year"),
    say("sales of $1.85 billion in a year"),
  );
  assert.equal(c.ok, true, JSON.stringify(c.issues));
  // A plain price is still a price, and a changed figure is still a fault.
  assert.equal(
    checkNarration(say("it costs one dollar eighty-five"), say("it costs $1.85")).ok,
    true,
  );
  assert.equal(
    checkNarration(
      say("sales of one point eight five billion dollars in a year"),
      say("sales of $1.95 billion in a year"),
    ).ok,
    false,
  );
});

test("initials written with full stops match the letters heard", () => {
  const c = checkNarration(
    say("the A. V. Club gave it a pass"),
    say("the AV Club gave it a pass"),
  );
  assert.equal(c.ok, true, JSON.stringify(c.issues));
});

test("PCGamesN is respelt for the voice and still matches", async () => {
  const { speakable } = await import("../src/voice/speakable.ts");
  assert.match(speakable("PCGamesN said so"), /PC Games N said so/);
  assert.equal(
    checkNarration(say("PC Games N said so"), say("PCGamesN said so")).ok,
    true,
  );
});

test("captions show PCGamesN as written after the respelling", async () => {
  const { speakable } = await import("../src/voice/speakable.ts");
  const { displayWords } = await import("../src/render/timeline.ts");
  assert.ok(typeof displayWords === "function");
  const words = say(speakable("PCGamesN said so"));
  assert.equal(
    displayWords(words).map((w: { text: string }) => w.text).join(" "),
    "PCGamesN said so",
  );
});

test("a trillion figure is not joined, so its old unit pardon still holds", () => {
  assert.equal(
    checkNarration(say("about five trillion dollars here"), say("about $5 trillion here")).ok,
    true,
  );
});

test("dotted letters Whisper starts with a full stop go back onto the capital before them", () => {
  // Cyberpunk 2077 documentary, 26 Nov 2026: "AV." heard as "A .V." was logged as a voice fault. ".NET" stays as it was.
  for (const [meant, heard] of [
    ["the AV. Club gave it a pass", "the A .V. Club gave it a pass"],
    ["the A. V. Club gave it a pass", "the A .V. Club gave it a pass"],
    ["built on .NET today", "built on .NET today"],
  ] as const) {
    const c = checkNarration(say(meant), say(heard));
    assert.equal(c.ok, true, `${heard}: ${JSON.stringify(c.issues)}`);
  }
  assert.deepEqual(
    joinFigures(say("A .V. Club")).map((w) => w.text),
    ["A.V.", "Club"],
  );
  // Only after a lone capital: "the" + ".V." is not glued into one word.
  assert.deepEqual(
    joinFigures(say("the .V. Club")).map((w) => w.text),
    ["the", ".V.", "Club"],
  );
  // A real slip next to the glued word is still caught: a dropped word is a fault.
  assert.equal(
    checkNarration(say("the AV. Club gave it a pass"), say("the A .V. gave it a pass")).ok,
    false,
  );
});

test("words heard past the end are Whisper's own; a line heard twice in its own seconds is real", async () => {
  const script = say("the clearest sign of where the time finally ran out on PS3");
  const end = 12 * 0.35;
  const heard = (text: string, at: number, step: number) => [...script, ...say(text, at, step)];
  // The Gran Turismo 5 Short, 3 Dec 2026: eight words in the last fifth of a second.
  const ghost = checkNarration(script, heard("The bad news is that the Devices of", end - 0.2, 0.02));
  assert.equal(ghost.ok, false);
  let listens = 0;
  const none = async () => (listens++, []);
  assert.equal((await relistenUnscripted(ghost, end, none)).ok, true);
  assert.equal(listens, 0);
  // Room for it, but its own seconds do not say it.
  const thanks = checkNarration(script, heard("Thank you for watching.", end, 0.25));
  const tailOnly = async () => say("ran out on PS3");
  assert.equal((await relistenUnscripted(thanks, end + 1.2, tailOnly)).ok, true);
  // Nothing heard at all is an ear that failed, not a clean take.
  assert.equal((await relistenUnscripted(thanks, end + 1.2, none)).ok, false);
  // Heard again at the end: still a fault, but silence says the same words twice, so it never stops a video.
  const again = await relistenUnscripted(thanks, end + 1.2, async () => say("out on PS3 thank you for watching"));
  assert.equal(again.ok, false);
  assert.equal(again.issues[0]!.confirmed, undefined);
  // In the middle: never dropped, and confirmed when heard again.
  const long = say("one clear sign of where the time ran out on PS3 and here is a lot more of the script to come after it");
  const inserted = checkNarration(long, [...long.slice(0, 5), ...say("every player I knew left", 1.75, 0.02), ...long.slice(5)]);
  assert.equal(inserted.issues.length, 1);
  const mid = await relistenUnscripted(inserted, 20, async () => say("sign of every player I knew left where"));
  assert.equal(mid.issues[0]!.confirmed, true);
  const kept = await relistenUnscripted(inserted, 20, async () => say("sign of where the time"));
  assert.equal(kept.ok, false);
  assert.equal(kept.issues[0]!.confirmed, undefined);
  // The listen failed: as it was.
  const failed = await relistenUnscripted(thanks, end + 1.2, async () => { throw new Error("no ear"); });
  assert.equal(failed.ok, false);
  assert.equal(failed.issues[0]!.confirmed, undefined);
  // A dropped line is not unscripted speech and stays a fault.
  const dropped = checkNarration(script, script.slice(0, 6));
  assert.equal((await relistenUnscripted(dropped, end, none)).ok, false);
});

test("'2077V' heard for 'twenty seventy-seven V' is not a narration fault (Cyberpunk Short, 9 Dec 2026)", () => {
  assert.ok(checkNarration(say("as twenty seventy-seven V you"), say("as 2077V you")).ok);
  assert.ok(checkNarration(say("as twenty seventy-seven V's car"), say("as 2077V's car")).ok);
  // Resolutions and 2K titles keep their own readings.
  assert.ok(checkNarration(say("streams at ten-eighty P on Switch"), say("streams at 1080P on Switch")).ok);
  assert.ok(checkNarration(say("NBA 2K 25 is out"), say("NBA 2K25 is out")).ok);
  assert.deepEqual(tokens("vs"), ["vs"]);
  // A different letter or figure is still a fault.
  assert.equal(checkNarration(say("as twenty seventy-seven V you"), say("as 2076V you")).ok, false);
});

test("'Final Fantasy 10' heard as 'Final Fantasy X' and 'Link two' as 'Linked to' are not faults (FF ranking, 10 Dec 2026)", () => {
  assert.ok(checkNarration(say("the answer is Final Fantasy 10, with a new system"), say("the answer is Final Fantasy X, with a new system")).ok);
  assert.ok(checkNarration(say("Link two in paired slots and you can build combos"), say("Linked to in paired slots and you can build combos")).ok);
  // A changed figure or a dropped number is still a fault.
  assert.ok(!checkNarration(say("the answer is Final Fantasy 10, with a new system"), say("the answer is Final Fantasy 9, with a new system")).ok);
  assert.ok(!checkNarration(say("Link two in paired slots and you can build combos"), say("Link three in paired slots and you can build combos")).ok);
  assert.ok(!checkNarration(say("you get two in paired slots and you can build combos"), say("you get in paired slots and you can build combos")).ok);
  // A garbled name beside the pair is still judged on its own; a second misheard word beside "X" is forgiven as before.
  assert.ok(!checkNarration(say("you race two Mario Kart tracks today"), say("you race to Marry Cart tracks today")).ok);
  assert.ok(checkNarration(say("in Final Fantasy 10, Tidus leads the party"), say("in Final Fantasy X, Titus leads the party")).ok);
  assert.ok(checkNarration(say("the Switch 2 is out"), say("the Switch to is out")).ok);
});

// 11 Dec 2026: the Ace Combat ranking, every take.
test("a figure's possessive heard as the bare figure is how Whisper writes it, not a slip", () => {
  assert.ok(checkNarration(say("Does Ace Combat seven's Stonehenge return"), say("Does Ace Combat 7 Stonehenge return")).ok);
  assert.ok(checkNarration(say("Does Ace Combat seven's Stonehenge return"), say("Does Ace Combat 7's Stonehenge return")).ok);
  // The figure still has to match, and a plural with no 's in the script is not a possessive.
  assert.equal(checkNarration(say("Does Ace Combat seven's Stonehenge return"), say("Does Ace Combat 8 Stonehenge return")).ok, false);
  assert.equal(checkNarration(say("it sold in the tens of thousands"), say("it sold in the ten of thousands")).ok, false);
});

test("what a long video may not go out with: words lost in the same place twice, or added and heard again", () => {
  const at = 10;
  const before = [
    { at: at - 1, meant: "21 missions." },
    { at: at + 1, meant: "YF-22." },
    { at, meant: "Masanori Kato" },
  ];
  const faults = wordFaults(
    [
      { at, meant: "21 missions.", heard: "" },
      { at, meant: "YF-22. Famitsu,", heard: "F -A -Mitsu," },
      { at, meant: "Masanori Kato", heard: "Masa Nori Cato" },
      { at: 40, meant: "argue", heard: "" },
      { at, meant: "", heard: "In Ace Combat", confirmed: true },
      { at, meant: "", heard: "really quite" },
      { at, meant: "", heard: "In Ace Combat", unheard: true },
      { at, meant: "", heard: "7." },
      { at, meant: "", heard: "8", confirmed: true },
    ],
    before,
  );
  assert.deepEqual(faults.map((x) => x.heard || x.meant), ["21 missions.", "F -A -Mitsu,", "In Ace Combat"]);
  // Ten minutes in, a whole re-voice has moved it by seconds: still the same place. A different loss there is not.
  assert.equal(wordFaults([{ at: 600, meant: "21 missions.", heard: "" }], [{ at: 608, meant: "21 missions." }]).length, 1);
  assert.equal(wordFaults([{ at: 600, meant: "21 missions.", heard: "" }], [{ at: 600, meant: "the missions." }]).length, 0);
  // Lost once only, with nothing there the check before: a note, not a stop.
  assert.deepEqual(wordFaults([{ at, meant: "21 missions.", heard: "" }], []), []);
  // A lone figure heard twice in the same place is still Whisper's, not the same slip come back.
  assert.equal(heardAgain([{ at, meant: "", heard: "8." }], [{ at, meant: "", heard: "8." }], 100)[0]!.confirmed, undefined);
});

test("words a second listen does not hear again are marked so", async () => {
  const long = say("one clear sign of where the time ran out on PS3 and here is a lot more of the script to come after it");
  const inserted = checkNarration(long, [...long.slice(0, 5), ...say("every player I knew left", 1.75, 0.02), ...long.slice(5)]);
  const kept = await relistenUnscripted(inserted, 20, async () => say("sign of where the time"));
  assert.equal(kept.issues[0]!.unheard, true);
  assert.deepEqual(wordFaults(kept.issues, []), []);
  const mid = await relistenUnscripted(inserted, 20, async () => say("sign of every player I knew left where"));
  assert.equal(mid.issues[0]!.unheard, undefined);
  assert.equal(wordFaults(mid.issues, []).length, 1);
});

test("'04' said as 'oh four' is the script's '04', however Whisper writes it (Ace Combat ranking, 11 Dec 2026)", () => {
  assert.deepEqual(tokens("04"), ["zero", "four"]);
  assert.deepEqual(tokens("O4,"), ["zero", "four"]);
  assert.deepEqual(tokens("0"), ["zero"]);
  assert.deepEqual(tokens("2.04"), ["two", "point", "zero", "four"]);
  const script = say("The placing I'm least sure of is 04 at number two, because Stonehenge nearly took the top spot");
  for (const heard of ["is 0 -4 at", "is O4 at", "is 04 at", "is oh four at", "is 4 at"]) {
    const check = checkNarration(script, say(`The placing I'm least sure of ${heard} number 2, because Stonehenge nearly took the top spot`));
    assert.equal(check.ok, true, heard);
    assert.deepEqual(check.issues, [], heard);
  }
  // The figure still has to match.
  assert.equal(checkNarration(script, say("The placing I'm least sure of is 0 -5 at number 2, because Stonehenge nearly took the top spot")).ok, false);
  assert.equal(checkNarration(say("is 05 at number two"), say("is 4 at number two")).ok, false);
});

test("a lone figure Whisper adds fails nothing once a second listen does not hear it; a doubled figure still fails", async () => {
  const script = say("The series spent the next 20 years proving its stories were worth keeping and a lot more after that");
  const seconds = script.at(-1)!.end! + 10;
  const clip = (words: typeof script) => async (from: number, to: number) =>
    words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }));
  const breath = [...script.slice(0, 4), { text: "0", start: 1.3, end: 1.35 }, ...script.slice(4)];
  const check = checkNarration(script, breath);
  assert.equal(check.ok, false);
  const clean = await relistenUnscripted(check, seconds, clip(script), undefined, script);
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.issues.map((x) => [x.heard, x.unheard]), [["0", true]]);
  assert.equal(countsAgainst(clean.issues[0]!), false);
  // "the next 20 20 years", heard again: a fault (voiced again), never confirmed (a stop): a figure is Whisper's to repeat.
  const doubled = [...script.slice(0, 6), { text: "20", start: 2.2, end: 2.3 }, ...script.slice(6)];
  const twice = await relistenUnscripted(checkNarration(script, doubled), seconds, clip(doubled), undefined, script);
  assert.equal(twice.ok, false);
  assert.equal(twice.issues[0]!.confirmed, undefined);
  assert.equal(twice.issues[0]!.unheard, undefined);
  // A word is still a fault.
  assert.equal(checkNarration(script, [...script.slice(0, 4), { text: "even", start: 1.3, end: 1.5 }, ...script.slice(4)]).ok, false);
});

test("a word or two heard again is confirmed only as heardAgain would confirm it", async () => {
  const script = say("and here is how the whole long story of the series finally comes to an end tonight for all of us");
  const clip = (words: typeof script) => async (from: number, to: number) =>
    words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }));
  const end = script.at(-1)!.end!;
  // The last seconds: Whisper writes "Thank you." over silence on the clip too. Still a fault, never a stop.
  const thanks = [...script, ...say("Thank you.", end + 0.3)];
  const tail = await relistenUnscripted(checkNarration(script, thanks), end + 1.5, clip(thanks), undefined, script);
  assert.equal(tail.ok, false);
  assert.equal(tail.issues[0]!.confirmed, undefined);
  assert.deepEqual(wordFaults(tail.issues, []), []);
  // A laugh the voice acted, mid-file, and a word under four letters: heard again, never confirmed.
  for (const text of ["Haha.", "but"]) {
    const added = [...script.slice(0, 5), { text, start: 1.6, end: 1.7 }, ...script.slice(5)];
    const r = await relistenUnscripted(checkNarration(script, added), end + 30, clip(added), undefined, script);
    assert.equal(r.ok, false, text);
    assert.equal(r.issues[0]!.confirmed, undefined, text);
  }
  // A real word mid-file, heard again with the clip's clock 0.8 s off the script's: confirmed.
  const added = [...script.slice(0, 5), { text: "tragic", start: 1.6, end: 1.7 }, ...script.slice(5)];
  const late = added.map((w) => ({ ...w, start: w.start + 0.8, end: w.end! + 0.8 }));
  const check = checkNarration(script, late);
  const r = await relistenUnscripted(check, end + 30, clip(late), undefined, script);
  assert.equal(r.issues.find((x) => x.heard === "tragic")?.confirmed, true);
  // Said once, with the same 0.8 s offset: not heard again.
  const once = script.map((w) => ({ ...w, start: w.start + 0.8, end: w.end! + 0.8 }));
  const ghost = [...once.slice(0, 5), { text: "tragic", start: 2.4, end: 2.5 }, ...once.slice(5)];
  const g = await relistenUnscripted(checkNarration(script, ghost), end + 30, clip(once), undefined, script);
  assert.equal(g.issues.find((x) => x.heard === "tragic")?.unheard, true);
  // At most SHORT_RELISTENS listens a check: the rest count as they are.
  let listens = 0;
  const many = script.flatMap((w, i) => (i < 12 ? [w, { text: "extra", start: w.start + 0.1, end: w.start + 0.2 }] : [w]));
  const capped = await relistenUnscripted(checkNarration(script, many), end + 30, async (from, to) => (listens++, clip(script)(from, to)), undefined, script);
  assert.equal(listens, 8);
  assert.equal(capped.ok, false);
});

test("a word Whisper doubles or tacks onto a name is listened to again in its own seconds (Ace Combat ranking, 11 Dec 2026)", async () => {
  // "I rank it this high for the missions. Many missions are wide fronts": Whisper heard "missions." twice, the second
  // over silence; "Zero." in the last 60 ms of "Ustio.". A second listen to the same five seconds heard each once.
  const script = say(
    "Estovakia. I rank it this high for the missions. Many missions are wide fronts, with several air and ground battles going on at once. You fly as Cipher, a mercenary hired by the small nation of Ustio. Your wingman is Larry, call sign Pixy.",
  );
  const at = (word: string, nth = 0) => script.filter((w) => w.text === word)[nth]!.start;
  const tack = (after: string, text: string) => {
    const k = script.findIndex((w) => w.text === after);
    return [...script.slice(0, k + 1), { text, start: script[k]!.start + 0.32, end: script[k]!.start + 0.34 }, ...script.slice(k + 1)];
  };
  const doubled = checkNarration(script, tack("missions.", "missions."));
  assert.equal(doubled.ok, false);
  assert.deepEqual(doubled.issues.map((x) => x.heard), ["missions."]);
  const seconds = script.at(-1)!.end! + 1;
  let listens: Array<[number, number]> = [];
  // What a second listen hears from `from` to `to`, timed from `from`.
  const clip = (words: typeof script) => async (from: number, to: number) => {
    listens.push([from, to]);
    return words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }));
  };
  const clean = await relistenUnscripted(doubled, seconds, clip(script), undefined, script);
  assert.equal(clean.ok, true);
  assert.equal(clean.issues[0]!.unheard, true);
  assert.equal(listens.length, 1);
  assert.ok(Math.abs(listens[0]![0] - (doubled.issues[0]!.at - 2.5)) < 0.01);
  // Heard again in its own seconds, the voice did say it twice: a fault, and confirmed.
  const real = await relistenUnscripted(doubled, seconds, clip(tack("missions.", "missions.")), undefined, script);
  assert.equal(real.ok, false);
  assert.equal(real.issues[0]!.confirmed, true);
  // Without the script's words, an ear that heard nothing, or a listen that failed: as it was.
  assert.equal((await relistenUnscripted(doubled, seconds, clip(script))).ok, false);
  assert.equal((await relistenUnscripted(doubled, seconds, async () => [], undefined, script)).ok, false);
  const failed = await relistenUnscripted(doubled, seconds, async () => { throw new Error("no ear"); }, undefined, script);
  assert.equal(failed.ok, false);
  assert.equal(failed.issues[0]!.unheard, undefined);
  // "Zero." on the tail of "Ustio.".
  const zero = checkNarration(script, tack("Ustio.", "Zero."));
  assert.equal(zero.ok, false);
  listens = [];
  const zeroClean = await relistenUnscripted(zero, seconds, clip(script), undefined, script);
  assert.equal(zeroClean.ok, true);
  assert.ok(Math.abs(zero.issues[0]!.at - at("Ustio.") - 0.32) < 0.01);
  // A real fault beside it still fails, and the word not heard again stays in the record.
  const both = checkNarration(script, tack("Ustio.", "Zero.").filter((w) => w.text !== "Larry,"));
  const mixed = await relistenUnscripted(both, seconds, clip(script), undefined, script);
  assert.equal(mixed.ok, false);
  assert.deepEqual(mixed.issues.filter(countsAgainst).map((x) => x.meant), ["Larry,"]);
  assert.equal(mixed.issues.find((x) => x.heard === "Zero.")!.unheard, true);
  // A word heard twice in two voicings is not confirmed by the echo when a second listen to this audio did not hear it.
  assert.equal(heardAgain(zeroClean.issues, zero.issues, seconds + 100)[0]!.confirmed, undefined);
  assert.equal(heardAgain(zero.issues, zero.issues, seconds + 100)[0]!.confirmed, true);
  // Words not heard again never stop a long video either.
  assert.deepEqual(wordFaults(clean.issues, []), []);
});

// 11 Dec 2026, the Ace Combat ranking (ep_20261211_3321f559): the whole file's listen skipped a stretch and called the line
// at 7:47 lost; five seconds of the same audio heard every word. In the 21:13 redo round two whole lines went the same way.
test("a line lost in the whole file's listen is listened to again in its own seconds; heard, it costs nothing", async () => {
  const line = "problem that held Ace Combat 7 Skies Unknown at fourth? 5 is the fix for";
  const script = say(`And this is where the ranking turns, because the ${line} the long campaign that followed it, and 21 missions. Number three is next and it is a big one`, 460);
  const k = script.findIndex((w) => w.text === "problem");
  const n = line.split(" ").length;
  const seconds = script.at(-1)!.end! + 5;
  let listens: Array<[number, number]> = [];
  // What a second listen hears from `from` to `to`, timed from `from`.
  const clip = (words: typeof script) => async (from: number, to: number) => {
    listens.push([from, to]);
    return words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }));
  };
  // The whole file's listen skipped the line.
  const skipped = [...script.slice(0, k), ...script.slice(k + n)];
  const check = checkNarration(script, skipped);
  assert.equal(check.ok, false);
  // The alignment pairs a "the" or an "is" of the line with one beside it: the loss comes as two runs, both of the line.
  assert.deepEqual(check.issues.map((x) => [x.meant, x.heard]), [["problem that held Ace Combat 7 Skies Unknown at fourth? 5 is", ""], ["fix for the", ""]]);
  assert.equal(lostRun(script, check.issues[0]!)?.length, n - 3);
  // The clip hears every word, in Whisper's own writing of them: found, kept in the record, failing nothing.
  const heard = script.map((w) => (w.text === "7" ? { ...w, text: "seven" } : w.text === "5" ? { ...w, text: "Five" } : w));
  const r = await relistenUnscripted(check, seconds, clip(heard), undefined, script);
  assert.equal(r.ok, true);
  assert.deepEqual(r.issues.map((x) => x.found), [true, true]);
  assert.equal(r.issues.some(countsAgainst), false);
  // One skip, one listen: the clip is both runs' seconds with LOST_RELISTEN_S either side.
  assert.equal(listens.length, 1);
  assert.ok(Math.abs(listens[0]![0] - (script[k]!.start - 1.5)) < 0.01);
  assert.ok(Math.abs(listens[0]![1] - (script[k + n]!.end! + 1.5)) < 0.01);
  // Cleared: not in the summary the alerts read as faults.
  assert.equal(narrationSummary(r), "");
  // The clip's own edges drop a word either side (as on the real audio, "Ace Combat" at its very end): still found.
  const edges = heard.filter((w, x) => x !== k - 2 && x !== k + n + 2);
  assert.equal((await relistenUnscripted(check, seconds, clip(edges), undefined, script)).ok, true);
  // Lost in the check before too, it is still no reason to stop a long video.
  assert.deepEqual(wordFaults(r.issues, check.issues), []);
  // One word of it still missing in the clip: it stays a fault, exactly as before.
  const partial = heard.filter((w) => w.text !== "fourth?");
  const p = await relistenUnscripted(check, seconds, clip(partial), undefined, script);
  assert.equal(p.ok, false);
  assert.deepEqual(p.issues.map((x) => x.found), [undefined, undefined]);
  assert.equal(wordFaults(p.issues, check.issues).length, 2);
  // The line said a moment after its place (the next words first): not the line said where it belongs.
  const moved = [...heard.slice(0, k), ...heard.slice(k + n, k + n + 3), ...heard.slice(k, k + n), ...heard.slice(k + n + 3)].map((w, x) => ({ ...w, start: heard[x]!.start, end: heard[x]!.end }));
  assert.equal((await relistenUnscripted(check, seconds, clip(moved), undefined, script)).ok, false);
  // Without the script's words, an ear that heard nothing, or a listen that failed: as it was.
  assert.equal((await relistenUnscripted(check, seconds, clip(heard))).ok, false);
  assert.equal((await relistenUnscripted(check, seconds, async () => [], undefined, script)).ok, false);
  const failed = await relistenUnscripted(check, seconds, async () => { throw new Error("no ear"); }, undefined, script);
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.issues.map((x) => x.found), [undefined, undefined]);
});

test("a take cut off at its end still fails when its own seconds do not say the words ('21 missions.', 11 Dec 2026)", async () => {
  const script = say("the series carried the whole long campaign across 21 missions. Number three is next and it is a big one for the fans", 300);
  const k = script.findIndex((w) => w.text === "21");
  const seconds = script.at(-1)!.end! + 5;
  // The take ends before "21 missions." in the audio itself: the whole file and the clip both hear it go.
  const cut = [...script.slice(0, k), ...script.slice(k + 2)];
  const check = checkNarration(script, cut);
  assert.equal(check.ok, false);
  assert.deepEqual(check.issues.map((x) => x.meant), ["21 missions."]);
  let listens = 0;
  const clip = async (from: number, to: number) =>
    (listens++, cut.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from })));
  const r = await relistenUnscripted(check, seconds, clip, undefined, script);
  assert.equal(listens, 1);
  assert.equal(r.ok, false);
  assert.equal(r.issues[0]!.found, undefined);
  assert.ok(countsAgainst(r.issues[0]!));
  // Lost in the same place in the check before: a long video still stops on it.
  assert.equal(wordFaults(r.issues, [{ at: check.issues[0]!.at, meant: "21 missions." }]).length, 1);
  // The words said again a few seconds away (the next take begins on them) are not the line said in its place.
  const later = [...cut, ...say("21 missions.", script.at(-1)!.end! + 4)];
  const echo = await relistenUnscripted(check, seconds + 6, async (from, to) => later.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from })), undefined, script);
  assert.equal(echo.ok, false);
  // Two words lost ("Skies Unknown") are not listened to again: as before.
  const two = say("held Ace Combat 7 Skies Unknown at fourth for years");
  const twoCheck = checkNarration(two, two.filter((w) => w.text !== "Skies" && w.text !== "Unknown"));
  let none = 0;
  const twoR = await relistenUnscripted(twoCheck, 10, async () => (none++, two), undefined, two);
  assert.equal(none, 0);
  assert.equal(twoR.ok, false);
});

test("lost lines are listened to again at most LOST_RELISTENS times a check", async () => {
  const words = Array.from({ length: 12 }, (_, i) => `line ${i} has alpha bravo charlie delta then`).join(" kept terms between them ");
  const script = say(words);
  const seconds = script.at(-1)!.end! + 5;
  const heard = script.filter((w) => !["alpha", "bravo", "charlie", "delta"].includes(w.text));
  const check = checkNarration(script, heard);
  assert.equal(check.issues.length, 12);
  let listens = 0;
  const r = await relistenUnscripted(check, seconds, async (from, to) => (listens++, script.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }))), undefined, script);
  assert.equal(listens, LOST_RELISTENS);
  assert.equal(r.issues.filter((x) => x.found).length, LOST_RELISTENS);
  assert.equal(r.ok, false);
});

test("a line found by a second listen is not a loss in the same place for the check after it", async () => {
  const db = await testDb();
  await db.query(`INSERT INTO episodes (id, story_hash, status, story_json) VALUES ('ep_lost', 'ep_lost', 'scripted', '{}')`);
  const add = (issues: unknown[], at: string) =>
    db.query(`INSERT INTO events (episode_id, kind, detail, created_at) VALUES ('ep_lost', 'narration_check', $1, $2)`, [JSON.stringify({ ok: false, issues }), at]);
  await add([{ at: 467, meant: "problem that held", heard: "", found: true }, { at: 300, meant: "21 missions.", heard: "" }], "2026-12-11T21:00:00Z");
  await add([{ at: 10, meant: "x", heard: "" }], "2026-12-11T21:13:00Z");
  assert.deepEqual(await earlierFaults(db, "ep_lost"), [{ at: 300, meant: "21 missions.", heard: "" }]);
});

test("a skip the alignment splits into a long piece and a word or two is one listen; joined letters are never cleared on a part", async () => {
  // The code review's case: "studio fixed it in the patch" skipped, aligned as "studio fixed it in" and "patch the".
  const script = say("and so the studio fixed it in the patch the week after launch and players came back to it in their thousands", 100);
  const k = script.findIndex((w) => w.text === "studio");
  const skipped = [...script.slice(0, k), ...script.slice(k + 6)];
  const check = checkNarration(script, skipped);
  assert.equal(check.ok, false);
  assert.deepEqual(check.issues.map((x) => x.meant), ["studio fixed it in", "patch the"]);
  const seconds = script.at(-1)!.end! + 5;
  let listens = 0;
  const clip = (words: typeof script) => async (from: number, to: number) =>
    (listens++, words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from })));
  const r = await relistenUnscripted(check, seconds, clip(script), undefined, script);
  assert.equal(r.ok, true, JSON.stringify(check.issues));
  assert.equal(listens, 1);
  assert.deepEqual(r.issues.map((x) => x.found), [true, true]);
  // A dash in the line has no tokens of its own and is walked over.
  const dashed = say("then the studio fixed it - in the patch - each week after launch for everyone");
  // "studio fixed it - in the patch", the trailing dash left out: a line never ends on one.
  assert.equal(lostRun(dashed, { at: dashed[2]!.start, meant: "studio fixed it in the patch" })?.length, 7);
  // Letters the check joined ("T G G" as "TGG") are not the script's words: no listen, the issue stays as it was.
  const letters = say("the T G G crew made the best game of that whole year by far");
  assert.equal(lostRun(letters, { at: letters[1]!.start, meant: "TGG crew made" }), undefined);
  const lc = checkNarration(letters, [...letters.slice(0, 1), ...letters.slice(6)]);
  listens = 0;
  assert.equal((await relistenUnscripted(lc, 20, clip(letters), undefined, letters)).ok, false);
  // A lost stretch longer than LOST_RELISTEN_MAX_S is not what this mends: no listen.
  const long = say(Array.from({ length: 200 }, (_, i) => `word${i}`).join(" "), 0, 0.35);
  const lostLong = checkNarration(long, [...long.slice(0, 2), ...long.slice(190)]);
  listens = 0;
  assert.equal((await relistenUnscripted(lostLong, 80, clip(long), undefined, long)).ok, false);
  assert.equal(listens, 0);
  // Faults first, cleared ones after, for events that keep only ten.
  assert.deepEqual(faultsFirst([{ at: 1, meant: "a b c", heard: "", found: true }, { at: 2, meant: "d", heard: "" }]).map((x) => x.at), [2, 1]);
});

test("in the file's last seconds a lost line needs every word heard in order: a word written over the quiet is not one cut off", async () => {
  const script = say("and that is the end of the long story of the final boss fight", 50);
  const seconds = script.at(-1)!.end! + 0.5;
  const cut = script.slice(0, -3);
  const check = checkNarration(script, cut);
  assert.deepEqual(check.issues.map((x) => x.meant), ["final boss fight"]);
  const clip = (words: typeof script) => async (from: number, to: number) =>
    words.filter((w) => w.start >= from && w.start < to).map((w) => ({ ...w, start: w.start - from, end: w.end! - from }));
  // The voice cut "fight", and Whisper wrote "Bye." over the quiet: one word heard as another everywhere else, not here.
  const bye = [...script.slice(0, -1), { text: "Bye.", start: script.at(-1)!.start, end: script.at(-1)!.end! }];
  assert.equal((await relistenUnscripted(check, seconds, clip(bye), undefined, script)).ok, false);
  // Every word there: found.
  assert.equal((await relistenUnscripted(check, seconds, clip(script), undefined, script)).ok, true);
});
