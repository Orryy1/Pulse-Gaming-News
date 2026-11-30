// Pre-Publish Viral Readiness Scoreboard (0-100 Composite Predictor).
// Combines Pulse Gaming's 5 strongest empirical breakout predictors before an upload
// ships so weak packages are upgraded rather than burned on a live slot:
//  1. TitleFirst Packaging Strength (0-30)
//  2. LoopSeam / Retention Tightness (0-25)
//  3. PreRenderGate Visual Match Quality (0-20)
//  4. Outlier / Series Momentum Tailwind (0-15)
//  5. BingeFunnel Session Continuity Readiness (0-10)

export interface ViralScoreInput {
  /** TitleFirst score on 0-10 scale. */
  titleFirstScore: number;
  /** LoopSeam score on 0-100 scale (or retention tightness % for Longs). */
  loopOrRetentionScore: number;
  /** PreRenderGate mean visual score on 0-3 scale (optional; defaults to 2.0 if unrun). */
  preRenderMeanScore?: number | null;
  /** Outlier ratio (e.g. 5.0 = 5x channel median) or franchise momentum ratio. */
  demandRatio?: number;
  /** Whether the video has a verbal end-screen bridge / companion Shorts binge funnel ready. */
  hasBingeFunnel?: boolean;
}

export interface ViralReadinessScore {
  total: number; // 0-100
  grade: "S" | "A" | "B" | "C" | "D";
  breakdown: {
    packaging: number; // /30
    retention: number; // /25
    visualMatch: number; // /20
    demandTailwind: number; // /15
    bingeFunnel: number; // /10
  };
  readyToShip: boolean;
  actions: string[];
}

/** Pure composite Viral Readiness evaluator (0-100) with concrete lift actions. */
export function computeViralReadiness(
  input: ViralScoreInput,
): ViralReadinessScore {
  const packaging = Math.round(
    Math.max(0, Math.min(10, input.titleFirstScore)) * 3,
  );
  const retention = Math.round(
    (Math.max(0, Math.min(100, input.loopOrRetentionScore)) / 100) * 25,
  );
  const visualRaw =
    input.preRenderMeanScore !== undefined && input.preRenderMeanScore !== null
      ? Math.max(0, Math.min(3, input.preRenderMeanScore))
      : 2.0;
  const visualMatch = Math.round((visualRaw / 3) * 20);

  const ratio = Math.max(0, input.demandRatio ?? 1);
  const demandTailwind =
    ratio >= 5 ? 15 : ratio >= 3 ? 12 : ratio >= 1.5 ? 8 : 4;
  const bingeFunnel = input.hasBingeFunnel ? 10 : 0;

  const total = Math.min(
    100,
    packaging + retention + visualMatch + demandTailwind + bingeFunnel,
  );
  const grade: ViralReadinessScore["grade"] =
    total >= 88
      ? "S"
      : total >= 76
        ? "A"
        : total >= 64
          ? "B"
          : total >= 50
            ? "C"
            : "D";

  const actions: string[] = [];
  if (packaging < 22) {
    actions.push("Sharpen title curiosity gap & cut thumbnail text to <=3 non-echo words");
  }
  if (retention < 18) {
    actions.push("Tighten dead tail to <=2 frames and remove static holds >3s");
  }
  if (visualMatch < 14) {
    actions.push("Swap low-relevance (score 0/1) planned keyframes before rendering");
  }
  if (!input.hasBingeFunnel) {
    actions.push("Attach BingeFunnel companion Shorts + verbal nextDoc end-screen handoff");
  }

  return {
    total,
    grade,
    breakdown: {
      packaging,
      retention,
      visualMatch,
      demandTailwind,
      bingeFunnel,
    },
    readyToShip: total >= 65,
    actions,
  };
}
