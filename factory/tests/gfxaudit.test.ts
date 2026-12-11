import { test } from "node:test";
import assert from "node:assert/strict";
import { countUp } from "../src/render/countup.ts";
import { buildSegments, type SegmentInput } from "../src/render/timeline.ts";
import { HOUSE, cardData, cardWindow, fittingCards, refitCards } from "../src/render/shortcraft.ts";
import {
  arbitrate,
  overlaySpans,
  shortLayout,
} from "../src/render/cleanframe.ts";
import {
  auditLongGraphics,
  auditShortGraphics,
  figureSupported,
  figuresIn,
  fixShortGraphics,
  graphicsDigestLine,
  gfxSummary,
  readNeed,
  shortElements,
  spokenNumbers,
  type ShortGfxInput,
} from "../src/qa/gfxaudit.ts";
import { graphicsAuditMode } from "../src/config.ts";
import {
  cardCheckTimes,
  cardDrawnBy,
  TIMELINE_DRAWN_FRAMES,
  faultedCards,
  graphicsGateShort,
} from "../src/gfxauditstep.ts";
import { testConfig, testDb, tmpDir } from "./helpers.ts";

/** Words spoken evenly, `per` seconds each, from the segments' texts. */
function wordsOf(inputs: SegmentInput[], per = 0.36) {
  const out: Array<{ text: string; start: number; end: number }> = [];
  let t = 0;
  for (const s of inputs)
    for (const w of s.text.split(/\s+/).filter(Boolean)) {
      out.push({ text: w, start: t, end: t + per * 0.85 });
      t += per;
    }
  return out;
}

function shortOf(
  inputs: SegmentInput[],
  stamps: ShortGfxInput["stamps"] = [],
  extra: Partial<ShortGfxInput> = {},
): ShortGfxInput {
  const words = wordsOf(inputs);
  const seconds = words.at(-1)!.end + 1;
  const segments = buildSegments(inputs, words, seconds);
  return {
    segments,
    words,
    plan: {
      fps: 30,
      totalFrames: Math.round(seconds * 30),
      tailFrames: 30,
      shelf: [],
      craft: undefined,
    },
    stamps,
    clean: true,
    headline: "Halo Firefight arrives free",
    narration: inputs.map((s) => s.text).join(" "),
    sources: "",
    ...extra,
  };
}

const HOOK: SegmentInput = {
  kind: "hook",
  text: "Halo Firefight is coming back this winter and it costs nothing at all.",
};
const LOOP: SegmentInput = {
  kind: "loop",
  text: "So clear your calendar for the squad this winter.",
};

test("the reading rule: 0.3 s a word plus 0.6 s, never under 1.2 s for any text", () => {
  assert.equal(readNeed(0), 0);
  assert.equal(readNeed(1), 1.2);
  assert.equal(readNeed(10), 3.6);
  assert.equal(readNeed(10, 0.25), 3.1);
});

test("figures: dates count by their year, spoken numbers and prices are recognised", () => {
  assert.deepEqual(figuresIn("Bandai acquires 2024-10-18 · $942M · 17%"), [
    "2024",
    "$942M",
    "17%",
  ]);
  const said = spokenNumbers(
    "nearly nine point six nine million pre-orders, that's nine hundred forty-two million dollars and twenty twenty-six".split(
      " ",
    ),
  );
  for (const n of ["9.69", "942", "2026"]) assert.ok(said.has(n), n);
  assert.ok(spokenNumbers(["seven", "dollars", "nineteen"]).has("7.19"));
  assert.ok(
    figureSupported("4-player", "", "", ["free", "four-player", "co-op"]),
  );
  assert.ok(figureSupported("0", "", "", ["without", "layoffs"]));
  assert.ok(
    !figureSupported("$69.99", "it costs fifty dollars", "", [
      "it",
      "costs",
      "fifty",
      "dollars",
    ]),
  );
  assert.ok(figureSupported("$49.99", "", '{"price":"$49.99"}', []));
});

