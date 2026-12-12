// Compare public view captures with channel velocity. Optional title changes reuse the approved subject
// and require an unchanged live title and a fresh capture since the previous change.

import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Db } from "../db.ts";
import { CAPTURE_LABELS, LIVE_AT } from "../analytics.ts";
import { titleArrangements } from "../packaging/titleVariants.ts";

export type PackagingAngle = "original" | "curiosity_gap" | "urgent_proof" | "mythic_scale";

export interface PackagingVariant {
  angle: PackagingAngle;
  title: string;
}

export interface RescueCandidate {
  episodeId: string;
  youtubeVideoId: string;
  title: string;
  gameTitle: string;
  views: number;
  publishedAt: string;
  /** When `views` was captured: the rate is views over the age at capture, not over the age now. */
  viewsAt?: string;
  lane: string;
}

export interface RescueDecision {
  shouldRescue: boolean;
  reason: string;
  ageHours: number;
  viewsPerHour: number;
  targetViewsPerHour: number;
  nextVariant: PackagingVariant | null;
}

export interface RescueLedgerEntry {
  youtubeVideoId: string;
  episodeId: string;
  originalTitle: string;
  originalViews: number;
  attempts: Array<{
    swappedAt: string;
    angle: PackagingAngle;
    title: string;
    viewsBefore: number;
    applied: boolean;
  }>;
}

export interface PackagingGenome {
  updatedAt: string;
  totalTracked: number;
  totalRescuesApplied: number;
  angleCounts: Record<PackagingAngle, number>;
  entries: Record<string, RescueLedgerEntry>;
}

const MAX_YT_TITLE = 100;

export function clampTitle(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= MAX_YT_TITLE) return clean;
  return `${clean.slice(0, MAX_YT_TITLE - 1).trimEnd()}…`;
}

/** Keep the existing ledger's slot names. No slot implies a live test or a verified claim. */
export function generateTitleVariants(baseTitle: string, gameTitle = ""): PackagingVariant[] {
  const slots: PackagingAngle[] = ["curiosity_gap", "urgent_proof", "mythic_scale"];
  return titleArrangements(baseTitle, gameTitle).map((title, i) => ({ title, angle: slots[i]! }));
}

/**
 * Decide whether a recently published video needs a 4-hour / 24-hour packaging rescue swap.
 * Pure, deterministic function safe for unit tests and production ticks.
 */
export function evaluateVelocityForRescue(
  candidate: RescueCandidate,
  channelMedianViewsPerHour: number,
  priorAttempts: number,
  nowMs = Date.now(),
): RescueDecision {
  const publishedMs = Date.parse(candidate.publishedAt);
  if (!Number.isFinite(publishedMs)) {
    return {
      shouldRescue: false,
      reason: "invalid_published_at",
      ageHours: 0,
      viewsPerHour: 0,
      targetViewsPerHour: 0,
      nextVariant: null,
    };
  }
  const ageHours = Math.max(0, (nowMs - publishedMs) / 3_600_000);
  const capturedMs = candidate.viewsAt ? Date.parse(candidate.viewsAt) : NaN;
  if (!Number.isFinite(candidate.views) || candidate.views < 0 ||
      (candidate.viewsAt !== undefined &&
       (!Number.isFinite(capturedMs) || capturedMs < publishedMs || capturedMs > nowMs))) {
    return { shouldRescue: false, reason: "invalid_view_capture", ageHours, viewsPerHour: 0,
      targetViewsPerHour: 0, nextVariant: null };
  }
  const rateHours = Number.isFinite(capturedMs) ? Math.max(1, (capturedMs - publishedMs) / 3_600_000) : ageHours;
  const viewsPerHour = rateHours > 0 ? candidate.views / rateHours : 0;
  const baseline = Math.max(12, channelMedianViewsPerHour);
  const targetViewsPerHour = baseline * 0.65;

  if (ageHours < 3.5) {
    return {
      shouldRescue: false,
      reason: "too_early_wait_4h",
      ageHours,
      viewsPerHour,
      targetViewsPerHour,
      nextVariant: null,
    };
  }
  if (ageHours > 48) {
    return {
      shouldRescue: false,
      reason: "outside_48h_rescue_window",
      ageHours,
      viewsPerHour,
      targetViewsPerHour,
      nextVariant: null,
    };
  }

  const variants = generateTitleVariants(candidate.title, candidate.gameTitle);
  if (priorAttempts >= variants.length) {
    return {
      shouldRescue: false,
      reason: "all_variants_tested",
      ageHours,
      viewsPerHour,
      targetViewsPerHour,
      nextVariant: null,
    };
  }

  // Wait until T+16h before applying a second swap so variant 1 gets fair Browse impressions.
  if (priorAttempts >= 1 && ageHours < 16) {
    return {
      shouldRescue: false,
      reason: "cooldown_after_first_swap",
      ageHours,
      viewsPerHour,
      targetViewsPerHour,
      nextVariant: null,
    };
  }

  if (viewsPerHour >= targetViewsPerHour) {
    return {
      shouldRescue: false,
      reason: "healthy_velocity",
      ageHours,
      viewsPerHour,
      targetViewsPerHour,
      nextVariant: null,
    };
  }

  return {
    shouldRescue: true,
    reason: `underperforming_velocity_${viewsPerHour.toFixed(1)}_vs_${targetViewsPerHour.toFixed(1)}`,
    ageHours,
    viewsPerHour,
    targetViewsPerHour,
    nextVariant: variants[priorAttempts] ?? null,
  };
}

