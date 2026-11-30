// 5-KPI YPP North Star Scorecard (targeting 2027-01-31 YouTube Partner Programme bar).
// Computes the 5 metrics that actually drive channel establishment & breakout from
// the factory's Postgres/PGlite database, plus exact daily watch-hour pace needed.

import type { Db } from "../db.ts";
import { readYpp } from "../levers/ypp.ts";
import { readArchives } from "../relay/job.ts";

export const YPP_WATCH_HOURS_TARGET = 4_000;
export const YPP_SUBS_TARGET = 1_000;
export const NORTH_STAR_TARGETS = {
  longPerWeek: 2,
  shortsMedian72hViews: 500,
  subsPer1kViews: 2.0,
  maxFailureRatePercent: 5,
  loopAvdTargetPercent: 100,
} as const;

export interface NorthStarScorecard {
  generatedAt: string;
  yppDeadline: string;
  daysToYppDeadline: number;
  kpis: {
    /** 1. Trailing 7-day long-form videos published vs target (2/week). */
    longPublished7d: number;
    longTarget7d: number;
    /** 2. Trailing 7-day Shorts published & median views across 24h-72h readings. */
    shortsPublished7d: number;
    shortsMedianViews7d: number;
    /** 3. Shorts average viewed % and share of Shorts crossing >100% rewatch loop. */
    shortsMeanAvdPercent: number | null;
    shortsOver100AvdShare: number | null;
    /** 4. Pipeline reliability: failure rate over last 7 days (target < 5%). */
    failed7d: number;
    published7d: number;
    failureRatePercent: number;
    /** 5. Estimated watch hours captured in last 28d & pace vs YPP 4,000h goal. */
    watchHours365d: number;
    watchHours28d: number;
    shortsHours365d: number | null;
    subscribers: number | null;
    recentSubs28d: number | null;
    publicLiveArchives: number;
    pendingEraseSongArchives: number;
    projectedWatchHoursByDeadline: number;
    dailyWatchHoursNeeded: number;
  };
  status: "on_track" | "watch" | "at_risk";
  priorities: string[];
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? Math.round((s[mid - 1]! + s[mid]!) / 2) : Math.round(s[mid]!);
}

