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
  isCallbackSlot,
  linkPins,
  nextChain,
  parseCallbackLibrary,
  pinKey,
  pinsToFetch,
  planHears,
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

/** The chains already made, whatever became of them: a chain is made once. */
export async function madeChains(db: Services["db"]): Promise<Set<string>> {
  const rows = await db.query<{ hash: string }>(
    `SELECT story_hash AS hash FROM episodes WHERE story_hash LIKE 'callback:%'`,
  );
  return new Set(rows.map((r) => r.hash.replace(/^callback:/, "")));
}

/**
 * ffmpeg arguments for a vertical 1080x1920 cut of a source (pure): the centre of the frame, 30 fps, its own sound kept
 * (or silence when it has none, so every cut has a sound track for the heard moments).
 */
export function verticalArgs(
  input: string,
  start: number,
  seconds: number,
  out: string,
  hasAudio: boolean,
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
    "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920:flags=lanczos,setsar=1,fps=30",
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

async function hasAudioStream(file: string): Promise<boolean> {
  const { stderr } = await runCapped(FFMPEG, ["-hide_banner", "-i", file], {
    timeout: 30_000,
  }).catch((err: { stderr?: unknown }) => ({
    stderr: String(err?.stderr ?? ""),
  }));
  return /Stream #\d+:\d+(\[[^\]]*\])?(\([^)]*\))?: Audio:/.test(
    String(stderr),
  );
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
    await fsp.rm(raw, { force: true });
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
    await runCapped(
      FFMPEG,
      verticalArgs(raw, 0, seconds, tmp, await hasAudioStream(raw)),
      { timeout: 300_000 },
    );
    await fsp.rm(raw, { force: true });
  } else {
    const src = await pinSource(cfg, pin);
    if (!src)
      throw new Error(
        `callback clip source not on this machine: ${pinKey(pin)}`,
      );
    await runCapped(
      FFMPEG,
      verticalArgs(src, pin.start, seconds, tmp, await hasAudioStream(src)),
      {
        timeout: 300_000,
      },
    );
  }
  await fsp.rename(tmp, out);
  return out;
}

let fetching = false;

/** One missing clip a tick for the chains that could be made; never blocks the tick, never two at once. */
export async function prepareCallbackClips(
  s: Pick<Services, "cfg" | "db">,
): Promise<void> {
  if (!s.cfg.callbackShorts || fetching) return;
  fetching = true;
  try {
    const chains = readCallbacks(s.cfg.callbackFile);
    if (!chains.length) return;
    const [pin] = pinsToFetch(
      chains,
      await madeChains(s.db),
      clipReady(s.cfg.dataDir),
    );
    if (!pin) return;
    const file = await fetchPin(s.cfg, pin);
    log("info", "callback clip fetched", { clip: pinKey(pin), file });
  } catch (err) {
    if (isYtPaused(err) || isYtRecentFailure(err))
      log("info", "callback clip waits for YouTube", {
        error: errorMessage(err),
      });
    else
      log("warn", "callback clip fetch failed", { error: errorMessage(err) });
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
  const chain = nextChain(chains, await madeChains(db), clipReady(cfg.dataDir));
  if (!chain) {
    log("info", "no callback chain ready for the slot", {
      slot: due.toISOString(),
    });
    return undefined;
  }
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
    hash: `callback:${chain.id}`,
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

/** One review shot per run of the same clip (pure): the shot review asks once per picture, not per loop. */
export function reviewShots(
  shots: Shot[],
): Array<{ start: number; end: number }> {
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
  return out.map(({ start, end }) => ({ start, end }));
}

/** Builds each link's file: its pins' cuts played one after another (the clip, then any extra moments). */
async function linkFile(
  cfg: Services["cfg"],
  dir: string,
  story: CallbackStory,
  i: number,
): Promise<string> {
  const link = story.links[i]!;
  const pins = linkPins(link);
  const files: string[] = [];
  for (const p of pins) {
    const f = clipFile(cfg.dataDir, p);
    if (!fs.existsSync(f)) await fetchPin(cfg, p);
    files.push(f);
  }
  const out = path.join(dir, `cb_link${i}.mp4`);
  if (files.length === 1) {
    await fsp.copyFile(files[0]!, out);
    return out;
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
  return out;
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
  for (let i = 0; i < story.links.length; i++)
    files.push(await linkFile(cfg, dir, story, i));
  const lens = await Promise.all(files.map(mediaSeconds));
  const shots = planShots(
    spans,
    plan.heard,
    story.links.map((l, i) => ({
      seconds: lens[i]!,
      ...(l.hear ? { hearFrom: l.hear.from - l.clip.start } : {}),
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
    credits: shotCredits(shots, story.links),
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
    callbackBase?: { words: Word[]; durationSeconds: number };
  } = {
    ...(ep.assets_json ?? {}),
  };
  // The voice as recorded, kept the first time: a retried render starts from it, never from the shifted words.
  const base = assets.callbackBase ?? {
    words: assets.words ?? [],
    durationSeconds: assets.durationSeconds ?? 0,
  };
  if (!base.words.length) throw new Error("callback Short has no voiced words");
  const built = await buildCallbackCut(s.cfg, dir, script, story, {
    file: path.join(dir, assets.audio ?? "voice.mp3"),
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
  const problems = [
    ...tech.problems,
    ...blacks.map(
      (b) => `black frames ${b.start.toFixed(2)}-${b.end.toFixed(2)} s`,
    ),
  ];
  // UNATTENDED_EDITORIAL: every narrated shot is scored against its words, as any Short's are at release.
  let narrated: ScoredShot[] = [];
  if (!problems.length && s.cfg.unattendedEditorial) {
    if (!s.editorialReview)
      throw new Error("ChatGPT shot reviewer unavailable");
    const fps = 30;
    const planLike = {
      fps,
      shots: reviewShots(built.shots).map((r) => ({
        start: Math.round(r.start * fps),
        end: Math.round(r.end * fps),
      })),
    };
    const shots = gateShots(planLike, built.words, [], []);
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
    for (const m of shortMismatches(narrated, s.cfg.releaseGateShortMaxWeak))
      problems.push(
        `shot at ${m.start.toFixed(1)} s scored ${m.score ?? "none"} for "${m.words}": ${m.reason}`,
      );
  }
  const qa = {
    technical: { ...tech, ok: problems.length === 0, problems },
    vision: null,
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
