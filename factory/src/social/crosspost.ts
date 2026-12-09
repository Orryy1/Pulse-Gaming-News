import { trialFor } from "../levers/trial.ts";
import type { TrialGraduation } from "../levers/settings.ts";
import { publishHeld } from "../lanes.ts";
// Every Short that goes public on YouTube follows it to Facebook Reels,
// Instagram Reels, TikTok and X, staggered after the YouTube publish so each
// platform gets a fresh post at a good hour. Runs on its own clock and lease,
// never inside the production tick, and never blocks a YouTube upload. The
// events table is the ledger: "crosspost" (done), "crosspost_failed" (up to
// three tries) and "crosspost_skip" (not public on YouTube, file gone).

import { signToken } from "../lib/crypto.ts";
import { topicTags } from "../editorial/seo.ts";
import fs from "node:fs";
import path from "node:path";
import type { Db } from "../db.ts";
import type { Config } from "../config.ts";
import type { Script } from "../editorial/schema.ts";
import { polishTitle } from "../editorial/seo.ts";
import { logEvent } from "../episodes.ts";
import { errorMessage, log } from "../lib/util.ts";
import {
  markSignedOut,
  postTikTokBrowser,
  signedIn,
  TikTokChallenge,
  TikTokSignedOut,
} from "./tiktokBrowser.ts";
import { bufferPostVideo } from "./buffer.ts";
import { coverOf, socialCut } from "./cover.ts";
import { lengthFormatOf, overInstagramLength } from "../shortlengths.ts";
import {
  heldKeys,
  heldMayPost,
  isFit,
  loopFavour,
  loopPosting,
  rankForPlatform,
  shortFormat,
  type ShortTraits,
} from "../loopfeedback.ts";
import {
  checkZeroViewCircuit,
  TIKTOK_SAFE_MAX_PER_DAY,
  TIKTOK_SAFE_MIN_GAP_MINUTES,
} from "./roiGuard.ts";
import { buildNativeCutSpec } from "./nativeCuts.ts";

export type Platform =
  | "facebook"
  | "instagram"
  | "tiktok"
  | "x"
  | "threads"
  | "bluesky";
export const PLATFORMS: Platform[] = [
  "x",
  "bluesky",
  "facebook",
  "threads",
  "instagram",
  "tiktok",
];
export const MAX_TRIES = 3;
/**
 * Upload fallbacks (GTA VI launch plan, 11 Nov 2026): a failed post is tried again no sooner than RETRY_MINUTES later
 * (UPLOAD_RETRY_MINUTES), three tries; then it moves to that platform's next free slot (its gap, an hour at least)
 * and gets three more, UPLOAD_MOVES times. One platform failing never holds another, nor YouTube.
 */
export const RETRY_MINUTES = 10;

/** SQL: candidate `e` still has tries left on platform $p, its last failure is old enough and no move is pending. */
export function retryClause(
  p: string,
  boot: string,
  max: string,
  now: string,
  retryMinutes: number | undefined = RETRY_MINUTES,
): string {
  const mins =
    retryMinutes !== undefined && Number.isFinite(retryMinutes)
      ? Math.max(0, Math.round(retryMinutes))
      : RETRY_MINUTES;
  const since = `GREATEST(${boot}::timestamptz, COALESCE((SELECT max(m.created_at) FROM events m WHERE m.episode_id = e.id AND m.kind = 'crosspost_moved' AND m.detail->>'platform' = ${p}), ${boot}::timestamptz))`;
  return `AND (SELECT count(*) FROM events v WHERE v.episode_id = e.id AND v.kind = 'crosspost_failed' AND v.detail->>'platform' = ${p} AND v.created_at >= ${since}) < ${max}
        AND NOT EXISTS (SELECT 1 FROM events v WHERE v.episode_id = e.id AND v.kind = 'crosspost_failed' AND v.detail->>'platform' = ${p}
                          AND v.created_at > ${now}::timestamptz - make_interval(mins => ${mins}))
        AND NOT EXISTS (SELECT 1 FROM events m WHERE m.episode_id = e.id AND m.kind = 'crosspost_moved' AND m.detail->>'platform' = ${p}
                          AND (m.detail->>'at')::timestamptz > ${now}::timestamptz)`;
}

/** Failures before this process started do not count: a restart usually carries a fix, and a Short still inside its window deserves a fresh try. */
const BOOT = new Date();

/** A platform asked us to come back later: no attempt is spent and nothing is logged against the Short. */
export class Deferred extends Error {}

export interface SocialPosters {
  facebook?: (
    file: string,
    title: string,
    description: string,
  ) => Promise<string>;
  instagram?: (
    file: string,
    caption: string,
    videoUrl?: string,
    /** IG_TRIAL_SHARE: this Reel's trial arm (src/levers/trial.ts); absent for an ordinary Reel. */
    trial?: { graduation: TrialGraduation; refused: (message: string) => void },
    /** SHORT_FULL_COVER: a signed public link to the cover still (src/social/cover.ts). */
    coverUrl?: string,
  ) => Promise<string>;
  /** coverMs (SHORT_FULL_COVER): the cover moment in the file and link given, which are then the social copy. */
  tiktok?: (file: string, caption: string, videoUrl?: string, coverMs?: number) => Promise<string>;
  x?: (text: string) => Promise<string>;
  /** The page's own first comment under a reel (needs pages_manage_engagement); when set, the link moves there. */
  facebookComment?: (videoId: string, text: string) => Promise<string>;
  /** Whether the login may comment as the page right now (it changes when the owner reconnects); absent: yes. */
  facebookCommentReady?: () => boolean;
  /** Rewrites a reel's caption, to put the link back when the first comment could not be posted. */
  facebookDescription?: (videoId: string, description: string) => Promise<void>;
  threads?: (
    file: string,
    caption: string,
    videoUrl?: string,
  ) => Promise<string>;
  bluesky?: (
    file: string,
    caption: string,
    link: { url: string; title: string; description: string },
  ) => Promise<string>;
}

// Hashtags per platform: the story's own tags first, then the niche tags, up to the platform's limit.
// Instagram and TikTok allow five (owner, 30 Oct 2026: use all five); TikTok's top gaming accounts use
// franchise, series, company and niche, so a fourth specific tag beats the broad #gaming, which only fills
// a short list. Facebook two; X none.
const PLATFORM_TAGS: Record<
  Platform,
  { topic: number; tail: string[]; max?: number }
> = {
  facebook: { topic: 1, tail: ["#GamingNews"] },
  instagram: { topic: 4, tail: ["#gamingnews", "#gaming"], max: 5 },
  tiktok: { topic: 4, tail: ["#gamingnews", "#gaming"], max: 5 },
  x: { topic: 0, tail: [] },
  // Threads turns one tag into the post's topic; Bluesky's gaming feeds pick up a #gaming tag.
  threads: { topic: 1, tail: [] },
  bluesky: { topic: 0, tail: ["#gaming"] },
};

