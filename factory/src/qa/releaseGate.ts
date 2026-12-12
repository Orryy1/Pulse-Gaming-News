// The release gate for documentaries: the shot-by-shot review a lead used to do by hand before one went
// public, done by the factory. After the final render, one frame from the middle of every shot in the long
// plan is paired with the exact words spoken over it and the "mid" tier vision model scores each 0-3 (0 wrong
// or broken, 1 loosely related, 2 the right game and era, 3 shows exactly what is said) with a line of reason.
// The scores go in qa_json.release and an event; a documentary under RELEASE_GATE_MIN_MEAN (time-weighted
// mean) or over RELEASE_GATE_MAX_ZERO (share of screen time at 0) is held for the owner with the worst ten
// shots in Discord, so the lead can fix and re-render (or approve it as it is); one above the gate carries
// on to its usual publish path. Frames are 384 px wide JPEGs, so a 34-minute documentary costs cents.
// Since 31 Oct 2026 it checks every long format (rankings and weekly recaps too, src/longformat.ts) with the
// same thresholds: a ranking's chapters are its entries.

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import type { Llm, LlmContent } from "../editorial/llm.ts";
import { logEvent, transition, type Episode, getEpisode } from "../episodes.ts";
import { MAX_RECUTS, recutWithout, wrongMedia } from "./recut.ts";
import type { LongPlan, MomentWindow } from "../render/longplan.ts";
import { momentWindows, momentKeys } from "../render/longplan.ts";
import type { Segment } from "../render/timeline.ts";
import { FFMPEG } from "../lib/bin.ts";
import { errorMessage, log } from "../lib/util.ts";
import { isVisionPaused } from "../assets/visionrelay.ts";
import { COLOURS, type DiscordMessage } from "../approval/discord.ts";
import { longFormatOf, longKindLabel } from "../longformat.ts";
import { badTextMutes } from "./graphicscheck.ts";
import { checkShowsSaid, missedMedia, type ShowsSaidOptions } from "./showssaid.ts";
import { lineBriefs } from "../editorial/linebrief.ts";
import { planSlate, scanVideo, type FrameScan, type SlateInput } from "./slate.ts";
import {
  releaseWriterNotes,
  writerNoteSummary,
  type WriterNoteFinding,
} from "../editorial/writernotes.ts";

const run = promisify(execFile);

/** Shots the checker sees in one call. */
export const GATE_BATCH = 8;
/** Frame width sent to the model: the same thumbnail size the picture editor judges stills at. */
export const GATE_FRAME_WIDTH = 384;
/** Shots the owner sees listed when a documentary is held. */
export const WORST_SHOTS = 10;
/** The mid tier's list price, $ per million tokens (input, output), for the estimate logged with each run. */
const MID_PRICE = { input: 2, output: 10 };

export interface Word {
  text: string;
  start: number;
  end: number;
}

/** One shot of the plan with the words spoken over it and the chapter it sits in. */
export interface GateShot {
  index: number; // position in plan.shots
  start: number; // seconds
  end: number;
  seconds: number;
  frame: number; // the frame to look at: the shot's middle
  words: string;
  chapter: string; // "Grand Theft Auto III (2001)" or ""
  /** The chapter's number and the sentence it sits on; absent outside every chapter. */
  entry?: number;
  moment?: number;
}

export interface ScoredShot extends GateShot {
  /** The model flagged the picture as unsafe for advertisers. */
  unsafe?: boolean;
  /** The model says the picture is another game, or another entry of the series, than the words name. */
  wrongGame?: boolean;
  evidence?: "sequence" | "frame";
  score?: number; // 0-3; absent when the model did not score it
  reason: string;
}

export interface GateStats {
  shots: number; // scored shots
  seconds: number; // their screen time
  mean: number; // time-weighted mean score, 0-3
  zeroShare: number; // share of screen time at 0
  threeShare: number; // share of screen time at 3
}

/** What a shot-by-shot score can't see: the film as a whole (src/qa/slate.ts). */
export interface GateVisuals {
  /** Share of the video on the empty slate, by its plan. */
  planSlate: number;
  /** The same, read off the finished picture; undefined when the file couldn't be read. */
  frameSlate?: number;
  /** Share of the video on game footage, stock not counted. */
  footage: number;
  /** The game has plenty of footage to find: released, with many sources seen by the gather. */
  footagePlenty: boolean;
  /** Graphics the check muted as placeholder or garbled text. */
  placeholders: number;
  /** LONG_SHOWS_SAID_MIN: the lines judged against their briefs (src/qa/showssaid.ts); absent when not checked. */
  showsSaid?: { share: number; judged: number; checked: number; movingExact: number };
}

/** Three of them are no accident; the check's own wording catches one now and then on a tight card. */
export const MAX_PLACEHOLDERS = 3;
/** Sources the footage gather saw for it to count as a game with plenty. */
export const PLENTY_SOURCES = 20;

export interface GateLimits {
  /** The most of the video that may sit on the empty slate (RELEASE_GATE_MAX_SLATE). */
  maxSlate?: number;
  /** The least game footage for a game that has plenty (RELEASE_GATE_MIN_FOOTAGE). */
  minFootage?: number;
  minMean: number;
  maxZero: number;
  /** LONG_SHOWS_SAID_MIN: the least share of checked lines whose picture shows what the line says (src/qa/showssaid.ts). */
  minShowsSaid?: number;
}

/** Fewer judged lines than this say nothing about a whole video: the share is logged but never holds it. */
export const SHOWS_SAID_MIN_LINES = 8;

