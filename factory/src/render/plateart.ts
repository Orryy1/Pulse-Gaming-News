// What stands behind a line with no picture of its own, instead of the near-black card: the chapter's own game art, out
// of focus (3 Dec 2026: the co-op ranking's blank cards were half of what its release check called wrong).

const PLATE_ART = ["hero", "screenshot", "header"];

/**
 * The picture for a plate shot of a chapter: its game's own wide art, a different one for each plate of the film while
 * they last. Never a photo, a portrait, a character's picture or another chapter's. Undefined: the plain card.
 */
export function plateArt(
  images: ReadonlyArray<{ beatIndex?: number; kind: string; aspect: number; moment?: number; named?: string; credit?: string }>,
  entry: number | undefined,
  nth: number,
): number | undefined {
  if (entry === undefined) return undefined;
  const own = images
    .map((im, k) => ({ im, k }))
    .filter(({ im }) => im.beatIndex === entry && PLATE_ART.includes(im.kind) && im.aspect >= 1.2 && !im.named && !im.credit)
    .sort((a, b) => Number(a.im.moment !== undefined) - Number(b.im.moment !== undefined) || PLATE_ART.indexOf(a.im.kind) - PLATE_ART.indexOf(b.im.kind) || a.k - b.k);
  return own.length ? own[nth % own.length]!.k : undefined;
}
