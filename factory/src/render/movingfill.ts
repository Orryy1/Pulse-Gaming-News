// LONG_MOVING_FILL (4 Dec 2026). The owner: "Longforms need to have almost all moving footage constantly - we need to do
// whatever it takes to make sure this happens, constant stills are nowhere near engaging enough" (first asked 12 Nov:
// "nearly all moving footage from start to finish"). The long planner (./longplan.ts) reaches for a still whenever its
// sentence-by-sentence rules find no clip for the line in hand, so a chapter with a minute of footage on disk still
// played most of its runtime on Ken Burns stills: the indie ranking of 3 Dec had 336 s of clips, played 162 s of them
// and sat 74% of its runtime on stills.
//
// This pass runs on the finished plan. Every still or plain-plate shot inside a chapter becomes footage of that
// chapter's own game wherever some is left unseen: a clip tagged to the sentence on screen first, then loose footage
// (harvested cuts and moments matched to no line), then the unseen rest of a clip already shown (a later shot starts
// where the earlier one stopped, LongMedia.from), and only then a clip matched to another of the chapter's lines. No
// stretch of any clip is shown twice, and a cut never follows itself. A picture that only it can show (a named
// character, a face, a real photo, a sketch, an article) stays as a brief accent at the start of its shot. Graphics
// (filler shots) and existing footage shots are left exactly as they are; the cold open and other shots outside a
// chapter too. Pure, so it is tested without a render.

import type { LongPlan, LongShot } from "./longplan.ts";
import { entryOf } from "./longplan.ts";
import type { Segment } from "./timeline.ts";

export interface FillClip {
  durationSeconds?: number;
  beatIndex?: number;
  moment?: number;
  stock?: boolean;
  /** VERSUS_LONG: the old game's footage. A versus video is left as the planner made it. */
  old?: boolean;
  /** "hook": the cold open's own clip. */
  role?: string;
  /** A found cutscene located for one line (its targetKey): it plays only there. */
  cutsceneMatch?: { targetKey?: string };
  /** The clip carries its own sound: a J or L cut may play up to JL_FRAMES either side of its stretch. */
  audio?: boolean;
  /** Footage never free to fill (an in-game reconstruction's clip, an AI motion clip): the planner places it. */
  placed?: boolean;
}

export interface FillImage {
  kind: string;
  named?: string;
  /** The sentence the picture editor matched it to. */
  moment?: number;
}

export interface MovingFillOptions {
  segments: Segment[];
  clips: readonly FillClip[];
  images: readonly FillImage[];
  takeEntry?: number;
  /** Frames a kept accent still holds before footage takes over (LONG_ACCENT_STILL_SECONDS). */
  accentFrames: number;
  /** The shortest footage shot, in frames. */
  minClipFrames: number;
  /** The longest footage shot this pass makes, in frames. */
  maxClipFrames: number;
  /** The sentence (its index in the chapter's shot list) on screen at a frame of a chapter, when known. */
  momentAt?: (frame: number, entry: number) => number | undefined;
  /**
   * Sentences whose picture stays as the planner chose it (a line naming a real person, whose name tag would ride on
   * game footage; a line naming another game, which shows that game's own picture): by chapter and sentence.
   */
  held?: (entry: number, moment: number) => boolean;
  /** Clips showing the same source moment (longplan.ts overlappingClips): spending one spends its twins. */
  twins?: ReadonlyArray<readonly number[]>;
}

export interface MovingFillResult {
  shots: LongShot[];
  /** Still and plate shots touched. */
  replaced: number;
  /** Frames moved from stills and plate to footage. */
  frames: number;
  /** Stills kept as an accent before the footage. */
  accents: number;
  /** Why nothing was done, when nothing was. */
  skipped?: string;
}

/** Kinds of picture only they can show: kept as a brief accent, never swapped out whole. */
export const ACCENT_KINDS = new Set(["character", "portrait", "photo", "sketch", "article"]);

/** Clear frames kept between two stretches of one clip on screen. */
export const STRETCH_GAP = 6;
/** The most a J or L cut moves a clip's sound and picture (src/render/soundfx.ts): a clip with sound keeps this clear. */
export const JL_FRAMES = 18;