/** "12:34" */
export const mmss = (s: number): string => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** Most plans are in playback order. Retain crossing words and chapter windows until
 * they end, without scanning an entire documentary for each frame. Archive imports
 * can arrive out of order, in which case preserve the supplied order and tie-breaks. */
function overlapsWith<T extends { start: number; end: number }>(spans: readonly T[]) {
  const ordered = spans.every((s, i) => Number.isFinite(s.start) && (!i || spans[i - 1]!.start <= s.start));
  let first = 0;
  let previous = -Infinity;
  return (start: number, end: number) => {
    if (!ordered) return spans.filter((s) => s.end > start && s.start < end);
    if (start < previous) first = 0;
    previous = start;
    while (first < spans.length && spans[first]!.end <= start) first++;
    const found: T[] = [];
    for (let i = first; i < spans.length && spans[i]!.start < end; i++) {
      if (spans[i]!.end > start) found.push(spans[i]!);
    }
    return found;
  };
}

/**
 * Every shot with narration over it: its middle frame, the exact words spoken while it is on screen and the
 * chapter the longest-spoken sentence belongs to. Shots with nothing spoken (a breather, the tail) are left
 * out: there is nothing to score them against.
 */
export function gateShots(
  plan: { fps: number; shots: ReadonlyArray<Pick<LongPlan["shots"][number], "start" | "end" | "settle">> },
  words: Word[],
  windows: MomentWindow[],
  chapters: Array<{ game: string; year?: number }>,
): GateShot[] {
  const out: GateShot[] = [];
  const fps = plan.fps || 30;
  const wordsAt = overlapsWith(words);
  const windowsAt = overlapsWith(windows);
  for (const [index, s] of plan.shots.entries()) {
    const start = s.start / fps;
    const end = s.end / fps;
    const said = wordsAt(start, end);
    if (!said.length) continue;
    let best: { entry: number; moment: number; overlap: number } | undefined;
    for (const w of windowsAt(start, end)) {
      const overlap = Math.min(end, w.end) - Math.max(start, w.start);
      if (overlap > 0.05 && overlap > (best?.overlap ?? 0))
        best = { entry: w.entry, moment: w.moment, overlap };
    }
    const c = best ? chapters[best.entry] : undefined;
    out.push({
      index,
      start,
      end,
      seconds: end - start,
      // A filler shot (kinetic type, a document, a diagram, a drawn scene) is judged once fully drawn.
      frame: Math.min(
        s.end - 1,
        Math.max(Math.floor((s.start + s.end) / 2), s.start + (s.settle ?? 0)),
      ),
      words: said
        .map((w) => w.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
      chapter: c ? `${c.game}${c.year ? ` (${c.year})` : ""}` : "",
      ...(best ? { entry: best.entry, moment: best.moment } : {}),
    });
  }
  return out;
}

/** Mean and shares weighted by screen time, over the shots that were scored. */
export function gateStats(
  shots: Array<{ seconds: number; score?: number }>,
): GateStats {
  const scored = shots.filter(
    (s) => typeof s.score === "number" && Number.isFinite(s.score),
  );
  const seconds = scored.reduce((n, s) => n + s.seconds, 0);
  if (!scored.length || seconds <= 0)
    return { shots: 0, seconds: 0, mean: 0, zeroShare: 0, threeShare: 0 };
  const at = (v: number) =>
    scored.filter((s) => s.score === v).reduce((n, s) => n + s.seconds, 0) /
    seconds;
  return {
    shots: scored.length,
    seconds,
    mean: scored.reduce((n, s) => n + s.seconds * s.score!, 0) / seconds,
    zeroShare: at(0),
    threeShare: at(3),
  };
}

/** RELEASE_GATE_MAX_WEAK: the most screen time that may score 1 (loosely related or generic). */
export const MAX_WEAK_SHARE = 0.1;

/** Share of the scored screen time at 1. */
export function weakShareOf(shots: Array<{ seconds: number; score?: number }>): number {
  const scored = shots.filter((x) => x.score !== undefined);
  const all = scored.reduce((n, x) => n + x.seconds, 0);
  return all > 0 ? scored.filter((x) => x.score === 1).reduce((n, x) => n + x.seconds, 0) / all : 0;
}

/** RELEASE_GATE_SHORT_MAX_WEAK: the most of a Short's scored screen time that may score 1. */
export const SHORT_MAX_WEAK_SHARE = 0.2;
/** A Short's opening names its subject: a weak shot that starts this early always counts. */
export const SHORT_OPENING_SECONDS = 3;

/**
 * The shots that fail a Short: every one at 0, unsafe or of the wrong game, every unscored one, a weak one in the opening, and the rest of
 * the weak ones only once they are over `maxWeak` of the screen time. From 29 Nov to 3 Dec 2026 one shot at 1 failed a
 * Short, and lines no footage can show (a tweet, a payment) re-rendered the Minecraft why Short nine times.
 */
export function shortMismatches<T extends Pick<ScoredShot, "start" | "seconds" | "score" | "unsafe" | "wrongGame">>(
  shots: T[],
  maxWeak = SHORT_MAX_WEAK_SHARE,
): T[] {
  const over = weakShareOf(shots) > maxWeak;
  return shots.filter(
    (x) =>
      x.unsafe ||
      x.wrongGame ||
      x.score === undefined || !Number.isFinite(x.score) ||
      x.score < 1 ||
      (x.score < 2 && (over || x.start < SHORT_OPENING_SECONDS)),
  );
}

/** Whether a documentary may go out on its own, and why not when it may not. Nothing scored: held. */
export function gateDecision(
  stats: GateStats,
  limits: GateLimits,
  /** Writer's notes found in the words (src/editorial/writernotes.ts): no shot score makes up for those. */
  writerNotes?: readonly WriterNoteFinding[],
  visuals?: GateVisuals,
): { pass: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (visuals) {
    const slate = Math.max(visuals.planSlate, visuals.frameSlate ?? 0);
    if (limits.maxSlate !== undefined && slate > limits.maxSlate)
      reasons.push(
        `${Math.round(slate * 100)}% of the video sits on the empty slate (allowed ${Math.round(limits.maxSlate * 100)}%)`,
      );
    if (
      limits.minFootage !== undefined &&
      visuals.footagePlenty &&
      visuals.footage < limits.minFootage
    )
      reasons.push(
        `only ${Math.round(visuals.footage * 100)}% of the video is game footage, for a game with plenty of it (needs ${Math.round(limits.minFootage * 100)}%)`,
      );
    const said = visuals.showsSaid;
    if (limits.minShowsSaid && said && said.judged >= SHOWS_SAID_MIN_LINES && said.share < limits.minShowsSaid)
      reasons.push(
        `only ${Math.round(said.share * 100)}% of the lines checked show what they say (needs ${Math.round(limits.minShowsSaid * 100)}%)`,
      );
    if (visuals.placeholders >= MAX_PLACEHOLDERS)
      reasons.push(
        `${visuals.placeholders} graphics were muted as placeholder or garbled text`,
      );
  }
  if (writerNotes?.length)
    reasons.push(
      `the narration holds the writer's notes to itself in ${writerNotes.length} places (${writerNoteSummary(writerNotes, 1)})`,
    );
  if (!stats.shots) reasons.push("no shot could be scored");
  if (stats.shots && stats.mean < limits.minMean)
    reasons.push(
      `mean shot score ${stats.mean.toFixed(2)} of 3 (needs ${limits.minMean.toFixed(1)})`,
    );
  if (stats.shots && stats.zeroShare > limits.maxZero)
    reasons.push(
      `${Math.round(stats.zeroShare * 100)}% of screen time shows the wrong thing (allowed ${Math.round(limits.maxZero * 100)}%)`,
    );
  return { pass: reasons.length === 0, reasons };
}

/** The worst `n` shots: lowest score first, the longest on screen first among equals. Unscored ones never. */
export function worstShots(shots: ScoredShot[], n = WORST_SHOTS): ScoredShot[] {
  return shots
    .filter((s) => typeof s.score === "number")
    .sort(
      (a, b) =>
        a.score! - b.score! || b.seconds - a.seconds || a.start - b.start,
    )
    .slice(0, Math.max(0, n));
}

/**
 * What a run costs, roughly: Claude bills an image at about width × height / 750 tokens, the words and
 * instructions a few hundred more per batch, and each shot's score and reason about 30 tokens back.
 */
export function estimateGateCost(
  shots: number,
  width = GATE_FRAME_WIDTH,
  height = Math.round((width * 9) / 16),
): { calls: number; inputTokens: number; outputTokens: number; usd: number } {
  const calls = Math.ceil(shots / GATE_BATCH);
  const imageTokens = Math.ceil((width * height) / 750);
  const inputTokens = shots * (imageTokens + 70) + calls * 400;
  const outputTokens = shots * 30 + calls * 10;
  const usd =
    (inputTokens * MID_PRICE.input + outputTokens * MID_PRICE.output) / 1e6;
  return {
    calls,
    inputTokens,
    outputTokens,
    usd: Math.round(usd * 1000) / 1000,
  };
}

export const RELEASE_GATE_PROMPT = `You review a gaming video (a Short, documentary, ranking or weekly news recap) shot by shot before it is published. Each frame is one shot of the video, with the exact words the narrator says while it is on screen and the chapter (game and year) it belongs to; a ranking's chapters are its entries, a recap's its stories. A ranking's own rank card and a recap's story card score 3 when they name the entry or story being spoken about.
Score every frame 0-3 for how well the picture fits those words:
3: shows exactly what is said (the named game, person, place, screen, document or event).
2: the right game and era, in keeping with the words, without showing the specific thing named.
1: loosely related: the right franchise or subject but a different game or era, or generic footage that only vaguely fits.
0: wrong or broken: a different game or subject, a picture that contradicts the words, a blank or black frame, a broken image, unreadable or cut-off text, or anything advertiser-unfriendly.
A chart, quote card, map, timeline or other graphic that restates the words scores 3 when readable; so does kinetic type of the narrator's own words, an explainer diagram, a document page or a drawn scene tagged ILLUSTRATION, or the game's own world tagged RECONSTRUCTION, when it shows what is said. A plain branded background with nothing on it scores 1. Give one short line of reason for each frame, naming what the frame actually shows. Use the frame numbers given.
An empty dark card with only a faint title, a logo, the chapter strip or a small corner note on it is blank: 0, whatever the words. So is a graphic about the making of the video rather than its story: notes on what material is missing, what a source does or doesn't say, or what has to be added.`;

export const GateBatchSchema = z.object({
  frames: z.array(
    z.object({
      frame: z.number().describe("The frame number as given"),
      score: z.number().describe("0, 1, 2 or 3"),
      reason: z
        .string()
        .describe("One short line: what the frame shows and why the score"),
      unsafe: z
        .boolean()
        .optional()
        .describe("True only when the picture itself is advertiser-unfriendly (its score is then 0); otherwise leave it out"),
      wrongGame: z
        .boolean()
        .optional()
        .describe("True only when the picture shows a different game, or another entry or spin-off of the series, than the one the words are about; a different update or look of the same game is not. Otherwise leave it out"),
    }),
  ),
});

/** The most unscored shots asked about a second time: two batches, or a quarter of a long video's shots. */
const retryCap = (shots: number) => Math.max(2 * GATE_BATCH, Math.floor(shots / 4));

/** The text the model reads for one shot. */
export function shotLine(n: number, s: GateShot): string {
  return `Frame ${n}: ${mmss(s.start)} to ${mmss(s.end)}${s.chapter ? `, chapter "${s.chapter}"` : ""}. Narration: "${s.words}"`;
}

/**
 * Scores the shots in batches of GATE_BATCH on the mid tier. `frame` turns a shot into a JPEG file. A batch
 * whose call fails is left unscored and the run goes on; the caller decides what too many unscored shots mean.
 * Shots left without a score are asked about again at the end in half-size batches: on 2 Dec 2026 one call timing out
 * threw away a whole Short's review and rendered it again, twice. Shots a batch leaves unscored go back in the queue once,
 * and the asking stops after two failures in a row, so a model that is down costs at most two more calls (two more
 * timeouts of waiting). On 4 Dec
 * 2026 the old "stop at the first failure" left 16 of 244 shots unscored after one more timeout while every other call
 * answered, and the unattended gate held a finished long video for good.
 */
export async function scoreShots(
  shots: GateShot[],
  deps: {
    llm: Llm;
    frame: (shot: GateShot) => Promise<string>;
    sequence?: (shot: GateShot) => Promise<string>;
    headline: string;
    game: string;
    /** The owner's word for the format (src/longformat.ts longKindLabel); default Documentary. */
    kind?: string;
  },
): Promise<ScoredShot[]> {
  type Answer = z.infer<typeof GateBatchSchema>["frames"][number];
  const found = new Map<GateShot, Answer>();
  // Keep only unresolved evidence. Retrying a timeout should not decode the video again.
  const pending = new Map<GateShot, string>();
  let freeBytes = 8 * 1024 * 1024;
  // The PC vision relay is down and the paid fallback off: the rest are left unscored without asking again.
  let paused = false;
  const sequenceFor = (s: GateShot) => (needsSequence(s) ? deps.sequence : undefined);
  const asked = new Set<GateShot>();
  /** Scores one batch; whether the call answered at all. */
  const ask = async (batch: GateShot[]): Promise<boolean> => {
    for (const s of batch) asked.add(s);
    const content: LlmContent = [];
    for (const [i, s] of batch.entries()) {
      const sequence = sequenceFor(s);
      let data = pending.get(s);
      if (!data) {
        const file = await (sequence ?? deps.frame)(s);
        data = (await fs.readFile(file)).toString("base64");
        if (!data) throw new Error("Empty release review image");
        if (data.length <= freeBytes) {
          pending.set(s, data);
          freeBytes -= data.length;
        }
      }
      content.push({ type: "text", text: `Frame ${i + 1} of ${batch.length}` +
        (sequence ? ". Three samples of this shot in playback order, left to right. Inspect the initial state, action and outcome. Contradicted order or numbers score 0. If the words claim a visible change or action (a number moving, a landing, an overtake, one thing becoming another) and it is not visible, score at most 1; words that only order events in the story (a request, then a payment) are scored like any other line. Give one score for the shot." : "") });
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: "image/jpeg",
          data,
        },
      });
    }
    content.push({
      type: "text",
      text: `${deps.kind ?? "Documentary"}: ${deps.headline}\nAbout: ${deps.game || "(several games)"}\n${batch.map((s, i) => shotLine(i + 1, s)).join("\n")}`,
    });
    const r = await deps.llm
      .structured({
        tier: "mid",
        effort: "low",
        cache: "1h",
        system: RELEASE_GATE_PROMPT,
        site: "releasegate",
        content,
        schema: GateBatchSchema,
      })
      .catch((err) => {
        if (isVisionPaused(err)) paused = true;
        else
          log("warn", "release gate batch failed", { error: errorMessage(err) });
        return undefined;
      });
    // A fractional ID cannot be attributed to an image. A second answer for the
    // same image must never erase a lower score or a specific adverse finding.
    for (const f of r?.frames ?? []) {
      if (!Number.isInteger(f.frame) || f.frame < 1 || f.frame > batch.length) continue;
      if (!Number.isFinite(f.score) && !f.unsafe && !f.wrongGame) continue;
      const shot = batch[f.frame - 1]!;
      const prior = found.get(shot);
      const score = f.unsafe || f.wrongGame ? 0 : Math.max(0, Math.min(3, Math.round(f.score)));
      const worse = !prior || score < prior.score || (f.unsafe && !prior.unsafe) ||
        (f.wrongGame && !prior.unsafe && !prior.wrongGame);
      found.set(shot, {
        frame: f.frame,
        score: Math.min(score, prior?.score ?? 3),
        reason: worse || !prior ? f.reason : prior.reason,
        unsafe: prior?.unsafe || f.unsafe,
        wrongGame: prior?.wrongGame || f.wrongGame,
      });
      freeBytes += pending.get(shot)?.length ?? 0;
      pending.delete(shot);
    }
    return Boolean(r);
  };
  for (let k = 0; k < shots.length && !paused; k += GATE_BATCH)
    await ask(shots.slice(k, k + GATE_BATCH));
  const missing = shots.filter((s) => !found.has(s));
  // Nothing answered over several calls: the model is down. A single call proves nothing, so that one is asked again.
  const worthAsking = found.size > 0 || shots.length <= GATE_BATCH;
  if (missing.length && missing.length <= retryCap(shots.length) && worthAsking && !paused) {
    log("info", "release gate asking again about unscored shots", { missing: missing.length, shots: shots.length });
    try {
      const size = Math.max(1, Math.floor(GATE_BATCH / 2));
      const queue: GateShot[][] = [];
      for (let k = 0; k < missing.length; k += size) queue.push(missing.slice(k, k + size));
      const requeued = new Set<GateShot>();
      let failedInRow = 0;
      while (queue.length && !paused && failedInRow < 2) {
        const batch = queue.shift()!;
        let answered = false;
        try {
          answered = await ask(batch);
        } catch (err) {
          // A frame that won't extract fails this batch only, not the rest of the queue.
          log("warn", "release gate second ask failed", { error: errorMessage(err) });
        }
        failedInRow = answered ? 0 : failedInRow + 1;
        // Shots still unscored (a failed call, or an answer that skipped frames) go back in the queue once.
        const again = batch.filter((x) => !found.has(x) && !requeued.has(x));
        for (const x of again) requeued.add(x);
        if (again.length) queue.push(again);
      }
    } catch (err) {
      // A frame that won't extract again must not lose the scores already in.
      log("warn", "release gate second ask failed", { error: errorMessage(err) });
    }
  }
  return shots.map((s) => {
    const f = found.get(s);
    return {
      ...s,
      ...(asked.has(s) ? { evidence: sequenceFor(s) ? ("sequence" as const) : ("frame" as const) } : {}),
      score: f?.score,
      reason: f ? f.reason.slice(0, 200) : "not scored",
      ...(f?.unsafe ? { unsafe: true } : {}),
      ...(f?.wrongGame ? { wrongGame: true } : {}),
    };
  });
}