/** A closing question for the caption: the script's own loop line when it asks one. */
/**
 * A closing question for the caption: the script's own loop line when it asks one. The loop line echoes
 * the hook for the rewatch, so when it repeats the hook's words the caption keeps only its question
 * ("..., so will you keep buying physical?" becomes "So will you keep buying physical?").
 */
export function questionOf(script: Script): string {
  const loop = (script.loop_line ?? "").trim();
  if (!/\?$/.test(loop)) return "";
  const words = (t: string) =>
    new Set(t.toLowerCase().match(/[a-z0-9']{4,}/g) ?? []);
  const hook = words(script.hook ?? "");
  const shared = [...words(loop)].filter((w) => hook.has(w)).length;
  if (shared < 3) return loop;
  const tail = loop
    .split(
      /,\s+|\s+(?:and|so)\s+(?=(?:will|would|do|does|are|is|can|could|should|did|have|has|what|which|who|how|why)\b)/i,
    )
    .at(-1)!
    .trim();
  return tail === loop || tail.split(/\s+/).length < 3
    ? ""
    : tail[0]!.toUpperCase() + tail.slice(1);
}

/** The words that go with the video on each platform. */
export function socialCaption(
  platform: Platform,
  script: Script,
  youtubeId: string,
  opts: { linkInComment?: boolean } = {},
): string {
  const title = polishTitle(script);
  const url = `https://youtube.com/shorts/${youtubeId}`;
  const spec = PLATFORM_TAGS[platform];
  const tags = [...topicTags(script, spec.topic), ...spec.tail].slice(
    0,
    spec.max ?? Infinity,
  );
  const question = questionOf(script);
  const rumour = script.is_rumour
    ? "Unconfirmed report: we will update when it is confirmed or denied."
    : "";
  if (platform === "bluesky") {
    // 300 characters, links counted in full: the title, the hook when it fits, the link, one tag.
    const tail = `\n\n${url}\n\n${tags.join(" ")}`.trimEnd();
    const body = script.is_rumour ? `${title} (unconfirmed)` : title;
    const room = 300 - tail.length - 2;
    const hook =
      script.hook && body.length + script.hook.length + 2 <= room
        ? `\n\n${script.hook}`
        : "";
    return `${body.slice(0, room)}${hook}${tail}`;
  }
  if (platform === "threads") {
    // 500 characters: the title, the hook and its question, the rumour line, the link, the AI note, one topic.
    return [
      script.is_rumour ? `${title} (unconfirmed)` : title,
      "",
      `${script.hook}${question ? ` ${question}` : ""}`,
      rumour,
      `\nFull story and sources: ${url}`,
      "\nNarrated with an AI voice.",
      tags.join(" "),
    ]
      .filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 500);
  }
  if (platform === "x") {
    // 280 characters, a link counts as 23. The top gaming accounts on X use no topic hashtags.
    const tail = `\n\n${url}`;
    const room = 280 - 23 - 4;
    const body = script.is_rumour ? `${title} (unconfirmed)` : title;
    const hook =
      script.hook && body.length + script.hook.length + 2 <= room
        ? `\n\n${script.hook}`
        : "";
    return `${body.slice(0, room)}${hook}${tail}`;
  }
  // The search phrase first (TikTok and Instagram read captions for search; Instagram posts reach
  // Google), then the fact, then a real question; no emoji.
  const lines = [
    platform === "tiktok"
      ? `${script.hook}${question ? ` ${question}` : ""}`
      : title,
    platform === "tiktok" ? "" : "",
    platform === "tiktok"
      ? ""
      : `${script.hook}${question ? ` ${question}` : ""}`,
    rumour,
    platform === "facebook" && !opts.linkInComment
      ? `\nFull story and sources: ${url}`
      : "",
    platform === "instagram" ? "\nFull story and sources: link in bio." : "",
    "\nNarrated with an AI voice.",
    "",
    tags.join(" "),
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""));
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface CrosspostCandidate {
  id: string;
  youtube_video_id: string;
  script_json: Script;
  live_at?: string | Date;
  lane?: string;
  story_hash?: string | null;
  duration?: number | string | null;
  /** A planned launch run topic (story_json.run, src/shortrun.ts): never held to the Shorts length lanes. */
  run?: boolean | null;
  /** Capped platforms only: YouTube views per hour since it went live, the number it is ranked on. */
  vph?: number | string;
}

/** What the weekly analytics loop judges a Short on (src/loopfeedback.ts). */
export function traitsOf(c: CrosspostCandidate): ShortTraits {
  const d = Number(c.duration);
  return {
    title: c.script_json?.youtube?.title ?? c.script_json?.headline ?? "",
    hook: c.script_json?.hook ?? "",
    game: c.script_json?.game_title ?? "",
    durationSeconds: Number.isFinite(d) && d > 0 ? d : undefined,
  };
}

/** A candidate's format as the analytics loop groups it (why, ranking, deals, news and so on). */
const formatOf = (c: CrosspostCandidate) =>
  shortFormat({
    lane: c.lane,
    story_hash: c.story_hash,
    evergreen_format: c.script_json?.evergreen_format,
    is_rumour: c.script_json?.is_rumour,
  });

/** The keys a candidate would be held under on Instagram (its format, and 45s+). */
const heldKeysOf = (c: CrosspostCandidate) =>
  heldKeys(formatOf(c), traitsOf(c).durationSeconds);

/** The next Short a platform should get: public long enough, not done, not given up on. */
export async function nextForPlatform(
  db: Db,
  platform: Platform,
  delayMinutes: number,
  windowHours: number,
  now: Date,
  /** The delay for a Short that went live at this time, when it depends on the hour (the posting-time test). */
  delayFor?: (liveAt: Date) => number,
  /** Candidates to pass over this time (the analytics loop's Instagram holds). */
  skip?: (r: CrosspostCandidate) => boolean,
  retryMinutes = RETRY_MINUTES,
): Promise<CrosspostCandidate | undefined> {
  const rows = await db.query<CrosspostCandidate>(
    `SELECT e.id, e.youtube_video_id, e.script_json, COALESCE(e.publish_at, e.updated_at) AS live_at,
            e.lane, e.story_hash, e.assets_json->'durationSeconds' AS duration, e.story_json->'run' AS run FROM episodes e
      WHERE e.status = 'published' AND e.youtube_video_id IS NOT NULL AND e.lane NOT IN ('longform','twin')
        AND COALESCE(e.script_json->>'runtime', 'short') = 'short'
        AND COALESCE(e.publish_at, e.updated_at) <= $1::timestamptz - make_interval(mins => $2)
        AND COALESCE(e.publish_at, e.updated_at) > $1::timestamptz - make_interval(hours => $3)
        AND NOT EXISTS (SELECT 1 FROM events v WHERE v.episode_id = e.id AND v.kind IN ('crosspost','crosspost_skip') AND v.detail->>'platform' = $4)
        ${retryClause("$4", "$6", "$5", "$1", retryMinutes)}
      ORDER BY COALESCE(e.publish_at, e.updated_at) ASC
      LIMIT 25`,
    [now, delayMinutes, windowHours, platform, MAX_TRIES, BOOT],
  );
  return rows.find((r) => dueAfter(r, now, delayFor) && !skip?.(r));
}

/** Whether a candidate's own delay has passed (always, when the delay is the same for every Short). */
function dueAfter(
  r: CrosspostCandidate,
  now: Date,
  delayFor?: (liveAt: Date) => number,
): boolean {
  if (!delayFor || !r.live_at) return true;
  const live = new Date(r.live_at);
  return live.getTime() + delayFor(live) * 60_000 <= now.getTime();
}

/**
 * Daily caps (hard limits, counted over the last 24 hours): TIKTOK_DAILY, INSTAGRAM_DAILY, FACEBOOK_DAILY and
 * THREADS_DAILY; 0 = no cap, every Short oldest first. X and Bluesky are never capped.
 */
export type CapConfig = Partial<
  Pick<
    Config,
    "tiktokDaily" | "instagramDaily" | "facebookDaily" | "threadsDaily"
  >
>;
export function dailyCap(cfg: CapConfig, platform: Platform): number {
  const n =
    platform === "tiktok"
      ? cfg.tiktokDaily
      : platform === "instagram"
        ? cfg.instagramDaily
        : platform === "facebook"
          ? cfg.facebookDaily
          : platform === "threads"
            ? cfg.threadsDaily
            : 0;
  return Math.max(0, n ?? 0);
}

/** Fewest minutes between two posts on a platform (TIKTOK_GAP_MINUTES and the like); 0 = no gap. */
export type GapConfig = Partial<
  Pick<
    Config,
    | "tiktokGapMinutes"
    | "instagramGapMinutes"
    | "facebookGapMinutes"
    | "threadsGapMinutes"
  >
>;
export function gapMinutes(cfg: GapConfig, platform: Platform): number {
  const n =
    platform === "tiktok"
      ? cfg.tiktokGapMinutes
      : platform === "instagram"
        ? cfg.instagramGapMinutes
        : platform === "facebook"
          ? cfg.facebookGapMinutes
          : platform === "threads"
            ? cfg.threadsGapMinutes
            : 0;
  return Math.max(0, n ?? 0);
}

/**
 * Posts on a platform in the 24 hours before `now`, from the events table: every recorded post (first tries,
 * retries and reconciled ones alike) plus every attempt that may have landed without a record (a "started" with
 * no post after it), so a lost response can never let a platform past its cap.
 */
export async function postsLast24h(
  db: Db,
  platform: Platform,
  now: Date,
): Promise<number> {
  const [row] = await db.query<{ n: string | number }>(
    `SELECT (SELECT count(*) FROM events WHERE kind = 'crosspost' AND detail->>'platform' = $2
               AND created_at > $1::timestamptz - interval '24 hours')
          + (SELECT count(*) FROM events s WHERE s.kind = 'crosspost_started' AND s.detail->>'platform' = $2
               AND s.created_at > $1::timestamptz - interval '24 hours'
               AND NOT EXISTS (SELECT 1 FROM events v WHERE v.episode_id = s.episode_id AND v.kind = 'crosspost'
                                 AND v.detail->>'platform' = $2)) AS n`,
    [now, platform],
  );
  return Number(row?.n ?? 0);
}

/** True when a capped platform already has its day's posts. */
export async function capReached(
  db: Db,
  cfg: CapConfig,
  platform: Platform,
  now: Date,
): Promise<boolean> {
  const cap = dailyCap(cfg, platform);
  return cap > 0 && (await postsLast24h(db, platform, now)) >= cap;
}

const localHour = (timeZone: string | undefined, now: Date) =>
  Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).format(now),
  );

