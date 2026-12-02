// Wave 15b: Comment-to-Episode Parasocial Flywheel + Shorts -> Long Related-Video Bridge.
// 1. Mines real viewer comments for high-demand episode requests and formats them directly for
//    ShortProps.reply (CommentCard in the opening 3 seconds) to explode returning viewers.
// 2. Matches every Short to its highest-affinity Long/Compilation video so YouTube's Related Video
//    link funnels Shorts reach straight into 4,000h YPP watch time.

import { detectFranchise } from "./megaCompilation.ts";

export interface RawViewerComment {
  id: string;
  handle: string;
  text: string;
  likes: number;
  publishedAt?: string;
}

export interface CommentEpisodeLead {
  id: string;
  handle: string;
  text: string;
  likes: number;
  score: number;
  franchise: string;
  /** Ready to drop directly into ShortProps.reply for the 3-second opening CommentCard. */
  replyCard: { handle: string; text: string };
}

export interface LongVideoCandidate {
  youtubeVideoId: string;
  title: string;
  durationSeconds: number;
  views: number;
}

const REQUEST_INTENT_RE =
  /\b(please\s+cover|do\s+a\s+video|make\s+a\s+video|can\s+you\s+(cover|test|rank|explain)|what\s+about|next\s+episode|you\s+should\s+(cover|test|do)|would\s+love\s+to\s+see|lore\s+of|test\s+this)\b/i;

const SPAM_RE = /(https?:\/\/|t\.me\/|whatsapp|crypto|forex|check\s+my\s+channel|sub\s*4\s*sub)/i;

function normaliseHandle(raw: string): string {
  const clean = raw.trim().replace(/^@+/, "");
  return clean ? `@${clean}` : "@viewer";
}

function clampCommentCardText(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length <= 140) return clean;
  return `${clean.slice(0, 139).trimEnd()}…`;
}

/** Rank real viewer comments into actionable Comment-to-Episode leads. */
export function extractViewerEpisodeRequests(
  comments: RawViewerComment[],
  limit = 10,
): CommentEpisodeLead[] {
  const leads: CommentEpisodeLead[] = [];

  for (const c of comments) {
    const clean = c.text.replace(/\s+/g, " ").trim();
    if (clean.length < 16 || clean.length > 420) continue;
    if (SPAM_RE.test(clean)) continue;

    const hasRequest = REQUEST_INTENT_RE.test(clean);
    const hasQuestion = clean.includes("?");
    if (!hasRequest && !hasQuestion && c.likes < 5) continue;

    const franchise = detectFranchise(clean) ?? "";
    let score = Math.min(50, Math.log10(Math.max(1, c.likes) + 1) * 24);
    if (hasRequest) score += 32;
    if (hasQuestion) score += 10;
    if (franchise) score += 16;

    const handle = normaliseHandle(c.handle);
    leads.push({
      id: c.id,
      handle,
      text: clean,
      likes: c.likes,
      score: Math.round(score),
      franchise,
      replyCard: {
        handle,
        text: clampCommentCardText(clean),
      },
    });
  }

  return leads.sort((a, b) => b.score - a.score || b.likes - a.likes).slice(0, limit);
}

function significantWords(text: string): Set<string> {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "into", "about", "your", "what",
    "why", "how", "new", "game", "games", "gaming", "short", "shorts", "pulse", "full",
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stop.has(w)),
  );
}

/**
 * Pick the highest-converting Long/Compilation video to attach as a Short's YouTube Related Video.
 * Prioritises exact franchise match, keyword overlap, and longer watch-hour potential.
 */
export function matchShortToRelatedLong(
  shortTitle: string,
  longVideos: LongVideoCandidate[],
): { video: LongVideoCandidate; score: number; reason: string } | null {
  if (!longVideos.length) return null;
  const shortFranchise = detectFranchise(shortTitle);
  const shortWords = significantWords(shortTitle);

  let best: { video: LongVideoCandidate; score: number; reason: string } | null = null;
  for (const v of longVideos) {
    if (!v.youtubeVideoId || v.durationSeconds < 180) continue;
    let score = 0;
    const reasons: string[] = [];

    const longFranchise = detectFranchise(v.title);
    if (shortFranchise && longFranchise && shortFranchise === longFranchise) {
      score += 60;
      reasons.push(`franchise:${shortFranchise}`);
    }

    const longWords = significantWords(v.title);
    let overlap = 0;
    for (const w of shortWords) {
      if (longWords.has(w)) overlap += 1;
    }
    if (overlap > 0) {
      score += Math.min(30, overlap * 10);
      reasons.push(`keywords:${overlap}`);
    }

    // Bonus for longer YPP watch-hour engines (e.g. 20m-60m compilations/deep dives)
    score += Math.min(12, Math.floor(v.durationSeconds / 300) * 2);
    // Mild proven-winner boost
    score += Math.min(8, Math.floor(Math.log10(Math.max(10, v.views))));

    if (!best || score > best.score) {
      best = { video: v, score, reason: reasons.join("+") || "channel_top_long" };
    }
  }
  return best;
}