export function needsSequence(shot: GateShot): boolean {
  return shot.end - shot.start >= 0.75 &&
    /\b(?:counter|increas(?:e[sd]?|ing)|decreas(?:e[sd]?|ing)|ris(?:e[sd]?|ing)|rose|fell|drops?|dropped|before|after|then|turns? into|changes? (?:to|from)|goes from|went from|cross(?:es|ed)|lands?|landed|overtakes?)\b/i.test(shot.words);
}

/** One chronological triptych from a single rendered interval. */
export async function gateSequence(video: string, shot: GateShot, dest: string): Promise<string> {
  await fs.mkdir(path.dirname(dest), {recursive: true});
  const inputs = [0.12, 0.5, 0.88].flatMap((fraction) =>
    ["-ss", (shot.start + (shot.end - shot.start) * fraction).toFixed(4), "-i", video]);
  const panels = [0, 1, 2].map((i) => `[${i}:v]scale=480:-2,setsar=1[p${i}]`);
  await run(FFMPEG, ["-nostdin", "-loglevel", "error", "-y", ...inputs, "-filter_complex",
    [...panels, "[p0][p1][p2]hstack=inputs=3[out]"].join(";"), "-map", "[out]", "-frames:v", "1", "-q:v", "3", dest]);
  return dest;
}

