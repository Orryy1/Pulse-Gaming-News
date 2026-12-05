// Beat-aware footage. Each official trailer is downloaded once, a keyframe is
// read every 1.5 s with its brightness and motion, and every narration line
// is matched to the moment that shows what it names: the model picks when a
// key is available, a motion rule picks otherwise. The chosen moments are
// cut as 4.8 s muted clips tagged with the beat they belong to, so the render
// planner lays each under the words that describe it.

import fs from "node:fs/promises";
import path from "node:path";
import { runCapped } from "../lib/child.ts";
import { z } from "zod";
import { FFMPEG } from "../lib/bin.ts";
import { errorMessage, fetchWithTimeout, log } from "../lib/util.ts";
import type { Llm, LlmContent } from "../editorial/llm.ts";
import { adUnsafe, screenFrames, type FrameFlags } from "./localvision.ts";
import { frameKey, sourceKey } from "./screencache.ts";
import { isVisionPaused } from "./visionrelay.ts";
import { clipBigText } from "./cliptext.ts";
import type { Script } from "../editorial/schema.ts";
import {
  parseMediaPlaylist,
  pickVariant,
  type SteamApp,
  type VisualAsset,
} from "./steam.ts";
import { intermediateVideoArgs } from "../lib/videoenc.ts";

// Every child (yt-dlp, ffmpeg) runs under the download cap and is killed on overrun (src/lib/child.ts).
const run = runCapped;

export const CLIP_SECONDS = 4.8;
export const MIN_CLIP_SECONDS = 1.6; // a shot shorter than this cannot carry a line (the planner's shortest shot is 1.5 s)
export const CANDIDATE_STEP = 1.5;
const MAX_CANDIDATES_TO_MODEL = 32; // 16 until 29 Oct 2026: too few for sixteen sentence targets at once // clean frames only, after the local screen
const LOCAL_SCREEN_MAX = 120;
const QUIET_KINDS = new Set([
  "stat",
  "date",
  "timeline",
  "compare",
  "countdown",
  "price",
  "score",
]);

export type FootageWant =
  | "gameplay"
  | "cinematic"
  | "character"
  | "world"
  | "vehicle"
  | "ui"
  | "calm"
  | "none";

/** One line of narration that wants a picture. */
export interface FootageTarget {
  key: string; // "hook" | "beat:0" | "beat:1" ... | "take" | "loop" (the last two are untagged: the planner uses them where it likes)
  text: string;
  want: FootageWant;
  energy: "high" | "medium" | "low";
  keywords: string[];
  /**
   * A retrospective's story chapter (src/editorial/retrospective.ts): its act's stretch of the scene index's source,
   * in seconds, and where in it this line falls (0 to 1, the line's place in the chapter). The scene index looks only
   * inside it, so the story is shown in its own scenes and in order.
   */
  within?: { from: number; to: number; at?: number; broll?: boolean };
  /** The game this line is about when it is not the job's own (src/editorial/linebrief.ts lineGames; LONG_LINE_GAMES). */
  game?: string;
}

/** A keyframe inside a trailer. */
export interface Candidate {
  index: number;
  movie: number;
  time: number; // seconds into the trailer
  luma: number; // 0-255 mean brightness
  motion: number; // 0-255 mean frame difference
  frame: string; // jpeg path
  nextCut?: number; // seconds: the first shot change after `time`, if the trailer was scanned for cuts
  nextCut2?: number; // seconds: the shot change after that one
  laterCuts?: number[]; // seconds: the next few shot changes after nextCut2, for a run of fast cuts
}

/** At most this many of the trailer's own cuts inside one clip. */
export const MAX_CUTS_INSIDE = 3;

/** A trailer shot shorter than this may carry the trailer's own next cut inside the clip (one, never more). */
export const SHORT_SHOT_SECONDS = 3.0;

export interface Assignment {
  key: string;
  candidate: number;
  confidence: number;
  reason: string;
  label?: string;
}

/** Hook and beats that want footage, in on-screen order; the take stays on the hero still for the loop. */
export function targetsFor(script: Script): FootageTarget[] {
  const out: FootageTarget[] = [];
  const hookWant = script.hook_footage?.want ?? "gameplay";
  if (hookWant !== "none")
    out.push({
      key: "hook",
      text: script.hook,
      want: hookWant,
      energy: "high",
      keywords: script.hook_footage?.keywords ?? [],
    });
  script.beats.forEach((b, i) => {
    const want =
      b.footage?.want ?? (QUIET_KINDS.has(b.visual.kind) ? "calm" : "gameplay");
    if (want === "none") return;
    out.push({
      key: `beat:${i}`,
      text: b.narration,
      want,
      energy:
        QUIET_KINDS.has(b.visual.kind) || want === "calm" ? "low" : "medium",
      keywords: b.footage?.keywords ?? [],
    });
  });
  // The verdict and the closing line get moments of their own, so the Short stays on moving footage
  // to the end instead of falling back to the hero still (24 Oct 2026: footage ran under a third of a Short).
  if (script.pulse_take?.narration?.trim())
    out.push({
      key: "take",
      text: script.pulse_take.narration,
      want: "gameplay",
      energy: "medium",
      keywords: script.hook_footage?.keywords?.slice(0, 2) ?? [],
    });
  if (script.loop_line?.trim())
    out.push({
      key: "loop",
      text: script.loop_line,
      want: "cinematic",
      energy: "medium",
      keywords: [],
    });
  return out;
}

