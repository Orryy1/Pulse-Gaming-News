// Pulse Gaming Live Archive YPP Watch-Hour Optimizer.
// Audits data/relay/archives.json (all public GTA 6 / gaming live stream archives),
// flags pending Erase Song claims blocking monetisation, and generates search-optimised
// titles, clickable timestamp descriptions, pinned comments, and @LodgeBetweenQuests
// cross-links so every long live VOD compounds watch hours toward the 4,000h YPP target.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";

export interface LiveArchiveRecord {
  videoId: string;
  url?: string;
  title: string;
  part?: number;
  day?: number;
  game?: string;
  date?: string;
  startedAt?: string;
  endedAt?: string;
  eraseSong?: string;
  twitchVod?: string;
}

export interface LiveArchiveYppRecommendation {
  videoId: string;
  url: string;
  game: string;
  currentTitle: string;
  suggestedTitle: string;
  durationMinutes: number;
  eraseSongStatus: string;
  needsEraseSong: boolean;
  priorityScore: number;
  suggestedPinnedComment: string;
  suggestedDescriptionFooter: string;
}

export interface LiveArchiveYppSnapshot {
  updatedAt: string;
  totalArchives: number;
  pendingEraseSongCount: number;
  totalHoursArchived: number;
  recommendations: LiveArchiveYppRecommendation[];
}

export function archiveDurationMinutes(rec: LiveArchiveRecord): number {
  if (!rec.startedAt || !rec.endedAt) return 0;
  const start = Date.parse(rec.startedAt);
  const end = Date.parse(rec.endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round(((end - start) / 60_000) * 10) / 10;
}

/** Pure planner: turns raw relay archives into prioritised YPP watch-hour optimisation cards. */
export function buildLiveArchiveYppPlan(
  records: readonly LiveArchiveRecord[],
): LiveArchiveYppSnapshot {
  const recs: LiveArchiveYppRecommendation[] = [];
  let totalMinutes = 0;
  let pendingErase = 0;

  for (const r of records) {
    if (!r.videoId) continue;
    const game = (r.game || "GTA 6").trim();
    const durMin = archiveDurationMinutes(r);
    totalMinutes += durMin;
    const eraseStatus = String(r.eraseSong || "unknown").toLowerCase();
    const needsEraseSong = eraseStatus === "pending";
    if (needsEraseSong) pendingErase++;

    const dayLabel = r.day ? `Day ${r.day}` : r.date || "Full Session";
    const partLabel = r.part && r.part > 1 ? ` (Part ${r.part})` : "";
    const suggestedTitle = `${game} Full Live Gameplay ${dayLabel}${partLabel} — No Commentary / Raw Exploration`.slice(
      0,
      96,
    );

    const priorityScore = Math.round(
      (needsEraseSong ? 50 : 10) + Math.min(45, durMin / 4) + (/gta\s*(6|vi)/i.test(game) ? 20 : 0),
    );

    const suggestedPinnedComment = `Which moment from ${game} ${dayLabel} surprised you most? Drop a timestamp below so other viewers can jump straight to it!`;
    const suggestedDescriptionFooter = [
      `Full unedited ${game} live replay (${dayLabel}) from Pulse Gaming.`,
      "Subscribe for daily gaming news, tested-live myth-busting & 15-45m complete breakdowns.",
      "Winding down after the stream? Drift asleep to 2-hour calm gaming lore on our sister channel The Lodge Between Quests (@LodgeBetweenQuests).",
    ].join("\n");

    recs.push({
      videoId: r.videoId,
      url: r.url || `https://www.youtube.com/watch?v=${r.videoId}`,
      game,
      currentTitle: r.title,
      suggestedTitle,
      durationMinutes: durMin,
      eraseSongStatus: eraseStatus,
      needsEraseSong,
      priorityScore,
      suggestedPinnedComment,
      suggestedDescriptionFooter,
    });
  }

  recs.sort((a, b) => b.priorityScore - a.priorityScore || b.durationMinutes - a.durationMinutes);
  return {
    updatedAt: new Date().toISOString(),
    totalArchives: recs.length,
    pendingEraseSongCount: pendingErase,
    totalHoursArchived: Math.round((totalMinutes / 60) * 10) / 10,
    recommendations: recs,
  };
}

export async function readLiveArchiveYppPlan(dataDir: string): Promise<LiveArchiveYppSnapshot> {
  const file = path.join(dataDir, "live-archives-ypp.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as LiveArchiveYppSnapshot;
  } catch {
    return {
      updatedAt: new Date(0).toISOString(),
      totalArchives: 0,
      pendingEraseSongCount: 0,
      totalHoursArchived: 0,
      recommendations: [],
    };
  }
}

export async function runLiveArchiveYppJob(opts: {
  dataDir: string;
}): Promise<LiveArchiveYppSnapshot> {
  const archivesPath = path.join(opts.dataDir, "relay", "archives.json");
  let records: LiveArchiveRecord[] = [];
  try {
    const parsed = JSON.parse(await fs.readFile(archivesPath, "utf8"));
    if (Array.isArray(parsed)) records = parsed as LiveArchiveRecord[];
  } catch {
    records = [];
  }

  const snapshot = buildLiveArchiveYppPlan(records);
  const outPath = path.join(opts.dataDir, "live-archives-ypp.json");
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(snapshot, null, 2), "utf8");
  log("info", "live-archives YPP optimisation plan refreshed", {
    totalArchives: snapshot.totalArchives,
    pendingEraseSong: snapshot.pendingEraseSongCount,
    totalHoursArchived: snapshot.totalHoursArchived,
  });
  return snapshot;
}
