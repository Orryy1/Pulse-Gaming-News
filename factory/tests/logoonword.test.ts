// LOGO_ON_WORD (owner, 9 Dec 2026: "surely should be showing Samsung TVs, Samsung logos and stuff when it's mentioned").
// The Max Payne 3 Short of 10 Dec (ep_20261210_cdba86b2) found Rockstar's and Remedy's logos and showed neither: both
// names were first said in the hook, where the headline holds the frame, and only a thing's first saying was ever tried.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildSegments, type SegmentInput } from "../src/render/timeline.ts";
import {
  arbitrate,
  overlaySpans,
  settleMentions,
  shortLayout,
  THUMB_FRAMES,
  yieldingSpans,
} from "../src/render/cleanframe.ts";
import {
  mentionSlots,
  RIDE_KINDS,
  type MentionInset,
} from "../src/render/mentions.ts";
import {
  COMPANION,
  companionBox,
  companionCornerFree,
  labelClearsCompanion,
} from "../src/render/companion.ts";
import {
  intersects,
  logoKeepOut,
  type Box,
} from "../src/render/logokeepout.ts";
import { PIP_SHORT } from "../src/render/mascot.ts";
import { insetBox, INSET_SIZE } from "../src/render/people.ts";
import {
  insetFrame,
  PIP_ROW,
  SHORT_PIP_EDGE,
  SHORT_PIP_TOP,
} from "../src/render/mentions.ts";
import { STRIP_TOP } from "../src/render/seriesstrip.ts";
import { ENTRY_CARD_TOP } from "../src/render/rankcard.ts";
import { boardBox } from "../src/render/components/explainers/layout.ts";
import { BANDS, HERO_TOP, SAFE } from "../src/render/layout.ts";
import {
  mentionKinds,
  mentionPlacement,
  shortMentionExtra,
} from "../src/pipeline.ts";
import { loadConfig } from "../src/config.ts";
import { auditShortGraphics } from "../src/qa/gfxaudit.ts";
import type { MentionAsset } from "../src/assets/mentions.ts";

const logo = (
  key: string,
  at: number,
  label = key,
  aspect = 1.1,
): MentionInset => ({
  kind: "logo",
  key,
  at,
  pictures: [{ src: `${key}.png`, label, aspect, logo: true }],
});

// The published Short's lines and cards, word for word.
function maxPayneShort() {
  const inputs: SegmentInput[] = [
    {
      kind: "hook",
      text: "Max Payne 3 works because Rockstar made it, not Remedy.",
    },
    {
      kind: "beat",
      text: "If you loved the first two games, the third plays differently, because Rockstar's studios around the world shared the work.",
      visual: {
        kind: "title",
        primary: "Built by Rockstar's studios",
        secondary: "Max Payne 3, 2012",
      },
    },
    {
      kind: "beat",
      text: "Remedy, the studio that created Max, came in as consultants once the game reached its final stage.",
      visual: {
        kind: "title",
        primary: "Remedy: consultants only",
        secondary: "Final stage of development",
      },
    },
    {
      kind: "beat",
      text: "Rockstar sent researchers to São Paulo several times to study the local gangs and police.",
      visual: {
        kind: "title",
        primary: "Field research in São Paulo",
        secondary: "Gangs, police, special forces",
      },
    },
    {
      kind: "beat",
      text: "Eurogamer pushed back, arguing Rockstar is better at open worlds than at a linear shooter, where its usual mechanics and difficulty missteps hurt more.",
      visual: {
        kind: "title",
        primary: "Too linear for Rockstar?",
        secondary: "Eurogamer, 7/10",
      },
    },
    {
      kind: "loop",
      text: "Remedy created Max Payne, but the third game is Rockstar's from top to bottom.",
    },
  ];
  const words = inputs
    .flatMap((s) => s.text.split(/\s+/))
    .map((w, i) => ({ text: w, start: i * 0.36, end: i * 0.36 + 0.3 }));
  const seconds = words.at(-1)!.end + 1;
  const totalFrames = Math.round(seconds * 30);
  const segments = buildSegments(inputs, words, seconds);
  const plan = {
    fps: 30,
    totalFrames,
    tailFrames: 30,
    shelf: [],
    craft: undefined,
  };
  const items: MentionAsset[] = [
    {
      kind: "logo",
      key: "logo:rockstar",
      aliases: ["Rockstar Games", "Rockstar"],
      pictures: [
        {
          file: "assets/mention_logo_0.png",
          label: "Rockstar Games",
          aspect: 1.087,
          provenance: "",
          sourceUrl: "",
        },
      ],
    },
    {
      kind: "logo",
      key: "logo:remedy",
      aliases: ["Remedy Entertainment", "Remedy"],
      pictures: [
        {
          file: "assets/mention_logo_1.png",
          label: "Remedy Entertainment",
          aspect: 0.78,
          provenance: "",
          sourceUrl: "",
        },
      ],
    },
  ];
  const cfg = {
    ...loadConfig(),
    mentionLogos: true,
    mentionOutlets: true,
    mentionMaxPerShort: 7,
  };
  return {
    inputs,
    words,
    segments,
    plan,
    items,
    cfg,
    layout: shortLayout(segments, 30, totalFrames, 30),
  };
}