/** Safely update only snippet.title on YouTube without touching description, tags, or categoryId. */
export async function applyYoutubeTitleSwap(
  videoId: string,
  newTitle: string,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
  expectedTitle?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!newTitle.trim() || newTitle.length > MAX_YT_TITLE || /[<>]/.test(newTitle))
    return { ok: false, error: "invalid_title" };
  const getRes = await fetchFn(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!getRes.ok) {
    return { ok: false, error: `yt_get_${getRes.status}` };
  }
  const body = (await getRes.json()) as {
    items?: Array<{ id: string; snippet?: Record<string, unknown> }>;
  };
  const item = body.items?.[0];
  if (!item?.snippet || item.id !== videoId) {
    return { ok: false, error: "video_not_found" };
  }
  if (expectedTitle !== undefined && item.snippet.title !== expectedTitle)
    return { ok: false, error: "title_changed" };
  if (item.snippet.title === clampTitle(newTitle))
    return { ok: false, error: "title_unchanged" };
  const putRes = await fetchFn("https://www.googleapis.com/youtube/v3/videos?part=snippet", {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: videoId,
      snippet: {
        ...item.snippet,
        title: clampTitle(newTitle),
      },
    }),
  });
  if (!putRes.ok) {
    return { ok: false, error: `yt_put_${putRes.status}` };
  }
  return { ok: true };
}

