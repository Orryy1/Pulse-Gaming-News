// The PULSE logo bug's keep-out (9 Dec 2026): the logo mark and the PULSE. wordmark sit at the top left of every Short
// (1080x1920, components/Overlays.tsx TopBar) and every long video (1920x1080, Long.tsx Brand). No other graphic may put
// words or a panel inside the box round them: on 9 Dec a 3D card's heading sat under the logo, the final check failed 16
// Shorts for it and two production slots stood blocked. Both brand rows take their geometry from here, so the box and
// the logo cannot drift apart. Pure: the geometry test (tests/logokeepout.test.ts) holds every card placement to it.
import { TYPE } from "./brand.ts";
import { SAFE } from "./layout.ts";

export type Frame = "short" | "long";
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The brand row on each frame: where it starts, the logo mark's size, the gap and the wordmark's font size. */
export const LOGO_BUG = {
  short: {
    left: SAFE.left,
    top: SAFE.top,
    row: 72,
    mark: 64,
    radius: 16,
    gap: 18,
    font: TYPE.brand,
  },
  long: { left: 96, top: 44, row: 52, mark: 52, radius: 13, gap: 16, font: 44 },
} as const;

/** The frame sizes the boxes are measured on. */
export const FRAME_SIZE: Record<Frame, { width: number; height: number }> = {
  short: { width: 1080, height: 1920 },
  long: { width: 1920, height: 1080 },
};

/** Anton capitals run about 0.52 em wide; 0.56 keeps a margin for the wider letters (as layout.ts headlineLines). */
const ANTON_EM = 0.56;
/** The wordmark is "PULSE." with 2 px letter spacing. */
const WORDMARK = "PULSE.";
const LETTER_SPACING = 2;

/** Clear space kept round the logo on every side, in px of the frame it is on. */
export const KEEPOUT_PAD = 24;

/** The logo mark and wordmark as drawn: the mark, the gap, then the wordmark, centred in the row. */
export function logoBox(frame: Frame): Box {
  const b = LOGO_BUG[frame];
  const word = WORDMARK.length * (b.font * ANTON_EM + LETTER_SPACING);
  return {
    left: b.left,
    top: b.top,
    width: b.mark + b.gap + word,
    height: Math.max(b.row, b.mark),
  };
}

/** The logo plus its clear space: nothing but the brand row's own pieces may draw inside it. */
export function logoKeepOut(frame: Frame): Box {
  const l = logoBox(frame);
  return {
    left: Math.max(0, l.left - KEEPOUT_PAD),
    top: Math.max(0, l.top - KEEPOUT_PAD),
    width: l.width + 2 * KEEPOUT_PAD,
    height: l.height + 2 * KEEPOUT_PAD,
  };
}

/** True when two boxes share any area (touching edges do not count). */
export function intersects(a: Box, b: Box): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

/** True when a graphic's box stays out of the logo's keep-out on that frame. */
export function clearOfLogo(box: Box, frame: Frame): boolean {
  return !intersects(box, logoKeepOut(frame));
}

/** The lowest top a full-width graphic at the left edge may use on a frame: just under the keep-out. */
export function topUnderLogo(frame: Frame): number {
  const k = logoKeepOut(frame);
  return k.top + k.height;
}