const extraFor = (
  sh: ReturnType<typeof maxPayneShort>,
  o: {
    clean?: boolean;
    attribution?: string;
    isRumour?: boolean;
    mascot?: boolean;
    open?: "card" | "footage" | "lower";
  } = {},
) =>
  shortMentionExtra({
    clean: o.clean ?? true,
    open: o.open,
    mascot: o.mascot ?? false,
    ownWork: false,
    label: {
      chip: "THE WHY",
      isRumour: o.isRumour ?? false,
      attribution: o.attribution ?? "",
    },
    cards: overlaySpans({
      segments: sh.segments,
      words: sh.words,
      plan: sh.plan,
      layout: sh.layout,
      stamps: [],
      sting: false,
    }).filter((x) => x.kind === "card" || x.kind === "entry"),
    loopFrom: sh.layout.loopFrom,
    totalFrames: sh.plan.totalFrames,
  });

const keptOf = (
  sh: ReturnType<typeof maxPayneShort>,
  extra: ReturnType<typeof extraFor> | undefined,
) => {
  const { slots } = mentionPlacement(
    sh.cfg,
    { kinds: mentionKinds(sh.cfg), items: sh.items },
    sh.words,
    sh.plan,
    "short",
    [{ from: 0, to: sh.layout.hookEnd }],
    extra,
  );
  const spans = overlaySpans({
    segments: sh.segments,
    words: sh.words,
    plan: sh.plan,
    layout: sh.layout,
    stamps: [],
    sting: false,
    mentions: slots,
  });
  return { slots, spans, kept: arbitrate(spans) };
};

const wordFrame = (sh: ReturnType<typeof maxPayneShort>, re: RegExp, nth = 0) =>
  Math.round(sh.words.filter((w) => re.test(w.text))[nth]!.start * 30);

test("the Max Payne 3 Short: Rockstar's and Remedy's logos ride the hook on their words, the headline untouched", () => {
  const sh = maxPayneShort();
  const { slots, kept } = keptOf(sh, extraFor(sh));
  const chips = kept.filter((k) => k.kind === "companion");
  const said = (key: string) =>
    kept.find(
      (k) =>
        (k.kind === "companion" || k.kind === "mention") &&
        slots.find((s) => s.key === k.key)?.m.key === key,
    );
  const rockstar = said("logo:rockstar");
  const remedy = said("logo:remedy");
  assert.ok(rockstar && remedy, JSON.stringify(kept));
  // Rockstar, said deep in the hook ("because Rockstar made it"), rides the headline as a chip on its word.
  assert.equal(rockstar.kind, "companion");
  assert.equal(rockstar.from, wordFrame(sh, /^Rockstar$/));
  // Remedy ("not Remedy.") is said here a beat before the hook ends: on its word as a chip, or the inset a beat after
  // (the published Short said it 1 s before the end, and it rode: see the replay in the commit).
  const remedyWord = wordFrame(sh, /^Remedy\.$/);
  assert.ok(remedy.from >= remedyWord && remedy.from - remedyWord <= 12, JSON.stringify(remedy));
  assert.ok(rockstar.to <= remedy.from, "never two at once");
  for (const c of chips) {
    assert.ok(c.from >= THUMB_FRAMES, "the thumbnail frames stay clean");
    assert.ok(c.to - c.from >= 36, "on screen at least 1.2 s");
    assert.ok(
      c.to <= sh.layout.loopFrom,
      "never over the loop's return to frame 0",
    );
  }
  // The headline keeps its whole stretch and every card keeps its frames: the chip takes none.
  const hook = kept.filter(
    (k) => k.key === "hook" || k.key.startsWith("hook#"),
  );
  assert.deepEqual(
    hook.map((k) => [k.from, k.to]),
    [[0, sh.layout.hookEnd]],
  );
  const without = arbitrate(
    overlaySpans({
      segments: sh.segments,
      words: sh.words,
      plan: sh.plan,
      layout: sh.layout,
      stamps: [],
      sting: false,
    }),
  );
  for (const c of without.filter((k) => k.kind === "card"))
    assert.ok(
      kept.some((k) => k.key === c.key && k.from === c.from && k.to === c.to),
      `${c.key} kept as it was`,
    );
});

