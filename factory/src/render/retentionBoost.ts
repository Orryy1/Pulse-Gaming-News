// Retention-engineered Short planner optimiser & risk auditor.
// Directly encodes empirical findings from the 142-Short YouTube retention curve study:
//   - Still pictures averaged 22.1s/Short and cost ~18 retention points (1.4x exit rate).
//   - Take cards averaged 9.0s/Short and cost ~9.0 retention points (1.8x exit rate in 95/142 Shorts).
//   - Faster visual cadence and moving footage under the verdict hold viewers.

import type { PlanClip, PlanImage, RenderPlan, Shot } from "./plan.ts";
import { FREEZE_TOLERANCE, MIN_SHOT } from "./plan.ts";
import type { Segment } from "./timeline.ts";

/** A ranking Short (its entries' lines carry rank cards) and its number one's line: the last beat (pure). */
function rankingOf(segments: Segment[]): { ranking: boolean; winner: number } {
  const beats = segments.filter((s) => s.kind === "beat");
  return { ranking: beats.some((s) => s.visual?.kind === "rank"), winner: beats.length - 1 };
}

/** How many of the Short's lines come before a segment (its own index when it is a line). */
function beatsBefore(segments: Segment[], segment: number): number {
  return segments.slice(0, segment).filter((s) => s.kind === "beat").length;
}

/** The entry a shot belongs to in a ranking (its line, or the number one under the verdict); undefined elsewhere. */
function entryOf(segments: Segment[], segment: number): number | undefined {
  const seg = segments[segment];
  const { ranking, winner } = rankingOf(segments);
  if (seg?.kind === "beat") return ranking ? beatsBefore(segments, segment) : undefined;
  return ranking && seg?.kind === "take" ? winner : undefined;
}

/**
 * Whether a clip may stand under a shot, by the planner's own rule (plan.ts takeFootage), so a pass over the finished
 * plan never undoes it. ep_20261210_5a96322e (10 Dec 2026) failed final QA twice because this boost and the loop seam
 * took "the clip with the most frames left" whatever it showed: Oblivion Remastered's footage under the 1994 Arena and
 * Daggerfall cards. A moment located for one line plays only on that line. In a ranking an entry's line, and the
 * verdict (the number one's), show that entry's own footage and nothing else; the hook and the loop line only footage
 * tied to no entry. Elsewhere a line takes its own moment, footage tied to no line, or the rest of a moment whose line
 * has already passed (pure).
 */
export function footageFitsShot(
  clip: Pick<PlanClip, "beatIndex" | "forWords"> & { role?: string; cutsceneMatch?: { targetKey?: string } },
  segments: Segment[],
  segment: number,
): boolean {
  const seg = segments[segment];
  if (!seg) return false;
  const { ranking } = rankingOf(segments);
  const beat = seg.kind === "beat" ? beatsBefore(segments, segment) : undefined;
  const owner = entryOf(segments, segment) ?? beat;
  const key = clip.cutsceneMatch?.targetKey;
  if (key)
    return owner !== undefined ? key === `beat:${owner}` || key.startsWith(`beat:${owner}#`) : key === seg.kind;
  // A clip chosen for particular words (GAME_LIBRARY) waits for them; with no words to hand here, only its own line has
  // a claim on it.
  if (clip.forWords) return owner !== undefined && clip.beatIndex === owner;
  if (ranking)
    return owner !== undefined
      ? clip.beatIndex === owner
      : clip.beatIndex === undefined && (clip.role === undefined || clip.role === seg.kind);
  if (clip.beatIndex !== undefined)
    return clip.beatIndex === beat || clip.beatIndex < beatsBefore(segments, segment);
  // Free footage, or the hook's own moment: the hook comes first, so its line has passed for every other shot.
  return true;
}

/** Whether a still may stand under a shot: in a ranking only its own entry's art (none tied to an entry on the hook
 * and loop); elsewhere art tied to no line or to this line, never an old version's picture out of its words (pure). */
export function stillFitsShot(
  image: Pick<PlanImage, "beatIndex"> & { then?: unknown },
  segments: Segment[],
  segment: number,
): boolean {
  const seg = segments[segment];
  if (!seg || image.then) return false;
  const owner = entryOf(segments, segment);
  if (owner !== undefined) return image.beatIndex === owner;
  if (rankingOf(segments).ranking) return image.beatIndex === undefined;
  return image.beatIndex === undefined || (seg.kind === "beat" && image.beatIndex === beatsBefore(segments, segment));
}

/**
 * How many frames of a shot `dur` frames long a clip with `available` frames left may take, so that neither the clip's
 * part nor the picture's rest is a sliver under MIN_SHOT (pure): the whole shot when the clip runs to within
 * FREEZE_TOLERANCE of its end (it holds its last frame that long, the planner's own rule), else a lead of at least
 * MIN_SHOT that leaves at least MIN_SHOT to the picture, else nothing. These passes run after the planner, so a cut they
 * make is never checked again: 1-11 Dec 2026 they left 30-44 frame shots in most Shorts (shots_out_of_bounds on 30 of 31
 * plans on 3 Dec, ep_20261211_de061d33 among them) and every rebuild planned the same slivers.
 */
export function clipShare(dur: number, available: number): number | undefined {
  if (dur <= 0 || available <= 0) return undefined;
  if (available + FREEZE_TOLERANCE >= dur) return dur;
  const take = Math.min(available, dur - MIN_SHOT);
  return take >= MIN_SHOT ? take : undefined;
}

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

  /** Picks the clip with the most unused frames remaining (>= minFrames) among those that may stand under the shot. */
  const pickClipRemainder = (
    minFrames: number,
    segment: number,
  ): { index: number; trimFrom: number; available: number } | undefined => {
    let bestIdx = -1;
    let bestRem = 0;
    for (let i = 0; i < clips.length; i++) {
      if (!footageFitsShot(clips[i]!, segments, segment)) continue;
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
      const clip = pickClipRemainder(1, shot.segment);
      const takeFrames = clip ? clipShare(dur, clip.available) : undefined;
      if (clip && takeFrames !== undefined) {
        clipUsedFrames[clip.index] = clip.trimFrom + Math.min(takeFrames, clip.available);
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
      const altImg = images.findIndex(
        (img, idx) => idx !== shot.media.index && stillFitsShot(img, segments, shot.segment),
      );
      // The first still holds up to RETENTION_TAKE_MAX_FRAMES and the second at least MIN_SHOT.
      if (altImg >= 0 && dur >= 2 * MIN_SHOT) {
        const splitAt = shot.start + Math.min(RETENTION_TAKE_MAX_FRAMES, dur - MIN_SHOT);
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
    // The old version's picture on the words about the old version (shot.then) stays: footage would be the new one.
    if (isStill && !shot.then && dur > RETENTION_STILL_MAX_FRAMES) {
      const clip = pickClipRemainder(1, shot.segment);
      const takeFrames = clip ? clipShare(dur, clip.available) : undefined;
      if (clip && takeFrames !== undefined) {
        clipUsedFrames[clip.index] = clip.trimFrom + Math.min(takeFrames, clip.available);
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
