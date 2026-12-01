// Wave 15b: 3-Variant Title/Packaging Generator + Automated 4-Hour Outlier Rescue + Channel Packaging Genome.
// Checks published videos at T+4h..36h; if early view velocity trails the channel median, automatically swaps
// to an untested emotional angle (curiosity_gap -> urgent_proof -> mythic_scale) and records winning angles.

import fs from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";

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

/**
 * Generate 3 distinct emotional framing variants for automated A/B rescue testing:
 * 1. curiosity_gap — open loop / hidden truth angle
 * 2. urgent_proof — tested/verified live authority angle
 * 3. mythic_scale — stakes / why players care angle
 */
export function generateTitleVariants(baseTitle: string, gameTitle = ""): PackagingVariant[] {
  const clean = baseTitle.replace(/\s+/g, " ").trim();
  const game = gameTitle.trim();
  const core = clean.replace(/[!?]+$/, "");

  const curiosity = game && !core.toLowerCase().includes(game.toLowerCase())
    ? `${game}: What Nobody Noticed About ${core}`
    : `The Real Reason Behind ${core}`;

  const proof = game && !core.toLowerCase().includes(game.toLowerCase())
    ? `We Tested ${game} — ${core}`
    : `${core} (Tested Live — Here's the Truth)`;

  const scale = game && !core.toLowerCase().includes(game.toLowerCase())
    ? `Why ${game} Changes Everything: ${core}`
    : `Why ${core} Changes Everything for Gamers`;

  return [
    { angle: "curiosity_gap", title: clampTitle(curiosity) },
    { angle: "urgent_proof", title: clampTitle(proof) },
    { angle: "mythic_scale", title: clampTitle(scale) },
  ];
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
  const viewsPerHour = ageHours > 0 ? candidate.views / ageHours : 0;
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
): Promise<{ ok: boolean; error?: string }> {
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
  if (!item?.snippet) {
    return { ok: false, error: "video_not_found" };
  }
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
    if (parsed.entries) {
      genome = {
        ...genome,
        ...parsed,
        angleCounts: { ...genome.angleCounts, ...(parsed.angleCounts ?? {}) },
        entries: parsed.entries,
      };
    }
  } catch {
    // First run
  }

  const rows = await opts.db.query<{
    episode_id: string;
    youtube_video_id: string;
    title: string;
    game_title: string | null;
    views: number | null;
    published_at: string;
    lane: string | null;
  }>(
    `SELECT e.id AS episode_id,
            e.youtube_video_id,
            COALESCE(e.title, '') AS title,
            COALESCE(e.game_title, '') AS game_title,
            COALESCE(vm.views, 0) AS views,
            COALESCE(e.published_at, e.created_at) AS published_at,
            COALESCE(e.lane, 'news') AS lane
       FROM episodes e
  LEFT JOIN video_metrics vm ON vm.youtube_video_id = e.youtube_video_id
      WHERE e.youtube_video_id IS NOT NULL
        AND e.state = 'published'
      ORDER BY COALESCE(e.published_at, e.created_at) DESC
      LIMIT 40`,
  );

  const nowMs = opts.nowMs ?? Date.now();
  const velocities = rows
    .map((r) => {
      const ageH = Math.max(1, (nowMs - Date.parse(r.published_at)) / 3_600_000);
      return Number(r.views ?? 0) / ageH;
    })
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const medianVph = velocities.length ? velocities[Math.floor(velocities.length / 2)]! : 20;

  let token: string | null = null;
  if (opts.apply && opts.getToken) {
    token = await opts.getToken();
  }

  let rescued = 0;
  let dryRunSuggestions = 0;

  for (const row of rows) {
    const existing = genome.entries[row.youtube_video_id];
    const priorAttempts = existing?.attempts.length ?? 0;
    const decision = evaluateVelocityForRescue(
      {
        episodeId: row.episode_id,
        youtubeVideoId: row.youtube_video_id,
        title: existing?.originalTitle ?? row.title,
        gameTitle: row.game_title ?? "",
        views: Number(row.views ?? 0),
        publishedAt: row.published_at,
        lane: row.lane ?? "news",
      },
      medianVph,
      priorAttempts,
      nowMs,
    );
    if (!decision.shouldRescue || !decision.nextVariant) continue;

    let applied = false;
    if (opts.apply && token) {
      const swap = await applyYoutubeTitleSwap(
        row.youtube_video_id,
        decision.nextVariant.title,
        token,
        opts.fetchFn,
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
  await fs.writeFile(ledgerPath, JSON.stringify(genome, null, 2), "utf8");

  return { checked: rows.length, rescued, dryRunSuggestions, ledgerPath };
}
