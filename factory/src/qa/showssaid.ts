// "Shows what is said" (owner, 5 Dec 2026, on the Half-Life ranking: "Every single thing spoke about needs actual
// moving game footage demonstrating exactly what is being spoken about"). The release gate scored whether a shot was
// the right game; this asks, line by line, whether the picture on screen while a line is spoken shows the thing the
// line's brief names (src/editorial/linebrief.ts): the tram ride, the gravity gun, the character. The free local
// vision model on the PC looks at one frame from the middle of each line; generic lines (the intro's rule, a sign-off)
// are not checked. The share of checked lines that show their thing (a partial match counts half) is logged, and with
// LONG_SHOWS_SAID_MIN above 0 a video under it is held for re-sourcing (src/qa/releaseGate.ts).

import fs from "node:fs/promises";
import path from "node:path";
import { splitSentences, type LongPlan } from "../render/longplan.ts";
import type { Segment } from "../render/timeline.ts";
import type { LineBrief } from "../editorial/linebrief.ts";
import { fetchWithTimeout } from "../lib/util.ts";
import {
  LOCAL_VISION_MODEL,
  LOCAL_VISION_URL,
  THINK_ROOM,
  visionAnswer,
  visionImage,
} from "../assets/localvision.ts";

export type ShowsVerdict = "yes" | "partly" | "no";

export interface LineCheck {
  segment: number;
  /** The entry's index in spoken order, for an entry's line. */
  entry?: number;
  sentence: number;
  text: string;
  game?: string;
  show: string;
  kind: LineBrief["kind"];
  /** Seconds on the narration's timeline. */
  start: number;
  end: number;
  /** What the plan has on screen at the line's middle: moving footage, a still, a filler visual or the plate. */
  media?: "clip" | "image" | "filler" | "plate";
  /** The plan's media on screen at the line's middle, for the recut (src/qa/releaseGate.ts). */
  shot?: { type: string; index: number; entry?: number };
  verdict?: ShowsVerdict;
  /** True when the verdict is by rule (a filler visual), not the model's: never sent to the recut. */
  ruled?: boolean;
  /** What the model saw, for the log and the contact sheet. */
  seen?: string;
}

export interface ShowsSaidReport {
  /** Lines with a game or a shot to show (generic lines are not checked). */
  checked: number;
  /** Lines whose frame was judged. */
  judged: number;
  /** Judged lines that show their thing, a partial match counting half, over judged lines (0 when none). */
  share: number;
  /** Judged lines whose picture is moving footage AND shows their thing in full. */
  movingExact: number;
  lines: LineCheck[];
}

/**
 * When each brief's sentence is spoken (pure), from the voice's word timings: a segment's sentence k starts at the
 * word after its earlier sentences' words, as the planner times its moments (src/render/longplan.ts momentWindows).
 */
export function lineTimes(
  briefs: readonly LineBrief[],
  segments: readonly Segment[],
  words: ReadonlyArray<{ start: number; end: number }>,
): Array<{ start: number; end: number }> {
  const count = new Map<number, number>();
  for (const b of briefs) count.set(b.segment, (count.get(b.segment) ?? 0) + 1);
  return briefs.map((b) => {
    const seg = segments[b.segment];
    if (!seg) return { start: 0, end: 0 };
    // The voice's text splits differently (it says "vs." as "versus"): no timing beats a wrong one.
    if (splitSentences(seg.text).length !== count.get(b.segment)) return { start: seg.start, end: seg.start };
    const segEnd =
      b.segment === segments.length - 1
        ? seg.end
        : segments[b.segment + 1]!.start;
    const ws = words.filter(
      (w) => w.start >= seg.start - 0.05 && w.start < segEnd,
    );
    const lens = splitSentences(seg.text).map(
      (x) => x.split(/\s+/).filter(Boolean).length,
    );
    const before = lens.slice(0, b.sentence).reduce((a, n) => a + n, 0);
    const start =
      b.sentence === 0 ? seg.start : (ws[before]?.start ?? seg.start);
    const next = ws[before + (lens[b.sentence] ?? 0)];
    const end = b.sentence >= lens.length - 1 || !next ? segEnd : next.start;
    return { start, end: Math.max(start, end) };
  });
}

/** The plan's media type on screen at a time (pure); undefined past the last shot. */
export function mediaAt(
  plan: Pick<LongPlan, "fps" | "shots">,
  seconds: number,
): LineCheck["media"] {
  const f = Math.round(seconds * plan.fps);
  const shot = plan.shots.find((x) => x.start <= f && f < x.end);
  return shot?.media.type;
}

