// Automated $0 Multi-Language YouTube Title & Description Localisation (es, pt-BR, de, fr).
// Uses YouTube Data API v3 videos.update (part=localizations,snippet) so Pulse Gaming
// ranks natively in Spanish, Brazilian Portuguese, German & French YouTube search
// with zero manual Studio clicks and $0 cloud LLM cost (runs through RTX 4090 Local-First).

import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Db } from "../db.ts";
import type { Llm } from "../editorial/llm.ts";
import { log } from "../lib/util.ts";

export const PULSE_LOCALIZE_LANGS = ["es", "pt-BR", "de", "fr"] as const;
export type PulseLocalizeLang = (typeof PULSE_LOCALIZE_LANGS)[number];

const LocalizedEntrySchema = z.object({
  title: z.string().min(4).max(100),
  description: z.string().min(10).max(4500),
});

export const LocalizeResponseSchema = z.object({
  es: LocalizedEntrySchema,
  "pt-BR": LocalizedEntrySchema,
  de: LocalizedEntrySchema,
  fr: LocalizedEntrySchema,
});

export interface AutoLocalizeLedgerEntry {
  episodeId: string;
  videoId: string;
  sourceTitle: string;
  languages: string[];
  appliedToYoutube: boolean;
  updatedAt: string;
}

export interface AutoLocalizeLedger {
  updatedAt: string;
  entries: Record<string, AutoLocalizeLedgerEntry>;
}

export function clampYoutubeTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= 100) return clean;
  return `${clean.slice(0, 97).trimEnd()}...`;
}

export function clampYoutubeDescription(desc: string): string {
  const clean = desc.trim();
  const buf = Buffer.from(clean, "utf8");
  if (buf.length <= 4800) return clean;
  return buf.subarray(0, 4800).toString("utf8").trimEnd();
}

export async function readAutoLocalizeLedger(dataDir: string): Promise<AutoLocalizeLedger> {
  const file = path.join(dataDir, "auto-localize.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as AutoLocalizeLedger;
  } catch {
    return { updatedAt: new Date(0).toISOString(), entries: {} };
  }
}

