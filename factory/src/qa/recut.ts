// A long video that fails the release gate is cut again without the media its review scored 0 (src/qa/releaseGate.ts),
// on its own or from /admin/retry?recut=1. The lines that loses are searched for again: on 3 Dec 2026 the co-op ranking
// went from 8% wrong to 11% because its recut only dropped clips, and the bare lines fell to blank cards.

import type { Episode } from "../episodes.ts";
import { addDays, dayKey, localTime } from "../lanes.ts";
import { pictureKey } from "../render/stillcap.ts";
import type { GateResult, ScoredShot } from "./releaseGate.ts";

type Assets = NonNullable<Episode["assets_json"]>;

/** How many times a film that fails the gate is cut again before it is rejected. */
export const MAX_RECUTS = 2;

/** A clip that is out of the film keeps its place in the list, which graphics number, but belongs to no chapter. */
export const RETIRED_ENTRY = -1;

type ShotScore = Pick<ScoredShot, "index" | "score">;

/** The files behind the shots scored 0. One that also serves another line well (2 or 3) stays. */
export function wrongFiles(
  shots: ShotScore[],
  assets: Pick<Assets, "longPlan" | "longPlanVisualInputs" | "clips" | "images">,
): string[] {
  const wrong = new Set<string>();
  const good = new Set<string>();
  for (const shot of shots) {
    if (shot.score !== 0 && !(shot.score !== undefined && shot.score >= 2)) continue;
    const media = assets.longPlan?.shots[shot.index]?.media;
    const file =
      media?.type === "clip"
        ? (assets.longPlanVisualInputs?.files[media.index] ?? assets.clips?.[media.index]?.file)
        : media?.type === "image"
          ? assets.images?.[media.index]?.file
          : undefined;
    if (file) (shot.score === 0 ? wrong : good).add(file);
  }
  return [...wrong].filter((f) => !good.has(f));
}

/** Where a 0 can be put right by other media: the wrong files, and the graphics to leave out ("entry:moment"). */
export function wrongMedia(shots: ShotScore[], assets: Assets): { files: string[]; graphics: string[] } {
  const graphics = shots.flatMap((x) => {
    const m = assets.longPlan?.shots[x.index]?.media;
    return x.score === 0 && m?.type === "filler" && m.entry !== undefined ? [`${m.entry}:${m.index}`] : [];
  });
  return { files: wrongFiles(shots, assets), graphics: [...new Set(graphics)] };
}

/** The assets for a recut: the wrong media out for good, everything placed by it or around it made again. Pure. */
export function recutWithout(
  assets: Assets,
  wrong: { files: string[]; graphics: string[] },
  earlier: Assets["releaseRepair"],
  recuts: number,
): Assets {
  const out = new Set([...(earlier?.excludedFiles ?? []), ...wrong.files]);
  const next: Assets = { ...assets };
  if (next.clips)
    next.clips = next.clips.map((c) => (out.has(c.file) ? { ...c, beatIndex: RETIRED_ENTRY, moment: undefined } : c));
  const sources = new Set(earlier?.excludedSources ?? []);
  if (next.images)
    next.images = next.images.filter((i) => {
      if (!out.has(i.file)) return true;
      // Only an address that stands for one picture: a trailer's stands for every frame cut from it.
      if (i.sourceUrl && !pictureKey(i).startsWith("f:")) sources.add(i.sourceUrl);
      return false;
    });
  if (wrong.graphics.length) next.quietMoments = [...new Set([...(next.quietMoments ?? []), ...wrong.graphics])];
  // The plan; the search for bare lines; the checks of the graphics it may add; and what points at pictures by number.
  for (const k of ["longPlan", "filled", "graphicsPrepass", "annotations", "textDetails", "preRenderChecked"] as const)
    delete next[k];
  next.releaseRepair = { excludedFiles: [...out], ...(sources.size ? { excludedSources: [...sources] } : {}), recuts };
  return next;
}

type Recuttable = Pick<Episode, "status" | "lane" | "assets_json" | "qa_json" | "script_json" | "last_error"> & {
  youtube_video_id: string | null;
};

/**
 * /admin/retry?recut=1: a long video the release gate itself rejected, cut again from its own script and voice. One the
 * owner rejected, or that passed the gate, is never brought back. Pure.
 */
export function recutAssets(ep: Recuttable): Assets | undefined {
  if (ep.status !== "rejected" || ep.lane !== "longform" || ep.youtube_video_id) return undefined;
  if (!ep.script_json || !ep.assets_json?.audio) return undefined;
  const release = ep.qa_json?.release as GateResult | undefined;
  // transition() to "rejected" by hand clears last_error; the gate's own leaves its reasons there.
  if (release?.pass !== false || !release.shots?.length || ep.last_error !== release.reasons.join(", ")) return undefined;
  return recutWithout(ep.assets_json, wrongMedia(release.shots, ep.assets_json), undefined, 1);
}

/** A recut is searched, rendered around the Shorts and reviewed: it needs a working day. */
const RECUT_LEAD_HOURS = 8;

/** The same local hour on the first day with time to make it that no other video holds. */
export function nextSameHour(slot: Date, now: Date, taken: Date[], timeZone: string): Date {
  const hhmm = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(slot);
  const held = new Set(taken.map((t) => t.getTime()));
  const today = dayKey(now, timeZone);
  for (let d = 0; ; d++) {
    const at = localTime(addDays(today, d), hhmm, timeZone);
    if (at.getTime() >= now.getTime() + RECUT_LEAD_HOURS * 3_600_000 && !held.has(at.getTime())) return at;
  }
}
