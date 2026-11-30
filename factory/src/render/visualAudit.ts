// Deterministic Cinema Visual Quality Audit (The 6 MrBeast / 1M-Sub Visual Laws).
// Scores any planned Short or Long timeline BEFORE rendering so static marathons,
// opening blackout dips, cluttered headlines, or repetitive motion are flagged upfront.

export interface VisualShotSummary {
  startSec: number;
  endSec: number;
  isMovingFootage: boolean;
  cameraMove?: string;
}

export interface VisualAuditInput {
  format: "short" | "long";
  hookHeadline: string;
  shots: readonly VisualShotSummary[];
  /** Duration of any dark/opaque sting in the opening 3 seconds (seconds). */
  openingBlackoutSeconds?: number;
  /** True when bottom 25% Shorts UI safe zone is respected. */
  safeZoneClear?: boolean;
}

export interface VisualAuditResult {
  score: number; // 0-100
  grade: "S" | "A" | "B" | "C" | "D";
  pass: boolean;
  metrics: {
    maxStaticHoldSec: number;
    movingFootageShare: number;
    hookWordCount: number;
    consecutiveDuplicateMoves: number;
  };
  issues: string[];
}

/** Pure pre-render cinema quality auditor (0-100). */
export function auditVisualPlan(input: VisualAuditInput): VisualAuditResult {
  const maxAllowedStatic = input.format === "short" ? 3.2 : 6.2;
  let totalSec = 0;
  let movingSec = 0;
  let maxStaticHoldSec = 0;
  let duplicateMoves = 0;

  for (let i = 0; i < input.shots.length; i++) {
    const s = input.shots[i]!;
    const dur = Math.max(0, s.endSec - s.startSec);
    totalSec += dur;
    if (s.isMovingFootage) {
      movingSec += dur;
    } else if (dur > maxStaticHoldSec) {
      maxStaticHoldSec = dur;
    }
    if (
      i > 0 &&
      s.cameraMove &&
      s.cameraMove === input.shots[i - 1]!.cameraMove
    ) {
      duplicateMoves++;
    }
  }

  const movingFootageShare =
    totalSec > 0 ? Math.round((movingSec / totalSec) * 1000) / 1000 : 0;
  const hookWords = input.hookHeadline.trim().split(/\s+/).filter(Boolean);
  const hookWordCount = hookWords.length;
  const blackout = Math.max(0, input.openingBlackoutSeconds ?? 0);

  let score = 100;
  const issues: string[] = [];

  if (maxStaticHoldSec > maxAllowedStatic) {
    score -= 22;
    issues.push(
      `Static hold of ${maxStaticHoldSec.toFixed(1)}s exceeds ${maxAllowedStatic}s ${input.format} ceiling`,
    );
  }
  if (movingFootageShare < 0.65 && input.shots.length > 0) {
    score -= 20;
    issues.push(
      `Moving footage share ${Math.round(movingFootageShare * 100)}% is below 65% cinema floor`,
    );
  }
  if (blackout > 0.5) {
    score -= 20;
    issues.push(
      `Opening blackout sting (${blackout.toFixed(2)}s) risks swipe-away in seconds 1-3`,
    );
  }
  if (hookWordCount > 9) {
    score -= 14;
    issues.push(
      `Hook headline has ${hookWordCount} words (target <=8 words for instant mobile read)`,
    );
  }
  if (duplicateMoves > 1) {
    score -= 10;
    issues.push(
      `${duplicateMoves} consecutive duplicate camera moves reduce visual freshness`,
    );
  }
  if (input.safeZoneClear === false) {
    score -= 14;
    issues.push("Bottom 25% mobile UI safe zone obstructed");
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const grade: VisualAuditResult["grade"] =
    finalScore >= 90
      ? "S"
      : finalScore >= 78
        ? "A"
        : finalScore >= 65
          ? "B"
          : finalScore >= 50
            ? "C"
            : "D";

  return {
    score: finalScore,
    grade,
    pass: finalScore >= 72,
    metrics: {
      maxStaticHoldSec: Math.round(maxStaticHoldSec * 10) / 10,
      movingFootageShare,
      hookWordCount,
      consecutiveDuplicateMoves: duplicateMoves,
    },
    issues,
  };
}
