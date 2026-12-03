// Pre-render shot-plan release gate: scores planned long-form shots from source
// clip/still keyframes BEFORE Remotion spends 2+ hours rendering, and swaps a shot
// that shows the wrong thing for unused media of the same chapter, kept only when the
// new picture scores better.
//
// 3 Dec 2026: every one of its 132 swaps in the co-op ranking came from any game at all. The plan
// puts no chapter on a clip, so the chapter test never ran; it numbered the full clip list while the
// render uses a filtered one; and it swapped out deliberate graphics. The chapter now comes from the
// words on screen, and media without a chapter is never a candidate.

import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Llm } from "../editorial/llm.ts";
import { overlappingClips, type LongPlan, type LongShot, type MomentWindow } from "../render/longplan.ts";
import { pictureKey } from "../render/stillcap.ts";
import { FFMPEG } from "../lib/bin.ts";
import { errorMessage, log } from "../lib/util.ts";
import {
  GATE_FRAME_WIDTH,
  gateShots,
  gateStats,
  scoreShots,
  type GateShot,
  type GateStats,
  type ScoredShot,
  type Word,
} from "./releaseGate.ts";

const run = promisify(execFile);

export interface PreRenderClip {
  file: string;
  entry?: number;
  durationSeconds?: number;
  /** The sentence it was picked for. */
  moment?: number;
  role?: "hook";
  stock?: boolean;
  /** VERSUS_LONG: footage of the old game. */
  old?: boolean;
  /** Set for a cutscene found for one line. */
  cutsceneMatch?: { targetKey?: string };
  span?: { source: string; from: number; to: number };
}

export interface PreRenderImage {
  file: string;
  entry?: number;
  moment?: number;
  kind?: string;
  named?: string;
  sourceUrl?: string;
}

export interface PreRenderMediaPool {
  /** The render's own clip list: LongShot.media.index counts in this one when type === "clip". */
  clips: PreRenderClip[];
  /** The render's own picture list: LongShot.media.index counts in this one when type === "image". */
  images: PreRenderImage[];
  /** Clips already on screen inside a graphic (an in-game reconstruction). */
  spentClips?: number[];
  /** VERSUS_LONG: a film of two games. */
  versus?: boolean;
  /** Episode root folder used to resolve relative asset paths. */
  episodeDir: string;
}

export interface PreRenderSwap {
  shotIndex: number;
  oldScore: number;
  reason: string;
  from: LongShot["media"];
  to: LongShot["media"];
}

export interface PreRenderGateResult {
  plan: LongPlan;
  stats: GateStats;
  scored: ScoredShot[];
  swaps: PreRenderSwap[];
  unresolvedBadShots: number;
  /** True when the plan is clean enough to proceed straight to the 2-hour full render. */
  readyToRender: boolean;
}

/**
 * Names a plan by the files it shows: a plan already checked is not scored again each time its render waits its turn.
 * Field by field, as the database hands an object's keys back in another order.
 */
export function planKey(
  plan: Pick<LongPlan, "shots">,
  clips: ReadonlyArray<{ file: string }>,
  images: ReadonlyArray<{ file: string }>,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify(
        plan.shots.map(({ start, end, media: m }) => [
          start,
          end,
          m.type,
          m.index,
          m.entry ?? null,
          m.from ?? null,
          (m.type === "clip" ? clips[m.index]?.file : m.type === "image" ? images[m.index]?.file : undefined) ?? null,
        ]),
      ),
    )
    .digest("hex")
    .slice(0, 16);
}

/** Resolves a media file path relative to the episode folder. */
function resolveAsset(episodeDir: string, file: string): string {
  return path.isAbsolute(file) ? file : path.join(episodeDir, file);
}

/** Extracts a 384px JPEG preview directly from a source clip or image without rendering the full video. */
export async function extractSourcePreview(
  shot: LongShot,
  fps: number,
  pool: PreRenderMediaPool,
  dest: string,
): Promise<string | undefined> {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const m = shot.media;
  if (m.type === "clip") {
    const c = pool.clips[m.index];
    if (!c?.file) return undefined;
    const src = resolveAsset(pool.episodeDir, c.file);
    const shotSecs = Math.max(0.2, (shot.end - shot.start) / (fps || 30));
    const offset = (m.from ?? 0) / (fps || 30) + shotSecs / 2;
    const clamped =
      c.durationSeconds && c.durationSeconds > 0.2
        ? Math.min(offset, Math.max(0, c.durationSeconds - 0.15))
        : Math.max(0, offset);
    await run(FFMPEG, [
      "-nostdin",
      "-loglevel",
      "error",
      "-y",
      "-ss",
      clamped.toFixed(2),
      "-i",
      src,
      "-frames:v",
      "1",
      "-vf",
      `scale=${GATE_FRAME_WIDTH}:-2`,
      "-q:v",
      "5",
      dest,
    ]);
    return dest;
  }
  if (m.type === "image") {
    const img = pool.images[m.index];
    if (!img?.file) return undefined;
    const src = resolveAsset(pool.episodeDir, img.file);
    await run(FFMPEG, [
      "-nostdin",
      "-loglevel",
      "error",
      "-y",
      "-i",
      src,
      "-frames:v",
      "1",
      "-vf",
      `scale=${GATE_FRAME_WIDTH}:-2`,
      "-q:v",
      "5",
      dest,
    ]);
    return dest;
  }
  return undefined;
}

