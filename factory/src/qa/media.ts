// Technical QA with ffprobe/ffmpeg. Any failure here blocks upload.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { FFMPEG, FFPROBE } from "../lib/bin.ts";

const run = promisify(execFile);

export interface ProbeResult {
  width: number;
  height: number;
  durationSeconds: number;
  hasAudio: boolean;
  colorTransfer?: string;
  videoCodec: string;
  fps: number;
}

export async function probe(file: string): Promise<ProbeResult> {
  const { stdout } = await run(FFPROBE, [
    "-v",
    "error",
    "-show_streams",
    "-show_format",
    "-of",
    "json",
    file,
  ]);
  const j = JSON.parse(stdout) as {
    streams: Array<Record<string, any>>;
    format: Record<string, any>;
  };
  const v = j.streams.find((s) => s.codec_type === "video");
  const [num, den] = String(v?.avg_frame_rate ?? "0/1")
    .split("/")
    .map(Number);
  return {
    width: Number(v?.width ?? 0),
    height: Number(v?.height ?? 0),
    durationSeconds: Number(j.format.duration ?? 0),
    hasAudio: j.streams.some((s) => s.codec_type === "audio"),
    ...(v?.color_transfer ? { colorTransfer: String(v.color_transfer) } : {}),
    videoCodec: String(v?.codec_name ?? ""),
    fps: den ? num! / den : 0,
  };
}

export async function imageAspect(file: string): Promise<number> {
  const p = await probe(file);
  return p.width && p.height ? p.width / p.height : 16 / 9;
}

export async function loudness(file: string): Promise<number> {
  try {
    return (await measureAudio(file, false)).lufs;
  } catch (error) {
    // A picture-only render still needs the worker's structured "no audio" verdict.
    const media = await probe(file).catch(() => undefined);
    if (media && !media.hasAudio) return Number.NaN;
    throw error;
  }
}

// Decode audio only. Suppressing the meter's 10 Hz trace bounds log size for documentaries.
async function measureAudio(file: string, truePeak: boolean, filters: string[] = []) {
  const meter = "ebur128=framelog=verbose" + (truePeak ? ":peak=true" : "");
  const { stderr } = await run(FFMPEG, [
    "-hide_banner", "-nostats", "-nostdin", "-xerror", "-i", file, "-map", "0:a:0",
    "-af", [...filters, meter].join(","), "-f", "null", "-",
  ]);
  const m = stderr.match(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/);
  const p = stderr.match(/True peak:\s*Peak:\s*(-?[\d.]+) dB(?:FS|TP)/i);
  return { lufs: Number(m?.[1]), peakDbtp: Number(p?.[1]) };
}

export async function blackSeconds(file: string): Promise<number> {
  return (await blackSpans(file)).reduce((s, b) => s + b.end - b.start, 0);
}

/** The black stretches blackdetect finds (pure parse of its log). */
export function parseBlackSpans(
  stderr: string,
): Array<{ start: number; end: number }> {
  return [
    ...stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g),
  ].map((m) => ({ start: Number(m[1]), end: Number(m[2]) }));
}

/** Where the video goes black for 0.4 s or more, so the retry can swap the shot on screen there. */
export async function blackSpans(
  file: string,
): Promise<Array<{ start: number; end: number }>> {
  const { stderr } = await run(
    FFMPEG,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-vf",
      "blackdetect=d=0.4:pix_th=0.06",
      "-an",
      "-f",
      "null",
      "-",
    ],
    {
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return parseBlackSpans(stderr);
}

/**
 * Brief dips to black between the first half-second and the end card: a frame
 * or two of black at a cut reads as flicker on screen but is far too short for
 * blackdetect's 0.4 s minimum or a sampled still to catch.
 */
export function flashRuns(
  frames: Array<{ time: number; luma: number }>,
  durationSeconds: number,
  threshold = 12,
): Array<{ start: number; end: number; frames: number }> {
  // A render flash is the canvas showing through: near-black, short, and much darker than the
  // frames either side. A dim scene (no jump) and a trailer's own one-frame flicker between two
  // dark-ish frames are content, not glitches.
  const runs: Array<{ start: number; end: number; frames: number }> = [];
  let i = 0;
  while (i < frames.length) {
    const f = frames[i]!;
    const dark =
      f.luma < threshold && f.time > 0.5 && f.time < durationSeconds - 1.5;
    if (!dark) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < frames.length && frames[j + 1]!.luma < threshold) j++;
    const before = frames[i - 1]?.luma ?? 0;
    const after = frames[j + 1]?.luma ?? 0;
    const darkest = Math.max(...frames.slice(i, j + 1).map((x) => x.luma));
    const count = j - i + 1;
    if (count <= 20 && Math.min(before, after) >= darkest + 25)
      runs.push({ start: f.time, end: frames[j]!.time, frames: count });
    i = j + 1;
  }
  return runs;
}

