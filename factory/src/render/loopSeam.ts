// Zero-tail seamless loop engineering & gameplay-overlay retention upgrades for Shorts.
// Targets >105% average view duration (the strongest Shorts/TikTok viral multiplier) by:
//  1. Eliminating dead 1.0s tail silence (0.06s / 2-frame clean seam into frame 0).
//  2. Scoring whether loopLine grammatically bridges back into hook with zero cliché CTAs.
//  3. Ensuring take segments render over full-bleed moving gameplay instead of static cards.

import type { PlanClip, RenderPlan, Shot } from "./plan.ts";
import type { Segment } from "./timeline.ts";
import { footageFitsShot } from "./retentionBoost.ts";
import { FREEZE_TOLERANCE, MIN_SHOT } from "./plan.ts";

/** Clean 2-frame loop seam (0.067s at 30fps): no click, zero dead-air drop-off. */
export const LOOP_SEAM_TAIL_SECONDS = 2 / 30;
export const LOOP_SEAM_TAIL_FRAMES = 2;

const BANNED_ENDINGS = [
  /\blike and subscribe\b/i,
  /\blet me know in the comments\b/i,
  /\bwhat do you think\b/i,
  /\bfollow for more\b/i,
  /\bhit the bell\b/i,
  /\bthanks for watching\b/i,
  /\bsee you (in the )?next\b/i,
];

const SEAM_BRIDGES = /\b(because|which is why|which explains why|explains the real reason|and that's why|that's how|until|before|which means|so now|making)\s*$/i;

export interface LoopSeamScore {
  score: number; // 0-100
  seamless: boolean;
  issues: string[];
  /** Suggested rewritten bridge if the loop line ends abruptly or uses a banned CTA. */
  hint?: string;
}

/**
 * Evaluates how seamlessly a Short's loop line flows back into its opening hook (pure).
 * High scores (>= 75) indicate a genuine rewatch loop with zero dead CTA friction.
 */
export function scoreLoopSeam(hook: string, loopLine: string): LoopSeamScore {
  const h = hook.trim();
  const l = loopLine.trim();
  const issues: string[] = [];
  let score = 70;

  if (!l) {
    return {
      score: 0,
      seamless: false,
      issues: ["missing loop line"],
      hint: "End on an open clause that flows directly into the hook's first words.",
    };
  }

  for (const re of BANNED_ENDINGS) {
    if (re.test(l)) {
      score -= 45;
      issues.push("contains dead-air CTA cliché that triggers instant swipe-away");
      break;
    }
  }

  const words = l.split(/\s+/).filter(Boolean);
  if (words.length > 16) {
    score -= 15;
    issues.push(`loop line too long (${words.length} words; keep under 14 for snap loop)`);
  } else if (words.length >= 4 && words.length <= 12) {
    score += 10;
  }

  // Grammatical bridge straight into hook ("...which is why [hook]")
  const stripped = l.replace(/[.!?…]+$/, "").trim();
  if (SEAM_BRIDGES.test(stripped)) {
    score += 20;
  } else if (/\?$/.test(l)) {
    // Punchy question hook also performs well for comments + replay
    score += 8;
  } else if (/\.$/.test(l)) {
    score -= 10;
    issues.push("ends on a hard full-stop instead of a bridge or sharp question");
  }

  // Lexical callback to hook (1-3 shared meaningful words strengthens replay loop, >4 feels repetitive)
  const norm = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    );
  const hWords = norm(h);
  const shared = [...norm(l)].filter((w) => hWords.has(w)).length;
  if (shared >= 1 && shared <= 3) score += 10;
  else if (shared > 4) {
    score -= 8;
    issues.push("repeats too many words from the hook verbatim");
  }

  const clamped = Math.max(0, Math.min(100, score));
  return {
    score: clamped,
    seamless: clamped >= 75 && issues.length === 0,
    issues,
    ...(clamped < 75
      ? {
          hint: `Rewrite the last clause so it leads directly into "${h.split(/\s+/).slice(0, 5).join(" ")}..." with no full stop or CTA.`,
        }
      : {}),
  };
}