test("a card the word moment lands on is cut to a flash; the moment that only repeats it goes and the card reads", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Xbox Wire says free four player co-op with new maps arrives this winter for every owner of the campaign.",
      visual: {
        kind: "stat",
        primary: "Free Firefight",
        secondary: "This winter",
        items: [],
      },
    },
    {
      kind: "take",
      text: "My Pulse check is strong because the free mode stretches your money further.",
      label: "PULSE CHECK",
      visual: { kind: "title", primary: "Strong value", secondary: "" },
    },
    LOOP,
  ];
  const base = shortOf(inputs);
  // The moment lands just after the card's own first frame, as it does when both are on one word.
  const at =
    cardWindow(base.segments, base.words, 1, 30, base.plan.totalFrames).from / 30 + 0.2;
  const input = {
    ...base,
    stamps: [{ at, text: "FREE THIS WINTER", sub: "" }],
  };
  const audit = auditShortGraphics(input);
  const card = audit.elements.find((e) => e.key === "card1")!;
  assert.ok(card.shown < card.need, "the stamp cuts the card");
  assert.ok(
    audit.findings.some(
      (f) => f.key === "stamp0" && f.check === "meaning" && f.action === "drop",
    ),
  );
  const fixed = fixShortGraphics(input);
  assert.equal(fixed.stamps.length, 0);
  const after = fixed.after.elements.find((e) => e.key === "card1")!;
  assert.ok(
    after.shown >= after.need,
    `card reads after the fix (${after.shown} s)`,
  );
  assert.equal(fixed.wrong.length, 0);
  assert.match(gfxSummary(fixed), /dropped/);
});

test("a word moment that adds something keeps its place; the card is held or trimmed in what is left", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Sensor Tower says the game passed nine point six nine million pre-orders this week, up from eight million last week across both stores.",
      visual: {
        kind: "stat",
        primary: "9.69M pre-orders",
        secondary: "Sensor Tower estimate",
        items: ["Nov 7:8M", "Nov 11:9.69M"],
      },
    },
    {
      kind: "take",
      text: "My read is simple: preload before the launch day rush.",
      label: "OUR READ",
      visual: { kind: "title", primary: "Preload early", secondary: "" },
    },
    LOOP,
  ];
  const base = shortOf(inputs);
  const at = base.words.find((w) => w.text === "nine")!.start;
  const input = {
    ...base,
    stamps: [{ at, text: "RECORD", sub: "PRE-ORDERS WEEK" }],
  };
  const fixed = fixShortGraphics(input);
  assert.equal(
    fixed.stamps.length,
    1,
    "the moment says something the card does not",
  );
  const card = fixed.after.elements.find((e) => e.key === "card1");
  // Either readable in its new stretch, or trimmed to what fits, or gone: never a flash.
  if (card && card.shown > 0)
    assert.ok(
      card.shown >= readNeed(card.words, 0.25),
      `${card.shown} s for ${card.words} words`,
    );
  for (const f of fixed.fixes.filter((x) => x.key === "card1"))
    assert.ok(["hold", "move", "trim", "drop"].includes(f.action));
});

