// CAPTION_PHRASES (engine, 3 Dec 2026; upgrade queue 48): a Short's caption pages break between phrases, not inside
// them. The plain pager fills three words and moves on, so captions read "OF DUTY OVER" or end on "THE". This one
// splits each clause (the same punctuation and pause breaks) at the cheapest places: not after a joining word,
// not inside a capitalised name or between a name and its number, and no lone words where they can be avoided.
// The page limits (three words, 22 characters) are the plain pager's, so the layout does not change.

import type { Word } from "../voice/elevenlabs.ts";
import type { CaptionPage } from "./timeline.ts";

const MAX_WORDS = 3;
const MAX_CHARS = 22;
const MIN_SECONDS = 0.33;

/** Words that lean on the next one: a page should not end on them. */
const LEANS = new Set(
  (
    "a an the of to in on at for with from by and or but nor if than as into onto over under about your you're " +
    "his her its their our my this these those every each no not is are was were be been will would can could " +
    "should has have had does do did i won't can't don't doesn't isn't aren't wasn't just only even very more most"
  ).split(" "),
);
/** Units that belong with the figure before them. */
const UNITS = /^(percent|per|million|billion|thousand|hundred|dollars?|pounds?|euros?|years?|hours?|minutes?|days?|weeks?|months?)\b/i;

const bare = (t: string) => t.toLowerCase().replace(/’/g, "'").replace(/^[^a-z0-9$£€]+|[^a-z0-9%]+$/g, "");
const isName = (t: string) => /^["'(“‘]*\p{Lu}/u.test(t);
const isFigure = (t: string) => /^["'(“‘]*[$£€]?\d/.test(t);
// "I" alone (and "I'm") is the pronoun, not a numeral.
const isRoman = (t: string) => /^(II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV|XVI)(?![A-Za-z'])/.test(t);

/** What it costs to end a page between `a` and `b` (pure). 0 is a natural break. */
export function breakCost(a: string, b: string, sentenceStart = false): number {
  const w = bare(a);
  if (LEANS.has(w)) return 10;
  // "Resident Evil", "GTA 6", "Final Fantasy VII". A sentence's first word is capitalised anyway.
  if (!sentenceStart && !/^I($|['’])/.test(b) && isName(a) && (isName(b) || isFigure(b) || isRoman(b))) return 12;
  if (isFigure(a) && UNITS.test(b)) return 8;
  // "Call | of Duty": the joining word and the name after it stay with the name before.
  if (isName(a) && /^(of|the)$/i.test(bare(b))) return 4;
  return 0;
}

/** One clause split into pages at the least total cost (pure, dynamic programme over the break points). */
function splitClause(words: Word[], sentenceStart: boolean): Word[][] {
  const n = words.length;
  const best: number[] = new Array(n + 1).fill(Infinity);
  const from: number[] = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let end = 1; end <= n; end++) {
    for (let start = end - 1; start >= 0 && end - start <= MAX_WORDS; start--) {
      const page = words.slice(start, end);
      const chars = page.reduce((s, x) => s + x.text.length + 1, -1);
      if (page.length > 1 && chars > MAX_CHARS) break;
      const seconds = page.at(-1)!.end - page[0]!.start;
      const cost =
        best[start]! +
        1 + // each page: fewer, fuller pages win a tie
        (page.length === 1 && n > 1 ? 3 : 0) +
        (seconds < MIN_SECONDS && n > 1 ? 4 : 0) +
        (end < n ? breakCost(words[end - 1]!.text, words[end]!.text, sentenceStart && end === 1) : 0);
      if (cost < best[end]!) {
        best[end] = cost;
        from[end] = start;
      }
    }
  }
  const out: Word[][] = [];
  for (let end = n; end > 0; end = from[end]!) out.unshift(words.slice(from[end]!, end));
  return out;
}

/** Caption pages broken at phrase breaks; same shape and hold behaviour as pageCaptions (pure). */
export function phrasePages(words: Word[]): CaptionPage[] {
  const pages: CaptionPage[] = [];
  let clause: Word[] = [];
  let sentenceStart = true;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    clause.push(w);
    const next = words[i + 1];
    const stop = /[.!?;:,]["'”’)]?$/.test(w.text);
    if (!next || stop || next.start - w.end > 0.35) {
      for (const p of splitClause(clause, sentenceStart))
        pages.push({ start: p[0]!.start, end: p.at(-1)!.end, words: p });
      sentenceStart = /[.!?]["'”’)]?$/.test(w.text);
      clause = [];
    }
  }
  // As the plain pager: a page too short to read joins the next one when that fits ("So," on its own flickers).
  for (let i = 0; i < pages.length - 1; ) {
    const a = pages[i]!;
    const b = pages[i + 1]!;
    const joined = [...a.words, ...b.words];
    const chars = joined.reduce((n, w) => n + w.text.length + 1, 0);
    if (a.end - a.start < MIN_SECONDS && joined.length <= MAX_WORDS + 1 && chars <= MAX_CHARS + 6)
      pages.splice(i, 2, { start: a.start, end: b.end, words: joined });
    else i++;
  }
  for (let i = 0; i < pages.length - 1; i++) {
    const gap = pages[i + 1]!.start - pages[i]!.end;
    if (gap < 0.6) pages[i]!.end = pages[i + 1]!.start;
  }
  return pages;
}