test("without riders (the hook alone held, as on 10 Dec) no logo shows in the hook, as a chip or an inset", () => {
  const sh = maxPayneShort();
  const { kept } = keptOf(sh, undefined);
  assert.ok(!kept.some((k) => k.kind === "companion"));
  assert.ok(
    !kept.some((k) => k.kind === "mention" && k.from < sh.layout.hookEnd),
  );
});

test("a thing is shown at its first saying that can be shown, not only at its first saying", () => {
  // Said first inside a span something holds, then again in the clear: shown the second time.
  const slots = mentionSlots([logo("logo:a", 2), logo("logo:a", 20)], {
    fps: 30,
    totalFrames: 900,
    max: 5,
    layout: "short",
    taken: [{ from: 0, to: 120 }],
  });
  assert.deepEqual(
    slots.map((s) => [s.from, s.m.key]),
    [[600, "logo:a"]],
  );
  // Shown once all the same: both sayings in the clear show the first only.
  assert.equal(
    mentionSlots([logo("logo:a", 2), logo("logo:a", 20)], {
      fps: 30,
      totalFrames: 900,
      max: 5,
      layout: "short",
    }).length,
    1,
  );
});

test("a logo goes to a saying no card holds (it gives way to cards), and the card keeps its frames", () => {
  const cards = [{ from: 0, to: 300 }];
  const slots = mentionSlots([logo("logo:a", 2), logo("logo:a", 15)], {
    fps: 30,
    totalFrames: 900,
    max: 5,
    layout: "short",
    cards,
  });
  assert.deepEqual(
    slots.map((s) => s.from),
    [450],
  );
  // A game is not held back by a card (it replaces it).
  const g: MentionInset = {
    kind: "game",
    key: "g",
    at: 2,
    pictures: [{ src: "g.jpg", label: "G" }],
  };
  assert.deepEqual(
    mentionSlots([g], {
      fps: 30,
      totalFrames: 900,
      max: 5,
      layout: "short",
      cards,
    }).map((s) => s.from),
    [60],
  );
});

test("riders: from the end of the thumbnail frames, never where the label is barred, only the kinds that ride", () => {
  const o = {
    fps: 30,
    totalFrames: 900,
    max: 5,
    layout: "short" as const,
    taken: [{ from: 0, to: 150 }],
  };
  const ride = { kinds: RIDE_KINDS, from: THUMB_FRAMES };
  // Said on frame 3, inside the thumbnail frames: rides from frame 12.
  const early = mentionSlots([logo("logo:a", 0.1)], { ...o, ride });
  assert.deepEqual(
    early.map((s) => [s.from, s.rides]),
    [[THUMB_FRAMES, true]],
  );
  // The label is barred over the first 3 s: that saying is held by the hook as before.
  assert.equal(
    mentionSlots([logo("logo:a", 1)], {
      ...o,
      ride: { ...ride, barred: [{ from: 0, to: 90 }] },
    }).length,
    0,
  );
  // A game never rides.
  const g: MentionInset = {
    kind: "game",
    key: "g",
    at: 1,
    pictures: [{ src: "g.jpg", label: "G" }],
  };
  assert.equal(mentionSlots([g], { ...o, ride }).length, 0);
});

