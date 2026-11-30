// 72-Hour Auto-Packaging Rescue & Closed-Loop Format Attribution Engine.
// Audits published Longs aged 20h-96h:
//  - Detects "Hidden Gems" (strong retention AVD >= 40% but low CTR < 4.5% or views < 45% of channel median)
//  - Generates TitleFirst-verified sharper rescue titles & thumbnail focal recommendations
//  - Computes empirical 28-day Format & Game Attribution so editorial engines learn what drives watch hours.

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";
import { scorePackagingConcept } from "./titleFirst.ts";

export interface RescueCandidate {
  episodeId: string;
  youtubeVideoId: string;
  currentTitle: string;
  game: string;
  ageHours: number;
  views: number;
  channelMedianViews: number;
  ctrPercent: number | null;
  avdPercent: number | null;
  diagnosis: "hidden_gem_low_ctr" | "underperforming_packaging";
  suggestedTitle: string;
  suggestedTitleScore: number;
  thumbnailDirection: string;
  autoApplied: boolean;
}

export interface FormatAttributionRow {
  key: string;
  videos: number;
  medianViews: number;
  meanAvdPercent: number | null;
  totalViews: number;
}

export interface PackagingRescueReport {
  updatedAt: string;
  channelMedianLongViews: number;
  candidates: RescueCandidate[];
  attribution: {
    byLane: FormatAttributionRow[];
    byGame: FormatAttributionRow[];
  };
}

export const packagingRescuePath = (dataDir: string) =>
  path.join(dataDir, "packaging-rescue.json");

export async function readPackagingRescueReport(
  dataDir: string,
): Promise<PackagingRescueReport> {
  try {
    return JSON.parse(
      await fs.readFile(packagingRescuePath(dataDir), "utf8"),
    ) as PackagingRescueReport;
  } catch {
    return {
      updatedAt: "",
      channelMedianLongViews: 0,
      candidates: [],
      attribution: { byLane: [], byGame: [] },
    };
  }
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0
    ? Math.round((s[mid - 1]! + s[mid]!) / 2)
    : Math.round(s[mid]!);
}

/** Extracts a clean short game name from raw game_title fields that may carry full brief notes (pure). */
export function cleanGameLabel(rawGame: string): string {
  const head = (rawGame || "Gaming")
    .split(/[;|—–]|:\s+(?:nine|ten|every|full|all|target)/i)[0]
    ?.trim();
  const compact = (head || "Gaming").replace(/\s+/g, " ").trim();
  return compact.length > 32 ? compact.split(/\s+/).slice(0, 4).join(" ") : compact;
}

/** Builds a sharper curiosity-gap rescue title from an underperforming title + game (pure). */
export function craftRescueTitle(currentTitle: string, game: string): {
  title: string;
  score: number;
  thumbnailText: string;
} {
  const cleanGame = cleanGameLabel(game);
  const stripped = currentTitle
    .replace(/\s*[-|:]\s*(explained|review|breakdown|news|update).*$/i, "")
    .replace(/^(breaking|news|official)\s*:\s*/i, "")
    .trim();

  const candidates = [
    `Why ${cleanGame} Just Changed Everything`,
    `The Real Reason ${cleanGame} Fans Are Furious`,
    `What Nobody Noticed About ${stripped.slice(0, 34)}`,
    `How ${cleanGame} Secretly Broke Its Own Rules`,
  ].map((t) => (t.length > 62 ? `${t.slice(0, 59).trim()}...` : t));

  let bestTitle = candidates[0]!;
  let bestScore = -1;
  let bestThumb = cleanGame.split(/\s+/).slice(0, 3).join(" ").toUpperCase();

  for (const candidate of candidates) {
    if (candidate.toLowerCase() === currentTitle.trim().toLowerCase()) continue;
    const thumb =
      candidate.includes("Furious")
        ? "THEY LIED"
        : candidate.includes("Secretly")
          ? "HIDDEN TRUTH"
          : "BIG SHIFT";
    const audit = scorePackagingConcept({
      title: candidate,
      thumbText: thumb,
      visualHook: `${cleanGame} key hero frame with stark contrast`,
      angle: candidate.includes("Furious") ? "conflict" : "curiosity",
    });
    const score100 = Math.round(audit.score * 10);
    if (score100 > bestScore) {
      bestScore = score100;
      bestTitle = candidate;
      bestThumb = thumb;
    }
  }

  return { title: bestTitle, score: Math.max(0, bestScore), thumbnailText: bestThumb };
}

