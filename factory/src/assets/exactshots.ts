// Exact shots (owner, 5 Dec 2026: "It talks about Gordon's tram going by, that should be shown"). For each line of a
// long ranking, the moment its brief names (src/editorial/linebrief.ts) is looked up in a scene index of that game,
// built from a full playthrough or game movie (src/sceneindex: Whisper's timed dialogue, the local vision model's shot
// descriptions, the upload's chapters), and cut from a whole local copy of that upload (the YouTube library or the
// index's own proxy): no request per line. The fallback order is the brief's: the exact moment, then the same kind of
// scene in that game (a looser match), then that game's own moving footage the video already holds (sameGamePins),
// and only then whatever the planner gave it. Every cut is screened like any other clip (text, facecam, dark frames)
// and its middle frame must show the line's thing to the local vision model; the spoiler guard and a remake's own
// index rule apply as on the cutscene path. The clip then plays over its whole sentence (pinExactShots).

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG, FFPROBE } from "../lib/bin.ts";
import { planIndexedClips } from "../sceneindex/footage.ts";
import type { SceneIndex, SceneShot } from "../sceneindex/schema.ts";
import type { LineBrief } from "../editorial/linebrief.ts";
import type { LongPlan, LongShot } from "../render/longplan.ts";
import { canonicalGame } from "../sceneindex/gamenames.ts";
import type { FootageTarget } from "./clipscore.ts";

const run = promisify(execFile);

/** An index hit this sure is the moment itself; between the two, the same kind of scene in that game. */
export const EXACT_CONFIDENCE = 0.45;
export const LOOSE_CONFIDENCE = 0.2;
/** The longest one exact clip runs over its sentence. */
export const EXACT_MAX_SECONDS = 9;
/** Cut this much past the window, so a clip never runs out under its pin. */
export const CUT_SPARE_SECONDS = 1;

export interface ExactPick {
  /** The brief's place in the list it came from. */
  line: number;
  game: string;
  videoId: string;
  /** Seconds into the source. */
  from: number;
  seconds: number;
  confidence: number;
  how: "exact" | "loose";
  label: string;
  quote?: string;
}

/** A stretch of a source already on screen in the video (a clip it holds), in source seconds. */
export interface TakenSpan {
  videoId: string;
  from: number;
  to: number;
}

/** The brief as the index lookup's target (pure): the line itself, what to show, and its search words. */
export function briefTarget(b: LineBrief, i: number): FootageTarget {
  return {
    key: `line:${i}`,
    text: `${b.text} (show: ${b.show})`,
    want: "gameplay",
    energy: "medium",
    keywords: b.keywords
      .filter((k) => canonicalGame(k) !== canonicalGame(b.game ?? ""))
      .slice(0, 4),
  };
}

/**
 * How long a clip from `from` may run, up to `want` (pure): on past its own shot's cut into the next shots of the
 * playthrough (the same moment going on), but never into a blank, menu or loading shot, nor past the source's end.
 */
export function runLength(
  index: Pick<SceneIndex, "shots" | "source">,
  from: number,
  want: number,
): number {
  let end = Math.min(from + want, index.source.duration || from + want);
  for (const s of index.shots)
    if (s.start > from && s.start < end && (s.blank || s.menu)) end = s.start;
  return Math.max(0, end - from);
}

/**
 * The moment each line's brief names, from its game's scene index (pure): lines in order, no stretch of a source twice
 * (overlap with what the video already holds counts too), the exact match when the index is sure, else a looser one of
 * the same game. Lines without a game, without a timing, with no index for their game, or with nothing found get no
 * pick and keep their picture. `allow` is the caller's spoiler guard; `capSeconds` a game's footage allowance.
 */