export type CappedPickConfig = Pick<
  Config,
  "crosspostDelays" | "crosspostWindowHours"
> &
  CapConfig &
  Partial<
    Pick<
      Config,
      | "tiktokFromHour"
      | "timezone"
      | "dataDir"
      | "analyticsLoopPosting"
      | "uploadRetryMinutes"
    >
  >;

/**
 * A capped platform gets only the day's strongest Shorts: under its cap, the eligible Short with the most YouTube
 * views per hour since it went live. With ANALYTICS_LOOP_POSTING (src/loopfeedback.ts) the weekly report may lift
 * a Short's number by up to 25% for the traits it favours there (on TikTok, fit Shorts; elsewhere the fit test, a
 * "why" story or a strong fandom, where those broke out more), and the fit flags break ties. TikTok also waits
 * for TIKTOK_FROM_HOUR (local): posting there was a manual step for the owner until Buffer.
 */
export async function nextForCapped(
  db: Db,
  platform: Platform,
  cfg: CappedPickConfig,
  now: Date,
  delayFor?: (liveAt: Date) => number,
  /** Candidates to pass over this time (the analytics loop's Instagram holds). */
  skip?: (r: CrosspostCandidate) => boolean,
): Promise<CrosspostCandidate | undefined> {
  if (
    platform === "tiktok" &&
    localHour(cfg.timezone, now) < (cfg.tiktokFromHour ?? 0)
  )
    return undefined;
  if (await capReached(db, cfg, platform, now)) return undefined;
  const rows = await db.query<CrosspostCandidate>(
    `SELECT e.id, e.youtube_video_id, e.script_json, COALESCE(e.publish_at, e.updated_at) AS live_at,
            e.lane, e.story_hash, e.assets_json->'durationSeconds' AS duration, e.story_json->'run' AS run,
            COALESCE((SELECT max(m.views) FROM video_metrics m WHERE m.episode_id = e.id), 0)
              / GREATEST(1, EXTRACT(EPOCH FROM ($1::timestamptz - COALESCE(e.publish_at, e.updated_at))) / 3600) AS vph
       FROM episodes e
      WHERE e.status = 'published' AND e.youtube_video_id IS NOT NULL AND e.lane NOT IN ('longform','twin')
        AND COALESCE(e.script_json->>'runtime', 'short') = 'short'
        AND COALESCE(e.publish_at, e.updated_at) <= $1::timestamptz - make_interval(mins => $2)
        AND COALESCE(e.publish_at, e.updated_at) > $1::timestamptz - make_interval(hours => $3)
        AND NOT EXISTS (SELECT 1 FROM events v WHERE v.episode_id = e.id AND v.kind IN ('crosspost','crosspost_skip') AND v.detail->>'platform' = $6)
        ${retryClause("$6", "$5", "$4", "$1", cfg.uploadRetryMinutes)}
      ORDER BY COALESCE((SELECT max(m.views) FROM video_metrics m WHERE m.episode_id = e.id), 0)
               / GREATEST(1, EXTRACT(EPOCH FROM ($1::timestamptz - COALESCE(e.publish_at, e.updated_at))) / 3600) DESC,
               COALESCE(e.publish_at, e.updated_at) DESC
      LIMIT 25`,
    [
      now,
      cfg.crosspostDelays[platform],
      cfg.crosspostWindowHours,
      MAX_TRIES,
      BOOT,
      platform,
    ],
  );
  const loop =
    cfg.analyticsLoopPosting && cfg.dataDir
      ? { dataDir: cfg.dataDir, analyticsLoopPosting: true }
      : undefined;
  const ranked = loop
    ? rankForPlatform(rows, (r) => Number(r.vph ?? 0), traitsOf, formatOf, {
        fit: platform === "tiktok" ? loopPosting(loop, now).tiktok_boost : 0,
        favour: loopFavour(loop, platform, now),
      })
    : rows;
  return ranked.find((r) => dueAfter(r, now, delayFor) && !skip?.(r));
}

