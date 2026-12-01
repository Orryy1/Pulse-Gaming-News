// Autonomous Weekly Mega-Compilation Assembly Scheduler.
// Checks MegaCompilationSnapshot (built every 12h), finds the highest-impact franchise
// whose local published episode MP4s are on disk and not yet compiled this week, and
// renders a broadcast-mastered 1080p -14 LUFS compilation MP4 + metadata bundle into
// data/compilations/ automatically with a clean Discord summary.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import { readMegaCompilations, type MegaCompilationBlueprint } from "./megaCompilation.ts";
import {
  renderMegaCompilation,
  type CompilationRenderResult,
} from "./megaCompilationRender.ts";
import { buildResource, markerTag, type VideoMetadata } from "../youtube/upload.ts";

export interface CompilationLedgerEntry extends CompilationRenderResult {
  youtubeVideoId?: string;
  uploadedAt?: string;
}

export interface MegaCompilationYouTubeAdapter {
  findByMarker(marker: string): Promise<string | undefined>;
  createSession(resource: object, size: number): Promise<string>;
  uploadToSession(sessionUri: string, file: string): Promise<string>;
}

export interface WeeklyCompilationLedger {
  updatedAt: string;
  rendered: Record<string, CompilationLedgerEntry>;
}

export function buildCompilationUploadMeta(bp: MegaCompilationBlueprint): VideoMetadata {
  const description = [
    `${bp.suggestedTitle} — Complete multi-chapter Pulse Gaming compilation.`,
    "",
    "CHAPTERS:",
    bp.descriptionChaptersBlock,
    "",
    "Subscribe to Pulse Gaming for daily gaming news, myth-busting & deep-dive documentaries.",
    "Winding down for sleep? Listen to 2-hour calm gaming lore on our sister channel The Lodge Between Quests: https://www.youtube.com/@LodgeBetweenQuests",
    "Brand & sponsorship inquiries (Orr Media Network): https://pulse.orryy.com/sponsors",
  ].join("\n");
  return {
    title: bp.suggestedTitle,
    description,
    tags: [bp.franchise, "Pulse Gaming", "complete guide", "gaming documentary", "compilation"],
    categoryId: "20",
    privacyStatus: "public",
    containsSyntheticMedia: true,
    defaultLanguage: "en",
  };
}

async function readLedger(dataDir: string): Promise<WeeklyCompilationLedger> {
  const file = path.join(dataDir, "compilations", "ledger.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as WeeklyCompilationLedger;
  } catch {
    return { updatedAt: new Date(0).toISOString(), rendered: {} };
  }
}

