// Autonomous Weekly Mega-Compilation Assembly Scheduler.
// Checks MegaCompilationSnapshot (built every 12h), finds the highest-impact franchise
// whose local published episode MP4s are on disk and not yet compiled this week, and
// renders a broadcast-mastered 1080p -14 LUFS compilation MP4 + metadata bundle into
// data/compilations/ automatically with a clean Discord summary.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { publishHeld, quotaCall, quotaCalls } from "../lanes.ts";
import { readMegaCompilations, type MegaCompilationBlueprint } from "./megaCompilation.ts";
import {
  renderMegaCompilation,
  type CompilationRenderResult,
} from "./megaCompilationRender.ts";
import {
  buildResource,
  markerTag,
  SessionGone,
  type VideoMetadata,
} from "../youtube/upload.ts";

export interface CompilationLedgerEntry extends CompilationRenderResult {
  youtubeVideoId?: string;
  uploadedAt?: string;
  uploadSessionUri?: string;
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
  ].join("\n");
  return {
    title: bp.suggestedTitle,
    description,
    tags: [bp.franchise, "Pulse Gaming", "complete guide", "gaming documentary", "compilation"],
    categoryId: "20",
    // Private: nothing reaches the public without the release gates (owner rule: never publish around them).
    privacyStatus: "private",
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
  dryRun?: boolean;
  publishHeld?: boolean;
  db?: Db;
  cfg?: Pick<Config, "dryRun" | "uploadCallsPerDay">;
  now?: () => Date;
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
    const isDryRun = opts.dryRun ?? opts.cfg?.dryRun ?? false;
    if (isDryRun) {
      log("info", "mega-compilation upload skipped: dryRun", { slug: entry.slug });
      return entry;
    }
    const now = (opts.now ?? (() => new Date()))();
    const held = opts.publishHeld ?? (opts.db ? await publishHeld(opts.db) : false);
    if (held) {
      log("info", "mega-compilation upload deferred: publish hold active", { slug: entry.slug });
      return entry;
    }
    if (opts.db) {
      const limit = opts.cfg?.uploadCallsPerDay ?? 100;
      const used = await quotaCalls(opts.db, now, "upload");
      if (used >= limit) {
        log("warn", "mega-compilation upload deferred: daily upload quota reached", {
          slug: entry.slug,
          used,
          limit,
        });
        return entry;
      }
    }
    const marker = markerTag(entry.slug);
    let sessionUri = entry.uploadSessionUri;
    if (!sessionUri) {
      const existing = await opts.yt.findByMarker(marker);
      if (existing) {
        entry.youtubeVideoId = existing;
        entry.uploadedAt = new Date().toISOString();
        delete entry.uploadSessionUri;
        ledger.rendered[key] = entry;
        ledger.updatedAt = entry.uploadedAt;
        await writeLedger(opts.dataDir, ledger);
        return entry;
      }
      const stat = await fs.stat(entry.videoPath);
      const resource = buildResource(buildCompilationUploadMeta(bp), marker);
      sessionUri = await opts.yt.createSession(resource, stat.size);
      // Opening the session is the videos.insert call: count it and persist sessionUri BEFORE uploading bytes.
      if (opts.db) await quotaCall(opts.db, now, "upload");
      entry.uploadSessionUri = sessionUri;
      ledger.rendered[key] = entry;
      ledger.updatedAt = new Date().toISOString();
      await writeLedger(opts.dataDir, ledger);
    }
    let videoId: string;
    try {
      videoId = await opts.yt.uploadToSession(sessionUri, entry.videoPath);
    } catch (err) {
      if (err instanceof SessionGone) {
        delete entry.uploadSessionUri;
        ledger.rendered[key] = entry;
        ledger.updatedAt = new Date().toISOString();
        await writeLedger(opts.dataDir, ledger);
      }
      throw err;
    }
    delete entry.uploadSessionUri;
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
          if (uploaded.youtubeVideoId) {
            return { rendered: uploaded, reason: "uploaded_existing" };
          }
          return { rendered: uploaded, reason: "upload_deferred" };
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
      // Not short.mp4 (9 Dec 2026): finding every Short switched on a job that uploads with none of the release gates.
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
      const after = await maybeUpload(key, result, bp);
      if (after.youtubeVideoId) {
        return { rendered: ledger.rendered[key]!, reason: "rendered_and_uploaded" };
      }
      return { rendered: ledger.rendered[key]!, reason: "rendered_upload_deferred" };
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