/** TikTok's daily pick (TIKTOK_DAILY from TIKTOK_FROM_HOUR), the same as before the other platforms had caps. */
export async function nextForTikTok(
  db: Db,
  cfg: Pick<
    Config,
    | "tiktokDaily"
    | "tiktokFromHour"
    | "timezone"
    | "crosspostDelays"
    | "crosspostWindowHours"
  > &
    Partial<Pick<Config, "dataDir" | "analyticsLoopPosting">>,
  now: Date,
  delayFor?: (liveAt: Date) => number,
): Promise<CrosspostCandidate | undefined> {
  return nextForCapped(db, "tiktok", cfg, now, delayFor);
}

/**
 * ANALYTICS_LOOP_POSTING: which Instagram candidates to pass over this time. A format the weekly report holds (30 or
 * more Reels, not one breakout) still goes out one post in five, so its numbers never dry up.
 */
export async function instagramSkip(
  db: Db,
  cfg: Pick<Config, "dataDir" | "analyticsLoopPosting">,
  now: Date,
): Promise<((r: CrosspostCandidate) => boolean) | undefined> {
  const held = loopPosting(cfg, now).instagram_held;
  if (!held.length) return undefined;
  const isHeld = (r: CrosspostCandidate) =>
    heldKeysOf(r).some((k) => held.includes(k));
  const recent = await db.query<CrosspostCandidate>(
    `SELECT e.id, e.youtube_video_id, e.script_json, e.lane, e.story_hash, e.assets_json->'durationSeconds' AS duration
       FROM events v JOIN episodes e ON e.id = v.episode_id
      WHERE v.kind = 'crosspost' AND v.detail->>'platform' = 'instagram'
      ORDER BY v.id DESC LIMIT 4`,
  );
  if (heldMayPost(recent.map(isHeld), false)) return undefined;
  return isHeld;
}

/**
 * The posting-time test (29 Oct to 12 Nov 2026, src/experiments.ts primeTimeNow): Facebook, Instagram and the
 * TikTok draft aim for 16:00-20:00 US Eastern, when US viewers scroll most, instead of trailing the YouTube slot
 * by a few minutes. A Short that went live earlier in the Eastern day waits for the window (keeping each
 * platform's place in the stagger), never more than six hours; one already in or past the window keeps today's
 * stagger.
 */
export const PRIME_WINDOW = {
  timeZone: "America/New_York",
  startHour: 16,
  endHour: 20,
  maxDelayMinutes: 360,
} as const;
export const PRIME_PLATFORMS: Platform[] = ["facebook", "instagram", "tiktok"];

export function primeTimeDelay(
  liveAt: Date,
  baseMinutes: number,
  offsetMinutes = 0,
): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: PRIME_WINDOW.timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(liveAt)
      .map((x) => [x.type, x.value]),
  );
  const minute = Number(p.hour) * 60 + Number(p.minute);
  const start = PRIME_WINDOW.startHour * 60;
  if (minute >= start) return baseMinutes; // inside or after the window: the usual stagger
  const wait = Math.min(
    PRIME_WINDOW.maxDelayMinutes,
    start - minute + offsetMinutes,
  );
  return Math.max(baseMinutes, wait);
}

/** True when anyone can watch it: YouTube's public oEmbed answers for public and unlisted videos only. */
export async function isPublicOnYouTube(
  videoId: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  const res = await fetchFn(
    `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${videoId}`,
    { signal: AbortSignal.timeout(15_000) },
  ).catch(() => undefined);
  if (!res) throw new Error("YouTube oEmbed unreachable");
  return res.status === 200;
}

export interface CrosspostDeps {
  db: Db;
  cfg: Config;
  posters: SocialPosters;
  now: () => Date;
  isPublic: (videoId: string) => Promise<boolean>;
  notify: (m: {
    content: string;
    level?: "info";
    ping?: boolean;
  }) => Promise<unknown>;
  /** The owner's TikTok channel on Discord (#tiktok-posts), when it has its own webhook; else notify. */
  notifyTiktok?: (m: { content: string; ping?: boolean }) => Promise<unknown>;
  episodeDir: (id: string) => string;
  /** A signed public link to the episode's video, for platforms that fetch it themselves. */
  videoUrl?: (id: string) => string;
  /** SHORT_FULL_COVER: signed public links to the cover still and to the social copy (src/social/cover.ts). */
  coverUrl?: (id: string) => string;
  socialUrl?: (id: string) => string;
  /** Makes the social copy (tests stand in for ffmpeg); src/social/cover.ts socialCut when absent. */
  socialCut?: typeof socialCut;
  /** Finds a post that may already exist remotely for this episode (after a lost response); its id, or undefined. */
  reconcile?: (
    platform: Platform,
    episodeId: string,
    file: string,
  ) => Promise<string | undefined>;
  /** Whether the posting-time test is on now (src/experiments.ts primeTimeNow); off when absent. */
  primeTime?: () => Promise<boolean>;
}

/** True when the platform posted less than its gap ago (TIKTOK_GAP_MINUTES and the like; 0 = no gap). */
export async function tooSoon(
  db: Db,
  platform: Platform,
  minutes: number,
  now: Date,
): Promise<boolean> {
  if (minutes <= 0) return false;
  const [row] = await db.query<{ n: string | number }>(
    `SELECT count(*) AS n FROM events WHERE kind = 'crosspost' AND detail->>'platform' = $3
       AND created_at > $1::timestamptz - make_interval(mins => $2)`,
    [now, minutes, platform],
  );
  return Number(row?.n ?? 0) > 0;
}