type Range = [number, number];

/** The free stretches of [0, total) outside `used` (each kept `gap` frames clear), longest first (pure). */
export function freeStretches(total: number, used: readonly Range[], gap = STRETCH_GAP): Range[] {
  const taken = [...used].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  let at = 0;
  for (const [a, b] of taken) {
    const end = a <= 0 ? 0 : a - gap;
    if (end > at) out.push([at, end]);
    at = Math.max(at, b + gap);
  }
  if (total > at) out.push([at, total]);
  return out.sort((x, y) => y[1] - y[0] - (x[1] - x[0]));
}

/**
 * Lengths that fill `room` frames from stretches of `avail` frames each (pure, greedy in order): each piece between
 * `min` and `max`, never leaving a remainder under `min`. Returns the pieces and the frames left unfilled.
 */
export function splitRoom(room: number, avail: readonly number[], min: number, max: number): { pieces: number[]; left: number } {
  const pieces: number[] = [];
  let left = room;
  for (const a of avail) {
    if (left < min) break;
    let p = Math.min(left, a, max);
    if (p < min) continue;
    const rest = left - p;
    if (rest > 0 && rest < min) {
      // Stretch to the end when the stretch and the cap allow it, else leave room for one more piece.
      if (a >= left && left <= max) p = left;
      else if (p - (min - rest) >= min) p -= min - rest;
    }
    pieces.push(p);
    left -= p;
  }
  return { pieces, left };
}

/**
 * Whether a clip may fill a still under the chapter's sentence `moment` (pure), by the planner's own last-resort rules:
 * never stock, the cold open's clip, a located cutscene, a placed clip (reconstruction, AI motion), and a clip matched
 * to a sentence only on that sentence or once it has gone by (never ahead of the line that names it).
 */
export function freeToFill(c: FillClip, moment: number | undefined): boolean {
  if (c.stock || c.placed || c.role === "hook" || c.cutsceneMatch?.targetKey) return false;
  if (c.moment === undefined) return true;
  return moment !== undefined && c.moment <= moment;
}

