// The clean Short (owner, 31 Oct 2026: "are our Shorts too visually crowded?"). The breakout gaming-news Shorts
// show full-bleed footage, one caption line and at most one card at a time, with no header bar, source line,
// progress rule or footer credit; ours often carried five to seven elements at once (logo, flair, source line,
// rule, footage in an inset box, game chip, CONFIRMED strip, fact card, caption, footer credit). With
// SHORTS_CLEAN (default on, and an A/B arm in src/growth.ts so retention decides):
//
// - footage and pictures are full-bleed; nothing sits in an inset box over black;
// - besides the caption, one overlay at a time: the hook's headline, a word moment, a freeze label, a filler,
//   a card, the motif sting, or one shelf device (the game chip, the CONFIRMED strip, a stat), in that order
//   of priority; a lower one is cut to the longest stretch the higher ones leave free, or dropped;
// - the header is the small Pulse mark; the flair and source line show for the first 3 s (the honesty label
//   readable while a viewer decides) and again in the loop's last 2 s (which must match frame 0); the progress
//   rule is gone;
// - on screen, a credit only where a licence asks for one (a CC BY photo or gameplay clip), small, while that
//   picture or clip shows, and the stock-footage label; the trailer credit stays in the description.
//
// Captions are unchanged. Everything here is pure, so the composition and the checks agree frame for frame.

import type { RenderPlan } from "./plan.ts";
import type { Segment } from "./timeline.ts";
import { cardWindow } from "./shortcraft.ts";
import { isEntryCard } from "./rankcard.ts";
import { peopleGroups, type PersonInset } from "./people.ts";
import { YIELDS_TO_CARD, mentionNeedFrames, type MentionKind, type MentionSlot } from "./mentions.ts";

export type OverlayKind =
  | "entry"
  | "hook"
  | "stamp"
  | "freeze"
  | "filler"
  | "card"
  | "sting"
  | "shelf"
  | "people"
  | "mention"
  | "tracklist"
  // LOGO_ON_WORD: a company's mark riding beside the hook's headline or a word moment, as a chip in the top corner
  // (src/render/companion.ts); it takes no frames from the overlays and gives way to every one but its host (arbitrate).
  // The Short upgrades (a map, a wipe, a podium: full frame) do plan round it, as round any kept overlay.
  | "companion";

/** Higher wins. A ranked Short's rank card (src/render/rankcard.ts) stays up for its whole entry: the rest gives way. */
export const PRIORITY: Record<OverlayKind, number> = {
  entry: 8,
  stamp: 7,
  hook: 6,
  freeze: 5,
  filler: 4,
  // PEOPLE_INSETS (src/render/people.ts): a person's photo lands on the word that names them, so it goes before a
  // card (which the graphics audit then moves to the free stretch beside it); the tracklist card stands in for its
  // line's own card and meets the others as a card.
  people: 3.5,
  // MENTION_* (src/render/mentions.ts): the picture of the thing a word names, on that word; it stands in for its
  // beat's card (overlaySpans leaves that card out), so it only meets the overlays above it here.
  mention: 3.3,
  tracklist: 3.2,
  card: 3,
  sting: 2,
  shelf: 1,
  // Never arbitrated: it sits in its own corner, beside the overlay that holds its word (arbitrate passes it through).
  companion: 0,
};

/** The shortest stretch a cut-down overlay keeps; shorter and it is dropped. */
export const MIN_KEEP: Record<OverlayKind, number> = {
  entry: 24,
  hook: 1,
  stamp: 1,
  freeze: 20,
  filler: 30,
  card: 24,
  sting: 20,
  shelf: 30,
  people: 45,
  mention: 36,
  tracklist: 45,
  companion: 36,
};

/** Frames the opening honesty label (flair and source line) stays up: 3 s. */
export const OPENING_LABEL_FRAMES = 90;

export interface Span {
  key: string;
  kind: OverlayKind;
  from: number;
  /** Exclusive. */
  to: number;
  /** SHORT_PIP: a card cut short for a picture-in-picture group (settleMentions); the full chrome draws it so too. */
  cut?: boolean;
  /** LOGO_ON_WORD: the frames a chip needs to be read (mentionNeedFrames); arbitrate drops one cut below it. */
  need?: number;
}

/** The shortest stretch a card cut short for a picture-in-picture group keeps (1.2 s); shorter and the group replaces it. */
export const PIP_CARD_KEEP = 36;