/**
 * Buffer posts every Short to TikTok since 6 Nov 2026, so a backlog (a restart, a quiet morning) would land as a
 * burst that splits each post's reach; TIKTOK_GAP_MINUTES keeps the posts apart.
 */
export async function tiktokTooSoon(
  db: Db,
  cfg: Pick<Config, "tiktokGapMinutes">,
  now: Date,
): Promise<boolean> {
  return tooSoon(db, "tiktok", cfg.tiktokGapMinutes, now);
}

/**
 * One pass: at most one post per platform. An uncapped platform takes the oldest eligible Short; a capped one
 * (TIKTOK_DAILY and the like) its best, and nothing at all once the last 24 hours hold its cap.
 */
export async function crosspostTick(
  d: CrosspostDeps,
): Promise<Array<{ platform: Platform; episode: string; ok: boolean }>> {
  const done: Array<{ platform: Platform; episode: string; ok: boolean }> = [];
  if (await publishHeld(d.db)) return done; // the owner's publishing hold
  const prime = Boolean(await d.primeTime?.().catch(() => false));
  for (const platform of PLATFORMS) {
    const post = d.posters[platform];
    if (!post) continue;
    // The hard limit, checked before anything else so no path (the Instagram hold's fallback included) passes it.
    if (await capReached(d.db, d.cfg, platform, d.now())) continue;
    // ROI_GUARD=true TikTok anti-throttle floor: prevents >4/day or <3h spacing dead windows even if env is uncapped.
    const tiktokFloorOn = platform === "tiktok" && process.env.ROI_GUARD === "true";
    const effectiveGap = tiktokFloorOn
      ? Math.max(gapMinutes(d.cfg, platform), TIKTOK_SAFE_MIN_GAP_MINUTES)
      : gapMinutes(d.cfg, platform);
    if (
      tiktokFloorOn &&
      (await postsLast24h(d.db, "tiktok", d.now())) >= TIKTOK_SAFE_MAX_PER_DAY
    ) {
      continue;
    }
    if (await tooSoon(d.db, platform, effectiveGap, d.now()))
      continue;
    if (process.env.ROI_GUARD !== "false") {
      const roi = await checkZeroViewCircuit(d.db, platform, d.now());
      if (!roi.allow) {
        log("info", "crosspost held by zero-view ROI circuit", {
          platform,
          reason: roi.reason,
        });
        continue;
      }
    }
    const base = d.cfg.crosspostDelays[platform];
    // Each platform keeps its place in the stagger inside the window (Facebook first, Instagram, then TikTok).
    const delayFor =
      prime && PRIME_PLATFORMS.includes(platform)
        ? (live: Date) =>
            primeTimeDelay(
              live,
              base,
              Math.max(0, base - d.cfg.crosspostDelays.facebook),
            )
        : undefined;
    const skip =
      platform === "instagram" && d.cfg.analyticsLoopPosting
        ? await instagramSkip(d.db, d.cfg, d.now())
        : undefined;
    const pick = (pass?: (r: CrosspostCandidate) => boolean) =>
      dailyCap(d.cfg, platform) > 0
        ? nextForCapped(d.db, platform, d.cfg, d.now(), delayFor, pass)
        : nextForPlatform(
            d.db,
            platform,
            base,
            d.cfg.crosspostWindowHours,
            d.now(),
            delayFor,
            pass,
            d.cfg.uploadRetryMinutes,
          );
    let ep = await pick(skip);
    // A hold never leaves Instagram under two posts a day: with nothing else to post, a held Short goes.
    if (!ep && skip) {
      const [today] = await d.db.query<{ n: string | number }>(
        `SELECT count(*) AS n FROM events WHERE kind = 'crosspost' AND detail->>'platform' = 'instagram' AND created_at > $1::timestamptz - interval '24 hours'`,
        [d.now()],
      );
      if (Number(today?.n ?? 0) < 2) ep = await pick();
    }
    // INSTAGRAM_MAX_SECONDS (src/shortlengths.ts): a Short over it is skipped on Instagram for good. The cutdown code cuts
    // entries out of long rankings and cannot make a shorter cut of a Short, so there is no 20-35 second version to send.
    // Like the length lanes, it covers ordinary news and why Shorts only: never a launch run topic or another lane.
    while (
      ep &&
      platform === "instagram" &&
      lengthFormatOf({ lane: ep.lane ?? "", story_json: { run: ep.run === true } }) !== undefined &&
      overInstagramLength(
        d.cfg.instagramMaxSeconds,
        traitsOf(ep).durationSeconds,
      )
    ) {
      await logEvent(d.db, ep.id, "crosspost_skip", {
        platform,
        reason: `runs ${Math.round(traitsOf(ep).durationSeconds ?? 0)} s, over INSTAGRAM_MAX_SECONDS (${d.cfg.instagramMaxSeconds} s)`,
      });
      ep = await pick(skip);
    }
    if (!ep) continue;
    const timing =
      delayFor && ep.live_at
        ? delayFor(new Date(ep.live_at)) > base
          ? "prime"
          : "stagger"
        : undefined;
    const file = path.join(d.episodeDir(ep.id), "short.mp4");
    try {
      let isPublic: boolean;
      try {
        isPublic = await d.isPublic(ep.youtube_video_id);
      } catch (err) {
        // YouTube unreachable: try again next pass, never a permanent skip.
        log("info", "crosspost waits: YouTube check failed", {
          platform,
          episode: ep.id,
          error: errorMessage(err),
        });
        continue;
      }
      if (!isPublic) {
        await logEvent(d.db, ep.id, "crosspost_skip", {
          platform,
          reason: "not public on YouTube",
        });
        continue;
      }
      if (platform !== "x" && !fs.existsSync(file)) {
        await logEvent(d.db, ep.id, "crosspost_skip", {
          platform,
          reason: "video file no longer on disk",
        });
        continue;
      }
      const script = ep.script_json;
      // Facebook holds back reels whose caption carries an outside link: the link goes in the page's first comment.
      const linkInComment =
        platform === "facebook" &&
        Boolean(d.posters.facebookComment) &&
        (d.posters.facebookCommentReady?.() ?? true);
      const nativeCut =
        process.env.NATIVE_CUTS === "true" &&
        (platform === "tiktok" || platform === "instagram")
          ? buildNativeCutSpec({
              platform,
              script,
              youtubeShortId: ep.youtube_video_id,
              tags: topicTags(script, 4),
            })
          : undefined;
      const caption =
        nativeCut?.caption ??
        socialCaption(platform, script, ep.youtube_video_id, {
          linkInComment,
        });
      // A crash or a lost response between the remote post and its record used to make the next pass
      // post again (one Short reached TikTok's inbox twice, 23 Oct 2026). The attempt is recorded first;
      // a "started" with no "crosspost" after it is uncertain and is reconciled before anything is re-sent.
      const [started] = await d.db.query<{ n: string | number }>(
        `SELECT count(*) AS n FROM events WHERE episode_id = $1 AND kind = 'crosspost_started' AND detail->>'platform' = $2
           AND created_at > $3::timestamptz - interval '6 hours'`,
        [ep.id, platform, d.now()],
      );
      if (Number(started?.n ?? 0) > 0) {
        const found = await d
          .reconcile?.(platform, ep.id, file)
          .catch(() => undefined);
        if (found) {
          await logEvent(d.db, ep.id, "crosspost", {
            platform,
            id: found,
            reconciled: true,
          });
          log("info", "crosspost reconciled", {
            platform,
            episode: ep.id,
            id: found,
          });
          done.push({ platform, episode: ep.id, ok: true });
          continue;
        }
        if (!d.reconcile) {
          // Nothing can tell whether it landed: leave it for the owner rather than risk a duplicate.
          await logEvent(d.db, ep.id, "crosspost_skip", {
            platform,
            reason: "uncertain after a lost response",
          });
          await d.notify({
            level: "info",
            content: `${platform}: "${polishTitle(script)}" may or may not have posted after a lost response; not retried. Check and post by hand if missing.`,
          });
          continue;
        }
      }
      // SHORT_FULL_COVER (src/social/cover.ts): Instagram takes the cover still itself; TikTok takes a moment, so it gets
      // the social copy, whose opening holds the cover, and that moment. Any trouble making the copy posts the Short as
      // before: a cover never stops a post. Made before the post is marked as started, so a restart mid-encode is a plain retry.
      const coverUrl =
        platform === "instagram" && d.coverUrl && coverOf(d.cfg.shortFullCover, d.episodeDir(ep.id))
          ? d.coverUrl(ep.id)
          : undefined;
      const cut =
        platform === "tiktok" && d.socialUrl && coverOf(d.cfg.shortFullCover, d.episodeDir(ep.id))
          ? await (d.socialCut ?? socialCut)(d.cfg.shortFullCover, file).catch((err) => {
              log("warn", "social cover copy failed; posting the Short as it is", {
                episode: ep.id,
                error: errorMessage(err),
              });
              return undefined;
            })
          : undefined;
      await logEvent(d.db, ep.id, "crosspost_started", { platform });
      // IG_TRIAL_SHARE (src/levers/trial.ts) + NATIVE_CUTS non-fandom Trial Reel routing.
      const trialArm =
        platform === "instagram"
          ? nativeCut?.useTrialReel
            ? (d.cfg.levers?.igTrialGraduation ?? ("SS_PERFORMANCE" as const))
            : d.cfg.levers
              ? trialFor(ep.id, d.cfg.levers.igTrialShare, d.cfg.levers.igTrialGraduation)
              : undefined
          : undefined;
      let trialNote: string | undefined;
      const id =
        platform === "facebook"
          ? await d.posters.facebook!(file, polishTitle(script), caption)
          : platform === "instagram"
            ? await d.posters.instagram!(
                file,
                caption,
                d.videoUrl?.(ep.id),
                trialArm
                  ? { graduation: trialArm, refused: (m) => void (trialNote = m.slice(0, 200)) }
                  : undefined,
                coverUrl,
              )
            : platform === "tiktok"
              ? cut
                ? await d.posters.tiktok!(cut.file, caption, d.socialUrl!(ep.id), cut.offsetMs)
                : await d.posters.tiktok!(file, caption, d.videoUrl?.(ep.id))
              : platform === "threads"
                ? await d.posters.threads!(file, caption, d.videoUrl?.(ep.id))
                : platform === "bluesky"
                  ? await d.posters.bluesky!(file, caption, {
                      url: `https://youtube.com/shorts/${ep.youtube_video_id}`,
                      title: polishTitle(script),
                      description: script.hook ?? "",
                    })
                  : await d.posters.x!(caption);
      await logEvent(d.db, ep.id, "crosspost", {
        platform,
        id,
        ...(timing ? { timing } : {}),
        ...(trialArm ? { trial: trialNote ? "refused" : trialArm, ...(trialNote ? { trial_error: trialNote } : {}) } : {}),
        ...(coverUrl ? { cover: "picture" } : cut ? { cover: "social", cover_ms: cut.offsetMs } : {}),
        // The weekly analytics loop's test: tagged when posted, so the definition cannot drift while it runs.
        ...(d.cfg.analyticsLoop ? { fit: isFit(traitsOf(ep)) } : {}),
      });
      if (linkInComment) await linkComment(d, ep, id);
      // TikTok has not approved the app for public posting yet: the video waits in the owner's TikTok inbox.
      // TikTok's draft upload has no caption field (no tool can prefill one). The owner gets one link: a page
      // with the caption, a Copy button and an Open TikTok button. The caption also follows on its own.
      if (id.startsWith("inbox:")) {
        await logEvent(d.db, ep.id, "tiktok_caption", { caption });
        const base = (d.cfg.publicUrl || "").replace(/\/$/, "");
        const link = base
          ? `${base}/tiktok/${ep.id}?t=${signToken(`tiktok:${ep.id}`, d.cfg.appSecret, 3 * 86_400)}`
          : "";
        const tell = d.notifyTiktok ?? d.notify;
        await tell({
          ping: true,
          content: `📲 Your turn, TikTok: "${polishTitle(script)}"${link ? `\nTap: ${link}\n(one button copies the caption and opens TikTok: tap the draft, paste, post)` : "\nOpen TikTok, tap the draft, paste the next message as the caption, post."}`,
        }).catch(() => undefined);
        await tell({ content: caption.slice(0, 2000) }).catch(() => undefined);
      }
      log("info", "crossposted", { platform, episode: ep.id, id });
      done.push({ platform, episode: ep.id, ok: true });
    } catch (err) {
      if (err instanceof Deferred) {
        log("info", "crosspost deferred", {
          platform,
          episode: ep.id,
          reason: err.message,
        });
        continue;
      }
      const error = errorMessage(err);
      // A timeout or abort (the 30 s social timeouts, 8 Dec 2026) may come after the platform already posted: the
      // attempt marker stays, so the lost-response path checks instead of posting it a second time.
      if (/TimeoutError|AbortError/.test((err as Error)?.name ?? "") || /\b(?:aborted|timed? ?out|timeout)\b/i.test(error)) {
        await logEvent(d.db, ep.id, "crosspost_uncertain", { platform, error: error.slice(0, 500) });
        // Settled now, not by a later pass: the started marker is only read for six hours.
        await logEvent(d.db, ep.id, "crosspost_skip", { platform, reason: "uncertain after a timeout" });
        await d
          .notify({
            level: "info",
            content: `${platform}: "${polishTitle(ep.script_json!)}" may or may not have posted (the request timed out); not retried. Check and post by hand if missing.`,
          })
          .catch(() => undefined);
        log("warn", "crosspost timed out; it may have posted, so it is not retried", { platform, episode: ep.id, error });
        done.push({ platform, episode: ep.id, ok: false });
        continue;
      }
      // A caught error means nothing was posted (or the platform said so): the attempt marker is withdrawn
      // so the usual retries go ahead. Only a pass that dies silently leaves its marker behind.
      await d.db.query(
        `DELETE FROM events WHERE episode_id = $1 AND kind = 'crosspost_started' AND detail->>'platform' = $2`,
        [ep.id, platform],
      );
      await logEvent(d.db, ep.id, "crosspost_failed", {
        platform,
        error: error.slice(0, 500),
      });
      log("warn", "crosspost failed", { platform, episode: ep.id, error });
      done.push({ platform, episode: ep.id, ok: false });
      const [n] = await d.db.query<{ n: string; moves: string }>(
        `SELECT (SELECT count(*) FROM events WHERE episode_id = $1 AND kind = 'crosspost_failed' AND detail->>'platform' = $2
                   AND created_at >= GREATEST($3::timestamptz, COALESCE((SELECT max(created_at) FROM events WHERE episode_id = $1
                     AND kind = 'crosspost_moved' AND detail->>'platform' = $2), $3::timestamptz))) AS n,
                (SELECT count(*) FROM events WHERE episode_id = $1 AND kind = 'crosspost_moved' AND detail->>'platform' = $2) AS moves`,
        [ep.id, platform, BOOT],
      );
      if (Number(n?.n ?? 0) >= MAX_TRIES) {
        // Three tries spent: the platform's next free slot, not the end of the Short there (UPLOAD_MOVES).
        if (Number(n?.moves ?? 0) < (d.cfg.uploadMoves ?? 0)) {
          const at = new Date(
            d.now().getTime() + Math.max(60, gapMinutes(d.cfg, platform)) * 60_000,
          );
          await logEvent(d.db, ep.id, "crosspost_moved", {
            platform,
            at: at.toISOString(),
          });
          log("info", "crosspost moved to the next free slot", {
            platform,
            episode: ep.id,
            at: at.toISOString(),
          });
        } else
        await d
          .notify({
            level: "info",
            content: `Could not post "${polishTitle(ep.script_json)}" to ${platform} after ${MAX_TRIES} tries: ${error.slice(0, 200)}`,
          })
          .catch(() => undefined);
    }
  }
  }
  return done;
}

