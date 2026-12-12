// Local scoring and delivery primitives for the Windows and Mac inbox finders.
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import fs from "node:fs/promises";
import path from "node:path";

const exec = promisify(execFile);
export const CLIP_SECONDS = 40;
const MIN_GAP = 90;
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

export async function probe(file) {
  const { stdout } = await exec(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,pix_fmt,duration,sample_rate,start_time:stream_disposition=attached_pic:format=duration,format_name",
      "-of",
      "json",
      file,
    ],
    { windowsHide: true },
  );
  const { streams, format } = JSON.parse(stdout);
  const video = streams.find(
    (s) => s.codec_type === "video" && !s.disposition?.attached_pic,
  );
  const audio = streams.find((s) => s.codec_type === "audio");
  const seconds = Number(video?.duration) || Number(format.duration);
  if (!video || !(seconds > 0 && Number.isFinite(seconds)))
    throw new Error("The recording has no timed video track");
  return { seconds, video, audio, format: format.format_name };
}

// Read metadata a line at a time. No multi-hour stderr buffer and no successful
// "empty" score when a decoder fails or the file is still hydrating.
async function metadata(args, consume) {
  const job = spawn(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      "-nostats",
      "-loglevel",
      "error",
      "-xerror",
      ...args,
      "-f",
      "null",
      "-",
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  let diagnostic = "";
  job.stderr.on("data", (data) => {
    diagnostic = (diagnostic + data).slice(-750);
  });
  const lines = createInterface({ input: job.stdout, crlfDelay: Infinity });
  /** @type {Promise<void>} */
  const result = new Promise((resolve, reject) => {
    job.once("error", reject);
    job.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              "Media analysis stopped (" + code + "): " + diagnostic.trim(),
            ),
          ),
    );
  });
  try {
    await Promise.all([
      result,
      (async () => {
        for await (const line of lines) consume(line);
      })(),
    ]);
  } finally {
    lines.close();
    if (job.exitCode === null && job.pid) job.kill();
  }
}

export async function loudnessPerSecond(file) {
  const levels = [];
  // Output -ar is too late. Resample *before* grouping the 8000 samples:
  // at 48 kHz the old graph emitted six "seconds" for every second of video.
  // first_pts inserts initial silence for an audio stream that starts late.
  await metadata(
    [
      "-i",
      file,
      "-map",
      "0:a:0",
      "-vn",
      "-af",
      "aresample=8000:async=1:first_pts=0,aformat=channel_layouts=mono," +
        "asetnsamples=n=8000:p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level," +
        "ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
    ],
    (line) => {
      const match = /RMS_level=(-?[\d.]+|-inf)/.exec(line);
      if (match)
        levels.push(
          match[1] === "-inf" ? -90 : Math.max(-90, Number(match[1])),
        );
    },
  );
  if (!levels.length) throw new Error("Could not measure the audio track");
  return levels;
}

export async function motionPerSecond(file, seconds) {
  const out = new Array(Math.ceil(seconds)).fill(null);
  let second,
    count = 0;
  await metadata(
    [
      "-skip_frame",
      "nokey",
      "-i",
      file,
      "-map",
      "0:V:0",
      "-an",
      "-vf",
      "scale=160:-2,select='gte(scene,0)',signalstats,metadata=print:file=-",
      "-fps_mode",
      "passthrough",
    ],
    (line) => {
      const stamp = /pts_time:(-?[\d.eE+]+)/.exec(line);
      if (stamp) {
        second = Math.floor(Number(stamp[1]));
        return;
      }
      if (!(second >= 0 && second < out.length)) return;
      const scene = /^lavfi\.scene_score=([\d.]+)/.exec(line);
      const change = /^lavfi\.signalstats\.YDIF=([\d.]+)/.exec(line);
      if (scene || change) {
        // Scene score alone can miss steady motion in a continuous take.
        const amount = scene
          ? Number(scene[1])
          : Math.min(0.22, Number(change[1]) / 130);
        out[second] = Math.max(out[second] ?? 0, amount);
        count++;
      }
    },
  );
  if (!count) throw new Error("Could not measure the video track");
  let last = -10;
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) last = i;
    else out[i] = i - last <= 2 ? out[last] * 0.82 ** (i - last) : 0;
  }
  return out;
}

function lowerBound(sorted, value) {
  let left = 0,
    right = sorted.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (sorted[middle] < value) left = middle + 1;
    else right = middle;
  }
  return left;
}