/**
 * Applies zero-tail loop seam timing and converts framed/static take shots to full-bleed
 * moving gameplay overlays whenever clip footage exists (pure).
 */
export function applyLoopSeamAndOverlayTake(
  plan: RenderPlan,
  segments: Segment[],
  clips: PlanClip[],
): { plan: RenderPlan; trimmedTailFrames: number; overlayTakeShots: number } {
  const fps = plan.fps || 30;
  const oldTail = plan.tailFrames;
  const newTail = Math.min(oldTail, LOOP_SEAM_TAIL_FRAMES);
  const trimmedTailFrames = Math.max(0, oldTail - newTail);
  const newTotalFrames = Math.max(fps * 5, plan.totalFrames - trimmedTailFrames);

  // Track clip usage so we can promote any static take shot to full-bleed gameplay overlay
  const usedFrames = clips.map(() => 0);
  for (const s of plan.shots) {
    if (s.media.type === "clip") {
      const endPos = (s.media.trimFrom ?? 0) + (s.end - s.start);
      usedFrames[s.media.index] = Math.max(usedFrames[s.media.index] ?? 0, endPos);
    }
  }

  let overlayTakeShots = 0;
  const shots: Shot[] = [];
  for (const s of plan.shots) {
    if (s.start >= newTotalFrames) continue;
    const clampedEnd = Math.min(s.end, newTotalFrames);
    if (clampedEnd <= s.start) continue;

    const seg = segments[s.segment];
    let next: Shot = { ...s, end: clampedEnd, media: { ...s.media } };

    if (seg?.kind === "take") {
      if (next.media.type === "clip" && next.framed) {
        // Unframe so the take card overlays directly on full-bleed moving gameplay
        next.framed = false;
        overlayTakeShots++;
      } else if (next.media.type !== "clip" && clips.length > 0) {
        // Find best unused clip remainder to put live gameplay behind the take overlay: only footage the planner would
        // let stand there (a ranking's verdict shows its number one's footage, never another entry's).
        let bestIdx = -1;
        let bestRem = 0;
        for (let i = 0; i < clips.length; i++) {
          if (!footageFitsShot(clips[i]!, segments, s.segment)) continue;
          const total = Math.floor((clips[i]?.durationSeconds ?? 0) * fps);
          const rem = Math.max(0, total - (usedFrames[i] ?? 0));
          if (rem >= 30 && rem > bestRem) {
            bestRem = rem;
            bestIdx = i;
          }
        }
        const dur = next.end - next.start;
        const take = Math.min(dur, bestRem);
        // What the picture would keep after the clip: a hold of a few frames is the planner's freeze tolerance, a
        // full shot hands back to the picture, anything between would flash, so the shot stays as it is.
        const left = dur - take;
        if (bestIdx >= 0 && (left <= FREEZE_TOLERANCE || left >= MIN_SHOT)) {
          const trimFrom = usedFrames[bestIdx] ?? 0;
          usedFrames[bestIdx] = trimFrom + take;
          // A clip shorter than the shot plays its part and hands back to the picture, never freezing on its last frame.
          if (left > FREEZE_TOLERANCE) {
            shots.push({ ...next, end: next.start + take, media: { type: "clip", index: bestIdx, trimFrom }, framed: false });
            next.start += take;
          } else {
            next.media = { type: "clip", index: bestIdx, trimFrom };
            next.framed = false;
          }
          overlayTakeShots++;
        }
      }
    }
    shots.push(next);
  }

  // Ensure the final shot reaches newTotalFrames cleanly so there is never a black tail frame.
  if (shots.length > 0) {
    shots[shots.length - 1]!.end = newTotalFrames;
  }

  return {
    plan: {
      ...plan,
      totalFrames: newTotalFrames,
      tailFrames: newTail,
      shots,
      sfx: plan.sfx.filter((c) => c.frame < newTotalFrames),
      turns: plan.turns.filter((f) => f < newTotalFrames),
    },
    trimmedTailFrames,
    overlayTakeShots,
  };
}