/** The YouTube link as the page's first comment on its reel; if that is refused, the caption gets the link back. */
async function linkComment(
  d: CrosspostDeps,
  ep: CrosspostCandidate,
  videoId: string,
): Promise<void> {
  const url = `https://youtube.com/shorts/${ep.youtube_video_id}`;
  try {
    const comment = await d.posters.facebookComment!(
      videoId,
      `Full story and sources: ${url}`,
    );
    await logEvent(d.db, ep.id, "crosspost_comment", {
      platform: "facebook",
      id: comment,
    });
  } catch (err) {
    log(
      "warn",
      "facebook link comment failed; the link goes back in the caption",
      {
        episode: ep.id,
        error: errorMessage(err),
      },
    );
    await d.posters
      .facebookDescription?.(
        videoId,
        socialCaption("facebook", ep.script_json, ep.youtube_video_id),
      )
      .catch((e) =>
        log("warn", "facebook caption repair failed", {
          episode: ep.id,
          error: errorMessage(e),
        }),
      );
    await logEvent(d.db, ep.id, "crosspost_comment_failed", {
      platform: "facebook",
      error: errorMessage(err).slice(0, 300),
    });
  }
}

let tiktokUnaudited = false;
let tiktokPausedUntil = 0;
let tiktokPauseReason = "";
const pauseTikTok = (hours: number, reason: string) => {
  tiktokPausedUntil = Date.now() + hours * 3_600_000;
  tiktokPauseReason = reason;
};

