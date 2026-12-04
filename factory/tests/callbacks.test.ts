// CALLBACK_SHORTS (src/callbacks.ts): the chain library and which chain is next, the writer's shape checks, the
// one-or-two-word captions, the heard moments and the picture plan (no gap, the loop back to the opening shot).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  callbackBrief,
  callbackCaptions,
  callbackHardProblems,
  creditSegments,
  linkPins,
  serialComma,
  wordedNumber,
  callbackProblems,
  callbackStory,
  chainProblems,
  isCallbackSlot,
  namesGame,
  nextChain,
  parseCallbackLibrary,
  pinKey,
  pinsToFetch,
  planHears,
  planShots,
  sayableLinks,
  shotCredits,
  shotGaps,
  type CallbackChain,
  type CallbackScriptLike,
} from "../src/callbacks.ts";

const src = { outlet: "GamesRadar+", url: "https://www.gamesradar.com/x" };
const yt = (id: string, credit?: string) => ({
  kind: "youtube" as const,
  id,
  start: 0,
  end: 8,
  checked: true,
  ...(credit ? { credit } : {}),
});
const vod = {
  kind: "vod" as const,
  vod: "v1",
  start: 10,
  end: 20,
  checked: true,
};

function chain(over: Partial<CallbackChain> = {}): CallbackChain {
  return {
    id: "scooter-brothers",
    detail: "Scooter Bros",
    kind: "joke",
    angle: "an 18-year-old running joke",
    never_say: [],
    status: "ready",
    links: [
      {
        game: "Grand Theft Auto VI",
        aliases: [],
        year: 2026,
        fact: "The Scooter Bros app brings your car.",
        status: "verified",
        sources: [src],
        clip: vod,
        extra: [],
      },
      {
        game: "Grand Theft Auto IV",
        aliases: [],
        year: 2008,
        fact: "A player yelled scooter brothers.",
        status: "verified",
        sources: [src],
        clip: yt("GxKj_CmtHRI", "@AutumnTheCuzzy"),
        extra: [],
        hear: { from: 2, to: 4, words: "Scooter brothers!" },
      },
      {
        game: "Grand Theft Auto V",
        aliases: [],
        year: 2013,
        fact: "Trevor yells it on a scooter.",
        status: "verified",
        sources: [src],
        clip: yt("vpFixFVNE6s"),
        extra: [],
      },
    ],
    ...over,
  };
}

test("the library file parses, and the Scooter Brothers chain is the first usable one with every link sourced", () => {
  const file = fs.readFileSync(
    path.join(import.meta.dirname, "..", "callbacks.json"),
    "utf8",
  );
  const { chains, problems } = parseCallbackLibrary(file);
  assert.deepEqual(problems, []);
  const scooter = chains.find((c) => c.id === "scooter-brothers")!;
  assert.deepEqual(chainProblems(scooter), []);
  for (const l of sayableLinks(scooter))
    assert.ok(l.sources.length >= 1, l.game);
  // A held chain, or one whose payoff link is unsure, is never made.
  for (const c of chains.filter((c) => c.id !== "scooter-brothers"))
    assert.ok(chainProblems(c).length > 0, c.id);
});

test("a broken library is no library", () => {
  assert.equal(parseCallbackLibrary("{").chains.length, 0);
  assert.ok(
    parseCallbackLibrary(JSON.stringify({ chains: [{ id: "Bad Id" }] }))
      .problems.length > 0,
  );
});

test("only verified, sourced links are said, in year order", () => {
  const c = chain();
  c.links.push({
    game: "Grand Theft Auto: San Andreas",
    aliases: [],
    year: 2004,
    fact: "Fans swore Bigfoot was hiding.",
    status: "unsure",
    sources: [src],
    clip: yt("aaaaaaaaaaa"),
    extra: [],
  });
  c.links.push({
    game: "Grand Theft Auto III",
    aliases: [],
    year: 2001,
    fact: "No source for this one at all.",
    status: "verified",
    sources: [],
    clip: yt("bbbbbbbbbbb"),
    extra: [],
  });
  assert.deepEqual(
    sayableLinks(c).map((l) => l.year),
    [2008, 2013, 2026],
  );
});