async function writeLedger(dataDir: string, ledger: WeeklyCompilationLedger): Promise<void> {
  const file = path.join(dataDir, "compilations", "ledger.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(ledger, null, 2), "utf8");
}

export async function runWeeklyMegaCompilationJob(opts: {
  dataDir: string;
  episodeDir: (episodeId: string) => string;
  enabled?: boolean;
  upload?: boolean;
  yt?: MegaCompilationYouTubeAdapter;
  notify?: (content: string) => Promise<void>;
  runFfmpeg?: (bin: string, args: string[]) => Promise<void>;
}): Promise<{ rendered: CompilationLedgerEntry | null; reason: string }> {
  if (opts.enabled === false) {
    return { rendered: null, reason: "disabled" };
  }
  const snap = await readMegaCompilations(opts.dataDir);
  if (!snap.candidates.length) {
    return { rendered: null, reason: "no_blueprints" };
  }
  const ledger = await readLedger(opts.dataDir);
  const weekPrefix = new Date().toISOString().slice(0, 7); // YYYY-MM dedupe per franchise/month

  const maybeUpload = async (
    key: string,
    entry: CompilationLedgerEntry,
    bp: MegaCompilationBlueprint,
  ): Promise<CompilationLedgerEntry> => {
    if (!opts.upload || !opts.yt || entry.youtubeVideoId) return entry;
    const marker = markerTag(entry.slug);
    const existing = await opts.yt.findByMarker(marker);
    if (existing) {
      entry.youtubeVideoId = existing;
      entry.uploadedAt = new Date().toISOString();
      ledger.rendered[key] = entry;
      ledger.updatedAt = entry.uploadedAt;
      await writeLedger(opts.dataDir, ledger);
      return entry;
    }
    const stat = await fs.stat(entry.videoPath);
    const resource = buildResource(buildCompilationUploadMeta(bp), marker);
    const sessionUri = await opts.yt.createSession(resource, stat.size);
    const videoId = await opts.yt.uploadToSession(sessionUri, entry.videoPath);
    entry.youtubeVideoId = videoId;
    entry.uploadedAt = new Date().toISOString();
    ledger.rendered[key] = entry;
    ledger.updatedAt = entry.uploadedAt;
    await writeLedger(opts.dataDir, ledger);
    log("info", "weekly YPP mega-compilation uploaded to YouTube", {
      franchise: entry.franchise,
      slug: entry.slug,
      youtubeVideoId: videoId,
    });
    if (opts.notify) {
      await opts.notify(
        `🚀 **Weekly YPP Mega-Compilation Published:** ${bp.suggestedTitle} (${entry.chaptersUsed} chapters, ~${entry.estimatedMinutes} min) -> https://youtu.be/${videoId}`,
      );
    }
    return entry;
  };

  for (const bp of snap.candidates) {
    const key = `${bp.franchise.toLowerCase()}::${weekPrefix}`;
    const existing = ledger.rendered[key];
    if (existing) {
      if (opts.upload && opts.yt && !existing.youtubeVideoId) {
        try {
          const uploaded = await maybeUpload(key, existing, bp);
          return { rendered: uploaded, reason: "uploaded_existing" };
        } catch (err) {
          log("warn", "mega-compilation upload skipped", {
            slug: existing.slug,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      continue;
    }

    const resolveVideoPath = async (episodeId: string): Promise<string | null> => {
      const dir = opts.episodeDir(episodeId);
      for (const name of ["video.mp4", "final.mp4", "out.mp4"]) {
        const p = path.join(dir, name);
        try {
          const st = await fs.stat(p);
          if (st.size > 10_000) return p;
        } catch {
          // continue
        }
      }
      return null;
    };

    let available = 0;
    for (const ch of bp.chapters) {
      if (await resolveVideoPath(ch.episodeId)) available++;
    }
    if (available < 3) continue;

    const result: CompilationLedgerEntry = await renderMegaCompilation({
      blueprint: bp,
      resolveVideoPath,
      outDir: path.join(opts.dataDir, "compilations"),
      runFfmpeg: opts.runFfmpeg,
    });
    ledger.rendered[key] = result;
    ledger.updatedAt = new Date().toISOString();
    await writeLedger(opts.dataDir, ledger);

    log("info", "weekly YPP mega-compilation assembled", {
      franchise: result.franchise,
      slug: result.slug,
      chaptersUsed: result.chaptersUsed,
      estimatedMinutes: result.estimatedMinutes,
    });

    if (opts.upload && opts.yt) {
      await maybeUpload(key, result, bp);
      return { rendered: ledger.rendered[key]!, reason: "rendered_and_uploaded" };
    }

    if (opts.notify) {
      await opts.notify(
        `🎬 **Weekly YPP Mega-Compilation Ready:** ${bp.suggestedTitle} (${result.chaptersUsed} chapters, ~${result.estimatedMinutes} min, est. ${bp.estimatedYppHoursPer1kViews} YPP hrs / 1k views) -> \`${result.slug}\``,
      );
    }
    return { rendered: result, reason: "rendered" };
  }
  return { rendered: null, reason: "all_candidates_compiled_or_insufficient_local_files" };
}
