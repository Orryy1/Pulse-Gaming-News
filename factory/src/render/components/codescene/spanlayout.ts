// Where each pin's year-and-label box sits on the "to scale" history ruler (SpanRuler in CodeScenes.tsx).
// Pins used to alternate above and below the line, so two pins close in time on the same side (2009 DS and
// 2010 iOS on a 2004-2010 ruler) put their boxes on top of each other and QA rejected the Short twice
// (ep_20261203_bf35b62c, 4 Dec 2026). Now each box takes the first lane where it clears every box already
// placed there: above the line, below it, or a second row further below. Labels are sized to two lines so the
// second row has room, and the planner (codescene.ts) drops a ruler whose boxes cannot all be placed clear.
import { wrapText } from "../packs/fit.ts";

/** 0: above the line; 1: below it; 2: a second row below that. */
export type SpanLane = 0 | 1 | 2;

export interface SpanLabelSpot {
  /** Left edge of the box, px. */
  lx: number;
  lane: SpanLane;
  align: "left" | "center" | "right";
}

/** Space kept between two boxes in one lane, px. */
export const SPAN_LABEL_GAP = 24;
/** How far the second row below sits under the first, px: a 62 px year (65 px tall) plus two label lines. */
export const SPAN_LANE_STEP = 160;
/** Label sizes tried, largest first; every label must fit in two lines at one of them. */
export const SPAN_LABEL_SIZES = [34, 32, 30, 28, 26, 24];
/** Line height of a label (CodeScenes.tsx sets the same). */
export const SPAN_LABEL_LINE = 1.15;
/** The ruler's side margin and line inset, px (SpanRuler: left = 96). */
const RULER_LEFT = 96;
const EDGE = 32;

/** The pin box width on a board `W` wide. */
export const spanBox = (W: number) => Math.min(340, W / 3);

/** The largest label size that keeps `label` to two lines in a `box` px box; undefined when none does. */
export function spanLabelSize(label: string, box: number): number | undefined {
  for (const size of SPAN_LABEL_SIZES) {
    // Measured on regular Inter; the label is drawn at weight 800, about a tenth wider, so measure on 88% of the box.
    const lines = wrapText(label, "inter", size, box * 0.88);
    if (lines && lines.length <= 2) return size;
  }
  return undefined;
}

/**
 * Lays out the pin boxes for pins at `xs` (px, in time order) on a board `W` wide, each box `box` wide and kept 32 px
 * from the edges. Every box clears every other box in its lane when the lanes allow it (`clear`); with more close pins
 * than lanes, the extra box goes where it overlaps least and `clear` is false. Boxes that share a column read in date
 * order from the top down.
 */
export function spanLabelLayout(
  xs: number[],
  W: number,
  box: number,
): SpanLabelSpot[] & { clear: boolean } {
  const placed: { lane: SpanLane; a: number; b: number }[] = [];
  const hits = (a: number, b: number) =>
    Math.max(
      0,
      Math.min(a + box, b + box + SPAN_LABEL_GAP) -
        Math.max(a, b - SPAN_LABEL_GAP),
    );
  let clear = true;
  const spots = xs.map((x, i) => {
    const lx = Math.max(EDGE, Math.min(W - box - EDGE, x - box / 2));
    const align: SpanLabelSpot["align"] =
      lx === EDGE ? "left" : lx === W - box - EDGE ? "right" : "center";
    // Keep the old alternation as the first choice, so well-spread rulers look exactly as they did.
    const order: SpanLane[] = i % 2 === 1 ? [1, 0, 2] : [0, 1, 2];
    const overlap = (lane: SpanLane) =>
      placed
        .filter((p) => p.lane === lane)
        .reduce((sum, p) => sum + hits(lx, p.a), 0);
    let lane = order.find((l) => overlap(l) === 0);
    if (lane === undefined) {
      clear = false;
      lane = order.reduce((best, l) => (overlap(l) < overlap(best) ? l : best));
    }
    placed.push({ lane, a: lx, b: lx + box });
    return { lx, lane, align };
  });
  // Boxes that all touch one another sideways share a column; nothing else touching them, their lanes can be handed
  // out again in date order (above first, then below, then the second row) without a new clash. A chain where the
  // ends do not touch is left alone, since its ends may share a lane.
  const touch = (i: number, j: number) => hits(spots[i]!.lx, spots[j]!.lx) > 0;
  const done = new Set<number>();
  for (let i = 0; i < spots.length; i++) {
    if (done.has(i)) continue;
    const ids = spots.map((_, j) => j).filter((j) => j === i || touch(i, j));
    const column = ids.every((p) => ids.every((q) => p === q || touch(p, q)));
    const sealed = ids.every((p) =>
      spots.every((_, q) => ids.includes(q) || !touch(p, q)),
    );
    ids.forEach((j) => done.add(j));
    if (ids.length < 2 || !column || !sealed) continue;
    const lanes = ids.map((j) => spots[j]!.lane).sort((x, y) => x - y);
    ids.forEach((j, k) => (spots[j]!.lane = lanes[k]!));
  }
  return Object.assign(spots, { clear });
}

const yearOf = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return y! + ((m ?? 1) - 1) / 12 + ((dd ?? 1) - 1) / 365;
};

/**
 * Whether a ruler of these pins can be drawn on a board `W` wide with every label readable: each label fits two lines
 * and every box clears the others. The planner checks the Short board (1080), the narrowest the ruler is drawn on.
 */
export function spanFits(
  pins: Array<{ date: string; label: string }>,
  W = 1080,
): boolean {
  if (pins.length < 2) return false;
  const box = spanBox(W);
  if (pins.some((p) => spanLabelSize(p.label, box) === undefined)) return false;
  const a = yearOf(pins[0]!.date);
  const b = yearOf(pins.at(-1)!.date);
  if (!(b > a)) return false;
  const width = W - 2 * RULER_LEFT;
  const xs = pins.map(
    (p) => RULER_LEFT + ((yearOf(p.date) - a) / (b - a)) * width,
  );
  return spanLabelLayout(xs, W, box).clear;
}