test("a card whose look needs the words the audit cut goes back to the house card, never an empty frame", () => {
  // 2 Dec: the Monster Hunter Short (6D-OZwwzNLg) drew an empty black ILLUSTRATION panel for 2 s.
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Walking away put Japan at risk, where each game could count on three to four million sales there each time out.",
      visual: {
        kind: "stat",
        primary: "3-4 million",
        secondary: "Sales Capcom could count on in Japan",
      },
    },
    {
      kind: "beat",
      text: "So Capcom went where Western players already were, with one worldwide launch.",
      visual: { kind: "title", primary: "One worldwide launch", secondary: "" },
    },
    LOOP,
  ];
  const base = shortOf(inputs);
  const look = "Pulse/StoreSales";
  const y = 2026;
  const fits = (s: ShortGfxInput["segments"][number]) =>
    fittingCards(cardData(s)!, y).includes(look);
  assert.ok(fits(base.segments[1]!), "the look fits the full words");
  const input: ShortGfxInput = {
    ...base,
    madeYear: y,
    plan: {
      ...base.plan,
      craft: {
        version: 1,
        cards: [{ segment: 1, look }],
        photos: [],
        fillers: [],
        moves: [],
      },
    },
  };
  const fixed = fixShortGraphics(input);
  const card = fixed.craft!.cards[0]!;
  assert.ok(
    fixed.fixes.some((x) => x.key === "card1" && x.action === "trim"),
    `the case is the trimmed one: ${JSON.stringify(fixed.fixes)}`,
  );
  assert.equal(fits(fixed.segments[1]!), false, "the cut words no longer fit");
  assert.equal(card.look, HOUSE);
  assert.equal(input.plan.craft!.cards[0]!.look, look, "the input is untouched");
  // A card that still fits keeps its look; one whose card was dropped or muted loses it.
  const cards = input.plan.craft!.cards;
  assert.equal(refitCards(base.segments, cards, y)[0]!.look, look);
  const gone = base.segments.map((s, i) => (i === 1 ? { ...s, visual: undefined } : s));
  assert.equal(refitCards(gone, cards, y)[0]!.look, HOUSE);
  // Every look a beat is offered still fits it afterwards, a dated timeline's included (its rows come from its dates).
  const dated = {
    ...base.segments[1]!,
    visual: { kind: "timeline", primary: "Delayed", secondary: "", date_from: "2025-11-19", date_to: "2026-11-19" } as never,
  };
  for (const l of fittingCards(cardData(dated)!, y))
    assert.equal(refitCards([dated], [{ segment: 0, look: l }], y)[0]!.look, l);
});

test("the renderer draws a card exactly where the audit put it", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "The base game is fifty dollars on Steam right now.",
      visual: {
        kind: "price",
        primary: "$49.99",
        secondary: "Base game",
        items: [],
        span: [5.5, 7.5],
      },
    },
    LOOP,
  ];
  const s = shortOf(inputs);
  const w = cardWindow(s.segments, s.words, 1, 30, s.plan.totalFrames);
  assert.deepEqual(w, { from: 165, len: 60 });
  const layout = shortLayout(s.segments, 30, s.plan.totalFrames, 30);
  const kept = arbitrate(
    overlaySpans({
      segments: s.segments,
      words: s.words,
      plan: s.plan,
      layout,
      stamps: [],
      sting: false,
    }),
  );
  assert.equal(kept.find((k) => k.key === "card1")?.from, 165);
});

test("an unsupported figure is dropped; a figure the line contradicts on a ranked card fails the render", async () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "The deluxe edition costs fifty dollars on every store this week.",
      visual: {
        kind: "price",
        primary: "$69.99",
        secondary: "Deluxe",
        items: [],
      },
    },
    {
      kind: "beat",
      text: "Number one is Outer Wilds from twenty nineteen, still the best surprise.",
      visual: {
        kind: "rank",
        primary: "Outer Wilds",
        secondary: "",
        items: ["2014"],
        value_a: 1,
      },
    },
    LOOP,
  ];
  const input = shortOf(inputs);
  const audit = auditShortGraphics(input);
  assert.ok(
    audit.findings.some((f) => f.key === "card1" && f.check === "figures"),
  );
  assert.ok(
    audit.findings.some((f) => f.key === "card2" && f.level === "wrong"),
  );
  const fixed = fixShortGraphics(input);
  assert.equal(fixed.segments[1]!.visual, undefined, "the price card goes");
  assert.equal(fixed.wrong.length, 1, "the rank card cannot be dropped");
  const db = await testDb();
  const cfg = testConfig(await tmpDir(), { graphicsAudit: "fix" });
  await assert.rejects(
    graphicsGateShort({ db, cfg }, "ep_t", input),
    /graphics audit/,
  );
  const events = await db.query<{ kind: string }>(
    `SELECT kind FROM events WHERE episode_id = 'ep_t'`,
  );
  assert.ok(events.some((e) => e.kind === "graphics_audit"));
  assert.ok(events.some((e) => e.kind === "graphics_fix"));
  await db.close();
});

