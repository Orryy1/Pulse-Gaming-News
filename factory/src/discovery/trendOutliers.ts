// Live Zero-Cost Outlier Radar wired directly onto data/trendfeed/leads.json.
// Reuses the 250-300 gaming uploads already pulled by TREND_FEED every 3h at $0 extra
// YouTube API quota, computes dynamic per-channel median baselines, runs the >=5x
// outlier breakout detector, persists data/outliers.json, and emits deduplicated
// high-signal breakout alerts for Discord.

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";
import { trendLeadsFile, type TrendLead } from "./trendfeed.ts";
import type { ObservedVideo, OutlierLead } from "./outliers.ts";
import { runOutlierScanJob, type OutlierSnapshot } from "./outlierJob.ts";

const DEFAULT_CHANNEL_MEDIAN_FLOOR = 8_000;

function median(values: number[]): number {
  if (!values.length) return DEFAULT_CHANNEL_MEDIAN_FLOOR;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
    : Math.round(sorted[mid]!);
}

/** Converts trendfeed leads into ObservedVideos with per-channel dynamic medians (pure). */
export function trendLeadsToOutlierCandidates(
  leads: readonly TrendLead[],
  _now = new Date(),
): ObservedVideo[] {
  const byChannel = new Map<string, number[]>();
  for (const l of leads) {
    const key = (l.channelId || l.channel || "unknown").toLowerCase();
    const list = byChannel.get(key) ?? [];
    if (l.views > 0) list.push(l.views);
    byChannel.set(key, list);
  }

  const allViews = leads.map((l) => l.views).filter((v) => v > 0);
  const globalMedian = allViews.length
    ? Math.max(DEFAULT_CHANNEL_MEDIAN_FLOOR, median(allViews))
    : DEFAULT_CHANNEL_MEDIAN_FLOOR;

  const out: ObservedVideo[] = [];
  for (const l of leads) {
    if (!l.title || l.views <= 0) continue;
    const key = (l.channelId || l.channel || "unknown").toLowerCase();
    const chViews = byChannel.get(key) ?? [];
    const channelMedianViews =
      chViews.length >= 3
        ? Math.max(2_500, median(chViews))
        : Math.max(DEFAULT_CHANNEL_MEDIAN_FLOOR, Math.round(globalMedian * 0.75));
    const publishedMs = l.uploadedAt ?? l.firstSeen;
    out.push({
      videoId: l.videoId,
      title: l.title,
      channelId: l.channelId || key,
      channelTitle: l.channel || "Gaming Channel",
      // Trend feed does not include sub counts; use 50k neutral mid-tier proxy so ratio drives detection.
      channelSubscribers: 50_000,
      channelMedianViews,
      views: l.views,
      publishedAt: new Date(publishedMs).toISOString(),
    });
  }
  return out;
}

/** Reads leads.json, runs the outlier scan against DB dedupe, and returns fresh breakout alerts. */
export async function runTrendOutlierRadar(opts: {
  db?: Db;
  dataDir: string;
  now?: Date;
  minAlertScore?: number;
  notify?: (text: string) => Promise<void>;
}): Promise<{ snapshot: OutlierSnapshot; alerted: OutlierLead[] }> {
  const now = opts.now ?? new Date();
  const file = trendLeadsFile(opts.dataDir);
  let leads: TrendLead[] = [];
  try {
    const parsed = JSON.parse(await fs.readFile(file, "utf8")) as { leads?: TrendLead[] };
    if (Array.isArray(parsed.leads)) leads = parsed.leads;
  } catch {
    leads = [];
  }

  const candidates = trendLeadsToOutlierCandidates(leads, now);
  const excludeTitles = opts.db
    ? async () => {
        const rows = await opts.db!
          .query<{ title: string | null }>(
            `SELECT COALESCE(script_json->'youtube'->>'title', story_json->>'headline') AS title
               FROM episodes
              WHERE created_at > $1::timestamptz - interval '7 days'`,
            [now],
          )
          .catch(() => []);
        return rows.map((r) => r.title ?? "").filter(Boolean);
      }
    : undefined;

  const snapshot = await runOutlierScanJob({
    dataDir: opts.dataDir,
    fetchVideos: async () => candidates,
    excludeTitles,
    now,
  });

  // Track already-alerted videoIds so Discord never gets spammed twice for the same outlier.
  const alertedFile = path.join(opts.dataDir, "outliers-alerted.json");
  let seenAlerted: Record<string, string> = {};
  try {
    seenAlerted = JSON.parse(await fs.readFile(alertedFile, "utf8")) as Record<string, string>;
  } catch {
    seenAlerted = {};
  }

  const minScore = opts.minAlertScore ?? 80;
  const freshHighSignal = snapshot.leads.filter(
    (l) => l.breakoutScore >= minScore && !seenAlerted[l.videoId],
  );

  if (freshHighSignal.length > 0 && opts.notify) {
    const lines = [
      `🔥 **Outlier Breakout Radar** (${freshHighSignal.length} viral gaming topic${freshHighSignal.length > 1 ? "s" : ""} spotted at >=5x channel median):`,
      ...freshHighSignal.slice(0, 4).map(
        (l) =>
          `• **[${l.breakoutScore}/100 · ${l.outlierRatio}x]** ${l.title} (${l.channelTitle}, ${l.views.toLocaleString()} views in ${Math.round(l.ageHours)}h) — https://www.youtube.com/watch?v=${l.videoId}`,
      ),
    ];
    await opts.notify(lines.join("\n").slice(0, 1900)).catch((err) => {
      log("warn", "outlier radar notify failed", { error: String(err) });
    });
    for (const l of freshHighSignal) {
      seenAlerted[l.videoId] = now.toISOString();
    }
    const entries = Object.entries(seenAlerted).slice(-300);
    await fs.mkdir(opts.dataDir, { recursive: true });
    await fs.writeFile(
      `${alertedFile}.tmp`,
      JSON.stringify(Object.fromEntries(entries), null, 2),
      "utf8",
    );
    await fs.rename(`${alertedFile}.tmp`, alertedFile);
  }

  return { snapshot, alerted: freshHighSignal };
}