export async function blackFlashes(
  file: string,
  durationSeconds: number,
): Promise<Array<{ start: number; end: number; frames: number }>> {
  const { stdout } = await run(
    FFMPEG,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      file,
      "-an",
      "-vf",
      "scale=320:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-",
      "-f",
      "null",
      "-",
    ],
    {
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  const frames: Array<{ time: number; luma: number }> = [];
  let time = 0;
  for (const line of stdout.split(/\r?\n/)) {
    const t = line.match(/pts_time:([\d.]+)/);
    if (t) time = Number(t[1]);
    const y = line.match(/YAVG=([\d.]+)/);
    if (y) frames.push({ time, luma: Number(y[1]) });
  }
  return flashRuns(frames, durationSeconds);
}

export async function extractFrames(
  file: string,
  outDir: string,
  times: number[],
): Promise<string[]> {
  await fs.mkdir(outDir, { recursive: true });
  const out: string[] = [];
  for (const [i, t] of times.entries()) {
    const dest = path.join(outDir, `frame_${i}.jpg`);
    await run(FFMPEG, [
      "-loglevel",
      "error",
      "-y",
      "-ss",
      t.toFixed(2),
      "-i",
      file,
      "-frames:v",
      "1",
      "-vf",
      "scale=540:-1",
      "-q:v",
      "4",
      dest,
    ]);
    out.push(dest);
  }
  return out;
}

export interface TechQa {
  blackFlashes?: number;
  ok: boolean;
  problems: string[];
  probe: ProbeResult;
  loudnessLufs: number;
  truePeakDbtp?: number;
  blackSeconds: number;
}

/**
 * Drops the dips that are meant: an old game's last shot switching off like a tube (Retro.tsx PowerOff)
 * goes dark for a few frames right before the next chapter opens. Only a short run ending in the half
 * second before a chapter start counts as one.
 */
export function unplannedFlashes<T extends { end: number; frames: number }>(
  flashes: T[],
  chapterStarts: number[] = [],
): T[] {
  return flashes.filter(
    (f) =>
      !(
        f.frames <= 8 &&
        chapterStarts.some((c) => f.end >= c - 0.5 && f.end <= c + 0.1)
      ),
  );
}

export async function technicalQa(
  file: string,
  expectedSeconds: number,
  band: {
    minSeconds: number;
    maxSeconds: number;
    width?: number;
    height?: number;
    chapterStarts?: number[];
  } = { minSeconds: 12, maxSeconds: 59 },
): Promise<TechQa> {
  const want = { width: band.width ?? 1080, height: band.height ?? 1920 };
  const p = await probe(file);
  const { lufs, peakDbtp } = p.hasAudio
    ? await measureAudio(file, true)
    : { lufs: Number.NaN, peakDbtp: Number.NaN };
  const spans = await blackSpans(file);
  const black = spans.reduce((s, b) => s + b.end - b.start, 0);
  const problems: string[] = [];
  if (p.width !== want.width || p.height !== want.height)
    problems.push(
      `Resolution is ${p.width}x${p.height}, expected ${want.width}x${want.height}.`,
    );
  if (p.videoCodec !== "h264")
    problems.push(`Video codec is ${p.videoCodec}, expected h264.`);
  if (!p.hasAudio) problems.push("No audio stream.");
  else if (!Number.isFinite(peakDbtp)) problems.push("Cannot measure audio true peak.");
  else if (peakDbtp > -1) problems.push("Audio true peak " + peakDbtp + " dBTP exceeds -1 dBTP.");
  if (
    p.durationSeconds < band.minSeconds ||
    p.durationSeconds > band.maxSeconds
  )
    problems.push(
      `Duration ${p.durationSeconds.toFixed(1)}s is outside ${band.minSeconds}-${band.maxSeconds}s.`,
    );
  if (Math.abs(p.durationSeconds - expectedSeconds) > 1.5)
    problems.push(
      `Duration ${p.durationSeconds.toFixed(1)}s does not match narration ${expectedSeconds.toFixed(1)}s.`,
    );
  if (!Number.isFinite(lufs) || lufs < -18.5 || lufs > -13.5)
    problems.push(
      `Integrated loudness ${lufs} LUFS is outside -18.5 to -13.5.`,
    );
  // Where, too: the retry swaps the shot on screen there (src/qa/retry.ts) instead of rendering the same black again.
  if (black > 0.8)
    problems.push(
      `${black.toFixed(1)}s of black frames (at ${spans.map((b) => `${b.start.toFixed(1)}-${b.end.toFixed(1)}`).join(", ")}s).`,
    );
  const flashes = unplannedFlashes(
    await blackFlashes(file, p.durationSeconds).catch(() => []),
    band.chapterStarts,
  );
  if (flashes.length) {
    const at = (t: number) =>
      `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
    problems.push(
      `${flashes.length} black flash${flashes.length === 1 ? "" : "es"} at cuts (${flashes
        .slice(0, 5)
        .map(
          (f) =>
            `${at(f.start)}, ${f.frames} frame${f.frames === 1 ? "" : "s"}`,
        )
        .join("; ")}).`,
    );
  }
  return {
    ok: problems.length === 0,
    problems,
    probe: p,
    loudnessLufs: lufs,
    ...(Number.isFinite(peakDbtp) ? { truePeakDbtp: peakDbtp } : {}),
    blackSeconds: black,
    blackFlashes: flashes.length,
  };
}

/** One gain for the whole programme keeps the gaps between narration and music intact. */
export async function normaliseLoudness(
  input: string,
  output: string,
  target: -16 | -14 = -16,
): Promise<void> {
  if (path.relative(input, output) === "") throw new Error("Master output must differ from input");
  const { dir, ext } = path.parse(output);
  const candidate = path.join(dir, ".master-" + randomUUID() + ext);
  try {
    await masterCandidate(input, candidate, target);
    await fs.rename(candidate, output);
  } finally {
    await fs.rm(candidate, { force: true });
  }
}

async function masterCandidate(input: string, output: string, target: number) {
  const clean = ["aformat=sample_fmts=fltp:sample_rates=48000", "highpass=f=28"];
  const source = await measureAudio(input, true, clean);
  // Same silence threshold as the Mac render handoff. Never boost a failed mix.
  if (!Number.isFinite(source.lufs) || source.lufs < -40 || !Number.isFinite(source.peakDbtp)) {
    throw new Error("Unusable programme audio: " + source.lufs + " LUFS, " + source.peakDbtp + " dBTP");
  }
  let gain = target - source.lufs;
  let ceiling = -2;
  // Lossy encoding can overshoot. Check the actual decoded AAC and allow one
  // correction from the original mix, never by transcoding the first attempt.
  for (let attempt = 0; attempt < 2; attempt++) {
    const chain = [...clean, "volume=" + gain.toFixed(2) + "dB"];
    if (source.peakDbtp + gain > ceiling || attempt) {
      // Limit only hot transients at 4x, with no automatic makeup or added delay.
      const limit = (10 ** (ceiling / 20)).toFixed(6);
      chain.push(
        "aresample=192000",
        "alimiter=limit=" + limit + ":attack=5:release=75:level=false:latency=1",
        "aresample=48000",
      );
    }
    await run(FFMPEG, [
      "-loglevel", "error", "-nostdin", "-xerror", "-y", "-i", input,
      "-map", "0:v:0", "-map", "0:a:0",
      "-c:v", "copy", "-af", chain.join(","), "-c:a", "aac", "-b:a", "256k",
      "-ar", "48000", "-movflags", "+faststart", output,
    ]);
    const encoded = await measureAudio(output, true);
    if (!Number.isFinite(encoded.lufs) || !Number.isFinite(encoded.peakDbtp)) {
      throw new Error("Cannot measure decoded AAC master");
    }
    const drift = target - encoded.lufs;
    const hot = encoded.peakDbtp > -1.1;
    if (!hot && Math.abs(drift) <= (attempt ? 1.5 : 0.6)) return;
    if (attempt) {
      throw new Error("Out-of-range AAC master: " + encoded.lufs + " LUFS, " + encoded.peakDbtp + " dBTP");
    }
    gain += Math.max(-3, Math.min(3, drift));
    if (hot) ceiling -= encoded.peakDbtp + 1.8;
  }
}
