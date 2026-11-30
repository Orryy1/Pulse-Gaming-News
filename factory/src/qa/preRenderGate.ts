// Pre-render shot-plan release gate: scores planned long-form shots from source
// clip/still keyframes BEFORE Remotion spends 2+ hours rendering, and auto-swaps
// score 0/1 shots with unused clips or stills from the same chapter.
// Mirrors GRAPHICS_PREPASS for the full video shot list.

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Llm } from "../editorial/llm.ts";
import type { LongPlan, LongShot, MomentWindow } from "../render/longplan.ts";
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

export interface PreRenderMediaPool {
  /** Relative or absolute paths indexed by LongShot.media.index when type === "clip". */
  clips: Array<{ file: string; entry?: number; durationSeconds?: number }>;
  /** Relative or absolute paths indexed by LongShot.media.index when type === "image". */
  images: Array<{ file: string; entry?: number }>;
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

/**
 * Pure shot-swap repairer: replaces score 0/1 shots in `plan` with unused clips
 * (preferred) or stills from the same chapter, never reusing a media item that
 * just failed the pre-render check.
 */
export function repairPlanShots(
  plan: LongPlan,
  scored: ScoredShot[],
  pool: Pick<PreRenderMediaPool, "clips" | "images">,
  minScore = 2,
): { plan: LongPlan; swaps: PreRenderSwap[]; unresolved: number } {
  const nextShots: LongShot[] = plan.shots.map((s) => ({
    ...s,
    media: { ...s.media },
  }));

  const usedClips = new Set<number>();
  const usedImages = new Set<number>();
  const badClips = new Set<number>();
  const badImages = new Set<number>();

  for (const s of nextShots) {
    if (s.media.type === "clip") usedClips.add(s.media.index);
    if (s.media.type === "image") usedImages.add(s.media.index);
  }
  for (const sc of scored) {
    if (sc.score !== undefined && sc.score < minScore) {
      const m = nextShots[sc.index]?.media;
      if (m?.type === "clip") badClips.add(m.index);
      if (m?.type === "image") badImages.add(m.index);
    }
  }

  const swaps: PreRenderSwap[] = [];
  let unresolved = 0;

  for (const sc of scored) {
    if (sc.score === undefined || sc.score >= minScore) continue;
    const shot = nextShots[sc.index];
    if (!shot) continue;
    const entry = shot.media.entry;

    // 1. Prefer an unused moving clip from the same chapter (entry)
    let replacement: LongShot["media"] | undefined;
    for (let i = 0; i < pool.clips.length; i++) {
      const c = pool.clips[i]!;
      if (badClips.has(i) || usedClips.has(i)) continue;
      if (entry !== undefined && c.entry !== undefined && c.entry !== entry) continue;
      replacement = { type: "clip", index: i, ...(entry !== undefined ? { entry } : {}) };
      usedClips.add(i);
      break;
    }

    // 2. Fallback to an unused still image from the same chapter
    if (!replacement) {
      for (let i = 0; i < pool.images.length; i++) {
        const img = pool.images[i]!;
        if (badImages.has(i) || usedImages.has(i)) continue;
        if (entry !== undefined && img.entry !== undefined && img.entry !== entry) continue;
        replacement = { type: "image", index: i, ...(entry !== undefined ? { entry } : {}) };
        usedImages.add(i);
        break;
      }
    }

    if (replacement) {
      swaps.push({
        shotIndex: sc.index,
        oldScore: sc.score,
        reason: sc.reason,
        from: { ...shot.media },
        to: replacement,
      });
      shot.media = replacement;
    } else {
      unresolved++;
    }
  }

  return {
    plan: { ...plan, shots: nextShots },
    swaps,
    unresolved,
  };
}

/**
 * Runs the pre-render release gate over a LongPlan's source assets and automatically
 * repairs weak (score 0/1) shots before Remotion spends GPU hours rendering.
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

  let scoredAssets: ScoredShot[] = [];
  try {
    // Only send shots whose source file actually exists/extracts cleanly.
    const extracted = new Map<number, string>();
    const missing: ScoredShot[] = [];
    const ready: GateShot[] = [];
    for (const gs of scorable) {
      const ps = opts.plan.shots[gs.index]!;
      const dest = path.join(frameDir, `pre_${gs.index}.jpg`);
      try {
        const out = await extractor(ps, dest);
        if (out) {
          extracted.set(gs.index, out);
          ready.push(gs);
        } else {
          missing.push({
            ...gs,
            score: 0,
            reason: "source asset missing before render",
          });
        }
      } catch (err) {
        log("warn", "pre-render gate frame extraction failed", {
          shot: gs.index,
          error: errorMessage(err),
        });
        missing.push({
          ...gs,
          score: 0,
          reason: `unreadable source asset (${errorMessage(err).slice(0, 80)})`,
        });
      }
    }

    const llmScored = ready.length
      ? await scoreShots(ready, {
          llm: opts.llm,
          frame: async (gs) => extracted.get(gs.index)!,
          headline: opts.headline,
          game: opts.game,
          kind: opts.kind,
        })
      : [];
    scoredAssets = [...llmScored, ...missing];
  } finally {
    await fs.rm(frameDir, { recursive: true, force: true }).catch(() => undefined);
  }

  const scored = [...scoredAssets, ...plateScored].sort(
    (a, b) => a.index - b.index,
  );
  const stats = gateStats(scored);
  const repaired = repairPlanShots(
    opts.plan,
    scored,
    opts.pool,
    opts.minScoreToKeep ?? 2,
  );

  const minMean = opts.minMean ?? 2.0;
  const maxZero = opts.maxZero ?? 0.03;
  // Estimate post-repair zero share: swapped shots leave the unresolved zero pool.
  const swappedIdx = new Set(repaired.swaps.map((s) => s.shotIndex));
  const remainingZeroSecs = scored
    .filter((s) => s.score === 0 && !swappedIdx.has(s.index))
    .reduce((sum, s) => sum + s.seconds, 0);
  const postZeroShare = stats.seconds > 0 ? remainingZeroSecs / stats.seconds : 0;
  const readyToRender =
    postZeroShare <= maxZero &&
    (stats.mean >= minMean || repaired.swaps.length > 0) &&
    repaired.unresolved === 0;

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
