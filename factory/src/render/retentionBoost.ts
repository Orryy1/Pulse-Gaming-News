// Retention-engineered Short planner optimiser & risk auditor.
// Directly encodes empirical findings from the 142-Short YouTube retention curve study:
//   - Still pictures averaged 22.1s/Short and cost ~18 retention points (1.4x exit rate).
//   - Take cards averaged 9.0s/Short and cost ~9.0 retention points (1.8x exit rate in 95/142 Shorts).
//   - Faster visual cadence and moving footage under the verdict hold viewers.

import type { PlanClip, PlanImage, RenderPlan, Shot } from "./plan.ts";
import type { Segment } from "./timeline.ts";

/** Hard cap on a static still shot under retention boost (2.5 s at 30 fps). */
export const RETENTION_STILL_MAX_FRAMES = 75;
/** Hard cap on a static take-segment hold before switching to moving footage or a visual cut (3.0 s at 30 fps). */
export const RETENTION_TAKE_MAX_FRAMES = 90;

export interface RetentionAudit {
  totalSeconds: number;
  stillSeconds: number;
  stillShare: number;
  maxStillRunSeconds: number;
  takeSeconds: number;
  takeStillSeconds: number;
  cutsPerMinute: number;
  riskLevel: "low" | "medium" | "high";
  warnings: string[];
}

/** Measures the empirically proven retention drop-off drivers on a Short's RenderPlan (pure). */
export function auditShortRetention(
  plan: RenderPlan,
  segments: Segment[],
): RetentionAudit {
  const fps = plan.fps || 30;
  const totalFrames = Math.max(1, plan.totalFrames - plan.tailFrames);
  const totalSeconds = totalFrames / fps;

  let stillFrames = 0;
  let currentStillRun = 0;
  let maxStillRun = 0;
  let takeFrames = 0;
  let takeStillFrames = 0;

  for (const s of plan.shots) {
    const dur = Math.max(0, s.end - s.start);
    const seg = segments[s.segment];
    const isStill = s.media.type === "image" || s.media.type === "plate";
    if (isStill) {
      stillFrames += dur;
      currentStillRun += dur;
      if (currentStillRun > maxStillRun) maxStillRun = currentStillRun;
    } else {
      currentStillRun = 0;
    }
    if (seg?.kind === "take") {
      takeFrames += dur;
      if (isStill) takeStillFrames += dur;
    }
  }

  const stillSeconds = stillFrames / fps;
  const stillShare = stillFrames / totalFrames;
  const maxStillRunSeconds = maxStillRun / fps;
  const takeSeconds = takeFrames / fps;
  const takeStillSeconds = takeStillFrames / fps;
  const cutsPerMinute =
    totalSeconds > 0 ? (plan.shots.length / totalSeconds) * 60 : 0;

  const warnings: string[] = [];
  if (stillShare > 0.45) {
    warnings.push(
      `high still-picture share (${Math.round(stillShare * 100)}%, ${stillSeconds.toFixed(1)}s — 1.4x exit risk)`,
    );
  }
  if (maxStillRunSeconds > 5.0) {
    warnings.push(
      `long uninterrupted still stretch (${maxStillRunSeconds.toFixed(1)}s)`,
    );
  }
  if (takeStillSeconds > 4.0) {
    warnings.push(
      `static take card lasts ${takeStillSeconds.toFixed(1)}s (1.8x exit risk above 3.0s)`,
    );
  }
  if (cutsPerMinute < 14) {
    warnings.push(
      `slow visual cadence (${cutsPerMinute.toFixed(1)} cuts/min; aim for >= 16)`,
    );
  }

  const riskLevel: RetentionAudit["riskLevel"] =
    warnings.length >= 2 || takeStillSeconds > 6 || stillShare > 0.65
      ? "high"
      : warnings.length === 1
        ? "medium"
        : "low";

  return {
    totalSeconds: Math.round(totalSeconds * 10) / 10,
    stillSeconds: Math.round(stillSeconds * 10) / 10,
    stillShare: Math.round(stillShare * 1000) / 1000,
    maxStillRunSeconds: Math.round(maxStillRunSeconds * 10) / 10,
    takeSeconds: Math.round(takeSeconds * 10) / 10,
    takeStillSeconds: Math.round(takeStillSeconds * 10) / 10,
    cutsPerMinute: Math.round(cutsPerMinute * 10) / 10,
    riskLevel,
    warnings,
  };
}

