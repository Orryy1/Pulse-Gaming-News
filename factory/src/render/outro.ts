// The outro's "our pick" banner (src/render/Long.tsx OutroCard).

import type { LongShot } from "./longplan.ts";

/**
 * The frame of the outro at which the banner naming the winner goes: its first shot of another entry, which a closing
 * line about that entry brings up (3 Dec 2026: "OUR PICK: Deep Rock Galactic" over It Takes Two). Pictures of no entry,
 * and drawn ones, are nobody else's. Undefined: it stays to the end.
 */
export function bannerUntil(
  shots: ReadonlyArray<Pick<LongShot, "start" | "end" | "media">>,
  images: ReadonlyArray<{ beatIndex?: number }>,
  clips: ReadonlyArray<{ beatIndex?: number }>,
  winner: number,
  from: number,
): number | undefined {
  const other = shots.find(({ end, media: m }) => {
    if (end <= from) return false;
    const entry = m.type === "clip" ? clips[m.index]?.beatIndex : m.type === "image" ? images[m.index]?.beatIndex : m.entry;
    return entry !== undefined && entry !== winner;
  });
  return other && Math.max(0, other.start - from);
}
