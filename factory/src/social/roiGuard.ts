// Platform distribution ROI guardrails:
// 1. TikTok anti-throttle guard: enforces max 4/day and >=180 min spacing (proven
//    in lessons.md: 4/day@3h held 730 median views; 9/day@45m crashed to 160 + dead runs).
// 2. Zero-view platform circuit breaker: when a platform (e.g. Facebook Reels: 77 posts,
//    0 views in 28d) accumulates >= minPosts with 0 views, automatically downshifts it to
//    a single weekly probe (1 post per 7 days) and auto-recovers as soon as views appear.

import type { Db } from "../db.ts";
import type { Platform } from "./crosspost.ts";

/** Hard ceiling proved by Nov 2026 analytics: >4/day or <3h spacing triggers TikTok dead windows. */
export const TIKTOK_SAFE_MAX_PER_DAY = 4;
export const TIKTOK_SAFE_MIN_GAP_MINUTES = 180;

export interface ZeroViewPolicy {
  /** Minimum posts in trailing 28 days before zero-view downshift triggers (default 20). */
  minPosts?: number;
  /** Minimum days between probe posts while in zero-view downshift (default 7). */
  probeIntervalDays?: number;
}

export interface RoiGuardDecision {
  allow: boolean;
  reason?: string;
  /** Suggested wait in minutes before next eligible attempt. */
  waitMinutes?: number;
}

/**
 * Pure TikTok anti-throttle check: blocks posting if daily count >= maxPerDay or
 * the most recent post was less than minGapMinutes ago.
 */
export function evaluateTikTokGuard(opts: {
  postsLast24h: number;
  minutesSinceLastPost: number | null;
  maxPerDay?: number;
  minGapMinutes?: number;
}): RoiGuardDecision {
  const maxPerDay = opts.maxPerDay ?? TIKTOK_SAFE_MAX_PER_DAY;
  const minGap = opts.minGapMinutes ?? TIKTOK_SAFE_MIN_GAP_MINUTES;
  if (opts.postsLast24h >= maxPerDay) {
    return {
      allow: false,
      reason: `TikTok anti-throttle cap reached (${opts.postsLast24h}/${maxPerDay} in 24h)`,
    };
  }
  if (
    opts.minutesSinceLastPost !== null &&
    opts.minutesSinceLastPost < minGap
  ) {
    const waitMinutes = Math.ceil(minGap - opts.minutesSinceLastPost);
    return {
      allow: false,
      reason: `TikTok spacing guard: ${Math.round(opts.minutesSinceLastPost)}m since last post (minimum ${minGap}m)`,
      waitMinutes,
    };
  }
  return { allow: true };
}

/**
 * Pure zero-view circuit breaker check: when a platform has >= minPosts in the last
 * 28 days with 0 total views, allow only one probe post every probeIntervalDays.
 */
export function evaluateZeroViewGuard(opts: {
  platform: Platform;
  posts28d: number;
  views28d: number;
  daysSinceLastPost: number | null;
  policy?: ZeroViewPolicy;
}): RoiGuardDecision {
  const minPosts = opts.policy?.minPosts ?? 20;
  const probeDays = opts.policy?.probeIntervalDays ?? 7;
  if (opts.posts28d < minPosts || opts.views28d > 0) {
    return { allow: true };
  }
  if (opts.daysSinceLastPost === null || opts.daysSinceLastPost >= probeDays) {
    return {
      allow: true,
      reason: `${opts.platform} zero-view probe allowed (${opts.posts28d} posts, 0 views in 28d)`,
    };
  }
  const waitMinutes = Math.ceil((probeDays - opts.daysSinceLastPost) * 1440);
  return {
    allow: false,
    reason: `${opts.platform} zero-view circuit open (${opts.posts28d} posts, 0 views in 28d; next probe in ${(probeDays - opts.daysSinceLastPost).toFixed(1)}d)`,
    waitMinutes,
  };
}

/**
 * Queries the database to evaluate the zero-view circuit breaker for a platform.
 * Uses the indexed events_kind_created_idx and social_metrics_platform_idx tables.
 */
export async function checkZeroViewCircuit(
  db: Db,
  platform: Platform,
  now: Date,
  policy: ZeroViewPolicy = {},
): Promise<RoiGuardDecision> {
  const [postRow] = await db.query<{ n: string | number; last_at: string | null }>(
    `SELECT count(*) AS n, max(created_at) AS last_at
       FROM events
      WHERE kind = 'crosspost'
        AND detail->>'platform' = $2
        AND created_at > $1::timestamptz - interval '28 days'`,
    [now, platform],
  );
  const posts28d = Number(postRow?.n ?? 0);
  const minPosts = policy.minPosts ?? 20;
  if (posts28d < minPosts) return { allow: true };

  const [viewRow] = await db.query<{ total: string | number | null; read: string | number }>(
    `SELECT COALESCE(SUM(views), 0) AS total, count(views) AS read
       FROM social_metrics
      WHERE platform = $2
        AND captured_at > $1::timestamptz - interval '28 days'`,
    [now, platform],
  );
  // No view count could be read at all (3 Dec 2026: Threads, whose numbers Pulse has no permission to read, sat paused
  // for two days as "0 views"): unknown, which is no reason to stop.
  if (Number(viewRow?.read ?? 0) === 0) return { allow: true };
  const views28d = Number(viewRow?.total ?? 0);
  const lastMs = postRow?.last_at ? Date.parse(postRow.last_at) : NaN;
  const daysSinceLastPost = Number.isFinite(lastMs)
    ? Math.max(0, (now.getTime() - lastMs) / 86_400_000)
    : null;

  return evaluateZeroViewGuard({
    platform,
    posts28d,
    views28d,
    daysSinceLastPost,
    policy,
  });
}
