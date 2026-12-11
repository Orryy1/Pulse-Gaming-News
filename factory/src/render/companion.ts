// LOGO_ON_WORD (owner, 9 Dec 2026: "surely should be showing Samsung TVs, Samsung logos and stuff when it's mentioned").
// The Max Payne 3 Short of 10 Dec (ep_20261210_cdba86b2) said "Rockstar made it, not Remedy" in its hook and found both
// logos, yet showed neither: on a clean Short the hook's headline holds its first seconds, so a logo said there was left
// out, and a thing was only ever tried on its first saying. A company's or an outlet's mark (mentions.ts RIDE_KINDS) now
// rides beside the headline, or a word moment, as a small chip on its word, in the top corner opposite the PULSE logo:
// the brand band, which no card, headline, inset, strip or word moment uses (src/render/layout.ts BANDS). The headline
// and the moment stay exactly as they were; the thumbnail frames stay clean.
//
// Pure: the pipeline, the graphics audit and the composition read the same box. The geometry test
// (tests/logoonword.test.ts) holds it clear of every other placement.
import { TYPE } from "./brand.ts";
import { SAFE, sourceLine } from "./layout.ts";
import { logoBox, type Box } from "./logokeepout.ts";

/** The chip: right-aligned at the safe edge, its top on the brand row's, never past COMPANION.bottom. */
export const COMPANION = {
  right: SAFE.right,
  top: SAFE.top,
  height: 120,
  minWidth: 120,
  maxWidth: 260,
  /** The light card's padding and accent border (px). */
  pad: 14,
  border: 4,
  /** Clear space kept between the chip and the honesty label's text. */
  gap: 16,
} as const;

/** The chip's box for a mark of this width over height (pure): its height fixed, its width the mark's, within limits. */
export function companionBox(aspect: number | undefined): Box {
  const inner = COMPANION.height - 2 * (COMPANION.pad + COMPANION.border);
  const a = Math.min(
    8,
    Math.max(0.5, aspect && Number.isFinite(aspect) ? aspect : 2.4),
  );
  const width = Math.min(
    COMPANION.maxWidth,
    Math.max(
      COMPANION.minWidth,
      Math.round(inner * a) + 2 * (COMPANION.pad + COMPANION.border),
    ),
  );
  return {
    left: COMPANION.right - width,
    top: COMPANION.top,
    width,
    height: COMPANION.height,
  };
}

/** The leftmost the widest chip reaches: anything in the brand band must end before it (less COMPANION.gap). */
export const COMPANION_LEFT_MIN = COMPANION.right - COMPANION.maxWidth;

/**
 * How far right the honesty label reaches (pure, px, an over-estimate): the flair chip after the PULSE wordmark (TopBar,
 * TYPE.chip, 900 weight, 18 px padding a side) and the source line under it ("SOURCE: ...", 28 px, 24 past 30 letters).
 * Bold capitals run about 0.7 em with their letter spacing, which the published 10 Dec frames bear out ("THE WHY": 195 px).
 */
export function labelReach(o: {
  chip: string;
  isRumour: boolean;
  attribution: string;
}): number {
  const chip = o.isRumour ? "RUMOR · UNCONFIRMED" : o.chip;
  const logo = logoBox("short");
  const chipRight = chip
    ? logo.left + logo.width + 22 + chip.length * (TYPE.chip * 0.7 + 2) + 36
    : 0;
  const source = sourceLine(o.attribution);
  const font = source.length > 30 ? 24 : 28;
  const sourceRight = source
    ? Math.min(
        SAFE.right,
        SAFE.left + 18 + `SOURCE: ${source}`.length * (font * 0.7 + 1.5),
      )
    : 0;
  return Math.max(chipRight, sourceRight);
}

/** Whether the honesty label leaves the chip's corner free while it shows (the opening 3 s and the loop's close). */
export function labelClearsCompanion(o: {
  chip: string;
  isRumour: boolean;
  attribution: string;
}): boolean {
  return labelReach(o) <= COMPANION_LEFT_MIN - COMPANION.gap;
}

/**
 * Whether the chip's corner is free for the whole Short: Pip the mascot (src/render/mascot.ts PIP_SHORT) and the
 * "TESTED LIVE" pill on our own-work Shorts (components/LiveProofBadge.tsx) sit there, so those Shorts get no chips.
 */
export function companionCornerFree(o: { mascot: boolean; ownWork: boolean }): boolean {
  return !o.mascot && !o.ownWork;
}