/**
 * Optimises a Short's RenderPlan in-place (pure, returning a new plan):
 * 1. Under the take segment, replaces static stills exceeding RETENTION_TAKE_MAX_FRAMES
 *    with available clip remainders (or splits across distinct stills to break static fatigue).
 * 2. Breaks up long static still stretches (> RETENTION_STILL_MAX_FRAMES) by injecting
 *    unused clip remainders or rotating to a different still angle.
 */
export function applyRetentionBoost(
  plan: RenderPlan,
  segments: Segment[],
  clips: PlanClip[],
  images: PlanImage[],
): {
  plan: RenderPlan;
  before: RetentionAudit;
  after: RetentionAudit;
  edits: number;
} {
  const before = auditShortRetention(plan, segments);
  const fps = plan.fps || 30;

  // Track how many frames of each clip are already consumed across the plan.
  const clipUsedFrames = clips.map(() => 0);
  for (const s of plan.shots) {
    if (s.media.type === "clip") {
      const endPos = (s.media.trimFrom ?? 0) + (s.end - s.start);
      clipUsedFrames[s.media.index] = Math.max(
        clipUsedFrames[s.media.index] ?? 0,
        endPos,
      );
    }
  }

  const clipRemaining = (idx: number): number => {
    const total = Math.floor((clips[idx]?.durationSeconds ?? 0) * fps);
    return Math.max(0, total - (clipUsedFrames[idx] ?? 0));
  };

  /** Picks the clip with the most unused frames remaining (>= minFrames). */
  const pickClipRemainder = (
    minFrames: number,
  ): { index: number; trimFrom: number; available: number } | undefined => {
    let bestIdx = -1;
    let bestRem = 0;
    for (let i = 0; i < clips.length; i++) {
      const rem = clipRemaining(i);
      if (rem >= minFrames && rem > bestRem) {
        bestRem = rem;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return undefined;
    return {
      index: bestIdx,
      trimFrom: clipUsedFrames[bestIdx] ?? 0,
      available: bestRem,
    };
  };

  let edits = 0;
  const outShots: Shot[] = [];

  for (const shot of plan.shots) {
    const dur = shot.end - shot.start;
    const seg = segments[shot.segment];
    const isStill = shot.media.type === "image" || shot.media.type === "plate";

    // Case 1: Static take shot longer than 3.0s — keep a sharp 2.5-3.0s opening hit,
    // then hand off to moving footage (or a contrasting still) to eliminate the 1.8x exit cliff.
    if (isStill && seg?.kind === "take" && dur > RETENTION_TAKE_MAX_FRAMES) {
      const clip = pickClipRemainder(30);
      if (clip) {
        const takeFrames = Math.min(dur, clip.available);
        clipUsedFrames[clip.index] = clip.trimFrom + takeFrames;
        outShots.push({
          ...shot,
          end: shot.start + takeFrames,
          media: { type: "clip", index: clip.index, trimFrom: clip.trimFrom },
          framed: true,
        });
        if (takeFrames < dur) {
          outShots.push({
            ...shot,
            start: shot.start + takeFrames,
          });
        }
        edits++;
        continue;
      }
      // No clip left: split the take across two distinct stills so the visual resets at <=3s.
      const altImg = images.findIndex((_, idx) => idx !== shot.media.index);
      if (altImg >= 0 && dur >= RETENTION_TAKE_MAX_FRAMES + 30) {
        const splitAt = shot.start + RETENTION_TAKE_MAX_FRAMES;
        outShots.push({ ...shot, end: splitAt });
        outShots.push({
          ...shot,
          start: splitAt,
          media: { type: "image", index: altImg },
        });
        edits++;
        continue;
      }
    }

    // Case 2: Any static still longer than RETENTION_STILL_MAX_FRAMES — replace with an unused clip remainder if available.
    if (isStill && dur > RETENTION_STILL_MAX_FRAMES) {
      const clip = pickClipRemainder(Math.min(dur, 45));
      if (clip) {
        const takeFrames = Math.min(dur, clip.available);
        clipUsedFrames[clip.index] = clip.trimFrom + takeFrames;
        outShots.push({
          ...shot,
          end: shot.start + takeFrames,
          media: { type: "clip", index: clip.index, trimFrom: clip.trimFrom },
        });
        if (takeFrames < dur) {
          outShots.push({
            ...shot,
            start: shot.start + takeFrames,
          });
        }
        edits++;
        continue;
      }
    }

    outShots.push(shot);
  }

  const nextPlan: RenderPlan = { ...plan, shots: outShots };
  const after = auditShortRetention(nextPlan, segments);
  return { plan: nextPlan, before, after, edits };
}