/** Runs 72h packaging rescue audit + 28d closed-loop attribution from Postgres/PGlite. */
export async function runPackagingRescueJob(opts: {
  db: Db;
  dataDir: string;
  now?: Date;
  applyTitle?: (youtubeVideoId: string, newTitle: string) => Promise<void>;
  notify?: (text: string) => Promise<void>;
}): Promise<PackagingRescueReport> {
  const now = opts.now ?? new Date();
  const autoApply = process.env.PACKAGING_RESCUE_AUTO === "true" && Boolean(opts.applyTitle);

  const rows = await opts.db
    .query<{
      id: string;
      lane: string;
      youtube_video_id: string | null;
      title: string | null;
      game: string | null;
      published_at: string | Date;
      views: number | null;
      avd_pct: number | null;
      ctr_pct: number | null;
    }>(
      `SELECT e.id,
              e.lane,
              e.youtube_video_id,
              COALESCE(e.script_json->'youtube'->>'title', e.story_json->>'headline', e.id) AS title,
              COALESCE(NULLIF(e.script_json->>'game_title', ''), NULLIF(e.story_json->>'gameHint', ''), 'General Gaming') AS game,
              COALESCE(e.publish_at, e.created_at) AS published_at,
              MAX(m.views) AS views,
              MAX((m.raw->>'averageViewPercentage')::real) AS avd_pct,
              MAX((m.raw->>'ctr')::real) AS ctr_pct
         FROM episodes e
         LEFT JOIN video_metrics m ON m.episode_id = e.id
        WHERE e.status = 'published'
          AND COALESCE(e.publish_at, e.created_at) > $1::timestamptz - interval '28 days'
        GROUP BY e.id, e.lane, e.youtube_video_id, e.script_json, e.story_json, e.publish_at, e.created_at`,
      [now],
    )
    .catch(() => []);

  const longViews = rows
    .filter((r) => (r.lane === "longform" || r.lane === "documentary") && Number(r.views ?? 0) > 0)
    .map((r) => Number(r.views));
  const channelMedianLongViews = Math.max(100, median(longViews));

  // Track already-rescued videos so we never rescue a video more than once
  const prior = await readPackagingRescueReport(opts.dataDir);
  const alreadyRescued = new Set(
    prior.candidates.filter((c) => c.autoApplied).map((c) => c.episodeId),
  );

  const candidates: RescueCandidate[] = [];
  for (const r of rows) {
    if (r.lane !== "longform" && r.lane !== "documentary") continue;
    if (!r.youtube_video_id) continue;
    const ageHours =
      (now.getTime() - new Date(r.published_at).getTime()) / 3_600_000;
    if (ageHours < 20 || ageHours > 96) continue;

    const views = Number(r.views ?? 0);
    const avd = r.avd_pct !== null && Number.isFinite(Number(r.avd_pct)) ? Number(r.avd_pct) : null;
    const ctr = r.ctr_pct !== null && Number.isFinite(Number(r.ctr_pct)) ? Number(r.ctr_pct) : null;

    const hiddenGem =
      avd !== null &&
      avd >= 40 &&
      ((ctr !== null && ctr < 4.5) || views < channelMedianLongViews * 0.65);
    const underperforming = views < channelMedianLongViews * 0.45;
    if (!hiddenGem && !underperforming) continue;

    const crafted = craftRescueTitle(r.title ?? r.id, r.game ?? "Gaming");
    let applied = alreadyRescued.has(r.id);
    if (autoApply && !applied && opts.applyTitle && crafted.score >= 70) {
      await opts.applyTitle(r.youtube_video_id, crafted.title).then(
        () => {
          applied = true;
        },
        (err) => {
          log("warn", "packaging rescue auto-apply failed", {
            episodeId: r.id,
            error: String(err),
          });
        },
      );
    }

    candidates.push({
      episodeId: r.id,
      youtubeVideoId: r.youtube_video_id,
      currentTitle: r.title ?? r.id,
      game: r.game ?? "Gaming",
      ageHours: Math.round(ageHours * 10) / 10,
      views,
      channelMedianViews: channelMedianLongViews,
      ctrPercent: ctr,
      avdPercent: avd,
      diagnosis: hiddenGem ? "hidden_gem_low_ctr" : "underperforming_packaging",
      suggestedTitle: crafted.title,
      suggestedTitleScore: crafted.score,
      thumbnailDirection: `High-contrast single focal subject + max 3 words "${crafted.thumbnailText}"`,
      autoApplied: applied,
    });
  }

  // Closed-loop 28-day attribution by lane and game
  const groupStats = (keyFn: (r: (typeof rows)[number]) => string): FormatAttributionRow[] => {
    const map = new Map<string, { views: number[]; avds: number[] }>();
    for (const r of rows) {
      const k = keyFn(r);
      const bucket = map.get(k) ?? { views: [], avds: [] };
      const v = Number(r.views ?? 0);
      if (v > 0) bucket.views.push(v);
      if (r.avd_pct !== null && Number.isFinite(Number(r.avd_pct))) {
        bucket.avds.push(Number(r.avd_pct));
      }
      map.set(k, bucket);
    }
    return [...map.entries()]
      .map(([key, b]) => ({
        key,
        videos: b.views.length,
        medianViews: median(b.views),
        meanAvdPercent: b.avds.length
          ? Math.round((b.avds.reduce((a, x) => a + x, 0) / b.avds.length) * 10) / 10
          : null,
        totalViews: b.views.reduce((a, x) => a + x, 0),
      }))
      .filter((x) => x.videos > 0)
      .sort((a, b) => b.totalViews - a.totalViews)
      .slice(0, 12);
  };

  const report: PackagingRescueReport = {
    updatedAt: now.toISOString(),
    channelMedianLongViews,
    candidates,
    attribution: {
      byLane: groupStats((r) => r.lane),
      byGame: groupStats((r) => r.game ?? "General Gaming"),
    },
  };

  await fs.mkdir(opts.dataDir, { recursive: true });
  const out = packagingRescuePath(opts.dataDir);
  await fs.writeFile(`${out}.tmp`, JSON.stringify(report, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);

  if (candidates.length > 0 && opts.notify) {
    const lines = [
      `🎯 **72h Packaging Rescue Radar** (${candidates.length} Long${candidates.length > 1 ? "s" : ""} flagged):`,
      ...candidates.slice(0, 3).map(
        (c) =>
          `• **${c.currentTitle}** (${c.views} views at ${c.ageHours}h, ${c.diagnosis}) -> Suggested: "${c.suggestedTitle}" [${c.suggestedTitleScore}/100]`,
      ),
    ];
    await opts.notify(lines.join("\n").slice(0, 1900)).catch(() => undefined);
  }

  log("info", "packaging rescue audit complete", {
    candidates: candidates.length,
    medianLongViews: channelMedianLongViews,
  });
  return report;
}
