// The render plan for a long-form 16:9 video. Simpler than the Short's: each
// entry of a ranking owns a run of shots that alternate its trailer moments
// with its art on slow moves; the intro uses the topic's own art and the
// outro returns to the winner. Pure, so the same inputs always plan the same.

import type { Segment } from "./timeline.ts";
import type { MovePreset } from "./motion.ts";
import { speakable } from "../voice/speakable.ts";
import { bookendEcho, rhythmBursts, shotCap, twoSpeedCap } from "./structure.ts";
import {
  FILLER_MIN_FRAMES,
  fillerMaxFrames,
  fillerSettle,
  shotWords,
  type KineticFillerData,
  type MomentFiller,
} from "./fillerplan.ts";
import { capSamePicture, type PictureCapMedia } from "./picturecap.ts";
import { capPool, pictureKey, type StillCapNotes } from "./stillcap.ts";
import { wordTimes } from "./components/kinetic/words.ts";

export const LONG_FPS = 30;
export const LONG_WIDTH = 1920;
export const LONG_HEIGHT = 1080;
export const LONG_TAIL_SECONDS = 6; // end card after the last word
const STILL_SHOT = 180; // 6 s on a still
const MIN_SHOT = 60; // never a still under 2 s
const MIN_CLIP_SHOT = 39; // footage may cut faster: 1.3 s
const MAX_STILL_SHOT = 240; // 8 s at most on one still
const ACCENT_STILL_SHOT = 75; // LONG_MOVING_FIRST: 2.5 s on a still while footage is left

export interface LongImage {
  kind: string;
  aspect: number;
  beatIndex?: number;
  moment?: number; // the sentence of the entry it was picked for
  /** Its path in the episode folder: a picture the sentence top-up fetched (under fill/) may be a real-world one. */
  file?: string;
  /** Where it came from: two copies of one source are one picture to the cap (./stillcap.ts pictureKey). */
  sourceUrl?: string;
  /** The character it shows (LONG_NAMED_ART): it opens the sentence that names them, before that sentence's footage. */
  named?: string;
}

/** Official game art: any line about its game may show it. */
const GAME_ART = new Set(["screenshot", "hero", "header", "capsule"]);

/**
 * A picture of the real world (a Commons photo, a person's portrait, a concept sketch, or anything else the
 * sentence top-up fetched that is not official game art). It shows one particular building, street or person,
 * so it belongs only to the sentence it was picked for: 31 Oct 2026, the owner on the Vice City documentary,
 * "what's with the constant repeated random property photos" (the same scaffolded apartment block and Dundee
 * shopping centre came back as filler under unrelated lines).
 */
export function realWorldImage(img: { kind: string; file?: string }): boolean {
  if (img.kind === "photo" || img.kind === "portrait" || img.kind === "sketch")
    return true;
  return !GAME_ART.has(img.kind) && /(^|[\\/])fill[\\/]/.test(img.file ?? "");
}

/**
 * Whether a real-world picture pinned to sentence `pinned` may be on screen during sentence `now`: on its own
 * sentence, or running on into the next as fillerFor allows. One pinned to nothing is never shown.
 */
export function realWorldMayFill(
  pinned: number | undefined,
  now: number,
): boolean {
  return pinned !== undefined && fillerFor(pinned, now);
}

export interface LongClip {
  durationSeconds: number;
  beatIndex?: number;
  role?: "hook";
  moment?: number;
  cutsceneMatch?: { targetKey?: string; how: "chapter" | "caption" | "scene upload" | "spread" | "index" };
  /** Licensed stock, not the game: never on a chapter's card or a line naming a real person, never to fill a gap. */
  stock?: boolean;
  /** VERSUS_LONG (src/versus.ts): footage of the old game; it plays only on the old game's lines (oldLines). */
  old?: boolean;
  /** Where in its source video the clip was cut (seconds), when known: two clips overlapping there are one moment. */
  span?: { source: string; from: number; to: number };
}

/**
 * For each clip, the other clips cut from the same stretch of the same source video: once one plays, they are
 * spent too, so a chapter never shows one moment twice (owner, 31 Oct 2026: no clip segment repeated within a
 * chapter). Clips without a span overlap nothing.
 */
export function overlappingClips(clips: Array<Pick<LongClip, "span">>): number[][] {
  return clips.map((a, i) =>
    a.span
      ? clips.flatMap((b, j) =>
          j !== i &&
          b.span &&
          b.span.source === a.span!.source &&
          b.span.from < a.span!.to - 0.05 &&
          a.span!.from < b.span.to - 0.05
            ? [j]
            : [],
        )
      : [],
  );
}

/** One sentence of a ranking entry on the timeline (seconds). */
export interface MomentWindow {
  entry: number;
  /** The segment (paragraph) the sentence is in: a documentary chapter has many. */
  segment: number;
  /** The sentence's index across its whole entry, matching the entry's shot list. */
  moment: number;
  start: number;
  end: number;
  /** When the narrator says the thing the sentence is about (its figure, name or subject); `start` when unknown. */
  at: number;
}

/** What a sentence lands on screen, as the editor's shot list describes it. */
export interface MomentKeySource {
  show?: string;
  graphic?: {
    kind: string;
    primary: string;
    secondary: string;
    items?: string[];
  };
  emphasis?: string;
  person?: string;
}

/**
 * The phrases a sentence's on-screen moment refers to, most specific first: its graphic's figure
 * (or list items, or compare labels), its kinetic caption, the person it is about, then the
 * proper names in what the picture shows ("Tommy Vercetti", "Vice City").
 */
export function momentKeys(m: MomentKeySource): string[] {
  const keys: string[] = [];
  const g = m.graphic;
  if (g && usefulGraphic(g)) {
    if (g.kind === "list") keys.push(...(g.items ?? []));
    // A quote lands with the sentence it belongs to; a timeline on its first year.
    else if (g.kind === "quote") {
    } else if (g.kind === "timeline")
      keys.push(
        ...(g.items ?? []).map((x) => x.split(":")[0]!.trim()).slice(0, 1),
      );
    // Named things land on their first name: an outlet, a person, a game, a date.
    else if (
      [
        "reviews",
        "people",
        "versus",
        "delay",
        "map",
        "bars",
        "share",
        "specs",
        "lineage",
      ].includes(g.kind)
    )
      keys.push(
        ...(g.items ?? []).map((x) => x.split(":")[0]!.trim()).slice(0, 1),
      );
    else if (g.kind === "span") keys.push(...(g.items ?? []).slice(0, 1));
    else if (g.kind === "source") {
    } else if (g.kind === "compare")
      keys.push(...(g.items ?? []).map((x) => x.split(":")[0]!.trim()));
    else keys.push(g.primary);
  }
  if (m.emphasis && usefulEmphasis(m.emphasis)) keys.push(m.emphasis);
  if (m.person) keys.push(m.person);
  for (const name of (m.show ?? "").match(
    /\b[A-Z0-9][\w'’]*(?:\s+(?:of|the|[A-Z0-9][\w'’]*))*/g,
  ) ?? [])
    if (!/^(The|A|An|This|That|It|His|Her|Their)$/.test(name)) keys.push(name);
  return keys.filter((k) => k.trim());
}

const ANCHOR_STOP = new Set([
  "the",
  "a",
  "an",
  "of",
  "and",
  "to",
  "in",
  "on",
  "for",
  "with",
  "its",
  "it",
  "is",
  "was",
  "that",
  "this",
  "his",
  "her",
  "their",
  "at",
  "by",
  "as",
  "from",
]);
// "gig", "gigs" and "gigabytes" are one word to an anchor (the voice shortens a repeated unit, speakUnits).
const UNIT_SAME: Record<string, string> = {
  gig: "gigabytes",
  gigs: "gigabytes",
  gigabyte: "gigabytes",
  meg: "megabytes",
  megs: "megabytes",
  megabyte: "megabytes",
  pollish: "polish",
};
const anchorToken = (t: string) => {
  const k = t.toLowerCase().replace(/[^a-z0-9]/g, "");
  return UNIT_SAME[k] ?? k;
};

/**
 * The time a key is spoken within words[from, to): where its first two telling words come in a
 * row, else where its longest one does. Keys are put through speakable() first, so "$59.99" finds
 * "fifty-nine dollars ninety-nine" and "GTA V" finds "GTA 5".
 */
export function keyTime(
  words: Array<{ text?: string; start: number }>,
  from: number,
  to: number,
  key: string,
): number | undefined {
  const all = speakable(key).split(/\s+/).map(anchorToken).filter(Boolean);
  const telling = all.filter((t) => !ANCHOR_STOP.has(t));
  const toks = telling.length ? telling : all;
  if (!toks.length) return undefined;
  const at = (k: number) => anchorToken(words[k]?.text ?? "");
  if (toks.length >= 2)
    for (let k = from; k < to - 1; k++) {
      if (at(k) !== toks[0]) continue;
      // Allow one small word between them ("Grand Theft Auto": "grand", "theft").
      if (
        at(k + 1) === toks[1] ||
        (ANCHOR_STOP.has(at(k + 1)) && at(k + 2) === toks[1])
      )
        return words[k]!.start;
    }
  const longest = [...toks].sort((a, b) => b.length - a.length)[0]!;
  if (longest.length < 3 && toks.length > 1) return undefined;
  for (let k = from; k < to; k++)
    if (at(k) === longest || (toks.length === 1 && at(k) === toks[0]))
      return words[k]!.start;
  return undefined;
}

/** Sentences as the script splits them (kept here so the renderer needs no editorial code). */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘])/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Where each sentence of each ranking entry starts and ends, from the voice's
 * word timings: sentence k begins at the word that follows the previous
 * sentences' words. counts[e] is the number of moments entry e has.
 */