test("a chain needs two verified links and must end on its GTA VI payoff", () => {
  assert.deepEqual(chainProblems(chain()), []);
  const unsurePayoff = chain();
  unsurePayoff.links[0]!.status = "unsure";
  assert.match(chainProblems(unsurePayoff).join(" "), /payoff/);
  const one = chain({ links: chain().links.slice(0, 1) });
  assert.match(chainProblems(one).join(" "), /fewer than two/);
  assert.match(chainProblems(chain({ status: "held" })).join(" "), /held/);
  const longHear = chain();
  longHear.links[1]!.hear = { from: 0, to: 6, words: "x" };
  assert.match(chainProblems(longHear).join(" "), /over 4 seconds/);
});

test("the next chain is one never made whose every clip is on disk and checked", () => {
  const a = chain();
  const b = chain({ id: "second" });
  const all = () => true;
  assert.equal(nextChain([a, b], new Set(), all)?.id, "scooter-brothers");
  assert.equal(
    nextChain([a, b], new Set(["scooter-brothers"]), all)?.id,
    "second",
  );
  assert.equal(
    nextChain([a, b], new Set(["scooter-brothers", "second"]), all),
    undefined,
  );
  // A missing clip holds the chain; the clips still to fetch are listed once each.
  const missing = (p: { kind: string }) => p.kind !== "youtube";
  assert.equal(nextChain([a], new Set(), missing), undefined);
  assert.deepEqual(pinsToFetch([a, b], new Set(), missing).map(pinKey), [
    "yt_GxKj_CmtHRI_0.0-8.0",
    "yt_vpFixFVNE6s_0.0-8.0",
  ]);
  // An unchecked pin is fetched but holds the chain until someone confirms the range.
  const unchecked = chain();
  (unchecked.links[1]!.clip as { checked: boolean }).checked = false;
  assert.equal(nextChain([unchecked], new Set(), all), undefined);
});

test("the callback slot is one Why slot on its days, only with the flag on", () => {
  const cfg = {
    callbackShorts: true,
    callbackSlot: "12:00",
    callbackDays: ["mon", "tue"],
  };
  assert.equal(isCallbackSlot(cfg, "12:00", "Mon"), true);
  assert.equal(isCallbackSlot(cfg, "18:30", "mon"), false);
  assert.equal(isCallbackSlot(cfg, "12:00", "wed"), false);
  assert.equal(
    isCallbackSlot({ ...cfg, callbackShorts: false }, "12:00", "mon"),
    false,
  );
});

test("GTA V never matches GTA VI, and the full names count", () => {
  assert.equal(namesGame("Trevor did it in GTA V", "Grand Theft Auto V"), true);
  assert.equal(namesGame("now GTA VI has an app", "Grand Theft Auto V"), false);
  assert.equal(namesGame("GTA 6 has an app", "Grand Theft Auto VI"), true);
  assert.equal(
    namesGame("back in Grand Theft Auto IV", "Grand Theft Auto IV"),
    true,
  );
});

const good: CallbackScriptLike = {
  hook: "Rockstar has kept one GTA joke going for 18 years.",
  beats: [
    {
      narration:
        "It starts in GTA IV in 2008, when a player on a scooter pulls up next to a stranger on another scooter and loses it.",
    },
    {
      narration:
        "Five years later in GTA 5, switch to Trevor and you might catch him doing the exact same bit.",
    },
    {
      narration:
        "And in GTA 6, Scooter Bros is a whole app. Your car turns up and the courier scoots off.",
    },
  ],
  pulse_take: { narration: "I love that a random clip became canon." },
  loop_line: "That's one joke Rockstar just won't let go of.",
  comment_question: "Which old GTA joke should Rockstar bring back next?",
  youtube: { title: "GTA 6's Scooter Bros Is an 18-Year-Old Joke" },
};

test("a draft in the callback's shape passes", () => {
  assert.deepEqual(callbackProblems(good, callbackStory(chain())), []);
});

test("the shape checks catch a long hook, a filler opener, a wrong-game beat and a loop that does not call back", () => {
  const story = callbackStory(chain());
  const bad: CallbackScriptLike = {
    ...good,
    hook: "So here is a really long hook that goes on and on about things",
    beats: [good.beats[1]!, good.beats[0]!, good.beats[2]!],
    loop_line: "Thanks for watching.",
    comment_question: "",
    youtube: { title: "Is this GTA 6's best gag?" },
  };
  const p = callbackProblems(bad, story).join(" | ");
  assert.match(p, /5 to 10 words/);
  assert.match(p, /filler word/);
  assert.match(p, /Beat 1 is the GTA IV beat/);
  assert.match(p, /loop line must call back/);
  assert.match(p, /comment question/);
  assert.match(p, /statement, not a question/);
});

