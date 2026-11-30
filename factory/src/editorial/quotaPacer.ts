// Weekly 100%-Claude / 100%-Codex Quota Pacing Optimizer ("Formula-1 Energy Management").
// Solves both extremes:
//  - Burning 100% of Claude Max / Codex by Day 3 -> deadlocking Days 4-7
//  - Offloading too aggressively -> leaving paid weekly frontier quota unused at reset
// Computes the ideal linear burn curve over the 168-hour weekly cycle so Claude Max and
// Codex finish every week near ~95-98% utilisation on highest-value creative/review work,
// while the RTX 4090 local models (qwen3.6:27b / qwen3-vl:30b) absorb mechanical work
// permanently AND dynamically absorb overflow whenever weekly spend runs ahead of pace.

import type { WeekReading } from "./maxplan.ts";

export type PaceMode = "surplus" | "on_pace" | "hot";

export interface WeeklyPaceState {
  elapsedWeekPercent: number | null;
  hoursUntilReset: number | null;
  claudeActualPercent: number | null;
  claudeTargetPercent: number | null;
  claudeCapPercent: number;
  paceDelta: number | null;
  codexCircuitOpen: boolean;
  mode: PaceMode;
  recommendation: string;
}

const WEEK_HOURS = 168;

/**
 * Pure weekly pace calculation from the orchestrator's WeekReading (`weekly`, `resets_at`)
 * and Codex circuit state.
 */
export function computeWeeklyPace(opts: {
  reading?: WeekReading;
  capPercent?: number;
  codexCircuitOpen?: boolean;
  now?: Date;
}): WeeklyPaceState {
  const nowMs = (opts.now ?? new Date()).getTime();
  const capPercent = Math.max(20, Math.min(98, opts.capPercent ?? 85));
  const codexCircuitOpen = Boolean(opts.codexCircuitOpen);
  const actual =
    opts.reading?.weekly !== undefined && Number.isFinite(opts.reading.weekly)
      ? Math.max(0, Math.min(100, Math.round(opts.reading.weekly * 10) / 10))
      : null;

  let elapsedWeekPercent: number | null = null;
  let hoursUntilReset: number | null = null;
  if (opts.reading?.resets_at) {
    const resetMs = Date.parse(opts.reading.resets_at);
    if (Number.isFinite(resetMs)) {
      const remHours = Math.max(0, (resetMs - nowMs) / 3_600_000);
      hoursUntilReset = Math.round(remHours * 10) / 10;
      const elapsed = Math.max(0, Math.min(WEEK_HOURS, WEEK_HOURS - remHours));
      elapsedWeekPercent = Math.round((elapsed / WEEK_HOURS) * 1000) / 10;
    }
  }

  const claudeTargetPercent =
    elapsedWeekPercent !== null
      ? Math.round(Math.min(capPercent, Math.max(5, (elapsedWeekPercent / 100) * capPercent)) * 10) / 10
      : null;

  const paceDelta =
    actual !== null && claudeTargetPercent !== null
      ? Math.round((actual - claudeTargetPercent) * 10) / 10
      : null;

  let mode: PaceMode = "on_pace";
  if (
    codexCircuitOpen ||
    (actual !== null && actual >= capPercent - 5) ||
    (paceDelta !== null && paceDelta >= 8)
  ) {
    mode = "hot";
  } else if (paceDelta !== null && paceDelta <= -10) {
    mode = "surplus";
  }

  const recommendation =
    mode === "hot"
      ? "Running hot or Codex held -> auto-offloading elastic sites to RTX 4090 (qwen3.6:27b / qwen3-vl:30b) to preserve cloud quota for core scripts."
      : mode === "surplus"
        ? "Surplus cloud headroom -> promoting high-leverage titles, packaging & quality polish up to Claude/Codex so zero paid weekly quota is wasted."
        : "Right on golden weekly curve -> creative scripts on Claude Max, reviews on Codex, mechanical/vision work on RTX 4090.";

  return {
    elapsedWeekPercent,
    hoursUntilReset,
    claudeActualPercent: actual,
    claudeTargetPercent,
    claudeCapPercent: capPercent,
    paceDelta,
    codexCircuitOpen,
    mode,
    recommendation,
  };
}