/** The free stretches of [from, to) once the taken spans are cut out. */
function freePieces(
  from: number,
  to: number,
  taken: Span[],
): Array<[number, number]> {
  let pieces: Array<[number, number]> = [[from, to]];
  for (const t of taken) {
    const next: Array<[number, number]> = [];
    for (const [a, b] of pieces) {
      if (t.to <= a || t.from >= b) next.push([a, b]);
      else {
        if (t.from > a) next.push([a, t.from]);
        if (t.to < b) next.push([t.to, b]);
      }
    }
    pieces = next;
  }
  return pieces;
}

/**
 * One overlay at a time: spans are placed by priority (then by start), each cut to the longest stretch the
 * ones already placed leave free, and dropped when that is under its kind's MIN_KEEP. Returns the kept spans.
 */
/** The opening frames that always show the hook's headline: frame 0 is the thumbnail. */
export const THUMB_FRAMES = 12;

/** A mention inset kept later than its word by more than this (frames) would land on the wrong words: dropped. */
export const MENTION_LATE_FRAMES = 12;
/** A receipt may land up to a second late: its attribution runs a few words ("Bloomberg's Jason Schreier reports"). */
export const MENTION_LATE: Partial<Record<MentionKind, number>> = { receipt: 30 };

export function arbitrate(input: Span[]): Span[] {
  // LOGO_ON_WORD: a chip beside the headline or a word moment is placed after the rest (below), clear of both.
  const riders = input.filter((s) => s.kind === "companion" && s.to > s.from);
  // A word moment never covers the thumbnail: one that would land in the first frames waits for them to pass.
  const spans = input.filter((s) => s.kind !== "companion").map((s) =>
    s.kind === "stamp" && s.from < THUMB_FRAMES ? { ...s, from: THUMB_FRAMES, to: s.to + (THUMB_FRAMES - s.from) } : s,
  );
  const order = [...spans].sort(
    (a, b) =>
      PRIORITY[b.kind] - PRIORITY[a.kind] ||
      a.from - b.from ||
      (a.key < b.key ? -1 : 1),
  );
  const kept: Span[] = [];
  for (const s of order) {
    if (s.to <= s.from) continue;
    const pieces = freePieces(s.from, s.to, kept);
    // The hook's headline steps aside for a word moment and comes back: every piece is kept, keyed in order.
    if (s.kind === "hook") {
      pieces.forEach(([a, b], k) => kept.push({ ...s, key: k ? `${s.key}#${k}` : s.key, from: a, to: b }));
      continue;
    }
    // The longest piece, the earliest on a tie, so a card still lands as near its word as it can.
    // A mention inset belongs on its word: it keeps the stretch that starts there (or within a beat of it), or nothing.
    const best =
      s.kind === "mention"
        ? pieces.find(([a, z]) => a - s.from <= MENTION_LATE_FRAMES && z - a >= MIN_KEEP.mention)
        : pieces.sort(
            (x, y) => y[1] - y[0] - (x[1] - x[0]) || x[0] - y[0],
          )[0];
    if (!best || best[1] - best[0] < MIN_KEEP[s.kind]) continue;
    kept.push({ ...s, from: best[0], to: best[1] });
  }
  // A chip may share its frames with the headline or a word moment it rides beside, and nothing else: past its host,
  // any overlay kept there (the collage card, a shelf device, the tracklist card) ends it; under MIN_KEEP it goes.
  const chips: Span[] = [];
  for (const r of riders) {
    let to = r.to;
    let ok = true;
    for (const k of kept) {
      if (ridesOver(k)) continue;
      if (k.from <= r.from && k.to > r.from) ok = false;
      else if (k.from > r.from && k.from < to) to = k.from;
    }
    if (ok && to - r.from >= Math.max(MIN_KEEP.companion, r.need ?? 0)) chips.push({ ...r, to });
  }
  return [...kept, ...chips].sort((a, b) => a.from - b.from);
}

/** The kept span for a key, if any. */
export const keptSpan = (kept: Span[], key: string): Span | undefined =>
  kept.find((s) => s.key === key);

/** On a clean Short, whether the flair and source line show: the opening 3 s and the loop's return to frame 0. */
export function labelShows(frame: number, loopFrom: number): boolean {
  return frame < OPENING_LABEL_FRAMES || frame >= loopFrom;
}

