// A long video that fails the release gate is cut again without the media its review scored 0 (src/qa/releaseGate.ts),
// on its own or from /admin/retry?recut=1. The lines that loses are searched for again: on 3 Dec 2026 the co-op ranking
// went from 8% wrong to 11% because its recut only dropped clips, and the bare lines fell to blank cards.

import type { Episode } from "../episodes.ts";
import { addDays, dayKey, localTime } from "../lanes.ts";
import type { MomentFiller, ReconFillerData } from "../render/fillerplan.ts";
import { pictureKey } from "../render/stillcap.ts";
import type { GateResult, ScoredShot } from "./releaseGate.ts";

type Assets = NonNullable<Episode["assets_json"]>;
interface Script {
  entries?: Array<{ rank: number; moments?: Array<{ filler?: MomentFiller }> }>;
}

/** How many times a film that fails the gate is cut again before it is rejected. */
export const MAX_RECUTS = 2;

type ShotScore = Pick<ScoredShot, "index" | "score" | "unsafe"> & { seconds?: number };

/** A clip by any of its names: the render plays a copy with its sound mixed in (clip_3.sound.mp4) under another name. */
export const clipKey = (file: string): string => file.replace(/(?:\.(?:sound|sfx))?\.[a-z0-9]+$/i, "");

/**
 * The media behind the shots scored 0. One that serves another line well (2 or 3) for longer stays, unless it is unsafe:
 * a clip filed under the wrong game looked right once and wrong once (a dungeon fight as Deep Rock, 3 Dec 2026).
 */
export function wrongFiles(
  shots: ShotScore[],
  assets: Pick<Assets, "longPlan" | "longPlanVisualInputs" | "clips" | "images">,
): string[] {
  const wrong = new Map<string, number>();
  const good = new Map<string, number>();
  const add = (to: Map<string, number>, file: string, s: ShotScore) => to.set(file, (to.get(file) ?? 0) + (s.seconds ?? 1));
  const unsafe = new Set<string>();
  const stored = new Map((assets.clips ?? []).map((c) => [clipKey(c.file), c.file]));
  for (const shot of shots) {
    if (shot.score === undefined || shot.score === 1) continue;
    const media = assets.longPlan?.shots[shot.index]?.media;
    const played =
      media?.type === "clip" ? (assets.longPlanVisualInputs?.files[media.index] ?? assets.clips?.[media.index]?.file) : undefined;
    const file = played ? (stored.get(clipKey(played)) ?? played) : media?.type === "image" ? assets.images?.[media.index]?.file : undefined;
    if (!file) continue;
    if (shot.unsafe) unsafe.add(file);
    add(shot.score === 0 ? wrong : good, file, shot);
  }
  return [...wrong.keys()].filter((f) => unsafe.has(f) || wrong.get(f)! >= (good.get(f) ?? 0));
}

/** What the review scored 0: files, and fillers drawn for a line ("entry:moment"). */
export function wrongMedia(shots: ShotScore[], assets: Assets): { files: string[]; fillers: string[] } {
  const fillers = shots.flatMap((x) => {
    const m = assets.longPlan?.shots[x.index]?.media;
    return x.score === 0 && m?.type === "filler" && m.entry !== undefined ? [`${m.entry}:${m.index}`] : [];
  });
  return { files: wrongFiles(shots, assets), fillers: [...new Set(fillers)] };
}

/**
 * The assets and script for a recut: the wrong media gone for good, its lines bare so they are searched for again, and
 * everything made from the old lists made again. Pure.
 */