export function excitement(loud, motion, bonus, tags) {
  const n = motion.length;
  const sorted = [];
  const levels = motion.map((_, i) => loud?.[i] ?? -90);
  const scores = new Array(n).fill(0);
  let right = 0,
    left = 0;
  for (let i = 0; i < n; i++) {
    while (right < Math.min(n, i + 60)) {
      const value = levels[right++];
      sorted.splice(lowerBound(sorted, value), 0, value);
    }
    while (left < Math.max(0, i - 60))
      sorted.splice(lowerBound(sorted, levels[left++]), 1);
    if (loud && levels[i] < -55) continue;
    // A single menu transition, a dialogue pop or an unpause is weak
    // evidence. Look for activity in the lead-in and the actual follow-through.
    let before = 0,
      after = 0,
      speech = 0;
    for (let j = Math.max(0, i - 10); j < Math.min(n, i + 12); j++) {
      if (motion[j] >= 0.025) {
        if (j < i - 1) before++;
        if (j > i + 2) after++;
      }
      if (tags?.[j]?.includes("speech")) speech++;
    }
    if (!before && !after) continue;
    const context =
      0.32 + 0.34 * Math.min(1, before / 4) + 0.34 * Math.min(1, after / 4);
    const spike = Math.min(
      24,
      Math.max(0, levels[i] - sorted[sorted.length >>> 1]),
    );
    const base =
      spike * 0.12 + Math.min(0.8, motion[i]) * 3 + (bonus?.[i] ?? 0);
    scores[i] = base * context * (speech >= 14 && !(bonus?.[i] > 0) ? 0.5 : 1);
  }
  return scores;
}

export function pickWindows(score, duration, taken = []) {
  if (duration < CLIP_SECONDS) return [];
  const want = clamp(Math.round(duration / 720), 2, 12);
  const starts = new Map();
  const sums = [0];
  for (const s of score) sums.push(sums.at(-1) + s);
  for (let peakAt = 0; peakAt < score.length && peakAt < duration; peakAt++) {
    const peak = score[peakAt];
    if (
      peak < 0.6 ||
      peak < (score[peakAt - 1] ?? 0) ||
      peak < (score[peakAt + 1] ?? 0)
    )
      continue;
    const start = clamp(peakAt - 14, 0, duration - CLIP_SECONDS);
    if (
      taken.some(([from, to]) => start < to + 30 && start + CLIP_SECONDS > from - 30)
    )
      continue;
    const first = Math.floor(start),
      end = Math.min(score.length, first + CLIP_SECONDS);
    const mean = (sums[end] - sums[first]) / CLIP_SECONDS;
    const value = peak * 0.6 + mean * 0.4;
    if (value >= 0.6 && value > (starts.get(start)?.value ?? -1))
      starts.set(start, { start, peakAt, peak, mean, value });
  }
  const kept = [];
  for (const w of [...starts.values()].sort(
    (a, b) => b.value - a.value || a.start - b.start,
  )) {
    if (kept.every((k) => Math.abs(k.start - w.start) >= MIN_GAP)) kept.push(w);
    if (kept.length >= want) break;
  }
  return kept.sort((a, b) => a.start - b.start);
}

export function reviewTimes(duration, peak) {
  const times = Array.from({ length: 8 }, (_, i) => ((i + 0.5) * duration) / 8);
  // Keep the eight-image review budget. Check the action itself and the
  // tail of the outcome, which a fixed 5 s sampling interval can miss.
  times[7] = duration - Math.min(0.5, duration / 18);
  if (peak != null && Number.isFinite(peak)) {
    const target = clamp(peak + 0.35, 0, times[7]);
    let best = 0;
    for (let i = 1; i < 8; i++)
      if (Math.abs(times[i] - target) < Math.abs(times[best] - target))
        best = i;
    if (best !== 7 || Math.abs(times[7] - peak) < 0.8) times[best] = target;
    else times[6] = target;
  }
  return times.map((t) => Number(t.toFixed(3)));
}

function transcode(args) {
  return exec(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-xerror",
      "-y",
      ...args,
    ],
    { windowsHide: true, maxBuffer: 1024 * 1024 },
  );
}

