// Shorts -> Long-Form Binge Funnel & Verbal End-Screen Continuity Bridge.
// Turns every 12-22 min long video into:
//  1. 3-4 sharpest 22-28s cliffhanger Shorts linked back via YouTube Related Video.
//  2. A 12-second spoken end-screen handoff into the exact nextDoc video on screen,
//     boosting session watch time (YouTube Browse/Home's strongest ranking signal).

export interface LongChapterSpan {
  index: number;
  title: string;
  game: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export interface CliffhangerShortPlan {
  parentEpisodeId: string;
  parentVideoId: string;
  parentTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  hookText: string;
  cliffhangerCta: string;
  punchScore: number; // 0-100
}

const PUNCH_SIGNALS = /\b(\$\d+|\d+\s?(?:million|billion|%|gb|years?|hours?)|cancelled|canceled|deleted|secret|mistake|refused|shut down|broke|banned|impossible|never|lied|first time|worst|record)\b/gi;

/**
 * Picks up to `maxShorts` (default 3) self-contained 22-28s cliffhanger windows
 * from a long video's chapters, ranked by tension/conflict density (pure).
 */
export function planCliffhangerShorts(opts: {
  parentEpisodeId: string;
  parentVideoId: string;
  parentTitle: string;
  chapters: LongChapterSpan[];
  maxShorts?: number;
  targetSeconds?: number;
}): CliffhangerShortPlan[] {
  const maxShorts = Math.max(1, opts.maxShorts ?? 3);
  const target = Math.max(18, Math.min(30, opts.targetSeconds ?? 25));

  const candidates: CliffhangerShortPlan[] = [];
  for (const ch of opts.chapters) {
    const span = ch.endSeconds - ch.startSeconds;
    if (span < 18) continue;

    const sentences = ch.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!sentences.length) continue;

    const hits = (ch.text.match(PUNCH_SIGNALS) ?? []).length;
    const hasQuestion = /\?/.test(ch.text);
    const punchScore = Math.min(
      100,
      40 + hits * 14 + (hasQuestion ? 10 : 0) + (span >= 35 ? 8 : 0),
    );

    // Cut the opening `target` seconds of the chapter (stops BEFORE the chapter's final resolution = natural cliffhanger)
    const cutDur = Math.min(target, Math.max(18, span - 6));
    const startSeconds = Math.round(ch.startSeconds * 10) / 10;
    const endSeconds = Math.round((ch.startSeconds + cutDur) * 10) / 10;
    const hookText = sentences[0]!.slice(0, 140);
    const cliffhangerCta = `And that's only half of what happened with ${ch.game} — watch the full breakdown linked below.`;

    candidates.push({
      parentEpisodeId: opts.parentEpisodeId,
      parentVideoId: opts.parentVideoId,
      parentTitle: opts.parentTitle,
      chapterIndex: ch.index,
      chapterTitle: ch.title,
      startSeconds,
      endSeconds,
      durationSeconds: Math.round((endSeconds - startSeconds) * 10) / 10,
      hookText,
      cliffhangerCta,
      punchScore,
    });
  }

  return candidates
    .sort((a, b) => b.punchScore - a.punchScore || a.chapterIndex - b.chapterIndex)
    .slice(0, maxShorts);
}

export interface EndScreenBridge {
  spokenLine: string;
  targetVideoId: string;
  targetTitle: string;
  estimatedSeconds: number;
}

/**
 * Generates a crisp 10-12s verbal continuity handoff at the end of a long video
 * pointing viewers directly at the clickable end-screen `nextDoc` video (pure).
 */
export function buildEndScreenBridge(opts: {
  currentGame: string;
  nextDoc: { videoId: string; title: string; game?: string } | null | undefined;
}): EndScreenBridge | undefined {
  if (!opts.nextDoc?.videoId || !opts.nextDoc.title) return undefined;
  const cleanTitle = opts.nextDoc.title.replace(/\s+/g, " ").trim();
  const sameGame =
    opts.nextDoc.game &&
    opts.nextDoc.game.toLowerCase() === opts.currentGame.toLowerCase();

  const spokenLine = sameGame
    ? `That sets up the even bigger twist in ${opts.currentGame} — click the video on screen right now for ${cleanTitle}.`
    : `If you want to see the other gaming story that broke the exact same rule, click the video on screen right now: ${cleanTitle}.`;

  const words = spokenLine.split(/\s+/).filter(Boolean).length;
  return {
    spokenLine,
    targetVideoId: opts.nextDoc.videoId,
    targetTitle: cleanTitle,
    estimatedSeconds: Math.round((words / 2.6) * 10) / 10,
  };
}