export function momentWindows(
  segments: Segment[],
  words: Array<{ start: number; end: number; text?: string }>,
  counts: number[],
  keys?: string[][][],
): MomentWindow[] {
  const out: MomentWindow[] = [];
  // A documentary chapter spans several paragraphs: its shot list runs on across them.
  const offset = new Map<number, number>();
  for (const [i, seg] of segments.entries()) {
    if (seg.kind !== "beat") continue;
    const e = entryOf(segments, i);
    const before = e === undefined ? 0 : (offset.get(e) ?? 0);
    const n = e === undefined ? 0 : Math.max(0, (counts[e] ?? 0) - before);
    const sentences = splitSentences(seg.text);
    if (e !== undefined) offset.set(e, before + sentences.length);
    if (!n || e === undefined) continue;
    const segEnd = i === segments.length - 1 ? seg.end : segments[i + 1]!.start;
    const ws = words.filter(
      (w) => w.start >= seg.start - 0.05 && w.start < segEnd,
    );
    const lens = sentences.map((x) => x.split(/\s+/).filter(Boolean).length);
    const k = Math.min(n, lens.length || 1);
    const starts: number[] = [];
    let idx = 0;
    for (let j = 0; j < k; j++) {
      starts.push(j === 0 ? seg.start : (ws[idx]?.start ?? seg.start));
      idx += lens[j] ?? 0;
    }
    for (let j = 0; j < k; j++) {
      const start = starts[j]!;
      const end = j === k - 1 ? segEnd : starts[j + 1]!;
      // A paragraph's first sentence stays anchored to its start (the entry's opens on its rank card).
      let at = start;
      const m = before + j;
      if (j > 0 && keys?.[e]?.[m]?.length) {
        const lo = words.indexOf(
          ws[lens.slice(0, j).reduce((a, b) => a + b, 0)] ?? words[0]!,
        );
        const hi = Math.max(lo, lo + (lens[j] ?? 0));
        for (const key of keys[e]![m]!) {
          const t = keyTime(words, Math.max(0, lo), hi, key);
          if (t !== undefined) {
            // Within the first half second it is the sentence's opening anyway.
            at = t - start < 0.5 ? start : t;
            break;
          }
        }
      }
      out.push({ entry: e, segment: i, moment: m, start, end, at });
    }
  }
  return out;
}

export interface LongPlanInput {
  segments: Segment[];
  words: Array<{ text: string; start: number; end: number }>;
  durationSeconds: number; // includes the tail
  images: LongImage[];
  clips: LongClip[];
  /**
   * LONG_SAME_PICTURE_MAX_SECONDS (./picturecap.ts): no one still for more than this in any minute. Unset or 0: the
   * plan as it was.
   */
  samePictureMaxSeconds?: number;
  /** LONG_STILL_XFADE_FRAMES, a test dial: how long a still dissolves in, in frames. Unset: the composition's own 9. */
  stillXfadeFrames?: number;
  variant: number;
  /** Moments per ranking entry: when given, each sentence gets its own matched picture. */
  momentCounts?: number[];
  /** Use sentence-bound evidence and illustrations. An unmatched sentence has a neutral plate. */
  strictMomentVisuals?: boolean;
  /**
   * With strictMomentVisuals, what comes before that plate: the chapter's own loose footage, then a still once more. Set
   * on the plan that is rendered, not on the one that measures which chapters are short of pictures (planGaps).
   */
  lastResort?: boolean;
  /** Per entry, per sentence: what it lands on screen (momentKeys), so its picture arrives on that word. */
  momentKeys?: string[][][];
  /** The entry whose media plays behind the outro (the weekly recap's "our read" story). */
  takeEntry?: number;
  /** Per entry, per sentence: what its shot shows and who it names, so the cold open can preview them. */
  momentShows?: string[][];
  /**
   * Real-world pictures (realWorldImage) only on their own sentence, never as filler; unpinned ones not at all
   * (REAL_PHOTOS_PINNED_ONLY, default on). Applies only to a plan with shot lists (momentCounts): a video
   * without them has no sentence to pin a photo to and keeps its photos in the rotation.
   */
  realPinnedOnly?: boolean;
  /** A documentary's cut rhythm (src/render/structure.ts shotCap): tighter opening minutes, bursts later. */
  rhythm?: boolean;
  /** With the rhythm, a burst of quicker cuts inside every ranking entry (src/render/structure.ts entryBursts). */
  entryPace?: boolean;
  /**
   * LONG_OPENING_CONTRACT=fix (src/render/structure.ts twoSpeedCap): the first two minutes cut about twice as fast as
   * the body, no still over 3 s and no footage over 4 s there. The body's pace is untouched. Off: the plan as it was.
   */
  twoSpeed?: boolean;
  /** A documentary's bookend ending (src/render/structure.ts bookendEcho): the last shot is the cold open's first. */
  bookend?: boolean;
  /** Frames of the signature opening card, which the bookend's source picture comes after. */
  coldOpenFrames?: number;
  /**
   * Per entry, per sentence: its filler visual (src/assets/fillers.ts), when it has one. The sentence then
   * opens on a filler shot from its first word, up to FILLER_MAX_SECONDS (a reconstruction: what its clip
   * can fill), and its chapter's pictures carry any time left. Muted ones are left out by the caller.
   */
  momentFillers?: Array<Array<MomentFiller | undefined>>;
  /**
   * Footage first (FOOTAGE_FIRST): a chapter with no pictures doesn't loop its own clips while there is anything
   * else to show. Out of everything it shows the plate, or a replay in a film about one game (sameGame); a video with too much plate stops before its render (FFXIV, 4 Nov 2026: 57% of the film).
   */
  noRepeats?: boolean;
  /**
   * Per entry, the group of entries about one game (a story documentary's chapters): a chapter out of its own
   * media shows the group's game footage and art before anything repeats. A franchise's chapters are different
   * games and stay apart (GTA V's art under GTA Advance): no entry for them here.
   */
  sameGame?: Array<number | undefined>;
  /**
   * Per entry, per sentence: a stock shot would pass for the real thing here, so it never plays (a line naming a
   * real person: a stock man at a desk under "Yoshida chooses a rebuild" reads as Yoshida). A chapter's first
   * sentence, which carries its title card, counts whenever this is given.
   */
  noStockOn?: boolean[][];
  /**
   * LONG_MOVING_FIRST (owner, 12 Nov 2026: long videos "nearly all moving footage from start to finish"): where the
   * plan would reach for a still, any unplayed clip of the chapter that is free to fill comes first (loose footage, a
   * clip of a sentence gone by, the same game's unseen footage from its other chapters), the cold open plays its
   * footage before its art, and a still shown while the chapter still has unplayed footage stays up `accentStillFrames`
   * at most: stills and graphics become brief accents. Off: the plan as it was.
   */
  movingFirst?: boolean;
  /** LONG_ACCENT_STILL_SECONDS in frames: the longest a still holds while footage is left (movingFirst only). */
  accentStillFrames?: number;
  /**
   * LONG_STILL_MAX_SHOWS (./stillcap.ts): no one picture (every copy of it counted together) on screen more than this
   * many times. Past it: the chapter's unplayed footage, then one more showing on the depth camera of a picture off
   * screen for a minute, and only then a repeat, counted in the plan's notes. Unset or 0: the plan as it was.
   */
  stillMaxShows?: number;
  /**
   * LONG_MIN_MOVING_SHARE: above 0, a chapter plays its unplayed footage before any still, as movingFirst does (its
   * gather asked the trailers for that share of the chapter). Unset or 0: movingFirst alone decides.
   */
  minMovingShare?: number;
  /**
   * LONG_CLIP_REMAINDERS (13 Nov 2026): a clip used for a shorter slot is not spent. Its unseen remainder (at least
   * REMAINDER_MIN_FRAMES) stays free for a later shot, which starts where the first stopped (LongMedia.from), after
   * every unplayed clip and never straight after itself. Off: one shot spends a clip, as before.
   */
  clipRemainders?: boolean;
  /**
   * A film about one game (a retrospective; with movingFirst only): its opening and closing, which have little
   * footage of their own, may play the film's game footage from any chapter (unplayed footage matched to no line
   * first, in the closing any unplayed clip, then remainders) before a still.
   */
  oneGame?: boolean;
  /**
   * VERSUS_LONG (src/versus.ts): per chapter, per sentence, whether the line is about the old game. Given, a clip
   * fills only lines of its own game (LongClip.old against this), in every fill and replay path, so a GTA 6 line never
   * plays GTA 5 footage and an old line never runs on into GTA 6 footage. Absent: no game barrier, as before.
   */
  oldLines?: boolean[][];
}

const PREVIEW_STOP = new Set(
  "that this with from were what when then they them their there into over after about would could which while have been only just more most first years year game games".split(
    " ",
  ),
);
const previewWords = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !PREVIEW_STOP.has(w)),
  );

/**
 * The matched shot of the chapter sentence a cold-open sentence previews: the most shared words, at least
 * two, or one telling one (a year, or a name of six letters or more). Each chapter sentence is used once.
 */