export async function runPackagingRescueJob(opts: {
  db: Db;
  dataDir: string;
  apply?: boolean;
  getToken?: () => Promise<string | null>;
  fetchFn?: typeof fetch;
  nowMs?: number;
}): Promise<{ checked: number; rescued: number; dryRunSuggestions: number; ledgerPath: string }> {
  const ledgerPath = path.join(opts.dataDir, "packaging-rescue-ledger.json");
  let genome: PackagingGenome = {
    updatedAt: new Date(opts.nowMs ?? Date.now()).toISOString(),
    totalTracked: 0,
    totalRescuesApplied: 0,
    angleCounts: { original: 0, curiosity_gap: 0, urgent_proof: 0, mythic_scale: 0 },
    entries: {},
  };
  try {
    const raw = await fs.readFile(ledgerPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PackagingGenome>;
    if (!parsed.entries || typeof parsed.entries !== "object" || Array.isArray(parsed.entries) ||
        Object.entries(parsed.entries).some(([id, e]) => !e || e.youtubeVideoId !== id ||
          !Array.isArray(e.attempts) || typeof e.originalTitle !== "string"))
      throw new Error("Invalid packaging rescue ledger");
    genome = {
      ...genome,
      ...parsed,
      angleCounts: { ...genome.angleCounts, ...(parsed.angleCounts ?? {}) },
      entries: parsed.entries,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  const rows = await opts.db.query<{
    episode_id: string;
    youtube_video_id: string;
    title: string;
    game_title: string | null;
    views: number | null;
    views_at: string | Date | null;
    published_at: string | Date;
    lane: string | null;
  }>(
    `SELECT e.id AS episode_id,
            e.youtube_video_id,
            COALESCE(e.script_json->'youtube'->>'title', e.script_json->>'headline', '') AS title,
            COALESCE(e.script_json->>'game_title', '') AS game_title,
            -- video_metrics holds one row per capture (episode_id, label); only the public age captures are view counts
            -- (ctr, curve, curve_2d, reach and retention rows carry other numbers or 0).
            v.views, v.captured_at AS views_at,
            ${LIVE_AT("e")} AS published_at,
            COALESCE(e.lane, 'news') AS lane
       FROM episodes e
       LEFT JOIN LATERAL (SELECT m.views, m.captured_at FROM video_metrics m
                           WHERE m.episode_id = e.id AND m.label = ANY($1::text[])
                           ORDER BY m.captured_at DESC LIMIT 1) v ON true
      WHERE e.youtube_video_id IS NOT NULL
        AND e.status = 'published'
        AND e.lane <> 'twin'
      ORDER BY ${LIVE_AT("e")} DESC
      LIMIT 40`,
    [CAPTURE_LABELS.map((c) => c.label)],
  );
  const nowMs = opts.nowMs ?? Date.now();
  // No public capture means no evidence of low velocity. A missing count is not zero views.
  const captured = rows.filter((r) => {
    if (r.views == null || !Number.isFinite(Number(r.views)) || Number(r.views) < 0 || !r.views_at) return false;
    const at = new Date(r.views_at).getTime();
    return at >= new Date(r.published_at).getTime() && at <= nowMs;
  });
  const velocities = captured
    .map((r) => {
      // The rate at capture: a 3h count divided by a 20-hour age would read as a fraction of its real speed.
      const at = new Date(r.views_at!).getTime();
      const ageH = Math.max(1, (at - new Date(r.published_at).getTime()) / 3_600_000);
      return Number(r.views ?? 0) / ageH;
    })
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const medianVph = velocities.length ? velocities[Math.floor(velocities.length / 2)]! : 20;

  let token: string | null | undefined;

  let rescued = 0;
  let dryRunSuggestions = 0;

  for (const row of captured) {
    const existing = genome.entries[row.youtube_video_id];
    if (existing && existing.episodeId !== row.episode_id) continue;
    // Only applied swaps use up a video's variants: dry-run suggestions are not attempts.
    const prior = existing?.attempts.filter((a) => a.applied) ?? [];
    const last = prior.at(-1);
    if (last && !(new Date(row.views_at!).getTime() > Date.parse(last.swappedAt))) continue;
    const decision = evaluateVelocityForRescue(
      {
        episodeId: row.episode_id,
        youtubeVideoId: row.youtube_video_id,
        title: existing?.originalTitle ?? row.title,
        gameTitle: row.game_title ?? "",
        views: Number(row.views ?? 0),
        publishedAt: new Date(row.published_at).toISOString(),
        viewsAt: new Date(row.views_at!).toISOString(),
        lane: row.lane ?? "news",
      },
      medianVph,
      prior.length,
      nowMs,
    );
    if (!decision.shouldRescue || !decision.nextVariant) continue;

    let applied = false;
    if (opts.apply && opts.getToken && token === undefined) token = await opts.getToken();
    if (opts.apply && token) {
      const swap = await applyYoutubeTitleSwap(
        row.youtube_video_id,
        decision.nextVariant.title,
        token,
        opts.fetchFn,
        last?.title ?? row.title,
      );
      applied = swap.ok;
      if (applied) rescued += 1;
    } else {
      dryRunSuggestions += 1;
    }

    const entry: RescueLedgerEntry = existing ?? {
      youtubeVideoId: row.youtube_video_id,
      episodeId: row.episode_id,
      originalTitle: row.title,
      originalViews: Number(row.views ?? 0),
      attempts: [],
    };
    entry.attempts.push({
      swappedAt: new Date(nowMs).toISOString(),
      angle: decision.nextVariant.angle,
      title: decision.nextVariant.title,
      viewsBefore: Number(row.views ?? 0),
      applied,
    });
    genome.entries[row.youtube_video_id] = entry;
    genome.angleCounts[decision.nextVariant.angle] =
      (genome.angleCounts[decision.nextVariant.angle] ?? 0) + 1;
    if (applied) genome.totalRescuesApplied += 1;
  }

  genome.updatedAt = new Date(nowMs).toISOString();
  genome.totalTracked = Object.keys(genome.entries).length;
  await fs.mkdir(opts.dataDir, { recursive: true });
  const tmp = `${ledgerPath}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(genome, null, 2), "utf8");
    await fs.rename(tmp, ledgerPath);
  } finally {
    await fs.rm(tmp, { force: true });
  }

  return { checked: rows.length, rescued, dryRunSuggestions, ledgerPath };
}
