// Experiment concurrency governor: stops statistical starvation when too many
// simultaneous 50/50 A/B flags split a ~30-Short/week channel into tiny cells
// that never reach the 20-Shorts-per-arm verdict bar.

export interface ExperimentDescriptor {
  key: string;
  envVar: string;
  scope: "shorts" | "long";
  /** Lower number = higher priority (kept active when concurrency cap is exceeded). */
  priority: number;
  /** True when the experiment is active in the given env map. */
  isActive: (env: Record<string, string | undefined>) => boolean;
}

const isPositiveShare = (raw: string | undefined): boolean => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n < 1;
};

const isOnMode = (raw: string | undefined): boolean => {
  const v = (raw ?? "").trim().toLowerCase();
  return v === "on" || v === "check" || v === "fix" || v === "true" || v === "1" || v === "sparse";
};

/** Registry of split-arm experiments across Pulse Factory. */
export const EXPERIMENT_REGISTRY: ExperimentDescriptor[] = [
  {
    key: "story_premise_gate",
    envVar: "STORY_PREMISE_GATE_SHARE",
    scope: "shorts",
    priority: 10,
    isActive: (e) => isPositiveShare(e.STORY_PREMISE_GATE_SHARE),
  },
  {
    key: "short_parallax",
    envVar: "SHORT_PARALLAX_SHARE",
    scope: "shorts",
    priority: 20,
    isActive: (e) => isPositiveShare(e.SHORT_PARALLAX_SHARE),
  },
  {
    key: "script_room",
    envVar: "SCRIPT_ROOM",
    scope: "shorts",
    priority: 30,
    isActive: (e) => isOnMode(e.SCRIPT_ROOM) && isPositiveShare(e.SCRIPT_ROOM_SHARE ?? "0.5"),
  },
  {
    key: "script_desk",
    envVar: "SCRIPT_DESK",
    scope: "shorts",
    priority: 40,
    isActive: (e) => isOnMode(e.SCRIPT_DESK) && isPositiveShare(e.SCRIPT_DESK_SHARE ?? "0.5"),
  },
  {
    key: "frame_focus",
    envVar: "FRAME_FOCUS",
    scope: "shorts",
    priority: 50,
    isActive: (e) => isOnMode(e.FRAME_FOCUS) && isPositiveShare(e.FRAME_FOCUS_SHARE ?? "0.5"),
  },
  {
    key: "short_sound_plan",
    envVar: "SHORT_SOUND_PLAN",
    scope: "shorts",
    priority: 60,
    isActive: (e) =>
      (e.SHORT_SOUND_PLAN ?? "").trim().toLowerCase() === "sparse" &&
      isPositiveShare(e.SHORT_SOUND_SPARSE_SHARE ?? "0.5"),
  },
  {
    key: "short_layouts",
    envVar: "SHORT_LAYOUTS",
    scope: "shorts",
    priority: 70,
    isActive: (e) => isOnMode(e.SHORT_LAYOUTS) && isPositiveShare(e.SHORT_LAYOUTS_SHARE ?? "0.5"),
  },
  {
    key: "short_first_shot",
    envVar: "SHORT_FIRST_SHOT_MIN_S",
    scope: "shorts",
    priority: 80,
    isActive: (e) =>
      Number(e.SHORT_FIRST_SHOT_MIN_S || 0) > 0 &&
      isPositiveShare(e.SHORT_FIRST_SHOT_SHARE ?? "0.5"),
  },
  {
    key: "why_length_ab",
    envVar: "WHY_LENGTH_AB",
    scope: "shorts",
    priority: 90,
    isActive: (e) => (e.WHY_LENGTH_AB ?? "").trim().toLowerCase() === "true",
  },
  {
    key: "game_audio_bed",
    envVar: "GAME_AUDIO_SHARE",
    scope: "shorts",
    priority: 100,
    isActive: (e) =>
      (e.GAME_AUDIO_BED ?? "").trim().toLowerCase() === "true" &&
      isPositiveShare(e.GAME_AUDIO_SHARE ?? "0.5"),
  },
  {
    key: "funnel_test",
    envVar: "FUNNEL_TEST",
    scope: "long",
    priority: 20,
    isActive: (e) =>
      (e.FUNNEL_TEST ?? "").trim().toLowerCase() === "true" &&
      isPositiveShare(e.FUNNEL_SHARE ?? "0.5"),
  },
  {
    key: "weekly_explained_test",
    envVar: "WEEKLY_EXPLAINED_TEST",
    scope: "long",
    priority: 30,
    isActive: (e) => (e.WEEKLY_EXPLAINED_TEST ?? "").trim().toLowerCase() === "true",
  },
];

export interface ExperimentGuardReport {
  maxPerScope: number;
  activeTotal: number;
  kept: string[];
  pausedForFocus: string[];
  /** Estimated weeks to reach 20 Shorts/arm for a single interaction cell at weeklyShorts/week. */
  estimatedWeeksToVerdict: number;
  starved: boolean;
}

/**
 * Evaluates active A/B experiments against a concurrency budget (default 2 per scope)
 * and returns which experiments should stay active vs pause until earlier verdicts land.
 */
export function evaluateExperimentConcurrency(
  env: Record<string, string | undefined>,
  opts: { maxPerScope?: number; weeklyShorts?: number } = {},
): ExperimentGuardReport {
  const maxPerScope = Math.max(1, opts.maxPerScope ?? 2);
  const weeklyShorts = Math.max(1, opts.weeklyShorts ?? 30);

  const active = EXPERIMENT_REGISTRY.filter((d) => d.isActive(env)).sort(
    (a, b) => a.priority - b.priority,
  );
  const byScope = { shorts: 0, long: 0 };
  const kept: string[] = [];
  const pausedForFocus: string[] = [];

  for (const exp of active) {
    if (byScope[exp.scope] < maxPerScope) {
      byScope[exp.scope]++;
      kept.push(exp.key);
    } else {
      pausedForFocus.push(exp.key);
    }
  }

  const activeShorts = active.filter((a) => a.scope === "shorts").length;
  // To observe 20 samples in a non-confounded cell across N simultaneous 50/50 tests scales with N.
  const estimatedWeeksToVerdict =
    activeShorts === 0
      ? 0
      : Math.round(((40 * Math.max(1, activeShorts / 1.5)) / weeklyShorts) * 10) / 10;

  return {
    maxPerScope,
    activeTotal: active.length,
    kept,
    pausedForFocus,
    estimatedWeeksToVerdict,
    starved: pausedForFocus.length > 0,
  };
}
