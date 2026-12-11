// Groups feed items that describe the same story, then scores each cluster.
// Corroboration (an official source, or two independent outlets) is computed
// here so the editorial step never has to trust a single unconfirmed report.

import type { FeedItem } from "./rss.ts";
import { HOT_TERMS, NEWSWORTHY_TERMS, PENALTY_TERMS } from "./feeds.ts";
import { sha256 } from "../lib/util.ts";

export interface StoryCluster {
  hash: string;
  headline: string;
  items: FeedItem[];
  sources: string[];
  hasOfficial: boolean;
  corroborated: boolean;
  rumourSignals: boolean;
  newestAt: string;
  score: number;
  /** Game the editor identified at selection time, used for Steam lookups. */
  gameHint?: string;
  /** What the story needs to be seen, from the editor: real_world_images sends it to the picture desk. */
    visualNeed?: "none" | "game_footage" | "real_world_images";
  /** A Short cut from a long ranking: the long video's episode and the entry's rank. */
  /** beat and funnel: a Short cut from a weekly guide's chapter (src/funnel.ts), its first beat and test arm. */
  cutdown?: { parent: string; rank: number; beat?: number; funnel?: "link" | "none" };
  /** A "Why" Short: the question it answers and the likely answer the writer tests against the sources. */
  why?: {
    question: string;
    angle: string;
    /** The story arc the editor saw (what fans loved, the turn, where it stands). */
    arc?: string;
    /** The reason to follow the last line points to (src/editorial/why.ts). */
    follow?: import("../editorial/why.ts").WhyFollow;
    /** A pre-made Short's slot (ISO): its time words are written for that moment (src/launchprep.ts). */
    airs_at?: string;
    /** The title the launch run planned (the owner's own words): it goes on YouTube as written, never the writer's. */
    title?: string;
    /** The Why as a numbered serial (WHY_SERIAL_ENABLED): its number, and whether the slot was a home-shelf one. */
    serial?: { number: number; home: boolean };
    /** The story's own date (YYYY-MM-DD): a pre-made Short is made again once it passes (src/premakerefresh.ts). */
    key_date?: string;
    /** WHY_ANSWER_CHECK: the sentences in its sources that give the reason, word for word; `angle` is then their answer. */
    evidence?: string[];
    /** The research on the question made at pick time: the background notes the writer reads (src/editorial/why.ts readWhySource). */
    notes?: string;
  };
  /** A gameplay Short: the inbox clip's id and folder, and the reviewer's verdict. */
  gameplay?: {
    id: string;
    dir: string;
    review: import("../gameplay.ts").GameplayReview;
    reviewedBy?: "codex";
    rehearsal?: boolean;
    /** Cut from the live stream minutes after it happened (LIVE_CLIPS, src/liveclips). */
    live?: boolean;
  };
  /** One of the day's biggest stories (src/bigstories.ts): what made it big, and how long ago it broke when that was hours ago. */
  bigStory?: { key: string; entity: string; size: number; event: string; lateHours?: number };
  /** A topic from the launch run (src/shortrun.ts): planned by hand, so the game's own names may repeat in titles. */
  run?: boolean;
  /** Made days ahead of its slot and held (RUN_PREMAKE_HOURS, src/shortrun.ts): counted on its slot's day. */
  premade?: boolean;
  /** A spare from the launch run: no slot of its own until a slot would go out empty; the days it may fill. */
  spare?: { from?: string; until?: string };
  /** The series a selector made this story for (src/series.ts): kept on the script as its series tag. */
  series?: import("../series.ts").SeriesTag;
  /** A twin of a published Short in another language: the original's episode, the language and the login it uploads with. */
  twin?: { parent: string; language: string; account: string };
  /** A part of The GTA File (src/gtafile.ts): its number, the callback to the last part, its facts and whether it opens on the owner's footage. */
  gtaFile?: import("../gtafile.ts").GtaFileStory;
  /** A callback chain Short (CALLBACK_SHORTS, src/callbacks.ts): the chain, its verified links and their clips. */
  callback?: import("../callbacks.ts").CallbackStory;
  /** An episode of "GTA 6 Day N" (src/gtadaily.ts): its day, date, slot, theme, the ask it answers and its links. */
  gtaDaily?: import("../gtadaily.ts").GtaDailyStory;
  /** An episode of a "Can I beat GTA 6 without...?" challenge (src/challenge.ts): its series, number, count and links. */
  challenge?: import("../challenge.ts").ChallengeStory;
  /** STREAM_ARCHIVE_LINKS: the YouTube stream archive a gameplay Short was cut from, at its moment (src/levers/archives.ts). */
  streamArchive?: import("../levers/archives.ts").ArchiveLink;
  /** A search Short (SEARCH_SHORTS, src/searchq): the one query it answers, titled in the searcher's words, and its facts. */
  search?: import("../searchq/brief.ts").SearchStory;
  /** A video reply to a viewer's question (COMMENT_REPLY_SHORTS, src/commentreply.ts): the comment, its handle and video. */
  reply?: import("../commentreply.ts").CommentReplyStory;
}

