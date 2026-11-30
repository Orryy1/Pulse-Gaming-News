// Franchise & Series Momentum Tracker (Session Watch-Time Multiplier).
// Detects when a gaming franchise (GTA 6, Elden Ring, Cyberpunk, Fallout, Nintendo, etc.)
// hits breakout momentum on Pulse Gaming (>= 2 videos beating 1.5x median or a 3x outlier
// within 21 days) and automatically generates a 3-Part Mini-Series Sequel Queue + Playlist
// linking plan to maximise binge sessions (YouTube Browse/Home's strongest ranking signal).

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";

export interface FranchisePulse {
  franchise: string;
  videos21d: number;
  totalViews21d: number;
  medianViews: number;
  peakViews: number;
  momentumRatio: number; // peak or median vs channel median
  status: "breakout" | "rising" | "steady";
  sequelPlan: string[];
  playlistTitle: string;
}

export interface SeriesMomentumSnapshot {
  updatedAt: string;
  channelMedianViews21d: number;
  franchises: FranchisePulse[];
  topBreakouts: FranchisePulse[];
}

const FRANCHISE_PATTERNS: Array<[string, RegExp]> = [
  ["GTA 6", /\b(gta\s*(?:6|vi)|grand theft auto\s*(?:6|vi)|vice city|rockstar)\b/i],
  ["Elden Ring", /\b(elden ring|nightreign|fromsoftware|shadow of the erdtree)\b/i],
  ["Cyberpunk", /\b(cyberpunk|night city|phantom liberty|cd projekt)\b/i],
  ["Fallout", /\b(fallout|vault-tec|bethesda|elder scrolls|skyrim)\b/i],
  ["Nintendo Switch 2", /\b(switch 2|nintendo|zelda|mario|metroid|pokemon)\b/i],
  ["PlayStation", /\b(ps5|ps6|playstation|sony|god of war|spider-man|last of us)\b/i],
  ["Xbox / Game Pass", /\b(xbox|game pass|halo|forza|fable|gears of war)\b/i],
  ["Steam / Valve", /\b(steam|valve|half-life|deadlock|counter-strike|steam deck)\b/i],
  ["Call of Duty", /\b(call of duty|black ops|warzone|activision)\b/i],
  ["Minecraft", /\b(minecraft|mojang)\b/i],
  ["Fortnite", /\b(fortnite|epic games)\b/i],
  ["Resident Evil", /\b(resident evil|capcom|monster hunter)\b/i],
];

/** Extracts a canonical gaming franchise tag from title + game hint (pure). */
export function detectFranchise(title: string, gameHint = ""): string {
  const hay = `${gameHint} ${title}`.trim();
  for (const [label, re] of FRANCHISE_PATTERNS) {
    if (re.test(hay)) return label;
  }
  const cleanHint = gameHint.trim();
  if (cleanHint && !/^general|news|gaming$/i.test(cleanHint)) return cleanHint;
  return "General Gaming";
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0
    ? Math.round((s[mid - 1]! + s[mid]!) / 2)
    : Math.round(s[mid]!);
}

/** Pure momentum evaluator over 21-day published episode performance rows. */
export function computeSeriesMomentum(
  rows: ReadonlyArray<{ title: string; gameHint?: string; views: number }>,
  now = new Date(),
): SeriesMomentumSnapshot {
  const positiveViews = rows.map((r) => r.views).filter((v) => v > 0);
  const channelMedian = Math.max(50, median(positiveViews));

  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const f = detectFranchise(r.title, r.gameHint);
    if (f === "General Gaming") continue;
    const list = groups.get(f) ?? [];
    list.push(Math.max(0, r.views));
    groups.set(f, list);
  }

  const franchises: FranchisePulse[] = [];
  for (const [franchise, viewsList] of groups.entries()) {
    const peakViews = Math.max(...viewsList, 0);
    const med = median(viewsList);
    const totalViews21d = viewsList.reduce((a, b) => a + b, 0);
    const strongHits = viewsList.filter((v) => v >= channelMedian * 1.5).length;
    const peakRatio = Math.round((peakViews / channelMedian) * 10) / 10;
    const status: FranchisePulse["status"] =
      strongHits >= 2 || peakRatio >= 3
        ? "breakout"
        : peakRatio >= 1.5
          ? "rising"
          : "steady";

    const sequelPlan =
      status === "breakout"
        ? [
            `Part 1 (Short/News): The Hidden Detail in ${franchise} Everyone Missed`,
            `Part 2 (Tested Live): We Tested ${franchise}'s Biggest Myth Live`,
            `Part 3 (Long Documentary): How ${franchise} Quietly Changed Modern Gaming`,
          ]
        : status === "rising"
          ? [
              `Follow-up Short: Why ${franchise} Players Are Divided Right Now`,
              `Deep-Dive Long: The Real Story Behind ${franchise}'s Next Move`,
            ]
          : [];

    franchises.push({
      franchise,
      videos21d: viewsList.length,
      totalViews21d,
      medianViews: med,
      peakViews,
      momentumRatio: peakRatio,
      status,
      sequelPlan,
      playlistTitle: `${franchise} — Full Breakdowns & Live Tests`,
    });
  }

  franchises.sort((a, b) => b.momentumRatio - a.momentumRatio || b.totalViews21d - a.totalViews21d);
  return {
    updatedAt: now.toISOString(),
    channelMedianViews21d: channelMedian,
    franchises,
    topBreakouts: franchises.filter((f) => f.status === "breakout"),
  };
}

export const seriesMomentumPath = (dataDir: string) =>
  path.join(dataDir, "series-momentum.json");

export async function readSeriesMomentum(
  dataDir: string,
): Promise<SeriesMomentumSnapshot> {
  try {
    return JSON.parse(
      await fs.readFile(seriesMomentumPath(dataDir), "utf8"),
    ) as SeriesMomentumSnapshot;
  } catch {
    return {
      updatedAt: "",
      channelMedianViews21d: 0,
      franchises: [],
      topBreakouts: [],
    };
  }
}

/** Runs 21-day franchise momentum scan from DB and saves data/series-momentum.json. */
export async function runSeriesMomentumJob(opts: {
  db: Db;
  dataDir: string;
  now?: Date;
}): Promise<SeriesMomentumSnapshot> {
  const now = opts.now ?? new Date();
  const rows = await opts.db
    .query<{ title: string | null; game_hint: string | null; views: number | null }>(
      `SELECT COALESCE(e.script_json->'youtube'->>'title', e.story_json->>'headline', e.id) AS title,
              COALESCE(NULLIF(e.script_json->>'game_title', ''), e.story_json->>'gameHint', '') AS game_hint,
              COALESCE(MAX(m.views), 0) AS views
         FROM episodes e
         LEFT JOIN video_metrics m ON m.episode_id = e.id
        WHERE e.status = 'published'
          AND COALESCE(e.publish_at, e.created_at) > $1::timestamptz - interval '21 days'
        GROUP BY e.id, e.script_json, e.story_json`,
      [now],
    )
    .catch(() => []);

  const snapshot = computeSeriesMomentum(
    rows.map((r) => ({
      title: r.title ?? "",
      gameHint: r.game_hint ?? "",
      views: Number(r.views ?? 0),
    })),
    now,
  );

  await fs.mkdir(opts.dataDir, { recursive: true });
  const out = seriesMomentumPath(opts.dataDir);
  await fs.writeFile(`${out}.tmp`, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);

  log("info", "series momentum scan complete", {
    franchises: snapshot.franchises.length,
    breakouts: snapshot.topBreakouts.length,
  });
  return snapshot;
}