/** The report's numbers from its judged lines (pure). */
export function showsSaidSummary(lines: LineCheck[]): ShowsSaidReport {
  const checked = lines.filter((l) => l.kind !== "generic");
  const judged = checked.filter((l) => l.verdict);
  const score = judged.reduce(
    (n, l) => n + (l.verdict === "yes" ? 1 : l.verdict === "partly" ? 0.5 : 0),
    0,
  );
  return {
    checked: checked.length,
    judged: judged.length,
    share: judged.length ? score / judged.length : 0,
    movingExact: judged.filter((l) => l.verdict === "yes" && l.media === "clip")
      .length,
    lines,
  };
}

/** The question for one line's frame (pure, so its wording is tested). */
export function showsPrompt(
  b: Pick<LineBrief, "game" | "text" | "show" | "kind">,
): string {
  return `You check one frame of a gaming video against what the narrator is saying at that moment.
Game: ${b.game ?? "unknown"}
The narrator says: "${b.text}"
The picture should show (${b.kind}): ${b.show}
Answer in JSON: {"shows": "yes" | "partly" | "no", "seen": "what the frame actually shows, at most 15 words"}.
yes: the frame clearly shows that exact thing from that game (the scene, the mechanic in use, the character or the place).
partly: the right game and a related scene, but not the exact thing named.
no: anything else: another game, a title card, a logo, box art, a menu, a graphic made of text, a black or blank frame.`;
}

const SCHEMA = {
  type: "object",
  properties: {
    shows: { type: "string", enum: ["yes", "partly", "no"] },
    seen: { type: "string" },
  },
  required: ["shows", "seen"],
};

/** The model's verdict from its answer (pure): anything unreadable is no verdict, never a guess. */
export function verdictOf(parsed: unknown): {
  verdict?: ShowsVerdict;
  seen: string;
} {
  const p = parsed as { shows?: unknown; seen?: unknown } | undefined;
  const v = String(p?.shows ?? "").toLowerCase();
  const seen = String(p?.seen ?? "").slice(0, 160);
  return v === "yes" || v === "partly" || v === "no"
    ? { verdict: v, seen }
    : { seen };
}

/** One frame judged by the local vision model (Ollama on the PC). Throws when the model cannot be reached. */
export async function askLocalVision(
  frame: string,
  b: LineBrief,
): Promise<{ verdict?: ShowsVerdict; seen: string }> {
  const image = await visionImage(frame);
  const ask = (plain: boolean) =>
    fetchWithTimeout(
      `${LOCAL_VISION_URL}/api/chat`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: LOCAL_VISION_MODEL,
          stream: false,
          ...(plain ? {} : { think: false }),
          format: SCHEMA,
          keep_alive: process.env.LOCAL_VISION_KEEP_ALIVE ?? "20s",
          options: {
            temperature: 0,
            num_predict: 120 + 2 * THINK_ROOM,
            num_ctx: 8192,
          },
          messages: [
            { role: "user", content: showsPrompt(b), images: [image] },
          ],
        }),
      },
      120_000,
    );
  let res = await ask(false);
  if (res.status === 400) res = await ask(true);
  if (!res.ok)
    throw new Error(
      `ollama ${res.status}: ${(await res.text()).slice(0, 200)}`,
    );
  return verdictOf(
    visionAnswer(
      (await res.json()) as {
        message?: { content?: string; thinking?: string };
      },
    ),
  );
}

export interface ShowsSaidOptions {
  briefs: LineBrief[];
  segments: Segment[];
  words: ReadonlyArray<{ start: number; end: number }>;
  plan: Pick<LongPlan, "fps" | "shots">;
  /** A frame of the rendered video at a time, written to `dest` (the release gate's frame grabber). */
  frame: (seconds: number, dest: string) => Promise<string>;
  workDir: string;
  /** The judge; the local vision model unless a test gives its own. */
  ask?: (
    frame: string,
    b: LineBrief,
  ) => Promise<{ verdict?: ShowsVerdict; seen: string }>;
  /** Only lines starting before this many seconds (a proof of the opening minutes). */
  until?: number;
}