export function previewShot(
  sentence: string,
  shows: string[][],
  taken: Set<string>,
  images: Array<{
    beatIndex?: number;
    moment?: number;
    kind?: string;
    file?: string;
  }>,
  clips: Array<{ beatIndex?: number; moment?: number; cutsceneMatch?: { targetKey?: string } }>,
  clipUsed: boolean[],
  /** LONG_STILL_MAX_SHOWS: a picture the cap has spent is not previewed (unset: any picture). */
  imageOk: (k: number) => boolean = () => true,
  /** A ranking's outro ("Play something good this week" put Borderlands 2 behind another game's win, 3 Dec 2026): a match needs a year or a name, capitalised and not for opening a sentence. */
  namesOnly = false,
): LongMedia | undefined {
  const mine = previewWords(sentence);
  if (!mine.size) return undefined;
  const named = new Set(
    [...sentence.matchAll(/(?<=[A-Za-z0-9,;:'’"”)] +["“'‘(]?)[A-Z][A-Za-z0-9]+/g)].map((m) => m[0].toLowerCase()),
  );
  let best: { e: number; k: number; score: number } | undefined;
  for (const [e, list] of shows.entries())
    for (const [k, show] of list.entries()) {
      if (taken.has(`${e}:${k}`)) continue;
      const shared = [...previewWords(show)].filter((w) => mine.has(w));
      const telling = shared.some((w) => /^\d{4}$/.test(w) || (namesOnly ? named.has(w) : w.length >= 6));
      const score = shared.length + (telling ? 0.5 : 0);
      // Two everyday words are no match either: "your group chat" kept Borderlands 2 in the sign-off (3 Dec 2026).
      if (((!namesOnly && shared.length >= 2) || telling) && score > (best?.score ?? 0))
        best = { e, k, score };
    }
  if (!best) return undefined;
  // The matched sentence's own shot, else the nearest pinned one within two sentences of it (the same story
  // beat): a cold-open line restating a fact that carries only a graphic in its chapter still shows its moment.
  for (const d of [0, -1, 1, -2, 2]) {
    const k = best.k + d;
    if (k < 0 || (d !== 0 && taken.has(`${best.e}:${k}`))) continue;
    const clip = clips.findIndex(
      (c, n) => c.beatIndex === best!.e && c.moment === k && !clipUsed[n] && !c.cutsceneMatch?.targetKey,
    );
    // A neighbour's photo is of its own person or place; only game footage and art carry over.
    const image = images.findIndex(
      (m, n) =>
        m.beatIndex === best!.e &&
        m.moment === k &&
        imageOk(n) &&
        (d === 0 || !realWorldImage({ kind: m.kind ?? "", file: m.file })),
    );
    if (clip < 0 && image < 0) continue;
    taken.add(`${best.e}:${k}`);
    return clip >= 0
      ? { type: "clip", index: clip }
      : { type: "image", index: image };
  }
  return undefined;
}

/**
 * Whether media picked for sentence `pinned` (undefined: picked for none) may fill sentence `now`: unpinned
 * media, the sentence's own, or the one just gone (it usually shows the same thing), never another sentence's.
 */
export function fillerFor(pinned: number | undefined, now: number): boolean {
  return pinned === undefined || pinned === now || pinned === now - 1;
}

/**
 * What a shot shows. A "filler" is a sentence's filler visual (./fillerplan.ts): `index` is the sentence's
 * moment and `entry` its chapter, so the composition draws props.moments[entry][index].filler.
 */
export type LongMedia = {
  type: "image" | "clip" | "plate" | "filler";
  index: number;
  entry?: number;
  /**
   * LONG_CLIP_REMAINDERS: frames into the clip where this shot starts (its unseen remainder after an earlier shot
   * played its first part). Unset: the clip's start.
   */
  from?: number;
};

/** LONG_CLIP_REMAINDERS: the shortest remainder of a clip worth keeping for a later shot (2 s). */
export const REMAINDER_MIN_FRAMES = 60;

export interface LongShot {
  start: number; // frame
  end: number; // exclusive
  segment: number;
  media: LongMedia;
  move: MovePreset;
  /** A filler shot: the frame (from the shot's start) by which it is fully drawn, where checks look. */
  settle?: number;
  /** A still's dissolve in frames, when a test sets one (LONG_STILL_XFADE_FRAMES). */
  xfade?: number;
}

export interface LongPlan {
  version: 1;
  fps: number;
  totalFrames: number;
  tailFrames: number;
  shots: LongShot[];
  /** LONG_STILL_MAX_SHOWS: showings past the cap (on the depth camera, and beyond it). Absent with the cap off. */
  notes?: StillCapNotes;
}

const toFrame = (s: number) => Math.round(s * LONG_FPS);
const MOVES: MovePreset[] = ["pushIn", "pullBack", "pushPan", "driftDown"];

/**
 * Which entry a segment belongs to: beats count up from zero; the take belongs
 * to the winner (the last beat). In a documentary a chapter spans many beats:
 * each "chapter" card starts the next entry, and the outro belongs to the last.
 */
export function entryOf(
  segments: Segment[],
  i: number,
  /** The weekly recap: the outro is about one story, so its footage plays behind it. */
  takeEntry?: number,
): number | undefined {
  const seg = segments[i]!;
  if (segments.some((s) => s.visual?.kind === "chapter")) {
    const upTo = segments
      .slice(0, i + 1)
      .filter((s) => s.kind === "beat" && s.visual?.kind === "chapter").length;
    if (seg.kind === "beat") return upTo > 0 ? upTo - 1 : undefined;
    if (seg.kind === "take")
      return takeEntry ?? (upTo > 0 ? upTo - 1 : undefined);
    return undefined;
  }
  const beats = segments.filter((s) => s.kind === "beat").length;
  if (seg.kind === "beat")
    return segments.slice(0, i).filter((s) => s.kind === "beat").length;
  if (seg.kind === "take" && beats > 0) return beats - 1;
  return undefined;
}

export function buildLongPlan(input: LongPlanInput): LongPlan {
  const { segments, images, clips, variant } = input;
  const totalFrames = Math.max(
    LONG_FPS * 10,
    Math.ceil(input.durationSeconds * LONG_FPS),
  );
  const tailFrames = toFrame(LONG_TAIL_SECONDS);
  const shots: LongShot[] = [];
  // A clip's real length: one shorter than a shot is skipped by the fill, never stretched past its last frame.
  const clipFrames = clips.map((c) => Math.floor(c.durationSeconds * LONG_FPS));
  const clipUsed = clips.map(() => false);
  const twins = overlappingClips(clips);
  // LONG_CLIP_REMAINDERS: frames of each clip already played; a used clip with enough left is a remainder.
  const remainders = input.clipRemainders === true;
  const clipOffset = clips.map(() => 0);
  // Where the latest shot of each clip started in it.
  const shotStart = clips.map(() => 0);
  const leftover = (k: number) =>
    remainders && clipUsed[k]! && clipOffset[k]! > 0 && clipFrames[k]! - clipOffset[k]! >= REMAINDER_MIN_FRAMES;
  /** Where the next shot of a clip starts: after its played part when a remainder is left, else its start (a replay). */
  const startOf = (k: number) => (leftover(k) ? clipOffset[k]! : 0);
  const clipLeft = (k: number) => clipFrames[k]! - startOf(k);
  /**
   * Marks a clip played, and every clip cut from the same moment of its source. With `used` (LONG_CLIP_REMAINDERS) only
   * that many frames are spent, and the rest stays for a later shot.
   */
  const spend = (k: number, used?: number) => {
    const start = startOf(k);
    shotStart[k] = start;
    clipUsed[k] = true;
    for (const j of twins[k] ?? []) clipUsed[j] = true;
    clipOffset[k] = remainders && used !== undefined ? Math.min(clipFrames[k]!, start + used) : clipFrames[k]!;
  };
  /** A clip shot's media once spent: where in the clip it starts when an earlier shot played the clip's first part. */
  const fromOffset = (m: LongMedia): LongMedia =>
    remainders && m.type === "clip" && shotStart[m.index]! > 0 ? { ...m, from: shotStart[m.index]! } : m;
  /**
   * oneGame (with movingFirst): a clip of the film's game for its opening or closing: unplayed footage matched to no
   * line, then (the closing) any unplayed clip, then a remainder. Never stock, never a scene locked to its line.
   */
  const filmFootage = (closing: boolean): number | undefined => {
    if (!input.oneGame || !movingFirst) return undefined;
    const ok = clips.map((_, k) => k).filter((k) => !clips[k]!.stock && !clips[k]!.cutsceneMatch?.targetKey);
    return (
      ok.find((k) => !clipUsed[k] && clips[k]!.moment === undefined) ??
      (closing ? ok.find((k) => !clipUsed[k]) : undefined) ??
      remainderOf(ok)
    );
  };
  /** LONG_CLIP_REMAINDERS: the first of `ks` with a remainder left, never the clip that just played. */
  const remainderOf = (ks: number[]): number | undefined =>
    remainders ? ks.find((k) => leftover(k) && !(last?.type === "clip" && last.index === k)) : undefined;
  const previewed = new Set<number>();
  // A clip an in-game reconstruction stages later in the film is not free to fill a line before it.
  const reconClips = new Set(
    (input.momentFillers ?? []).flatMap((e) =>
      e.flatMap((f) => (f?.family === "recon" ? [(f.data as { clip: number }).clip] : [])),
    ),
  );
  const takeAt = segments.findIndex((x) => x.kind === "take");
  const takeEntry = takeAt < 0 ? undefined : entryOf(segments, takeAt, input.takeEntry);
  const stillUses = images.map(() => 0);
  // LONG_MIN_MOVING_SHARE: a chapter's footage plays before its stills, as LONG_MOVING_FIRST asks.
  const movingFirst = input.movingFirst === true || (input.minMovingShare ?? 0) > 0;
  // LONG_STILL_MAX_SHOWS (./stillcap.ts): every copy of one picture counts as one, read off the shots placed so far.
  const capMax = Math.max(0, input.stillMaxShows ?? 0);
  const keyOfImage = images.map((im) => pictureKey(im));
  const capNotes: StillCapNotes = { reshows: 0, overCap: 0 };
  /** The frame the fill has reached: where a picture asked for now would start. */
  let nowFrame = 0;
  let showCache: { at: number; shows: Map<string, number>; lastShown: Map<string, number> } | undefined;
  const showMaps = () => {
    // Shots are only ever added (or the last one lengthened): the counts change only when a shot is added.
    if (showCache && showCache.at === shots.length) return showCache;
    const shows = new Map<string, number>();
    const lastShown = new Map<string, number>();
    for (const sh of shots) {
      if (sh.media.type !== "image") continue;
      const key = keyOfImage[sh.media.index] ?? `i${sh.media.index}`;
      shows.set(key, (shows.get(key) ?? 0) + 1);
      lastShown.set(key, Math.max(lastShown.get(key) ?? 0, sh.end));
    }
    showCache = { at: shots.length, shows, lastShown };
    return showCache;
  };
  /**
   * The picture at `cursor` in a rotation (the intro's, the outro's, a chapter without a shot list), or with the cap
   * on the next one round from it that is still under the cap; all spent, the one at the cursor, counted.
   */
  const inOrder = (order: number[], cursor: number): number => {
    const at = order[cursor % order.length]!;
    if (capMax <= 0) return at;
    for (let d = 0; d < order.length; d++) {
      const k = order[(cursor + d) % order.length]!;
      if (!atCap(k)) return k;
    }
    capNotes.overCap++;
    return at;
  };
  /** Times picture k (any copy of it) is on screen in the plan so far. */
  const shownTimes = (k: number) => showMaps().shows.get(keyOfImage[k]!) ?? 0;
  /** Picture k has had its showings: a sentence's pinned copy of it is passed over. */
  const atCap = (k: number) => capMax > 0 && shownTimes(k) >= capMax;
  /**
   * The pictures of `pool` the cap lets on screen now, least shown first by source when the cap is on (the old order,
   * by list entry, when it is off). Empty: nothing may go up without a repeat past the cap.
   */
  const underCap = (pool: number[]): number[] => {
    if (capMax <= 0) return pool;
    const { shows, lastShown } = showMaps();
    const c = capPool(pool, (k) => keyOfImage[k]!, shows, lastShown, nowFrame, capMax, LONG_FPS);
    if (c.reshow) capNotes.reshows++;
    return [...c.pool].sort(
      (a, b) => (shows.get(keyOfImage[a]!) ?? 0) - (shows.get(keyOfImage[b]!) ?? 0),
    );
  };
  // Where each entry's stills left off, so a chapter's paragraphs walk its gallery instead of restarting it.
  const cursors = new Map<number | undefined, number>();
  let shotIndex = 0;
  let last: LongMedia | undefined;
  const same = (a: LongMedia | undefined, b: LongMedia) =>
    !!a && a.type === b.type && a.index === b.index && a.entry === b.entry;

  const windows = input.momentCounts?.length
    ? momentWindows(segments, input.words, input.momentCounts, input.momentKeys)
    : [];
  // With shot lists, a real-world picture is shown only on its own sentence (realWorldImage).
  const strict = (input.realPinnedOnly ?? true) && windows.length > 0;
  const real = (k: number) => strict && realWorldImage(images[k]!);
  // The cut rhythm (src/render/structure.ts): off, every cap is Infinity and nothing below changes.
  // With entryPace (a ranking, LONG_ENTRY_PACE) every entry gets a burst of its own as well.
  const bursts = input.rhythm
    ? rhythmBursts(segments, totalFrames, LONG_FPS, input.entryPace).all
    : [];
  const cap = (at: number) => {
    const base = input.rhythm
      ? shotCap(at, LONG_FPS, bursts)
      : { still: Number.POSITIVE_INFINITY, clip: Number.POSITIVE_INFINITY };
    // LONG_OPENING_CONTRACT=fix: the first two minutes cut about twice as fast; off, the cap is as it was.
    return input.twoSpeed ? twoSpeedCap(at, LONG_FPS, base) : base;
  };
  /** Fills [from, to) with a queue of media, never stretching a clip and never leaving a sliver. */
  const fill = (
    seg: number,
    from: number,
    to: number,
    queue: LongMedia[],
    fallback: () => LongMedia,
    stillFallback?: () => LongMedia,
    /** movingFirst: true while the chapter still has footage to play; a still then holds only accentStillFrames. */
    footageLeft?: () => boolean,
  ) => {
    let at = from;
    while (at < to) {
      nowFrame = at;
      const remaining = to - at;
      if (
        remaining < MIN_SHOT &&
        shots.length &&
        shots[shots.length - 1]!.segment === seg &&
        shots[shots.length - 1]!.media.type !== "clip" &&
        // A filler shot is timed to its sentence (and a reconstruction to its clip): it is not stretched.
        shots[shots.length - 1]!.media.type !== "filler"
      ) {
        shots[shots.length - 1]!.end = to;
        break;
      }
      let fromQueue = queue.length > 0;
      let media = queue.shift() ?? fallback();
      // LONG_STILL_MAX_SHOWS: a queued picture that has had its showings since its queue was made gives way to the
      // next in the queue, or to the fallback (which keeps the cap itself).
      while (capMax > 0 && fromQueue && media.type === "image" && atCap(media.index)) {
        if (queue.length) media = queue.shift()!;
        else {
          media = fallback();
          fromQueue = false;
        }
      }
      if (same(last, media) && queue.length) {
        queue.push(media);
        media = queue.shift()!;
      }
      let len: number;
      const most = cap(at);
      if (media.type === "clip") {
        len = Math.min(clipLeft(media.index), remaining, most.clip);
        const left = remaining - len;
        if (left > 0 && left < MIN_CLIP_SHOT) len -= MIN_CLIP_SHOT - left;
        if (len < MIN_CLIP_SHOT) {
          // Too short for the gap: take the fallback, but a clip it hands back is still a clip.
          // Stretching it as if it were a still froze it on its last frame and left it free to play again.
          let alt = fallback();
          if (alt.type === "clip") {
            const l = Math.min(clipLeft(alt.index), remaining, most.clip);
            const rest = remaining - l;
            if (l >= MIN_CLIP_SHOT && (rest === 0 || rest >= MIN_CLIP_SHOT)) {
              media = alt;
              len = l;
              spend(alt.index, l);
            } else alt = stillFallback?.() ?? { type: "plate", index: 0 };
          }
          if (alt.type !== "clip") {
            media = alt;
            len = Math.min(MAX_STILL_SHOT, remaining, most.still);
          } else if (media.type === "clip" && len < MIN_CLIP_SHOT) {
            // Nothing that fits the gap but clips: the shot before it holds a beat longer, or a sliver of plate.
            const prev = shots[shots.length - 1];
            if (prev && prev.segment === seg && prev.media.type !== "clip") {
              prev.end = at + remaining;
              break;
            }
            media = { type: "plate", index: 0 };
            len = remaining;
          }
        } else spend(media.index, len);
      } else {
        len = Math.min(
          STILL_SHOT + ((shotIndex * 37 + variant * 11) % 60) - 30,
          remaining,
          MAX_STILL_SHOT,
          most.still,
        );
        // A brief accent while there is footage to come; what it leaves behind must still be a whole shot.
        if (media.type === "image" && footageLeft?.()) {
          const accent = Math.max(MIN_SHOT, input.accentStillFrames ?? ACCENT_STILL_SHOT);
          if (len > accent && remaining - accent >= MIN_CLIP_SHOT) len = accent;
        }
        if (remaining - len < MIN_SHOT) len = remaining;
      }
      if (media.type === "image") stillUses[media.index]!++;
      media = fromOffset(media);
      shots.push({
        start: at,
        end: at + len,
        segment: seg,
        media,
        move:
          shotIndex === 0
            ? "pushIn"
            : MOVES[(shotIndex * 7 + variant) % MOVES.length]!,
      });
      last = media;
      at += len;
      shotIndex++;
    }
  };

  /**
   * A sentence's filler shot over [from, to), or undefined when the window is too short for it to land. It
   * runs to the window's end, or to its family's longest (fillerMaxFrames) with the chapter's pictures after;
   * a sliver of under MIN_SHOT left behind joins the filler, except a reconstruction's, which stops short
   * of its clip's last frame instead.
   */
  const fillerShot = (
    fl: MomentFiller | undefined,
    w: MomentWindow,
    from: number,
    to: number,
  ): Omit<LongShot, "segment"> | undefined => {
    if (!fl) return undefined;
    const room = to - from;
    const most = fillerMaxFrames(fl, LONG_FPS);
    if (room < FILLER_MIN_FRAMES || most < FILLER_MIN_FRAMES) return undefined;
    // It shows its own sentence: it ends half a second after the sentence does, not when the next
    // sentence's picture would arrive (the chapter's footage bridges the gap).
    const own = Math.max(FILLER_MIN_FRAMES, toFrame(w.end) - from + 15);
    let len = Math.min(room, most, own);
    const rest = room - len;
    if (rest > 0 && rest < MIN_SHOT) {
      if (fl.family !== "recon") len = room;
      else if (room - MIN_SHOT >= FILLER_MIN_FRAMES) len = room - MIN_SHOT;
      else return undefined;
    }
    const times =
      fl.family === "kinetic"
        ? wordTimes(
            (fl.data as KineticFillerData).card.tokens,
            shotWords(input.words, w.start, w.end, 0),
            from / LONG_FPS,
          )
        : undefined;
    return {
      start: from,
      end: from + len,
      media: { type: "filler", index: w.moment, entry: w.entry },
      move: "settle",
      settle: fillerSettle(fl, len, LONG_FPS, times),
    };
  };

  for (const [i, seg] of segments.entries()) {
    const start = i === 0 ? 0 : toFrame(seg.start);
    const end =
      i === segments.length - 1 ? totalFrames : toFrame(segments[i + 1]!.start);
    if (end - start <= 0) continue;
    const entry = entryOf(segments, i, input.takeEntry);
    // A ranking entry with a shot list: each sentence opens on what it names.
    const mine =
      seg.kind === "beat" ? windows.filter((w) => w.segment === i) : [];
    if (mine.length && entry !== undefined) {
      const allEntry = images
        .map((_, k) => k)
        .filter(
          (k) =>
            images[k]!.beatIndex === entry &&
            images[k]!.kind !== "capsule" &&
            images[k]!.kind !== "portrait" &&
            // A real-world picture pinned to no sentence could be any building: it is not shown.
            !(real(k) && images[k]!.moment === undefined),
        );
      // Key art stays out of the rotation when there is enough else, unless a sentence was given it.
      const noHero = allEntry.filter(
        (k) => images[k]!.kind !== "hero" || images[k]!.moment !== undefined,
      );
      const entryImages = noHero.length >= 4 ? noHero : allEntry;
      const entryClips = clips
        .map((_, k) => k)
        .filter((k) => clips[k]!.beatIndex === entry);
      let reuse = 0;
      // A stock clip plays only on the sentence it was found for, and not where it would pass for the real thing.
      // VERSUS_LONG: a clip of the other game than the line's is barred everywhere the stock bar is asked.
      const gameBarred = (k: number, moment: number) =>
        !!input.oldLines && entry !== undefined && !!clips[k]!.old !== !!input.oldLines[entry]?.[moment];
      const stockBarred = (k: number, moment: number) =>
        gameBarred(k, moment) ||
        !!clips[k]!.stock &&
        !!input.noStockOn &&
        (moment === 0 ||
          clips[k]!.moment !== moment ||
          !!input.noStockOn[entry!]?.[moment]);
      // This chapter's game, across its chapters (and the film's opening, which is about the same game).
      const group = entry === undefined ? undefined : input.sameGame?.[entry];
      const kin = (beat: number | undefined) =>
        group !== undefined &&
        beat !== entry &&
        (beat === undefined || input.sameGame?.[beat] === group);
      const kinClips =
        group === undefined
          ? []
          : clips
              .map((_, k) => k)
              .filter((k) => kin(clips[k]!.beatIndex) && !clips[k]!.stock && !clips[k]!.cutsceneMatch?.targetKey);
      const kinImages =
        group === undefined
          ? []
          : images
              .map((_, k) => k)
              // A character's picture (LONG_NAMED_ART) stays on the line naming them.
              .filter((k) => kin(images[k]!.beatIndex) && !realWorldImage(images[k]!) && !images[k]!.named);
      let replay = 0;
      /**
       * movingFirst: an unplayed clip free to fill the sentence being filled: loose footage, then one of a sentence
       * already gone (never one picked for a sentence still to come, nor a confirmed scene of another line), then the
       * same game's unseen footage from its other chapters. Undefined when none is left.
       */
      const spareFootage = (): number | undefined => {
        const ok = (k: number) => !clipUsed[k] && !clips[k]!.cutsceneMatch?.targetKey && !stockBarred(k, current);
        const loose = entryClips.find((k) => ok(k) && clips[k]!.moment === undefined);
        if (loose !== undefined) return loose;
        const gone = entryClips.find((k) => ok(k) && clips[k]!.moment !== undefined && clips[k]!.moment! < current);
        if (gone !== undefined) return gone;
        const kin = kinClips.find((k) => !clipUsed[k] && !gameBarred(k, current));
        if (kin !== undefined) return kin;
        // LONG_CLIP_REMAINDERS: then the unseen rest of a clip already cut short (its own sentence or one gone by).
        return remainderOf([
          ...entryClips.filter(
            (k) =>
              !clips[k]!.cutsceneMatch?.targetKey &&
              !stockBarred(k, current) &&
              (clips[k]!.moment === undefined || clips[k]!.moment! <= current),
          ),
          ...kinClips.filter((k) => !gameBarred(k, current)),
        ]);
      };
      /** movingFirst: whether this chapter still has footage left to play (its own, or its game's from other chapters). */
      const footageLeft = movingFirst && !input.strictMomentVisuals
        ? () =>
            entryClips.some((k) => !clipUsed[k] && !clips[k]!.cutsceneMatch?.targetKey && !clips[k]!.stock) ||
            kinClips.some((k) => !clipUsed[k]) ||
            entryClips.some((k) => leftover(k) && !clips[k]!.cutsceneMatch?.targetKey && !clips[k]!.stock) ||
            kinClips.some((k) => leftover(k))
        : undefined;
      // The sentence being filled: filler never shows a picture chosen for another sentence (30 Oct 2026
      // shot audit: 11% of the Vice City documentary showed a sentence's picture two or more lines away from
      // it, such as David Jones's photo while the narrator talked about Keith Hamilton).
      let current = 0;
      /** stillsOnly: the fill's still fallback, asked when no clip fits the gap: no footage, or the gap goes to the plate. */
      const leastUsed = (stillsOnly = false, opener = false): LongMedia => {
        if (input.strictMomentVisuals) {
          const exact = entryImages.find((k) => images[k]!.moment === current && !atCap(k));
          if (exact !== undefined) return { type: "image", index: exact };
          // Fall back to this exact entry's verified general game stills (e.g. official screenshots
          // topped up by pipeline.ts with moment === undefined, never another moment's picture and
          // never a named character still) instead of dropping onto empty slate.
          const general = entryImages.filter(
            (k) => images[k]!.moment === undefined && !images[k]!.named && !atCap(k),
          );
          if (general.length) {
            const pick = [...general].sort(
              (a, b) => (stillUses[a] ?? 0) - (stillUses[b] ?? 0) || a - b,
            )[0]!;
            return { type: "image", index: pick };
          }
          // Last, before a blank card (3 Dec 2026: the co-op ranking showed one for 20 seconds with 8 clips of that game
          // unplayed): the chapter's own footage matched to no line, then one of its stills a minute off screen, once
          // more. Never another sentence's, another game's, stock, a found cutscene or a reconstruction's clip, and never
          // under a line naming a real person, which loose footage could seem to show.
          if (input.lastResort && !stillsOnly && !opener && !input.noStockOn?.[entry]?.[current]) {
            const loose = entryClips.filter(
              (k) =>
                !clipUsed[k] &&
                clips[k]!.moment === undefined &&
                clips[k]!.role !== "hook" &&
                !clips[k]!.stock &&
                !clips[k]!.cutsceneMatch?.targetKey &&
                !reconClips.has(k) &&
                // Playing it spends every clip of the same moment: never one a line of its own is waiting for.
                !(twins[k] ?? []).some((t) => !clipUsed[t] && (clips[t]!.moment !== undefined || clips[t]!.cutsceneMatch?.targetKey || reconClips.has(t))) &&
                !gameBarred(k, current),
            );
            // The outro is about this chapter's game and plays its leftover footage: two clips are kept for it.
            const kept = entry === takeEntry ? 2 : 0;
            if (loose.length > kept) return { type: "clip", index: loose[0]! };
          }
          // A guide shows a still once (cap 1), so it never comes back here.
          if (input.lastResort && !opener && capMax > 1) {
            const again = underCap(
              entryImages.filter(
                (k) =>
                  images[k]!.moment === undefined &&
                  !images[k]!.named &&
                  !real(k) &&
                  !(last?.type === "image" && keyOfImage[last.index] === keyOfImage[k]),
              ),
            )[0];
            if (again !== undefined) return { type: "image", index: again };
          }
          return { type: "plate", index: 0 };
        }
        // An entry with no picture of its own never borrows the topic's art: for "Grand Theft Auto" that was
        // GTA V's key art under GTA Advance. It replays its own footage, or shows the branded plate.
        // An unplayed clip first: replaying one the chapter already showed repeats a moment (31 Oct 2026).
        const own = (): LongMedia => {
          const fresh = entryClips.find(
            (k) => !clipUsed[k] && !stockBarred(k, current) && !clips[k]!.cutsceneMatch?.targetKey,
          );
          if (fresh !== undefined) return { type: "clip", index: fresh };
          const game = entryClips.filter(
            (k) => !clips[k]!.stock && !clips[k]!.cutsceneMatch?.targetKey && !gameBarred(k, current),
          );
          // LONG_CLIP_REMAINDERS: the unseen rest of the chapter's own footage before any replay or borrowed art.
          const rest = remainderOf(game);
          if (rest !== undefined) return { type: "clip", index: rest };
          if (!input.noRepeats && game.length)
            return {
              type: "clip",
              index: game[reuse++ % game.length]!,
            };
          // Out of its own: the same game's unseen footage from the film's other chapters, then its art.
          const borrowed = kinClips.find((k) => !clipUsed[k] && !gameBarred(k, current));
          if (borrowed !== undefined) return { type: "clip", index: borrowed };
          if (kinImages.length) {
            // LONG_STILL_MAX_SHOWS: among the same game's pictures, only those the cap still lets on screen.
            const under = capMax > 0 ? underCap(kinImages) : kinImages;
            const pick = [...under].sort(
              (a, b) => stillUses[a]! - stillUses[b]! || a - b,
            )[0];
            if (pick !== undefined && stillUses[pick]! < 2) return { type: "image", index: pick };
          }
          // Then, in a film about one game, a replay: there a repeat is a lesser fault than an empty slate. A chapter
          // with no such family keeps the plate, and a video with too much of it stops before its render (qa/slate.ts).
          const again = group === undefined ? [] : game.length ? game : kinClips.filter((k) => !gameBarred(k, current));
          if (again.length)
            return { type: "clip", index: again[replay++ % again.length]! };
          if (kinImages.length) {
            const index = kinImages[replay++ % kinImages.length]!;
            if (atCap(index)) capNotes.overCap++;
            return { type: "image", index };
          }
          return { type: "plate", index: 0 };
        };
        if (!entryImages.length) return own();
        // LONG_MOVING_FIRST: unplayed footage that is free to fill before any still.
        const moving = movingFirst && !stillsOnly ? spareFootage() : undefined;
        if (moving !== undefined) return { type: "clip", index: moving };
        // A character's picture (LONG_NAMED_ART) is of who its own line names: never a stand-in on another line.
        const mine = (k: number) => !images[k]!.named || images[k]!.moment === current;
        const free = entryImages.filter((k) =>
          !mine(k)
            ? false
            : real(k)
              ? realWorldMayFill(images[k]!.moment, current)
              : fillerFor(images[k]!.moment, current),
        );
        // Out of free pictures, game art may stand in for another sentence's; a real-world picture never does.
        const wide = free.length ? free : entryImages.filter((k) => !real(k) && mine(k));
        if (!wide.length) return own();
        // LONG_STILL_MAX_SHOWS: no picture past the cap while anything else can fill the line: the chapter's unplayed
        // footage first (or its unseen remainders), then one more showing on the depth camera, then a counted repeat.
        let pool = underCap(wide);
        if (!pool.length) {
          const spare = stillsOnly ? undefined : spareFootage();
          if (spare !== undefined) return { type: "clip", index: spare };
          capNotes.overCap++;
          pool = [...wide].sort((a, b) => shownTimes(a) - shownTimes(b));
        }
        // Least shown first; on a tie, a different kind from the last still (a documentary alternates the
        // game's art with archive photos of the real story instead of three office photos in a row).
        const lastKind =
          last?.type === "image" ? images[last.index]?.kind : undefined;
        const otherKind = (k: number) =>
          lastKind && images[k]!.kind === lastKind ? 1 : 0;
        const seen = capMax > 0 ? showMaps().shows : undefined;
        const seenOf = (k: number) => seen?.get(keyOfImage[k]!) ?? 0;
        const pick =
          [...pool]
            .sort(
              (a, b) =>
                seenOf(a) - seenOf(b) ||
                stillUses[a]! - stillUses[b]! ||
                otherKind(a) - otherKind(b) ||
                a - b,
            )
            .find((k) => !same(last, { type: "image", index: k })) ?? pool[0]!;
        return { type: "image", index: pick };
      };
      const fillerOf = (k: number) =>
        input.momentFillers?.[entry]?.[mine[k]!.moment];
      // A sentence's picture arrives as the narrator names its subject, not when the sentence starts; a
      // filler visual opens with the sentence's first word (its type and marks land on the words as said).
      // The sentence before keeps at least MIN_SHOT of its own picture, and a filler never opens after the
      // sentence's key word would have brought its picture.
      const opening = (k: number): number =>
        k === 0
          ? start
          : fillerOf(k)
            ? Math.max(
                start,
                Math.min(
                  toFrame(mine[k]!.at),
                  Math.max(toFrame(mine[k]!.start), opening(k - 1) + MIN_SHOT),
                ),
              )
            : Math.max(start, toFrame(mine[k]!.at));
      for (const [j, w] of mine.entries()) {
        current = w.moment;
        const from = opening(j);
        const to = j === mine.length - 1 ? end : Math.min(end, opening(j + 1));
        if (to <= from) continue;
        // Every clip picked for this sentence (a trailer moment and a gameplay moment), then its still.
        const mineClips = entryClips.filter(
          // A clip the cold open previewed still plays on its own sentence (30 Oct 2026 audit: the preview
          // used it up and the sentence it was found for never showed it).
          (k) =>
            clips[k]!.moment === w.moment &&
            (!clipUsed[k] || previewed.has(k)) &&
            !stockBarred(k, w.moment),
        ).sort((a, b) => Number(Boolean(clips[b]!.cutsceneMatch?.targetKey)) - Number(Boolean(clips[a]!.cutsceneMatch?.targetKey)));
        // LONG_STILL_MAX_SHOWS: a pinned copy of a picture that has had its showings gives way to what comes next.
        const mineStills = entryImages.filter(
          (k) => images[k]!.moment === w.moment && !atCap(k),
        );
        // A real photo picked for the sentence (the person it names, the real place) is what the sentence is
        // about, so it opens the sentence; a sentence's footage usually fills it, and a photo queued behind the
        // footage never played (30 Oct 2026: five people's photos were found and none was shown).
        const photos = mineStills.filter((k) => images[k]!.kind === "photo");
        const stills = mineStills.filter((k) => images[k]!.kind !== "photo");
        const still = mineStills[0];
        const queue: LongMedia[] = [];
        // The entry opens on its art so the rank card lands over a picture; later sentences open on footage.
        // With no picture of its own for the first sentence it borrows the entry's art: a dark clip under the rank card reads as an empty frame.
        const sceneFirst = mineClips.some((k) => clips[k]!.cutsceneMatch?.targetKey);
        if (w.moment === 0 && !sceneFirst) {
          const borrowed =
            still === undefined && entryImages.length ? leastUsed(false, true) : undefined;
          const opener =
            still ?? (borrowed?.type === "image" ? borrowed.index : undefined);
          if (opener !== undefined)
            queue.push({ type: "image", index: opener });
        } else if (!sceneFirst) {
          for (const k of photos) queue.push({ type: "image", index: k });
          // The character the line names (LONG_NAMED_ART) is who it is about: on screen as they are named.
          for (const k of stills.filter((n) => images[n]!.named)) queue.push({ type: "image", index: k });
        }
        for (const k of mineClips) queue.push({ type: "clip", index: k });
        if (sceneFirst) for (const k of photos) queue.push({ type: "image", index: k });
        if (w.moment !== 0)
          for (const k of stills)
            if (sceneFirst || !images[k]!.named) queue.push({ type: "image", index: k });
        // When the sentence's own media runs out, any unused footage of the entry comes before another still,
        // but never a clip picked for a sentence still to come (a chapter's B-roll would play a minute early).
        // A spare clip of a sentence just gone comes first (it shows the same thing); footage matched to no
        // sentence is spread across the chapter instead of all playing in its first minute and leaving the
        // rest to stills (29 Oct 2026 review).
        const footageFirst = (): LongMedia => {
          if (input.strictMomentVisuals) return leastUsed();
          const loose = entryClips.filter(
            (k) => clips[k]!.moment === undefined,
          );
          const looseUsed = loose.filter((k) => clipUsed[k]).length;
          const looseOk =
            looseUsed < Math.ceil(((j + 1) / mine.length) * loose.length);
          const spare = entryClips
            .filter(
              (k) =>
                !clipUsed[k] &&
                !clips[k]!.cutsceneMatch?.targetKey &&
                !stockBarred(k, w.moment) &&
                (clips[k]!.moment === undefined
                  ? looseOk
                  : fillerFor(clips[k]!.moment, w.moment)) &&
                !queue.some((q) => q.type === "clip" && q.index === k),
            )
            .sort(
              (a, b) =>
                w.moment -
                (clips[a]!.moment ?? -999) -
                (w.moment - (clips[b]!.moment ?? -999)),
            )[0];
          return spare !== undefined
            ? { type: "clip", index: spare }
            : leastUsed();
        };
        const shot = fillerShot(fillerOf(j), w, from, to);
        if (shot) {
          shots.push({ ...shot, segment: i });
          last = shot.media;
          shotIndex++;
          // A reconstruction's clip matched to no sentence does not also play as the chapter's footage.
          const fl = fillerOf(j)!;
          if (fl.family === "recon") {
            const c = (fl.data as { clip: number }).clip;
            if (clips[c] && clips[c]!.moment === undefined) spend(c);
          }
          // A sentence given a filler had no own media but a stock clip at most: the filler replaces it, so
          // the stock never plays (not after the filler, nor under the next sentence).
          for (const k of mineClips) spend(k);
          if (shot.end < to)
            fill(
              i,
              shot.end,
              to,
              queue.filter((q) => q.type !== "clip"),
              footageFirst,
              () => leastUsed(true),
              footageLeft,
            );
        } else fill(i, from, to, queue, footageFirst, () => leastUsed(true), footageLeft);
      }
      continue;
    }
    // The pool: the entry's own media, or the topic's untagged media for the intro; the outro may reuse the winner's.
    const ownClips = clips
      .map((c, k) => k)
      .filter(
        (k) =>
          (!clips[k]!.cutsceneMatch?.targetKey ||
            (seg.kind === "beat" && clips[k]!.cutsceneMatch?.targetKey === `beat:${entry}`)) &&
          (entry === undefined
            ? clips[k]!.beatIndex === undefined
            : clips[k]!.beatIndex === entry) &&
          (seg.kind === "take" || !clipUsed[k]),
      );
    // LONG_CLIP_REMAINDERS: the same pool's clips, played or not; remainderOf takes one with an unseen rest left.
    const restClips = remainders
      ? clips
          .map((_, k) => k)
          .filter(
            (k) =>
              (!clips[k]!.cutsceneMatch?.targetKey ||
                (seg.kind === "beat" && clips[k]!.cutsceneMatch?.targetKey === `beat:${entry}`)) &&
              (entry === undefined ? clips[k]!.beatIndex === undefined : clips[k]!.beatIndex === entry),
          )
      : [];
    // No sentence plays here (the intro, the outro, a chapter without a shot list): no real-world picture.
    const ownStills = images
      .map((_, k) => k)
      .filter(
        (k) =>
          !real(k) &&
          // A character's picture (LONG_NAMED_ART) stays on the line naming them, out of any rotation.
          !images[k]!.named &&
          (entry === undefined
            ? images[k]!.beatIndex === undefined
            : images[k]!.beatIndex === entry),
      );
    // The intro of a ranking is a montage: the topic's own art plus one picture from every entry.
    const montage =
      seg.kind === "hook" && images.some((im) => im.beatIndex !== undefined)
        ? [
            ...new Set(
              images
                .map((im) => im.beatIndex)
                .filter((b): b is number => b !== undefined),
            ),
          ]
            .map((b) =>
              images.findIndex(
                (im, n) =>
                  im.beatIndex === b &&
                  (im.kind === "screenshot" || im.kind === "photo") &&
                  !real(n),
              ),
            )
            .filter((k) => k >= 0)
        : [];
    const stills = ownStills.length
      ? [...ownStills, ...montage]
      : [
          ...images
            .map((_, k) => k)
            .filter((k) => images[k]!.beatIndex === undefined && !real(k)),
          ...montage,
        ];
    // Wide art first on a still shot: hero, screenshots, then the rest; capsules (portrait) come last.
    const sorted = [...stills].sort(
      (a, b) => stillRank(images[a]!) - stillRank(images[b]!) || a - b,
    );
    // A documentary chapter alternates the game's pictures with archive photos of the real story.
    const photos = sorted.filter((k) => images[k]!.kind === "photo");
    const others = sorted.filter((k) => images[k]!.kind !== "photo");
    const order: number[] = [];
    for (let k = 0; k < Math.max(photos.length, others.length); k++) {
      if (others[k] !== undefined) order.push(others[k]!);
      if (photos[k] !== undefined) order.push(photos[k]!);
    }
    // A documentary's cold open previews its chapters: each sentence shows the matched shot of the chapter
    // sentence it shares the most names with ("a small team in Dundee" opens on the Dundee photo), and the
    // montage fills the rest (29 Oct 2026 review: the opening minute was a title over unrelated stock).
    // The closing recap previews them the same way (it was almost all stock footage).
    if (
      (seg.kind === "hook" || seg.kind === "take") &&
      input.momentShows?.length
    ) {
      const sentences = splitSentences(seg.text);
      const segEnd =
        i === segments.length - 1 ? seg.end : segments[i + 1]!.start;
      const ws = input.words.filter(
        (w) => w.start >= seg.start - 0.05 && w.start < segEnd,
      );
      const taken = new Set<string>();
      let idx = 0;
      const plans = sentences.map((x, j) => {
        const from =
          j === 0
            ? start
            : Math.max(start, toFrame(ws[idx]?.start ?? seg.start));
        idx += x.split(/\s+/).filter(Boolean).length;
        return {
          from,
          best: previewShot(
            x,
            input.momentShows!,
            taken,
            images,
            clips,
            clipUsed,
            (k) => !atCap(k),
            // A ranking's closing only: a documentary's own film is what its closing is about.
            seg.kind === "take" && segments.some((x) => x.visual?.kind === "rank"),
          ),
        };
      });
      if (plans.some((p) => p.best)) {
        let cursor = 0;
        const generic = (): LongMedia => {
          const own = ownClips.find((k) => !clipUsed[k]);
          if (own !== undefined && (cursor % 2 === 0 || movingFirst)) {
            cursor++;
            return { type: "clip", index: own };
          }
          // oneGame: the film's own game footage from its chapters before a still.
          const film = own === undefined ? filmFootage(seg.kind === "take") : undefined;
          if (film !== undefined) {
            cursor++;
            return { type: "clip", index: film };
          }
          cursor++;
          return order.length
            ? { type: "image", index: inOrder(order, cursor) }
            : { type: "plate", index: 0 };
        };
        const genericStill = (): LongMedia =>
          order.length
            ? { type: "image", index: inOrder(order, cursor++) }
            : { type: "plate", index: 0 };
        for (const [j, p] of plans.entries()) {
          const to =
            j === plans.length - 1 ? end : Math.min(end, plans[j + 1]!.from);
          if (to <= p.from) continue;
          if (p.best?.type === "clip") previewed.add(p.best.index);
          fill(i, p.from, to, p.best ? [p.best] : [], generic, genericStill);
        }
        continue;
      }
    }
    let at = start;
    let turn = seg.kind === "hook" ? 0 : 1; // the intro opens on a moment; an entry opens on its art so the card lands over a picture
    let stillCursor = cursors.get(entry) ?? 0;
    while (at < end) {
      const remaining = end - at;
      const nextStill = (): LongMedia | undefined => {
        if (!order.length) return undefined;
        let pick = inOrder(order, stillCursor);
        if (same(last, { type: "image", index: pick }) && order.length > 1)
          pick = inOrder(order, stillCursor + 1);
        stillCursor++;
        stillUses[pick]!++;
        return { type: "image", index: pick };
      };
      // A sliver left by segment rounding joins the previous still, or becomes a brief still of its own:
      // a clip shot is never stretched past its clip, which would play as black.
      if (remaining < MIN_SHOT && shots.length) {
        const prev = shots[shots.length - 1]!;
        if (prev.media.type !== "clip" && prev.segment === i) prev.end = end;
        else {
          const media = nextStill() ?? { type: "plate" as const, index: 0 };
          shots.push({ start: at, end, segment: i, media, move: "settle" });
          last = media;
        }
        at = end;
        break;
      }
      let media: LongMedia | undefined;
      let len = 0;
      // Footage first: a still only when this entry's clips have run out (it once alternated, leaving half the video on stills).
      const wantClip = true;
      // LONG_CLIP_REMAINDERS: with the fresh clips gone, the unseen rest of one already cut short (not in the outro,
      // which replays its clips from their start).
      const clipIdx = wantClip
        ? (ownClips.find((k) => !clipUsed[k] || seg.kind === "take") ??
          (seg.kind === "take" ? undefined : remainderOf(restClips)) ??
          (seg.kind === "hook" || seg.kind === "take" ? filmFootage(seg.kind === "take") : undefined))
        : undefined;
      const most = cap(at);
      if (clipIdx !== undefined) {
        // The clip plays only as long as it lasts; what it would leave behind must be a whole shot.
        const replay = seg.kind === "take" && clipUsed[clipIdx]!;
        const startAt = replay ? 0 : startOf(clipIdx);
        let clipLen = Math.min(clipFrames[clipIdx]! - startAt, remaining, most.clip);
        const left = remaining - clipLen;
        if (left > 0 && left < MIN_CLIP_SHOT) clipLen -= MIN_CLIP_SHOT - left;
        if (clipLen >= MIN_CLIP_SHOT) {
          media = { type: "clip", index: clipIdx, ...(startAt > 0 ? { from: startAt } : {}) };
          if (replay) spend(clipIdx);
          else spend(clipIdx, clipLen);
          if (seg.kind === "take")
            ownClips.splice(ownClips.indexOf(clipIdx), 1);
          len = clipLen;
        }
      }
      if (!media) {
        media = nextStill();
        if (media) {
          len = Math.min(
            STILL_SHOT + ((shotIndex * 37 + variant * 11) % 60) - 30,
            remaining,
            MAX_STILL_SHOT,
            most.still,
          );
        } else {
          media = { type: "plate", index: 0 };
          len = Math.min(MAX_STILL_SHOT, remaining);
        }
        // A short tail is folded into this still rather than left as a flash.
        if (remaining - len < MIN_SHOT) len = remaining;
      }
      shots.push({
        start: at,
        end: at + len,
        segment: i,
        media,
        move:
          shotIndex === 0
            ? "pushIn"
            : MOVES[(shotIndex * 7 + variant) % MOVES.length]!,
      });
      last = media;
      at += len;
      shotIndex++;
      turn++;
    }
    cursors.set(entry, stillCursor);
  }
  // Never the same still twice in a row: the second would restart its move and visibly jump. Hold the first instead.
  const merged: LongShot[] = [];
  for (const sh of shots) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.media.type === "image" &&
      sh.media.type === "image" &&
      (prev.media.index === sh.media.index ||
        // Two copies of one picture back to back are one hold (LONG_STILL_MAX_SHOWS counts them as one).
        (capMax > 0 && keyOfImage[prev.media.index] === keyOfImage[sh.media.index])) &&
      prev.end === sh.start
    )
      prev.end = sh.end;
    else merged.push({ ...sh });
  }
  const capped = capSamePicture(merged, input.samePictureMaxSeconds ?? 0, LONG_FPS, {
    images,
    clips: clips as PictureCapMedia["clips"],
    real,
    entryOf: (k) => entryOf(segments, k, input.takeEntry),
    clipsPlayed: new Set(
      merged.flatMap((sh) => (sh.media.type === "clip" ? [sh.media.index] : [])),
    ),
    ...(capMax > 0 ? { maxShows: capMax } : {}),
  });
  const done: LongPlan = {
    version: 1,
    fps: LONG_FPS,
    totalFrames,
    tailFrames,
    shots:
      input.stillXfadeFrames === undefined || input.stillXfadeFrames === 9
        ? capped.shots
        : capped.shots.map((sh) => ({
            ...sh,
            xfade: Math.max(0, input.stillXfadeFrames!),
          })),
    ...(capMax > 0 ? { notes: capNotes } : {}),
  };
  return input.bookend
    ? bookendEcho(
        done,
        segments,
        input.words,
        clipFrames,
        input.coldOpenFrames ?? 0,
      )
    : done;
}

