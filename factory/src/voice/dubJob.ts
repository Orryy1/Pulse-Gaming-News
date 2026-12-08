// Autonomous Multi-Language Audio (MLA) breakout dub queue scanner.
// Inspects published episodes' video_metrics, identifies breakout videos crossing
// the dubbing bar (>=5k Shorts & >=70% AVD, or >=2.5k Long), checks existing
// dub manifests on disk, and writes <dataDir>/dubs/queue.json (and optionally
// prepares translation packages when MULTILANG_DUB=true).

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import type { Llm } from "../editorial/llm.ts";
import { narrationOf, type Script } from "../editorial/schema.ts";
import { log } from "../lib/util.ts";
import {
  checkDubEligibility,
  DEFAULT_DUB_LANGUAGES,
  prepareDubPackage,
  type DubLanguage,
} from "./multilang.ts";
import { buildDubPack } from "./dubPipeline.ts";

export interface DubQueueItem {
  episodeId: string;
  youtubeVideoId: string;
  title: string;
  runtime: "short" | "long";
  views: number;
  avgViewedPercent?: number;
  missingLanguages: DubLanguage[];
  reason: string;
}

export interface DubQueueSnapshot {
  updatedAt: string;
  eligibleCount: number;
  preparedCount: number;
  items: DubQueueItem[];
}

export const dubQueueFile = (dataDir: string): string =>
  path.join(dataDir, "dubs", "queue.json");

async function existingDubs(episodeDir: string): Promise<DubLanguage[]> {
  const out: DubLanguage[] = [];
  for (const lang of DEFAULT_DUB_LANGUAGES) {
    try {
      await fs.access(path.join(episodeDir, "dubs", lang, "manifest.json"));
      out.push(lang);
    } catch {
      // not dubbed yet
    }
  }
  return out;
}

export async function readDubQueue(dataDir: string): Promise<DubQueueSnapshot> {
  try {
    const raw = await fs.readFile(dubQueueFile(dataDir), "utf8");
    const parsed = JSON.parse(raw) as DubQueueSnapshot;
    if (Array.isArray(parsed?.items)) return parsed;
  } catch {
    // none yet
  }
  return { updatedAt: "", eligibleCount: 0, preparedCount: 0, items: [] };
}

function narrationFromScriptJson(script: unknown): string {
  let obj: unknown = script;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch {
      return "";
    }
  }
  if (!obj || typeof obj !== "object") return "";
  const s = obj as Partial<Script> & { narration?: unknown };
  if (
    typeof s.hook === "string" &&
    Array.isArray(s.beats) &&
    s.pulse_take &&
    typeof s.pulse_take.narration === "string"
  ) {
    try {
      return narrationOf({
        hook: s.hook,
        beats: s.beats,
        pulse_take: s.pulse_take,
        loop_line: typeof s.loop_line === "string" ? s.loop_line : "",
        voice_tags: s.voice_tags,
        say_as: s.say_as,
      }).trim();
    } catch {
      // fall through
    }
  }
  return typeof s.narration === "string" ? s.narration.trim() : "";
}

/**
 * Scans published episodes from the last 60 days for Multi-Language Audio breakout
 * candidates and optionally prepares up to `maxPreparePerRun` translation manifests.
 */
