// The outro's "our pick" banner (src/render/Long.tsx OutroCard).

import type { LongShot } from "./longplan.ts";

/**
 * Whether the banner naming the winner may be on screen at a frame: not over another entry's picture, which a closing
 * line about that entry brings up (3 Dec 2026: "OUR PICK: Deep Rock Galactic" over It Takes Two). Pictures of no entry,
 * and drawn ones, are nobody else's.
 */
export function bannerFits(
  shots: ReadonlyArray<Pick<LongShot, "start" | "end" | "media">>,
  images: ReadonlyArray<{ beatIndex?: number }>,
  clips: ReadonlyArray<{ beatIndex?: number }>,
  winner: number,
  frame: number,
): boolean {
  const m = shots.find((x) => frame >= x.start && frame < x.end)?.media;
  const entry = m?.type === "clip" ? clips[m.index]?.beatIndex : m?.type === "image" ? images[m.index]?.beatIndex : m?.entry;
  return winner < 0 || entry === undefined || entry === winner;
}
