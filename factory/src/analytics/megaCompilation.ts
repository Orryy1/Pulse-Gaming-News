// Weekly YPP Watch-Hour Mega-Compilation / Omnibus Planner.
// Clusters Pulse Gaming's published episodes by franchise (e.g. GTA 6, Elden Ring,
// Hollow Knight, Fallout, Cyberpunk, The Witcher) to produce 25-55 minute Complete
// Guide / Full Timeline compilation plans with chapter timestamps and projected
// YPP watch-hour lift (accelerating the sprint to 4,000 watch hours).

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";

export interface CompilationSourceEpisode {
  id: string;
  youtubeVideoId: string | null;
  lane: string;
  title: string;
  franchise: string;
  durationSeconds: number;
  views: number;
  createdAt: string;
}

export interface CompilationChapter {
  index: number;
  timestamp: string;
  episodeId: string;
  title: string;
  durationSeconds: number;
}

export interface MegaCompilationBlueprint {
  franchise: string;
  suggestedTitle: string;
  episodeCount: number;
  totalDurationSeconds: number;
  totalMinutes: number;
  combinedViews: number;
  estimatedYppHoursPer1kViews: number;
  chapters: CompilationChapter[];
  descriptionChaptersBlock: string;
}

export interface MegaCompilationSnapshot {
  updatedAt: string;
  candidates: MegaCompilationBlueprint[];
}

const KNOWN_FRANCHISES: Array<[string, RegExp]> = [
  ["GTA 6", /\b(?:gta\s*(?:6|vi)|grand\s+theft\s+auto\s*(?:6|vi)?|leonida|vice\s+city|rockstar)\b/i],
  ["Elden Ring", /\b(?:elden\s+ring|lands\s+between|tarnished|fromsoftware)\b/i],
  ["Hollow Knight", /\b(?:hollow\s+knight|silksong|hallownest|pharloom)\b/i],
  ["The Witcher", /\b(?:witcher|geralt|cd\s+projekt)\b/i],
  ["Cyberpunk 2077", /\b(?:cyberpunk|night\s+city)\b/i],
  ["Fallout", /\b(?:fallout|vault-?tec|wasteland)\b/i],
  ["Resident Evil", /\b(?:resident\s+evil|capcom)\b/i],
  ["Zelda", /\b(?:zelda|hyrule|nintendo)\b/i],
  ["Halo", /\b(?:halo|master\s+chief)\b/i],
  ["PlayStation & PS5", /\b(?:ps5|ps6|playstation|sony)\b/i],
  ["Xbox & Game Pass", /\b(?:xbox|game\s+pass)\b/i],
  ["Steam & PC Gaming", /\b(?:steam|valve|half-?life)\b/i],
];

export function detectFranchise(text: string): string | null {
  for (const [name, re] of KNOWN_FRANCHISES) {
    if (re.test(text)) return name;
  }
  return null;
}