/** The on-screen credit a licence asks for, from a clip's provenance: CC BY gameplay names its creator. */
export function ccCredit(provenance: string | undefined): string | undefined {
  const m = String(provenance ?? "").match(
    /^Gameplay "[^"]*" by (.+?), Creative Commons Attribution licence \(CC BY\)/,
  );
  if (m) return `Gameplay: ${m[1]!.slice(0, 40)} · CC BY`;
  // An Internet Archive film under CC BY names its author too (a public-domain one needs no credit).
  const a = String(provenance ?? "").match(
    /^Archive footage from the Internet Archive \([^)]*\): "[^"]*" by (.+?), (CC BY [\d.]+); chosen/,
  );
  return a ? `Footage: ${a[1]!.slice(0, 40)} · ${a[2]} · Internet Archive` : undefined;
}

/**
 * Whether a Short is clean: off when SHORTS_CLEAN is off; on a Short in the clean-frame retention test its arm
 * decides (A clean, B the full chrome); after the test, its winner; until then, clean.
 */
export function shortsCleanFor(
  enabled: boolean,
  test: { key: string; variant: "A" | "B" } | undefined,
  winner: "A" | "B" | undefined,
): boolean {
  if (!enabled) return false;
  if (test?.key === "shorts_clean") return test.variant === "A";
  if (winner) return winner === "A";
  return true;
}

// ---- The element count ------------------------------------------------------------------------------

/** Everything that can be on a Short's frame, as spans, for the per-frame element count. */
export interface FrameModel {
  totalFrames: number;
  /** Frames the caption is up. */
  caption: Array<[number, number]>;
  /** The overlays as drawn (arbitrated on a clean Short, as planned on the old one). */
  overlays: Span[];
  /** The flair and source line (and, on the old Short, its rule): frames shown. */
  label: Array<[number, number]>;
  /** The progress rule along the top. */
  rail: Array<[number, number]>;
  /** A credit or stock label in the footer. */
  credit: Array<[number, number]>;
  /** Footage or a picture in an inset box over a dark plate. */
  inset: Array<[number, number]>;
}

const within = (f: number, list: Array<[number, number]>) =>
  list.some(([a, b]) => f >= a && f < b);

/** The elements on frame f, the logo excepted: caption, overlays, label, rule, credit and inset box, each counted once. */
export function elementsAt(m: FrameModel, f: number): string[] {
  const out: string[] = [];
  if (within(f, m.caption)) out.push("caption");
  for (const o of m.overlays) if (f >= o.from && f < o.to) out.push(o.kind);
  if (within(f, m.label)) out.push("label");
  if (within(f, m.rail)) out.push("rail");
  if (within(f, m.credit)) out.push("credit");
  if (within(f, m.inset)) out.push("inset");
  return out;
}

/** The count over a whole Short: the most on any frame, the mean, and the share of frames over two. */
export function elementStats(
  m: FrameModel,
  skip: (f: number) => boolean = () => false,
): {
  max: number;
  mean: number;
  overTwo: number;
  worst: number;
  worstAt: string[];
} {
  let max = 0;
  let sum = 0;
  let n = 0;
  let over = 0;
  let worst = 0;
  let worstAt: string[] = [];
  for (let f = 0; f < m.totalFrames; f++) {
    if (skip(f)) continue;
    const e = elementsAt(m, f);
    n++;
    sum += e.length;
    if (e.length > 2) over++;
    if (e.length > max) {
      max = e.length;
      worst = f;
      worstAt = e;
    }
  }
  return {
    max,
    mean: n ? Math.round((sum / n) * 100) / 100 : 0,
    overTwo: n ? Math.round((over / n) * 1000) / 1000 : 0,
    worst,
    worstAt,
  };
}

// ---- The spans of a Short ---------------------------------------------------------------------------


/** Frames the word moment holds (components/Stamp.tsx STAMP_FRAMES). */
const STAMP_HOLD = 84;
/** Frames the motif sting holds after the hook (Short.tsx MOTIF_STING). */
const STING_FRAMES = 30;

export interface ShortLayout {
  /** The hook's end and where the loop's return to frame 0 starts (frames). */
  hookEnd: number;
  loopFrom: number;
  totalFrames: number;
}