export async function gateFrame(
  video: string,
  seconds: number,
  dest: string,
): Promise<string> {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await run(FFMPEG, [
    "-loglevel",
    "error",
    "-y",
    "-ss",
    Math.max(0, seconds).toFixed(2),
    "-i",
    video,
    "-frames:v",
    "1",
    "-vf",
    `scale=${GATE_FRAME_WIDTH}:-2`,
    "-q:v",
    "5",
    dest,
  ]);
  return dest;
}

/** The Discord card for a held documentary: the numbers, the worst shots with their words and reasons, the links. */
export function heldNotice(
  title: string,
  stats: GateStats,
  reasons: string[],
  worst: ScoredShot[],
  cost: { usd: number },
  links: { approve: string; reject: string; preview: string },
): DiscordMessage {
  const lines = worst.map(
    (s, i) =>
      `${i + 1}. ${mmss(s.start)} to ${mmss(s.end)} · score ${s.score} · "${s.words.slice(0, 110)}${s.words.length > 110 ? "..." : ""}" · ${s.reason.slice(0, 120)}`,
  );
  const description = [
    `Held because: ${reasons.join("; ")}.`,
    `${stats.shots} shots scored over ${mmss(stats.seconds)} of narration: ${Math.round(stats.threeShare * 100)}% of screen time spot on, ${Math.round(stats.zeroShare * 100)}% wrong. About $${cost.usd.toFixed(2)} in checks.`,
    "",
    "Worst shots:",
    ...lines,
    "",
    `▶️ [Watch](${links.preview})  ·  ✅ [Approve (publish as it is)](${links.approve})  ·  ❌ [Reject](${links.reject})`,
    "Fix the shots and re-render, or approve it as it is. Unanswered, it expires after 48 h.",
  ].join("\n");
  return {
    ping: true,
    content: `🛑 Release gate held "${title}" (private, not uploaded).`,
    embeds: [
      {
        title: `🛑 Release gate: ${title}`,
        description: description.slice(0, 4000),
        color: COLOURS.warn,
      },
    ],
  };
}