/** Pictures that may stand for any line of their chapter: the game's own screenshots and art. */
const ANY_LINE_ART = new Set(["screenshot", "hero", "header"]);

/**
 * Pure shot-swap repairer: gives each shot scored under minScore an unused clip (preferred) or still of the same
 * chapter: a clip long enough for the shot, nothing picked for another sentence, no stock, no real-world photo, no
 * moment or picture already shown. A still takes only a still's place (the planner's caps on how long one holds), and
 * a chapter's opening still stays a still (the rank card lands on it). Where the planner is strict a clip plays only
 * on its own sentence; one picked for none may fill in here because its picture is looked at before it is kept.
 * Graphics, shots outside every chapter, a cutscene found for the line, and any picture that is not the game's own
 * art (a person, a photo, an article: judged here without its caption) are left as planned.
 */
export function repairPlanShots(
  plan: LongPlan,
  scored: ScoredShot[],
  pool: Pick<PreRenderMediaPool, "clips" | "images" | "spentClips" | "versus">,
  minScore = 1,
): { plan: LongPlan; swaps: PreRenderSwap[]; unresolved: number } {
  const nextShots: LongShot[] = plan.shots.map((s) => ({
    ...s,
    media: { ...s.media },
  }));
  const fps = plan.fps || 30;
  const overlaps = overlappingClips(pool.clips);
  const usedClips = new Set<number>();
  const usedImages = new Set<string>();
  const imageKey = (k: number) => pictureKey(pool.images[k] ?? {});
  const spend = (k: number) => {
    usedClips.add(k);
    for (const o of overlaps[k] ?? []) usedClips.add(o);
  };
  for (const s of nextShots) {
    if (s.media.type === "clip") spend(s.media.index);
    if (s.media.type === "image") usedImages.add(imageKey(s.media.index));
  }
  for (const k of pool.spentClips ?? []) spend(k);

  const swaps: PreRenderSwap[] = [];
  let unresolved = 0;

  for (const sc of scored) {
    if (sc.score === undefined || sc.score >= minScore) continue;
    const shot = nextShots[sc.index];
    if (!shot || shot.media.type === "filler" || shot.media.type === "plate") continue;
    const entry = sc.entry;
    if (entry === undefined) {
      unresolved++;
      continue;
    }
    const pinOk = (m: number | undefined) => m === undefined || m === sc.moment;
    const frames = shot.end - shot.start;
    const still = shot.media.type === "image";
    const now = still ? undefined : pool.clips[shot.media.index];
    const was = still ? pool.images[shot.media.index] : undefined;
    if (now?.cutsceneMatch?.targetKey || was?.named || (was && !ANY_LINE_ART.has(was.kind ?? "") && was.kind !== "capsule")) {
      unresolved++;
      continue;
    }

    const clip = pool.clips.findIndex(
      (c, k) =>
        !(still && sc.moment === 0) &&
        !usedClips.has(k) &&
        c.entry === entry &&
        !c.stock &&
        c.role !== "hook" &&
        !c.cutsceneMatch?.targetKey &&
        pinOk(c.moment) &&
        Math.floor((c.durationSeconds ?? 0) * fps) >= frames &&
        // A versus film: a clip of one game never replaces the other's.
        (!pool.versus || (now !== undefined && c.old === now.old)),
    );
    const image =
      clip >= 0 || !still || pool.versus
        ? -1
        : pool.images.findIndex(
            (im, k) =>
              !usedImages.has(imageKey(k)) &&
              im.entry === entry &&
              !im.named &&
              ANY_LINE_ART.has(im.kind ?? "") &&
              pinOk(im.moment),
          );
    if (clip < 0 && image < 0) {
      unresolved++;
      continue;
    }
    const to: LongShot["media"] = clip >= 0 ? { type: "clip", index: clip } : { type: "image", index: image };
    if (clip >= 0) spend(clip);
    else usedImages.add(imageKey(image));
    swaps.push({ shotIndex: sc.index, oldScore: sc.score, reason: sc.reason, from: { ...shot.media }, to });
    shot.media = to;
  }

  return { plan: { ...plan, shots: nextShots }, swaps, unresolved };
}

/**
 * Runs the pre-render release gate over a LongPlan's source assets and automatically
 * repairs shots showing the wrong thing (score 0) before Remotion spends GPU hours rendering.
 */