/** Computes the 5-KPI YPP North Star Scorecard directly from the database. */
export async function computeNorthStarScorecard(
  db: Db,
  opts: {
    now?: Date;
    yppDeadline?: string;
    knownWatchHours365d?: number;
    dataDir?: string;
  } = {},
): Promise<NorthStarScorecard> {
  const now = opts.now ?? new Date();
  const yppDeadline = opts.yppDeadline ?? process.env.YPP_DEADLINE ?? "2027-01-31";
  const deadlineMs = Date.parse(`${yppDeadline}T23:59:59Z`);
  const daysToYppDeadline = Math.max(
    1,
    Math.ceil(((Number.isFinite(deadlineMs) ? deadlineMs : now.getTime() + 60 * 86_400_000) - now.getTime()) / 86_400_000),
  );

  // 1. 7-day episode throughput & failure rate (uses episodes_lane_status_created_idx / episodes_created_idx)
  const epRows = await db.query<{ lane: string; status: string; n: string | number }>(
    `SELECT lane, status, count(*) AS n
       FROM episodes
      WHERE created_at > $1::timestamptz - interval '7 days'
      GROUP BY lane, status`,
    [now],
  );

  let published7d = 0;
  let failed7d = 0;
  let longPublished7d = 0;
  let shortsPublished7d = 0;

  for (const r of epRows) {
    const n = Number(r.n ?? 0);
    if (r.status === "published") {
      published7d += n;
      if (r.lane === "longform" || r.lane === "documentary") longPublished7d += n;
      else shortsPublished7d += n;
    } else if (r.status === "failed") {
      failed7d += n;
    }
  }
  const denom = published7d + failed7d;
  const failureRatePercent =
    denom > 0 ? Math.round((failed7d / denom) * 1000) / 10 : 0;

  // 2. 7-day Shorts views & AVD from video_metrics
  const metricRows = await db.query<{
    episode_id: string;
    lane: string;
    views: number | null;
    avg_pct: number | null;
    avg_sec: number | null;
  }>(
    `SELECT e.id AS episode_id, e.lane,
            MAX(m.views) AS views,
            MAX((m.raw->>'averageViewPercentage')::real) AS avg_pct,
            MAX((m.raw->>'averageViewDuration')::real) AS avg_sec
       FROM episodes e
       JOIN video_metrics m ON m.episode_id = e.id
      WHERE e.status = 'published'
        AND COALESCE(e.publish_at, e.created_at) > $1::timestamptz - interval '28 days'
      GROUP BY e.id, e.lane`,
    [now],
  ).catch(() => []);

  const shortViews: number[] = [];
  const shortAvds: number[] = [];
  let watchSeconds28d = 0;

  for (const m of metricRows) {
    const views = Number(m.views ?? 0);
    const avgSec = Number(m.avg_sec ?? 0);
    if (views > 0 && avgSec > 0) watchSeconds28d += views * avgSec;
    if (m.lane !== "longform" && m.lane !== "documentary") {
      if (views > 0) shortViews.push(views);
      if (m.avg_pct !== null && Number.isFinite(Number(m.avg_pct))) {
        shortAvds.push(Number(m.avg_pct));
      }
    }
  }

  const shortsMedianViews7d = median(shortViews);
  const shortsMeanAvdPercent = shortAvds.length
    ? Math.round((shortAvds.reduce((a, b) => a + b, 0) / shortAvds.length) * 10) / 10
    : null;
  const shortsOver100AvdShare = shortAvds.length
    ? Math.round((shortAvds.filter((v) => v >= 100).length / shortAvds.length) * 1000) / 1000
    : null;

  const ypp = opts.dataDir ? readYpp(opts.dataDir)?.latest : undefined;
  const dbWatchHours28d = Math.round((watchSeconds28d / 3600) * 10) / 10;
  const watchHours28d =
    ypp && ypp.recentHours > 0 ? Math.round(ypp.recentHours * 10) / 10 : dbWatchHours28d;
  const watchHours365d =
    opts.knownWatchHours365d ??
    (ypp ? Math.round(ypp.publicHours * 10) / 10 : watchHours28d);
  const dailyWatchRate =
    ypp && ypp.perDay > 0 ? ypp.perDay : watchHours28d / 28;
  const projectedWatchHoursByDeadline = Math.round(
    watchHours365d + dailyWatchRate * daysToYppDeadline,
  );
  const remainingHours = Math.max(0, YPP_WATCH_HOURS_TARGET - watchHours365d);
  const dailyWatchHoursNeeded = Math.round((remainingHours / daysToYppDeadline) * 10) / 10;
  const shortsHours365d =
    ypp && Number.isFinite(ypp.shortsHours) ? Math.round(ypp.shortsHours * 10) / 10 : null;
  const subscribers = ypp?.subscribers ?? null;
  const recentSubs28d = ypp?.recentSubs ?? null;
  const liveArchives = opts.dataDir ? readArchives(opts.dataDir) : [];
  const publicLiveArchives = liveArchives.length;
  const pendingEraseSongArchives = liveArchives.filter(
    (a) => a.eraseSong === "pending",
  ).length;

  const priorities: string[] = [];
  if (failureRatePercent > NORTH_STAR_TARGETS.maxFailureRatePercent) {
    priorities.push(
      `Cut pipeline failure rate from ${failureRatePercent}% to <${NORTH_STAR_TARGETS.maxFailureRatePercent}%`,
    );
  }
  if (longPublished7d < NORTH_STAR_TARGETS.longPerWeek) {
    priorities.push(
      `Raise long-form cadence from ${longPublished7d}/wk to ${NORTH_STAR_TARGETS.longPerWeek}/wk (primary YPP watch-hour & subscriber driver)`,
    );
  }
  if (shortsMedianViews7d < NORTH_STAR_TARGETS.shortsMedian72hViews) {
    priorities.push(
      `Lift Shorts median views from ${shortsMedianViews7d} toward ${NORTH_STAR_TARGETS.shortsMedian72hViews}+ via Title-First gate & Zero-Tail loops`,
    );
  }
  if (projectedWatchHoursByDeadline < YPP_WATCH_HOURS_TARGET) {
    priorities.push(
      `YPP pace gap: need ${dailyWatchHoursNeeded} watch hrs/day to reach ${YPP_WATCH_HOURS_TARGET}h by ${yppDeadline}`,
    );
  }

  const status: NorthStarScorecard["status"] =
    priorities.length === 0
      ? "on_track"
      : failureRatePercent > 20 || longPublished7d === 0
        ? "at_risk"
        : "watch";

  return {
    generatedAt: now.toISOString(),
    yppDeadline,
    daysToYppDeadline,
    kpis: {
      longPublished7d,
      longTarget7d: NORTH_STAR_TARGETS.longPerWeek,
      shortsPublished7d,
      shortsMedianViews7d,
      shortsMeanAvdPercent,
      shortsOver100AvdShare,
      failed7d,
      published7d,
      failureRatePercent,
      watchHours365d,
      watchHours28d,
      shortsHours365d,
      subscribers,
      recentSubs28d,
      publicLiveArchives,
      pendingEraseSongArchives,
      projectedWatchHoursByDeadline,
      dailyWatchHoursNeeded,
    },
    status,
    priorities,
  };
}