/** The services the gate step needs (a slice of src/pipeline.ts Services, so tests can fake it). */
export interface GateServices {
  db: Db;
  cfg: Pick<Config, "unattendedEditorial" | "releaseGateMaxWeak" | "dataDir" | "releaseGateMinMean" | "releaseGateMaxZero" | "writerNotesGuard" | "releaseGateMaxSlate" | "releaseGateMinFootage" | "releaseGateMinFootageRanking"> &
    Partial<Pick<Config, "longShowsSaidMin" | "longExactShots">>;
  /** The "shows what is said" judge (src/qa/showssaid.ts askLocalVision); tests swap in a stub. */
  showsAsk?: ShowsSaidOptions["ask"];
  llm: Llm;
  notify(msg: DiscordMessage): Promise<unknown>;
  now(): Date;
  /** Episode folder, for the final video and the frames (tests point it at a temp folder). */
  episodeDir(id: string): string;
  /** The picture scan for the empty slate (src/qa/slate.ts); tests swap in a stub. */
  scan?: (video: string) => Promise<FrameScan>;
  /** The frame grabber (ffmpeg); tests swap in a stub. */
  frame?: (video: string, seconds: number, dest: string) => Promise<string>;
}

export interface GateResult {
  /** LONG_SHOWS_SAID_MIN: the media behind lines that do not show what they say, dropped by a recut (src/qa/showssaid.ts missedMedia). */
  showsMissed?: { files: string[]; fillers: string[] };
  /** Every reason it failed is about pictures, which a recut can change. */
  recuttable?: boolean;
  reviewedBy?: "codex";
  pass: boolean;
  stats: GateStats;
  visuals?: GateVisuals;
  reasons: string[];
  shots: ScoredShot[];
  cost: ReturnType<typeof estimateGateCost>;
  checked_at: string;
  /** Which render these scores belong to (the render QA's checked_at), so a retry never pays twice. */
  for: string | null;
}