test("the gate is off by default, and report mode changes nothing", async () => {
  assert.equal(graphicsAuditMode(undefined), "off");
  assert.equal(graphicsAuditMode("fix"), "fix");
  assert.equal(graphicsAuditMode("report"), "report");
  const db = await testDb();
  const input = shortOf([HOOK, LOOP]);
  assert.equal(
    await graphicsGateShort(
      { db, cfg: testConfig(await tmpDir()) },
      "ep_o",
      input,
    ),
    undefined,
  );
  assert.equal(
    await graphicsGateShort(
      { db, cfg: testConfig(await tmpDir(), { graphicsAudit: "report" }) },
      "ep_o",
      input,
    ),
    undefined,
  );
  const rows = await db.query(
    `SELECT kind FROM events WHERE episode_id = 'ep_o'`,
  );
  assert.equal(rows.length, 1);
  await db.close();
});

test("the frame check samples each card once it has settled and maps a faulted frame back to its card", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "The base game is fifty dollars on Steam right now for everyone.",
      visual: {
        kind: "price",
        primary: "$49.99",
        secondary: "Base game",
        items: [],
      },
    },
    {
      kind: "take",
      text: "My read: this is the cheapest way into the series this year.",
      label: "OUR READ",
      visual: { kind: "title", primary: "Cheapest way in", secondary: "" },
    },
    LOOP,
  ];
  const checked = cardCheckTimes(shortOf(inputs));
  assert.deepEqual(
    checked.map((c) => c.key),
    ["card1", "card2"],
  );
  assert.deepEqual(
    faultedCards(
      ["Frame 2: the verdict's last word is cut off at the right edge"],
      checked,
    ),
    ["card2"],
  );
});

test("long videos: a graphic gone before it can be read, and one left out, are both reported", () => {
  const audit = auditLongGraphics(
    [
      {
        key: "0:1",
        kind: "compare",
        text: "Development time Vice City one year San Andreas two years",
        from: 10,
        len: 1.5,
        short: false,
        sentence: "Vice City took one year and San Andreas two.",
        at: 10.2,
        start: 10,
        end: 14,
      },
      {
        key: "0:2",
        kind: "stat",
        text: "17 hours a day",
        from: 14,
        len: 1,
        short: true,
        sentence: "Some worked seventeen hours a day.",
        at: 14.1,
        start: 14,
        end: 16,
      },
    ],
    "",
    "",
    "Vice City took one year and San Andreas two. Some worked seventeen hours a day.".split(
      " ",
    ),
  );
  assert.ok(
    audit.findings.some(
      (f) => f.key === "0:1" && f.check === "reading" && f.level === "fix",
    ),
  );
  assert.ok(audit.findings.some((f) => f.key === "0:2" && f.check === "clash"));
});

test("the digest line sums the day's audits", () => {
  assert.equal(graphicsDigestLine([]), undefined);
  assert.equal(
    graphicsDigestLine([
      { fixes: 3, dropped: 1, unreadableBefore: 2, unreadableAfter: 0 },
      {
        fixes: 1,
        dropped: 0,
        unreadableBefore: 1,
        unreadableAfter: 0,
        failed: true,
      },
    ]),
    "Graphics audit: 2 videos, 4 fixes (1 dropped), unreadable 3 -> 0, 1 failed for a wrong graphic.",
  );
});

// ep_20261126_b7fa6af6 (26 Nov), ep_20261123_2a95e764 and one on 20 Nov: a line whose explainer takes the place of a
// card it never had crashed the audit ("reading 'primary'"), and the Short failed three times and was lost.
test("a line with an explainer and no card of its own is audited and fixed without crashing", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "You pick a mode, invite three friends and drop into a fresh map every round this winter.",
      explainer: {
        type: "steps",
        title: "How it works",
        items: [
          { label: "Pick a mode", cue: "pick a mode" },
          { label: "Invite friends", cue: "invite three friends" },
          { label: "Drop in", cue: "drop into" },
        ],
      },
    },
    {
      kind: "take",
      text: "My Pulse check is strong because the free mode stretches your money further.",
      label: "PULSE CHECK",
      explainer: {
        type: "versus",
        title: "",
        items: [
          { label: "Free mode", lead: true },
          { label: "Paid mode" },
        ],
      },
    },
    LOOP,
  ];
  const input = shortOf(inputs);
  assert.equal(input.segments[1]!.visual, undefined, "the beat has no card");
  assert.equal(input.segments[2]!.visual, undefined, "nor does the take");
  const audit = auditShortGraphics(input);
  assert.ok(
    audit.elements.some((e) => e.key === "card1"),
    "the explainer still holds its place in the frame",
  );
  assert.ok(
    !audit.findings.some((f) => /undefined/.test(f.detail)),
    "no finding about a card that is not there",
  );
  const fixed = fixShortGraphics(input);
  assert.equal(fixed.wrong.length, 0);
});

