// CALLBACK_SHORTS: the callback chain Short's impure side (the rules and the plans are src/callbacks.ts).
//   - prepareCallbackClips: one tick at a time, the clips the library's makeable chains pin are fetched into
//     data/callbacks/clips as vertical 1080x1920 cuts with their own sound: the owner's stream recordings from the
//     recording folder, a creator's upload through the YouTube guard (its pauses and the signed-in lane respected), a
//     game's scene index proxy. A paused YouTube is waited out quietly; nothing is fetched at slot time.
//   - selectCallback: in the callback's Why slot, the next chain whose clips are all on disk becomes a Why episode
//     with the chain on its story; its sources are the links' own outlets.
//   - stepRenderCallback: the voice split for the heard moments, the cut (each line its own game's clip, the payoff
//     opening and closing the Short, silent but for the heard moments, so car radio never plays), the render, then the
//     usual checks: technical, black frames and, with UNATTENDED_EDITORIAL, the shot review of every narrated shot.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Services } from "./pipeline.ts";
import {
  createEpisode,
  logEvent,
  transition,
  type Episode,
  type EpisodeAssets,
} from "./episodes.ts";
import type { StoryCluster } from "./discovery/cluster.ts";
import { LANE_PRIORITY, dayKey, localTime, weekday } from "./lanes.ts";
import { FFMPEG } from "./lib/bin.ts";
import { runCapped } from "./lib/child.ts";
import { errorMessage, log, shortId } from "./lib/util.ts";
import { isYtPaused, isYtRecentFailure } from "./lib/ytguard.ts";
import { quoteDownloadArgs } from "./assets/quoteclip.ts";
import { vodDirectories } from "./voddir.ts";
import { listRecordings } from "./vodindex/vods.ts";
import { blackSpans } from "./qa/media.ts";
import { readRun, whyRunEntry } from "./shortrun.ts";
import { shortSampleTimes } from "./qa/vision.ts";
import {
  buildSegments,
  srtFromWords,
  type SegmentInput,
} from "./render/timeline.ts";
import { speakable, speakContext } from "./voice/speakable.ts";
import { tidyLoopLine, type Script } from "./editorial/schema.ts";
import {
  gateSequence,
  gateShots,
  scoreShots,
  shortMismatches,
  type ScoredShot,
} from "./qa/releaseGate.ts";
import { BEDS } from "./render/soundscape.ts";
import { bedSeed, chooseBed } from "./render/bedrotation.ts";
import { COLOUR } from "./render/brand.ts";
import type { Word } from "./voice/elevenlabs.ts";
import {
  PAYOFF_GAME,
  callbackQuestion,
  callbackStory,
  chainProblems,
  creditSegments,
  isCallbackSlot,
  linkPins,
  nextChain,
  parseCallbackLibrary,
  pinKey,
  pinsToFetch,
  planHears,
  sayableLinks,
  planShots,
  shortName,
  shotCredits,
  shotGaps,
  type CallbackChain,
  type CallbackPin,
  type CallbackStory,
  type Shot,
  type Span,
} from "./callbacks.ts";

export const DEFAULT_CALLBACK_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "callbacks.json",
);

/** The chain library; a broken file is logged and is no library. */
export function readCallbacks(file: string): CallbackChain[] {
  const f = file || DEFAULT_CALLBACK_FILE;
  let text: string;
  try {
    text = fs.readFileSync(f, "utf8");
  } catch (err) {
    log("warn", "callback library unreadable", {
      file: f,
      error: errorMessage(err),
    });
    return [];
  }
  const { chains, problems } = parseCallbackLibrary(text);
  if (problems.length)
    log("warn", "callback library has problems", {
      file: f,
      problems: problems.slice(0, 8),
    });
  return chains;
}

export const clipDir = (dataDir: string) =>
  path.join(dataDir, "callbacks", "clips");
export const clipFile = (dataDir: string, pin: CallbackPin) =>
  path.join(clipDir(dataDir), `${pinKey(pin)}.mp4`);

/** Whether a pin's cut is on disk (a broken half-written file is too small to count). */
export function clipReady(dataDir: string): (pin: CallbackPin) => boolean {
  return (pin) => {
    try {
      return fs.statSync(clipFile(dataDir, pin)).size > 50_000;
    } catch {
      return false;
    }
  };
}

/** Tries a chain gets: one that failed or was dropped (a render fault, a fact check) may be made once more. */
export const CALLBACK_TRIES = 2;

/** The chain a callback episode's hash names ("callback:<id>" or "callback:<id>:<try>") (pure). */
export const chainOfHash = (hash: string) => hash.replace(/^callback:/, "").replace(/:\d+$/, "");

/**
 * The chains spent (pure over the rows): one standing or published episode spends a chain, and so do CALLBACK_TRIES
 * that failed or were dropped. Also how many tries each chain has had, for the next try's hash.
 */
export function spentChains(rows: Array<{ hash: string; status: string }>): { spent: Set<string>; tries: Map<string, number> } {
  const tries = new Map<string, number>();
  const spent = new Set<string>();
  for (const r of rows) {
    const id = chainOfHash(r.hash);
    tries.set(id, (tries.get(id) ?? 0) + 1);
    if (r.status !== "failed" && r.status !== "rejected") spent.add(id);
  }
  for (const [id, n] of tries) if (n >= CALLBACK_TRIES) spent.add(id);
  return { spent, tries };
}

