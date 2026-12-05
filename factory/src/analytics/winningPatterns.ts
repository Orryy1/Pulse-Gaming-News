// Self-Learning Channel DNA & Winning-Pattern Extractor.
// Analyses Pulse Gaming's own top-performing Shorts and Long-Form episodes from
// Postgres (episodes + metrics) to discover empirically what wins on THIS channel:
//   - Top-performing title patterns (question / number / secret / verdict / franchise-first)
//   - Optimal duration sweet-spots for Shorts and Long-Form
//   - Highest-velocity franchises and lanes
//   - Ready-to-inject "Channel DNA" prompt block so script & title generators
//     continuously compound on real proven breakouts every 12 hours.

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";

export interface PerformanceRow {
  id: string;
  lane: string;
  title: string;
  gameTitle: string;
  durationSeconds: number;
  views: number;
  avdPercent: number | null;
  likes: number;
}

export interface PatternBucket {
  pattern: string;
  count: number;
  medianViews: number;
  liftVsChannel: number;
}

export interface WinningPatternsSnapshot {
  updatedAt: string;
  episodesAnalysed: number;
  shortsMedianViews: number;
  longMedianViews: number;
  topTitlePatterns: PatternBucket[];
  topGames: Array<{ game: string; episodes: number; medianViews: number; bestViews: number }>;
  sweetSpotShortSeconds: { min: number; max: number; sampleCount: number };
  topExemplars: Array<{ lane: string; title: string; views: number; avdPercent: number | null }>;
  promptDNA: string;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? Math.round((s[mid - 1]! + s[mid]!) / 2) : Math.round(s[mid]!);
}

/** Classifies a YouTube title into high-signal packaging archetypes. */
export function classifyTitlePatterns(title: string): string[] {
  const t = title.trim();
  const out: string[] = [];
  if (/\?$/.test(t) || /^(why|how|what|is|did|can)\b/i.test(t)) out.push("curiosity_question");
  if (/\b\d+\b/.test(t)) out.push("specific_number");
  if (/\b(secret|hidden|missed|never|nobody|truth|actually|real reason)\b/i.test(t)) out.push("hidden_truth");
  if (/\b(tested|proven|confirmed|busted|ranked|worst|best|verdict)\b/i.test(t)) out.push("proof_or_verdict");
  if (/[:|—-]/.test(t)) out.push("split_hook");
  if (t.length <= 52) out.push("tight_mobile_title");
  if (!out.length) out.push("straight_headline");
  return out;
}