/** The whole-film measures: the plan, the finished picture, the footage and the graphics check's verdicts. */
export async function gateVisuals(
  s: Pick<GateServices, "db" | "scan">,
  ep: Pick<Episode, "id" | "assets_json">,
  windows: SlateInput["windows"],
  moments: SlateInput["moments"],
  video?: string,
): Promise<GateVisuals> {
  const a = ep.assets_json ?? {};
  const read = planSlate({
    plan: a.longPlan!,
    windows,
    moments,
    quiet: a.quietMoments,
    clips: a.clips,
  });
  const scanned = video
    ? await (s.scan ?? scanVideo)(video).catch((err) => {
        log("warn", "the release gate could not read the frames for the slate", {
          episode: ep.id,
          error: errorMessage(err),
        });
        return undefined;
      })
    : undefined;
  const rows = await s.db
    .query<{ detail: { problems?: Array<{ problems?: string[] }> } }>(
      `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'graphics_prepass' ORDER BY created_at DESC LIMIT 1`,
      [ep.id],
    )
    .catch(() => []);
  const said = rows[0]?.detail?.problems?.flatMap((p) => p.problems ?? []) ?? [];
  const seen = (a.footageFirst as { sourcesSeen?: number } | undefined)?.sourcesSeen ?? 0;
  return {
    planSlate: read.share,
    frameSlate: scanned?.share,
    footage: read.footageShare,
    footagePlenty: seen >= PLENTY_SOURCES,
    placeholders: badTextMutes(said).length,
  };
}

type ReviewContext = { segments: Segment[]; chapters: Array<{ game: string; year?: number }> };

function reviewTimeline(ep: Episode, ctx: ReviewContext) {
  const plan = ep.assets_json!.longPlan!;
  const words = ep.assets_json!.words ?? [];
  const moments = [...(ep.script_json!.entries ?? [])]
    .sort((a, b) => b.rank - a.rank)
    .map((e) => e.moments ?? []);
  const windows = momentWindows(
    ctx.segments,
    words,
    moments.map((m) => m.length),
    moments.map((e) => e.map(momentKeys)),
  );
  const shots = gateShots(plan, words, windows, ctx.chapters);
  return { plan, words, moments, windows, shots };
}

/** A matching timestamp alone cannot authenticate a partial, reordered or stale review. */
function coversCurrentEdit(prior: GateResult, ep: Episode, ctx: ReviewContext): boolean {
  if (!prior.for || prior.reviewedBy !== "codex" || !prior.shots.length ||
      !ep.assets_json?.longPlan || !ep.script_json || !Number.isFinite(prior.visuals?.frameSlate)) return false;
  const { shots } = reviewTimeline(ep, ctx);
  return shots.length === prior.shots.length && shots.every((s, i) => {
    const saved = prior.shots[i];
    return !!saved && saved.index === s.index && saved.frame === s.frame &&
      saved.start === s.start && saved.end === s.end && saved.words === s.words &&
      saved.chapter === s.chapter && saved.entry === s.entry && saved.moment === s.moment &&
      saved.score !== undefined && Number.isInteger(saved.score) && saved.score >= 0 && saved.score <= 3 &&
      (!needsSequence(s) || saved.evidence === "sequence") &&
      (!prior.pass || (!saved.unsafe && !saved.wrongGame));
  });
}