/** The mean difference between consecutive frames of a clip (0-255, sampled at 10 fps); undefined when ffmpeg cannot say. */
export async function segmentMotion(file: string): Promise<number | undefined> {
  try {
    const { stderr, stdout } = await run(
      FFMPEG,
      ["-hide_banner", "-i", file, "-vf", "fps=10,scale=160:-2,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"],
      { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
    );
    const vals = [...String(stdout || stderr).matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
  } catch {
    return undefined;
  }
}

/** Below this mean brightness a frame reads as black on a phone or TV. */
export const DARK_LUMA = 24;

/** The darkest of a clip's frames, sampled four times a second; undefined when ffmpeg cannot say. */
export async function darkestLuma(file: string): Promise<number | undefined> {
  try {
    const { stderr, stdout } = await run(
      FFMPEG,
      [
        "-hide_banner",
        "-i",
        file,
        "-vf",
        "fps=4,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-",
        "-f",
        "null",
        "-",
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    const frames = parseSignalStats(`${stdout}\n${stderr}`);
    return frames.length ? Math.min(...frames.map((f) => f.luma)) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Every frame's mean brightness, in order (13 Nov 2026): darkestLuma samples four frames a second and missed a
 * cutscene's fade to black in its last four frames, which played as a black flash in the San Andreas proof.
 */
export async function frameLumas(file: string): Promise<number[]> {
  try {
    const { stderr, stdout } = await run(
      FFMPEG,
      ["-hide_banner", "-i", file, "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"],
      { maxBuffer: 32 * 1024 * 1024 },
    );
    return parseSignalStats(`${stdout}\n${stderr}`).map((f) => f.luma);
  } catch {
    return [];
  }
}

/** The longest run of frames at `floor` brightness or more, as [start, end) frame numbers (pure); undefined for none. */
export function brightRun(lumas: readonly number[], floor = DARK_LUMA): { start: number; end: number } | undefined {
  let best: { start: number; end: number } | undefined;
  let from = -1;
  for (let i = 0; i <= lumas.length; i++) {
    const ok = i < lumas.length && lumas[i]! >= floor;
    if (ok && from < 0) from = i;
    if (!ok && from >= 0) {
      if (!best || i - from > best.end - best.start) best = { start: from, end: i };
      from = -1;
    }
  }
  return best;
}

/** Parses ffmpeg's metadata=print output into per-frame brightness and motion. */
export function parseSignalStats(
  text: string,
): Array<{ time: number; luma: number; motion: number; scene?: number }> {
  const out: Array<{
    time: number;
    luma: number;
    motion: number;
    scene?: number;
  }> = [];
  let cur:
    | { time: number; luma: number; motion: number; scene?: number }
    | undefined;
  for (const line of text.split(/\r?\n/)) {
    const f = line.match(/^frame:\d+\s+pts:\S+\s+pts_time:([\d.]+)/);
    if (f) {
      if (cur) out.push(cur);
      cur = { time: Number(f[1]), luma: 0, motion: 0 };
      continue;
    }
    const y = line.match(/lavfi\.signalstats\.YAVG=([\d.]+)/);
    if (y && cur) cur.luma = Number(y[1]);
    const d = line.match(/lavfi\.signalstats\.YDIF=([\d.]+)/);
    if (d && cur) cur.motion = Number(d[1]);
    const sc = line.match(/lavfi\.scene_score=([\d.]+)/);
    if (sc && cur) cur.scene = Number(sc[1]);
  }
  if (cur) out.push(cur);
  return out;
}

/** Keyframes past the rating boards and before the end slate, neither black nor blown out, however fast the trailer cuts. */
export function fittingCandidates(
  all: Candidate[],
  totalSeconds: number,
  clipSeconds = CLIP_SECONDS,
): Candidate[] {
  const lead =
    totalSeconds > 60
      ? Math.max(22, totalSeconds * 0.15)
      : Math.max(10, totalSeconds * 0.2);
  const tail = totalSeconds > 60 ? 12 : 8;
  return all.filter(
    (c) =>
      c.time >= lead &&
      c.time + clipSeconds <= totalSeconds - tail &&
      c.luma >= 38 &&
      c.luma <= 230,
  );
}

/** Keyframes that could open a clip: past the rating boards, before the end slate, neither black nor blown out. */
export function usableCandidates(
  all: Candidate[],
  totalSeconds: number,
  clipSeconds = CLIP_SECONDS,
): Candidate[] {
  const fits = fittingCandidates(all, totalSeconds, clipSeconds);
  // A clip that changes shot right under the words it was chosen for no longer shows what they say:
  // its own first shot must be long enough to carry a line, whatever follows it.
  const whole = fits.filter(
    (c) => ownShotSeconds(c, clipSeconds) >= MIN_CLIP_SECONDS,
  );
  return whole.length >= 4 ? whole : fits;
}

/** How long the shot that opens at this moment runs before the trailer cuts. */
export function ownShotSeconds(
  c: Candidate,
  clipSeconds = CLIP_SECONDS,
): number {
  return c.nextCut === undefined
    ? clipSeconds
    : Math.min(clipSeconds, Math.max(0, c.nextCut - c.time - 0.2));
}

/** How long a clip opening at this moment runs: its own shot, or through one trailer cut when that shot is short. */
export function shotLength(c: Candidate, clipSeconds = CLIP_SECONDS): number {
  if (c.nextCut === undefined) return clipSeconds;
  const own = Math.max(0, c.nextCut - c.time - 0.2);
  if (own >= SHORT_SHOT_SECONDS) return Math.min(clipSeconds, own);
  // Trailers cut every couple of seconds; a clip that stopped at each one ran about 2 s and a Short fell
  // back to stills for the rest of each line (24 Oct 2026: 6 moments, 14 s of footage in 41 s). One of
  // the trailer's own cuts inside the clip reads as trailer footage does everywhere else.
  if (c.nextCut2 === undefined) return clipSeconds;
  // A run of fast cuts: keep going (at most three inside) until the clip is long enough to carry its line.
  let len = Math.max(own, c.nextCut2 - c.time - 0.2);
  for (const cut of (c.laterCuts ?? []).slice(0, MAX_CUTS_INSIDE - 1)) {
    if (len >= SHORT_SHOT_SECONDS) break;
    len = Math.max(len, cut - c.time - 0.2);
  }
  return Math.min(clipSeconds, len);
}

/**
 * Shot changes (seconds) from a per-frame scan: ffmpeg's scene score catches
 * hard cuts, and a frame-difference spike against the surrounding half second
 * catches cuts inside fast motion where the score stays low. Detections closer
 * than a quarter second are one transition, placed at its last frame.
 */
export function detectCuts(
  rows: Array<{ time: number; motion: number; scene?: number }>,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    const lo = Math.max(0, i - 15);
    const hi = Math.min(rows.length, i + 16);
    const nb = rows
      .slice(lo, hi)
      .filter((_, k) => k !== i - lo)
      .map((x) => x.motion)
      .sort((a, b) => a - b);
    const median = nb.length ? nb[Math.floor(nb.length / 2)]! : 0;
    const spike = r.motion > 10 && r.motion > 2.2 * median;
    const scene = (r.scene ?? 0) > 0.12;
    if (!(scene || spike)) continue;
    // Detections within a quarter second are one transition (a dissolve or a whip): the cut is its last frame.
    if (out.length && r.time - out[out.length - 1]! <= 0.25)
      out[out.length - 1] = r.time;
    else out.push(r.time);
  }
  return out;
}

/**
 * Moves each candidate to the start of the shot its keyframe sits in (so the
 * clip opens on the cut, not partway through), notes where the shot ends,
 * and keeps one candidate per shot.
 */
export function withCuts(candidates: Candidate[], cuts: number[]): Candidate[] {
  if (!cuts.length) return candidates;
  const sorted = [...cuts].sort((a, b) => a - b);
  const out: Candidate[] = [];
  const seen = new Set<number>();
  for (const c of candidates) {
    let prev: number | undefined;
    for (const t of sorted) {
      if (t <= c.time + 0.05) prev = t;
      else break;
    }
    const start = prev !== undefined && c.time - prev <= 6 ? prev : c.time;
    const next = sorted.find((t) => t > start + 0.1);
    const next2 =
      next === undefined ? undefined : sorted.find((t) => t > next + 0.1);
    const later =
      next2 === undefined
        ? []
        : sorted.filter((t) => t > next2 + 0.1).slice(0, MAX_CUTS_INSIDE);
    const key = Math.round(start * 100);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(
      next === undefined
        ? { ...c, time: start }
        : {
            ...c,
            time: start,
            nextCut: next,
            ...(next2 === undefined ? {} : { nextCut2: next2 }),
            ...(later.length ? { laterCuts: later } : {}),
          },
    );
  }
  return out;
}

/** Motion rule: the hook takes the liveliest moment, calm lines the stillest, the rest the next liveliest, no moment twice. */
export function rankByRule(
  targets: FootageTarget[],
  candidates: Candidate[],
): Assignment[] {
  const byMotion = [...candidates].sort((a, b) => b.motion - a.motion);
  const used = new Set<number>();
  const out: Assignment[] = [];
  const take = (pool: Candidate[]) =>
    pool.find((c) => !used.has(c.index) && !nearUsed(c));
  const nearUsed = (c: Candidate) =>
    [...used].some((u) => {
      const o = candidates.find((x) => x.index === u);
      return (
        !!o && o.movie === c.movie && Math.abs(o.time - c.time) < CLIP_SECONDS
      );
    });
  for (const t of targets) {
    const pick =
      t.energy === "low" ? take([...byMotion].reverse()) : take(byMotion);
    if (!pick) continue;
    used.add(pick.index);
    out.push({
      key: t.key,
      candidate: pick.index,
      confidence: 0.55,
      reason:
        t.energy === "low"
          ? "stillest unused moment"
          : "liveliest unused moment",
    });
  }
  return out;
}

export const ClipRankingSchema = z.object({
  candidates: z.array(
    z.object({
      index: z.number(),
      label: z.string().describe("What the frame shows, under 8 words"),
      has_text_or_logo: z
        .boolean()
        .describe(
          "Any readable words or letters in the frame: title cards, taglines, objective text, HUD, menus, rating boards, logos, captions, subtitles or watermarks",
        ),
      energy: z.enum(["high", "medium", "low"]),
    }),
  ),
  assignments: z.array(
    z.object({
      key: z
        .string()
        .describe(
          "The target key exactly as given, e.g. hook, beat:1, take or loop",
        ),
      candidate_index: z.number(),
      confidence: z
        .number()
        .describe(
          "0-1. Below 0.5 means no frame truly shows what the line names",
        ),
      reason: z.string(),
    }),
  ),
});

const RANK_PROMPT = `You are the picture editor for a gaming news Short. You see numbered keyframes from the game's official trailer, each the start of a possible 4.8 second clip, and the lines of narration that need footage.
For every line, pick the keyframe whose moment best shows what the line names: the character, place, vehicle, mechanic or action it talks about. A line about a new map wants the map; a line about a price or a date wants a calm, readable wide shot; the hook wants the most striking gameplay moment.
Reject any frame with readable words or letters anywhere in it: title cards, trailer taglines, objective or reward text, HUD and menus, rating boards, logos, captions, subtitles, dialogue text or watermarks. Also reject letterboxed black bars filling more than a third of the frame. Reject anything from a recording rather than the game itself: a streamer's webcam or facecam, picture-in-picture boxes, chat, alerts or recording overlays. Reject frames that are mostly dark or black, blurred, smeared or an unreadable close-up of a texture: a viewer must see at a glance what is happening. Reject gore and graphic violence too: blood sprays, wounds, bodies, executions; the channel must stay advertiser-friendly, so pick action without the injury. Be strict: an overlay will be printed on top of the chosen moment, and any text behind it is a failure. Never use the same keyframe, or one within 5 seconds of it in the same trailer, for two lines.
Confidence under 0.5 means no frame truly fits; say so rather than forcing a match.`;

/** The located-scene check: a text search pointed at this section, and the picture must prove it. */
export const SCENE_PROMPT = `You check cutscene footage for a gaming news Short. The numbered keyframes all come from one short section of a cutscene upload that a text search (a chapter title, a caption or the upload's title) linked to the line of narration below. The search can be wrong, and most frames of a section show something else, so judge the pictures, not the search.
Pick the one keyframe that visibly shows what the line names. A named character must be on screen and recognisable by their known appearance in this game; a named place, object or creature must be visible; when the line names a character and a place, the character matters most. A frame of someone else, of an empty room or of a face you cannot identify does not count. Each keyframe opens a clip that runs until the next camera cut, so judge the frame itself, not what may come next.
Set has_text_or_logo for any readable words or letters anywhere in the frame: subtitles, dialogue boxes, captions, a channel's watermark or logo in a corner, HUD, menus or title cards. Never pick such a frame, even when it shows the moment. Also never pick a frame that is mostly black or blown out, blurred, letterboxed by more than a third, from a recording with a webcam or overlays, or showing gore.
Confidence 0.8 or more only when you are sure the named subject is on screen. When no clean frame shows it, give your best candidate a confidence under 0.5 rather than forcing a match.`;

/** One vision call: the keyframes, then the lines, back as labelled candidates and per-line picks. */
export async function rankByModel(
  llm: Llm,
  targets: FootageTarget[],
  candidates: Candidate[],
  textFrames?: Set<number>,
  system = RANK_PROMPT,
): Promise<Assignment[]> {
  const shown = candidates.slice(0, MAX_CANDIDATES_TO_MODEL);
  const content: LlmContent = [];
  for (const c of shown) {
    content.push({
      type: "text",
      text: `Keyframe ${c.index} (trailer ${c.movie + 1}, ${c.time.toFixed(1)}s)`,
    });
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: "image/jpeg",
        data: (await fs.readFile(c.frame)).toString("base64"),
      },
    });
  }
  content.push({
    type: "text",
    text: `Lines needing footage:\n${targets.map((t) => `- ${t.key}: "${t.text}" (wants ${t.want}${t.keywords.length ? `: ${t.keywords.join(", ")}` : ""}, energy ${t.energy})`).join("\n")}`,
  });
  const r = await llm.structured({
    tier: "mid",
    system,
    content,
    schema: ClipRankingSchema,
    effort: "low",
    // Several lines and Shorts an hour come back to the same instructions.
    cache: "1h",
  });
  const bad = new Set(
    r.candidates.filter((c) => c.has_text_or_logo).map((c) => c.index),
  );
  for (const b of bad) textFrames?.add(b);
  const labels = new Map(r.candidates.map((c) => [c.index, c.label]));
  const known = new Set(shown.map((c) => c.index));
  const used = new Set<number>();
  const out: Assignment[] = [];
  for (const a of r.assignments) {
    if (
      !known.has(a.candidate_index) ||
      bad.has(a.candidate_index) ||
      used.has(a.candidate_index) ||
      a.confidence < 0.5
    )
      continue;
    if (!targets.some((t) => t.key === a.key)) continue;
    used.add(a.candidate_index);
    out.push({
      key: a.key,
      candidate: a.candidate_index,
      confidence: a.confidence,
      reason: a.reason,
      label: labels.get(a.candidate_index),
    });
  }
  return out;
}

/** Downloads a whole HLS variant into one mp4 (init plus every segment). */
async function fetchTrailer(variantUrl: string, dest: string): Promise<number> {
  const res = await fetchWithTimeout(variantUrl, {}, 20_000);
  if (!res.ok) throw new Error(`playlist HTTP ${res.status}`);
  const { init, segments } = parseMediaPlaylist(await res.text());
  if (!init || segments.length === 0)
    throw new Error("playlist has no segments");
  const base = new URL(variantUrl);
  const parts: Buffer[] = [];
  const initRes = await fetchWithTimeout(
    new URL(init, base).toString(),
    {},
    20_000,
  );
  if (!initRes.ok) throw new Error(`init HTTP ${initRes.status}`);
  parts.push(Buffer.from(await initRes.arrayBuffer()));
  for (const seg of segments) {
    const r = await fetchWithTimeout(
      new URL(seg.uri, base).toString(),
      {},
      30_000,
    );
    if (!r.ok) throw new Error(`segment HTTP ${r.status}`);
    parts.push(Buffer.from(await r.arrayBuffer()));
  }
  await fs.writeFile(dest, Buffer.concat(parts));
  return segments.reduce((s, x) => s + x.duration, 0);
}

/** One ffmpeg pass: a 320 px keyframe every CANDIDATE_STEP seconds plus brightness and motion per frame. */
export async function analyseTrailer(
  raw: string,
  movie: number,
  dir: string,
  offset: number,
): Promise<Candidate[]> {
  // Run from inside the work folder with bare file names: a Windows drive letter's colon
  // would otherwise be read as a filter-option separator inside metadata=print:file=...
  const statsName = `stats_${movie}.txt`;
  await run(
    FFMPEG,
    [
      "-loglevel",
      "error",
      "-y",
      "-i",
      path.basename(raw),
      "-vf",
      `fps=1/${CANDIDATE_STEP},scale=320:-2,signalstats,metadata=print:file=${statsName}`,
      "-q:v",
      "4",
      `kf_${movie}_%04d.jpg`,
    ],
    { cwd: dir },
  );
  const rows = parseSignalStats(
    await fs.readFile(path.join(dir, statsName), "utf8"),
  );
  // Shot changes from a per-frame scan at 320 px (scene score plus frame difference).
  let cuts: number[] = [];
  try {
    const scenesName = `scenes_${movie}.txt`;
    await run(
      FFMPEG,
      [
        "-loglevel",
        "error",
        "-y",
        "-i",
        path.basename(raw),
        "-vf",
        `scale=320:-2,select='gte(scene,0)',signalstats,metadata=print:file=${scenesName}`,
        "-an",
        "-f",
        "null",
        "-",
      ],
      { cwd: dir, maxBuffer: 32 * 1024 * 1024 },
    );
    cuts = detectCuts(
      parseSignalStats(await fs.readFile(path.join(dir, scenesName), "utf8")),
    );
  } catch (err) {
    log("warn", "scene scan failed; clips may cross a cut", {
      error: errorMessage(err),
    });
  }
  const candidates = rows.map((r, i) => ({
    index: offset + i,
    movie,
    time: r.time,
    luma: r.luma,
    motion: r.motion,
    frame: path.join(dir, `kf_${movie}_${String(i + 1).padStart(4, "0")}.jpg`),
  }));
  return withCuts(candidates, cuts);
}

async function cutClip(
  raw: string,
  at: number,
  seconds: number,
  dest: string,
): Promise<void> {
  const baseArgs = [
    "-loglevel",
    "error",
    "-y",
    "-ss",
    at.toFixed(2),
    "-i",
    raw,
    "-t",
    seconds.toFixed(2),
  ];
  const videoArgs = [
    "-vf",
    "scale=-2:1080,fps=30",
    ...intermediateVideoArgs({ crf: 17, preset: "fast" }),
    "-pix_fmt",
    "yuv420p",
    dest,
  ];
  try {
    await run(FFMPEG, [
      ...baseArgs,
      // Sound is kept when the source has it (gameplay); trailers are fetched picture-only.
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-ac",
      "2",
      "-ar",
      "48000",
      // Sound and picture end together: a sound track longer than the picture made the renderer ask for frames past the end.
      "-shortest",
      ...videoArgs,
    ]);
  } catch (err) {
    // Some gameplay downloads carry corrupted AAC packets; rescue the video track silently (-an)
    // instead of dropping the clip and starving the long-form plan onto empty slate.
    const msg = errorMessage(err);
    if (!/dec:aac|aac|audio|decode error rate/i.test(msg)) throw err;
    await run(FFMPEG, [...baseArgs, "-an", ...videoArgs]);
  }
}

/** The picture stream's length in seconds, or undefined when ffmpeg cannot say. */
export async function videoSeconds(file: string): Promise<number | undefined> {
  const { stderr } = await run(
    FFMPEG,
    [
      "-hide_banner",
      "-i",
      file,
      "-map",
      "0:v:0",
      "-c",
      "copy",
      "-f",
      "null",
      "-",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  ).catch((e: { stderr?: string }) => ({ stderr: String(e.stderr ?? "") }));
  const times = [...String(stderr).matchAll(/time=(\d+):(\d+):([\d.]+)/g)];
  const last = times.at(-1);
  return last
    ? Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3])
    : undefined;
}

/** A trailer already on disk, ready for keyframe matching. */
export interface TrailerFile {
  file: string;
  sectionId?: string;
  name: string;
  url: string;
  total: number; // seconds
  targetKey?: string;
  anchor?: number;
  sceneMethod?: "chapter" | "caption" | "scene upload";
}

/** Cutscenes are often night scenes: a located section keeps darker frames than a trailer's rule does (DARK_LUMA still drops a clip that goes black). */
export const SCENE_MIN_LUMA = 28;
/** At most this many of a located section's keyframes go to the scene check. */
export const SCENE_REVIEW_FRAMES = 12;

/**
 * Keyframes inside a target's own located section(s) that could open its clip: lit, not blown out, and their own
 * shot long enough to carry a line. A chapter's moment lies anywhere after its start and a caption's or an upload
 * title's only near it, so the whole section is offered (8 Nov 2026: only frames at or before a chapter's first
 * second qualified, and that one was a white flash, so "Ganondorf's introduction" never reached the check).
 */
export function sceneCandidates(
  target: FootageTarget,
  candidates: Candidate[],
  trailers: TrailerFile[],
  max = SCENE_REVIEW_FRAMES,
): Candidate[] {
  const own = candidates
    .filter((candidate) => {
      const trailer = trailers[candidate.movie];
      return trailer?.targetKey === target.key && trailer.anchor !== undefined &&
        candidate.luma >= SCENE_MIN_LUMA && candidate.luma <= 230 &&
        candidate.time + MIN_CLIP_SECONDS <= trailer.total &&
        ownShotSeconds(candidate) >= MIN_CLIP_SECONDS;
    })
    .sort((a, b) => a.movie - b.movie || a.time - b.time);
  if (own.length <= max) return own;
  // An even spread over the section, so a moment a few seconds from the search's guess is still seen.
  return Array.from({ length: max }, (_, i) => own[Math.floor((i * own.length) / max)]!);
}

/** Without a picture check: the frame nearest the search's timestamp, either side of it. */
export function preferredSceneAssignments(
  targets: FootageTarget[],
  candidates: Candidate[],
  trailers: TrailerFile[],
): Assignment[] {
  return targets.flatMap((target) => {
    const choices = sceneCandidates(target, candidates, trailers, Number.POSITIVE_INFINITY).sort((a, b) => {
      const aa = Math.abs(trailers[a.movie]!.anchor! - a.time);
      const bb = Math.abs(trailers[b.movie]!.anchor! - b.time);
      return aa - bb || b.motion - a.motion;
    });
    const picked = choices[0];
    return picked ? [{ key: target.key, candidate: picked.index, confidence: 1,
      reason: `${trailers[picked.movie]!.sceneMethod ?? "scene"} timestamp` }] : [];
  });
}

const cleanFlags = (f: FrameFlags | undefined) =>
  !!f && !f.text && !f.hud && !f.webcam && !f.gore && !f.dark && !f.blurry && !f.letterbox;

/**
 * A located moment is used only once a picture check confirms it. With a reviewer (Claude), each target's section
 * frames are shown with its line and the reviewer must pick one of them that shows the named subject, cleanly; a
 * pick from another section, under 0.5 confidence or flagged with text is refused. Without one, or when the call
 * fails, only the local screen's clean verdict on the frame nearest the timestamp lets it through; with neither
 * (no reviewer, local vision down) nothing is accepted.
 */
export async function verifySceneAssignments(
  targets: FootageTarget[],
  candidates: Candidate[],
  trailers: TrailerFile[],
  flags: Map<number, FrameFlags | undefined>,
  review?: (targets: FootageTarget[], candidates: Candidate[]) => Promise<Assignment[]>,
): Promise<Assignment[]> {
  // One call per line (its own section's frames only), the lines side by side.
  const picks = await Promise.all(targets.map(async (target): Promise<Assignment[]> => {
    const frames = sceneCandidates(target, candidates, trailers)
      .filter((c) => { const f = flags.get(c.index); return !f || !(f.webcam || f.gore || f.dark); });
    if (!frames.length) return [];
    if (review) {
      try {
        const own = new Set(frames.map((c) => c.index));
        const best = (await review([target], frames))
          .filter((a) => a.key === target.key && own.has(a.candidate) && a.confidence >= 0.5)
          .sort((a, b) => b.confidence - a.confidence)[0];
        const movie = frames.find((c) => c.index === best?.candidate)?.movie;
        if (best) return [{ ...best, reason: `${trailers[movie!]?.sceneMethod ?? "scene"} checked: ${best.reason}` }];
        log("info", "located scene not confirmed by the picture check", { target: target.key, frames: frames.length });
        return [];
      } catch (err) {
        log("warn", "scene frame review failed", { target: target.key, error: errorMessage(err) });
      }
    }
    return preferredSceneAssignments([target], frames, trailers).filter((a) => cleanFlags(flags.get(a.candidate)));
  }));
  return picks.flat();
}

export interface MatchClipsOptions {
  trailers: TrailerFile[];
  episodeDir: string;
  targets: FootageTarget[];
  maxClips: number;
  llm?: Llm; // omitted or failing: the motion rule decides
  clipSeconds?: number;
  /** Gameplay recordings are one continuous take: detected "cuts" there are HUD or muzzle flashes, so clips run their full length. */
  continuous?: boolean;
  /** Provenance text for a chosen clip, e.g. where the trailer came from. */
  describe: (trailer: TrailerFile, seconds: number, at: number) => string;
  /** Written output name prefix inside assets/, so two sources never collide. */
  prefix?: string;
  /**
   * Footage first on Shorts: once the lines have their moments, more clean moments (no model call, the liveliest
   * spaced apart) are cut until the clips reach this many seconds. Untagged, so the planner uses them where it likes.
   */
  fillSeconds?: number;
  /** Read each clip with the local OCR: big burned-in text is cut away, or the clip dropped (src/assets/cliptext.ts). */
  textCheck?: boolean;
  /** SHORT_CLIP_EDGE_TEXT: false where the clip is shown whole with no zoom (long videos), so nothing is cut at the edge. */
  edgeText?: boolean;
  preserveWork?: boolean;
  /** SCENE_MATCH: the located-scene check on the local vision model (src/assets/scenecheck.ts), in place of `llm`. */
  sceneReview?: (targets: FootageTarget[], candidates: Candidate[]) => Promise<Assignment[]>;
  /** LONG_HARVEST: a long video's extra footage, many longer cuts end to end (see Harvest); replaces fillSeconds. */
  harvest?: Harvest;
}

/**
 * Beat-matched clips from trailers already on disk, in target order (hook
 * first), each tagged with its beat. Keyframes are written next to the
 * trailers and removed afterwards together with them.
 */
export async function matchClips(o: MatchClipsOptions): Promise<VisualAsset[]> {
  const clipSeconds = o.clipSeconds ?? CLIP_SECONDS;
  // LONG_HARVEST's later round cuts footage only: no line is matched and no model is asked.
  if (o.harvest?.only) o = { ...o, targets: [] };
  if (!o.trailers.length || (!o.targets.length && !o.harvest?.only)) return [];
  const work = path.dirname(o.trailers[0]!.file);
  const assetsDir = path.join(o.episodeDir, "assets");
  await fs.mkdir(assetsDir, { recursive: true });
  const candidates: Candidate[] = [];
  // Fast-cut moments the lines would not want (their first shot is too short to carry a sentence): fine as extra footage.
  const fastCut: Candidate[] = [];
  // LONG_HARVEST: every keyframe of each trailer's harvest window (harvestWindow), dark games' scenes included.
  const harvestPool: Candidate[] = [];
  // Keyframes nothing may use (a webcam, gore, a black frame, anything suggestive) and streamers' recordings.
  const neverFrames = new Set<number>();
  const streamedMovies = new Set<number>();
  try {
    for (const [i, t] of o.trailers.entries()) {
      try {
        // Numbered per trailer: an offset of "candidates so far" let two trailers' keyframes share a number, so the
        // model's pick could cut the wrong trailer's moment.
        const all = await analyseTrailer(t.file, i, work, i * 100_000);
        const sized = o.continuous
          ? all.map((x) => ({ ...x, nextCut: undefined }))
          : all;
        const usable = t.targetKey
          ? sized.filter((c) => c.time >= 0 && c.time + MIN_CLIP_SECONDS <= t.total && c.luma >= SCENE_MIN_LUMA && c.luma <= 230)
          : usableCandidates(sized, t.total, clipSeconds);
        candidates.push(...usable);
        if (o.fillSeconds || o.harvest) {
          const taken = new Set(usable.map((c) => c.index));
          fastCut.push(
            ...fittingCandidates(sized, t.total, clipSeconds).filter(
              (c) => !taken.has(c.index),
            ),
          );
        }
        if (o.harvest && !t.targetKey) harvestPool.push(...harvestWindow(sized, t.total, o.harvest.relaxed));
      } catch (err) {
        log("warn", "trailer analysis failed", {
          movie: t.name,
          error: errorMessage(err),
        });
      }
    }
    // LONG_HARVEST: a trailer that cuts too fast for a line's moment still has stretches to harvest.
    if (candidates.length < 2 && !(o.harvest && harvestPool.length >= 2)) return [];
    // Keyframes with text in them, so a clip can stop before one.
    const textFrames = new Set<number>();
    // A first look on this PC's GPU throws out what is plainly unusable (words on screen, a
    // streamer's webcam, gore, black frames) so Claude only judges clean frames, and fewer of them.
    const spread = (xs: Candidate[], n: number) =>
      xs.length > n
        ? xs.filter((_, i) => i % Math.ceil(xs.length / n) === 0)
        : xs;
    const anchored = o.targets.flatMap((t) => sceneCandidates(t, candidates, o.trailers));
    const screened = [...new Map([...anchored, ...spread(candidates, LOCAL_SCREEN_MAX)]
      .map((candidate) => [candidate.index, candidate])).values()];
    // FOOTAGE_SCREEN_CACHE: each keyframe is remembered by its source and time, so a trailer is screened once.
    const keyOf = (c: Candidate) => {
      const t = o.trailers[c.movie];
      const src = t && sourceKey(t.url, t.sectionId);
      return src ? frameKey(src, c.time) : undefined;
    };
    const flags = await screenFrames(
      screened.map((c) => c.frame),
      2,
      screened.map(keyOf),
    );
    let base = candidates;
    const wordyFrames = new Set<number>();
    // Keyframes the final check would fail outright (gore, anything suggestive): no clip may run into one.
    const unsafeFrames = new Set<number>();
    if (flags.some(Boolean)) {
      // Unusable whatever happens: a webcam, gore, a black frame. Text only blocks a frame while there are clean ones.
      const never = new Set<number>();
      const wordy = new Set<number>();
      const webcamByMovie = new Map<number, { cam: number; all: number }>();
      screened.forEach((c, i) => {
        const f = flags[i];
        if (!f) return;
        // The local model's "text" is a hint, not a verdict: it errs both ways, so Claude still judges words.
        if (f.text) {
          wordy.add(c.index);
          wordyFrames.add(c.index);
        }
        if (f.webcam || f.gore || f.dark || f.suggestive) {
          never.add(c.index);
          neverFrames.add(c.index);
        }
        if (adUnsafe(f)) unsafeFrames.add(c.index);
        const m = webcamByMovie.get(c.movie) ?? { cam: 0, all: 0 };
        m.all++;
        if (f.webcam) m.cam++;
        webcamByMovie.set(c.movie, m);
      });
      // A source with a webcam in a good share of its frames is a streamer's recording: none of it is used.
      const streamed = new Set(
        [...webcamByMovie]
          .filter(([, m]) => m.cam >= Math.max(2, m.all * 0.3))
          .map(([movie]) => movie),
      );
      for (const m of streamed) streamedMovies.add(m);
      const allowed = screened.filter(
        (c) => !never.has(c.index) && !streamed.has(c.movie),
      );
      const clean = allowed.filter((c) => !wordy.has(c.index));
      log("info", "local frame screen", {
        frames: screened.length,
        clean: clean.length,
        allowed: allowed.length,
        text: wordy.size,
        webcam: flags.filter((f) => f?.webcam).length,
        streamedSources: streamed.size,
      });
      if (allowed.length < 2 && !o.harvest) return [];
      // Frames without words go first; the rest fill the pool when there are too few.
      const rest = allowed.filter((c) => wordy.has(c.index));
      base =
        clean.length >= MAX_CANDIDATES_TO_MODEL
          ? clean
          : [
              ...clean,
              ...spread(rest, MAX_CANDIDATES_TO_MODEL - clean.length),
            ].sort((a, b) => a.index - b.index);
    }
    // Even spread when there are more keyframes than the model can look at.
    const pool = spread(base.filter((c) => !o.trailers[c.movie]?.targetKey), MAX_CANDIDATES_TO_MODEL);
    const flagByIndex = new Map(screened.map((candidate, i) => [candidate.index, flags[i]]));
    let assignments: Assignment[] = o.targets.length
      ? await verifySceneAssignments(o.targets, base, o.trailers, flagByIndex,
          o.sceneReview ?? (o.llm ? (targets, frames) => rankByModel(o.llm!, targets, frames, textFrames, SCENE_PROMPT) : undefined))
      : [];
    const located = new Set(assignments.map((a) => a.key));
    let how = "rule";
    if (o.llm && pool.length && o.targets.length) {
      try {
        assignments.push(...await rankByModel(o.llm, o.targets.filter((t) => !located.has(t.key)), pool, textFrames));
        how = "model";
      } catch (err) {
        // The relay being down is said once per outage (src/assets/visionrelay.ts), not once a Short.
        if (!isVisionPaused(err))
          log("warn", "clip ranking by model failed; using the motion rule", {
            error: errorMessage(err),
          });
      }
    }
    // Lines the model left without a match get the rule's pick from what is left.
    const missing = o.targets.filter(
      (t) => !assignments.some((a) => a.key === t.key),
    );
    const ruled = new Set<string>();
    if (missing.length) {
      const taken = new Set(assignments.map((a) => a.candidate));
      const byRule = rankByRule(
        missing,
        pool.filter((c) => !taken.has(c.index)),
      );
      for (const a of byRule) ruled.add(a.key);
      assignments.push(...byRule);
    }
    const out: VisualAsset[] = [];
    const prefix = o.prefix ?? "clip";
    for (const t of o.targets) {
      if (out.length >= o.maxClips) break;
      const a = assignments.find((x) => x.key === t.key);
      const c = a && candidates.find((x) => x.index === a.candidate);
      const r = c && o.trailers[c.movie];
      if (!a || !c || !r) continue;
      const file = path.join("assets", `${prefix}_${out.length}.mp4`);
      // The clip ends where its shot ends (rounded to a frame), or one trailer cut later when the shot alone
      // is short, and before any later keyframe in it that carries text (a title card appearing mid-shot).
      // A checked scene stays inside the shot that was checked: the next cut may show someone else.
      let span = o.continuous ? clipSeconds : located.has(t.key) ? ownShotSeconds(c, clipSeconds) : shotLength(c, clipSeconds);
      const textAt = candidates
        .filter(
          (x) =>
            x.movie === c.movie &&
            x.time > c.time &&
            x.time < c.time + span &&
            textFrames.has(x.index),
        )
        .map((x) => x.time - c.time);
      if (textAt.length) span = Math.min(span, Math.min(...textAt) - 0.2);
      span = stopBeforeUnsafe(c, span, candidates, unsafeFrames);
      if (span < MIN_CLIP_SECONDS) continue;
      let at = c.time;
      let seconds = Math.round(Math.max(MIN_CLIP_SECONDS, span) * 30) / 30;
      try {
        await cutClip(r.file, at, seconds, path.join(o.episodeDir, file));
      } catch (err) {
        log("warn", "clip cut failed", {
          at: c.time,
          error: errorMessage(err),
        });
        continue;
      }
      if (o.textCheck) {
        const kept = await keepCleanRun(r.file, at, seconds, path.join(o.episodeDir, file), o.edgeText);
        if (!kept) continue;
        at = kept.at;
        seconds = kept.seconds;
      }
      // A shot that fades to black or sinks into darkness inside the clip reads as a broken video.
      const darkest = await darkestLuma(path.join(o.episodeDir, file));
      if (darkest !== undefined && darkest < DARK_LUMA) {
        log("info", "clip dropped: goes dark", {
          at: c.time,
          darkest: Math.round(darkest),
        });
        await fs
          .rm(path.join(o.episodeDir, file), { force: true })
          .catch(() => undefined);
        continue;
      }
      const beatIndex = t.key.startsWith("beat:")
        ? Number.parseInt(t.key.slice(5), 10)
        : undefined;
      // A sentence keeps a clip only when it was matched to its words: the rule's "liveliest unused moment"
      // stays as general footage, never pinned to a line it does not show (29 Oct 2026 review).
      const moment = ruled.has(t.key)
        ? undefined
        : t.key.match(/#m(\d+)$/)?.[1];
      // The file's own picture length, not the planned one: the source can end early, and a shot
      // planned past the last real frame stops the renderer ("no frame found").
      const real = await videoSeconds(path.join(o.episodeDir, file));
      out.push({
        kind: "clip",
        file,
        sourceUrl: r.url,
        sourceSectionId: r.sectionId,
        assignedTargetKey: ruled.has(t.key) ? undefined : t.key,
        durationSeconds:
          real !== undefined
            ? Math.min(seconds, Math.max(0, real - 0.05))
            : seconds,
        beatIndex,
        moment: moment === undefined ? undefined : Number(moment),
        role: t.key === "hook" ? "hook" : undefined,
        startSeconds: at,
        motion: Math.min(1, c.motion / 40),
        luma: c.luma,
        label: a.label,
        reason: `${located.has(t.key) ? "scene" : how}: ${a.reason}`,
        provenance: `${o.describe(r, seconds, c.time)}; chosen for ${t.key} by ${located.has(t.key) ? "scene" : how} (${a.label ?? a.reason})`,
      });
    }
    if (o.harvest) {
      // Every keyframe of the harvest window is a place a cut may open; the ones not screened yet are screened now
      // (cached per frame).
      const looked = new Set(screened.map((c) => c.index));
      const blocked = new Set([...neverFrames, ...wordyFrames, ...textFrames, ...unsafeFrames]);
      // Screens keyframes not looked at yet (cached per frame); anything unusable is blocked for every later cut.
      const screen = async (cs: Candidate[]) => {
        const fresh = [...new Map(cs.filter((c) => !looked.has(c.index)).map((c) => [c.index, c])).values()];
        if (!fresh.length) return;
        const seen = await screenFrames(fresh.map((c) => c.frame), 2, fresh.map(keyOf));
        fresh.forEach((c, i) => {
          looked.add(c.index);
          const f = seen[i];
          if (!f) return;
          if (adUnsafe(f) || f.webcam || f.gore || f.dark || f.suggestive || f.text) blocked.add(c.index);
        });
      };
      await screen(spread(harvestPool, 160));
      const all = [...candidates, ...fastCut, ...harvestPool];
      const pool = harvestPool.filter((c) => !streamedMovies.has(c.movie));
      await harvestClips({ ...o, harvest: o.harvest }, pool, all, blocked, out, prefix, screen);
    } else if (o.fillSeconds) {
      const extra = spread(fastCut, 60);
      const seen = extra.length
        ? await screenFrames(
            extra.map((c) => c.frame),
            2,
            extra.map(keyOf),
          )
        : [];
      extra.forEach((c, i) => {
        if (adUnsafe(seen[i])) unsafeFrames.add(c.index);
      });
      const fine = extra.filter((_, i) => {
        const f = seen[i];
        return !f || !(f.webcam || f.gore || f.dark || f.text || f.suggestive);
      });
      await fillClips(o, [...base, ...fine].filter((c) => !o.trailers[c.movie]?.targetKey), wordyFrames, textFrames, out, clipSeconds, prefix, [...candidates, ...fastCut], unsafeFrames);
    }
    log("info", "beat-matched clips", {
      count: out.length,
      how,
      targets: o.targets.length,
      candidates: candidates.length,
    });
    return out;
  } finally {
    if (!o.preserveWork) await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Cuts the clip again down to its longest stretch without big burned-in text. Returns where it now starts and how long
 * it runs, or undefined when no stretch can carry a shot (the file is removed).
 */
async function keepCleanRun(
  source: string,
  at: number,
  seconds: number,
  file: string,
  edge?: boolean,
): Promise<{ at: number; seconds: number } | undefined> {
  const read = await clipBigText(file, seconds, edge === undefined ? {} : { edge });
  if (read.clean) return { at, seconds };
  if (read.run.length < MIN_CLIP_SECONDS) {
    log("info", "clip dropped: big text on screen", {
      at,
      words: read.words.slice(0, 6).join(" "),
    });
    await fs.rm(file, { force: true }).catch(() => undefined);
    return undefined;
  }
  const next = {
    at: at + read.run.start,
    seconds: Math.round(read.run.length * 30) / 30,
  };
  log("info", "clip trimmed: big text on screen", {
    at,
    words: read.words.slice(0, 6).join(" "),
    from: next.at,
    seconds: next.seconds,
  });
  try {
    await cutClip(source, next.at, next.seconds, file);
    return next;
  } catch {
    await fs.rm(file, { force: true }).catch(() => undefined);
    return undefined;
  }
}

/**
 * How long a clip from `c` may run (pure): it stops half a keyframe step before the first later keyframe of the same
 * source the screen found ad-unsafe (anything suggestive, gore), so a clip never runs into a moment the final visual
 * check fails. 13 Nov 2026: clips chosen on a clean first frame ran on into a bent-over shot two seconds later.
 */
export function stopBeforeUnsafe(
  c: { movie: number; time: number },
  span: number,
  candidates: ReadonlyArray<{ index: number; movie: number; time: number }>,
  unsafe: ReadonlySet<number>,
): number {
  if (!unsafe.size) return span;
  const at = candidates
    .filter(
      (x) =>
        x.movie === c.movie &&
        x.time > c.time &&
        x.time < c.time + span + CANDIDATE_STEP / 2 &&
        unsafe.has(x.index),
    )
    .map((x) => x.time - c.time - CANDIDATE_STEP / 2);
  return at.length ? Math.max(0, Math.min(span, ...at)) : span;
}

/**
 * LONG_HARVEST (4 Dec 2026, owner: long videos need "almost all moving footage constantly … constant stills are nowhere
 * near engaging enough"). A ranking entry asked its trailers for one 1.8 to 4.8 s moment per sentence plus a few
 * spaced-out fill moments, so a 90 s trailer gave three or four scraps and the chapter fell back to stills (the indie
 * ranking of 3 Dec: 363 s of clips for 879 s of narration, 17% moving). A long video shows the whole picture, so a cut
 * may run through the trailer's own edits: the harvest cuts the trailers' clean stretches end to end into cuts of up to
 * `clipSeconds`, liveliest first, until the source has given `seconds` (the lines' own moments count), never twice
 * over the same stretch, each stopped before a keyframe with words, an unsafe frame or the end slate, trimmed to its
 * longest lit run and read by the OCR for burned-in titles. Untagged: the planner spreads them over the chapter.
 */
export interface Harvest {
  /** Seconds of footage this source should give in all (its lines' own moments count). */
  seconds: number;
  /** The longest cut. */
  clipSeconds: number;
  /** At most this many cuts tried (each is an ffmpeg pass, a brightness read and an OCR read). Default 60. */
  tries?: number;
  /** Trailers downloaded from the store page (selectClips). Default 8. */
  maxTrailers?: number;
  /** A gather round after the plan came up short: the stretch after the first few seconds of boards may be cut too. */
  relaxed?: boolean;
  /** That round: harvest only (no line matching, no model call); its number keeps its file names apart. */
  only?: boolean;
  round?: number;
  /** Stretches already cut in an earlier round (by source address), never cut again. */
  avoid?: ReadonlyArray<{ url: string; start: number; end: number }>;
}

/** A harvested cut shorter than this is not worth a shot. */
export const HARVEST_MIN_SECONDS = 2;
/** Clear space kept between two cuts of one trailer. */
export const HARVEST_GAP = 0.3;
const HARVEST_MIN_MOTION = 1;

/** A stretch of one source already cut, [time, end) in seconds. */
export interface TakenStretch {
  movie: number;
  time: number;
  end: number;
}

/** Seconds at a trailer's end a harvested cut stays clear of (the end slate); a later round only the last few. */
export function harvestTail(totalSeconds: number, relaxed = false): number {
  return relaxed ? 4 : totalSeconds > 60 ? 8 : 6;
}

/**
 * The keyframes a harvested cut may open on (pure): past the opening (rating boards and logos: 6 to 15 s, a later round
 * only the first few seconds) and clear of the end slate, lit enough to see (a dark game's scenes count: the cut is
 * read frame by frame for darkness after it is made, and by the OCR for titles).
 */
export function harvestWindow<C extends { time: number; luma: number }>(all: C[], totalSeconds: number, relaxed = false): C[] {
  const lead = relaxed ? Math.min(4, totalSeconds * 0.04) : Math.max(6, Math.min(15, totalSeconds * 0.1));
  const end = totalSeconds - harvestTail(totalSeconds, relaxed);
  return all.filter((c) => c.time >= lead && c.time + HARVEST_MIN_SECONDS <= end && c.luma >= SCENE_MIN_LUMA && c.luma <= 235);
}

/**
 * Keyframes a harvested cut may open on (pure): not blocked (words, unsafe, never), lit, with some movement, outside
 * every stretch already cut from its source (with HARVEST_GAP either side); liveliest and best lit first.
 */
export function harvestCandidates<
  C extends { index: number; movie: number; time: number; motion: number; luma: number },
>(pool: C[], taken: readonly TakenStretch[], blocked: ReadonlySet<number>): C[] {
  const seen = new Set<number>();
  return pool
    .filter((c) => {
      if (seen.has(c.index)) return false;
      seen.add(c.index);
      return (
        !blocked.has(c.index) &&
        c.motion >= HARVEST_MIN_MOTION &&
        c.luma >= SCENE_MIN_LUMA &&
        !taken.some((t) => t.movie === c.movie && c.time >= t.time - HARVEST_GAP && c.time < t.end + HARVEST_GAP)
      );
    })
    .sort((a, b) => b.motion * Math.min(1, b.luma / 90) - a.motion * Math.min(1, a.luma / 90));
}

/**
 * How long a harvested cut opening at `c` may run (pure): at most `max` seconds and to `limit` (the source's usable
 * end), stopping HARVEST_GAP before the next stretch already cut from the same source and half a keyframe step before
 * the next blocked keyframe (words on screen, anything unsafe).
 */
export function harvestRoom(
  c: { movie: number; time: number },
  max: number,
  limit: number,
  taken: readonly TakenStretch[],
  frames: ReadonlyArray<{ index: number; movie: number; time: number }>,
  blocked: ReadonlySet<number>,
): number {
  let end = Math.min(c.time + max, limit);
  for (const t of taken) if (t.movie === c.movie && t.time > c.time) end = Math.min(end, t.time - HARVEST_GAP);
  for (const x of frames)
    if (x.movie === c.movie && x.time > c.time && x.time < end + CANDIDATE_STEP / 2 && blocked.has(x.index))
      end = Math.min(end, x.time - CANDIDATE_STEP / 2);
  return Math.max(0, Math.round((end - c.time) * 30) / 30);
}

async function harvestClips(
  o: MatchClipsOptions & { harvest: Harvest },
  pool: Candidate[],
  all: Candidate[],
  blocked: Set<number>,
  out: VisualAsset[],
  prefix: string,
  /** Screens the keyframes a cut opens on and runs over that were not screened yet, blocking what is unusable. */
  screen?: (frames: Candidate[]) => Promise<void>,
): Promise<void> {
  const h = o.harvest;
  const movieOf = (c: VisualAsset) => o.trailers.findIndex((t) => t.url === c.sourceUrl);
  const taken: TakenStretch[] = out.map((c) => ({
    movie: movieOf(c),
    time: c.startSeconds ?? 0,
    end: (c.startSeconds ?? 0) + (c.durationSeconds ?? 0),
  }));
  for (const a of h.avoid ?? []) {
    const movie = o.trailers.findIndex((t) => t.url === a.url);
    if (movie >= 0) taken.push({ movie, time: a.start, end: a.end });
  }
  let total = out.reduce((n, c) => n + (c.durationSeconds ?? 0), 0);
  const before = total;
  const dropped = { dark: 0, text: 0, short: 0, failed: 0 };
  let made = 0;
  const tries = h.tries ?? 60;
  for (let n = 0; total < h.seconds && n < tries; n++) {
    const c = harvestCandidates(pool, taken, blocked)[0];
    if (!c) break;
    const r = o.trailers[c.movie];
    const limit = r ? r.total - harvestTail(r.total, h.relaxed) : 0;
    let room = r ? harvestRoom(c, h.clipSeconds, limit, taken, all, blocked) : 0;
    // Every keyframe inside the cut is screened before it is kept: a gore, suggestive or webcam frame, or words, end it.
    if (r && room >= HARVEST_MIN_SECONDS && screen) {
      await screen(all.filter((x) => x.movie === c.movie && x.time >= c.time && x.time < c.time + room + CANDIDATE_STEP / 2));
      room = blocked.has(c.index) ? 0 : harvestRoom(c, h.clipSeconds, limit, taken, all, blocked);
    }
    // The stretch is spent whatever happens next, so a failed cut is never tried again.
    taken.push({ movie: c.movie, time: c.time, end: c.time + Math.max(room, CANDIDATE_STEP) });
    if (!r || room < HARVEST_MIN_SECONDS) {
      dropped.short++;
      continue;
    }
    const file = path.join("assets", `${prefix}_harvest${h.round ? `r${h.round}` : ""}_${n}.mp4`);
    const full = path.join(o.episodeDir, file);
    let at = c.time;
    let seconds = room;
    try {
      await cutClip(r.file, at, seconds, full);
      // A fade to black or a black frame inside the cut plays as a flash: only its longest lit run is kept.
      const lumas = await frameLumas(full);
      const lit = lumas.length ? brightRun(lumas) : undefined;
      if (lumas.length && (!lit || (lit.end - lit.start) / 30 < HARVEST_MIN_SECONDS)) {
        dropped.dark++;
        await fs.rm(full, { force: true }).catch(() => undefined);
        continue;
      }
      if (lit && (lit.start > 0 || lit.end < lumas.length)) {
        // A frame clear of the dark frames either side (the cut's own start may land a frame early).
        const head = lit.start > 0 ? 1 : 0;
        at += (lit.start + head) / 30;
        seconds = Math.floor(((lit.end - lit.start - head) / 30 - 1 / 30) * 30) / 30;
        if (seconds < HARVEST_MIN_SECONDS) {
          dropped.dark++;
          await fs.rm(full, { force: true }).catch(() => undefined);
          continue;
        }
        await cutClip(r.file, at, seconds, full);
      }
      if (o.textCheck) {
        const kept = await keepCleanRun(r.file, at, seconds, full, o.edgeText);
        if (!kept) {
          dropped.text++;
          continue;
        }
        at = kept.at;
        seconds = kept.seconds;
      }
    } catch {
      dropped.failed++;
      await fs.rm(full, { force: true }).catch(() => undefined);
      continue;
    }
    const real = await videoSeconds(full);
    const durationSeconds = real !== undefined ? Math.min(seconds, Math.max(0, real - 0.05)) : seconds;
    if (durationSeconds < HARVEST_MIN_SECONDS) {
      dropped.short++;
      await fs.rm(full, { force: true }).catch(() => undefined);
      continue;
    }
    out.push({
      kind: "clip",
      file,
      sourceUrl: r.url,
      sourceSectionId: r.sectionId,
      durationSeconds,
      startSeconds: at,
      motion: Math.min(1, c.motion / 40),
      luma: c.luma,
      reason: "harvest: clean stretch of the trailer",
      provenance: `${o.describe(r, Math.round(durationSeconds * 100) / 100, at)}; extra footage, not matched to one line`,
    });
    total += durationSeconds;
    made++;
  }
  log("info", "harvested footage", {
    cuts: made,
    seconds: Math.round((total - before) * 10) / 10,
    total: Math.round(total * 10) / 10,
    want: Math.round(h.seconds),
    trailers: o.trailers.length,
    relaxed: Boolean(h.relaxed),
    dropped,
  });
}

/** No two fill clips (or a line's moment and a fill clip) closer than this in one trailer. */
export const FILL_SPACING = 5;
const FILL_MIN_MOTION = 2;

/**
 * Which keyframes the fill may cut from, liveliest first: clean of text, not dark, some movement, and far enough from
 * every moment already taken. Pure, so it is tested without ffmpeg.
 */
export function fillCandidates<
  C extends { index: number; movie: number; time: number; motion: number; luma: number },
>(pool: C[], taken: Array<{ movie: number; time: number }>, wordy: Set<number>): C[] {
  return pool
    .filter(
      (c) =>
        !wordy.has(c.index) &&
        c.motion >= FILL_MIN_MOTION &&
        c.luma >= DARK_LUMA * 1.5,
    )
    // Lively and well lit: a dark moment has to move a lot more to win (audit: our Shorts read darker than rivals').
    .sort(
      (a, b) =>
        b.motion * Math.min(1, b.luma / 90) -
        a.motion * Math.min(1, a.luma / 90),
    )
    .filter((c) =>
      taken.every(
        (t) => t.movie !== c.movie || Math.abs(t.time - c.time) >= FILL_SPACING,
      ),
    );
}

async function fillClips(
  o: MatchClipsOptions,
  pool: Candidate[],
  wordy: Set<number>,
  textFrames: Set<number>,
  out: VisualAsset[],
  clipSeconds: number,
  prefix: string,
  all: Candidate[] = pool,
  unsafe: Set<number> = new Set(),
): Promise<void> {
  const movieOf = (c: VisualAsset) =>
    o.trailers.findIndex((t) => t.url === c.sourceUrl);
  const taken = out.map((c) => ({ movie: movieOf(c), time: c.startSeconds ?? 0 }));
  let total = out.reduce((n, c) => n + (c.durationSeconds ?? 0), 0);
  // The whole clean pool, not the model's spread of 32: this step spends nothing.
  const skip = new Set([...wordy, ...textFrames, ...unsafe]);
  for (let tries = 0; total < o.fillSeconds! && tries < 24; tries++) {
    const c = fillCandidates(pool, taken, skip)[0];
    if (!c) break;
    taken.push({ movie: c.movie, time: c.time });
    const r = o.trailers[c.movie];
    if (!r) continue;
    const file = path.join("assets", `${prefix}_fill_${tries}.mp4`);
    const full = path.join(o.episodeDir, file);
    const room = stopBeforeUnsafe(
      c,
      o.continuous ? clipSeconds : shotLength(c, clipSeconds),
      all,
      unsafe,
    );
    if (room < MIN_CLIP_SECONDS) continue;
    let seconds = Math.round(room * 30) / 30;
    let at = c.time;
    try {
      await cutClip(r.file, at, seconds, full);
    } catch {
      continue;
    }
    const darkest = await darkestLuma(full);
    if (darkest !== undefined && darkest < DARK_LUMA) {
      await fs.rm(full, { force: true }).catch(() => undefined);
      continue;
    }
    if (o.textCheck) {
      const kept = await keepCleanRun(r.file, at, seconds, full, o.edgeText);
      if (!kept) continue;
      at = kept.at;
      seconds = kept.seconds;
    }
    const real = await videoSeconds(full);
    const durationSeconds =
      real !== undefined ? Math.min(seconds, Math.max(0, real - 0.05)) : seconds;
    if (durationSeconds < MIN_CLIP_SECONDS) {
      await fs.rm(full, { force: true }).catch(() => undefined);
      continue;
    }
    out.push({
      kind: "clip",
      file,
      sourceUrl: r.url,
      sourceSectionId: r.sectionId,
      durationSeconds,
      startSeconds: at,
      motion: Math.min(1, c.motion / 40),
      luma: c.luma,
      reason: "fill: liveliest clean moment left",
      provenance: `${o.describe(r, seconds, at)}; extra footage, not matched to one line`,
    });
    total += durationSeconds;
  }
}

export interface SelectClipsOptions {
  /** "campaign": the video is about single-player campaigns; multiplayer trailers are skipped. */
  scope?: "campaign";
  app: SteamApp;
  episodeDir: string;
  targets: FootageTarget[];
  maxClips: number;
  llm?: Llm; // omitted or failing: the motion rule decides
  clipSeconds?: number;
  fillSeconds?: number; // see MatchClipsOptions
  textCheck?: boolean;
  /** LONG_HARVEST: see Harvest. */
  harvest?: Harvest;
  /** SHORT_CLIP_EDGE_TEXT: false for a long video (shown whole, no zoom). */
  edgeText?: boolean;
}

/**
 * Beat-matched clips from the game's official Steam trailers. Trailers and
 * keyframes are removed afterwards; only the chosen clips stay in the
 * episode folder.
 */
/** Trailers that are not single-player footage, for a video about campaigns. */
export const NOT_CAMPAIGN =
  /multiplayer|\bmp\b|zombies|warzone|\bseason\b|battle ?pass|\bbeta\b|ranked|\bdmz\b|operator|bundle|tracer pack|co-?op|spec ops|battle royale|launch event|esports|\bcdl\b/i;

export async function selectClips(
  o: SelectClipsOptions,
): Promise<VisualAsset[]> {
  let movies = (
    (o.app.details.movies ?? []) as Array<Record<string, any>>
  ).filter((m) => m.hls_h264);
  movies.sort(
    (a, b) => Number(Boolean(b.highlight)) - Number(Boolean(a.highlight)),
  );
  if (o.scope === "campaign") {
    const story = movies.filter(
      (m) => !NOT_CAMPAIGN.test(String(m.name ?? "")),
    );
    if (story.length)
      movies = story.sort(
        (a, b) =>
          Number(/campaign|story/i.test(String(b.name))) -
          Number(/campaign|story/i.test(String(a.name))),
      );
  }
  if (!movies.length || (!o.targets.length && !o.harvest?.only)) return [];
  const work = path.join(o.episodeDir, "trailers");
  await fs.mkdir(work, { recursive: true });
  const trailers: TrailerFile[] = [];
  // A long video's entry asks for many moments: up to four trailers to find them in; a Short takes two.
  // LONG_HARVEST: every trailer the page lists (up to maxTrailers), so a long video's chapter has footage to cut.
  for (const [i, movie] of movies.slice(0, o.harvest ? Math.max(1, o.harvest.maxTrailers ?? 8) : o.maxClips > 4 ? 4 : 2).entries()) {
    try {
      const masterRes = await fetchWithTimeout(movie.hls_h264, {}, 20_000);
      if (!masterRes.ok) continue;
      const variant = pickVariant(await masterRes.text());
      if (!variant) continue;
      const variantUrl = new URL(variant, movie.hls_h264).toString();
      const raw = path.join(work, `trailer_${i}.mp4`);
      const total = await fetchTrailer(variantUrl, raw);
      trailers.push({
        file: raw,
        name: String(movie.name ?? `trailer ${i + 1}`),
        url: movie.hls_h264,
        total,
      });
    } catch (err) {
      log("warn", "trailer download failed", {
        movie: movie.name,
        error: errorMessage(err),
      });
    }
  }
  if (!trailers.length) {
    await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
    return [];
  }
  return matchClips({
    ...o,
    trailers,
    describe: (t, seconds, at) =>
      `Official Steam trailer "${t.name}" for "${o.app.name}" (app ${o.app.appId}), ${seconds}s at ${at.toFixed(1)}s, muted`,
  });
}