test("a rider becomes a chip only where the hook's headline or a word moment holds its word", () => {
  const sh = maxPayneShort();
  const plan = sh.plan;
  const at = (f: number) => ({
    key: "mention0",
    from: f,
    to: f + 60,
    m: logo("logo:a", f / 30),
    rides: true,
  });
  const settle = (
    blockers: Parameters<typeof settleMentions>[0]["blockers"],
    slot = at(300),
  ) =>
    settleMentions({
      segments: [],
      words: [],
      plan,
      mentions: [slot],
      blockers,
    }).slots;
  // A word moment holds it: a chip on its word.
  assert.deepEqual(
    settle([{ key: "stamp0", kind: "stamp", from: 280, to: 364 }]).map((s) => [
      s.from,
      s.companion,
    ]),
    [[300, true]],
  );
  // The loop's return to frame 0 holds it: left out (the close must match the thumbnail).
  assert.equal(
    settle([{ key: "loop", kind: "hook", from: 280, to: 400 }]).length,
    0,
  );
  // A freeze holds it: left out.
  assert.equal(
    settle([{ key: "freeze0", kind: "freeze", from: 280, to: 400 }]).length,
    0,
  );
  // A freeze arriving while it is up ends it, when it has had its reading time.
  assert.deepEqual(
    settle([
      { key: "hook", kind: "hook", from: 0, to: 340 },
      { key: "freeze0", kind: "freeze", from: 340, to: 400 },
    ]).map((s) => [s.from, s.to, s.companion]),
    [[300, 340, true]],
  );
  // Not a rider: left out, as before.
  assert.equal(
    settle([{ key: "stamp0", kind: "stamp", from: 280, to: 364 }], {
      ...at(300),
      rides: false,
    }).length,
    0,
  );
  // Free of every overlay: an ordinary inset.
  assert.deepEqual(
    settle([]).map((s) => s.companion),
    [undefined],
  );
});

test("a wide label, a rumour, Pip, our own work or the full chrome: no chip where the corner is taken", () => {
  const sh = maxPayneShort();
  // A wide source line over the first 3 s: Rockstar (said at 1.4 s) is not a chip; Remedy, after the label fades, is.
  const wide = keptOf(
    sh,
    extraFor(sh, {
      attribution: "Source: Rockstar Games / VG247 / Eurogamer / Steam",
    }),
  ).kept;
  const chips = wide.filter((k) => k.kind === "companion");
  assert.ok(
    chips.every((c) => c.from >= 90),
    JSON.stringify(chips),
  );
  // Rockstar's hook saying sits under the label: nothing on it. Remedy, said after the label, still shows on its word
  // (here a beat before the hook ends, so as the inset a beat after it).
  const { slots: wideSlots } = mentionPlacement(
    sh.cfg,
    { kinds: mentionKinds(sh.cfg), items: sh.items },
    sh.words,
    sh.plan,
    "short",
    [{ from: 0, to: sh.layout.hookEnd }],
    extraFor(sh, { attribution: "Source: Rockstar Games / VG247 / Eurogamer / Steam" }),
  );
  const shownAs = (key: string) =>
    wide.find((k) => wideSlots.find((s) => s.key === k.key)?.m.key === key);
  assert.ok(!wide.some((k) => (k.kind === "companion" || k.kind === "mention") && k.from < 90));
  const remedy = shownAs("logo:remedy");
  assert.ok(remedy && remedy.from - wordFrame(sh, /^Remedy\.$/) <= 12, JSON.stringify(wide));
  // An opening on the full-frame footage has no headline to ride beside: no riders, and nothing in its hook.
  assert.equal(extraFor(sh, { open: "footage" }).ride, undefined);
  assert.ok(
    !labelClearsCompanion({
      chip: "THE WHY",
      isRumour: false,
      attribution: "Source: Rockstar Games / VG247 / Eurogamer / Steam",
    }),
  );
  assert.ok(
    labelClearsCompanion({
      chip: "THE WHY",
      isRumour: false,
      attribution: "Source: IGN",
    }),
  );
  assert.ok(
    labelClearsCompanion({
      chip: "BY THE NUMBERS",
      isRumour: false,
      attribution: "",
    }),
  );
  assert.ok(
    !labelClearsCompanion({ chip: "RUMOR", isRumour: true, attribution: "" }),
  );
  // Pip the mascot or the TESTED LIVE pill holds the corner; the full chrome has no riders at all.
  assert.ok(
    !companionCornerFree({ mascot: true, ownWork: false }) &&
      !companionCornerFree({ mascot: false, ownWork: true }),
  );
  assert.equal(extraFor(sh, { mascot: true }).ride, undefined);
  assert.equal(extraFor(sh, { clean: false }).ride, undefined);
  assert.ok(
    !keptOf(sh, extraFor(sh, { clean: false })).kept.some(
      (k) => k.kind === "companion",
    ),
  );
});