const TIKTOK_SINGLE_CHUNK = 60 * 1024 * 1024;

/**
 * TikTok takes a file of up to 64 MB in one piece and fights multi-chunk uploads,
 * so a bigger Short gets a TikTok copy re-encoded to fit (same picture, lower bitrate).
 */
/**
 * The Instagram copy of a Short, encoded to Meta's Reels spec: standard (not full) colour range, closed
 * keyframe groups every 2 s, no MP4 edit list, AAC 48 kHz stereo, index at the front. Instagram's
 * processing refused some renders as they were (error 2207076).
 */
export async function instagramFile(file: string): Promise<string> {
  const out = path.join(path.dirname(file), "instagram.mp4");
  if (
    fs.existsSync(out) &&
    (await fs.promises.stat(out)).mtimeMs >=
      (await fs.promises.stat(file)).mtimeMs
  )
    return out;
  const { FFMPEG } = await import("../lib/bin.ts");
  const { execFile } = await import("node:child_process");
  await new Promise<void>((resolve, reject) =>
    execFile(
      FFMPEG,
      [
        "-y",
        "-v",
        "error",
        "-i",
        file,
        "-vf",
        "scale=in_range=auto:out_range=tv,format=yuv420p",
        "-color_range",
        "tv",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-maxrate",
        "9M",
        "-bufsize",
        "18M",
        "-profile:v",
        "high",
        "-level",
        "4.1",
        "-r",
        "30",
        "-g",
        "60",
        "-keyint_min",
        "60",
        "-sc_threshold",
        "0",
        "-flags",
        "+cgop",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-use_editlist",
        "0",
        "-movflags",
        "+faststart",
        out,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
      (err) => (err ? reject(err) : resolve()),
    ),
  );
  return out;
}

export async function tiktokFile(file: string): Promise<string> {
  const { size } = await fs.promises.stat(file);
  if (size <= TIKTOK_SINGLE_CHUNK) return file;
  const out = path.join(path.dirname(file), "tiktok.mp4");
  // Made from this very file: the social copy (SHORT_FULL_COVER) is newer than a copy made from the Short.
  if (
    fs.existsSync(out) &&
    (await fs.promises.stat(out)).size <= TIKTOK_SINGLE_CHUNK &&
    (await fs.promises.stat(out)).mtimeMs >= (await fs.promises.stat(file)).mtimeMs
  )
    return out;
  const { FFMPEG } = await import("../lib/bin.ts");
  const { probe } = await import("../qa/media.ts");
  const seconds = Math.max(10, (await probe(file)).durationSeconds || 60);
  // 55 MB budget, 128 kbps of it for audio.
  const videoKbps = Math.max(1500, Math.floor((55 * 8 * 1024) / seconds - 128));
  const { execFile } = await import("node:child_process");
  await new Promise<void>((resolve, reject) =>
    execFile(
      FFMPEG,
      [
        "-y",
        "-v",
        "error",
        "-i",
        file,
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-b:v",
        `${videoKbps}k`,
        "-maxrate",
        `${Math.floor(videoKbps * 1.3)}k`,
        "-bufsize",
        `${videoKbps * 2}k`,
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        out,
      ],
      { maxBuffer: 10 * 1024 * 1024 },
      (err) => (err ? reject(err) : resolve()),
    ),
  );
  return out;
}

/** The posters this PC has credentials for and the owner has switched on. */
export async function buildPosters(
  cfg: Config,
  notifyOwner?: (text: string) => Promise<unknown>,
): Promise<SocialPosters> {
  const p = await import("./platforms.ts");
  const out: SocialPosters = {};
  if (cfg.crosspost.facebook && cfg.facebookPageId && cfg.facebookPageToken)
    out.facebook = (file, title, description) =>
      p.postFacebookReel({
        pageId: cfg.facebookPageId,
        token: cfg.facebookPageToken,
        file,
        title,
        description,
      });
  // Commenting as the page needs pages_manage_engagement, which only a /connect?account=meta login can carry;
  // without it the link stays in the caption (the .env token cannot comment, checked 29 Oct 2026).
  if (out.facebook && cfg.facebookLinkComment) {
    out.facebookCommentReady = () =>
      Boolean(cfg.metaGranted?.includes("pages_manage_engagement"));
    out.facebookComment = (videoId, text) =>
      p.graphComment(videoId, cfg.facebookPageToken, text, false);
    out.facebookDescription = (videoId, description) =>
      p.facebookVideoDescription(videoId, cfg.facebookPageToken, description);
  }
  if (cfg.crosspost.instagram && cfg.instagramAccountId && cfg.instagramToken)
    out.instagram = async (file, caption, videoUrl, trial, coverUrl) =>
      p.postInstagramReel({
        accountId: cfg.instagramAccountId,
        token: cfg.instagramToken,
        file: await instagramFile(file),
        caption,
        videoUrl,
        ...(trial ? { trial: trial.graduation, onTrialRefused: trial.refused } : {}),
        ...(coverUrl ? { coverUrl } : {}),
      });
  if (
    cfg.crosspost.threads &&
    cfg.threadsLoginPath &&
    fs.existsSync(cfg.threadsLoginPath)
  )
    out.threads = async (_file, caption, videoUrl) => {
      // Threads fetches the video itself, from the same signed public link Instagram uses.
      if (!videoUrl) throw new Error("no public link for the video");
      return p.postThreadsVideo(
        await p.threadsLogin(cfg.threadsLoginPath),
        videoUrl,
        caption,
      );
    };
  if (
    cfg.crosspost.bluesky &&
    cfg.blueskyLoginPath &&
    fs.existsSync(cfg.blueskyLoginPath)
  )
    out.bluesky = async (file, caption, link) =>
      p.postBluesky(
        JSON.parse(await fs.promises.readFile(cfg.blueskyLoginPath, "utf8")),
        await instagramFile(file),
        caption,
        link,
      );
  if (cfg.crosspost.tiktok && cfg.bufferApiKey && cfg.bufferTiktokChannel)
    // Through Buffer, which TikTok approved for public posting: no draft, no tap (6 Nov 2026).
    out.tiktok = async (_file, caption, videoUrl, coverMs) => {
      if (!videoUrl) throw new Error("no public link for the video");
      return bufferPostVideo(cfg.bufferApiKey, cfg.bufferTiktokChannel, videoUrl, `${caption}

Narrated with an AI voice.`, coverMs);
    };
  else if (
    cfg.crosspost.tiktok &&
    cfg.tiktokClientKey &&
    cfg.tiktokTokenPath &&
    fs.existsSync(cfg.tiktokTokenPath)
  )
    out.tiktok = async (file, caption, _videoUrl, coverMs) => {
      if (Date.now() < tiktokPausedUntil) throw new Deferred(tiktokPauseReason);
      // Public posting through the owner's own signed-in Chrome profile, when there is one.
      if (cfg.tiktokBrowser && signedIn(cfg.dataDir)) {
        try {
          return await postTikTokBrowser({
            dataDir: cfg.dataDir,
            file: await tiktokFile(file),
            caption: `${caption}\n\nNarrated with an AI voice.`,
            shotsDir: path.join(cfg.dataDir, "logs", "tiktok"),
          });
        } catch (err) {
          if (err instanceof TikTokChallenge) {
            pauseTikTok(
              24,
              "TikTok asked for a verification check; TikTok posting is paused for a day",
            );
            await notifyOwner?.(
              `⚠️ TikTok showed a verification check, so TikTok posting is paused for 24 hours. Open TikTok on your phone once to clear it. Screenshot: ${err.screenshot ?? "none"}`,
            );
            throw new Deferred(tiktokPauseReason);
          }
          if (err instanceof TikTokSignedOut) {
            markSignedOut(cfg.dataDir);
            await notifyOwner?.(
              "⚠️ TikTok signed the Pulse profile out. Double-click Connect TikTok (Pulse) on the desktop to sign in again. Until then Shorts go to your TikTok inbox as drafts.",
            );
          } else throw err;
        }
      }
      const accessToken = await p.tiktokAccessToken(
        cfg.tiktokTokenPath,
        cfg.tiktokClientKey,
        cfg.tiktokClientSecret,
      );
      file = await tiktokFile(file);
      if (!tiktokUnaudited) {
        try {
          return await p.postTikTok({ accessToken, file, title: caption, coverMs });
        } catch (err) {
          if (!/unaudited_client/.test(errorMessage(err))) throw err;
          tiktokUnaudited = true; // until TikTok approves the app, every video goes to the inbox
        }
      }
      try {
        return await p.postTikTok({
          accessToken,
          file,
          title: caption,
          inbox: true,
          coverMs,
        });
      } catch (err) {
        // TikTok holds only a few unposted drafts: wait six hours for the owner to post them.
        if (/spam_risk_too_many_pending_share/.test(errorMessage(err))) {
          pauseTikTok(
            6,
            "TikTok inbox is full of unposted drafts; trying again in six hours",
          );
          throw new Deferred(tiktokPauseReason);
        }
        throw err;
      }
    };
  if (cfg.crosspost.x && cfg.xKeys.consumerKey && cfg.xKeys.token)
    out.x = (text) => p.postX(cfg.xKeys, text);
  return out;
}