/**
 * Every non-generic line's frame judged against its brief. A filler visual is "partly" without asking: a graphic drawn
 * for the line shows what it says, but not as game footage. It is never sent to the recut from here (the gate's own
 * scorer still sends a filler it scored 0). The empty plate is left unjudged: no recut can source it, and the slate
 * check already holds a video for it. A line the model could not judge stays unjudged and out of the share.
 */
export async function checkShowsSaid(
  o: ShowsSaidOptions,
): Promise<ShowsSaidReport> {
  const times = lineTimes(o.briefs, o.segments, o.words);
  const ask = o.ask ?? askLocalVision;
  await fs.mkdir(o.workDir, { recursive: true });
  const lines: LineCheck[] = [];
  let failures = 0;
  for (const [i, b] of o.briefs.entries()) {
    const t = times[i]!;
    if (o.until !== undefined && t.start >= o.until) break;
    const mid = (t.start + t.end) / 2;
    const line: LineCheck = {
      segment: b.segment,
      ...(b.entry !== undefined ? { entry: b.entry } : {}),
      sentence: b.sentence,
      text: b.text,
      ...(b.game ? { game: b.game } : {}),
      show: b.show,
      kind: b.kind,
      start: t.start,
      end: t.end,
      media: mediaAt(o.plan, mid),
    };
    const at = o.plan.shots.find((x) => x.start <= Math.round(mid * o.plan.fps) && Math.round(mid * o.plan.fps) < x.end);
    if (at) line.shot = { type: at.media.type, index: at.media.index, ...(at.media.entry !== undefined ? { entry: at.media.entry } : {}) };
    lines.push(line);
    // A line with no timing is not judged (lineTimes), nor a generic one.
    // An entry's first sentence carries the rank card over the entry's art: not a line to judge.
    if (b.kind === "generic" || t.end - t.start < 0.5 || (b.entry !== undefined && b.sentence === 0)) continue;
    // The model down: after three lines in a row it could not judge, the rest are left unjudged, not waited on.
    if (failures >= 3) {
      line.seen = "not judged: the vision model did not answer";
      continue;
    }
    if (line.media === "plate") {
      line.seen = "the empty plate (left to the slate check)";
      continue;
    }
    if (line.media === "filler") {
      line.verdict = "partly";
      line.ruled = true;
      line.seen = "the line's own graphic, not game footage";
      continue;
    }
    try {
      const file = await o.frame(mid, path.join(o.workDir, `line${i}.jpg`));
      Object.assign(line, await ask(file, b));
      failures = 0;
    } catch (err) {
      failures++;
      line.seen = `not judged: ${String((err as Error)?.message ?? err).slice(0, 120)}`;
    }
  }
  return showsSaidSummary(lines);
}

/**
 * The media behind the lines that do not show what they say, for the recut (pure): a file goes when more of its checked
 * lines miss than show their thing, so a recut drops it and the lines are searched for again. A sentence's graphic is
 * judged by rule and never sent from here. The art under an entry's rank card (its first sentence) never goes: the card
 * needs it whatever the other lines show. Clip indexes are read through the plan's own clip list
 * (longPlanVisualInputs), as src/qa/recut.ts wrongFiles does.
 */
export function missedMedia(
  lines: readonly LineCheck[],
  assets: {
    longPlanVisualInputs?: { files: string[] };
    clips?: ReadonlyArray<{ file: string }>;
    images?: ReadonlyArray<{ file: string }>;
  },
): { files: string[]; fillers: string[] } {
  const miss = new Map<string, number>();
  const hit = new Map<string, number>();
  const fileOf = (shot: NonNullable<LineCheck["shot"]>) =>
    shot.type === "clip"
      ? (assets.longPlanVisualInputs?.files[shot.index] ?? assets.clips?.[shot.index]?.file)
      : shot.type === "image"
        ? assets.images?.[shot.index]?.file
        : undefined;
  const cardArt = new Set(
    lines.flatMap((l) => (l.entry !== undefined && l.sentence === 0 && l.shot ? [fileOf(l.shot)].filter((f): f is string => !!f) : [])),
  );
  for (const l of lines) {
    if (!l.verdict || !l.shot || l.ruled || l.shot.type === "filler") continue;
    const file = fileOf(l.shot);
    if (!file || cardArt.has(file)) continue;
    const to = l.verdict === "no" ? miss : hit;
    to.set(file, (to.get(file) ?? 0) + 1);
  }
  return { files: [...miss.keys()].filter((f) => miss.get(f)! > (hit.get(f) ?? 0)), fillers: [] };
}
