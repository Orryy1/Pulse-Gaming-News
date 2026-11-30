// Audience Comment Mining -> Next-Video Demand Engine.
// Scans stored viewer comments (data/engage) and stream-ask questions (data/streamasks/asks.json)
// for high-intent viewer questions, myth requests, and debate prompts ("can you test",
// "what about", "why did", "please cover"), clustering recurring audience demand into
// guaranteed-CTR next-video pitches.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import { detectFranchise } from "../analytics/seriesMomentum.ts";

export interface RawAudienceComment {
  text: string;
  author?: string;
  source?: string;
  likes?: number;
  at?: string;
}

export interface CommentDemandPitch {
  id: string;
  franchise: string;
  intent: "myth_test" | "explainer" | "comparison" | "coverage_request";
  demandScore: number; // 0-100
  mentions: number;
  totalLikes: number;
  sampleQuestion: string;
  suggestedFormat: "tested_live_short" | "explainer_long" | "news_short";
}

export interface CommentDemandSnapshot {
  updatedAt: string;
  commentsScanned: number;
  pitches: CommentDemandPitch[];
}

const MYTH_RE = /\b(can you test|test if|is it true|myth|does .* actually|try doing|can you survive|can you break)\b/i;
const COMPARE_RE = /\b(vs\.?|versus|better than|compared to|difference between|worth buying)\b/i;
const EXPLAIN_RE = /\b(why did|how does|what happened to|explain|full story|breakdown of|what about)\b/i;
const REQUEST_RE = /\b(please cover|make a video|next video|do one on|talk about|cover .* next)\b/i;

/** Pure deterministic classifier & clusterer turning raw viewer comments into ranked video pitches. */
export function mineCommentDemand(
  comments: readonly RawAudienceComment[],
  now = new Date(),
): CommentDemandSnapshot {
  const buckets = new Map<
    string,
    {
      franchise: string;
      intent: CommentDemandPitch["intent"];
      mentions: number;
      likes: number;
      bestSample: string;
      bestLikes: number;
    }
  >();

  for (const c of comments) {
    const text = (c.text ?? "").replace(/\s+/g, " ").trim();
    if (text.length < 14 || text.length > 420) continue;

    let intent: CommentDemandPitch["intent"] | null = null;
    if (MYTH_RE.test(text)) intent = "myth_test";
    else if (COMPARE_RE.test(text)) intent = "comparison";
    else if (EXPLAIN_RE.test(text)) intent = "explainer";
    else if (REQUEST_RE.test(text)) intent = "coverage_request";
    if (!intent) continue;

    const franchise = detectFranchise(text);
    const key = `${franchise.toLowerCase()}|${intent}`;
    const likes = Math.max(0, Number(c.likes ?? 0));
    const cur = buckets.get(key) ?? {
      franchise,
      intent,
      mentions: 0,
      likes: 0,
      bestSample: text,
      bestLikes: -1,
    };
    cur.mentions += 1;
    cur.likes += likes;
    if (likes > cur.bestLikes || (likes === cur.bestLikes && text.length < cur.bestSample.length)) {
      cur.bestSample = text;
      cur.bestLikes = likes;
    }
    buckets.set(key, cur);
  }

  const pitches: CommentDemandPitch[] = [...buckets.entries()]
    .map(([key, b]) => {
      const demandScore = Math.min(
        100,
        Math.round(
          35 +
            Math.min(35, b.mentions * 12) +
            Math.min(20, Math.log10(b.likes + 1) * 10) +
            (b.franchise !== "General Gaming" ? 10 : 0),
        ),
      );
      const suggestedFormat: CommentDemandPitch["suggestedFormat"] =
        b.intent === "myth_test"
          ? "tested_live_short"
          : b.intent === "explainer" || b.intent === "comparison"
            ? "explainer_long"
            : "news_short";
      return {
        id: key.replace(/[^a-z0-9]+/g, "_"),
        franchise: b.franchise,
        intent: b.intent,
        demandScore,
        mentions: b.mentions,
        totalLikes: b.likes,
        sampleQuestion: b.bestSample.slice(0, 160),
        suggestedFormat,
      };
    })
    .sort((a, b) => b.demandScore - a.demandScore || b.mentions - a.mentions)
    .slice(0, 15);

  return {
    updatedAt: now.toISOString(),
    commentsScanned: comments.length,
    pitches,
  };
}