/** The chains already spent (made, or out of tries). */
export async function madeChains(db: Services["db"]): Promise<Set<string>> {
  return (await chainTries(db)).spent;
}

async function chainTries(db: Services["db"]) {
  const rows = await db.query<{ hash: string; status: string }>(
    `SELECT story_hash AS hash, status FROM episodes WHERE story_hash LIKE 'callback:%'`,
  );
  return spentChains(rows);
}

/** The fill for a source under 720 lines: the whole frame across the width over a blurred, darkened copy of itself. */
export const FIT_FILTER =
  "split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.12[bg];[b]scale=1080:-2:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30";
/** The centre of an HD frame, full screen. */
export const CROP_FILTER =
  "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920:flags=lanczos,setsar=1,fps=30";

/**
 * ffmpeg arguments for a vertical 1080x1920 cut of a source (pure): the centre of an HD frame full screen (a low-res one
 * fitted over a blurred fill), 30 fps, its own sound kept (or silence when it has none, so every cut has a sound track
 * for the heard moments).
 */
export function verticalArgs(
  input: string,
  start: number,
  seconds: number,
  out: string,
  hasAudio: boolean,
  lowRes = false,
  /** A letterboxed source's picture area ("crop=W:H:X:Y"), cut out first so the bars never reach the Short. */
  bars = "",
): string[] {
  return [
    "-v",
    "error",
    "-y",
    "-ss",
    start.toFixed(3),
    "-i",
    input,
    ...(hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
    "-t",
    seconds.toFixed(3),
    "-map",
    "0:v:0",
    "-map",
    hasAudio ? "0:a:0" : "1:a:0",
    "-vf",
    `${bars ? `${bars},` : ""}${lowRes ? FIT_FILTER : CROP_FILTER}`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-shortest",
    "-movflags",
    "+faststart",
    out,
  ];
}

/** The picture area cropdetect settled on (pure): "crop=W:H:X:Y" when bars take over 5% of a side, else "". */
export function barsCrop(cropdetect: string, width: number, height: number): string {
  const all = [...cropdetect.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  const m = all.at(-1);
  if (!m || !width || !height) return "";
  const [w, h, x, y] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (w < width * 0.5 || h < height * 0.5) return "";
  // Bars are even: the same margin top and bottom (or left and right). A dark sky over a lit street is not bars.
  if (Math.abs(y - (height - h - y)) > 8 || Math.abs(x - (width - w - x)) > 8) return "";
  return w < width * 0.95 || h < height * 0.95 ? `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]}` : "";
}

/** Whether the picture left after any bars is under 720 lines (pure): a letterboxed 720p trailer is low-res. */
export function lowAfterBars(bars: string, height: number): boolean {
  const h = Number(bars.match(/^crop=\d+:(\d+):/)?.[1] ?? height);
  return h > 0 && h < 720;
}

/** The letterbox bars over a source's stretch, if any, as a crop. */
async function probeBars(file: string, start: number, seconds: number, width: number, height: number): Promise<string> {
  const { stderr } = await runCapped(
    FFMPEG,
    ["-hide_banner", "-nostats", "-ss", start.toFixed(3), "-i", file, "-t", Math.min(20, seconds).toFixed(3), "-vf", "cropdetect=limit=24:round=2:reset=0", "-an", "-f", "null", "-"],
    { timeout: 120_000 },
  ).catch((err: { stderr?: unknown }) => ({ stderr: String(err?.stderr ?? "") }));
  return barsCrop(String(stderr), width, height);
}

/** Whether a source has sound and whether its picture is under 720 lines, from ffmpeg's own report. */
async function probeSource(file: string): Promise<{ audio: boolean; lowRes: boolean; width: number; height: number }> {
  const { stderr } = await runCapped(FFMPEG, ["-hide_banner", "-i", file], {
    timeout: 30_000,
  }).catch((err: { stderr?: unknown }) => ({
    stderr: String(err?.stderr ?? ""),
  }));
  const text = String(stderr);
  const video = text.match(/Stream #\d+:\d+[^\n]*Video:[^\n]*?(\d{2,5})x(\d{2,5})/);
  return {
    audio: /Stream #\d+:\d+(\[[^\]]*\])?(\([^)]*\))?: Audio:/.test(text),
    lowRes: !!video && Number(video[2]) < 720,
    width: video ? Number(video[1]) : 0,
    height: video ? Number(video[2]) : 0,
  };
}

/** Seconds of a media file, from ffmpeg's own report. */
export async function mediaSeconds(file: string): Promise<number> {
  const { stderr } = await runCapped(FFMPEG, ["-hide_banner", "-i", file], {
    timeout: 30_000,
  }).catch((err: { stderr?: unknown }) => ({
    stderr: String(err?.stderr ?? ""),
  }));
  const m = String(stderr).match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

/** Where a pin's source is on this machine, or undefined when it is not here. */
async function pinSource(
  cfg: Services["cfg"],
  pin: CallbackPin,
): Promise<string | undefined> {
  if (pin.kind === "vod") {
    for (const dir of vodDirectories()) {
      const rec = (await listRecordings(dir, [])).find(
        (r) => r.vodId === pin.vod,
      );
      if (rec) return rec.file;
    }
    return undefined;
  }
  if (pin.kind === "scene") {
    const f = path.join(cfg.dataDir, "sceneindex", pin.slug, "proxy.mp4");
    return fs.existsSync(f) ? f : undefined;
  }
  return undefined;
}

/** Fetches one pin into the clip cache. A paused or refused YouTube throws, for the caller to wait out. */
export async function fetchPin(
  cfg: Services["cfg"],
  pin: CallbackPin,
): Promise<string> {
  const out = clipFile(cfg.dataDir, pin);
  await fsp.mkdir(path.dirname(out), { recursive: true });
  const tmp = `${out}.part.mp4`;
  const seconds = pin.end - pin.start;
  if (pin.kind === "youtube") {
    const raw = `${out}.src.mkv`;
    if (!fs.existsSync(raw))
      await runCapped(
      cfg.ytdlpPath,
      quoteDownloadArgs(
        pin.id,
        pin.start,
        pin.end,
        raw,
        path.dirname(FFMPEG) || undefined,
      ),
      { timeout: 300_000, maxBuffer: 16 * 1024 * 1024 },
    );
    const p = await probeSource(raw);
    const bars = await probeBars(raw, 0, seconds, p.width, p.height);
    await runCapped(FFMPEG, verticalArgs(raw, 0, seconds, tmp, p.audio, lowAfterBars(bars, p.height) || !!pin.fit, bars), { timeout: 300_000 });
    await fsp.rename(tmp, out);
    await fsp.rm(raw, { force: true });
    return out;
  } else {
    const src = await pinSource(cfg, pin);
    if (!src)
      throw new Error(
        `callback clip source not on this machine: ${pinKey(pin)}`,
      );
    const p = await probeSource(src);
    const bars = await probeBars(src, pin.start, seconds, p.width, p.height);
    await runCapped(FFMPEG, verticalArgs(src, pin.start, seconds, tmp, p.audio, lowAfterBars(bars, p.height) || !!pin.fit, bars), {
      timeout: 300_000,
    });
  }
  await fsp.rename(tmp, out);
  return out;
}

let fetching = false;
/** Pins that failed, and when they may be tried again (an hour on): one stuck pin never holds up the rest. */
const retryAt = new Map<string, number>();
export const PIN_RETRY_MS = 3_600_000;

/**
 * When a failed pin is tried again (pure): after an hour, or when the guard said its pause ends (paused or recently
 * failed calls carry `until`), whichever is later, at most two days on.
 */
export function pinRetryAt(err: unknown, now: number): number {
  const until = Number((err as { until?: unknown } | undefined)?.until);
  const at = (isYtPaused(err) || isYtRecentFailure(err)) && Number.isFinite(until) ? until + 60_000 : 0;
  return Math.min(Math.max(now + PIN_RETRY_MS, at), now + 2 * 24 * 3_600_000);
}

/** One missing clip a tick for the chains that could be made; never blocks the tick, never two at once. */
export async function prepareCallbackClips(
  s: Pick<Services, "cfg" | "db">,
): Promise<void> {
  if (!s.cfg.callbackShorts || fetching) return;
  fetching = true;
  try {
    const chains = readCallbacks(s.cfg.callbackFile);
    if (!chains.length) return;
    const now = Date.now();
    const pin = pinsToFetch(chains, await madeChains(s.db), clipReady(s.cfg.dataDir)).find(
      (p) => (retryAt.get(pinKey(p)) ?? 0) <= now,
    );
    if (!pin) return;
    try {
      const file = await fetchPin(s.cfg, pin);
      retryAt.delete(pinKey(pin));
      log("info", "callback clip fetched", { clip: pinKey(pin), file });
    } catch (err) {
      retryAt.set(pinKey(pin), pinRetryAt(err, now));
      // A kept whole copy of the video (YT_WHOLE_VIDEO, src/lib/ytwhole.ts) was tried first and needs no request; this
      // pin's video is not on disk, so it is asked for again once the pause ends (not every hour), and the chains whose
      // clips are all on disk go ahead meanwhile.
      if (isYtPaused(err) || isYtRecentFailure(err))
        log("info", "callback clip waits for YouTube", {
          clip: pinKey(pin),
          error: errorMessage(err),
          retryAt: new Date(retryAt.get(pinKey(pin))!).toISOString(),
        });
      else log("warn", "callback clip fetch failed", { clip: pinKey(pin), error: errorMessage(err) });
    }
  } catch (err) {
    log("warn", "callback clip pass failed", { error: errorMessage(err) });
  } finally {
    fetching = false;
  }
}

/** Local "HH:MM" of an instant (pure). */
export function localHhmm(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
}

/** Whether a due Why slot is the callback's (its time and its day, the flag on). */
export function callbackSlotDue(cfg: Services["cfg"], due: Date): boolean {
  return isCallbackSlot(
    cfg,
    localHhmm(due, cfg.timezone),
    weekday(due, cfg.timezone),
  );
}

/**
 * Whether today's callback still holds a GTA VI place under GAME_DAY_CAP (like the GTA File part): its day, its slot
 * still to come or open, a chain ready, none made today and nothing else in its slot. So the day's GTA VI place is the
 * callback's and the format never adds a GTA Short.
 */
export async function callbackHoldsPlace(
  s: Pick<Services, "cfg" | "db" | "now">,
): Promise<boolean> {
  const { cfg, db } = s;
  if (
    !cfg.callbackShorts ||
    !cfg.whyEnabled ||
    !cfg.whySlots.includes(cfg.callbackSlot)
  )
    return false;
  const now = s.now();
  const today = dayKey(now, cfg.timezone);
  const slot = localTime(today, cfg.callbackSlot, cfg.timezone);
  if (
    !callbackSlotDue(cfg, slot) ||
    !cfg.whyDays.includes(weekday(slot, cfg.timezone))
  )
    return false;
  if (slot.getTime() < now.getTime() - 2 * 3_600_000) return false;
  if (cfg.shortRunFile && whyRunEntry(readRun(cfg.shortRunFile), slot, cfg.timezone)) return false;
  const chains = readCallbacks(cfg.callbackFile);
  const made = await madeChains(db);
  if (!nextChain(chains, made, clipReady(cfg.dataDir))) return false;
  const [taken] = await db.query(
    `SELECT 1 AS taken FROM episodes WHERE slot_at = $1 AND status NOT IN ('failed','rejected') LIMIT 1`,
    [slot],
  );
  return !taken;
}

/** The callback for a due slot: the next ready chain as a Why episode, or undefined (the Why editor then picks). */
export async function selectCallback(
  s: Services,
  due: Date,
): Promise<string | undefined> {
  const { cfg, db } = s;
  const chains = readCallbacks(cfg.callbackFile);
  const { spent, tries } = await chainTries(db);
  const ready = clipReady(cfg.dataDir);
  const chain = nextChain(chains, spent, ready);
  if (!chain) {
    const waiting = chains
      .filter((c) => !spent.has(c.id))
      .map((c) => {
        const problems = chainProblems(c);
        if (problems.length) return `${c.id}: ${problems.join("; ")}`;
        const pins = sayableLinks(c).flatMap((l) => linkPins(l));
        const unchecked = pins.filter((p) => !p.checked).map(pinKey);
        const missing = pins.filter((p) => !ready(p)).map(pinKey);
        return `${c.id}: ${unchecked.length ? `clips to check ${unchecked.join(", ")}` : ""}${missing.length ? ` clips to fetch ${missing.join(", ")}` : ""}`;
      });
    log("info", "no callback chain ready for the slot", { slot: due.toISOString(), waiting });
    await logEvent(db, null, "callback_waiting", { slot_at: due.toISOString(), waiting }).catch(() => undefined);
    return undefined;
  }
  const attempt = tries.get(chain.id) ?? 0;
  const story = callbackStory(chain);
  const now = s.now();
  // The links' own outlets are the writer's and the fact check's sources; a clip's page is a picture, not a source.
  const urls = [
    ...new Map(
      chain.links
        .filter((l) => story.links.some((x) => x.game === l.game))
        .flatMap((l) => l.sources)
        .filter((x) => !/youtube\.com|youtu\.be/.test(x.url))
        .map((x) => [x.url, x] as const),
    ).values(),
  ];
  const read = await Promise.all(
    urls.map((u) => s.fetchArticle(u.url).catch(() => undefined)),
  );
  const items = urls
    .map((u, i) => ({ u, a: read[i] }))
    .filter((x) => x.a)
    .map(({ u, a }) => ({
      title: a!.title,
      url: u.url,
      summary: "",
      publishedAt: now.toISOString(),
      source: u.outlet,
      sourceKind: "outlet" as const,
    }));
  if (!items.length) {
    log("warn", "callback chain has no readable source", { chain: chain.id });
    return undefined;
  }
  const first = story.links[0]!;
  const cluster: StoryCluster = {
    hash: attempt ? `callback:${chain.id}:${attempt + 1}` : `callback:${chain.id}`,
    headline: `GTA 6's ${chain.detail} goes back to ${shortName(first.game)} in ${first.year}`,
    items,
    sources: [...new Set(items.map((i) => i.source))],
    hasOfficial: false,
    corroborated: true,
    rumourSignals: false,
    newestAt: now.toISOString(),
    score: 0,
    gameHint: PAYOFF_GAME,
    visualNeed: "game_footage",
    why: { question: callbackQuestion(story), angle: chain.angle },
    callback: story,
  };
  const id = shortId();
  if (
    !(await createEpisode(db, id, cluster, {
      lane: "news",
      priority: LANE_PRIORITY.news,
      slotAt: due,
    }))
  )
    return undefined;
  await logEvent(db, id, "selected", {
    headline: cluster.headline,
    lane: "callback",
    chain: chain.id,
    links: story.links.map((l) => `${shortName(l.game)} ${l.year}`),
    slot_at: due.toISOString(),
  });
  log("info", "callback chain selected", { id, chain: chain.id });
  return id;
}

// ---- The render -----------------------------------------------------------------------------------------------------

/** The spoken parts in the voice's order and words (the texts the voice was given, so timings line up). */
export function spokenInputs(
  script: Pick<
    Script,
    "hook" | "beats" | "pulse_take" | "loop_line" | "say_as"
  >,
): SegmentInput[] {
  const ctx = speakContext(script.say_as);
  return [
    { kind: "hook", text: speakable(script.hook, ctx) },
    ...script.beats.map((b) => ({
      kind: "beat" as const,
      text: speakable(b.narration, ctx),
    })),
    { kind: "take", text: speakable(script.pulse_take.narration, ctx) },
    { kind: "loop", text: speakable(tidyLoopLine(script.loop_line), ctx) },
  ];
}

/** The end of each beat's last word (pure), so a heard moment starts after the line that leads into it. */
export function beatEnds(
  spans: Array<Span & { text?: string }>,
  words: Word[],
): Array<number | undefined> {
  const beats = spans.filter((g) => g.kind === "beat");
  return beats.map((b) => {
    const said = words.filter(
      (w) => w.start >= b.start - 0.01 && w.end <= b.end + 0.01,
    );
    return said.at(-1)?.end;
  });
}

/** ffmpeg arguments that split the voice at the heard moments and put silence in each gap (pure). */
export function spliceArgs(
  voice: string,
  splits: Array<{ at: number; seconds: number }>,
  out: string,
): string[] {
  const parts: string[] = [];
  const labels: string[] = [];
  let from = 0;
  splits.forEach((sp, i) => {
    parts.push(
      `[0:a]atrim=start=${from.toFixed(3)}:end=${sp.at.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[v${i}]`,
    );
    parts.push(
      `anullsrc=r=48000:cl=stereo,atrim=duration=${sp.seconds.toFixed(3)}[g${i}]`,
    );
    labels.push(`[v${i}]`, `[g${i}]`);
    from = sp.at;
  });
  parts.push(
    `[0:a]atrim=start=${from.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[vend]`,
  );
  labels.push("[vend]");
  parts.push(`${labels.join("")}concat=n=${labels.length}:v=0:a=1[out]`);
  return [
    "-v",
    "error",
    "-y",
    "-i",
    voice,
    "-filter_complex",
    parts.join(";"),
    "-map",
    "[out]",
    "-c:a",
    "pcm_s16le",
    out,
  ];
}

/** ffmpeg arguments that cut the shots out of the link files into one silent-but-heard video (pure). */
export function cutArgs(
  linkFiles: string[],
  shots: Shot[],
  out: string,
): string[] {
  const parts: string[] = [];
  const labels: string[] = [];
  shots.forEach((sh, k) => {
    parts.push(
      `[${sh.link}:v]trim=start=${sh.from.toFixed(3)}:duration=${sh.seconds.toFixed(3)},setpts=PTS-STARTPTS,fps=30,format=yuv420p[v${k}]`,
    );
    parts.push(
      sh.audible
        ? `[${sh.link}:a]atrim=start=${sh.from.toFixed(3)}:duration=${sh.seconds.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[a${k}]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${sh.seconds.toFixed(3)}[a${k}]`,
    );
    labels.push(`[v${k}][a${k}]`);
  });
  parts.push(`${labels.join("")}concat=n=${shots.length}:v=1:a=1[v][a]`);
  return [
    "-v",
    "error",
    "-y",
    ...linkFiles.flatMap((f) => ["-i", f]),
    "-filter_complex",
    parts.join(";"),
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "17",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    out,
  ];
}

/** Mean brightness (0-255) under which a frame counts as black. */
export const DARK_LUMA = 20;

/** Runs of near-black frames (pure over per-frame times and mean luma), each [start, end) in seconds. */
export function darkRuns(frames: Array<{ t: number; y: number }>, fps = 30, luma = DARK_LUMA): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const f of frames) {
    if (f.y >= luma) continue;
    const last = out.at(-1);
    if (last && f.t - last[1] < 0.5 / fps) last[1] = f.t + 1 / fps;
    else out.push([f.t, f.t + 1 / fps]);
  }
  return out.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
}

/** The near-black frames of a video, read frame by frame. */
export async function darkSpans(file: string): Promise<Array<[number, number]>> {
  const { stderr } = await runCapped(
    FFMPEG,
    ["-hide_banner", "-nostats", "-i", file, "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-an", "-f", "null", "-"],
    { timeout: 300_000, maxBuffer: 64 * 1024 * 1024 },
  ).catch((err: { stderr?: unknown }) => ({ stderr: String(err?.stderr ?? "") }));
  return darkRuns(lumaFrames(String(stderr)));
}

/** Each frame's time and mean brightness from ffmpeg's metadata print, read as pairs (pure). */
export function lumaFrames(text: string): Array<{ t: number; y: number }> {
  return [...text.matchAll(/pts_time:(-?[\d.]+)[^\n]*\n[^\n]*lavfi\.signalstats\.YAVG=([\d.]+)/g)].map((m) => ({
    t: Number(m[1]),
    y: Number(m[2]),
  }));
}

/** The longest dark run a flash can be: a game's fade or transition is a few frames, never half a second. */
export const FLASH_MAX_SECONDS = 0.5;

/**
 * Which dark runs of a clip are flashes to cut (pure), and whether the clip is simply too dark to use (a run longer
 * than a flash, or over a fifth of it dark): a night scene is never cut to nothing.
 */
export function flashRuns(runs: Array<[number, number]>, clipSeconds: number): { drop: Array<[number, number]>; tooDark: boolean } {
  const dark = runs.reduce((n, [a, b]) => n + (b - a), 0);
  const long = runs.some(([a, b]) => b - a > FLASH_MAX_SECONDS);
  return { drop: runs.filter(([a, b]) => b - a <= FLASH_MAX_SECONDS), tooDark: long || dark > clipSeconds * 0.2 };
}

/** A time in a pin's own seconds moved back by the flashes cut before it (pure); undefined if it falls in one. */
export function afterDrops(t: number, drops: Array<[number, number]>): number | undefined {
  if (drops.some(([a, b]) => t >= a && t < b)) return undefined;
  return t - drops.filter(([, b]) => b <= t).reduce((n, [a, b]) => n + (b - a), 0);
}

/** ffmpeg arguments that drop the given spans from a clip, picture and sound together (pure). */
export function dropSpansArgs(input: string, spans: Array<[number, number]>, out: string): string[] {
  const cond = spans.map(([a, b]) => `between(t,${(a - 0.5 / 30).toFixed(4)},${(b - 0.5 / 30).toFixed(4)})`).join("+");
  return [
    "-v",
    "error",
    "-y",
    "-i",
    input,
    "-vf",
    `select='not(${cond})',setpts=N/FRAME_RATE/TB`,
    "-af",
    `aselect='not(${cond})',asetpts=N/SR/TB`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "17",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    out,
  ];
}

/** One review shot per run of the same clip (pure): the shot review asks once per picture, not per loop. */
export function reviewShots(
  shots: Shot[],
): Array<{ start: number; end: number; link: number }> {
  const out: Array<{
    start: number;
    end: number;
    link: number;
    audible: boolean;
  }> = [];
  for (const s of [...shots].sort((a, b) => a.at - b.at)) {
    const last = out.at(-1);
    if (
      last &&
      last.link === s.link &&
      last.audible === !!s.audible &&
      Math.abs(last.end - s.at) < 0.02
    )
      last.end = s.at + s.seconds;
    else
      out.push({
        start: s.at,
        end: s.at + s.seconds,
        link: s.link,
        audible: !!s.audible,
      });
  }
  return out.map(({ start, end, link }) => ({ start, end, link }));
}

/** Builds each link's file: its pins' cuts played one after another (the clip, then any extra moments). */
async function linkFile(
  cfg: Services["cfg"],
  dir: string,
  story: CallbackStory,
  i: number,
): Promise<{
  file: string;
  credits: Array<{ from: number; to: number; text: string }>;
  /** The flashes cut from each pin, in the pin's own seconds. */
  drops: Array<Array<[number, number]>>;
}> {
  const drops: Array<Array<[number, number]>> = [];
  const link = story.links[i]!;
  const pins = linkPins(link);
  const files: string[] = [];
  for (const [k, p] of pins.entries()) {
    const f = clipFile(cfg.dataDir, p);
    if (!fs.existsSync(f)) await fetchPin(cfg, p);
    // The source's own black frames (a game's menu or phone transition: 3 frames in the owner's Scooter Bros clip)
    // are cut out, so the Short never flashes black.
    const { drop, tooDark } = flashRuns(await darkSpans(f), await mediaSeconds(f));
    if (tooDark) throw new Error(`callback clip ${pinKey(p)} is too dark to use: pick a lit moment`);
    drops.push(drop);
    if (drop.length) {
      const clean = path.join(dir, `cb_pin${i}_${k}.mp4`);
      await runCapped(FFMPEG, dropSpansArgs(f, drop, clean), { timeout: 300_000 });
      files.push(clean);
    } else files.push(f);
  }
  const out = path.join(dir, `cb_link${i}.mp4`);
  const credits = creditSegments(pins, await Promise.all(files.map(mediaSeconds)));
  if (files.length === 1) {
    await fsp.copyFile(files[0]!, out);
    return { file: out, credits, drops };
  }
  const inputs = files.flatMap((f) => ["-i", f]);
  const chain = files.map((_, k) => `[${k}:v][${k}:a]`).join("");
  await runCapped(
    FFMPEG,
    [
      "-v",
      "error",
      "-y",
      ...inputs,
      "-filter_complex",
      `${chain}concat=n=${files.length}:v=1:a=1[v][a]`,
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "17",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      out,
    ],
    { timeout: 300_000 },
  );
  return { file: out, credits, drops };
}

/** What the render needs, worked out from the episode's voice and clips (shared by the step and the sample tool). */
export async function buildCallbackCut(
  cfg: Services["cfg"],
  dir: string,
  script: Script,
  story: CallbackStory,
  voice: { file: string; words: Word[]; durationSeconds: number },
): Promise<{
  cut: string;
  voiceFile: string;
  words: Word[];
  durationSeconds: number;
  shots: Shot[];
  heard: Array<{ start: number; end: number; words: string; link: number }>;
  credits: Array<{ start: number; end: number; text: string }>;
}> {
  if (script.beats.length !== story.links.length)
    throw new Error(
      `callback script has ${script.beats.length} beats for ${story.links.length} links`,
    );
  const inputs = spokenInputs(script);
  const first = buildSegments(inputs, voice.words, voice.durationSeconds);
  const hears = story.links.map((l) =>
    l.hear
      ? { seconds: l.hear.to - l.hear.from, words: l.hear.words }
      : undefined,
  );
  const plan = planHears(
    voice.words,
    beatEnds(first, voice.words),
    hears,
    voice.durationSeconds,
  );
  const voiceFile = path.join(dir, "cb_voice.wav");
  if (plan.splits.length)
    await runCapped(FFMPEG, spliceArgs(voice.file, plan.splits, voiceFile), {
      timeout: 120_000,
    });
  else
    await runCapped(
      FFMPEG,
      [
        "-v",
        "error",
        "-y",
        "-i",
        voice.file,
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
        voiceFile,
      ],
      { timeout: 120_000 },
    );
  // A short tail after the last word, so the loop line lands before the cut back to the start.
  const total = Math.round((plan.durationSeconds + 0.6) * 30) / 30;
  const spans = buildSegments(inputs, plan.words, total);
  const files: string[] = [];
  const credits: Array<Array<{ from: number; to: number; text: string }>> = [];
  const hearFrom: Array<number | undefined> = [];
  for (let i = 0; i < story.links.length; i++) {
    const made = await linkFile(cfg, dir, story, i);
    files.push(made.file);
    credits.push(made.credits);
    const l = story.links[i]!;
    if (!l.hear) {
      hearFrom.push(undefined);
      continue;
    }
    // The heard moment sits in the link's first pin; it moves back by the flashes cut before it.
    const drops = made.drops[0] ?? [];
    const from = afterDrops(l.hear.from - l.clip.start, drops);
    const to = afterDrops(l.hear.to - l.clip.start - 0.001, drops);
    if (from === undefined || to === undefined || drops.some(([a, b]) => a < l.hear!.to - l.clip.start && b > l.hear!.from - l.clip.start))
      throw new Error(`callback clip ${pinKey(l.clip)}: its heard moment has a black flash in it`);
    hearFrom.push(from);
  }
  const lens = await Promise.all(files.map(mediaSeconds));
  const shots = planShots(
    spans,
    plan.heard,
    story.links.map((l, i) => ({
      seconds: lens[i]!,
      ...(hearFrom[i] !== undefined ? { hearFrom: hearFrom[i] } : {}),
    })),
    total,
  );
  const gaps = shotGaps(shots, total);
  if (gaps.length) throw new Error(`callback cut has gaps: ${gaps.join("; ")}`);
  const cut = path.join(dir, "cb_cut.mp4");
  await runCapped(FFMPEG, cutArgs(files, shots, cut), {
    timeout: 600_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    cut,
    voiceFile,
    words: plan.words,
    durationSeconds: total,
    shots,
    heard: plan.heard,
    credits: shotCredits(shots, credits),
  };
}

/** The callback's render step: cut, render, check; its faults stop it here, as any Short's do. */
export async function stepRenderCallback(
  s: Services,
  ep: Episode,
  dir: string,
): Promise<void> {
  if (!s.renderCallbackShort)
    throw new Error("this build cannot render callback Shorts");
  const script = ep.script_json!;
  const story = ep.story_json.callback!;
  const assets: EpisodeAssets & {
    callbackBase?: { words: Word[]; durationSeconds: number; voice?: string };
  } = {
    ...(ep.assets_json ?? {}),
  };
  // The voice as recorded, kept the first time: a retried render starts from it, never from the shifted words. It is
  // tied to the voice file, so a re-voice (a new recording) starts from the new words.
  const voicePath = path.join(dir, assets.audio ?? "voice.mp3");
  const st = await fsp.stat(voicePath);
  const stamp = String(st.size);
  const base =
    assets.callbackBase && assets.callbackBase.voice === stamp
      ? assets.callbackBase
      : { words: assets.words ?? [], durationSeconds: assets.durationSeconds ?? 0, voice: stamp };
  if (!base.words.length) throw new Error("callback Short has no voiced words");
  const built = await buildCallbackCut(s.cfg, dir, script, story, {
    file: voicePath,
    words: base.words,
    durationSeconds: base.durationSeconds,
  });
  const music = s.cfg.musicBed
    ? chooseBed(
        s.cfg.dataDir,
        BEDS.map((b) => b.file),
        { ep: ep.id, lane: "short", seed: bedSeed(ep.id) },
      )
    : null;
  const raw = path.join(dir, "render_raw.mp4");
  const final = path.join(dir, "short.mp4");
  await s.renderCallbackShort({
    episodeDir: dir,
    props: {
      videoFile: path.basename(built.cut),
      voiceFile: path.basename(built.voiceFile),
      musicSrc: music,
      words: built.words,
      durationSeconds: built.durationSeconds,
      heard: built.heard.map(({ start, end, words }) => ({
        start,
        end,
        words,
      })),
      credits: built.credits,
      accent: COLOUR.amber,
    },
    outFile: raw,
    posterFile: path.join(dir, "poster.jpg"),
    concurrency: s.cfg.remotionConcurrency,
    gl: s.cfg.remotionGl,
    browserExecutable: s.cfg.browserExecutable,
  });
  await s.normalise(raw, final);
  await fsp.rm(raw, { force: true });
  const tech = await s.technicalQa(final, built.durationSeconds, {
    minSeconds: 15,
    maxSeconds: 59.5,
  });
  const blacks = await blackSpans(final);
  // Every frame read, not just black runs over 0.4 s: a single dark frame is a flash on a phone.
  const flashes = (await darkSpans(final)).filter(([a, b]) => b - a <= FLASH_MAX_SECONDS);
  const problems = [
    ...tech.problems,
    ...blacks.map(
      (b) => `black frames ${b.start.toFixed(2)}-${b.end.toFixed(2)} s`,
    ),
    ...flashes.map((b) => `dark frames ${b[0].toFixed(2)}-${b[1].toFixed(2)} s`),
  ];
  // UNATTENDED_EDITORIAL: every narrated shot is scored against its words, as any Short's are at release.
  let narrated: ScoredShot[] = [];
  let vision: Awaited<ReturnType<Services["visionQa"]>> | null = null;
  const runs = reviewShots(built.shots);
  if (!problems.length && !s.cfg.unattendedEditorial && s.cfg.visionQa) {
    const times = shortSampleTimes(runs.map((r) => r.start), built.durationSeconds);
    const frames = await s.extractFrames(final, path.join(dir, "qa"), times);
    vision = await s.visionQa(frames, {
      headline: script.headline,
      gameTitle: story.links.map((l) => l.game).join(", "),
      narration: built.words.map((w) => w.text).join(" "),
    });
    if (vision.verdict === "fail")
      problems.push(...(vision.problems.length ? vision.problems : [`vision QA failed: ${vision.notes || "no reason given"}`]));
  }
  if (!problems.length && s.cfg.unattendedEditorial) {
    if (!s.editorialReview)
      throw new Error("ChatGPT shot reviewer unavailable");
    const fps = 30;
    const planLike = {
      fps,
      shots: runs.map((r) => ({
        start: Math.round(r.start * fps),
        end: Math.round(r.end * fps),
      })),
    };
    // Each run of a clip is a "chapter" of its link's game, so a GTA IV shot is judged as GTA IV, not as GTA 6.
    const windows = runs.map((r, i) => ({ entry: r.link, segment: 0, moment: i, start: r.start, end: r.end }));
    const chapters = story.links.map((l) => ({ game: l.game, year: l.year }));
    const shots = gateShots(planLike, built.words, windows as never, chapters);
    if (!shots.length) throw new Error("No narrated shots available for unattended review");
    const frames = await s.extractFrames(
      final,
      path.join(dir, "qa", "narrated-shots"),
      shots.map((x) => x.frame / fps),
    );
    if (frames.length !== shots.length)
      throw new Error("Missing rendered frames for shot review");
    const byIndex = new Map(shots.map((x, i) => [x.index, frames[i]!]));
    narrated = await scoreShots(shots, {
      llm: s.editorialReview,
      kind: "Short",
      headline: script.headline,
      game: script.game_title,
      frame: async (x) => byIndex.get(x.index)!,
      sequence: (x) =>
        gateSequence(
          final,
          x,
          path.join(dir, "qa", "narrated-shots", `seq${x.index}.jpg`),
        ),
    });
    if (narrated.some((x) => x.score === undefined)) throw new Error("Incomplete ChatGPT shot review");
    for (const m of shortMismatches(narrated, s.cfg.releaseGateShortMaxWeak))
      problems.push(
        `shot at ${m.start.toFixed(1)} s scored ${m.score ?? "none"} for "${m.words}": ${m.reason}`,
      );
  }
  const qa = {
    technical: { ...tech, ok: problems.length === 0, problems },
    vision,
    ...(narrated.length ? { narrated_shots: narrated } : {}),
    checked_at: s.now().toISOString(),
  };
  if (problems.length) {
    await s.db.query(`UPDATE episodes SET qa_json = $2 WHERE id = $1`, [
      ep.id,
      JSON.stringify(qa),
    ]);
    throw new Error(`QA failed: ${problems.join(" | ")}`);
  }
  // The captions track follows the heard moments: the words after each one moved on with it.
  await fsp.writeFile(
    path.join(dir, assets.srt ?? "captions.srt"),
    srtFromWords(built.words),
  );
  await transition(s.db, ep.id, "voiced", "rendered", {
    assets_json: {
      ...assets,
      callbackBase: base,
      words: built.words,
      durationSeconds: built.durationSeconds,
      srt: assets.srt ?? "captions.srt",
      video: "short.mp4",
      poster: "poster.jpg",
      callbackCut: {
        shots: built.shots,
        heard: built.heard,
        credits: built.credits,
      },
    },
    qa_json: qa,
  });
  await logEvent(s.db, ep.id, "callback_rendered", {
    chain: story.id,
    seconds: built.durationSeconds,
    shots: built.shots.length,
    heard: built.heard.length,
    credits: built.credits.map((c) => c.text),
  });
}