/** The plan with its chapters' stills and plate played as their own unseen footage wherever there is some (pure). */
export function fillWithFootage(plan: Pick<LongPlan, "shots" | "fps">, o: MovingFillOptions): MovingFillResult {
  const none = (skipped: string): MovingFillResult => ({ shots: plan.shots, replaced: 0, frames: 0, accents: 0, skipped });
  if (o.clips.some((c) => c.old !== undefined)) return none("versus video");
  const fps = plan.fps || 30;
  const framesOf = (k: number) => Math.max(0, Math.floor((o.clips[k]?.durationSeconds ?? 0) * fps) - 1);
  const used = new Map<number, Range[]>();
  // A clip with sound may be shifted by a J or L cut: what it shows is kept clear that much either side.
  const use = (k: number, a: number, b: number): Range => {
    const pad = o.clips[k]?.audio ? JL_FRAMES : 0;
    const r: Range = [a - pad, b + pad];
    used.set(k, [...(used.get(k) ?? []), r]);
    for (const j of o.twins?.[k] ?? []) used.set(j, [...(used.get(j) ?? []), [0, framesOf(j) + STRETCH_GAP]]);
    return r;
  };
  for (const sh of plan.shots)
    if (sh.media.type === "clip") use(sh.media.index, sh.media.from ?? 0, (sh.media.from ?? 0) + (sh.end - sh.start));
  const byEntry = new Map<number, number[]>();
  o.clips.forEach((c, k) => {
    if (c.stock || c.placed || c.beatIndex === undefined || framesOf(k) < o.minClipFrames) return;
    byEntry.set(c.beatIndex, [...(byEntry.get(c.beatIndex) ?? []), k]);
  });
  if (!byEntry.size) return none("no chapter footage");
  // The best unseen stretch for a frame of a chapter, after the clip just shown (never itself, unless it carries on).
  const pick = (entry: number, frame: number, prev?: { k: number; end: number }) => {
    const moment = o.momentAt?.(frame, entry);
    let best: { k: number; s: Range; rank: number } | undefined;
    for (const k of byEntry.get(entry) ?? []) {
      const c = o.clips[k]!;
      if (!freeToFill(c, moment)) continue;
      const fresh = !used.has(k);
      const rank = c.moment !== undefined && c.moment === moment ? (fresh ? 0 : 2) : c.moment === undefined ? (fresh ? 1 : 3) : fresh ? 4 : 5;
      for (const free of freeStretches(framesOf(k), used.get(k) ?? [])) {
        // The clip just shown only carries straight on from where it stopped (the gap kept after it is no gap then).
        const carry = prev && prev.k === k && !c.audio;
        if (prev && prev.k === k && !carry) break;
        if (carry && (free[0] < prev.end || free[0] - prev.end > STRETCH_GAP)) continue;
        const s: Range = carry ? [prev.end, free[1]] : free;
        if (s[1] - s[0] < o.minClipFrames) continue;
        if (!best || rank < best.rank || (rank === best.rank && s[1] - s[0] > best.s[1] - best.s[0])) best = { k, s, rank };
        break; // stretches come longest first
      }
    }
    return best;
  };
  // Shots the pass never touches: each chapter's opener (the rank card lands over its picture) and the last shot
  // (a documentary's bookend echo of its first picture).
  const keep = new Set<LongShot>();
  const opened = new Set<number>();
  for (const sh of plan.shots) {
    const e = o.segments[sh.segment] ? entryOf(o.segments, sh.segment, o.takeEntry) : undefined;
    if (e !== undefined && !opened.has(e)) {
      opened.add(e);
      keep.add(sh);
    }
  }
  if (plan.shots.length) keep.add(plan.shots.at(-1)!);
  const out: LongShot[] = [];
  let replaced = 0,
    frames = 0,
    accents = 0;
  for (const sh of plan.shots) {
    const still = sh.media.type === "image" || sh.media.type === "plate";
    const entry = still && !keep.has(sh) && o.segments[sh.segment] ? entryOf(o.segments, sh.segment, o.takeEntry) : undefined;
    if (!still || entry === undefined || !byEntry.has(entry)) {
      out.push(sh);
      continue;
    }
    // Every sentence the shot spans (a long still can cover three), read every half second and at its last frame.
    const said: Array<number | undefined> = [];
    for (let f = sh.start; f < sh.end; f += 15) said.push(o.momentAt?.(f, entry));
    said.push(o.momentAt?.(sh.end - 1, entry));
    if (o.held && said.some((m) => m !== undefined && o.held!(entry, m))) {
      out.push(sh);
      continue;
    }
    const img = sh.media.type === "image" ? o.images[sh.media.index] : undefined;
    // Owner, 4 Dec 2026: "clips must demonstrate exactly what the narrator is talking about". A picture matched to the
    // sentence on screen shows its exact subject: it opens the line as a brief accent and footage carries the rest.
    const matched = img?.moment !== undefined && img.moment === said[0];
    const accent = img && (ACCENT_KINDS.has(img.kind) || Boolean(img.named) || matched) ? Math.min(o.accentFrames, sh.end - sh.start) : 0;
    if (accent && sh.end - sh.start - accent < o.minClipFrames) {
      out.push(sh);
      continue;
    }
    const made: Array<{ shot: LongShot; r: Range }> = [];
    let cursor = sh.start + accent;
    const last = out.at(-1);
    let prev = last?.media.type === "clip" ? { k: last.media.index, end: (last.media.from ?? 0) + (last.end - last.start) } : undefined;
    while (sh.end - cursor >= o.minClipFrames) {
      const p = pick(entry, cursor, prev);
      if (!p) break;
      const len = splitRoom(sh.end - cursor, [p.s[1] - p.s[0]], o.minClipFrames, o.maxClipFrames).pieces[0];
      if (!len) break;
      const from = p.s[0];
      const shot: LongShot = {
        start: cursor,
        end: cursor + len,
        segment: sh.segment,
        media: { type: "clip", index: p.k, ...(from > 0 ? { from } : {}) },
        move: sh.move,
      };
      made.push({ shot, r: use(p.k, from, from + len) });
      prev = { k: p.k, end: from + len };
      cursor += len;
    }
    // A sliver of still left at the end: the last piece runs on over it when its stretch allows, else it is given back.
    let left = sh.end - cursor;
    while (left > 0 && left < o.minClipFrames && made.length) {
      const { shot: m, r } = made.at(-1)!;
      const k = m.media.index;
      const from = m.media.from ?? 0;
      const span = m.end - m.start;
      const others = (used.get(k) ?? []).filter((x) => x !== r);
      const pad = o.clips[k]?.audio ? JL_FRAMES : 0;
      const room = freeStretches(framesOf(k), others).find(([a, b]) => a <= from - pad && b >= from + span + left + pad);
      if (room && span + left <= o.maxClipFrames + o.minClipFrames) {
        r[1] += left;
        m.end += left;
        cursor += left;
        left = 0;
        break;
      }
      made.pop();
      used.set(k, others);
      cursor -= span;
      left += span;
    }
    if (!made.length) {
      out.push(sh);
      continue;
    }
    replaced++;
    // What footage could not fill joins the accent at the start, so the picture is shown once, not either side.
    const rest = sh.end - cursor;
    for (const { shot } of made) {
      shot.start += rest;
      shot.end += rest;
    }
    frames += made.reduce((n, { shot }) => n + (shot.end - shot.start), 0);
    if (accent) accents++;
    if (accent + rest > 0) out.push({ ...sh, end: sh.start + accent + rest });
    out.push(...made.map((x) => x.shot));
  }
  return { shots: out, replaced, frames, accents };
}

