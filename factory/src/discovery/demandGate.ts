// Strict Live-Demand Gate for Long-Form Production.
// Prevents wasting 2-hour Remotion renders on zero-demand cold topics (e.g. a 3-view
// retrospective) while massive viral waves are active. Scores every candidate Long topic
// (0-100) against 4 real-time signals already collected by the factory:
//  1. Active WarRoom tentpole games (+45)
//  2. Live >=5x Outlier Radar viral topics (+35)
//  3. Own-channel SeriesMomentum breakout franchises (+30)
//  4. High-intent Audience Comment Demand (+25)

import { currentWarRoomPolicy } from "../warroom.ts";
import { readOutlierSnapshot } from "./outlierJob.ts";
import { readSeriesMomentum } from "../analytics/seriesMomentum.ts";
import { readCommentDemand } from "./commentDemand.ts";

export interface DemandGateVerdict {
  topic: string;
  game: string;
  score: number; // 0-100
  pass: boolean;
  minScore: number;
  signals: string[];
  recommendation: string;
}

export interface DemandBackedLongPitch {
  title: string;
  franchise: string;
  score: number;
  source: "war_room" | "outlier_radar" | "series_momentum" | "comment_demand";
  why: string;
}

export interface DemandGateBoard {
  generatedAt: string;
  minPassScore: number;
  warRoomActive: boolean;
  warRoomGames: string[];
  greenlitPitches: DemandBackedLongPitch[];
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function fuzzyMatch(haystack: string, needle: string): boolean {
  const h = norm(haystack);
  const n = norm(needle);
  if (!h || !n || n.length < 3) return false;
  if (h.includes(n) || n.includes(h)) return true;
  const words = n.split(" ").filter((w) => w.length >= 4);
  return words.length > 0 && words.every((w) => h.includes(w));
}

/**
 * Evaluates whether a candidate Long-Form topic has sufficient live audience demand
 * to justify a 2-hour render slot (async over local factory snapshots — zero API cost).
 */
export async function evaluateLongDemand(opts: {
  topic: string;
  game?: string;
  dataDir: string;
  minScore?: number;
}): Promise<DemandGateVerdict> {
  const minScore = opts.minScore ?? Number(process.env.DEMAND_GATE_MIN_SCORE || 30);
  const hay = `${opts.game ?? ""} ${opts.topic}`.trim();
  const signals: string[] = [];
  let score = 0;

  // 1. Active WarRoom tentpole boost
  const war = currentWarRoomPolicy();
  if (war.active && war.games.some((g) => fuzzyMatch(hay, g))) {
    score += 45;
    signals.push(`Active WarRoom tentpole (${war.eventName})`);
  }

  // 2. Live >=5x Outlier Radar match
  const outliers = await readOutlierSnapshot(opts.dataDir);
  const matchedOutlier = outliers.leads.find(
    (l) =>
      fuzzyMatch(hay, l.title) ||
      (l.matchedFandom ? fuzzyMatch(hay, l.matchedFandom) : false),
  );
  if (matchedOutlier) {
    score += 35;
    signals.push(
      `Outlier Radar ${matchedOutlier.outlierRatio}x wave ("${matchedOutlier.title.slice(0, 50)}")`,
    );
  }

  // 3. Own-channel SeriesMomentum breakout franchise
  const series = await readSeriesMomentum(opts.dataDir);
  const matchedSeries = series.franchises.find(
    (f) => (f.status === "breakout" || f.status === "rising") && fuzzyMatch(hay, f.franchise),
  );
  if (matchedSeries) {
    const pts = matchedSeries.status === "breakout" ? 30 : 20;
    score += pts;
    signals.push(
      `Channel ${matchedSeries.status} franchise: ${matchedSeries.franchise} (${matchedSeries.momentumRatio}x median)`,
    );
  }

  // 4. Audience Comment Demand cluster
  const demand = await readCommentDemand(opts.dataDir);
  const matchedDemand = demand.pitches.find(
    (p) =>
      (p.franchise !== "General Gaming" && fuzzyMatch(hay, p.franchise)) ||
      fuzzyMatch(hay, p.sampleQuestion),
  );
  if (matchedDemand) {
    score += 25;
    signals.push(
      `Audience demand: ${matchedDemand.mentions} viewer requests (${matchedDemand.franchise})`,
    );
  }

  const finalScore = Math.min(100, score);
  const pass = finalScore >= minScore;

  return {
    topic: opts.topic,
    game: opts.game ?? "",
    score: finalScore,
    pass,
    minScore,
    signals,
    recommendation: pass
      ? `GREENLIT (${finalScore}/100) — backed by ${signals.length} live demand signal${signals.length > 1 ? "s" : ""}`
      : `HOLD (${finalScore}/100 < ${minScore}) — zero live viral wave; prioritise WarRoom / Outlier / Series breakout pitches instead`,
  };
}

/** Builds a ranked live board of highest-EV Long-form pitches backed by real demand data. */
export async function buildDemandBackedLongBoard(
  dataDir: string,
  now = new Date(),
): Promise<DemandGateBoard> {
  const minPassScore = Number(process.env.DEMAND_GATE_MIN_SCORE || 30);
  const war = currentWarRoomPolicy(process.env, now);
  const [outliers, series, demand] = await Promise.all([
    readOutlierSnapshot(dataDir),
    readSeriesMomentum(dataDir),
    readCommentDemand(dataDir),
  ]);

  const pitches: DemandBackedLongPitch[] = [];

  if (war.active && war.games.length > 0) {
    const leadGame = war.games[0]!;
    pitches.push({
      title: `We Tested ${leadGame}'s Wildest Claims Live (Full Breakdown)`,
      franchise: leadGame,
      score: 95,
      source: "war_room",
      why: `Active tentpole WarRoom: ${war.eventName}`,
    });
  }

  for (const o of outliers.leads.slice(0, 4)) {
    pitches.push({
      title: `Why Everyone Is Talking About: ${o.title.slice(0, 52)}`,
      franchise: o.matchedFandom || o.channelTitle,
      score: Math.min(94, Math.max(70, o.breakoutScore)),
      source: "outlier_radar",
      why: `${o.outlierRatio}x channel median (${o.views.toLocaleString()} views in ${Math.round(o.ageHours)}h)`,
    });
  }

  for (const s of series.topBreakouts.slice(0, 3)) {
    pitches.push({
      title: s.sequelPlan[2] || `How ${s.franchise} Took Over Pulse Gaming`,
      franchise: s.franchise,
      score: Math.min(92, Math.round(65 + Math.min(25, s.momentumRatio * 2))),
      source: "series_momentum",
      why: `Own-channel ${s.momentumRatio}x breakout (${s.totalViews21d.toLocaleString()} views across ${s.videos21d} videos)`,
    });
  }

  for (const c of demand.pitches.slice(0, 3)) {
    pitches.push({
      title: `${c.franchise}: Answering Your #1 Question — "${c.sampleQuestion.slice(0, 64)}"`,
      franchise: c.franchise,
      score: Math.min(90, c.demandScore),
      source: "comment_demand",
      why: `${c.mentions} viewer mentions (${c.intent})`,
    });
  }

  pitches.sort((a, b) => b.score - a.score);

  return {
    generatedAt: now.toISOString(),
    minPassScore,
    warRoomActive: war.active,
    warRoomGames: war.games,
    greenlitPitches: pitches.slice(0, 12),
  };
}