export async function runDubQueueJob(opts: {
  db: Db;
  dataDir: string;
  episodeDir: (id: string) => string;
  llm?: Llm;
  prepare?: boolean;
  maxPreparePerRun?: number;
  localTtsUrl?: string;
  localVoiceId?: string;
  publicUrl?: string;
  notify?: (text: string) => Promise<void>;
  now?: Date;
}): Promise<DubQueueSnapshot> {
  const now = opts.now ?? new Date();
  const rows = await opts.db.query<{
    id: string;
    lane: string;
    youtube_video_id: string;
    title: string | null;
    description: string | null;
    script_json: unknown;
    duration: number | null;
    views: number | null;
    avg_pct: number | null;
  }>(
    `SELECT e.id, e.lane, e.youtube_video_id,
            COALESCE(e.script_json->'youtube'->>'title', e.script_json->>'headline') AS title,
            e.script_json->'youtube'->>'description' AS description,
            e.script_json,
            (e.assets_json->>'durationSeconds')::real AS duration,
            MAX(m.views) AS views,
            MAX((m.raw->>'averageViewPercentage')::real) AS avg_pct
       FROM episodes e
       JOIN video_metrics m ON m.episode_id = e.id
      WHERE e.status = 'published'
        AND e.youtube_video_id IS NOT NULL
        AND COALESCE(e.publish_at, e.created_at) > $1::timestamptz - interval '60 days'
      GROUP BY e.id, e.lane, e.youtube_video_id, e.script_json, e.assets_json
      ORDER BY MAX(m.views) DESC
      LIMIT 60`,
    [now],
  );

  const items: DubQueueItem[] = [];
  let preparedCount = 0;
  const maxPrepare = opts.maxPreparePerRun ?? 2;

  for (const r of rows) {
    const runtime: "short" | "long" =
      r.lane === "longform" || r.lane === "documentary" ? "long" : "short";
    const views = Number(r.views ?? 0);
    const avgPct =
      r.avg_pct !== null && Number.isFinite(Number(r.avg_pct))
        ? Number(r.avg_pct)
        : undefined;
    const epDir = opts.episodeDir(r.id);
    const alreadyDubbed = await existingDubs(epDir);
    const elig = checkDubEligibility({
      runtime,
      views,
      avgViewedPercent: avgPct,
      alreadyDubbed,
    });
    if (!elig.eligible) continue;

    items.push({
      episodeId: r.id,
      youtubeVideoId: r.youtube_video_id,
      title: r.title ?? r.id,
      runtime,
      views,
      avgViewedPercent: avgPct,
      missingLanguages: elig.missingLanguages,
      reason: elig.reason,
    });

    const narration = narrationFromScriptJson(r.script_json);
    if (
      opts.prepare &&
      opts.llm &&
      preparedCount < maxPrepare &&
      narration &&
      elig.missingLanguages[0]
    ) {
      const lang = elig.missingLanguages[0];
      const pkg = await prepareDubPackage({
        llm: opts.llm,
        episodeDir: epDir,
        language: lang,
        title: r.title ?? r.id,
        description: r.description ?? "",
        narration,
        durationSeconds: Number(r.duration ?? 30),
      }).catch((err) => {
        log("warn", "dub package preparation failed", {
          episode: r.id,
          error: (err as Error)?.message ?? String(err),
        });
        return undefined;
      });
      if (pkg?.narration && opts.localTtsUrl && opts.localVoiceId) {
        const pack = await buildDubPack({
          dataDir: opts.dataDir,
          episodeId: r.id,
          youtubeVideoId: r.youtube_video_id,
          language: lang,
          cues: [
            {
              index: 0,
              startSec: 0,
              endSec: Number(r.duration ?? 30),
              translatedText: pkg.narration,
            },
          ],
          remainingElevenLabsChars: 0,
          localTtsUrl: opts.localTtsUrl,
          localVoiceId: opts.localVoiceId,
          synthesise: true,
        }).catch((err) => {
          log("warn", "local GPU dub audio synthesis skipped", {
            episode: r.id,
            language: lang,
            error: (err as Error)?.message ?? String(err),
          });
          return undefined;
        });
        if (pack?.status === "synthesised" && opts.notify) {
          const studioUrl = `https://studio.youtube.com/video/${r.youtube_video_id}/translations`;
          const base = (opts.publicUrl ?? "").replace(/\/+$/, "");
          const dl = base
            ? `${base}/admin/dub-file?episode=${encodeURIComponent(r.id)}&lang=${encodeURIComponent(lang)}`
            : pack.audioFile ?? "";
          await opts
            .notify(
              [
                `🌍 **New ${lang.toUpperCase()} Dub Ready (\$0 Local RTX 4090)**`,
                `• **Original:** ${r.title ?? r.id}`,
                `• **Localised Title:** ${pkg.title}`,
                `• **YouTube Studio Translations:** ${studioUrl}`,
                `• **MP3 Track:** ${dl}`,
              ]
                .join("\n")
                .slice(0, 1900),
            )
            .catch(() => undefined);
        }
      }
      preparedCount++;
    }
  }

  const snap: DubQueueSnapshot = {
    updatedAt: now.toISOString(),
    eligibleCount: items.length,
    preparedCount,
    items,
  };
  const file = dubQueueFile(opts.dataDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(snap, null, 2), "utf8");
  await fs.rename(tmp, file);
  log("info", "multilang dub queue scanned", {
    eligible: items.length,
    prepared: preparedCount,
  });
  return snap;
}