test("figures, no em dash, no serial comma, and GTA 6 kept for the last beat", () => {
  const story = callbackStory(chain());
  const p = callbackProblems(
    {
      ...good,
      hook: "Rockstar kept one joke going for eighteen years.",
      beats: [
        { narration: "GTA IV did it first — and GTA 6 did it last." },
        good.beats[1]!,
        { narration: "In GTA 6 you get scooters, couriers, and cars." },
      ],
    },
    story,
  ).join(" | ");
  assert.match(p, /figures/);
  assert.match(p, /em or en dashes/);
  assert.match(p, /serial comma/);
  assert.match(p, /keep GTA 6 for the last beat/);
});

test("a wrong beat count is refused", () => {
  const p = callbackProblems(
    { ...good, beats: good.beats.slice(0, 2) },
    callbackStory(chain()),
  );
  assert.match(p.join(" "), /exactly 3 beats/);
});

test("the brief lists the chain in order with its sources and the heard moment", () => {
  const b = callbackBrief(callbackStory(chain()));
  assert.ok(b.indexOf("GTA IV (2008)") < b.indexOf("GTA V (2013)"));
  assert.ok(b.indexOf("GTA V (2013)") < b.indexOf("GTA VI (2026)"));
  assert.match(b, /"Scooter brothers!"/);
  assert.match(b, /exactly 3/);
  assert.doesNotMatch(b, /—/);
});

const w = (text: string, start: number, end: number) => ({ text, start, end });

test("captions are one or two words, break at punctuation and pauses, and hold across short gaps", () => {
  const words = [
    w("Rockstar", 0, 0.4),
    w("has", 0.45, 0.6),
    w("kept", 0.62, 0.9),
    w("one", 0.92, 1.1),
    w("joke.", 1.12, 1.5),
    w("Eighteen", 2.2, 2.6),
    w("years.", 2.62, 3.0),
    w("Unbelievable", 3.1, 3.8),
    w("stuff", 3.85, 4.1),
  ];
  const pages = callbackCaptions(words);
  assert.ok(pages.every((p) => p.words.length >= 1 && p.words.length <= 2));
  assert.deepEqual(
    pages.map((p) => p.words.map((x) => x.text).join(" ")),
    [
      "Rockstar has",
      "kept one",
      "joke.",
      "Eighteen years.",
      "Unbelievable",
      "stuff",
    ],
  );
  // A gap under half a second is held over; the long pause after "joke." is not.
  assert.equal(pages[0]!.end, pages[1]!.start);
  assert.equal(pages[2]!.end, 1.5);
});

test("a heard moment splits the voice after its beat and moves the later words on", () => {
  const words = [
    w("one", 0, 1),
    w("two", 1, 2),
    w("three", 2, 3),
    w("four", 3, 4),
  ];
  const plan = planHears(
    words,
    [undefined, 2, undefined],
    [undefined, { seconds: 2, words: "Scooter brothers!" }, undefined],
    4,
  );
  assert.deepEqual(plan.splits, [{ at: 2, seconds: 2.5 }]);
  assert.deepEqual(
    plan.words.map((x) => x.start),
    [0, 1, 4.5, 5.5],
  );
  assert.equal(plan.durationSeconds, 6.5);
  assert.deepEqual(plan.heard, [
    { start: 2.25, end: 4.25, words: "Scooter brothers!", link: 1 },
  ]);
  // No heard moments: nothing moves.
  assert.deepEqual(
    planHears(words, [1, 2], [undefined, undefined], 4).words,
    words,
  );
});