/**
 * What a finished long plan shows, per chapter (pure; LONG_STILL_MAX_SHOWS, LONG_MIN_MOVING_SHARE): the share of
 * each chapter's runtime on moving footage, the most times any one picture is on screen (every copy of it counted
 * as one, ./stillcap.ts pictureKey) and how many pictures are shown more than once.
 */
export function chapterPictureAudit(
  plan: Pick<LongPlan, "shots" | "fps">,
  segments: Segment[],
  images: Array<{ file?: string; sourceUrl?: string }>,
  takeEntry?: number,
): {
  chapters: Array<{ entry: number | null; seconds: number; movingShare: number }>;
  mostShown: number;
  repeatedPictures: number;
} {
  const by = new Map<number | null, { all: number; moving: number }>();
  const shows = new Map<string, number>();
  for (const sh of plan.shots) {
    const e = segments[sh.segment] ? (entryOf(segments, sh.segment, takeEntry) ?? null) : null;
    const c = by.get(e) ?? { all: 0, moving: 0 };
    c.all += sh.end - sh.start;
    if (sh.media.type === "clip") c.moving += sh.end - sh.start;
    by.set(e, c);
    if (sh.media.type === "image") {
      const k = images[sh.media.index] ? pictureKey(images[sh.media.index]!) : `i${sh.media.index}`;
      shows.set(k, (shows.get(k) ?? 0) + 1);
    }
  }
  const counts = [...shows.values()];
  return {
    chapters: [...by.entries()].map(([entry, c]) => ({
      entry,
      seconds: Math.round((c.all / plan.fps) * 10) / 10,
      movingShare: c.all ? Math.round((c.moving / c.all) * 1000) / 1000 : 0,
    })),
    mostShown: counts.length ? Math.max(...counts) : 0,
    repeatedPictures: counts.filter((n) => n > 1).length,
  };
}