/** Pure analyser: distils real channel performance rows into actionable Channel DNA. */
export function computeWinningPatterns(rows: readonly PerformanceRow[]): WinningPatternsSnapshot {
  const valid = rows.filter((r) => r.title.trim().length > 0 && r.views >= 0);
  const shorts = valid.filter((r) => r.lane !== "longform");
  const longs = valid.filter((r) => r.lane === "longform");

  const shortsMedian = Math.max(1, median(shorts.map((r) => r.views)));
  const longMedian = Math.max(1, median(longs.map((r) => r.views)));
  const overallMedian = Math.max(1, median(valid.map((r) => r.views)));

  const patternViews = new Map<string, number[]>();
  const gameBuckets = new Map<string, number[]>();

  for (const r of valid) {
    for (const p of classifyTitlePatterns(r.title)) {
      const arr = patternViews.get(p) ?? [];
      arr.push(r.views);
      patternViews.set(p, arr);
    }
    const g = r.gameTitle.trim();
    if (g && g.length <= 42) {
      const arr = gameBuckets.get(g) ?? [];
      arr.push(r.views);
      gameBuckets.set(g, arr);
    }
  }

  const topTitlePatterns: PatternBucket[] = [...patternViews.entries()]
    .filter(([, arr]) => arr.length >= 2)
    .map(([pattern, arr]) => {
      const med = median(arr);
      return {
        pattern,
        count: arr.length,
        medianViews: med,
        liftVsChannel: Math.round((med / overallMedian) * 100) / 100,
      };
    })
    .sort((a, b) => b.liftVsChannel - a.liftVsChannel || b.medianViews - a.medianViews)
    .slice(0, 6);

  const topGames = [...gameBuckets.entries()]
    .map(([game, arr]) => ({
      game,
      episodes: arr.length,
      medianViews: median(arr),
      bestViews: Math.max(...arr),
    }))
    .sort((a, b) => b.medianViews - a.medianViews || b.bestViews - a.bestViews)
    .slice(0, 8);

  // Find Short duration sweet-spot among top-half Shorts
  const topShorts = [...shorts]
    .sort((a, b) => b.views - a.views)
    .slice(0, Math.max(3, Math.ceil(shorts.length * 0.4)))
    .filter((r) => r.durationSeconds >= 15 && r.durationSeconds <= 90);
  const durs = topShorts.map((r) => r.durationSeconds).sort((a, b) => a - b);
  const sweetSpotShortSeconds = durs.length
    ? {
        min: Math.round(durs[Math.floor(durs.length * 0.2)] ?? 28),
        max: Math.round(durs[Math.floor(durs.length * 0.8)] ?? 52),
        sampleCount: durs.length,
      }
    : { min: 28, max: 52, sampleCount: 0 };

  const topExemplars = [...valid]
    .sort((a, b) => b.views - a.views)
    .slice(0, 5)
    .map((r) => ({
      lane: r.lane,
      title: r.title.slice(0, 85),
      views: r.views,
      avdPercent: r.avdPercent,
    }));

  const patternStr = topTitlePatterns
    .slice(0, 3)
    .map((p) => `${p.pattern} (${p.liftVsChannel}x median)`)
    .join(", ");
  const gameStr = topGames
    .slice(0, 4)
    .map((g) => `${g.game} (med ${g.medianViews})`)
    .join(", ");

  const promptDNA = [
    `LIVE CHANNEL DNA (${valid.length} published episodes analysed):`,
    patternStr ? `- Highest-performing title structures: ${patternStr}.` : "",
    gameStr ? `- Strongest audience franchises: ${gameStr}.` : "",
    `- Short duration sweet-spot: ${sweetSpotShortSeconds.min}-${sweetSpotShortSeconds.max}s (tight payoff, zero dead air).`,
    topExemplars.length
      ? `- Top recent proven winners: ${topExemplars.slice(0, 3).map((e) => `"${e.title}" (${e.views} views)`).join(" | ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    updatedAt: new Date().toISOString(),
    episodesAnalysed: valid.length,
    shortsMedianViews: shortsMedian,
    longMedianViews: longMedian,
    topTitlePatterns,
    topGames,
    sweetSpotShortSeconds,
    topExemplars,
    promptDNA,
  };
}

export async function readWinningPatterns(dataDir: string): Promise<WinningPatternsSnapshot> {
  const file = path.join(dataDir, "winning-patterns.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as WinningPatternsSnapshot;
  } catch {
    return computeWinningPatterns([]);
  }
}

export async function runWinningPatternsJob(opts: {
  db: Db;
  dataDir: string;
}): Promise<WinningPatternsSnapshot> {
  const rows = await opts.db.query<{
    id: string;
    lane: string;
    title: string | null;
    game_title: string | null;
    duration_s: number | null;
    views: number | null;
    avd_pct: number | null;
    likes: number | null;
  }>(
    `SELECT e.id, e.lane,
            COALESCE(e.script_json->'youtube'->>'title', e.script_json->>'headline', '') AS title,
            COALESCE(e.script_json->>'game_title', '') AS game_title,
            COALESCE((e.qa_json->'technical'->'probe'->>'durationSeconds')::numeric, 45) AS duration_s,
            COALESCE((SELECT max(m.views) FROM video_metrics m WHERE m.episode_id = e.id), 0) AS views,
            (SELECT max((m.raw->>'averageViewPercentage')::real) FROM video_metrics m WHERE m.episode_id = e.id) AS avd_pct,
            COALESCE((SELECT max(m.likes) FROM video_metrics m WHERE m.episode_id = e.id), 0) AS likes
       FROM episodes e
      WHERE e.status = 'published'
        AND e.created_at > now() - interval '45 days'
      ORDER BY e.created_at DESC
      LIMIT 180`,
  );

  const parsed: PerformanceRow[] = rows.map((r) => ({
    id: r.id,
    lane: r.lane,
    title: String(r.title || ""),
    gameTitle: String(r.game_title || ""),
    durationSeconds: Number(r.duration_s || 45),
    views: Number(r.views || 0),
    avdPercent: r.avd_pct != null ? Number(r.avd_pct) : null,
    likes: Number(r.likes || 0),
  }));

  const snapshot = computeWinningPatterns(parsed);
  const file = path.join(opts.dataDir, "winning-patterns.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(snapshot, null, 2), "utf8");
  log("info", "winning-patterns channel DNA updated", {
    analysed: snapshot.episodesAnalysed,
    topPattern: snapshot.topTitlePatterns[0]?.pattern ?? null,
    topGame: snapshot.topGames[0]?.game ?? null,
  });
  return snapshot;
}