const STOPWORDS = new Set(
  "a an and are as at be by for from has have in into is it its of on or that the this to was were will with new now after over just more than you your we our their his her they how why what who".split(" "),
);

export function tokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/['’]s\b/g, "")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOPWORDS.has(t)),
  );
}

export function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size < 3 || b.size < 3) return 0; // "OUT NOW" style titles never merge
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  if (shared < 3) return 0;
  // Overlap coefficient: headlines vary a lot in length between outlets.
  return shared / Math.min(a.size, b.size);
}

export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^utm_|^ref$|^cmp$|^ftag$/i.test(k)) u.searchParams.delete(k);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
  } catch {
    return url;
  }
}

/** Stable identity for a story: the earliest item's canonical URL plus its normalised title. */
export function storyHash(items: FeedItem[]): string {
  const first = [...items].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))[0]!;
  return sha256(`${canonicalUrl(first.url)}|${[...tokens(first.title)].sort().join(" ")}`).slice(0, 32);
}

function termScore(text: string, table: Array<[RegExp, number]>): number {
  return table.reduce((sum, [re, w]) => (re.test(text) ? sum + w : sum), 0);
}

export function clusterItems(items: FeedItem[], now = new Date(), maxAgeHours = 24): StoryCluster[] {
  const cutoff = now.getTime() - maxAgeHours * 3600_000;
  const fresh = items
    .filter((i) => {
      const t = new Date(i.publishedAt).getTime();
      return t >= cutoff && t <= now.getTime() + 3600_000;
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  const seenUrls = new Set<string>();
  // Each group keeps the token sets of its members; an item joins when it is
  // close to any member (not the union, which would snowball).
  const groups: Array<{ items: FeedItem[]; members: Array<Set<string>> }> = [];
  for (const item of fresh) {
    const cu = canonicalUrl(item.url);
    if (seenUrls.has(cu)) continue;
    seenUrls.add(cu);
    const toks = tokens(item.title);
    let best: (typeof groups)[number] | undefined;
    let bestSim = 0;
    for (const g of groups) {
      for (const m of g.members) {
        const s = similarity(toks, m);
        if (s > bestSim) {
          bestSim = s;
          best = g;
        }
      }
    }
    if (best && bestSim >= 0.5) {
      best.items.push(item);
      best.members.push(toks);
    } else {
      groups.push({ items: [item], members: [toks] });
    }
  }

  return groups.map((g) => scoreCluster(g.items, now)).sort((a, b) => b.score - a.score);
}

export const RUMOUR_RE = /\b(leak|leaked|rumou?r|insider|reportedly|allegedly|datamine|unconfirmed)\b/i;

export function scoreCluster(items: FeedItem[], now = new Date()): StoryCluster {
  const sources = [...new Set(items.map((i) => i.source))];
  // Trend leads (TREND_FEED, src/discovery/trendfeed.ts) are not sources: they add a small push to a press story
  // and leave its breadth and corroboration alone; a story of leads alone is never picked (score at most 0).
  const press = items.filter((i) => i.sourceKind !== "lead");
  const pressSources = new Set(press.map((i) => i.source));
  const leads = items.length - press.length;
  // An outlet that publishes the same story twice still counts once.
  const hasOfficial = items.some((i) => i.sourceKind === "official");
  const outlets = new Set(items.filter((i) => i.sourceKind === "outlet").map((i) => i.source));
  const corroborated = hasOfficial || outlets.size >= 2;
  const text = items.map((i) => `${i.title} ${i.summary.slice(0, 300)}`).join(" ");
  // Rumour words in the press alone (a creator titling a video "LEAKED" never marks a press story a rumour).
  const rumourText = press.length ? press.map((i) => `${i.title} ${i.summary.slice(0, 300)}`).join(" ") : text;
  const rumourSignals = RUMOUR_RE.test(rumourText);
  const newestAt = items.map((i) => i.publishedAt).sort().at(-1)!;
  const ageHours = (now.getTime() - new Date(newestAt).getTime()) / 3600_000;

  let score = 0;
  score += Math.min(pressSources.size, 5) * 12; // coverage breadth is the strongest "this matters" signal
  score += leads > 0 ? 6 : 0; // creators are already covering it on YouTube
  score += hasOfficial ? 15 : 0;
  score += Math.min(termScore(text, HOT_TERMS), 40);
  score += Math.min(termScore(text, NEWSWORTHY_TERMS), 30);
  score += termScore(text, PENALTY_TERMS);
  score -= Math.max(0, ageHours - 3) * 2; // speed matters: decay after three hours
  if (!corroborated) score -= 20;
  if (!press.length) score = Math.min(score, 0);

  const lead = [...(press.length ? press : items)].sort((a, b) => (a.sourceKind === "official" ? -1 : 0) - (b.sourceKind === "official" ? -1 : 0))[0]!;
  return {
    hash: storyHash(items),
    headline: lead.title,
    items,
    sources,
    hasOfficial,
    corroborated,
    rumourSignals,
    newestAt,
    score: Math.round(score),
  };
}