export function exactPicks(
  briefs: readonly LineBrief[],
  times: ReadonlyArray<{ start: number; end: number }>,
  indexes: ReadonlyMap<string, SceneIndex>,
  o: {
    skip?: (b: LineBrief, i: number) => boolean;
    exact?: number;
    loose?: number;
    allow?: (index: SceneIndex, shot: SceneShot, line: number) => boolean;
    taken?: readonly TakenSpan[];
    capSeconds?: (game: string) => number | undefined;
  } = {},
): ExactPick[] {
  const exact = o.exact ?? EXACT_CONFIDENCE;
  const loose = o.loose ?? LOOSE_CONFIDENCE;
  const taken: TakenSpan[] = [...(o.taken ?? [])];
  const spent = new Map<string, number>();
  const out: ExactPick[] = [];
  for (const [i, b] of briefs.entries()) {
    const t = times[i];
    if (
      b.kind === "generic" ||
      !b.game ||
      !t ||
      t.end - t.start < 1 ||
      o.skip?.(b, i)
    )
      continue;
    const index = [...indexes.entries()].find(
      ([g]) => canonicalGame(g) === canonicalGame(b.game!),
    )?.[1];
    if (!index) continue;
    const cap = o.capSeconds?.(index.game);
    const left =
      cap === undefined ? Infinity : cap - (spent.get(index.game) ?? 0);
    const want = Math.min(EXACT_MAX_SECONDS, t.end - t.start, left);
    if (want < 1.5) continue;
    const id = index.source.videoId;
    const free = (from: number, to: number) =>
      taken.every((x) => x.videoId !== id || to <= x.from || from >= x.to);
    const allow = (shot: SceneShot) =>
      free(shot.start, Math.min(shot.start + want, shot.end + want)) &&
      (o.allow?.(index, shot, i) ?? true);
    const pickAt = (min: number) =>
      planIndexedClips(index, [briefTarget(b, i)], {
        maxClips: 1,
        maxSeconds: want,
        minConfidence: min,
        clipSeconds: want,
        allow,
        gameTitle: b.game,
      })[0];
    const hit = pickAt(exact) ?? pickAt(loose);
    if (!hit) continue;
    const seconds = Math.max(hit.seconds, runLength(index, hit.from, want));
    if (seconds < 1.5 || !free(hit.from, hit.from + seconds)) continue;
    taken.push({ videoId: id, from: hit.from, to: hit.from + seconds });
    spent.set(index.game, (spent.get(index.game) ?? 0) + seconds);
    out.push({
      line: i,
      game: index.game,
      videoId: id,
      from: hit.from,
      seconds,
      confidence: hit.confidence,
      how: hit.confidence >= exact ? "exact" : "loose",
      label: hit.label,
      ...(hit.quote ? { quote: hit.quote } : {}),
    });
  }
  return out;
}

/** ffmpeg arguments for one exact clip from a local whole copy (pure): frame-accurate, muted, 1080p at most, 30 fps. */
export function exactCutArgs(
  source: string,
  from: number,
  seconds: number,
  dest: string,
): string[] {
  return [
    "-y",
    "-v",
    "error",
    "-ss",
    from.toFixed(2),
    "-i",
    source,
    "-t",
    seconds.toFixed(2),
    "-an",
    "-vf",
    "scale=-2:'min(1080,ih)',fps=30",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    dest,
  ];
}

/** Cuts a pick from its local copy, a second spare past its window; the file name says which line and moment it is. */
export async function cutExact(
  pick: ExactPick,
  source: string,
  dir: string,
): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(
    dir,
    `exact_${pick.line}_${pick.videoId}_${Math.round(pick.from)}.mp4`,
  );
  await run(
    FFMPEG,
    exactCutArgs(source, pick.from, pick.seconds + CUT_SPARE_SECONDS, dest),
    { timeout: 180_000 },
  );
  return dest;
}