/** Where the hook ends and the loop's closing poster starts, as Short.tsx places them. */
export function shortLayout(segments: Segment[], fps: number, totalFrames: number, tailFrames: number): ShortLayout {
  const starts = segments.map((s, i) => (i === 0 ? 0 : Math.round(s.start * fps)));
  const ends = segments.map((_, i) => (i === segments.length - 1 ? totalFrames : starts[i + 1]!));
  const hook = segments.findIndex((s) => s.kind === "hook");
  const loop = segments.findIndex((s) => s.kind === "loop");
  const hookEnd = hook >= 0 ? ends[hook]! : Math.round(3 * fps);
  const loopStart = loop >= 0 ? starts[loop]! : totalFrames - tailFrames;
  const loopFrom = loopStart < totalFrames ? Math.max(loopStart, totalFrames - 2 * fps) : totalFrames;
  return { hookEnd, loopFrom, totalFrames };
}

/** Every overlay a Short plans, before the one-at-a-time rule: keyed as Short.tsx draws them. */
export function overlaySpans(input: {
  segments: Segment[];
  words: Array<{ text?: string; start: number }>;
  plan: Pick<RenderPlan, "fps" | "totalFrames" | "shelf" | "craft">;
  layout: ShortLayout;
  stamps: Array<{ at: number }>;
  sting: boolean | { from: number; frames: number };
  /**
   * SHORT_LAYOUTS (src/render/untemplate.ts): an opening on the full-frame picture has no headline over the hook (a
   * lower third does, for the hook only); a close that holds on the payoff has no return to the headline card.
   * Absent, today's card at both ends.
   */
  shape?: { open: "card" | "footage" | "lower"; close: "card" | "hold" };
  /** PEOPLE_INSETS: the people named, each with when their name is said (seconds). */
  people?: Array<Pick<PersonInset, "name" | "src" | "credit" | "at">>;
  /** PEOPLE_INSETS: the tracklist card; its line's own card gives way to it. */
  tracklist?: { segment: number; from: number; frames: number };
  /** MENTION_* (src/render/mentions.ts mentionSlots): the scheduled insets; each replaces the card its beat would draw. */
  mentions?: MentionSlot[];
}): Span[] {
  const { segments, words, plan, layout, stamps } = input;
  const fps = plan.fps;
  const out: Span[] = [];
  if (input.shape?.open !== "footage") out.push({ key: "hook", kind: "hook", from: 0, to: layout.hookEnd });
  if (layout.loopFrom < layout.totalFrames && input.shape?.close !== "hold")
    out.push({ key: "loop", kind: "hook", from: layout.loopFrom, to: layout.totalFrames });
  stamps.forEach((st, i) => {
    const a = Math.round(st.at * fps);
    out.push({ key: `stamp${i}`, kind: "stamp", from: a, to: a + STAMP_HOLD });
  });
  (plan.craft?.moves ?? []).forEach((m, i) => {
    if (m.kind === "freeze") out.push({ key: `freeze${i}`, kind: "freeze", from: m.at, to: m.at + m.hold + 8 });
  });
  (plan.craft?.fillers ?? []).forEach((f, i) => out.push({ key: `fill${i}`, kind: "filler", from: f.from, to: f.from + f.len }));
  // An inset meets the overlays above it before it decides on a card: the hook, word moments, freezes, fillers and the
  // people insets hold their frames, and an inset they would push off its word is not shown (its card stays).
  const blockers: Span[] = [
    ...out,
    ...peopleGroups(input.people ?? [], fps, plan.totalFrames).map((g) => ({ key: g.key, kind: "people" as const, from: g.from, to: g.to })),
  ];
  const settled = settleMentions({ segments, words, plan, mentions: input.mentions ?? [], tracklist: input.tracklist, blockers });
  segments.forEach((s, i) => {
    if (s.kind !== "beat" && s.kind !== "take") return;
    // EXPLAINERS: a line's explainer takes its card's place, card or not.
    if (!s.explainer && (!s.visual || s.visual.kind === "none" || !s.visual.primary.trim())) return;
    if (input.tracklist?.segment === i) return;
    if (settled.replaced.has(i)) return;
    const cut = settled.cut.get(i);
    if (cut) {
      out.push({ key: `card${i}`, kind: "card", from: cut.from, to: cut.to, cut: true });
      return;
    }
    const w = cardWindow(segments, words, i, fps, plan.totalFrames);
    out.push({ key: `card${i}`, kind: isEntryCard(s) ? "entry" : "card", from: w.from, to: w.from + w.len });
  });
  for (const m of settled.slots)
    out.push(
      m.companion
        ? { key: m.key, kind: "companion", from: m.from, to: m.to, need: mentionNeedFrames(m.m, input.plan.fps) }
        : { key: m.key, kind: "mention", from: m.from, to: m.to },
    );
  if (typeof input.sting === "object") out.push({ key: "sting", kind: "sting", from: input.sting.from, to: input.sting.from + input.sting.frames });
  else if (input.sting) out.push({ key: "sting", kind: "sting", from: layout.hookEnd, to: layout.hookEnd + STING_FRAMES });
  plan.shelf.forEach((it, i) => {
    if (it.device === "rail" || it.to <= it.from) return;
    out.push({ key: `shelf${i}`, kind: "shelf", from: it.from, to: it.to });
  });
  for (const g of peopleGroups(input.people ?? [], fps, plan.totalFrames))
    out.push({ key: g.key, kind: "people", from: g.from, to: g.to });
  if (input.tracklist && input.tracklist.frames > 0)
    out.push({ key: "tracklist", kind: "tracklist", from: input.tracklist.from, to: input.tracklist.from + input.tracklist.frames });
  return out;
}