test("nothing gives way to a chip: the insets keep their frames and the chip yields", () => {
  const spans = [
    { key: "mention0", kind: "companion" as const, from: 100, to: 160 },
    { key: "people0", kind: "people" as const, from: 120, to: 220 },
  ];
  assert.deepEqual(
    yieldingSpans(spans, ["people"]).map((s) => [s.from, s.to]),
    [[120, 220]],
  );
  // On the clean frame the people row keeps every frame; the chip, cut to 20 frames by it, goes.
  assert.deepEqual(
    arbitrate(spans).map((s) => [s.key, s.from, s.to]),
    [["people0", 120, 220]],
  );
});

test("the chip's corner: in the brand band, clear of the logo and every other placement, for any mark", () => {
  const others: Array<[string, Box]> = [
    ["logo keep-out", logoKeepOut("short")],
    [
      "series strip",
      {
        left: SAFE.left,
        top: STRIP_TOP,
        width: SAFE.right - SAFE.left,
        height: 84,
      },
    ],
    [
      "ranked entry card",
      {
        left: SAFE.left,
        top: ENTRY_CARD_TOP,
        width: SAFE.right - SAFE.left,
        height: 400,
      },
    ],
    ["explainer board", boardBox("tall")],
    [
      "picture-in-picture row",
      {
        left: SHORT_PIP_EDGE,
        top: SHORT_PIP_TOP,
        width: 1080 - 2 * SHORT_PIP_EDGE,
        height: PIP_ROW,
      },
    ],
    [
      "mention inset",
      {
        left: insetFrame("short").right - 460,
        top: insetFrame("short").top,
        width: 460,
        height: 400,
      },
    ],
    [
      "hero band",
      {
        left: SAFE.left,
        top: HERO_TOP,
        width: SAFE.right - SAFE.left,
        height: 500,
      },
    ],
    [
      "word moment",
      { left: SAFE.left, top: 760, width: SAFE.right - SAFE.left, height: 300 },
    ],
  ];
  for (let n = 1; n <= 3; n++)
    for (let k = 0; k < n; k++) {
      const b = insetBox(n, k);
      others.push([
        `person inset ${k + 1} of ${n}`,
        { left: b.left, top: b.top, width: INSET_SIZE, height: INSET_SIZE },
      ]);
    }
  for (const aspect of [0.3, 0.5, 0.78, 1, 1.087, 2.4, 4, 8.8, 20, undefined]) {
    const box = companionBox(aspect);
    assert.ok(
      box.top >= BANDS.brand[0] && box.top + box.height <= BANDS.brand[1],
      "inside the brand band",
    );
    assert.ok(
      box.left + box.width <= SAFE.right &&
        box.width <= COMPANION.maxWidth &&
        box.width >= COMPANION.minWidth,
    );
    for (const [name, o] of others)
      assert.ok(
        !intersects(box, o),
        `the chip (aspect ${aspect}) meets the ${name}`,
      );
  }
  // Pip and the TESTED LIVE pill do sit there: companionCornerFree keeps chips off those Shorts.
  assert.ok(
    intersects(companionBox(1), {
      left: PIP_SHORT.left,
      top: PIP_SHORT.top,
      width: PIP_SHORT.size,
      height: PIP_SHORT.size,
    }),
  );
});

test("the graphics audit reads a chip as the inset it stands for, and finds nothing wrong with it", () => {
  const sh = maxPayneShort();
  const { slots } = keptOf(sh, extraFor(sh));
  const audit = auditShortGraphics({
    segments: sh.segments,
    words: sh.words,
    plan: sh.plan,
    stamps: [],
    clean: true,
    headline: "Max Payne 3 is Rockstar's game",
    narration: sh.inputs.map((s) => s.text).join(" "),
    sources: "",
    mentions: slots,
  });
  const chips = slots.filter((s) => s.from < sh.layout.hookEnd);
  assert.ok(chips.length >= 2);
  for (const c of chips)
    assert.ok(
      !audit.findings.some((f) => f.key === c.key),
      JSON.stringify(audit.findings.filter((f) => f.key === c.key)),
    );
});

test("the Short draws each chip from the kept spans, in its own corner", () => {
  const short = fs.readFileSync(
    path.join(import.meta.dirname, "..", "src/render/Short.tsx"),
    "utf8",
  );
  assert.match(
    short,
    /\.filter\(\(k\) => k\.kind === "companion"\)[\s\S]{0,400}<MentionCompanionView m=\{mention\.m\}/,
  );
});