/** A clip file's real length in seconds (0 when it cannot be read). */
export async function probeSeconds(file: string): Promise<number> {
  try {
    const { stdout } = await run(
      FFPROBE,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        file,
      ],
      { timeout: 30_000 },
    );
    return Number(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

/**
 * The plan with each pinned clip over its window (pure): the shots under [start, end) are cut away (a shot straddling an
 * edge keeps its part outside) and one clip shot takes the window. Windows are in seconds; clips are indexes into the
 * plan's clip list; `frames` is how long the clip runs, and a pin never plays past it. A neighbour's sliver under half a
 * second is taken into the pin only when the clip runs long enough; otherwise the neighbour keeps it.
 */
export function pinExactShots(
  plan: LongPlan,
  pins: ReadonlyArray<{
    start: number;
    end: number;
    clip: number;
    frames?: number;
  }>,
): LongPlan {
  let shots: LongShot[] = [...plan.shots];
  const sliver = Math.round(plan.fps / 2);
  for (const p of [...pins].sort((a, b) => a.start - b.start)) {
    const max = p.frames ?? Infinity;
    let from = Math.round(p.start * plan.fps);
    let to = Math.min(Math.round(p.end * plan.fps), from + max);
    if (to - from < plan.fps) continue;
    const next: LongShot[] = [];
    let segment: number | undefined;
    for (const s of shots) {
      if (s.end <= from || s.start >= to) {
        next.push(s);
        continue;
      }
      segment ??= s.segment;
      if (s.start < from) {
        if (from - s.start < sliver && to - s.start <= max) from = s.start;
        else next.push({ ...s, end: from });
      }
      if (s.end > to) {
        if (s.end - to < sliver && s.end - from <= max) to = s.end;
        else
          next.push({
            ...s,
            start: to,
            ...(s.media.type === "clip"
              ? {
                  media: {
                    ...s.media,
                    from: (s.media.from ?? 0) + (to - s.start),
                  },
                }
              : {}),
          });
      }
    }
    next.push({
      start: from,
      end: to,
      segment: segment ?? 0,
      media: { type: "clip", index: p.clip },
      move: "pushPan",
    });
    shots = next.sort((a, b) => a.start - b.start);
  }
  return { ...plan, shots };
}

/** A whole local copy of a video: the YouTube library's own (src/lib/ytwhole.ts), else the index's proxy. */
export async function localCopyOf(
  index: SceneIndex,
  dataDir: string,
): Promise<string | undefined> {
  const { libraries, readEntry, wholeSettings } =
    await import("../lib/ytwhole.ts");
  for (const lib of libraries(wholeSettings())) {
    const e = readEntry(lib.dir, index.source.videoId);
    if (e) return path.join(lib.dir, e.file);
  }
  if (index.proxy?.released) return undefined;
  const { sceneIndexDir } = await import("../sceneindex/schema.ts");
  const proxy = path.join(
    sceneIndexDir(dataDir, index.game),
    index.proxy?.file || "proxy.mp4",
  );
  return (await fs.stat(proxy).catch(() => undefined))?.isFile()
    ? proxy
    : undefined;
}

/** One exact clip as the episode's clip record, and where it plays. */
export interface ExactClip {
  file: string;
  sourceUrl: string;
  provenance: string;
  credit: string;
  durationSeconds: number;
  beatIndex?: number;
  moment?: number;
  reason: string;
  startSeconds: number;
  youtubeSource: { videoId: string; title: string; uploader: string };
  span: { source: string; from: number; to: number };
}

export interface ExactShots {
  clips: ExactClip[];
  /** Each clip's window on the narration (seconds), by its file. */
  pins: Array<{ start: number; end: number; file: string }>;
  picks: ExactPick[];
  /** Picks whose cut the screen or the picture check refused. */
  refused: number;
  /** Picks the check could not judge (the vision model paused or down): the caller may gather again later. */
  unchecked: number;
  /** Lines that wanted a game's moment. */
  wanted: number;
  games: { indexed: string[]; missing: string[] };
}

/**
 * The exact shots of a long ranking: each line's brief looked up in its game's scene index and cut from a local copy.
 * An entry's first sentence keeps its art under the rank card. Nothing is fetched: a game with no index (or whose index
 * is of another edition), or no local copy, is listed as missing and its lines keep their pictures. A cut the screen or
 * the picture check refuses is removed and its line keeps its picture.
 */
export async function gatherExactShots(o: {
  briefs: LineBrief[];
  times: Array<{ start: number; end: number }>;
  dataDir: string;
  episodeDir: string;
  /** Seconds of narration to cover (a proof of the opening); unset: the whole video. */
  until?: number;
  /** Whether a game is a recent release (its remake's index then fits, src/sceneindex/footage.ts indexFitsRelease). */
  recent?: (game: string) => boolean;
  allow?: (index: SceneIndex, shot: SceneShot, line: number) => boolean;
  taken?: readonly TakenSpan[];
  capSeconds?: (game: string) => number | undefined;
  /** The cut's screen and picture check; unset: every cut is kept (tests, and the offline proof's dry table). */
  check?: (file: string, b: LineBrief, seconds: number) => Promise<boolean | undefined>;
  /** Lines starting before this second play at most `openingMax` seconds of one clip (LONG_OPENING_CONTRACT=fix). */
  opening?: { until: number; max: number };
  loadIndex?: (game: string) => Promise<SceneIndex | undefined>;
  sourceOf?: (index: SceneIndex) => Promise<string | undefined>;
  cut?: (pick: ExactPick, source: string, dir: string) => Promise<string>;
  probe?: (file: string) => Promise<number>;
}): Promise<ExactShots> {
  const { loadSceneIndex } = await import("../sceneindex/schema.ts");
  const { indexFitsRelease } = await import("../sceneindex/footage.ts");
  const load =
    o.loadIndex ??
    ((g: string) => loadSceneIndex(o.dataDir, g).catch(() => undefined));
  const inRange = (i: number) =>
    o.until === undefined || (o.times[i]?.start ?? 0) < o.until;
  const wanted = o.briefs.filter(
    (b, i) => b.kind !== "generic" && b.game && inRange(i),
  );
  const games = [...new Set(wanted.map((b) => b.game!))];
  const indexes = new Map<string, SceneIndex>();
  const sources = new Map<string, string>();
  const missing: string[] = [];
  for (const g of games) {
    const index = await load(g);
    const fits = index && indexFitsRelease(index, o.recent?.(g) ?? false);
    const source = fits
      ? await (o.sourceOf ?? ((x: SceneIndex) => localCopyOf(x, o.dataDir)))(
          index,
        )
      : undefined;
    if (index && source) {
      indexes.set(g, index);
      sources.set(index.source.videoId, source);
    } else missing.push(g);
  }
  const times = o.opening
    ? o.times.map((t) =>
        t.start < o.opening!.until
          ? { start: t.start, end: Math.min(t.end, t.start + o.opening!.max) }
          : t,
      )
    : o.times;
  const picks = exactPicks(o.briefs, times, indexes, {
    skip: (b, i) => (b.entry !== undefined && b.sentence === 0) || !inRange(i),
    ...(o.allow ? { allow: o.allow } : {}),
    ...(o.taken ? { taken: o.taken } : {}),
    ...(o.capSeconds ? { capSeconds: o.capSeconds } : {}),
  });
  const clips: ExactClip[] = [];
  const pins: ExactShots["pins"] = [];
  const dir = path.join(o.episodeDir, "exact");
  let refused = 0;
  let unchecked = 0;
  for (const p of picks) {
    const b = o.briefs[p.line]!;
    const index = [...indexes.values()].find(
      (x) => x.source.videoId === p.videoId,
    )!;
    const src = index.source;
    let file: string;
    try {
      file = await (o.cut ?? cutExact)(p, sources.get(p.videoId)!, dir);
    } catch {
      continue;
    }
    const real = o.probe
      ? await o.probe(file)
      : o.cut
        ? p.seconds + CUT_SPARE_SECONDS
        : await probeSeconds(file);
    const verdict = real < 1.5 ? false : o.check ? await o.check(file, b, Math.min(real, p.seconds)).catch(() => undefined) : true;
    if (verdict !== true) {
      if (verdict === undefined) unchecked++;
      else refused++;
      await fs.rm(file, { force: true }).catch(() => undefined);
      continue;
    }
    const rel = path.relative(o.episodeDir, file).split(path.sep).join("/");
    const url = `https://www.youtube.com/watch?v=${p.videoId}`;
    clips.push({
      file: rel,
      sourceUrl: url,
      provenance: `Exact shot of "${index.game}" for "${b.text.slice(0, 80)}": "${src.title}" by ${src.uploader} (${url}), ${p.seconds.toFixed(1)}s at ${p.from.toFixed(1)}s of the ${src.kind}, muted; scene index match "${p.label}" (confidence ${p.confidence.toFixed(2)}, ${p.how})`,
      credit: `${index.game.toUpperCase().slice(0, 40)} / ${src.uploader.toUpperCase().slice(0, 30)} VIA YOUTUBE`,
      // The spare second stays in the file but not in the record: the planner never plays into what runLength stopped before.
      durationSeconds: Math.min(real, p.seconds + 0.3),
      ...(b.entry !== undefined
        ? { beatIndex: b.entry, moment: b.sentence }
        : {}),
      reason:
        `exact shot: ${p.how} (${p.confidence.toFixed(2)}) ${p.label}`.slice(
          0,
          200,
        ),
      startSeconds: p.from,
      youtubeSource: {
        videoId: p.videoId,
        title: src.title,
        uploader: src.uploader,
      },
      span: { source: url, from: p.from, to: p.from + p.seconds },
    });
    const t = times[p.line]!;
    pins.push({
      start: t.start,
      end: Math.min(t.end, t.start + p.seconds, t.start + real - 0.2),
      file: rel,
    });
  }
  return {
    clips,
    pins,
    picks,
    refused,
    unchecked,
    wanted: wanted.length,
    games: { indexed: [...indexes.keys()], missing },
  };
}

/** The game a clip shows, from its record (pure): an exact shot's or a cutscene's own game, a trailer's, else its chapter's. */
export function clipGame(
  c: { provenance?: string; beatIndex?: number },
  chapterGame: (beatIndex: number) => string | undefined,
): string | undefined {
  const p = c.provenance ?? "";
  const own =
    /^Exact shot of "([^"]+)"/.exec(p)?.[1] ??
    /^Cutscenes for "([^"]+)"/.exec(p)?.[1] ??
    /^Official Steam trailer "[^"]*" for "([^"]+)"/.exec(p)?.[1];
  return (
    own ?? (c.beatIndex === undefined ? undefined : chapterGame(c.beatIndex))
  );
}

/**
 * The fallback after the exact moment (pure): a line about a game whose picture is a still, a filler visual or another
 * game's footage gets that game's own moving footage the video already holds (its trailer or gameplay clips): a clip
 * the plan has not played yet first, then one not played in the same chapter, for no longer than the clip runs.
 * `clips[k]` is clip k's game, length and whether it may stand in (never stock, a concept sketch or a freeze frame).
 * Pinned lines, generic lines and an entry's first sentence (its card's art) are left alone.
 */
export function sameGamePins(
  plan: Pick<LongPlan, "fps" | "shots">,
  briefs: readonly LineBrief[],
  times: ReadonlyArray<{ start: number; end: number }>,
  clips: ReadonlyArray<{ game?: string; seconds?: number; usable?: boolean }>,
  o: { pinned?: ReadonlySet<number>; until?: number } = {},
): Array<{
  line: number;
  start: number;
  end: number;
  clip: number;
  frames: number;
}> {
  const key = (g: string | undefined) => (g ? canonicalGame(g) : "");
  const segmentsOf = new Map<number, Set<number>>();
  for (const s of plan.shots)
    if (s.media.type === "clip")
      segmentsOf.set(
        s.media.index,
        (segmentsOf.get(s.media.index) ?? new Set()).add(s.segment),
      );
  const out: Array<{
    line: number;
    start: number;
    end: number;
    clip: number;
    frames: number;
  }> = [];
  for (const [i, b] of briefs.entries()) {
    const t = times[i];
    if (
      !t ||
      !b.game ||
      b.kind === "generic" ||
      o.pinned?.has(i) ||
      (b.entry !== undefined && b.sentence === 0)
    )
      continue;
    if (o.until !== undefined && t.start >= o.until) break;
    if (t.end - t.start < 1) continue;
    const f = Math.round(((t.start + t.end) / 2) * plan.fps);
    const shot = plan.shots.find((x) => x.start <= f && f < x.end);
    if (
      shot?.media.type === "clip" &&
      key(clips[shot.media.index]?.game) === key(b.game)
    )
      continue;
    const own = clips
      .map((c, k) => ({
        k,
        game: c.game,
        seconds: c.seconds ?? 0,
        usable: c.usable !== false,
        used: segmentsOf.get(k),
      }))
      .filter(
        (c) =>
          c.usable &&
          key(c.game) === key(b.game) &&
          c.seconds >= 1.5 &&
          !c.used?.has(b.segment),
      )
      .sort((x, y) => (x.used?.size ?? 0) - (y.used?.size ?? 0));
    const pick = own[0];
    if (!pick) continue;
    segmentsOf.set(
      pick.k,
      (segmentsOf.get(pick.k) ?? new Set()).add(b.segment),
    );
    const frames = Math.floor((pick.seconds - 0.2) * plan.fps);
    out.push({
      line: i,
      start: t.start,
      end: Math.min(t.end, t.start + frames / plan.fps),
      clip: pick.k,
      frames,
    });
  }
  return out;
}

/**
 * The cut's screen and picture check (the production `check`): three frames screened like every footage clip (a facecam,
 * an overlay, gore, a suggestive frame, letterboxing, darkness, blur or writing other than the game's own HUD refuse
 * it), then its middle frame must show the line's thing to the local vision model (src/qa/showssaid.ts). Anything that
 * cannot be checked (the model down) is refused: the line keeps its picture rather than an unchecked clip.
 */
export async function screenAndJudge(file: string, b: LineBrief, within?: number): Promise<boolean | undefined> {
  const { screenFrames, rejectReason } = await import("./localvision.ts");
  const { askLocalVision } = await import("../qa/showssaid.ts");
  const seconds = Math.min(await probeSeconds(file), within ?? Infinity);
  if (seconds < 1.5) return false;
  const frames: string[] = [];
  try {
    for (const [k, at] of [0.15, 0.5, 0.85].entries()) {
      const dest = file.replace(/\.mp4$/i, `_chk${k}.jpg`);
      await run(FFMPEG, ["-y", "-v", "error", "-ss", (seconds * at).toFixed(2), "-i", file, "-frames:v", "1", "-q:v", "3", dest], { timeout: 60_000 });
      frames.push(dest);
    }
    const flags = await screenFrames(frames);
    // No verdict (vision paused for a render, or down): unchecked, not refused.
    if (flags.some((f) => !f)) return undefined;
    if (flags.some((f) => f && rejectReason(f) && !(rejectReason(f) === "text on screen" && f.hud))) return false;
    const v = await askLocalVision(frames[1]!, b);
    if (!v.verdict) return undefined;
    return v.verdict === "yes" || v.verdict === "partly";
  } catch {
    return undefined;
  } finally {
    for (const f of frames) await fs.rm(f, { force: true }).catch(() => undefined);
  }
}
