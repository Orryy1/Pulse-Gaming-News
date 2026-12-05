// Wave 17: Motion-Synced SFX Cue Planner for Pulse Gaming.
// Matches bespoke v4 studio SFX directly to visual animations, PressCollage paper/highlighter sweeps,
// LiveProofBadge reveals, camera punch-ins/3D orbits, and stat count-ups — while enforcing strict
// minimum spacing so cues never crowd each other or overpower the narrator.

import type { SfxCue } from "./plan.ts";
import type { ShortPressCollage } from "./props.ts";

export const MOTION_SFX = {
  paperSnap: "sfx/v4/paper-snap.mp3",
  markerSweep: "sfx/v4/marker-sweep.mp3",
  glassPop: "sfx/v4/glass-pop.mp3",
  cameraWhoosh: "sfx/v4/camera-whoosh.mp3",
  subDrop: "sfx/v4/sub-drop.mp3",
  counterShimmer: "sfx/v4/counter-shimmer.mp3",
} as const;

export const MOTION_SFX_LEVEL = {
  paperSnap: 0.22,
  markerSweep: 0.16,
  glassPop: 0.14,
  cameraWhoosh: 0.17,
  subDrop: 0.24,
  counterShimmer: 0.13,
} as const;

export interface MotionSfxInput {
  fps: number;
  durationInFrames: number;
  existingCues?: ReadonlyArray<SfxCue>;
  pressCollages?: ReadonlyArray<ShortPressCollage>;
  showLiveProofBadge?: boolean;
  cameraMoveFrames?: ReadonlyArray<number>;
  statCardFrames?: ReadonlyArray<number>;
  /** Minimum frames between newly added cues and existing cues (default 14 = ~0.47s at 30fps). */
  minGapFrames?: number;
}

/**
 * Pure, deterministic planner: produces frame-exact v4 motion SFX cues synced to visual
 * animations, deduplicating cleanly against existing `plan.sfx` cues so the mix stays crisp.
 */
export function planMotionSfxCues(input: MotionSfxInput): SfxCue[] {
  const { fps, durationInFrames } = input;
  const minGap = input.minGapFrames ?? 14;
  const occupied = (input.existingCues ?? []).map((c) => c.frame);
  const added: SfxCue[] = [];

  const tryAdd = (frame: number, file: string, volume: number, allowTightPair = false) => {
    const f = Math.round(frame);
    if (f < 0 || f >= durationInFrames - 6) return;
    if (!allowTightPair) {
      const clash = occupied.some((o) => Math.abs(o - f) < minGap);
      if (clash) return;
    }
    occupied.push(f);
    added.push({ frame: f, file, volume });
  };

  // 1. LiveProofBadge subtle frosted-glass pop on opening reveal
  if (input.showLiveProofBadge) {
    tryAdd(2, MOTION_SFX.glassPop, MOTION_SFX_LEVEL.glassPop, true);
  }

  // 2. PressCollage: paper-snap at entrance + felt highlighter sweep exactly at +10 frames
  for (const pc of input.pressCollages ?? []) {
    const startFrame = Math.max(0, Math.round(pc.start * fps));
    tryAdd(startFrame, MOTION_SFX.paperSnap, MOTION_SFX_LEVEL.paperSnap, true);
    tryAdd(startFrame + 10, MOTION_SFX.markerSweep, MOTION_SFX_LEVEL.markerSweep, true);
  }

  // 3. Camera punch-ins / depth moves: silky velocity whoosh
  for (const cf of input.cameraMoveFrames ?? []) {
    tryAdd(cf, MOTION_SFX.cameraWhoosh, MOTION_SFX_LEVEL.cameraWhoosh);
  }

  // 4. Stat count-up / numeric reveals: subtle mechanical counter shimmer
  for (const sf of input.statCardFrames ?? []) {
    tryAdd(sf, MOTION_SFX.counterShimmer, MOTION_SFX_LEVEL.counterShimmer);
  }

  return added.sort((a, b) => a.frame - b.frame);
}