/** Formats the 5-KPI YPP North Star Scorecard as a crisp Discord message (pure). */
export function formatNorthStarDiscord(card: NorthStarScorecard): string {
  const k = card.kpis;
  const icon = card.status === "on_track" ? "🟢" : card.status === "watch" ? "🟡" : "🔴";
  const avd =
    k.shortsMeanAvdPercent !== null
      ? `${k.shortsMeanAvdPercent}% avg (${Math.round((k.shortsOver100AvdShare ?? 0) * 100)}% over 100% loop)`
      : "n/a";
  const subsLine =
    k.subscribers !== null
      ? ` · ${k.subscribers} subs${k.recentSubs28d !== null ? ` (+${k.recentSubs28d}/28d)` : ""}`
      : "";
  const lines = [
    `${icon} **Pulse North Star Scorecard** (${card.daysToYppDeadline}d to YPP ${card.yppDeadline})`,
    `• **Long-form (7d):** ${k.longPublished7d} / ${k.longTarget7d} target`,
    `• **Shorts (7d):** ${k.shortsPublished7d} live · median ${k.shortsMedianViews7d} views · AVD ${avd}`,
    `• **Reliability (7d):** ${k.failureRatePercent}% failure rate (${k.failed7d} failed / ${k.published7d} published; target <5%)`,
    `• **YPP Watch Hours:** ${k.watchHours365d}h qualified (${k.watchHours28d}h/28d) · projected ${k.projectedWatchHoursByDeadline}h / 4,000h (need ${k.dailyWatchHoursNeeded}h/day)${subsLine}`,
    ...(k.publicLiveArchives > 0
      ? [
          `• **Public Live Archives:** ${k.publicLiveArchives} live replay${k.publicLiveArchives > 1 ? "s" : ""} banking YPP hours${k.pendingEraseSongArchives > 0 ? ` (${k.pendingEraseSongArchives} pending Studio Erase Song)` : ""}`,
        ]
      : []),
  ];
  if (card.priorities.length) {
    lines.push("", "**Top priorities:**", ...card.priorities.map((p) => `- ${p}`));
  }
  return lines.join("\n").slice(0, 1950);
}