/** Scores a rendered documentary's shots and decides; nothing is written to the episode here. */
export async function scoreEpisode(
  s: GateServices,
  ep: Episode,
  ctx: ReviewContext,
): Promise<GateResult> {
  const assets = ep.assets_json ?? {};
  const script = ep.script_json!;
  const { plan, words, moments, windows, shots } = reviewTimeline(ep, ctx);
  const cost = estimateGateCost(shots.length);
  const dir = s.episodeDir(ep.id);
  const video = path.join(dir, assets.video ?? "short.mp4");
  const frameDir = path.join(dir, "qa", "gate");
  await fs.rm(frameDir, { recursive: true, force: true });
  const grab = s.frame ?? gateFrame;
  let scored: ScoredShot[];
  try {
    scored = await scoreShots(shots, {
      llm: s.llm,
      headline: script.headline,
      game: script.game_title,
      kind: longKindLabel(longFormatOf(script)),
      sequence: s.cfg.unattendedEditorial && !s.frame
        ? (shot) => gateSequence(video, shot, path.join(frameDir, `seq${shot.index}.jpg`)) : undefined,
      frame: (shot) =>
        grab(
          video,
          shot.frame / plan.fps,
          path.join(frameDir, `s${shot.index}.jpg`),
        ),
    });
  } finally {
    await fs
      .rm(frameDir, { recursive: true, force: true })
      .catch(() => undefined);
  }
  const unscored = scored.filter((x) => x.score === undefined).length;
  if (s.cfg.unattendedEditorial && (!shots.length || unscored > 0))
    throw new Error(`release gate: incomplete shot coverage (${shots.length - unscored}/${shots.length})`);
  if (shots.length && unscored > shots.length / 2)
    throw new Error(
      `release gate: ${unscored} of ${shots.length} shots could not be scored`,
    );
  const stats = gateStats(scored);
  const visuals = await gateVisuals(s, ep, windows, moments, video);
  let showsMissed: GateResult["showsMissed"];
  // LONG_SHOWS_SAID_MIN: a ranking's lines judged against their briefs, frame by frame, before the decision. With
  // LONG_EXACT_SHOTS on and the minimum at 0 the share is measured and logged only (the way to learn a fair minimum):
  // nothing is held and nothing extra goes to a recut.
  const showsEnforced = (s.cfg.longShowsSaidMin ?? 0) > 0;
  if ((showsEnforced || s.cfg.longExactShots) && longFormatOf(script) === "ranking") {
    const said = await checkShowsSaid({
      briefs: lineBriefs(script),
      segments: ctx.segments,
      words,
      plan,
      frame: (sec, dest) => grab(video, sec, dest),
      workDir: path.join(dir, "qa", "shows"),
      ...(s.showsAsk ? { ask: s.showsAsk } : {}),
    }).finally(() => fs.rm(path.join(dir, "qa", "shows"), { recursive: true, force: true }).catch(() => undefined));
    if (showsEnforced) showsMissed = missedMedia(said.lines, assets);
    visuals.showsSaid = { share: said.share, judged: said.judged, checked: said.checked, movingExact: said.movingExact };
    await logEvent(s.db, ep.id, "shows_said", {
      enforced: showsEnforced,
      share: Math.round(said.share * 1000) / 1000,
      judged: said.judged,
      checked: said.checked,
      movingExact: said.movingExact,
      misses: said.lines.filter((l) => l.verdict === "no").slice(0, 12).map((l) => ({ at: mmss(l.start), line: l.text.slice(0, 90), show: l.show.slice(0, 80), seen: l.seen })),
    });
  }
  if (s.cfg.unattendedEditorial && visuals.frameSlate === undefined)
    throw new Error("release gate: the final picture scan is unavailable");
  const { pass, reasons } = gateDecision(
    stats,
    {
      minMean: s.cfg.releaseGateMinMean,
      maxZero: s.cfg.releaseGateMaxZero,
      maxSlate: s.cfg.releaseGateMaxSlate,
      ...((s.cfg.longShowsSaidMin ?? 0) > 0 ? { minShowsSaid: s.cfg.longShowsSaidMin } : {}),
      // A documentary leans on footage; a ranking on its art; a recap reuses its Shorts and isn't held to a share.
      minFootage:
        longFormatOf(script) === "documentary"
          ? s.cfg.releaseGateMinFootage
          : longFormatOf(script) === "ranking"
            ? s.cfg.releaseGateMinFootageRanking
            : undefined,
    },
    s.cfg.writerNotesGuard
      ? releaseWriterNotes({
          script: ep.script_json,
          words: ep.assets_json?.words,
        })
      : [],
    visuals,
  );
  // Unattended, from 29 Nov 2026 to 3 Dec: not one shot at 0 and not one at 1. The best film ever scored has 0.3% at 0,
  // so nothing long could go out. Both are shares of screen time now (RELEASE_GATE_MAX_ZERO, RELEASE_GATE_MAX_WEAK).
  const weakShare = s.cfg.unattendedEditorial ? weakShareOf(scored) : 0;
  const maxWeak = s.cfg.releaseGateMaxWeak ?? MAX_WEAK_SHARE;
  const weak = weakShare > maxWeak;
  if (weak)
    reasons.push(
      `${Math.round(weakShare * 100)}% of screen time shows only a generic visual for the narration (allowed ${Math.round(maxWeak * 100)}%)`,
    );
  // Not a share: one picture an advertiser could object to is too many.
  const unsafe = s.cfg.unattendedEditorial ? scored.filter((x) => x.unsafe) : [];
  if (unsafe.length)
    reasons.push(`${unsafe.length} shots may be unsafe for advertisers (${unsafe.map((x) => mmss(x.start)).slice(0, 5).join(", ")})`);
  const wrongGame = s.cfg.unattendedEditorial ? scored.filter((x) => x.wrongGame) : [];
  if (wrongGame.length)
    reasons.push(`${wrongGame.length} shots show a different game (${wrongGame.slice(0, 5).map((x) => mmss(x.start)).join(", ")})`);
  const pictures = reasons.filter((r) => /shows the wrong thing|generic visual|mean shot score|unsafe for advertisers|show what they say|show a different game/.test(r));
  return {
    reviewedBy: s.cfg.unattendedEditorial ? "codex" : undefined,
    pass: pass && !weak && !unsafe.length && !wrongGame.length,
    recuttable: reasons.length > 0 && pictures.length === reasons.length,
    stats,
    visuals,
    reasons,
    shots: scored,
    ...(showsMissed ? { showsMissed } : {}),
    cost,
    checked_at: s.now().toISOString(),
    for:
      typeof ep.qa_json?.checked_at === "string" ? ep.qa_json.checked_at : null,
  };
}

