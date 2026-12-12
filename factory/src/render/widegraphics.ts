import { titleLines } from "./longplan.ts";
import { fitBlock } from "./components/packs/fit.ts";
import { ANTON, fitText, textEm } from "./components/motifs/franchises/shared.ts";

// 1920 × 1080 canvas. The left third is free to grow to x=1352 and the
// picture source starts at x=1384. Keep the chapter tag inside the 150px
// band used by the explainer packs (72px bottom margin + 72px tag).
const titles = {
  intro:  { width: 1320, height: 318, maxSize: 154 },
  winner: { width: 1200, height: 224, maxSize: 110 },
  entry:  { width: 864,  height: 168, maxSize: 96 },
  tag:    { width: 860,  height: 60,  maxSize: 36 },
} as const;
export type WideRole = keyof typeof titles;

// Anton's measured advances for all supported capitals. Reserve a full em for
// unrecognised glyphs and a small amount of extra space for font fallback.
const face = { ...ANTON, avg: 1.04 };

export function wideTitle(title: string, role: WideRole, availableHeight = Infinity) {
  const { width, maxSize } = titles[role];
  const height = Math.min(availableHeight, titles[role].height);
  const text = title.trim().replace(/\s+/g, " ").toUpperCase();
  const leading = 1.04;
  const room = width * 0.96;
  const balanced = fitText(text, face, {
    width: room, height, maxLines: 2, lineHeight: leading, minSize: 1, maxSize,
  });
  // Preserve series/subtitle and franchise/ranked breaks when they are
  // readable. A short prefix like "NEWS:" should not strand a long subtitle.
  if (role !== "tag" && balanced.lines.length === 2) {
    // A short series name can sit intact above RANKED. Keep the larger balanced
    // treatment for long descriptions such as a full ranking criterion.
    if (role === "intro" && text.endsWith(" RANKED")) {
      const series = text.slice(0, -7);
      const size = Math.floor(Math.min(maxSize, room / textEm(series, face),
        room / textEm("RANKED", face), height / (2 * leading)));
      if (size >= balanced.size * .80) return { lines: [series, "RANKED"], size, width, leading };
    }
    const lines = titleLines(text);
    if (lines.length === 2) {
      const em = Math.max(...lines.map((line) => textEm(line, face)));
      const size = Math.floor(Math.min(maxSize, room / em, height / (2 * leading)));
      if (size >= balanced.size * 0.90) return { lines, size, width, leading };
    }
  }
  return { ...balanced, width, leading };
}

/** The timeline and speaker overlays reserve exactly 290px above the 72px margin. */
export function entryLayout(text: string, details: string, line: string) {
  const meta = fitBlock(details.toUpperCase(), "inter", {
    maxWidth: 844, maxLines: 2, sizes: [24, 22, 20, 18, 16], spacing: 1,
  });
  const verdict = fitBlock(line.toUpperCase(), "inter", {
    maxWidth: 796, maxLines: 2, sizes: [26, 24, 22, 20, 18, 16], spacing: 1,
  });
  const metaHeight = details ? Math.ceil(meta.lines.length * meta.size * 1.1) + 12 : 0;
  const verdictHeight = line ? Math.ceil(verdict.lines.length * verdict.size * 1.1) + 28 : 0;
  const title = wideTitle(text, "entry", 290 - metaHeight - verdictHeight);
  return { title, meta, verdict };
}

export function entryFoldEnd(frames: number): number {
  return Math.min(240, Math.max(60, frames - 30)) + 14;
}

/** The outgoing type clears first. The accent moves continuously through the hand-off. */
export function entryExposure(frame: number, frames: number) {
  const remaining = entryFoldEnd(frames) - frame;
  const ramp = (n: number) => Math.min(1, Math.max(0, n / 7));
  return { full: ramp(remaining - 7), tag: ramp(7 - remaining) };
}
