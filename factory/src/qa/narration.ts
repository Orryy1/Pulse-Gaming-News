// The narration check: what the voice actually says (Whisper) against what it was given. It catches
// dropped or garbled words and word timings drifting away from the audio. Both slipped through on the
// GTA ranking (23 Oct 2026): a pause trim cut into words ("San Andreas" came out as "Sayus") because
// the timings ran a second late, and nothing listened to the result. Formatting is not a problem:
// "1997" against "nineteen ninety-seven", "Rockstar" against "rock star", "touch-screen" against
// "touch screen" all count as the same.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { FFMPEG, FFPROBE } from "../lib/bin.ts";
import { fileURLToPath } from "node:url";
import {
  numberWords,
  romanValue,
  SAID_AS_LETTERS,
  speakExact,
  SPOKEN_BACK,
  STUDIO_SAID_BACK,
} from "../voice/speakable.ts";

const run = promisify(execFile);
const SCRIPT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "whisperwords.py",
);

export interface TimedWord {
  text: string;
  start: number;
  end?: number;
}

export interface NarrationIssue {
  at: number; // seconds into the narration
  meant: string;
  heard: string;
  /** Words the script never had, heard a second time in their own few seconds: the voice did say them. */
  confirmed?: boolean;
  /** Words the script never had that a second listen to their own seconds did not hear again (relistenUnscripted). */
  unheard?: boolean;
  /** Words lost in the whole file's listen that a second listen to their own seconds heard as written (relistenUnscripted). */
  found?: boolean;
}

export interface NarrationCheck {
  ok: boolean;
  issues: NarrationIssue[];
  drift: number; // seconds the timings wander from the audio across the narration
  matched: number; // share of the script's words heard as written
  /** Pauses of 0.45 s or more where the script has no punctuation: the voice phrasing a line oddly. */
  pauses: NarrationPause[];
  /** Everything the recogniser heard, for the check on what was actually said (src/editorial/writernotes.ts). */
  heard?: string;
  /** Capitals the voice read letter by letter that are not said that way (the letter watch, letterReadings). */
  letters?: LetterReading[];
}

/**
 * A token the voice spelled out letter by letter where players say a word ("GOTY" read G-O-T-Y in the Resident
 * Evil Short, 12 Nov 2026). `clean` is true when the letters heard are exactly the token's own, false when the
 * reading was garbled (some letters, a different run).
 */
export interface LetterReading {
  token: string;
  at: number;
  heard: string;
  clean: boolean;
}