export async function prepareClip(
  file,
  info,
  window,
  dir,
  { cpuOnly = false } = {},
) {
  const output = path.join(dir, "clip.mp4");
  const framesDir = path.join(dir, "frames");
  await fs.mkdir(framesDir, { recursive: true });
  const whole = window.whole;
  const length = whole ? info.seconds : CLIP_SECONDS;
  const passThrough =
    whole &&
    info.video.codec_name === "h264" &&
    info.video.pix_fmt === "yuv420p" &&
    (!info.audio || info.audio.codec_name === "aac") &&
    info.format.split(",").includes("mp4") &&
    path.extname(file).toLowerCase() === ".mp4";
  if (passThrough) {
    await fs.copyFile(file, output);
  } else {
    const encode = (codec) =>
      transcode([
        "-ss",
        String(window.start),
        "-i",
        file,
        "-t",
        String(length),
        "-map",
        "0:V:0",
        "-map",
        "0:a:0?",
        "-map_metadata",
        "-1",
        "-vf",
        "pad=ceil(iw/2)*2:ceil(ih/2)*2",
        "-c:v",
        ...codec,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        output,
      ]);
    const cpu = ["libx264", "-preset", "fast", "-crf", "15", "-threads", "3"];
    if (!cpuOnly && process.platform === "win32") {
      try {
        await encode(["h264_nvenc", "-preset", "p5", "-cq", "19"]);
      } catch (error) {
        if (
          !/nvenc|encoder|nvcuda|cuda|driver|no capable devices|unknown option.*cq/i.test(
            error.stderr ?? "",
          )
        )
          throw error;
        await encode(cpu);
      }
    } else await encode(cpu);
  }
  const clip = await probe(output);
  if (
    Math.abs(clip.seconds - length) > 0.5 ||
    clip.video.codec_name !== "h264" ||
    clip.video.pix_fmt !== "yuv420p" ||
    (info.audio && clip.audio?.codec_name !== "aac")
  )
    throw new Error("The clip did not match its expected length or codecs");

  const peak = whole ? null : window.peakAt - window.start;
  const times = reviewTimes(clip.seconds, peak);
  const select = times
    .map((t, i) => "eq(selected_n," + i + ")*gte(t," + t + ")")
    .join("+");
  await transcode([
    "-i",
    output,
    "-map",
    "0:V:0",
    "-vf",
    "setpts=PTS-STARTPTS,select='" + select + "',scale=480:-2",
    "-fps_mode",
    "vfr",
    "-frames:v",
    "8",
    path.join(framesDir, "%02d.jpg"),
  ]);
  const frames = [];
  for (let i = 1; i <= 8; i++) {
    const f = "frames/0" + i + ".jpg";
    if ((await fs.stat(path.join(dir, f))).size < 100)
      throw new Error("Incomplete clip review images");
    frames.push(f);
  }
  return { frames, frame_times: times };
}

export async function readJSON(file, fallback) {
  try {
    return JSON.parse((await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code === "ENOENT" && arguments.length > 1) return fallback;
    throw error;
  }
}

export async function replaceJSON(file, value) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(temp, JSON.stringify(value, null, 2), {
      flag: "wx",
      flush: true,
    });
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
  }
}

// An earlier run may have handed this clip to the factory before a different
// cut from the same broadcast failed. The factory alone owns its decision.
export async function existingClip(dir) {
  try {
    const stat = await fs.lstat(dir);
    if (!stat.isDirectory()) throw new Error("Expected an inbox folder");
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  const meta = await readJSON(path.join(dir, "meta.json"));
  if (meta.id !== path.basename(dir) || !meta.status)
    throw new Error("Incomplete existing inbox clip");
  return true;
}

export async function deliverClip(inbox, id, build) {
  if (!/^gp_[a-f0-9]{10}$/.test(id)) throw new Error("Invalid gameplay ID");
  const final = path.join(inbox, id);
  if (await existingClip(final)) return false;
  // Outside the inbox but on the same volume, so the lane sees one atomic rename.
  const temp = await fs.mkdtemp(
    path.join(path.dirname(inbox), ".clip-" + id + "-"),
  );
  try {
    const meta = await build(temp);
    if (meta.id !== id || meta.status !== "new")
      throw new Error("Invalid new clip metadata");
    await replaceJSON(path.join(temp, "meta.json"), meta);
    if (await existingClip(final)) return false;
    await fs.rename(temp, final);
    return true;
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

// Scheduled and manual runs can coincide. A live owner is never pre-empted.
export async function withLock(lock, run) {
  let fd;
  try {
    fd = await fs.open(lock, "wx");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    let owner;
    try {
      owner = await readJSON(lock);
    } catch {
      throw new Error("Cannot verify the owner of " + lock);
    }
    if (!Number.isSafeInteger(owner.pid) || owner.pid < 1)
      throw new Error("Invalid finder lock");
    try {
      process.kill(owner.pid, 0);
      return;
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
    // Try once to take an abandoned lock. A different concurrent winner
    // cannot be displaced after this rename.
    const stale = lock + "." + randomUUID();
    await fs.rename(lock, stale);
    try {
      const saved = await readJSON(stale);
      if (saved.id !== owner.id) {
        await fs.link(stale, lock);
        return;
      }
      fd = await fs.open(lock, "wx");
    } finally {
      await fs.unlink(stale);
    }
  }
  const id = randomUUID();
  try {
    await fd.writeFile(JSON.stringify({ pid: process.pid, id }));
    await fd.close();
    return await run();
  } finally {
    await fd.close();
    if ((await readJSON(lock, null))?.id === id) await fs.unlink(lock);
  }
}
