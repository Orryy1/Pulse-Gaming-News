import { MOTION_SFX, planMotionSfxCues, type MotionSfxInput } from "./motionSfx.ts";
import type { SfxCue } from "./plan.ts";
import { leadFrames, LEVEL, SFX, sfxFile } from "./soundscape.ts";

interface ShortMix extends MotionSfxInput {
  soundPlan?: "sparse";
  turns: readonly number[];
  quiet?: readonly { from: number; to: number }[];
}

/** Resolve the editorial plan and the motion layer together. Never add a sound to a sparse edit. */
export function shortMix(input: ShortMix): SfxCue[] {
  const { fps, turns, durationInFrames, quiet = [] } = input;
  const cues = [...(input.existingCues ?? [])];
  if (input.soundPlan === "sparse") return cues;
  const room = (frame: number, seconds: number) => frame >= 0 &&
    frame + seconds * fps <= durationInFrames &&
    !quiet.some(q => frame < q.to && frame + seconds * fps > q.from);
  const gap = Math.round(fps * 1.1);
  const clear = (at: number) => !cues.some(c => Math.abs(c.frame - at) < gap);

  // Keep dedicated series idents and the softer closing sting.
  const opening = cues.findIndex(c => c.frame === 0 && c.file === sfxFile(SFX.sting));
  if (opening >= 0 && room(0, 1.4))
    cues[opening] = { ...cues[opening]!, file: "sfx/pulse/open.mp3", volume: 0.36 };

  for (const at of turns) {
    const frame = at - leadFrames("pulse/slice", fps);
    if (!room(frame, .58)) continue;
    const replace = cues.findIndex(c => SFX.air.some(a => c.file === sfxFile(a)) &&
      Math.abs(c.frame - frame) <= fps * .25);
    const slice = { frame, file: "sfx/pulse/slice.mp3", volume: .235 };
    if (replace >= 0) cues[replace] = slice;
    else if (clear(frame)) cues.push(slice);
  }

  // The snap and its marker are a single gesture. The marker cannot play on its own.
  const motion = planMotionSfxCues({ ...input, existingCues: cues, minGapFrames: gap });
  for (const c of motion) {
    if (!room(c.frame, 1)) continue;
    if (c.file === MOTION_SFX.markerSweep) {
      if (!cues.some(x => x.file === MOTION_SFX.paperSnap && x.frame === c.frame - 10)) continue;
      if (cues.some(x => x.file !== MOTION_SFX.paperSnap && Math.abs(x.frame - c.frame) < gap)) continue;
    } else if (!clear(c.frame)) continue;
    cues.push(c);
  }
  return cues.sort((a, b) => a.frame - b.frame);
}

/** A quiet documentary chapter, a short mechanical rank, or an octave lift on the winner. */
export function entryMix(kind: "chapter" | "rank", rank: number | undefined, button: boolean) {
  const chapter = kind === "chapter";
  return {
    // A chapter button only changes the timing and level of this sound.
    landVolume: button ? LEVEL.buttonLong : LEVEL.landLong,
    swell: "pulse/rise",
    land: chapter ? "pulse/chapter" : rank === 1 ? "pulse/win" : "pulse/rank",
  };
}