async function writeAutoLocalizeLedger(dataDir: string, ledger: AutoLocalizeLedger): Promise<void> {
  const file = path.join(dataDir, "auto-localize.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(ledger, null, 2), "utf8");
}

/** Pushes translated localizations onto a published YouTube video without overwriting existing custom languages. */
export async function applyYoutubeLocalizations(
  videoId: string,
  translations: Record<string, { title: string; description: string }>,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; languagesApplied: string[]; error?: string }> {
  const listUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations&id=${encodeURIComponent(videoId)}`;
  const getRes = await fetchFn(listUrl, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!getRes.ok) {
    return { ok: false, languagesApplied: [], error: `GET videos HTTP ${getRes.status}` };
  }
  const listJson = (await getRes.json()) as {
    items?: Array<{
      id: string;
      snippet?: { title?: string; description?: string; categoryId?: string; defaultLanguage?: string };
      localizations?: Record<string, { title: string; description: string }>;
    }>;
  };
  const item = listJson.items?.[0];
  if (!item?.snippet) {
    return { ok: false, languagesApplied: [], error: "video not found" };
  }

  const merged: Record<string, { title: string; description: string }> = {
    ...(item.localizations ?? {}),
  };
  const applied: string[] = [];
  for (const [lang, loc] of Object.entries(translations)) {
    if (merged[lang]) continue;
    merged[lang] = {
      title: clampYoutubeTitle(loc.title),
      description: clampYoutubeDescription(loc.description),
    };
    applied.push(lang);
  }
  if (!applied.length) {
    return { ok: true, languagesApplied: [] };
  }

  const snippet = {
    ...item.snippet,
    defaultLanguage: item.snippet.defaultLanguage || "en",
  };
  const putUrl = "https://www.googleapis.com/youtube/v3/videos?part=snippet,localizations";
  const putRes = await fetchFn(putUrl, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      id: videoId,
      snippet,
      localizations: merged,
    }),
  });
  if (!putRes.ok) {
    const errText = (await putRes.text().catch(() => "")).slice(0, 180);
    return { ok: false, languagesApplied: [], error: `PUT videos HTTP ${putRes.status}: ${errText}` };
  }
  return { ok: true, languagesApplied: applied };
}

export interface RunAutoLocalizeOptions {
  db: Db;
  dataDir: string;
  llm: Llm;
  getToken?: () => Promise<string>;
  apply?: boolean;
  maxPerRun?: number;
  fetchFn?: typeof fetch;
}

/** Finds recently published Pulse Gaming videos not yet localised and translates/updates up to maxPerRun. */
export async function runAutoLocalizeJob(opts: RunAutoLocalizeOptions): Promise<{
  processed: number;
  applied: number;
  ledgerSize: number;
}> {
  const ledger = await readAutoLocalizeLedger(opts.dataDir);
  if (!opts.apply) {
    return { processed: 0, applied: 0, ledgerSize: Object.keys(ledger.entries).length };
  }
  const maxPerRun = Math.max(1, Math.min(8, opts.maxPerRun ?? 4));
  const rows = await opts.db.query<{
    id: string;
    youtube_video_id: string;
    title: string | null;
    description: string | null;
  }>(
    `SELECT e.id, e.youtube_video_id,
            e.script_json->'youtube'->>'title' AS title,
            e.script_json->'youtube'->>'description' AS description
       FROM episodes e
      WHERE e.status = 'published'
        AND e.youtube_video_id IS NOT NULL
        AND e.created_at > now() - interval '14 days'
        AND NOT EXISTS (
          SELECT 1 FROM events v
           WHERE v.episode_id = e.id AND v.kind = 'localized'
        )
      ORDER BY e.created_at DESC
      LIMIT 30`,
  );

  let processed = 0;
  let appliedCount = 0;
  let accessToken: string | null = null;
  if (opts.apply && opts.getToken) {
    try {
      accessToken = await opts.getToken();
    } catch (err) {
      log("warn", "auto-localize: could not obtain YouTube token; saving translations locally only", {
        error: (err as Error).message,
      });
    }
  }

  for (const row of rows) {
    if (processed >= maxPerRun) break;
    const vid = String(row.youtube_video_id || "").trim();
    const title = String(row.title || "").trim();
    if (!vid || !title || ledger.entries[vid]?.appliedToYoutube) continue;
    const desc = String(row.description || title).trim().slice(0, 2200);

    try {
      const translated = await opts.llm.structured({
        system:
          "You translate gaming YouTube video titles and descriptions naturally for native gamers in Spanish (es), Brazilian Portuguese (pt-BR), German (de), and French (fr). Preserve game titles, brand names (Pulse Gaming, GTA 6, PlayStation, Xbox, Steam), URLs, hashtags, and timestamps unchanged. Keep every title punchy and under 95 characters. Never mention AI or translation.",
        content: `Title: ${title}\n\nDescription:\n${desc}`,
        schema: LocalizeResponseSchema,
        site: "translate.localize",
        // A translation is simple work: the cheapest tier, never the top model (5 Dec 2026).
        tier: "low",
        maxTokens: 2500,
      });

      let appliedToYoutube = false;
      if (accessToken) {
        const res = await applyYoutubeLocalizations(vid, translated, accessToken, opts.fetchFn);
        if (res.ok) {
          appliedToYoutube = true;
          appliedCount++;
        } else {
          log("warn", "auto-localize YouTube update failed", { videoId: vid, error: res.error });
        }
      }

      ledger.entries[vid] = {
        episodeId: row.id,
        videoId: vid,
        sourceTitle: title,
        languages: [...PULSE_LOCALIZE_LANGS],
        appliedToYoutube,
        updatedAt: new Date().toISOString(),
      };
      processed++;
    } catch (err) {
      log("warn", "auto-localize translation skipped", {
        videoId: vid,
        error: (err as Error).message?.slice(0, 160),
      });
    }
  }

  ledger.updatedAt = new Date().toISOString();
  await writeAutoLocalizeLedger(opts.dataDir, ledger);
  log("info", "auto-localize pass complete", {
    processed,
    applied: appliedCount,
    totalLocalised: Object.keys(ledger.entries).length,
  });
  return { processed, applied: appliedCount, ledgerSize: Object.keys(ledger.entries).length };
}