const coreOf = (t: string) =>
  t
    .replace(/^[("“‘'[]+/, "")
    .replace(/[)"”’'\].,!?;:…]+$/, "")
    .replace(/['’]s$/, "");

/**
 * LETTER_WATCH_NAMES (src/config.ts, default on): a token built from capitalised word parts ("McCoy", "YouTube",
 * "GameSpot", "LeBron") is a name, not letters, so the letter watch leaves it alone. On 25 Nov 2026 "McCoy's line" in
 * the Titanfall 2 Short was logged and alerted as spelled letter by letter: its two capitals made it "MCCOY", and a
 * name held before a pause looks as long as five letters. Every capital must start a lowercase run and the last part
 * must have three letters or more, so "PvP", "PvPs", "LoL", "WoW" and "DeNA" stay watched.
 */
export interface LetterWatchOptions {
  names?: boolean;
}

export const NAME_SHAPED = /^(?:[A-Z][a-z]+)+[A-Z][a-z]{2,}$/;

export function nameShaped(core: string): boolean {
  return NAME_SHAPED.test(core.replace(/['’]s$/, ""));
}

/** The letters of a capitalised token as said ("PS5" is "PS", "NPCs" is "NPC"), or undefined when it is not one. */
export function lettersOf(core: string, opts: LetterWatchOptions = {}): string | undefined {
  if (!/^[A-Za-z0-9]{2,9}$/.test(core)) return undefined;
  if ((opts.names ?? true) && nameShaped(core)) return undefined;
  if ((core.match(/[A-Z]/g) ?? []).length < 2) return undefined;
  const letters = core.replace(/\d+/g, "").replace(/(?<=[A-Z])s$/, "");
  if (!/^[A-Za-z]{2,7}$/.test(letters)) return undefined;
  if (romanValue(letters) !== undefined) return undefined;
  return letters.toUpperCase();
}

/**
 * The letter watch: every capitalised token in what the voice was given that is not on the said-as-letters list
 * (SAID_AS_LETTERS), and that the voice read as separate letters. Found from the word timings: Whisper writes a
 * spelled token as single letters in a row ("G", "O", "T", "Y"), as dotted or hyphened letters ("G-O-T-Y"), or as
 * the capitals themselves held as long as spelled letters take at the take's own pace (LETTER_SHARE). Pure.
 */
export function letterReadings(
  meant: TimedWord[],
  heard: TimedWord[],
  opts: LetterWatchOptions = {},
): LetterReading[] {
  // The two clocks can sit a little apart (Whisper's own habit): their median offset on matching long words.
  const offs: number[] = [];
  let from = 0;
  for (const m of meant) {
    const t = coreOf(m.text).toLowerCase();
    if (t.length <= 3) continue;
    for (let k = from; k < Math.min(heard.length, from + 8); k++)
      if (coreOf(heard[k]!.text).toLowerCase() === t) {
        offs.push(heard[k]!.start - m.start);
        from = k + 1;
        break;
      }
  }
  offs.sort((a, b) => a - b);
  const off = offs.length ? offs[Math.floor(offs.length / 2)]! : 0;
  const pace = syllablePace(heard);
  const out: LetterReading[] = [];
  for (const m of meant) {
    const core = coreOf(m.text);
    const letters = lettersOf(core, opts);
    if (
      !letters ||
      SAID_AS_LETTERS.has(letters) ||
      SAID_AS_LETTERS.has(core.toUpperCase())
    )
      continue;
    const s = m.start + off - 0.2;
    const e = (m.end ?? m.start + 0.3) + off + 0.2;
    const hs = heard.filter((h) => (h.end ?? h.start + 0.2) > s && h.start < e);
    if (!hs.length) continue;
    const heardText = hs.map((h) => h.text).join(" ");
    let spelled: string | undefined;
    // Single letters in a row.
    let run = "";
    for (const h of hs) {
      const c = coreOf(h.text).replace(/\.$/, "");
      if (/^[A-Za-z]$/.test(c) && c !== "a" && c !== "I")
        run += c.toUpperCase();
      else if (run.length >= 2) break;
      else run = "";
    }
    if (run.length >= 2) spelled = run;
    // Dotted or hyphened letters in one word.
    for (const h of hs) {
      const c = coreOf(h.text);
      if (!spelled && /^(?:[A-Za-z][.-]){1,}[A-Za-z]\.?$/.test(c))
        spelled = c.replace(/[.-]/g, "").toUpperCase();
    }
    // The capitals themselves, held as long as letters take at this take's own pace.
    if (!spelled) {
      const k = heard.findIndex(
        (h) => hs.includes(h) && lettersOf(coreOf(h.text), opts) === letters,
      );
      if (k >= 0) {
        const same = heard[k]!;
        // Whisper can stretch a word over the silence after it: it ends where the next word starts at the latest.
        const end = Math.min(
          same.end ?? same.start,
          (heard[k + 1]?.start ?? Infinity) + 0.02,
        );
        const units = (end - same.start) / pace;
        if (
          units >= LETTER_SHARE * letterSyllables(letters) &&
          units >= WORD_STRETCH * wordSyllables(letters)
        )
          spelled = letters;
      }
    }
    if (!spelled) continue;
    out.push({
      token: core,
      at: Math.round(m.start * 100) / 100,
      heard: heardText,
      clean: spelled === letters,
    });
  }
  return out;
}

/**
 * How long a spelled token holds, in syllables of the take's own pace (the audit, 12 Nov 2026, 125 voiced episodes):
 * capitals said as letters held 0.6 to 1 syllable a letter (GTA 2.3, ESRB 4.0, IWGB 4.4, "GOTY" in the Requiem Short
 * 3.8), names read as words about their own syllables (GameSpot 2.0, PlayStation 2.3, "PUBG" as "pub-G" 2.0 to 2.3,
 * confirmed against a spelled reference take). A token is spelled when it holds at least LETTER_SHARE of its letters'
 * syllables and WORD_STRETCH times the syllables it would have as a word.
 */
export const LETTER_SHARE = 0.7;
export const WORD_STRETCH = 1.5;

/** Syllables a run of letters takes spelled out: W is three ("double-u"), every other letter one. */
export function letterSyllables(letters: string): number {
  return [...letters].reduce((n, c) => n + (c === "W" ? 3 : 1), 0);
}

/** Syllables of a token said as a word (its vowel groups, at least one). */
export function wordSyllables(token: string): number {
  return Math.max(1, (token.toLowerCase().match(/[aeiouy]+/g) ?? []).length);
}

/** Seconds per syllable in a take: the median over its ordinary lower-case words (0.2 s when it has none). */
export function syllablePace(heard: TimedWord[]): number {
  const r = heard
    .filter(
      (h) =>
        /^[a-z][a-z'’]+[.,!?]?$/.test(h.text) &&
        h.end !== undefined &&
        h.end - h.start > 0 &&
        h.end - h.start < 1.2,
    )
    .map((h) => {
      const w = h.text
        .toLowerCase()
        .replace(/[^a-z]/g, "")
        .replace(/e$/, "");
      return (
        (h.end! - h.start) / Math.max(1, (w.match(/[aeiouy]+/g) ?? []).length)
      );
    })
    .sort((a, b) => a - b);
  return r.length >= 5 ? r[Math.floor(r.length / 2)]! : 0.2;
}

export interface NarrationPause {
  at: number; // seconds into the narration
  seconds: number;
  before: string;
  after: string;
}

/**
 * Mid-sentence pauses: a gap of `minGap` seconds or more between two heard words where the script's own
 * word at that point carries no punctuation. The Modern Warfare Short (25 Oct 2026) paused half a second
 * between "Warfare" and "4's". Informational: the check still passes, the pauses are logged and learned from.
 */
export function midSentencePauses(
  meant: TimedWord[],
  heard: TimedWord[],
  minGap = 0.45,
): NarrationPause[] {
  const out: NarrationPause[] = [];
  for (let k = 1; k < heard.length; k++) {
    const prev = heard[k - 1]!;
    const gap = heard[k]!.start - (prev.end ?? prev.start);
    if (gap < minGap) continue;
    // The script word the previous heard word belongs to: the nearest by start time.
    let best = -1;
    for (let i = 0; i < meant.length; i++)
      if (
        best < 0 ||
        Math.abs(meant[i]!.start - prev.start) <
          Math.abs(meant[best]!.start - prev.start)
      )
        best = i;
    if (best < 0) continue;
    const before = meant[best]!.text;
    const after = meant[best + 1]?.text ?? "";
    if (!after || /[.,!?;:…—–)"”’]$/.test(before)) continue;
    out.push({
      at: Math.round(prev.start * 100) / 100,
      seconds: Math.round(gap * 100) / 100,
      before,
      after,
    });
  }
  return out;
}

/** Whisper's word timings for an audio file, through the given Python (faster-whisper or MLX Whisper). */
export async function transcribeWords(
  file: string,
  python: string,
  o: { device?: string; model?: string; beam?: number; timeoutMs?: number } = {},
): Promise<TimedWord[]> {
  const out = `${file}.words.json`;
  try {
    await run(python, ["-I", SCRIPT, file, out], {
      timeout: o.timeoutMs ?? 20 * 60_000,
      maxBuffer: 8 * 1024 * 1024,
      // WHISPER_DEVICE=cpu: the stream index's CPU Whisper (src/qa/whisperwords.py); unset keeps CUDA.
      ...(o.device || o.model || o.beam
        ? {
            env: {
              ...process.env,
              ...(o.device ? { WHISPER_DEVICE: o.device } : {}),
              ...(o.model ? { WHISPER_MODEL: o.model } : {}),
              ...(o.beam ? { WHISPER_BEAM: String(o.beam) } : {}),
            },
          }
        : {}),
    });
    return (
      JSON.parse(await fs.readFile(out, "utf8")) as { words: TimedWord[] }
    ).words;
  } finally {
    await fs.rm(out, { force: true }).catch(() => undefined);
  }
}

export async function audioSeconds(file: string): Promise<number> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number.parseFloat(String(stdout)) || 0;
}

/** What is heard in one stretch of a file. */
export async function hearPart(
  file: string,
  from: number,
  to: number,
  hear: (file: string) => Promise<TimedWord[]>,
): Promise<TimedWord[]> {
  const part = `${file}.part-${Math.round(from * 1000)}.wav`;
  try {
    await run(FFMPEG, ["-v", "error", "-y", "-ss", from.toFixed(2), "-t", (to - from).toFixed(2), "-i", file, "-ar", "16000", "-ac", "1", part]);
    return await hear(part);
  } finally {
    await fs.rm(part, { force: true }).catch(() => undefined);
  }
}

const NUMBERISH = new Set(
  "zero oh one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion point dollars dollar cents cent pounds euros percent and a".split(
    " ",
  ),
);
const SCALES = new Set(["hundred", "thousand", "million", "billion"]);
const FILLER = new Set("a an the and of to its it is was that this".split(" "));

/** A word as comparable tokens: figures in words, hyphens split, lower case letters and digits only. */
const ROMAN: Record<string, number> = {
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
};

const UNIT_SAME: Record<string, string> = {
  gig: "gigabytes",
  gigs: "gigabytes",
  gigabyte: "gigabytes",
  meg: "megabytes",
  megs: "megabytes",
  megabyte: "megabytes",
  // Respelt for the voice (speakable.ts RESPELL): the same word to the check.
  pollish: "polish",
  // "8.0" is said "eight point oh" (speakSymbols); a script that said "point zero" is the same figure.
  oh: "zero",
  // Sounds the same, so the ear cannot tell them apart: "Switch 2" heard as "Switch too" (pronunciation audit, 12 Nov 2026).
  too: "two",
};

// "2nd" read aloud is "second": the same number to the check, however Whisper writes it (FFXIV doc,
// 4 Nov 2026: three correct readings cost a second voicing and raised a false alert). The figure still
// has to match, so "second" heard as "third" is still a fault.
const ORDINAL_SAME: Record<string, string> = {
  first: "one",
  second: "two",
  third: "three",
  fourth: "four",
  fifth: "five",
  sixth: "six",
  seventh: "seven",
  eighth: "eight",
  ninth: "nine",
  tenth: "ten",
  eleventh: "eleven",
  twelfth: "twelve",
  thirteenth: "thirteen",
  fourteenth: "fourteen",
  fifteenth: "fifteen",
  sixteenth: "sixteen",
  seventeenth: "seventeen",
  eighteenth: "eighteen",
  nineteenth: "nineteen",
  twentieth: "twenty",
  thirtieth: "thirty",
  fortieth: "forty",
  fiftieth: "fifty",
  sixtieth: "sixty",
  seventieth: "seventy",
  eightieth: "eighty",
  ninetieth: "ninety",
  hundredth: "hundred",
  thousandth: "thousand",
  millionth: "million",
};

export function tokens(word: string): string[] {
  // Whisper writes "GTA 5" as "GTA V": a capital Roman numeral (never "I" or "X", which are words) is its number.
  // Letters Whisper wrote with dots or hyphens ("G-O-T-Y", "U.S.") are the token itself ("GOTY", "US").
  const dotted = /^(?:[A-Za-z][.-]){1,}[A-Za-z]\.?[,;:!?)"”’]*$/.exec(
    word,
  )?.[0];
  if (dotted && !/[a-z]{2}/.test(dotted))
    return [dotted.replace(/[^A-Za-z]/g, "").toLowerCase()];
  const roman = word.replace(/[.,;:!?)"”’]+$/, "");
  if (ROMAN[roman] !== undefined)
    return numberWords(ROMAN[roman]!).split(/[\s-]+/);
  // "64's" and "V's" are how Whisper writes "sixty-four's" and "five's" (false alarms on 2 and 3 Nov 2026, each costing
  // a second voicing): the number's words with the last one possessive, as the script spells it. A year goes through the voice's own reading below.
  const owned = /^(\d{1,3}|[IVX]+)['’]s$/.exec(roman)?.[1];
  // "XIV's" too (the FFXIV documentary and Short, 31 Oct and 4 Nov 2026: "fourteen's" heard as "XIV's" was a fault).
  const ownedNumber =
    owned && (ROMAN[owned] ?? romanValue(owned) ?? Number(owned));
  if (ownedNumber) {
    const said = numberWords(ownedNumber).split(/[\s-]+/);
    said[said.length - 1] += "s";
    return said;
  }
  const out: string[] = [];
  // A figure run into its unit ("30fps", "4GB") is the number then the unit, as the voice says it
  // (it failed a good narration against "30 fps", QA notes 26 Oct 2026). Ordinals stay whole.
  const split = word
    .replace(/%/g, " percent")
    .replace(/(\d)(?!(?:st|nd|rd|th)\b)([a-z]{2,})/gi, "$1 $2")
    // One capital letter run onto a figure ("2077V" for Cyberpunk 2077's V, 9 Dec 2026: a false alarm cost a second voicing)
    // is the figure then the letter, as the voice says it.
    // Not "1080P" (a resolution, speakExact reads it) or "2K25" (a digit after the letter).
    .replace(/\b(\d+)([A-Z])(?![A-Za-z0-9])/g, (m, d: string, l: string) =>
      // "A" and "I" stay on: split off they read as the words the check forgives dropping ("4A Games" heard as "Four Games").
      l === "A" || l === "I" || (l === "P" && /^(480|720|1080|1440|2160)$/.test(d)) ? m : `${d} ${l}`,
    );
  for (const piece of speakExact(split).split(/[\s\-–—]+/)) {
    let t = piece
      .toLowerCase()
      .replace(/[’']s$/, "s")
      .replace(/[^a-z0-9]/g, "");
    // "gigs" and "gigabytes" are the same word to the check (the voice shortens repeats, speakUnits).
    // A word respelt for the voice ("pollish", "obbuh") is the written word to the check (speakable.ts SPOKEN_BACK).
    const back = SPOKEN_BACK[t]?.toLowerCase().replace(/[^a-z0-9]/g, "");
    t = UNIT_SAME[t] ?? ORDINAL_SAME[t] ?? back ?? t;
    // The letter V inside a word ("V-Gauge") and Whisper's lone "V" for it are one sound; a lone capital V already reads
    // as five above, so the two have to meet or every "V-" name is a fault.
    if (t === "v") t = "five";
    // "V's" split off a figure ("2077V's") is "fives", as a lone "V's" is above; never every "vs", which is also "versus".
    else if (/^V['’]s$/.test(piece)) t = "fives";
    const ord = t.match(/^(\d+)(st|nd|rd|th)$/);
    if (ord) t = ord[1]!;
    // A figure written with a leading zero is said with it: "04" is "oh four" (the Ace Combat ranking, 11 Dec 2026: Whisper
    // wrote the voice's correct "oh four" as "0 -4" and "O4", and "04" read as plain "four" left an extra "0" to fail on).
    // Whisper's "O4" is the same reading. A zero the other side has as no word at all is forgiven in checkNarration.
    const zeros = /^(0+)(\d+)$/.exec(t) ?? (/^o\d{1,2}$/.test(t) ? [t, "0", t.slice(1)] : null);
    if (zeros && t.length <= 9) {
      out.push(...zeros[1]!.split("").map(() => "zero"), ...numberWords(Number(zeros[2])).split(/[\s-]+/));
      continue;
    }
    if (/^\d+$/.test(t) && t.length <= 9) {
      out.push(...numberWords(Number(t)).split(/[\s-]+/));
      continue;
    }
    if (t) out.push(t);
  }
  return out;
}

const similar = (a: string, b: string) => {
  if (!a || !b) return false;
  const m = a.length,
    n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [
    i,
    ...new Array<number>(n).fill(0),
  ]);
  for (let j = 1; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return 1 - d[m]![n]! / Math.max(m, n) >= 0.7;
};

/**
 * Whisper splits figures ("8" then ",049", "$59" then ".99"): joined back into one word. It also writes dotted
 * initials as "A" then ".V.": the Cyberpunk 2077 documentary (26 Nov 2026) logged "AV." heard as "A .V." as a voice
 * fault. Dotted letters after a lone capital go back onto it ("A.V."), which tokens() reads as "av". Only letters:
 * any other word starting with a stop (".NET", ".hack") stays apart, so a glued word never hides a dropped one.
 */
export function joinFigures(words: TimedWord[]): TimedWord[] {
  const out: TimedWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    const glued =
      prev &&
      /^\.(?:[A-Za-z]\.)*[A-Za-z]\.?[,;:!?]?$/.test(w.text) &&
      /^(?:[A-Z]\.)*[A-Z]$/.test(prev.text);
    if (glued || (prev && /^[,.]\d/.test(w.text) && /\d$/.test(prev.text)))
      out[out.length - 1] = { ...prev, text: prev.text + w.text, end: w.end };
    else out.push({ ...w });
  }
  return joinMoneyScale(out);
}

/**
 * Money then its scale ("$1.85" then "billion"; only million and billion, the scales speakable.ts reads) is one figure, read the way the voice reads it: "one point eight
 * five billion dollars" (speakable.ts). Word by word, "$1.85" alone is a price ("one dollar eighty-five"), so the
 * Cyberpunk 2077 documentary (25 Nov 2026) failed its narration check on a correctly spoken figure.
 */
export function joinMoneyScale(words: TimedWord[]): TimedWord[] {
  const out: TimedWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (
      prev &&
      /^[$£€]\d[\d,]*(?:\.\d+)?$/.test(prev.text) &&
      /^(?:million|billion)\b/i.test(w.text)
    )
      out[out.length - 1] = {
        ...prev,
        text: `${prev.text} ${w.text}`,
        end: w.end,
      };
    else out.push({ ...w });
  }
  return out;
}

/**
 * Single capital letters in a row are one token: "T G G" (a token spelled out on purpose for the voice) against
 * Whisper's "TGG", or Whisper's "G O T Y" against "GOTY". "I" is a word, never a letter here.
 */
export function joinLetters(words: TimedWord[]): TimedWord[] {
  const out: TimedWord[] = [];
  const letter = (t: string) => /^[A-HJ-Z][.,;:!?)"”’]*$/.test(t);
  // Initials written with full stops ("A. V.", 25 Nov 2026: heard as "AV") are one token too; a stop after one
  // letter only joins when the next word is also a dotted letter, so "Plan B. A new..." stays apart.
  const dotted = (t: string) => /^[A-HJ-Z]\.[,;:!?)"”’]*$/.test(t);
  for (let i = 0; i < words.length; i++) {
    let j = i;
    while (
      j + 1 < words.length &&
      letter(words[j]!.text) &&
      letter(words[j + 1]!.text) &&
      (!/[.,;:!?]$/.test(words[j]!.text) ||
        (/^[A-Z]\.$/.test(words[j]!.text) && dotted(words[j + 1]!.text)))
    )
      j++;
    if (j > i) {
      const run = words.slice(i, j + 1);
      out.push({
        text:
          run.map((w) => w.text.replace(/[^A-Z]/g, "")).join("") +
          (run.at(-1)!.text.match(/[.,;:!?)"”’]+$/)?.[0] ?? ""),
        start: run[0]!.start,
        end: run.at(-1)!.end,
      });
      i = j;
    } else out.push({ ...words[i]! });
  }
  return out;
}

/** Is a stretch where script and transcript differ only a matter of writing it down? */
/**
 * Words whose swap changes what a sentence claims: figures (both sides are already in words, so a
 * different figure is a different word), negations and status words, and platforms. A swap of one of
 * these is never forgiven as a mishearing: "fifteen dollars" heard as "fifty dollars", or "confirmed"
 * as "cancelled", passed the first version of this check (audit, 24 Oct 2026).
 */
const PROTECTED = new Set([
  ...NUMBERISH,
  ..."not no never none nothing nobody neither nor without cancel cancels cancelled canceled confirm confirms confirmed unconfirmed deny denies denied delay delays delayed official unofficial rumor rumors rumored rumour rumours rumoured leak leaked free paid only first last before after more less up down higher lower".split(
    " ",
  ),
  ..."isnt wasnt arent werent wont doesnt dont didnt cant couldnt shouldnt wouldnt hasnt havent hadnt".split(
    " ",
  ),
  ..."xbox playstation ps4 ps5 switch nintendo pc steam mac ios android".split(
    " ",
  ),
]);
PROTECTED.delete("a");
PROTECTED.delete("and");

/** A word in one spelling for both sides of the Atlantic: rumoured/rumored, realise/realize, centre/center, travelled/traveled. */
export function usUk(w: string): string {
  // Number words are not spellings: "four" is not "for" ("four A Games", 26 Nov 2026).
  if (NUMBERISH.has(w) || NUMBERISH.has(w.replace(/s$/, ""))) return w;
  return w
    .replace(/our(s|ed|ing|ite|ites|able)?$/, "or$1")
    .replace(/is(e|es|ed|ing|ation|ations)$/, "iz$1")
    .replace(/ys(e|es|ed|ing)$/, "yz$1")
    .replace(/tre(s)?$/, "ter$1")
    .replace(/ogue(s)?$/, "og$1")
    .replace(/ll(ed|ing|er|ers)$/, "l$1");
}

const DIGIT_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];
/** Figures up to 20 as words, and no spaces, hyphens or apostrophes, so "a6's" and "asixs" compare equal. */
export function spellDigits(s: string): string {
  return s
    .replace(/\d+/g, (n) => DIGIT_WORDS[Number(n)] ?? n)
    .replace(/[\s'’-]/g, "");
}

/** Abbreviations Whisper writes for a word the voice said in full. Only unambiguous ones: "St" (Saint or Street) is left out. */
const SPOKEN_ABBREVIATIONS: Record<string, string> = {
  mt: "mount",
  mr: "mister",
  mrs: "missus",
  dr: "doctor",
  ft: "feet",
  vs: "versus",
};

/** How a run of words sounds, roughly: abbreviations spelt out, and hard C, CK, Q and PH written one way. */
export function soundKey(words: string[]): string {
  return spellDigits(
    words
      .map((w) => SPOKEN_ABBREVIATIONS[w.replace(/\.$/, "")] ?? w)
      .map(usUk)
      .join(""),
  )
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/qu/g, "kw")
    .replace(/c(?=[aoulr]|$)/g, "k");
}

function benign(meant: string[], heard: string[], possessive = false): boolean {
  const a = meant.join(""),
    b = heard.join("");
  if (a === b) return true; // compounds: "rockstar"/"rock star"
  // A figure's possessive written as the bare figure: "Ace Combat seven's Stonehenge" heard as "Ace Combat 7 Stonehenge"
  // (the Ace Combat ranking, 11 Dec 2026, in every take). Only where one side was written with 's, and the figure
  // itself must still match.
  if (possessive && bareFigures(meant).join(" ") === bareFigures(heard).join(" ")) return true;
  // "four" and "for" are one sound: Whisper's homophone is no voice fault (usUk leaves number words alone).
  if (meant.length === 1 && heard.length === 1 && [a, b].every((x) => x === "four" || x === "for")) return true;
  // One sound, written two ways, at the same place (14 Final Fantasy Games, Ranked, 10 Dec 2026: six false faults):
  // Whisper writes the game's own numeral ("Final Fantasy ten" heard as "Final Fantasy X"; "X" stays a letter in tokens(),
  // as it is a word too) and "two" as "to" ("Link two" heard as "Linked to"; tokens() already makes "too" "two").
  // The pair is dropped, not swapped in, so the rest is judged as if it were not there: a garbled name beside it is
  // still a fault, and so are a dropped or changed figure.
  const sameSound = (m: string, h: string) => (m === "ten" && h === "x") || (m === "two" && h === "to");
  if (meant.length === heard.length && meant.some((x, i) => sameSound(x, heard[i]!))) {
    const keep = (_: string, i: number) => !sameSound(meant[i]!, heard[i]!);
    return benign(meant.filter(keep), heard.filter(keep));
  }
  // The same word in US and UK spelling ("rumored" heard as "rumoured", 15 Nov 2026) is no voice fault.
  if (usUk(a) === usUk(b)) return true;
  // The same number written as a figure or a word, split anywhere ("GTA six's" heard as "GT A6's", 15 Nov 2026).
  const spoken = (xs: string[]) => spellDigits(xs.map(usUk).join(""));
  if (spoken(meant) === spoken(heard)) return true;
  // Whisper's own spelling of the same sounds: "Mount Kalaga" written as "Mt. Calaga" (20 Nov 2026) was logged as a
  // voice fault and the video went ahead with a warning. Abbreviations it writes, and a hard C, CK, Q or PH spelt
  // differently, are the same words spoken.
  if (soundKey(meant) === soundKey(heard)) return true;
  const content = (xs: string[]) => xs.filter((x) => !FILLER.has(x));
  if (!content(meant).length && !content(heard).length) return true; // "and", "the"
  // Nothing that changes the claim may differ, a number's possessive ("five's", "sixty-four's") included.
  const claims = (x: string) =>
    PROTECTED.has(x) ||
    (x.endsWith("s") &&
      NUMBERISH.has(x.slice(0, -1)) &&
      PROTECTED.has(x.slice(0, -1)));
  if ([...meant, ...heard].some(claims)) return false;
  if (similar(a, b)) return true; // spellings: "cel"/"cell", "huangli"/"huang lee"
  // One ordinary word heard as another ("Lee" as "Li", "seed" as "seat") is Whisper mishearing, not a
  // voice fault: a garbled voice loses or mangles more than one word ("San Andreas" as "Sayus").
  return meant.length === 1 && heard.length === 1;
}

/** Number words with a possessive s ("sevens" from "seven's" or "7's") as the bare number word. */
function bareFigures(xs: string[]): string[] {
  return xs.map((x) => (x !== "ones" && x.endsWith("s") && NUMBERISH.has(x.slice(0, -1)) ? x.slice(0, -1) : x));
}

/**
 * What Whisper heard minus the sounds it writes as cues ("(laughs)", "[chuckles]", "*sighs*"): a delivery tag
 * the voice acted (src/voice/tags.ts) is not a word the script left out, and must not cost a second voicing.
 */
export function heardSpeech(heard: TimedWord[]): TimedWord[] {
  return heard.filter(
    (w) => !/^[[(*][a-z ]+[\])*][.,!?]*$/i.test(w.text.trim()),
  );
}

type Tok = { t: string; at: number; w: string };
let studioTokens: Array<{ said: string[]; written: string[] }> | undefined;
/**
 * Studio names with digits in one form on both sides (26 Nov 2026): the voice says "three four three Industries" and
 * Whisper writes "343 Industries" (tokens: "three hundred forty three"), or the words it heard. Both become the written
 * name's tokens, so a correct reading passes and a different figure ("353 Industries") is still a fault.
 */
export function studioNames(xs: Tok[]): Tok[] {
  studioTokens ??= STUDIO_SAID_BACK.map(([said, written]) => ({
    said: said.flatMap((w) => tokens(w)),
    written: written.split(" ").flatMap((w) => tokens(w)),
  }))
    .filter((r) => r.said.join(" ") !== r.written.join(" "))
    .sort((a, b) => b.said.length - a.said.length);
  const out: Tok[] = [];
  for (let k = 0; k < xs.length; k++) {
    const hit = studioTokens.find((r) =>
      r.said.every((t, j) => xs[k + j]?.t === t),
    );
    if (!hit) {
      out.push(xs[k]!);
      continue;
    }
    const first = xs[k]!;
    const last = xs[k + hit.said.length - 1]!;
    const w = xs
      .slice(k, k + hit.said.length)
      .map((x) => x.w)
      .filter((x, i, all) => all.indexOf(x) === i)
      .join(" ");
    // The last word keeps its own time ("Industries" when it was said), so the drift measure is not skewed.
    hit.written.forEach((t, j) =>
      out.push({ t, at: j === hit.written.length - 1 ? last.at : first.at, w }),
    );
    k += hit.said.length - 1;
  }
  return out;
}

/** Compares the script's words (with their timings) with what Whisper heard. Pure. */
export function checkNarration(
  meant: TimedWord[],
  allHeard: TimedWord[],
  maxDrift = 0.35,
  opts: LetterWatchOptions = {},
): NarrationCheck {
  const heard = heardSpeech(allHeard);
  const rawA: Tok[] = [];
  for (const w of joinLetters(meant))
    for (const t of tokens(w.text)) rawA.push({ t, at: w.start, w: w.text });
  const rawB: Tok[] = [];
  for (const w of joinLetters(joinFigures(heard)))
    for (const t of tokens(w.text)) rawB.push({ t, at: w.start, w: w.text });
  const A = studioNames(rawA);
  const B = studioNames(rawB);
  // "a hundred" is "one hundred": the voice said "100" as people do, and Whisper wrote "a" (it failed
  // a good narration and paid for a second voicing, QA notes 26 Oct 2026). Only before a scale word.
  for (const xs of [A, B])
    xs.forEach((x, k) => {
      if (x.t === "a" && SCALES.has(xs[k + 1]?.t ?? "")) x.t = "one";
    });
  const n = A.length,
    m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i]![j] =
        A[i]!.t === B[j]!.t
          ? L[i + 1]![j + 1]! + 1
          : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const issues: NarrationIssue[] = [];
  const pairs: Array<[number, number]> = [];
  let i = 0,
    j = 0;
  let miss: typeof A = [],
    extra: typeof B = [];
  const flush = () => {
    // "Ace Combat 04" heard as "Ace Combat 4": only the leading zero differs, and it was written as a zero, not a word.
    const leadZero = (x: Tok) => x.t === "zero" && /^[("“‘'[]*[0oO]\d/.test(x.w);
    if (
      (miss.length || extra.length) &&
      ![...miss, ...extra].every(leadZero) &&
      !benign(
        miss.map((x) => x.t),
        extra.map((x) => x.t),
        [...miss, ...extra].some((x) => /['’]s\b/.test(x.w)),
      )
    ) {
      const words = (xs: Array<{ w: string }>) =>
        xs
          .map((x) => x.w)
          .filter((w, k, all) => all.indexOf(w) === k)
          .join(" ");
      issues.push({
        at: (miss[0] ?? extra[0])!.at,
        meant: words(miss),
        heard: words(extra),
      });
    }
    miss = [];
    extra = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && A[i]!.t === B[j]!.t) {
      flush();
      pairs.push([A[i]!.at, B[j]!.at]);
      i++;
      j++;
    } else if (j >= m || (i < n && L[i + 1]![j]! >= L[i]![j + 1]!))
      miss.push(A[i++]!);
    else extra.push(B[j++]!);
  }
  flush();
  // Drift: the median offset per minute, and how far it wanders. A steady offset is Whisper's own habit.
  const medians: number[] = [];
  const end = pairs.length ? pairs[pairs.length - 1]![0] : 0;
  for (let t = 0; t <= end; t += 60) {
    const d = pairs
      .filter(([a]) => a >= t && a < t + 60)
      .map(([a, b]) => b - a)
      .sort((x, y) => x - y);
    if (d.length >= 20) medians.push(d[Math.floor(d.length / 2)]!);
  }
  const drift = medians.length
    ? Math.max(...medians) - Math.min(...medians)
    : 0;
  const real = dropShuffles(issues);
  return {
    heard: heard.map((w) => w.text).join(" "),
    letters: letterReadings(meant, heard, opts),
    ok: !real.some(countsAgainst) && drift <= maxDrift,
    issues: real,
    drift: Math.round(drift * 100) / 100,
    matched: n ? L[0]![0]! / n : 1,
    pauses: midSentencePauses(meant, heard),
  };
}

/**
 * Alignment shuffles that are not faults: the same word missed in one place and heard a moment later
 * ("million" either side of "$1 million"), and gaps made only of figure words, currency and digits
 * ("$1" against "dollars"). They failed the check on four Shorts in a week (QA notes, 26 Oct 2026),
 * each time paying for a second voicing of a narration that was fine.
 */
export function dropShuffles(issues: NarrationIssue[]): NarrationIssue[] {
  const toks = (s: string) => tokens(s);
  // Only scale and currency words: a changed figure ("four" against "five") is never forgiven.
  const UNITS = new Set([
    "million",
    "billion",
    "thousand",
    "dollars",
    "dollar",
    "cents",
    "pounds",
    "euros",
    "percent",
  ]);
  const unitOnly = (s: string) => toks(s).every((t) => UNITS.has(t));
  const gone = new Set<number>();
  issues.forEach((a, i) => {
    if (gone.has(i)) return;
    if (unitOnly(a.meant) && unitOnly(a.heard)) {
      gone.add(i);
      return;
    }
    // "$1" heard where the script said the amount in words and "dollars" went missing nearby.
    if (
      !a.meant &&
      /^\$\d[\d.,]*$/.test(a.heard.trim()) &&
      issues.some(
        (b) =>
          /dollars?/.test(b.meant) && !b.heard && Math.abs(b.at - a.at) <= 2,
      )
    ) {
      gone.add(i);
      return;
    }
    issues.forEach((b, j) => {
      if (j === i || gone.has(j) || gone.has(i)) return;
      const same =
        a.meant &&
        !a.heard &&
        !b.meant &&
        b.heard &&
        toks(a.meant).join(" ") === toks(b.heard).join(" ");
      if (same && Math.abs(a.at - b.at) <= 2) {
        gone.add(i);
        gone.add(j);
      }
    });
  });
  return issues.filter((_, i) => !gone.has(i));
}

/** This many words the script never had are worth a second listen; fewer is Whisper splitting a word. */
export const UNSCRIPTED_WORDS = 3;
/** heardAgain leaves the narration's last seconds alone: silence makes Whisper invent the same words every take. */
export const HEARD_AGAIN_TAIL = 4;
/** A lone figure in digits ("7.", "8."): Whisper's way of writing a breath or a cut-off syllable, not a word the voice added. */
const LONE_FIGURE = /^\d{1,2}[.,;:!?]*$/;
/** Words heard that the script never had, of a lone figure only (LONE_FIGURE). */
export const loneFigure = (x: Pick<NarrationIssue, "meant" | "heard">): boolean => !x.meant.trim() && LONE_FIGURE.test(x.heard.trim());
/** Fewer words than UNSCRIPTED_WORDS heard that the script never had: one Whisper doubled or tacked onto a name. */
const fewExtra = (x: Pick<NarrationIssue, "meant" | "heard">): boolean =>
  !x.meant.trim() && x.heard.split(/\s+/).flatMap(tokens).length < UNSCRIPTED_WORDS;
/**
 * Does this issue fail the narration (11 Dec 2026)? Not a word or two (a lone figure among them) the script never had that a
 * second listen to their own seconds did not hear again (relistenUnscripted): the Ace Combat ranking was voiced again whole
 * for "missions." heard twice where the voice said it once, "Zero." heard in the last 60 ms of "Ustio." and a "0" that was
 * the voice's "oh four". They stay in the issues for the record; they never cost a voicing, a take redone or a stop.
 */
export const countsAgainst = (x: NarrationIssue): boolean => !(x.unheard && fewExtra(x)) && !x.found;
/** Seconds either side of a word or two heard that the script never had, listened to again (relistenUnscripted). */
export const SHORT_RELISTEN_S = 2.5;
/** At most this many such words are listened to again in one check: each is a Whisper run of its own. */
export const SHORT_RELISTENS = 8;
/** This many words lost in a row (tokens) are listened to again in their own seconds (relistenUnscripted). */
export const LOST_RELISTEN_WORDS = 3;
/** Seconds either side of a lost line, listened to again: room for the script's clock to sit a little off the audio's. */
export const LOST_RELISTEN_S = 1.5;
/** At most this many lost lines are listened to again in one check: each is a Whisper run of its own. */
export const LOST_RELISTENS = 8;
/** A lost line longer than this is not listened to again: Whisper skipping a minute is not what this mends. */
export const LOST_RELISTEN_MAX_S = 60;

/** Lost lines this close (seconds) are one skip: the alignment pairs a "the" or an "is" inside it with one beside it. */
export const LOST_JOIN_S = 2;
/** Script words at least this far inside a clip's edges are compared with it: nearer, the cut may halve them. */
const CLIP_EDGE_S = 0.4;
const wordTokens = (s: string): string[] => s.split(/\s+/).filter(Boolean).flatMap(tokens);
/** Words lost: some meant, and fewer heard than meant. */
const lostWords = (x: Pick<NarrationIssue, "meant" | "heard">): boolean => {
  const m = wordTokens(x.meant);
  return m.length > 0 && wordTokens(x.heard).length < m.length;
};

/** Where in the script's words a lost-line issue starts and ends (lostRun), as indices. */
function lostSpan(meant: readonly TimedWord[], issue: Pick<NarrationIssue, "at" | "meant">): [number, number] | undefined {
  const words = new Set(issue.meant.split(/\s+/).filter(Boolean));
  const k = meant.findIndex((w) => Math.abs(w.start - issue.at) < 0.001 && words.has(w.text));
  if (k < 0) return undefined;
  let e = k;
  // A word with no tokens of its own (a dash) is never listed in an issue: walked over inside a line, never ended on.
  for (let j = k + 1; j < meant.length; j++) {
    if (words.has(meant[j]!.text)) e = j;
    else if (tokens(meant[j]!.text).length) break;
  }
  const have = new Set(meant.slice(k, e + 1).flatMap((w) => tokens(w.text)));
  return [...words].flatMap(tokens).every((t) => have.has(t)) ? [k, e] : undefined;
}

/**
 * The script's own words a lost-line issue stands for, in order (pure): from the word at the issue's time, on while each
 * word is one of the issue's (the issue lists each word once, so a word said twice in the line is walked over too, and so
 * is a word with no tokens of its own, a dash).
 * Undefined when that does not cover every token the issue lost (letters or a studio name the check joined), so a line
 * is never cleared on a part of it.
 */
export function lostRun(meant: readonly TimedWord[], issue: Pick<NarrationIssue, "at" | "meant">): TimedWord[] | undefined {
  const s = lostSpan(meant, issue);
  return s && meant.slice(s[0], s[1] + 1);
}
/** Words Whisper writes where nobody spoke (its training's sign-offs), never evidence of the voice's own slip. */
const INVENTED = new Set("thank thanks watching subscribe subtitles subtitle captions amara".split(" "));
/** A word that may confirm a slip heard again: four letters or more, never one Whisper invents, a laugh or a hum. */
const confirmable = (t: string): boolean => t.length >= 4 && !INVENTED.has(t) && !/^(h+a+)+h*$|^h+m+$|^u+[hm]+$/.test(t);

/**
 * Faults heard again at the same place in the next take, marked confirmed (4 Dec 2026: the Iron Man disc Short went out
 * with "collect" spoken before "Disc collectors" in both takes, once as "Disc" heard as "collect. This", once as an
 * extra "collect."; one word was too short for the relisten above). An extra word (nothing meant there) of four letters
 * or more, heard in the previous take's fault within `windowS` seconds, is the voice's own. A word heard in place of
 * one meant never is: Whisper mishears the same name the same way every take. Nor is anything in the last
 * HEARD_AGAIN_TAIL seconds, or a word Whisper is known to invent or a laugh it writes down ("Thank you.", "Haha."): those
 * come back in the same place every take of the same script. Pure.
 */
export function heardAgain(
  now: readonly NarrationIssue[],
  before: readonly NarrationIssue[],
  /** The narration's length in seconds. */
  seconds: number,
  windowS = 2.5,
): NarrationIssue[] {
  const extra = (x: NarrationIssue) => {
    const meant = new Set(x.meant.split(/\s+/).flatMap(tokens));
    return x.heard
      .split(/\s+/)
      .flatMap(tokens)
      .filter((t) => !meant.has(t) && confirmable(t));
  };
  return now.map((x) => {
    // A word a second listen to this very audio did not hear is not confirmed by an echo from the voicing before.
    if (x.confirmed || x.unheard || x.meant.trim() || LONE_FIGURE.test(x.heard.trim()) || x.at >= seconds - HEARD_AGAIN_TAIL) return x;
    const mine = extra(x);
    const again = mine.length > 0 && before.some((b) => Math.abs(b.at - x.at) <= windowS && extra(b).some((t) => mine.includes(t)));
    return again ? { ...x, confirmed: true } : x;
  });
}
/** No voice speaks faster: a line with less audio left than this needs was never said. */
export const MAX_WORDS_PER_SECOND = 7;

/**
 * A second listen to every line heard that the script never had (3 Dec 2026). At the end of a file Whisper writes words
 * that are not there ("Thank you for watching.", "The bad news is that the Devices of", both on the Gran Turismo 5
 * Short, whose narration was clean): that cost a second voicing and a false alert. A line with no audio left to hold it
 * goes, and so does one at the end its own few seconds do not repeat. Earlier in the file a line is never dropped, and
 * one heard again is marked confirmed. At the end it is not: silence makes Whisper invent the same words twice. A listen
 * that fails, or hears nothing at all, leaves the issue as it was.
 *
 * Words lost are listened to again too (11 Dec 2026, the Ace Combat ranking: the whole file's listen skipped a stretch and
 * called "problem that held Ace Combat 7 Skies Unknown at fourth? 5 is the fix for" lost at 7:47, and two whole lines at
 * 5:04 and 6:30 in a redo round; five seconds of the same audio heard every word). A run of LOST_RELISTEN_WORDS or more
 * (with any lost straight after it, LOST_JOIN_S apart: one skip the alignment split) gets a clip of its own, compared with
 * every script word inside it. Every word of the line heard, the issues are marked found and fail nothing (countsAgainst).
 * One still missing, as at a take's end cut off ("21 missions."), they stay as they were.
 */
export async function relistenUnscripted(
  check: NarrationCheck,
  seconds: number,
  /** What is heard between two times of the same narration, timed from `from`. */
  hear: (from: number, to: number) => Promise<TimedWord[]>,
  maxDrift = 0.35,
  /** The script's words with their timings: with them, a word or two the script never had is listened to again too. */
  meant?: readonly TimedWord[],
): Promise<NarrationCheck> {
  const issues: NarrationIssue[] = [];
  let shortListens = 0;
  let lostListens = 0;
  const all = check.issues;
  for (let i = 0; i < all.length; i++) {
    const issue = all[i]!;
    const said = issue.heard.split(/\s+/).flatMap(tokens);
    // Words lost, with the script's own words to hand: this issue and the lost ones straight after it, LOST_JOIN_S or less
    // apart, are one skip (the alignment splits one, "... 5 is" and "fix for the"), listened to again once if together
    // they lost LOST_RELISTEN_WORDS or more.
    const span = meant?.length && lostListens < LOST_RELISTENS && lostWords(issue) ? lostSpan(meant, issue) : undefined;
    if (meant && span) {
      const [k] = span;
      let e = span[1];
      let j = i;
      let count = wordTokens(issue.meant).length;
      const endOf = (w: TimedWord) => w.end ?? w.start + 0.5;
      while (j + 1 < all.length && lostWords(all[j + 1]!)) {
        const next = lostSpan(meant, all[j + 1]!);
        if (!next || next[0] <= e || meant[next[0]]!.start - endOf(meant[e]!) > LOST_JOIN_S) break;
        j++;
        e = next[1];
        count += wordTokens(all[j]!.meant).length;
      }
      const start = meant[k]!.start;
      const end = endOf(meant[e]!);
      if (count >= LOST_RELISTEN_WORDS && end - start <= LOST_RELISTEN_MAX_S) {
        lostListens++;
        const from = Math.max(0, start - LOST_RELISTEN_S);
        const to = Math.min(seconds, end + LOST_RELISTEN_S);
        let heard = false;
        try {
          const again = (await hear(from, to)).map((w) => ({ ...w, start: w.start + from, ...(w.end !== undefined ? { end: w.end + from } : {}) }));
          // Every script word inside the clip, the lost ones and those either side, against what the clip heard: the
          // padding is the script's too, never an extra a lost word could pass for. A word of the line not heard, or said
          // only a moment away from its place, leaves the issues standing; one either side that the clip's own edges
          // dropped does not (11 Dec 2026, on the Ace Combat audio: "Ace Combat" at the clip's very end).
          const at: number[] = [];
          const inside = meant.filter((w, x) => ((x >= k && x <= e) || (w.start >= from + CLIP_EDGE_S && (w.end ?? w.start) <= to - CLIP_EDGE_S)) && at.push(x) > 0);
          const touches = (x: NarrationIssue) => {
            const r = lostSpan(inside, x);
            return !r || (at[r[1]]! >= k && at[r[0]]! <= e);
          };
          // In the file's last seconds Whisper writes a word over the quiet that would pass for one cut off: there, every
          // word of the line must be heard as written, in order.
          const tail = end >= seconds - HEARD_AGAIN_TAIL;
          const clipTokens = again.flatMap((w) => tokens(w.text));
          let c = 0;
          const inOrder = meant.slice(k, e + 1).flatMap((w) => tokens(w.text)).every((t) => (c = clipTokens.indexOf(t, c) + 1) > 0);
          heard = again.length > 0 && (!tail || inOrder) && !checkNarration(inside, again, Infinity).issues.some((x) => x.meant.trim() && touches(x));
        } catch {
          heard = false;
        }
        for (const x of all.slice(i, j + 1)) issues.push(heard ? { ...x, found: true } : x);
        i = j;
        continue;
      }
    }
    // A word or two the script never had (11 Dec 2026, the Ace Combat ranking: Whisper heard "missions." twice where the
    // voice said it once, the second over silence, and "Zero." in the last 60 ms of "Ustio."; a second listen to the same
    // seconds heard neither): its own five seconds are heard again and checked against the script's words there. Not heard
    // again, it is marked unheard and fails nothing (countsAgainst). Heard again, it still fails the check, but is confirmed
    // (a stop, not a retry: src/pipeline.ts) only as heardAgain would: never a lone figure, a word under four letters, one
    // Whisper invents, a laugh, or anything in the last HEARD_AGAIN_TAIL seconds, where silence says the same words twice.
    if (!issue.meant && said.length && said.length < UNSCRIPTED_WORDS && meant?.length && shortListens < SHORT_RELISTENS) {
      shortListens++;
      const from = Math.max(0, issue.at - SHORT_RELISTEN_S);
      const to = Math.min(seconds, issue.at + SHORT_RELISTEN_S);
      try {
        const again = (await hear(from, to)).map((w) => ({ ...w, start: w.start + from, ...(w.end !== undefined ? { end: w.end + from } : {}) }));
        if (!again.length) {
          issues.push(issue);
          continue;
        }
        // A second wider than the clip: the script's clock may sit a little off the audio's, and a script word too many
        // only makes a miss, which never counts as heard again below.
        const slice = meant.filter((w) => w.start >= from - 1 && w.start < to + 1);
        const mine = new Set(said);
        // The window's own edges cut words in half: only an added word near the issue's own place counts.
        const echoed = checkNarration(slice, again, Infinity).issues.some(
          (x) => Math.abs(x.at - issue.at) <= 1.5 && x.heard.split(/\s+/).flatMap(tokens).some((t) => mine.has(t) && !x.meant.split(/\s+/).flatMap(tokens).includes(t)),
        );
        const sure = !loneFigure(issue) && issue.at < seconds - HEARD_AGAIN_TAIL && said.some(confirmable);
        issues.push(!echoed ? { ...issue, unheard: true } : sure ? { ...issue, confirmed: true } : issue);
      } catch {
        issues.push(issue);
      }
      continue;
    }
    if (issue.meant || said.length < UNSCRIPTED_WORDS) {
      issues.push(issue);
      continue;
    }
    if (said.length > Math.max(0, seconds - issue.at) * MAX_WORDS_PER_SECOND) continue;
    try {
      const again = (
        await hear(
          Math.max(0, issue.at - 1),
          Math.min(seconds, issue.at + said.length * 0.6 + 1.5),
        )
      ).flatMap((w) => tokens(w.text));
      // In order, so the script's own "the" and "of" around it do not make up the line.
      if (!again.length) {
        issues.push(issue);
        continue;
      }
      let at = 0;
      let same = 0;
      for (const t of said) {
        const k = again.indexOf(t, at);
        if (k < 0) continue;
        same++;
        at = k + 1;
      }
      const repeated = same >= said.length * 0.6;
      const tail = issue.at + said.length * 0.5 + 1 >= seconds;
      if (!tail) issues.push(repeated ? { ...issue, confirmed: true } : { ...issue, unheard: true });
      else if (repeated) issues.push(issue);
    } catch {
      issues.push(issue);
    }
  }
  return { ...check, issues, ok: !issues.some(countsAgainst) && check.drift <= maxDrift };
}

/**
 * The faults a long video must not go out with, once every mend is spent (pure): words the voice lost, in the same place
 * in this check and the one before (`before`, src/narratorwait.ts earlierFaults), and words it added that were heard
 * again (confirmed). Whisper hears a name the same wrong way every time, so a word heard as other words, as many or
 * more, is a note, not a stop; fewer words heard than meant ("21 missions." as nothing, "YF-22. Famitsu," as
 * "F -A -Mitsu,": the Ace Combat ranking, 11 Dec 2026, every take) is the voice's. Never counted: added words a second
 * listen did not hear again (unheard), and a lone figure heard where the script had nothing ("7.", "8."), which is
 * Whisper writing a breath or a cut-off syllable as a digit, and words lost that a second listen heard as written (found).
 */
export function wordFaults(
  issues: readonly NarrationIssue[],
  before: ReadonlyArray<Pick<NarrationIssue, "at" | "meant">>,
  windowS = 2.5,
): NarrationIssue[] {
  const toks = (s: string) => s.split(/\s+/).filter(Boolean).flatMap(tokens);
  // A whole re-voice shifts every take after the first by its own small differences: the window grows down the file.
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(windowS, 0.03 * Math.max(a, b));
  return issues.filter((x) => {
    if (!countsAgainst(x)) return false;
    if (!x.meant.trim()) return Boolean(x.confirmed) && !LONE_FIGURE.test(x.heard.trim());
    const meant = toks(x.meant);
    if (toks(x.heard).length >= meant.length) return false;
    // The same words lost, or one loss inside the other ("YF-22." then "YF-22. Famitsu,"); words like "the" never match alone.
    const inside = (a: string[], b: string[]) => a.some((t) => !FILLER.has(t)) && a.every((t) => b.includes(t));
    return before.some((b) => {
      const was = toks(b.meant);
      return near(b.at, x.at) && (inside(was, meant) || inside(meant, was));
    });
  });
}

/** The issues that count first, then those a second listen cleared (for logs and events that keep only the first few). */
export function faultsFirst(issues: readonly NarrationIssue[]): NarrationIssue[] {
  return [...issues.filter(countsAgainst), ...issues.filter((x) => !countsAgainst(x))];
}

/** One line for logs and Discord: the faults that count only (the alert digest reads each part as a fault). */
export function narrationSummary(c: NarrationCheck): string {
  const mmss = (s: number) =>
    `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const parts = c.issues
    .filter(countsAgainst)
    .slice(0, 6)
    .map(
      (x) =>
        `${mmss(x.at)} "${x.meant || "(nothing)"}" came out as "${x.heard || "(nothing)"}"`,
    );
  if (c.drift > 0.35) parts.push(`timings drift ${c.drift.toFixed(2)} s`);
  return parts.join("; ");
}