/**
 * LOGO_ON_WORD: what a company's mark may ride beside as a chip when it holds the mark's word: the hook's headline (never
 * the loop's return to frame 0, which must match the thumbnail) and a word moment. A card, a freeze, a filler or a
 * people row keeps its word to itself.
 */
export const ridesOver = (b: Pick<Span, "kind" | "key">): boolean =>
  // The headline's pieces round a word moment are "hook#1", ...; the loop's are "loop", "loop#1".
  (b.kind === "hook" && (b.key === "hook" || b.key.startsWith("hook#"))) || b.kind === "stamp";

/**
 * An inset never adds a layer (the top-creator study, 18 Nov 2026: breakout Shorts carry about 0.9 overlays per 10 s and
 * Pulse already runs about 1.2): where an inset and its beat's card would overlap, one goes (pure). A logo chip or the
 * platform row gives way to the card (a fact on a card beats a picture of a name); a game, a receipt, a place or a
 * character replaces the card (the picture is the noun). Rank cards are never replaced: the inset gives way.
 */
export function settleMentions(input: {
  segments: Segment[];
  words: Array<{ text?: string; start: number }>;
  plan: Pick<RenderPlan, "fps" | "totalFrames">;
  mentions: MentionSlot[];
  tracklist?: { segment: number };
  /** Overlays above the insets (the hook, word moments, freezes, fillers, the people insets). */
  blockers?: Span[];
}): { slots: MentionSlot[]; replaced: Set<number>; cut: Map<number, { from: number; to: number }> } {
  const { segments, words, plan } = input;
  const blockers = [...(input.blockers ?? [])].sort((a, b) => a.from - b.from);
  const cards: Array<{ i: number; from: number; to: number; entry: boolean }> = [];
  segments.forEach((s, i) => {
    if (s.kind !== "beat" && s.kind !== "take") return;
    if (!s.explainer && (!s.visual || s.visual.kind === "none" || !s.visual.primary.trim())) return;
    if (input.tracklist?.segment === i) return;
    const w = cardWindow(segments, words, i, plan.fps, plan.totalFrames);
    cards.push({ i, from: w.from, to: w.from + w.len, entry: isEntryCard(s) });
  });
  const replaced = new Set<number>();
  const slots: MentionSlot[] = [];
  // LOGO_ON_WORD (owner, 9 Dec 2026: "surely should be showing Samsung TVs, Samsung logos and stuff when it's
  // mentioned"): a rider whose word the hook's headline or a word moment holds stays on its word as a chip in the top
  // corner (src/render/companion.ts) instead of being left out; the headline and the moment stay as they are. Anything
  // else that arrives while it is up, a card included, ends it; one that holds its word keeps it out.
  const ridden = (slot: MentionSlot): MentionSlot | undefined => {
    const at = slot.from;
    if (!slot.rides || !blockers.some((b) => b.from <= at && b.to > at && ridesOver(b))) return undefined;
    let to = slot.to;
    for (const b of [...blockers.filter((x) => !ridesOver(x)), ...cards]) {
      if (b.from <= at && b.to > at) return undefined;
      if (b.from > at && b.from < to) to = b.from;
    }
    if (to - at < Math.max(MIN_KEEP.companion, mentionNeedFrames(slot.m, plan.fps))) return undefined;
    return { ...slot, to, companion: true };
  };
  // The inset as it always was: on its word or a beat after it, standing in for its beat's card. Undefined: left out.
  const placed = (slot: MentionSlot): { m: MentionSlot; over: typeof cards } | undefined => {
    // Past an overlay that holds its word, by no more than the kind allows (a receipt's attribution runs a few words:
    // "Bloomberg's Jason Schreier reports"); cut short where the next one starts; never under its reading time.
    let from = slot.from;
    for (const b of blockers) if (b.from <= from && b.to > from) from = b.to;
    if (from - slot.from > (MENTION_LATE[slot.m.kind] ?? MENTION_LATE_FRAMES)) return undefined;
    // Pushed past an overlay, it still gets its reading time, up to where the next inset arrives.
    const next = input.mentions.find((x) => x.from > slot.from);
    let to = Math.min(Math.max(slot.to, from + mentionNeedFrames(slot.m, plan.fps)), next?.from ?? Infinity, plan.totalFrames);
    for (const b of blockers) if (b.from > from && b.from < to) to = b.from;
    if (to - from < Math.max(MIN_KEEP.mention, mentionNeedFrames(slot.m, plan.fps))) return undefined;
    const m = { ...slot, from, to };
    const over = cards.filter((c) => c.from < m.to && c.to > m.from);
    if (over.some((c) => c.entry) || (over.length && YIELDS_TO_CARD.has(m.m.kind))) return undefined;
    return { m, over };
  };
  for (const slot of input.mentions) {
    const got = placed(slot);
    if (!got) {
      // Left out as an inset: a rider held by the headline or a word moment still shows, as its chip.
      const rider = ridden(slot);
      if (rider) slots.push(rider);
      continue;
    }
    // SHORT_PIP: a picture-in-picture group never removes a card with time of its own (a Short's card says something
    // of its own, the "What you need" specs beside "Samsung TVs"): the card is cut to its longest stretch the groups
    // leave free, below; only a card left too short goes, as for any other inset.
    if (got.m.m.kind !== "hardware") for (const c of got.over) replaced.add(c.i);
    slots.push(got.m);
  }
  const cut = new Map<number, { from: number; to: number }>();
  for (const c of cards) {
    if (replaced.has(c.i) || c.entry) continue;
    const groups = slots.filter((sl) => sl.m.kind === "hardware" && sl.from < c.to && sl.to > c.from);
    if (!groups.length) continue;
    const best = freePieces(
      c.from,
      c.to,
      groups.map((g) => ({ key: g.key, kind: "mention" as const, from: g.from, to: g.to })),
    ).sort((x, y) => y[1] - y[0] - (x[1] - x[0]) || x[0] - y[0])[0];
    if (best && best[1] - best[0] >= PIP_CARD_KEEP) cut.set(c.i, { from: best[0], to: best[1] });
    else replaced.add(c.i);
  }
  return { slots, replaced, cut };
}

