// The source chip under the hook ("CONFIRMED · XBOX WIRE"): one line that always fits the shelf. On 2 Dec 2026 two names
// with a long first one ("STUDIO DAIMON OPEN LETTER VIA GAMESRADAR+ / STEAM") ran off the right edge, and the picture
// check stopped the Short three times.
import { LOW_WIDTH } from "./layout.ts";
import { fits } from "./components/packs/fit.ts";

/** The shelf's width less the chip's own padding (22 each side), border (2 each side), dot and gap (14 each). */
export const CHIP_TEXT_WIDTH = LOW_WIDTH - 2 * 22 - 2 * 2 - 14 - 14;

const SIZES = [
  { size: 30, spacing: 2.5 },
  { size: 27, spacing: 2.5 },
  { size: 24, spacing: 1.5 },
  { size: 22, spacing: 1 },
] as const;

/** The largest type the label fits the chip at on one line, or undefined when it fits at none. */
export function chipType(label: string): { size: number; spacing: number } | undefined {
  // Accented and Asian letters are wider than the estimate says, so each counts as its widest capital.
  const wide = label.replace(/[^\x20-\x7e·]/g, "W");
  return SIZES.find((s) => fits(wide, "inter", s.size, CHIP_TEXT_WIDTH, s.spacing));
}

const tidy = (parts: string[]) => parts.map((n) => n.trim()).filter(Boolean);

/** "A / B" is two names. A slash without spaces ("r/Games", "IGN/VGC") is part of a name unless it lists three or more. */
function namesOf(source: string): string[] {
  if (/\s\/|\/\s/.test(source)) return tidy(source.split(/\s+\/\s*|\/\s+/));
  const pieces = tidy(source.split("/"));
  return pieces.length === 1 || pieces.length === 2 ? tidy([source]) : pieces;
}

/**
 * The chip's words, the fullest that fits. "A / B / C / D" reads as "A / B +2". Where that is too wide: a comma list as
 * its own names, then without the "via ..." tails, then the first name and a count, then the tag alone. Never cut inside
 * a name, and never a later name without the first: CONFIRMED is about the first. hidden is the count of names already
 * left off.
 */
export function chipLabel(tag: string, source: string, hidden = 0): string {
  const names = namesOf(source);
  if (!names.length) return tag;
  // "Take-Two Interactive Software, Inc." is one name.
  const commas = names.flatMap((n) =>
    tidy(n.split(/,\s+(?!(?:inc|ltd|llc|corp|co|plc)\b)/i)),
  );
  const lists = commas.length > names.length ? [names, commas] : [names];
  const bare = (l: string[]) => l.map((n) => n.replace(/\s+via\s+[^,]*$/i, "") || n);
  const label = (l: string[], shown: number) => {
    const left = l.length + hidden - Math.min(shown, l.length);
    return (
      tag + " · " + (l.slice(0, shown).join(" / ") + (left > 0 ? " +" + left : "")).toUpperCase()
    );
  };
  const choices = [2, 1].flatMap((shown) => [
    ...lists.map((l) => label(l, shown)),
    ...lists.map((l) => label(bare(l), shown)),
  ]);
  return choices.find((l) => chipType(l)) ?? tag;
}

/** A finished label made to fit: a plan kept from before labels were fitted can hold one that is too wide. */
export function fitLabel(label: string): string {
  if (chipType(label)) return label;
  const at = label.indexOf(" · ");
  if (at < 0) return label;
  const rest = label.slice(at + 3);
  const more = rest.match(/ \+(\d+)$/);
  return chipLabel(
    label.slice(0, at),
    more ? rest.slice(0, -more[0].length) : rest,
    more ? Number(more[1]) : 0,
  );
}