function stillRank(img: LongImage): number {
  if (img.kind === "hero") return 0;
  if (img.kind === "screenshot") return 1;
  if (img.kind === "header" || img.kind === "article") return 2;
  return 3;
}

/**
 * A documentary's breathers belong to the chapter that follows: its segment opens when the breather
 * does, so the new chapter's title and pictures arrive with the music instead of after it.
 */
export function openChaptersAtBreaks(
  segments: Segment[],
  breaks: Array<{ start: number; end: number }> | undefined,
): Segment[] {
  const out = segments.map((s) => ({ ...s }));
  for (const b of breaks ?? []) {
    const i = out.findIndex(
      (s) =>
        s.kind === "beat" &&
        s.visual?.kind === "chapter" &&
        s.start >= b.start - 0.05 &&
        s.start <= b.end + 1.5,
    );
    if (i <= 0) continue;
    out[i]!.start = b.start;
    out[i - 1]!.end = Math.min(out[i - 1]!.end, b.start);
  }
  return out;
}

/** The shot on screen at a frame. */
export function longShotAt(
  plan: LongPlan,
  frame: number,
): LongShot | undefined {
  return (
    plan.shots.find((s) => frame >= s.start && frame < s.end) ??
    plan.shots.at(-1)
  );
}

/** Chapter marks for the description: the intro at 0:00, then each entry, then the pick. */
export function chapterLines(
  segments: Segment[],
  labels: (seg: Segment, i: number) => string | undefined,
): string[] {
  const out: string[] = [];
  for (const [i, seg] of segments.entries()) {
    const label = labels(seg, i);
    if (!label) continue;
    const t = i === 0 ? 0 : Math.max(0, Math.floor(seg.start));
    // YouTube wants the first chapter at 0:00 and every chapter at least ten seconds long.
    const prev = out.at(-1);
    if (
      prev &&
      t -
        Number(
          prev
            .split(" ")[0]!
            .split(":")
            .reduce((a, b) => a * 60 + Number(b), 0),
        ) <
        10
    )
      continue;
    const m = Math.floor(t / 60);
    const s = String(t % 60).padStart(2, "0");
    out.push(`${m}:${s} ${label}`);
  }
  return out;
}