test("a card the frame check faulted is not drawn again, its line's explainer included", async () => {
  const explainer = {
    type: "timeline" as const,
    title: "Bungie and Halo",
    items: [
      { label: "Halo 3", value: "2007" },
      { label: "Reach", value: "2010" },
      { label: "Destiny", value: "2014" },
    ],
  };
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Halo 3 shipped in 2007, Reach followed in 2010 and Destiny arrived in 2014 for a new publisher.",
      visual: { kind: "title", primary: "Bungie leaves", secondary: "" },
      explainer,
    },
    {
      kind: "take",
      text: "My Pulse check is strong because the free mode stretches your money further.",
      label: "PULSE CHECK",
      visual: { kind: "title", primary: "Strong value", secondary: "" },
      explainer: { type: "versus", title: "", items: [{ label: "Free mode", lead: true }, { label: "Paid mode" }] },
    },
    LOOP,
  ];
  const input = shortOf(inputs);
  const db = await testDb();
  const cfg = testConfig(await tmpDir(), { graphicsAudit: "fix" });
  const out = await graphicsGateShort({ db, cfg }, "ep_m", input, ["card1", "card2"]);
  assert.ok(out, "the gate ran and did not throw");
  assert.equal(out.segments[1]!.visual, undefined, "the faulted card goes");
  assert.equal(out.segments[1]!.explainer, undefined, "and so does the explainer drawn in its place");
  assert.equal(out.segments[2]!.visual?.primary, "Strong value", "a take keeps its verdict card");
  assert.equal(out.segments[2]!.explainer, undefined, "but not a faulted explainer");
  const unmuted = await graphicsGateShort({ db, cfg }, "ep_n", input, []);
  assert.ok(unmuted!.segments[1]!.explainer, "nothing faulted: the explainer stays");
  await db.close();
});

test("a range or a pair never counts up through false figures", () => {
  for (const whole of ["3-4 million", "3–4 MILLION", "2 to 3 hours", "10/10", "$20-$30"]) assert.equal(countUp(whole, 0.3), whole);
  assert.equal(countUp("1,000 players", 0.5), "500 players");
  assert.equal(countUp("$80", 0.5), "$40");
  assert.equal(countUp("2026", 0.5), "2026");
});