export function formatTimestamp(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(hrs > 0 ? 2 : 1, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Pure planner: turns published episode stats into ranked 25-55m Mega-Compilation blueprints. */
export function buildMegaCompilationBlueprints(
  episodes: readonly CompilationSourceEpisode[],
  { minEpisodes = 3, maxMinutes = 55 } = {},
): MegaCompilationBlueprint[] {
  const byFranchise = new Map<string, CompilationSourceEpisode[]>();
  for (const ep of episodes) {
    const key = ep.franchise || detectFranchise(ep.title);
    if (!key) continue;
    const arr = byFranchise.get(key) ?? [];
    arr.push(ep);
    byFranchise.set(key, arr);
  }

  const out: MegaCompilationBlueprint[] = [];
  for (const [franchise, list] of byFranchise.entries()) {
    if (list.length < minEpisodes) continue;
    // Lead with the highest-retention / highest-view hook chapter, then descending popularity
    const sorted = [...list].sort((a, b) => b.views - a.views || b.durationSeconds - a.durationSeconds);
    const chapters: CompilationChapter[] = [];
    let cursorSec = 0;
    let combinedViews = 0;

    for (const ep of sorted) {
      const dur = Math.max(45, Math.round(ep.durationSeconds || 60));
      if (chapters.length > 0 && (cursorSec + dur) / 60 > maxMinutes) break;
      chapters.push({
        index: chapters.length + 1,
        timestamp: formatTimestamp(cursorSec),
        episodeId: ep.id,
        title: ep.title.slice(0, 75),
        durationSeconds: dur,
      });
      cursorSec += dur;
      combinedViews += Math.max(0, ep.views);
    }

    if (chapters.length < minEpisodes) continue;
    const totalMinutes = Math.round((cursorSec / 60) * 10) / 10;
    // Conservative 38% avg percentage viewed across 1,000 views -> YPP watch hours
    const estimatedYppHoursPer1kViews = Math.round(((totalMinutes * 0.38) / 60) * 1000 * 10) / 10;
    const year = new Date().getUTCFullYear();
    const suggestedTitle = `${franchise}: The Complete ${year} Breakdown & Everything Proven So Far`;
    const descriptionChaptersBlock = chapters
      .map((c) => `${c.timestamp} ${c.title}`)
      .join("\n");

    out.push({
      franchise,
      suggestedTitle: suggestedTitle.slice(0, 96),
      episodeCount: chapters.length,
      totalDurationSeconds: cursorSec,
      totalMinutes,
      combinedViews,
      estimatedYppHoursPer1kViews,
      chapters,
      descriptionChaptersBlock,
    });
  }

  return out.sort(
    (a, b) =>
      b.totalDurationSeconds * Math.max(1, b.combinedViews) -
      a.totalDurationSeconds * Math.max(1, a.combinedViews),
  );
}

export async function readMegaCompilations(dataDir: string): Promise<MegaCompilationSnapshot> {
  const file = path.join(dataDir, "mega-compilations.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as MegaCompilationSnapshot;
  } catch {
    return { updatedAt: new Date(0).toISOString(), candidates: [] };
  }
}

export async function runMegaCompilationJob(opts: {
  db: Db;
  dataDir: string;
}): Promise<MegaCompilationSnapshot> {
  const rows = await opts.db.query<{
    id: string;
    lane: string;
    youtube_video_id: string | null;
    title: string | null;
    game_title: string | null;
    duration_s: number | null;
    views: number | null;
    created_at: string;
  }>(
    `SELECT e.id, e.lane, e.youtube_video_id,
            COALESCE(e.script_json->'youtube'->>'title', e.script_json->>'headline', '') AS title,
            COALESCE(e.script_json->>'game_title', '') AS game_title,
            COALESCE((e.qa_json->'technical'->'probe'->>'durationSeconds')::numeric,
                     CASE WHEN e.lane = 'longform' THEN 780 ELSE 55 END) AS duration_s,
            COALESCE((SELECT max(m.views) FROM video_metrics m WHERE m.episode_id = e.id), 0) AS views,
            e.created_at::text AS created_at
       FROM episodes e
      WHERE e.status = 'published'
        AND e.created_at > now() - interval '60 days'
      ORDER BY e.created_at DESC
      LIMIT 200`,
  );

  const sources: CompilationSourceEpisode[] = rows
    .filter((r) => Boolean(r.title))
    .map((r) => ({
      id: r.id,
      youtubeVideoId: r.youtube_video_id,
      lane: r.lane,
      title: String(r.title),
      franchise: detectFranchise(`${r.game_title || ""} ${r.title || ""}`) || "",
      durationSeconds: Number(r.duration_s || 60),
      views: Number(r.views || 0),
      createdAt: r.created_at,
    }));

  const snapshot: MegaCompilationSnapshot = {
    updatedAt: new Date().toISOString(),
    candidates: buildMegaCompilationBlueprints(sources),
  };

  const file = path.join(opts.dataDir, "mega-compilations.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(snapshot, null, 2), "utf8");
  log("info", "mega-compilation YPP blueprint scan complete", {
    sourcesScanned: sources.length,
    blueprints: snapshot.candidates.length,
    topFranchise: snapshot.candidates[0]?.franchise ?? null,
  });
  return snapshot;
}