/**
 * A long game name breaks after its colon, so the series and the subtitle each
 * keep their words together: "CALL OF DUTY 4:" over "MODERN WARFARE".
 */
export function titleLines(text: string): string[] {
  const i = text.indexOf(": ");
  if (i > 0 && text.length > 20)
    return [text.slice(0, i + 1), text.slice(i + 2)];
  // "Call of Duty Campaigns Ranked": the franchise on top, what is ranked underneath.
  const ranked = text.match(/^(\S+(?:\s+\S+)+?)\s+(\S+\s+Ranked\b.*)$/i);
  if (ranked && text.length > 20) return [ranked[1]!, ranked[2]!];
  // Any other long title splits at the word that best balances two lines: kept on one line it ran off the
  // frame (29 Oct 2026: "WHY GRAND THEFT AUTO WENT BACK TO VICE", its "CITY" cut off).
  const words = text.split(/\s+/);
  if (text.length <= 22 || words.length < 2) return [text];
  const worst = (n: number) =>
    Math.max(
      words.slice(0, n).join(" ").length,
      words.slice(n).join(" ").length,
    );
  let best = 1;
  for (let k = 2; k < words.length; k++) if (worst(k) < worst(best)) best = k;
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/** A graphic worth showing: never the entry's own rank (the rank card already says it). */
export function usefulGraphic<
  G extends {
    kind: string;
    primary: string;
    secondary: string;
    items?: string[];
  },
>(g: G): boolean {
  if (g.kind === "none") return false;
  // Pulse never cites Wikipedia on air (owner, 13 Nov 2026): a card crediting it is dropped (the 27 Nov guide proof
  // showed "Wikipedia: Grand Theft Auto VI" three times). Its primary sources are credited where the writer has them.
  const credit = (g as { evidence?: { credit?: string } }).evidence?.credit ?? "";
  if (/\bwikipedia\b/i.test(`${g.primary} ${g.secondary} ${(g.items ?? []).join(" ")} ${credit}`)) return false;
  // Every row saying the same thing compares nothing (FFXIV 6:11: "optimized for offline games" twice).
  if (g.kind === "compare" && (g.items?.length ?? 0) >= 2) {
    const values = g.items!.map((x) =>
      x
        .slice(x.lastIndexOf(":") + 1)
        .trim()
        .toLowerCase(),
    );
    if (new Set(values).size === 1) return false;
  }
  // A documentary's quote or timeline never restates a rank ("the best place to work" is not a ranking).
  if (
    [
      "quote",
      "timeline",
      "headline",
      "delay",
      "span",
      "reviews",
      "versus",
      "source",
      "milestone",
      "people",
      "map",
      "bars",
      "share",
      "specs",
      "lineage",
      "verdict",
    ].includes(g.kind)
  )
    return Boolean(
      g.primary.trim() || g.kind === "timeline" || g.kind === "map",
    );
  const text = `${g.primary} ${g.secondary}`;
  if (
    /\b(rank(ing)?|position|place[sd]?|spot|on the list|where it lands|entry number)\b/i.test(
      text,
    )
  )
    return false;
  if (
    /^(?:no\.?\s*|number\s+|item\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|#?\d{1,2})$/i.test(
      g.primary.trim(),
    )
  )
    return g.kind === "score" && /\d/.test(g.primary);
  return true;
}

const LOOSE_END = new Set([
  "a",
  "an",
  "the",
  "at",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "and",
  "or",
  "but",
  "by",
  "from",
  "as",
  "its",
  "his",
  "her",
  "their",
  "is",
  "was",
  "that",
]);

/** A pop-up phrase that reads as a phrase: not a fragment ending on "at" or "the". */
export function usefulEmphasis(text: string): boolean {
  const words = text
    .trim()
    .replace(/[.,;:!?]+$/, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length || words.join(" ").length < 3) return false;
  return (
    !LOOSE_END.has(words[words.length - 1]!.toLowerCase()) &&
    !LOOSE_END.has(words[0]!.toLowerCase())
  );
}

/** Game sound sits well under the narrator and fades in and out at each cut so a cut never pops. */
export const GAME_SOUND_VOLUME = 0.16;
export function gameSoundVolume(
  frame: number,
  frames: number,
  fade = 8,
): number {
  const edge = Math.min(1, frame / fade, (frames - frame) / fade);
  return GAME_SOUND_VOLUME * Math.max(0, edge);
}

/**
 * Entries a plan leaves thin: on the branded plate for more than 15 s, or showing one clip or still more
 * than three times. GTA Advance sat on the plate for 70 s and Liberty City Stories looped its clips
 * (GTA ranking, 23 Oct 2026); the render step tops such entries up before rendering.
 */
export function planGaps(
  plan: LongPlan,
  segments: Segment[],
  takeEntry?: number,
  /** LONG_SAME_PICTURE_MAX_SECONDS: an entry holding one still longer than this is thin too, whatever else it shows. */
  holdMaxSeconds = 0,
  /** The plan's pictures: given, every copy of one picture counts as one (./stillcap.ts pictureKey). */
  images?: Array<{ file?: string; sourceUrl?: string }>,
): Array<{ entry: number; plateSeconds: number; maxRepeat: number }> {
  const held = new Set<number>();
  const by = new Map<number, { plate: number; uses: Map<string, number> }>();
  for (const s of plan.shots) {
    if (segments[s.segment]?.kind !== "beat") continue;
    const e = entryOf(segments, s.segment, takeEntry);
    if (e === undefined) continue;
    const g = by.get(e) ?? by.set(e, { plate: 0, uses: new Map() }).get(e)!;
    if (
      holdMaxSeconds > 0 &&
      s.media.type === "image" &&
      s.end - s.start > holdMaxSeconds * plan.fps
    )
      held.add(e);
    if (s.media.type === "plate") g.plate += s.end - s.start;
    else {
      const k =
        s.media.type === "image" && images?.[s.media.index]
          ? pictureKey(images[s.media.index]!)
          : `${s.media.type}${s.media.index}`;
      g.uses.set(k, (g.uses.get(k) ?? 0) + 1);
    }
  }
  return [...by]
    .map(([entry, g]) => ({
      entry,
      plateSeconds: Math.round(g.plate / plan.fps),
      maxRepeat: Math.max(0, ...g.uses.values()),
    }))
    .filter(
      (x) =>
        x.plateSeconds > 15 ||
        // With the same-picture rule on, a picture back a third time is already one too many.
        x.maxRepeat > (holdMaxSeconds > 0 ? 2 : 3) ||
        held.has(x.entry),
    );
}

/**
 * Whether the person a sentence names is actually on screen while its name tag would show: a shot in the span
 * plays a photo or portrait picked for that sentence. 30 Oct 2026 review: "KEITH HAMILTON" was drawn with an
 * arrow onto a road in GTA 1 gameplay; a name tag belongs on the person, as a human editor would place it.
 */
export function personOnScreen(
  shots: LongShot[],
  images: Array<{ kind: string; beatIndex?: number; moment?: number }>,
  entry: number,
  moment: number,
  from: number,
  len: number,
): boolean {
  return shots.some((s) => {
    if (s.media.type !== "image" || s.end <= from || s.start >= from + len)
      return false;
    const im = images[s.media.index];
    return (
      !!im &&
      im.beatIndex === entry &&
      im.moment === moment &&
      (im.kind === "photo" || im.kind === "portrait")
    );
  });
}
