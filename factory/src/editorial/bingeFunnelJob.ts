// Auto-Spawn BingeFunnel Companion Shorts Queue.
// Scans recently published Longs (last 14d) with binge_funnel.json and schedules up to
// 3 staggered cliffhanger companion Shorts (6h / 24h / 48h after Long publish), each
// carrying the exact YouTube Related Video bridge & pinned-comment CTA to funnel Shorts
// traffic directly into Long watch hours (YPP 4,000h accelerator).

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { log } from "../lib/util.ts";
import type { CliffhangerShortPlan } from "./bingeFunnel.ts";

export interface CompanionShortQueueItem {
  id: string;
  parentEpisodeId: string;
  parentYoutubeId: string;
  parentTitle: string;
  index: number;
  offsetHours: number;
  dueAt: string;
  hook: string;
  chapterTitle: string;
  clipStartSec: number;
  clipEndSec: number;
  punchScore: number;
  relatedVideoUrl: string;
  pinnedCommentCta: string;
  status: "scheduled" | "due" | "dispatched";
  dispatchedAt?: string;
}

export interface BingeFunnelQueueSnapshot {
  updatedAt: string;
  totalItems: number;
  dueCount: number;
  items: CompanionShortQueueItem[];
}

interface StoredBingeFunnel {
  cliffhangers?: CliffhangerShortPlan[];
  bridge?: unknown;
}

const DEFAULT_OFFSETS_HOURS = [6, 24, 48] as const;

export const bingeFunnelQueuePath = (dataDir: string) =>
  path.join(dataDir, "binge-funnel-queue.json");

export async function readBingeFunnelQueue(
  dataDir: string,
): Promise<BingeFunnelQueueSnapshot> {
  try {
    return JSON.parse(
      await fs.readFile(bingeFunnelQueuePath(dataDir), "utf8"),
    ) as BingeFunnelQueueSnapshot;
  } catch {
    return { updatedAt: "", totalItems: 0, dueCount: 0, items: [] };
  }
}

/** Builds staggered 6h / 24h / 48h companion Short items for one published Long (pure). */
export function buildCompanionQueueItems(opts: {
  parentEpisodeId: string;
  parentYoutubeId: string;
  parentTitle: string;
  publishedAtIso: string;
  cliffhangers: readonly CliffhangerShortPlan[];
  now?: Date;
}): CompanionShortQueueItem[] {
  const nowMs = (opts.now ?? new Date()).getTime();
  const pubMs = Date.parse(opts.publishedAtIso);
  const baseMs = Number.isFinite(pubMs) ? pubMs : nowMs;
  const relatedVideoUrl = `https://youtu.be/${opts.parentYoutubeId}`;

  return opts.cliffhangers.slice(0, 3).map((spec, idx) => {
    const offsetHours = DEFAULT_OFFSETS_HOURS[idx] ?? 24 * (idx + 1);
    const dueMs = baseMs + offsetHours * 3_600_000;
    return {
      id: `${opts.parentEpisodeId}_short_${idx + 1}`,
      parentEpisodeId: opts.parentEpisodeId,
      parentYoutubeId: opts.parentYoutubeId,
      parentTitle: opts.parentTitle,
      index: idx + 1,
      offsetHours,
      dueAt: new Date(dueMs).toISOString(),
      hook: spec.hookText,
      chapterTitle: spec.chapterTitle,
      clipStartSec: spec.startSeconds,
      clipEndSec: spec.endSeconds,
      punchScore: spec.punchScore,
      relatedVideoUrl,
      pinnedCommentCta: `Watch the full breakdown here -> ${relatedVideoUrl}`,
      status: dueMs <= nowMs ? "due" : "scheduled",
    };
  });
}

/** Scans DB for recently published Longs with binge_funnel.json and refreshes the companion Shorts queue. */
export async function runBingeFunnelQueueJob(opts: {
  db: Db;
  dataDir: string;
  now?: Date;
}): Promise<BingeFunnelQueueSnapshot> {
  const now = opts.now ?? new Date();
  const prior = await readBingeFunnelQueue(opts.dataDir);
  const priorById = new Map(prior.items.map((i) => [i.id, i]));

  const longs = await opts.db
    .query<{
      id: string;
      youtube_video_id: string | null;
      title: string | null;
      published_at: string | Date;
    }>(
      `SELECT id,
              youtube_video_id,
              COALESCE(script_json->'youtube'->>'title', story_json->>'headline', id) AS title,
              COALESCE(publish_at, created_at) AS published_at
         FROM episodes
        WHERE status = 'published'
          AND lane IN ('longform', 'documentary')
          AND youtube_video_id IS NOT NULL
          AND COALESCE(publish_at, created_at) > $1::timestamptz - interval '14 days'
        ORDER BY COALESCE(publish_at, created_at) DESC
        LIMIT 10`,
      [now],
    )
    .catch(() => []);

  const nextItems: CompanionShortQueueItem[] = [];
  for (const ep of longs) {
    if (!ep.youtube_video_id) continue;
    const funnelFile = path.join(opts.dataDir, "episodes", ep.id, "binge_funnel.json");
    let funnel: StoredBingeFunnel | undefined;
    try {
      funnel = JSON.parse(await fs.readFile(funnelFile, "utf8")) as StoredBingeFunnel;
    } catch {
      continue;
    }
    if (!funnel?.cliffhangers?.length) continue;

    const generated = buildCompanionQueueItems({
      parentEpisodeId: ep.id,
      parentYoutubeId: ep.youtube_video_id,
      parentTitle: ep.title ?? ep.id,
      publishedAtIso: new Date(ep.published_at).toISOString(),
      cliffhangers: funnel.cliffhangers,
      now,
    });

    for (const item of generated) {
      const existing = priorById.get(item.id);
      if (existing?.status === "dispatched") {
        nextItems.push(existing);
      } else {
        nextItems.push(item);
      }
    }
  }

  // Persist brief files for newly due items so downstream Short production can pick them up immediately.
  const briefDir = path.join(opts.dataDir, "binge-funnel-briefs");
  const dueItems = nextItems.filter((i) => i.status === "due");
  if (dueItems.length > 0) {
    await fs.mkdir(briefDir, { recursive: true });
    for (const item of dueItems) {
      const briefPath = path.join(briefDir, `${item.id}.json`);
      await fs.writeFile(briefPath, JSON.stringify(item, null, 2), "utf8").catch(() => undefined);
    }
  }

  const snapshot: BingeFunnelQueueSnapshot = {
    updatedAt: now.toISOString(),
    totalItems: nextItems.length,
    dueCount: dueItems.length,
    items: nextItems,
  };
  await fs.mkdir(opts.dataDir, { recursive: true });
  const out = bingeFunnelQueuePath(opts.dataDir);
  await fs.writeFile(`${out}.tmp`, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);

  log("info", "binge funnel companion queue refreshed", {
    longsScanned: longs.length,
    totalItems: snapshot.totalItems,
    dueCount: snapshot.dueCount,
  });
  return snapshot;
}