/** The sentence on screen at a frame of a chapter, from the plan's sentence windows (seconds) (pure). */
export function momentAtFrame(
  windows: ReadonlyArray<{ entry: number; moment: number; start: number; end: number }>,
  fps: number,
): (frame: number, entry: number) => number | undefined {
  return (frame, entry) => {
    const t = frame / fps;
    let best: { moment: number; start: number } | undefined;
    for (const w of windows)
      if (w.entry === entry && w.start <= t + 1e-6 && (!best || w.start > best.start)) best = { moment: w.moment, start: w.start };
    return best?.moment;
  };
}

/**
 * LONG_MOVING_MIN's choice (pure): the chapters under the moving share, thinnest first (the longer of two equally thin),
 * at most `most` of them. The cold open and other stretches outside a chapter are not chapters.
 */
export function thinChapters(
  chapters: ReadonlyArray<{ entry: number | null; seconds: number; movingShare: number }>,
  min: number,
  most: number,
): Array<{ entry: number; seconds: number; movingShare: number }> {
  return chapters
    .filter((c): c is { entry: number; seconds: number; movingShare: number } => c.entry !== null && c.seconds > 0 && c.movingShare < min)
    .sort((a, b) => a.movingShare - b.movingShare || b.seconds - a.seconds)
    .slice(0, Math.max(0, most));
}

/**
 * How much of the chapters' runtime shows a picture or clip matched to the sentence on screen (pure): each chapter
 * shot counted by its length, matched when its clip, still or graphic was chosen for the sentence at its middle frame.
 * A proxy for "the clip shows exactly what the line says", measured on the plan with no model call.
 */
export function matchedShare(
  plan: Pick<LongPlan, "shots" | "fps">,
  o: Pick<MovingFillOptions, "segments" | "takeEntry" | "momentAt"> & {
    clips: ReadonlyArray<{ moment?: number }>;
    images: ReadonlyArray<{ moment?: number }>;
  },
): number {
  let all = 0,
    hit = 0;
  for (const sh of plan.shots) {
    const entry = o.segments[sh.segment] ? entryOf(o.segments, sh.segment, o.takeEntry) : undefined;
    if (entry === undefined) continue;
    const len = sh.end - sh.start;
    all += len;
    const said = o.momentAt?.(Math.floor((sh.start + sh.end) / 2), entry);
    const m =
      sh.media.type === "clip"
        ? o.clips[sh.media.index]?.moment
        : sh.media.type === "image"
          ? o.images[sh.media.index]?.moment
          : sh.media.type === "filler"
            ? sh.media.index
            : undefined;
    if (said !== undefined && m === said) hit += len;
  }
  return all ? Math.round((hit / all) * 1000) / 1000 : 0;
}