test("a chip shares frames only with its host: past the headline, any overlay kept there ends it", () => {
  const hook = { key: "hook", kind: "hook" as const, from: 0, to: 127 };
  const chip = { key: "mention1", kind: "companion" as const, from: 98, to: 182 };
  // Alone after the headline: it keeps its hold.
  assert.deepEqual(arbitrate([hook, chip]).find((k) => k.key === "mention1"), chip);
  // The collage card at the headline's end: the chip ends there (here too short to stay, so it goes).
  const sting = { key: "sting", kind: "sting" as const, from: 127, to: 157 };
  assert.ok(!arbitrate([hook, chip, sting]).some((k) => k.key === "mention1"));
  // A shelf device a little later: the chip ends where it starts; the device keeps every frame.
  const shelf = { key: "shelf1", kind: "shelf" as const, from: 150, to: 300 };
  const kept = arbitrate([hook, chip, shelf]);
  assert.deepEqual(kept.find((k) => k.key === "mention1"), { ...chip, to: 150 });
  assert.deepEqual(kept.find((k) => k.key === "shelf1"), shelf);
  // The headline's pieces round a word moment are hosts too; the loop's return to frame 0 never is.
  const pieces = arbitrate([hook, { key: "stamp0", kind: "stamp", from: 40, to: 70 }, { ...chip, from: 80, to: 120 }]);
  assert.ok(pieces.some((k) => k.key === "mention1"));
  assert.ok(!arbitrate([{ key: "loop", kind: "hook", from: 0, to: 200 }, chip]).some((k) => k.key === "mention1"));
});

test("an outlet rider never takes a saying a card would cut short", () => {
  const outlet: MentionInset = { kind: "outlet", key: "outlet:e", at: 3, pictures: [{ src: "e.png", label: "Eurogamer", aspect: 8.8, logo: true }] };
  const later = { ...outlet, at: 20 };
  const slots = mentionSlots([outlet, later], {
    fps: 30,
    totalFrames: 900,
    max: 5,
    layout: "short",
    taken: [{ from: 0, to: 150 }],
    cards: [{ from: 100, to: 300 }],
    ride: { kinds: RIDE_KINDS, from: THUMB_FRAMES },
  });
  // At frame 90 a card arrives 10 frames later: no room to read it, so its next saying (frame 600) is the one.
  assert.deepEqual(slots.map((s) => s.from), [600]);
});

test("the TESTED LIVE pill sits in the chip's corner (so own-work Shorts get no chips)", () => {
  // components/LiveProofBadge.tsx: top SAFE.top + 8, right-aligned at SAFE.right, about 40 px high.
  const pill: Box = { left: SAFE.right - 240, top: SAFE.top + 8, width: 240, height: 40 };
  assert.ok(intersects(companionBox(1), pill));
  const badge = fs.readFileSync(path.join(import.meta.dirname, "..", "src/render/components/LiveProofBadge.tsx"), "utf8");
  assert.match(badge, /format === "short" \? SAFE\.top \+ 8/);
  assert.match(badge, /format === "short" \? 1080 - SAFE\.right/);
});

test("a long video: a thing first said where a sentence graphic holds the frame shows at its next free saying", () => {
  const g = (at: number): MentionInset => ({ kind: "game", key: "g", at, pictures: [{ src: "g.jpg", label: "G" }] });
  const slots = mentionSlots([g(10), g(40)], {
    fps: 30,
    totalFrames: 3000,
    max: 5,
    layout: "long",
    taken: [{ from: 280, to: 500 }],
  });
  assert.deepEqual(slots.map((s) => s.from), [1200]);
});

test("a chip cut below its reading time by an overlay past its host goes, not a too-short flash", () => {
  const hook = { key: "hook", kind: "hook" as const, from: 0, to: 127 };
  const chip = { key: "mention1", kind: "companion" as const, from: 98, to: 182, need: 50 };
  const shelf = { key: "shelf1", kind: "shelf" as const, from: 140, to: 300 };
  // 42 frames left: above MIN_KEEP (36) but under its 50-frame read, so it goes.
  assert.ok(!arbitrate([hook, chip, shelf]).some((k) => k.key === "mention1"));
  assert.ok(arbitrate([hook, { ...chip, need: 40 }, shelf]).some((k) => k.key === "mention1" && k.to === 140));
});
