// The callback chain Short's captions (src/callbacks.ts, src/render/CallbackShort.tsx): one or two words at a time.
// Kept apart from src/callbacks.ts so the render bundle imports nothing but this.

import type { Word } from "../voice/elevenlabs.ts";


export interface CaptionChunk {
  start: number;
  end: number;
  words: Word[];
}

/**
 * One or two words at a time (pure): a break after punctuation, at a pause over 0.3 s, and before a pair that would
 * run past 16 characters; each chunk held until the next starts (gaps under 0.5 s), so captions never blink.
 */
export function callbackCaptions(
  words: Word[],
  maxWords = 2,
  maxChars = 16,
): CaptionChunk[] {
  const out: CaptionChunk[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length)
      out.push({ start: cur[0]!.start, end: cur.at(-1)!.end, words: cur });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const chars =
      cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    if (cur.length >= maxWords || (cur.length && chars > maxChars)) flush();
    cur.push(w);
    const next = words[i + 1];
    if (/[.!?;:,]["”’)]*$/.test(w.text) || (next && next.start - w.end > 0.3))
      flush();
  }
  flush();
  for (let i = 0; i < out.length - 1; i++) {
    const gap = out[i + 1]!.start - out[i]!.end;
    if (gap > 0 && gap < 0.5) out[i]!.end = out[i + 1]!.start;
  }
  return out;
}