export const commentDemandPath = (dataDir: string) =>
  path.join(dataDir, "comment-demand.json");

export async function readCommentDemand(
  dataDir: string,
): Promise<CommentDemandSnapshot> {
  try {
    return JSON.parse(
      await fs.readFile(commentDemandPath(dataDir), "utf8"),
    ) as CommentDemandSnapshot;
  } catch {
    return { updatedAt: "", commentsScanned: 0, pitches: [] };
  }
}

/** Reads stored comments from data/engage & data/streamasks/asks.json and updates data/comment-demand.json. */
export async function runCommentDemandJob(opts: {
  dataDir: string;
  now?: Date;
}): Promise<CommentDemandSnapshot> {
  const now = opts.now ?? new Date();
  const collected: RawAudienceComment[] = [];

  // 1. Read JSON / JSONL comment caches inside data/engage
  const engageDir = path.join(opts.dataDir, "engage");
  const engageFiles = await fs.readdir(engageDir).catch(() => [] as string[]);
  for (const name of engageFiles.slice(0, 30)) {
    if (!name.endsWith(".json") && !name.endsWith(".jsonl")) continue;
    const raw = await fs.readFile(path.join(engageDir, name), "utf8").catch(() => "");
    if (!raw) continue;
    const lines = name.endsWith(".jsonl") ? raw.split(/\r?\n/).filter(Boolean) : [raw];
    for (const line of lines.slice(-200)) {
      try {
        const obj = JSON.parse(line) as unknown;
        const arr = Array.isArray(obj)
          ? obj
          : Array.isArray((obj as { comments?: unknown }).comments)
            ? (obj as { comments: unknown[] }).comments
            : [obj];
        for (const item of arr) {
          const rec = item as Record<string, unknown>;
          const text = String(rec.text ?? rec.comment ?? rec.body ?? rec.question ?? "").trim();
          if (text) {
            collected.push({
              text,
              author: typeof rec.author === "string" ? rec.author : undefined,
              likes: Number(rec.likes ?? rec.likeCount ?? 0) || 0,
              source: name,
            });
          }
        }
      } catch {
        /* skip malformed line */
      }
    }
  }

  // 2. Also include open viewer questions from data/streamasks/asks.json
  try {
    const asksRaw = JSON.parse(
      await fs.readFile(path.join(opts.dataDir, "streamasks", "asks.json"), "utf8"),
    ) as unknown;
    const asks = Array.isArray(asksRaw)
      ? asksRaw
      : Array.isArray((asksRaw as { asks?: unknown }).asks)
        ? (asksRaw as { asks: unknown[] }).asks
        : [];
    for (const a of asks) {
      const rec = a as Record<string, unknown>;
      const q = String(rec.question ?? "").trim();
      if (q) {
        collected.push({
          text: `${rec.game ? `${rec.game}: ` : ""}${q}`,
          likes: Number(rec.votes ?? rec.count ?? 1) || 1,
          source: "streamasks",
        });
      }
    }
  } catch {
    /* optional */
  }

  const snapshot = mineCommentDemand(collected, now);
  await fs.mkdir(opts.dataDir, { recursive: true });
  const out = commentDemandPath(opts.dataDir);
  await fs.writeFile(`${out}.tmp`, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);

  log("info", "comment demand mining complete", {
    scanned: snapshot.commentsScanned,
    pitches: snapshot.pitches.length,
  });
  return snapshot;
}