export function recutWithout(
  assets: Assets,
  script: Script,
  wrong: { files: string[]; fillers: string[] },
  earlier: Assets["releaseRepair"],
  recuts: number,
): { assets: Assets; script: Script } {
  const out = new Set([...(earlier?.excludedFiles ?? []), ...wrong.files].map(clipKey));
  const isOut = (file: string) => out.has(clipKey(file));
  const next: Assets = { ...assets };
  const sources = new Set(earlier?.excludedSources ?? []);
  // A stock clip's address, and a picture's when it stands for that one picture (a trailer's stands for every frame cut
  // from it, so it is told by its file): neither is fetched for this video again.
  next.clips = assets.clips?.filter((c) => {
    if (isOut(c.file) && c.stock && c.sourceUrl) sources.add(c.sourceUrl);
    return !isOut(c.file);
  });
  next.images = assets.images?.filter((x) => {
    if (isOut(x.file) && x.sourceUrl && !pictureKey(x).startsWith("f:")) sources.add(x.sourceUrl);
    return !isOut(x.file);
  });
  for (const k of ["clips", "images"] as const) if (!next[k]) delete next[k];
  // A filler the review scored 0 goes, or its line would count as covered and stay bare. A reconstruction is stored by
  // its clip's place in the list, which has just changed: it is told by its file from here on, and goes with its clip.
  const bad = new Set(wrong.fillers);
  // A card's backdrop and a drawn scene's picture are places in the picture list, which has changed too.
  const renumbered = (data: object): object => {
    const d: Record<string, unknown> = { ...data };
    for (const field of ["backdrop", "picture"] as const) {
      const was = d[field];
      if (typeof was !== "number") continue;
      const file = assets.images?.[was]?.file;
      const at = file === undefined ? -1 : (next.images ?? []).findIndex((x) => x.file === file);
      if (at < 0) delete d[field];
      else d[field] = at;
    }
    return d;
  };
  const chapters = [...(script.entries ?? [])].sort((a, b) => b.rank - a.rank);
  const entries = script.entries?.map((e) => ({
    ...e,
    moments: e.moments?.map((m, k) => {
      if (!m.filler) return m;
      const { filler, ...bare } = m;
      if (bad.has(`${chapters.indexOf(e)}:${k}`)) return bare;
      if (filler.family !== "recon") return { ...m, filler: { ...filler, data: renumbered(filler.data) } as MomentFiller };
      const d = filler.data as ReconFillerData;
      const file = d.file ?? assets.clips?.[d.clip]?.file;
      return !file || isOut(file) ? bare : { ...m, filler: { ...filler, data: { ...d, file } } };
    }),
  }));
  // The plan; the search for bare lines; the checks of the graphics it may add; and what points at pictures by number.
  for (const k of ["longPlan", "filled", "graphicsPrepass", "annotations", "textDetails", "preRenderChecked"] as const)
    delete next[k];
  next.releaseRepair = {
    excludedFiles: [...new Set([...(earlier?.excludedFiles ?? []), ...wrong.files])],
    ...(sources.size ? { excludedSources: [...sources] } : {}),
    recuts,
  };
  return { assets: next, script: { ...script, ...(entries ? { entries } : {}) } as Script };
}

type Recuttable = Pick<Episode, "status" | "lane" | "assets_json" | "qa_json" | "script_json" | "last_error"> & {
  youtube_video_id: string | null;
};

/**
 * /admin/retry?recut=1: a long video the release gate itself rejected, cut again from its own script and voice. One the
 * owner rejected, or that passed the gate, is never brought back. Pure.
 */
export function recutAssets(ep: Recuttable): { assets: Assets; script: Script } | undefined {
  if (ep.status !== "rejected" || ep.lane !== "longform" || ep.youtube_video_id) return undefined;
  if (!ep.script_json || !ep.assets_json?.audio) return undefined;
  const release = ep.qa_json?.release as GateResult | undefined;
  // transition() to "rejected" by hand clears last_error; the gate's own leaves its reasons there.
  if (release?.pass !== false || !release.shots?.length || ep.last_error !== release.reasons.join(", ")) return undefined;
  // Its recuts start again, but what earlier reviews threw out stays out: dropped, the bare lines found the same pictures
  // again (5 Dec 2026: the co-op ranking's Deep Rock stills came back after a hand recut and failed the gate once more).
  return recutWithout(ep.assets_json, ep.script_json as Script, wrongMedia(release.shots, ep.assets_json), ep.assets_json.releaseRepair, 1);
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