/**
 * On a Short in the full chrome (no one-at-a-time rule), the kinds that must still never cover another overlay (the
 * people insets, the mention insets and the tracklist card): each cut to the longest stretch every other planned
 * overlay leaves free, or dropped under its MIN_KEEP. The other overlays draw as planned.
 *
 * Except the shelf: in the full chrome one shelf device is up on every frame, so yielding to it left no frame free and
 * no inset, picture-in-picture group or people row was ever drawn (the SHORT_PIP proof Short, 10 Dec 2026). The shelf
 * steps back under them instead (shelfStepsBack): a tracklist card's third row reaches into the shelf band, an entry
 * slide and shadow spill past an inset's box, and a game inset over the game card says the same thing twice.
 */
export function yieldingSpans(spans: Span[], kinds: OverlayKind[]): Span[] {
  // A rider's chip (LOGO_ON_WORD) sits in its own corner: nothing gives way to it.
  const taken: Span[] = spans.filter((s) => !kinds.includes(s.kind) && s.kind !== "shelf" && s.kind !== "companion");
  const out: Span[] = [];
  const mine = spans
    .filter((s) => kinds.includes(s.kind))
    .sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind] || a.from - b.from);
  for (const s of mine) {
    const best = freePieces(s.from, s.to, [...taken, ...out]).sort((x, y) => y[1] - y[0] - (x[1] - x[0]) || x[0] - y[0])[0];
    if (best && best[1] - best[0] >= MIN_KEEP[s.kind]) out.push({ ...s, from: best[0], to: best[1] });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** The kinds the full chrome's shelf steps back under (it draws as planned otherwise). */
export const SHELF_STEPS_BACK_FOR: ReadonlySet<OverlayKind> = new Set<OverlayKind>(["mention", "people", "tracklist"]);

/**
 * The full chrome: whether the shelf steps back on frame f because a kept mention inset, people row or tracklist card
 * is up, 4 frames either side (its entry and exit), as it does under a full-width card (pure).
 */
export function shelfStepsBack(kept: ReadonlyArray<Span>, f: number): boolean {
  return kept.some((s) => SHELF_STEPS_BACK_FOR.has(s.kind) && f >= s.from - 4 && f < s.to + 4);
}

/** The frames the caption is up: from each word's start to its end plus a beat, joined across short gaps. */
export function captionSpans(words: Array<{ start: number; end: number }>, fps: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const w of words) {
    const a = Math.round(w.start * fps);
    const b = Math.round((w.end + 0.4) * fps);
    const last = out[out.length - 1];
    if (last && a - last[1] <= fps) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The frame model of a Short, old or clean, for the element count. */
export function frameModel(input: {
  clean: boolean;
  spans: Span[];
  layout: ShortLayout;
  plan: Pick<RenderPlan, "shots">;
  words: Array<{ start: number; end: number }>;
  fps: number;
  /** Per shot: whether a footer credit or label shows on it (old: every clip with a trailer credit; clean: only licensed media and stock). */
  credited: (shotIndex: number) => boolean;
}): FrameModel {
  const { clean, layout, plan } = input;
  const total = layout.totalFrames;
  return {
    totalFrames: total,
    caption: captionSpans(input.words, input.fps),
    overlays: clean ? arbitrate(input.spans) : input.spans,
    label: clean ? [[0, Math.min(total, OPENING_LABEL_FRAMES)], [layout.loopFrom, total]] : [[0, total]],
    rail: clean ? [] : [[0, total]],
    credit: plan.shots.map((s, i) => (input.credited(i) ? ([s.start, s.end] as [number, number]) : undefined)).filter((x): x is [number, number] => !!x),
    inset: clean ? [] : plan.shots.filter((s) => s.framed).map((s) => [s.start, s.end] as [number, number]),
  };
}

/** The game collage card holds at least this long when it shows (owner, 15 Nov 2026: it popped up for a second). */
export const STING_MIN_FRAMES = 75;

/**
 * Where the game collage card may show (pure): only on a spoken line that names the game, outside the hook (the
 * headline is up), starting on the name and held at least STING_MIN_FRAMES, inside that line, with at least three
 * clean wide pictures for it (never hardware). Undefined: no collage card in this Short.
 */
export function stingPlacement(o: {
  segments: Array<Pick<Segment, "kind" | "start" | "end">>;
  words: Array<{ text: string; start: number; end: number }>;
  fps: number;
  totalFrames: number;
  /** True when a run of spoken words names the game ("GTA 6", "Grand Theft Auto VI"). */
  names: (text: string) => boolean;
  pictures: number;
}): { from: number; frames: number } | undefined {
  if (o.pictures < 3) return undefined;
  const hook = o.segments.findIndex((s) => s.kind === "hook");
  const hookEnd = hook >= 0 ? o.segments[hook]!.end : 0;
  for (const seg of o.segments) {
    if (seg.kind !== "beat" && seg.kind !== "take") continue;
    if (seg.start < hookEnd - 0.05) continue;
    const ws = o.words.filter((w) => w.start >= seg.start - 0.05 && w.start < seg.end);
    for (let i = 0; i < ws.length; i++) {
      // The game's name is one to four words ("GTA 6", "Grand Theft Auto VI").
      for (let n = 1; n <= 4 && i + n <= ws.length; n++) {
        const clean = ws.slice(i, i + n).map((w) => w.text.replace(/[^\p{L}\p{N}' ]/gu, "").replace(/'s$/i, ""));
        // The name must start on this word: "Rockstar built GTA 6" names the game, but the card waits for "GTA".
        if (!o.names(clean.join(" ")) || (n > 1 && o.names(clean.slice(1).join(" ")))) continue;
        const from = Math.round(ws[i]!.start * o.fps);
        const end = Math.min(Math.round(seg.end * o.fps), o.totalFrames - 60);
        if (end - from >= STING_MIN_FRAMES) return { from, frames: Math.min(end - from, STING_MIN_FRAMES + 15) };
      }
    }
  }
  return undefined;
}