/**
 * The gate as a pipeline step, run on a rendered documentary before its approval: true when the episode was
 * held (the caller stops), false when it may carry on. A gate that cannot run (the model down, no video) lets
 * the documentary carry on as before the gate existed, and says so on Discord. Scores already on the episode
 * for this render are reused, so a retry never pays twice.
 */
export async function releaseGateStep(
  s: GateServices,
  ep: Episode,
  ctx: {
    segments: Segment[];
    chapters: Array<{ game: string; year?: number }>;
    links: { approve: string; reject: string; preview: string };
  },
): Promise<boolean> {
  const title =
    ep.script_json?.youtube.title ?? ep.script_json?.headline ?? ep.id;
  const prior = ep.qa_json?.release as GateResult | undefined;
  let result: GateResult;
  if (prior && Array.isArray(prior.shots) && prior.for === (ep.qa_json?.checked_at ?? null) &&
      (!s.cfg.unattendedEditorial || coversCurrentEdit(prior, ep, ctx))) {
    result = prior;
  } else {
    try {
      result = await scoreEpisode(s, ep, ctx);
    } catch (err) {
      log("warn", "release gate could not run", {
        episode: ep.id,
        error: errorMessage(err),
      });
      await logEvent(s.db, ep.id, "release_gate", {
        skipped: errorMessage(err).slice(0, 300),
      });
      if (s.cfg.unattendedEditorial) throw err; // The episode worker backs off and bounds retries.
      await s.notify({
        content: `⚠️ The release gate could not check "${title}" (${errorMessage(err).slice(0, 160)}). It carries on to its usual publish path unchecked.`,
      });
      return false;
    }
    const qa = { ...(ep.qa_json ?? {}), release: result };
    await s.db.query(`UPDATE episodes SET qa_json = $2 WHERE id = $1`, [
      ep.id,
      JSON.stringify(qa),
    ]);
    await logEvent(s.db, ep.id, "release_gate", {
      pass: result.pass,
      reasons: result.reasons,
      ...result.stats,
      cost: result.cost,
      worst: worstShots(result.shots, WORST_SHOTS).map((x) => ({
        at: mmss(x.start),
        score: x.score,
        words: x.words.slice(0, 120),
        reason: x.reason,
      })),
    });
    log(result.pass ? "info" : "warn", "release gate", {
      episode: ep.id,
      pass: result.pass,
      mean: Math.round(result.stats.mean * 100) / 100,
      zero: Math.round(result.stats.zeroShare * 1000) / 1000,
      three: Math.round(result.stats.threeShare * 1000) / 1000,
      shots: result.stats.shots,
      usd: result.cost.usd,
    });
  }
  if (result.pass) {
    await s.notify({
      level: "info",
      content: `✅ "${title}" passed the release gate: mean shot score ${result.stats.mean.toFixed(2)} of 3, ${Math.round(result.stats.zeroShare * 100)}% of screen time wrong, ${result.stats.shots} shots, about $${result.cost.usd.toFixed(2)}.`,
    });
    return false;
  }
  if (s.cfg.unattendedEditorial) {
    const assets = ep.assets_json!;
    const scoredWrong = wrongMedia(result.shots, assets);
    // A line that does not show what it says sends its media back too, so the recut sources it again.
    const wrong = {
      files: [...new Set([...scoredWrong.files, ...(result.showsMissed?.files ?? [])])],
      fillers: [...new Set([...scoredWrong.fillers, ...(result.showsMissed?.fillers ?? [])])],
    };
    const recuts = assets.releaseRepair ? (assets.releaseRepair.recuts ?? 1) : 0;
    // Only for what other media can put right: writer's notes, placeholders or the slate would fail the recut too.
    if (recuts < MAX_RECUTS && result.recuttable && (wrong.files.length || wrong.fillers.length)) {
      // Read again: a title corrected while the review ran must not be undone.
      const script = (await getEpisode(s.db, ep.id))?.script_json ?? ep.script_json ?? {};
      const next = recutWithout(assets, script as never, wrong, assets.releaseRepair, recuts + 1);
      if (await transition(s.db, ep.id, "rendered", "voiced", { assets_json: next.assets, script_json: next.script as never, qa_json: null }))
        await logEvent(s.db, ep.id, "release_repair", { excludedFiles: wrong.files, fillers: wrong.fillers, recut: recuts + 1 });
    } else if (await transition(s.db, ep.id, "rendered", "rejected", {
      last_error: result.reasons.join(", ") || "release quality below threshold",
    })) {
      await logEvent(s.db, ep.id, "editorial_rejected", { reasons: result.reasons });
    }
    return true;
  }
  // Held: it waits for the owner like a manual approval (Approve publishes it as it is; a fix and re-render
  // starts the gate afresh). The status moves first so a failed notice can never let it slip through.
  const held = await transition(s.db, ep.id, "rendered", "awaiting_approval", {
    approval_mode: "manual",
    approval_requested_at: s.now(),
  });
  if (!held) return true;
  await logEvent(s.db, ep.id, "release_gate_held", { reasons: result.reasons });
  await s.notify(
    heldNotice(
      title,
      result.stats,
      result.reasons,
      worstShots(result.shots, WORST_SHOTS),
      result.cost,
      ctx.links,
    ),
  );
  return true;
}