test("shots tile the whole Short, open on the payoff clip and loop back to its first frame", () => {
  const spans = [
    { kind: "hook" as const, start: 0, end: 3 },
    { kind: "beat" as const, start: 3, end: 9 },
    { kind: "beat" as const, start: 9, end: 15 },
    { kind: "beat" as const, start: 15, end: 24 },
    { kind: "take" as const, start: 24, end: 28 },
    { kind: "loop" as const, start: 28, end: 31 },
  ];
  const heard = [{ start: 7, end: 9, words: "Scooter brothers!", link: 0 }];
  const links = [{ seconds: 8, hearFrom: 3 }, { seconds: 8 }, { seconds: 10 }];
  const shots = planShots(spans, heard, links, 32);
  assert.deepEqual(shotGaps(shots, 32), []);
  // The hook starts as far into the payoff clip as the loop line lasts (4 s); the loop line plays the clip from 0 up to
  // there, so its last frame runs straight into the first on a replay.
  assert.equal(shots[0]!.link, 2);
  assert.equal(shots[0]!.from, 4);
  const last = shots.filter((s) => s.at >= 28);
  assert.deepEqual(last.map((s) => [s.link, s.from, s.seconds]), [[2, 0, 4]]);
  // Every cut is on a whole frame.
  assert.ok(shots.every((s) => Math.abs(s.at * 30 - Math.round(s.at * 30)) < 1e-6));
  // A payoff clip too short for that cuts back to its start instead.
  const short = planShots(spans, heard, [links[0]!, links[1]!, { seconds: 4.5 }], 32);
  assert.equal(short[0]!.from, 0);
  assert.equal(short.filter((s) => s.at >= 28)[0]!.from, 0);
  assert.deepEqual(shotGaps(short, 32), []);
  // The heard moment plays its clip from the heard seconds, with sound; nothing else is audible.
  const loud = shots.filter((s) => s.audible);
  assert.deepEqual(
    loud.map((s) => [s.link, s.from, s.at, s.seconds]),
    [[0, 3, 7, 2]],
  );
  // Each beat shows its own link's clip.
  assert.ok(
    shots.filter((s) => s.at >= 3 && s.at < 7).every((s) => s.link === 0),
  );
  assert.ok(
    shots.filter((s) => s.at >= 9 && s.at < 15).every((s) => s.link === 1),
  );
  assert.ok(
    shots.filter((s) => s.at >= 15 && s.at < 24).every((s) => s.link === 2),
  );
  // A span longer than its clip plays the clip again rather than freezing or going black.
  assert.ok(
    shots
      .filter((s) => s.link === 2)
      .every((s) => s.from + s.seconds <= 10 + 1e-6),
  );
});

test("a creator's clip carries its handle while it plays; Pulse's own footage carries none", () => {
  const story = callbackStory(chain());
  const segs = story.links.map((l) => creditSegments(linkPins(l), linkPins(l).map((p) => p.end - p.start)));
  // The story's links run in year order: GTA IV (the creator's clip), GTA V, GTA VI (the owner's footage).
  const shots = [
    { link: 2, from: 0, at: 0, seconds: 3 },
    { link: 0, from: 0, at: 3, seconds: 4 },
    { link: 0, from: 4, at: 7, seconds: 2 },
    { link: 1, from: 0, at: 9, seconds: 6 },
  ];
  assert.deepEqual(shotCredits(shots, segs), [{ start: 3, end: 9, text: "@AutumnTheCuzzy" }]);
  // A link of the owner's footage then a creator's extra moment: the handle only over the creator's part.
  const mixed = creditSegments([vod, yt("ccccccccccc", "@maker")], [10, 8]);
  assert.deepEqual(mixed, [{ from: 10, to: 18, text: "@maker" }]);
  assert.deepEqual(shotCredits([{ link: 0, from: 6, at: 20, seconds: 6 }], [mixed]), [
    { start: 24, end: 26, text: "@maker" },
  ]);
});

test("a draft whose beats do not match the chain is a hard fault; style misses are not", () => {
  const story = callbackStory(chain());
  assert.deepEqual(callbackHardProblems(good, story), []);
  assert.ok(callbackHardProblems({ beats: good.beats.slice(0, 2) }, story).length > 0);
  assert.ok(callbackHardProblems({ beats: [good.beats[1]!, good.beats[0]!, good.beats[2]!] }, story).length > 0);
  assert.deepEqual(callbackHardProblems({ beats: good.beats }, story), []);
});

test("the serial comma and worded numbers are caught without false alarms", () => {
  assert.equal(serialComma("In GTA 6 you get scooters, couriers, and cars."), true);
  assert.equal(serialComma("In GTA 5, Trevor yells it, and in GTA 6 it's an app."), false);
  assert.equal(serialComma("scooters, couriers and cars"), false);
  assert.equal(wordedNumber("eighteen years later"), true);
  assert.equal(wordedNumber("about 7.5 million views"), false);
  assert.equal(wordedNumber("almost 350,000 players"), false);
});