export async function runPreRenderGate(opts: {
  plan: LongPlan;
  words: Word[];
  windows: MomentWindow[];
  chapters: Array<{ game: string; year?: number }>;
  pool: PreRenderMediaPool;
  llm: Llm;
  headline: string;
  game: string;
  kind?: string;
  minMean?: number;
  maxZero?: number;
  minScoreToKeep?: number;
  /** Optional stubbed frame extractor for tests without ffmpeg. */
  extractFrame?: (shot: LongShot, dest: string) => Promise<string | undefined>;
}): Promise<PreRenderGateResult> {
  const fps = opts.plan.fps || 30;
  const allShots = gateShots(opts.plan, opts.words, opts.windows, opts.chapters);
  const frameDir = path.join(opts.pool.episodeDir, "qa", "prerender-gate");
  await fs.rm(frameDir, { recursive: true, force: true }).catch(() => undefined);

  // Separate shots with scorable visual assets (clip/image) from bare plates (scored deterministically at 1).
  const scorable: GateShot[] = [];
  const plateScored: ScoredShot[] = [];
  for (const gs of allShots) {
    const planShot = opts.plan.shots[gs.index];
    // A graphic is drawn by the composition: it has no source picture, and the graphics check judges it.
    if (planShot?.media.type === "filler") continue;
    if (!planShot || (planShot.media.type !== "clip" && planShot.media.type !== "image")) {
      plateScored.push({
        ...gs,
        score: 1,
        reason: "plain background plate (no clip or image)",
      });
    } else {
      scorable.push(gs);
    }
  }

  const extractor =
    opts.extractFrame ??
    ((s: LongShot, dest: string) =>
      extractSourcePreview(s, fps, opts.pool, dest));

  /** Scores the shots a plan shows; one whose source can't be read scores 0, or stays unscored on a check of a swap. */
  const score = async (
    shots: GateShot[],
    plan: LongPlan,
    unreadable: number | undefined,
    pass: string,
  ): Promise<ScoredShot[]> => {
    const extracted = new Map<number, string>();
    const missing: ScoredShot[] = [];
    const ready: GateShot[] = [];
    for (const gs of shots) {
      const dest = path.join(frameDir, `${pass}_${gs.index}.jpg`);
      try {
        const out = await extractor(plan.shots[gs.index]!, dest);
        // ffmpeg asked past a file's end writes nothing and says nothing.
        if (out && (await fs.stat(out).catch(() => undefined))?.size) {
          extracted.set(gs.index, out);
          ready.push(gs);
        } else missing.push({ ...gs, score: unreadable, reason: "source asset missing before render" });
      } catch (err) {
        log("warn", "pre-render gate frame extraction failed", { shot: gs.index, error: errorMessage(err) });
        missing.push({ ...gs, score: unreadable, reason: `unreadable source asset (${errorMessage(err).slice(0, 80)})` });
      }
    }
    const answered = ready.length
      ? await scoreShots(ready, {
          llm: opts.llm,
          frame: async (gs) => extracted.get(gs.index)!,
          headline: opts.headline,
          game: opts.game,
          kind: opts.kind,
        })
      : [];
    return [...answered, ...missing];
  };

  const byIndex = (a: ScoredShot, b: ScoredShot) => a.index - b.index;
  let scored: ScoredShot[];
  let repaired: ReturnType<typeof repairPlanShots>;
  try {
    const first = [...(await score(scorable, opts.plan, 0, "first")), ...plateScored].sort(byIndex);
    repaired = repairPlanShots(opts.plan, first, opts.pool, opts.minScoreToKeep ?? 1);
    // A swap is kept only when the new picture is looked at and scores better.
    const better = new Map<number, ScoredShot>();
    if (repaired.swaps.length) {
      const swapped = new Set(repaired.swaps.map((w) => w.shotIndex));
      const again = await score(scorable.filter((g) => swapped.has(g.index)), repaired.plan, undefined, "swap");
      for (const a of again) {
        const was = repaired.swaps.find((w) => w.shotIndex === a.index)!;
        if (a.score !== undefined && a.score > was.oldScore) better.set(a.index, a);
      }
      const undone = repaired.swaps.filter((w) => !better.has(w.shotIndex));
      for (const w of undone) repaired.plan.shots[w.shotIndex]!.media = { ...w.from };
      repaired = {
        plan: repaired.plan,
        swaps: repaired.swaps.filter((w) => better.has(w.shotIndex)),
        unresolved: repaired.unresolved + undone.length,
      };
    }
    scored = first.map((sc) => better.get(sc.index) ?? sc);
  } finally {
    await fs.rm(frameDir, { recursive: true, force: true }).catch(() => undefined);
  }
  const stats = gateStats(scored);

  const minMean = opts.minMean ?? 2.0;
  const maxZero = opts.maxZero ?? 0.03;
  // stats are after the kept swaps.
  const readyToRender = stats.zeroShare <= maxZero && stats.mean >= minMean && repaired.unresolved === 0;

  log("info", "pre-render release gate complete", {
    shots: stats.shots,
    mean: Math.round(stats.mean * 100) / 100,
    zeroShare: Math.round(stats.zeroShare * 1000) / 1000,
    swaps: repaired.swaps.length,
    unresolved: repaired.unresolved,
    readyToRender,
  });

  return {
    plan: repaired.plan,
    stats,
    scored,
    swaps: repaired.swaps,
    unresolvedBadShots: repaired.unresolved,
    readyToRender,
  };
}