// CARD_CHECK_SETTLE: six Shorts failed in a week (3 to 10 Dec 2026) as "half drawn" because the frame check looked a
// second in, before the date card's new date and a versus board's second side had landed.
test("the frame check waits for a date card's new date and a versus board's second side (CARD_CHECK_SETTLE)", () => {
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "The release slipped from September 2003 to November 2004 after a long and difficult year of work.",
      visual: {
        kind: "timeline",
        primary: "Release date",
        secondary: "",
        date_from: "2003-09",
        date_to: "2004-11",
        items: [],
      },
    },
    {
      kind: "beat",
      text: "On Switch 2 it runs at thirty frames while the PlayStation 5 version holds a steady sixty frames all the way.",
      explainer: {
        type: "versus",
        title: "Frame rate",
        items: [
          { label: "Switch 2", value: "30 FPS", cue: "Switch 2" },
          { label: "PS5", value: "60 FPS", cue: "PlayStation 5", lead: true },
        ],
      },
    },
    LOOP,
  ];
  const input = shortOf(inputs);
  const fps = input.plan.fps;
  const before = cardCheckTimes(input);
  const after = cardCheckTimes(input, 6, { settle: true });
  assert.deepEqual(after.map((c) => c.key), before.map((c) => c.key));
  assert.ok(after.some((c) => c.key === "card1") && after.some((c) => c.key === "card2"));
  // The date card: looked at once its new date and month pill have landed, not at frame 30 (new date starts at 40).
  const dateBefore = before.find((c) => c.key === "card1")!;
  const dateAfter = after.find((c) => c.key === "card1")!;
  assert.ok(dateAfter.t - dateBefore.t >= (TIMELINE_DRAWN_FRAMES - 30 - 1) / fps, "the date card is looked at later");
  // The versus board: its second side lands on "PlayStation 5", well after a second in; looked at after it.
  const vsBefore = before.find((c) => c.key === "card2")!;
  const vsAfter = after.find((c) => c.key === "card2")!;
  const ps5 = input.words.find((w) => w.text === "PlayStation")!.start;
  assert.ok(vsBefore.t < ps5, "a second in, the second side had not been said yet");
  assert.ok(vsAfter.t > ps5, "now looked at after the second side is named");
  // And after its figure has counted up and its bar filled (26 and 30 frames after the side lands).
  assert.ok(vsAfter.t >= ps5 + 26 / fps, "the PS5 figure has finished counting");
});

test("CARD_CHECK_SETTLE never samples inside a card's exit fade and leaves ordinary cards alone", () => {
  const seg = { kind: "beat", start: 0, end: 5, visual: { kind: "timeline", primary: "x", secondary: "", date_from: "2003-09", date_to: "2004-11" } } as never;
  const input = { segments: [seg], words: [], plan: { fps: 30, totalFrames: 150 } } as never;
  assert.equal(cardDrawnBy(input, "card0", 0, 150), TIMELINE_DRAWN_FRAMES);
  // Without both dates it is not the date card; in a vertical look it builds its own way.
  const undated = { kind: "beat", start: 0, end: 5, visual: { kind: "timeline", primary: "x", secondary: "" } } as never;
  assert.equal(cardDrawnBy({ ...(input as object), segments: [undated] } as never, "card0", 0, 150), 0);
  const vlook = { ...(input as object), plan: { fps: 30, totalFrames: 150, craft: { cards: [{ segment: 0, look: "flap" }] } } } as never;
  assert.equal(cardDrawnBy(vlook, "card0", 0, 150), 0);
  assert.equal(cardDrawnBy(input, "stamp0", 0, 150), 0);
  assert.equal(cardDrawnBy({ ...(input as object), segments: [{ kind: "beat", visual: { kind: "price", primary: "$5", secondary: "" } }] } as never, "card0", 0, 150), 0);
  // A short card (50 frames): the latest look is 50 - 8 (exit) - 4 = 38, never the 70 the date card wants.
  const inputs: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Price is fifty dollars today.",
      visual: { kind: "price", primary: "$49.99", secondary: "Base game", items: [] },
    },
    LOOP,
  ];
  const plain = shortOf(inputs);
  assert.deepEqual(cardCheckTimes(plain, 6, { settle: true }), cardCheckTimes(plain));
  // A dated card held only 50 frames: looked at 50 - 8 (exit) - 4 = 38 frames in, inside the card, not at 70.
  const dated: SegmentInput[] = [
    HOOK,
    {
      kind: "beat",
      text: "Slipped to November.",
      visual: { kind: "timeline", primary: "Release", secondary: "", date_from: "2003-09", date_to: "2004-11", items: [] },
    },
    LOOP,
  ];
  const short = shortOf(dated);
  const el = shortElements(short).elements.find((e) => e.key === "card1")!;
  const c = cardCheckTimes(
    { ...short, segments: short.segments.map((s, i) => (i === 1 ? { ...s, visual: { ...s.visual!, span: [el.from / 30, (el.from + 50) / 30] as [number, number] } } : s)) } as ShortGfxInput,
    6,
    { settle: true },
  ).find((x) => x.key === "card1")!;
  assert.equal(Math.round(c.t * 30) - el.from, 50 - 8 - 4);
});
