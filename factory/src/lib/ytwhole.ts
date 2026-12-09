// The YouTube footage library (5 Dec 2026, owner: "We need a way round these youtube download blocks because you
// always assume in hours / days to come it will be fine but it almost never is"). Only the signed-in download account
// still works, at about 3 to 21 requests a day before three strikes stop it for a day (src/lib/ytguard.ts), and every
// footage caller spent one of those requests on a few seconds of one video (yt-dlp --download-sections): from 26 Nov
// to 5 Dec about 100 requests brought about 4,560 seconds of footage, a median of 30 seconds a download. Nothing here
// gets around YouTube's checks or the guard: every request still goes through the guard, on the same lane, at the
// same priority. It only makes each request buy more, and keeps what it bought:
//
// - A section of YouTube video X is cut locally (ffmpeg, frame-accurate, the caller's own file name, container, height
//   cap and sound) from a full copy of X when one is on disk: the library's own copy, or a scene index's proxy of X
//   when that is as good as the caller asked for. No request at all, so a kept video serves clips even while YouTube
//   is blocked.
// - When X is not on disk, ONE request downloads the whole of X (at most YT_WHOLE_MAX_HEIGHT, 1080 lines, and at most
//   YT_WHOLE_MAX_MINUTES, 240, long; yt-dlp's own match filter refuses longer and live videos inside the same request)
//   into the library and the section is cut from it. A video that is too long, short of disk, or failed as a whole
//   keeps today's section download (noted, so it is not tried whole again for a while).
// - The library lives on the Mac mini's external drive (YT_WHOLE_DIR, e.g. /Volumes/Storage/pulse-ytlibrary, at most
//   YT_WHOLE_MAX_GB, 150) when a timed child process finds it writable (never a synchronous touch of /Volumes before
//   that; src/voddir.ts writableDir), else on the Mac's own disk (DATA_DIR/ytwhole/files, at most
//   YT_WHOLE_FALLBACK_MAX_GB, 25). Each stays under its cap, least recently used out first; a copy a running step is
//   cutting from (a marker per reader, its process alive) is never removed, and nothing outside the library's own
//   files is ever touched.
// - Every clip served and every request spent is counted per day (DATA_DIR/ytwhole/stats), and the day before is
//   logged once as "youtube footage day": requests spent, seconds of footage they brought, cache hits.
//
// YT_WHOLE_VIDEO (default off) switches it all; off, every call is exactly today's section download.
//
// The PC's second tier (YT_PC_TIER, default off). The PC and the Mac mini share a direct cable, and only the PC can reach
// the other machine, so the PC does all the copying (windows/ytlibrary-sync.mjs, every 15 minutes): it copies every kept
// video into D:\pulse-data\ytlibrary (at most 400 GB, never taking D: under 320 GB free) and lists what it holds in
// DATA_DIR/ytwhole/pc/mirrored.json. Here:
// - a copy the PC also holds leaves the Mac's library first when space is short (least recently used among them); a copy
//   only the Mac holds still leaves when nothing else can, so the Mac never fills;
// - before a request is spent on a video the PC holds, the call asks for it back (DATA_DIR/ytwhole/pc/wanted/<id>.json)
//   and, while the PC's job is running (its heartbeat, pc.json, under three minutes old), waits for it: background work
//   YT_PC_WAIT_MINUTES (15), a long video YT_PC_LONG_WAIT_MINUTES (5), a Short YT_PC_SHORT_WAIT_SECONDS (60, taken off
//   its whole download's own time, so a Short never waits longer than before). Not back in time: exactly as before;
// - the PC counts each video it sends back in the day's numbers ("youtube footage day": pcReturns, clipsFromPc).

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG, FFPROBE } from "./bin.ts";
import { errorMessage, log } from "./util.ts";
import { hwEncodeOn, intermediateVideoArgs } from "./videoenc.ts";
import { writableDir } from "../voddir.ts";
import { cookieArgs, envCookiesFile, envSwitch } from "./ytsignin.ts";
import {
  cacheKey,
  callClass,
  currentYtPriority,
  ytGuard,
  type YtPriority,
  guardActive,
  guardDir,
  laneOfCall,
  outputFile,
  recentFailure,
  type GuardState,
  isAgeGate,
  isBotCheck,
  isCookieTrouble,
  isGoneVideo,
  isYouTubeCall,
  isYtPaused,
  isYtRecentFailure,
  videoIdOf,
} from "./ytguard.ts";

const exec = promisify(execFile);
const GB = 1024 ** 3;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------- settings

export interface WholeSettings {
  /** YT_WHOLE_VIDEO: on, sections come from whole copies; off (the default), every call is today's section download. */
  on: boolean;
  /** DATA_DIR/ytwhole on the Mac's own disk: locks, reader markers, notes, the day's numbers and the fallback library. */
  stateDir: string;
  /** YT_WHOLE_DIR: the main library (the external drive); empty: the fallback library only. */
  dir: string;
  /** YT_WHOLE_MAX_GB (150): the main library stays under this. */
  maxBytes: number;
  /** YT_WHOLE_FALLBACK_MAX_GB (25): the library on the Mac's own disk stays under this. */
  fallbackMaxBytes: number;
  /** YT_WHOLE_MAX_MINUTES (240): longer videos keep today's section downloads. */
  maxSeconds: number;
  /** YT_WHOLE_MAX_HEIGHT (1080): the tallest picture a whole copy is fetched at. */
  maxHeight: number;
  /** YT_WHOLE_MIN_FREE_GB (20): no whole download starts on a disk with less free than this. */
  minFreeBytes: number;
  /** YT_WHOLE_TIMEOUT_MINUTES (30): a whole download is stopped after this (the call then downloads its section). */
  timeoutMs: number;
  /** YT_WHOLE_SHARE_WAIT_MINUTES (20): how long a call waits for another process already fetching the same video. */
  shareWaitMs: number;
  /**
   * YT_WHOLE_URGENT_TIMEOUT_MINUTES (10): a Short's or long video's own call waits at most this for a whole download
   * (background library work gets YT_WHOLE_TIMEOUT_MINUTES); past it the call downloads its section, and the video is
   * not tried whole again for three days.
   */
  urgentTimeoutMs: number;
  /** DATA_DIR: the scene indexes' proxies are looked at too. */
  dataDir: string;
  /** YT_PC_TIER: the PC keeps a second copy of the library and sends videos back when asked (default off). */
  pcTier: boolean;
  /** YT_PC_WAIT_MINUTES (15): how long background library work waits for the PC to send a video back. */
  pcWaitMs: number;
  /** YT_PC_LONG_WAIT_MINUTES (5): how long a long video's own call waits for the PC. */
  pcLongWaitMs: number;
  /** YT_PC_SHORT_WAIT_SECONDS (60): how long a Short's own call waits for the PC (taken off its whole download's time). */
  pcShortWaitMs: number;
}

const num = (v: string | undefined, d: number): number => {
  if (v === undefined || v.trim() === "") return d;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

/** The settings from the environment (pure given `env`). */
export function wholeSettings(
  env: NodeJS.ProcessEnv = process.env,
): WholeSettings {
  const dataDir = path.resolve(env.DATA_DIR || "./data");
  const dir = String(env.YT_WHOLE_DIR ?? "").trim();
  return {
    on: /^(true|1|yes|on)$/i.test(String(env.YT_WHOLE_VIDEO ?? "").trim()),
    stateDir: path.join(dataDir, "ytwhole"),
    dir: dir ? path.resolve(dir) : "",
    maxBytes: num(env.YT_WHOLE_MAX_GB, 150) * GB,
    fallbackMaxBytes: num(env.YT_WHOLE_FALLBACK_MAX_GB, 25) * GB,
    maxSeconds: num(env.YT_WHOLE_MAX_MINUTES, 240) * 60,
    maxHeight: num(env.YT_WHOLE_MAX_HEIGHT, 1080) || 1080,
    minFreeBytes: num(env.YT_WHOLE_MIN_FREE_GB, 20) * GB,
    timeoutMs: (num(env.YT_WHOLE_TIMEOUT_MINUTES, 30) || 30) * 60_000,
    shareWaitMs: num(env.YT_WHOLE_SHARE_WAIT_MINUTES, 20) * 60_000,
    urgentTimeoutMs: (num(env.YT_WHOLE_URGENT_TIMEOUT_MINUTES, 10) || 10) * 60_000,
    dataDir,
    pcTier: /^(true|1|yes|on)$/i.test(String(env.YT_PC_TIER ?? "").trim()),
    pcWaitMs: num(env.YT_PC_WAIT_MINUTES, 15) * 60_000,
    pcLongWaitMs: num(env.YT_PC_LONG_WAIT_MINUTES, 5) * 60_000,
    pcShortWaitMs: num(env.YT_PC_SHORT_WAIT_SECONDS, 60) * 1000,
  };
}

// ---------------------------------------------------------------- reading a section call (pure)

export interface SectionCall {
  videoId: string;
  from: number;
  to: number;
  /** The caller's output file, exactly as yt-dlp would have written it. */
  out: string;
  /** ffmpeg's muxer for `out`. */
  muxer: "mp4" | "matroska" | "mov";
  /** The caller wants pictures (false: sound only). */
  video: boolean;
  /** The caller's first choice carries sound. */
  audio: boolean;
  /** Some choice the caller listed has no sound: a copy without sound may still serve it. */
  silentOk: boolean;
  /** The tallest picture the caller asked for (its first choice's height<=N); undefined: no cap. */
  heightCap?: number;
  /** The call's other arguments (cookies, ffmpeg location, quiet flags), carried to the whole download. */
  keep: string[];
}

/** Options that take a value and describe the section itself: replaced or dropped for the whole download. */
const SECTION_VALUED = new Set([
  "-f",
  "--format",
  "--download-sections",
  "-o",
  "--output",
  "--merge-output-format",
  "--remux-video",
  "--recode-video",
]);
/** Flags that describe the section itself. */
const SECTION_FLAGS = new Set(["--force-keyframes-at-cuts"]);
/** Anything that makes the call more than one plain file: left exactly as it is. */
const UNHANDLED =
  /^(-P|--paths|--exec|--print|--print-to-file|-j|-J|--dump-json|--dump-single-json|--write-.*|--split-chapters|--playlist-items|-I|--load-info-json|--batch-file|-a|--skip-download|--simulate|-s)$/;

/** One format choice's parts (pure): pictures, sound. */
function choice(alt: string): { video: boolean; audio: boolean } {
  const a = alt.trim();
  if (/^(ba|bestaudio|wa|worstaudio)\b/.test(a) && !a.includes("+"))
    return { video: false, audio: true };
  if (a.includes("+")) return { video: true, audio: true };
  if (/^(bv|bestvideo|wv|worstvideo)\b/.test(a))
    return { video: true, audio: false };
  return { video: true, audio: true }; // b, best, b[...]: one file with both
}

/**
 * A yt-dlp call that downloads one section of one YouTube video into one named file, read into its parts (pure);
 * undefined for anything else (a search, a whole download, a templated name, a WebM file, a section it cannot read),
 * which then goes exactly as before.
 */
export function parseSectionCall(
  cmd: string,
  args: readonly string[],
): SectionCall | undefined {
  if (!isYouTubeCall(cmd, args)) return undefined;
  if (args.filter((a) => a === "--download-sections").length !== 1)
    return undefined;
  const videoId = videoIdOf(args);
  if (!videoId) return undefined;
  const value = (names: string[]): string | undefined => {
    let v: string | undefined;
    args.forEach((a, i) => {
      if (names.includes(a)) v = args[i + 1];
    });
    return v;
  };
  const m = /^\*?(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(
    String(value(["--download-sections"]) ?? "").trim(),
  );
  if (!m) return undefined;
  const from = Number(m[1]);
  const to = Number(m[2]);
  if (!(to > from)) return undefined;
  const out = value(["-o", "--output"]);
  if (!out || out.includes("%(")) return undefined;
  // An output template of one kind ("infojson:..."), never a Windows drive ("C:\...").
  if (/^[a-z]{2,}:/i.test(out)) return undefined;
  const ext = path.extname(out).toLowerCase();
  if ([".webm", ".mp3", ".opus", ".wav", ".ogg", ".flac"].includes(ext))
    return undefined;
  const muxer = ext === ".mkv" ? "matroska" : ext === ".mov" ? "mov" : "mp4";
  const format = value(["-f", "--format"]) ?? "bv*+ba/b";
  const alts = format.split("/").filter((a) => a.trim());
  const first = choice(alts[0] ?? "b");
  const cap =
    (alts[0] ?? "").match(/height<=?(\d+)/) ?? format.match(/height<=?(\d+)/);
  const keep: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (UNHANDLED.test(a)) return undefined;
    if (SECTION_VALUED.has(a)) {
      i++;
      continue;
    }
    if (SECTION_FLAGS.has(a) || videoIdOf([a]) === videoId) continue;
    keep.push(a);
  }
  return {
    videoId,
    from,
    to,
    out,
    muxer,
    video: first.video,
    audio: first.audio,
    silentOk: alts.some((alt) => !choice(alt).audio),
    heightCap: cap ? Number(cap[1]) : undefined,
    keep,
  };
}

/** The format a whole copy is fetched in (pure): H.264 with AAC sound first, at most `height` lines. */
export function wholeFormat(height: number): string {
  const h = `[height<=${height}]`;
  return [
    `bv*${h}[vcodec^=avc1][protocol^=http]+ba[ext=m4a][protocol^=http]`,
    `bv*${h}[vcodec^=avc1]+ba[ext=m4a]`,
    // AV1 decodes at a third of real time on the Mac (src/assets/quoteclip.ts): any other codec first.
    `bv*${h}[vcodec!^=av01]+ba`,
    `bv*${h}+ba`,
    `b${h}`,
    `bv*${h}`,
  ].join("/");
}

/** The whole download's arguments (pure): the call's own sign-in and tool arguments, one whole file under `base`. */
export function wholeDownloadArgs(
  call: SectionCall,
  base: string,
  s: Pick<WholeSettings, "maxHeight" | "maxSeconds">,
): string[] {
  const keep = call.keep.filter(
    (a) => a !== "--no-progress" && a !== "--no-playlist",
  );
  return [
    ...keep,
    "--no-progress",
    "--no-playlist",
    "-f",
    wholeFormat(s.maxHeight),
    "--merge-output-format",
    "mp4",
    // Inside the same request: a video longer than the cap, or a live one, is not downloaded at all.
    "--match-filter",
    `duration <= ${Math.round(s.maxSeconds)} & !is_live`,
    "--write-info-json",
    "-o",
    `${base}.%(ext)s`,
    `https://www.youtube.com/watch?v=${call.videoId}`,
  ];
}

/** What is known about a kept copy. */
export interface WholeEntry {
  videoId: string;
  /** The copy's file name inside its library folder. */
  file: string;
  height: number;
  /** The tallest picture YouTube offered for the video (from its details); undefined when not known. */
  sourceHeight?: number;
  duration: number;
  audio: boolean;
  bytes: number;
  at: string;
  /** When the PC sent this copy back (written by windows/ytlibrary-sync.mjs); undefined for a copy fetched here. */
  fromPc?: string;
}

/**
 * Whether a copy can serve a call as well as the section download would have (pure): pictures as tall as the caller
 * asked for (or as tall as the video has), sound when the caller's first choice has sound (or it listed a choice
 * without), and the section inside the video.
 */
export function servesCall(
  e: WholeEntry,
  call: SectionCall,
): { ok: true } | { ok: false; why: string } {
  if (call.from >= e.duration - 0.05)
    return { ok: false, why: "the section starts after the video ends" };
  if (!call.video)
    return e.audio ? { ok: true } : { ok: false, why: "the copy has no sound" };
  if (call.audio && !e.audio && !call.silentOk)
    return { ok: false, why: "the copy has no sound" };
  if (!e.height) return { ok: false, why: "the copy has no picture" };
  if (call.heightCap && e.height < call.heightCap) {
    // A copy shorter than the cap serves only when the video has nothing taller.
    const best = e.sourceHeight ?? Infinity;
    if (e.height < Math.min(call.heightCap, best))
      return {
        ok: false,
        why: `the copy is ${e.height} lines; ${call.heightCap} asked for`,
      };
  }
  return { ok: true };
}

/** ffmpeg's arguments for cutting a call's section from a copy (pure): frame-accurate, the caller's own shape. */
export function cutArgs(
  source: string,
  e: WholeEntry,
  call: SectionCall,
  hw = hwEncodeOn(),
): string[] {
  const to = Math.min(call.to, e.duration);
  const seconds = Math.max(0.05, to - call.from);
  const sound = e.audio && (call.audio || !call.video);
  const out: string[] = [
    "-v",
    "error",
    "-y",
    "-ss",
    call.from.toFixed(3),
    "-i",
    source,
    "-t",
    seconds.toFixed(3),
  ];
  if (call.video) {
    out.push("-map", "0:v:0");
    if (call.heightCap && e.height > call.heightCap)
      out.push("-vf", `scale=-2:${call.heightCap}`);
    out.push(
      ...intermediateVideoArgs({ crf: 17, preset: "fast" }, hw),
      "-pix_fmt",
      "yuv420p",
    );
  } else out.push("-vn");
  if (sound) out.push("-map", "0:a:0", "-c:a", "aac", "-b:a", "192k");
  else out.push("-an");
  out.push("-sn", "-dn", "-map_metadata", "-1");
  if (call.muxer !== "matroska") out.push("-movflags", "+faststart");
  out.push("-f", call.muxer, call.out);
  return out;
}

/**
 * The copies to remove until the rest fit `capBytes` (pure): copies the PC also holds first, then the rest, least
 * recently used first within each; busy copies stay.
 */
export function evictionPlan(
  entries: ReadonlyArray<{
    id: string;
    bytes: number;
    usedAt: number;
    busy: boolean;
    /** The PC holds the same copy (YT_PC_TIER): safe to remove, it can come back. */
    mirrored?: boolean;
  }>,
  capBytes: number,
): string[] {
  let total = entries.reduce((n, e) => n + e.bytes, 0);
  const out: string[] = [];
  const order = [...entries].sort(
    (a, b) => Number(Boolean(b.mirrored)) - Number(Boolean(a.mirrored)) || a.usedAt - b.usedAt,
  );
  for (const e of order) {
    if (total <= capBytes) break;
    if (e.busy) continue;
    out.push(e.id);
    total -= e.bytes;
  }
  return out;
}

const failText = (err: unknown): string =>
  `${errorMessage(err)} ${String((err as { stderr?: unknown } | undefined)?.stderr ?? "")}`;

/** True when a failed whole download should reach the caller as it is (pure): the guard's refusal or YouTube's own answer about the video. */
export function failureIsFinal(err: unknown): boolean {
  if (isYtPaused(err) || isYtRecentFailure(err)) return true;
  if ((err as { name?: unknown } | undefined)?.name === "YtOwnChannelError")
    return true;
  const text = failText(err);
  return (
    isBotCheck(text) ||
    isAgeGate(text) ||
    isCookieTrouble(text) ||
    isGoneVideo(text) ||
    /\b403\b|forbidden/i.test(text)
  );
}

/** True when a failure says nothing about the video itself (pure): the guard holding calls back, or a bot check. */
export function laneWideFailure(err: unknown): boolean {
  return isYtPaused(err) || isYtRecentFailure(err) || isBotCheck(failText(err));
}

// ---------------------------------------------------------------- where the library is

export interface Library {
  dir: string;
  cap: number;
  /** The external drive (false: the Mac's own disk). */
  external: boolean;
}

let driveChecked: { dir: string; at: number; ok: boolean } | undefined;

/**
 * The libraries to read, the first one to write (the external drive when a timed child process finds it writable,
 * the answer kept ten minutes; always the Mac's own disk too, so copies kept there while the drive was away still
 * serve).
 */
export function libraries(
  s: WholeSettings,
  canWrite: (dir: string) => boolean = writableDir,
  now = Date.now(),
): Library[] {
  const internal: Library = {
    dir: path.join(s.stateDir, "files"),
    cap: s.fallbackMaxBytes,
    external: false,
  };
  if (!s.dir || path.resolve(s.dir) === internal.dir) return [internal];
  let ok: boolean;
  if (
    canWrite === writableDir &&
    driveChecked?.dir === s.dir &&
    now - driveChecked.at < 10 * 60_000
  )
    ok = driveChecked.ok;
  else {
    ok = canWrite(s.dir);
    if (canWrite === writableDir) {
      if (!driveChecked || driveChecked.ok !== ok || driveChecked.dir !== s.dir)
        log(
          ok ? "info" : "warn",
          ok
            ? "youtube library on the external drive"
            : "youtube library: the external drive cannot be written; the Mac's own disk is used",
          {
            dir: s.dir,
          },
        );
      driveChecked = { dir: s.dir, at: now, ok };
    }
  }
  return ok
    ? [{ dir: s.dir, cap: s.maxBytes, external: true }, internal]
    : [internal];
}

const metaFile = (dir: string, id: string) => path.join(dir, `${id}.json`);
/** A copy's own file name: the video's id and a video extension, nothing else (pure). */
const ownFile = (id: string, file: string) =>
  file.startsWith(`${id}.`) &&
  [".mp4", ".mkv", ".webm", ".mov"].includes(file.slice(id.length)) &&
  !/[\\/]/.test(file);
/**
 * The marker a library folder carries (written by the first whole download into it): pruning runs only in a folder that
 * has it. What keeps foreign files safe is readEntry's checks (the record's own id, a file named <id>.<ext> beside it)
 * and the files-only cleanup of <id>.dl.* partials: nothing else in the folder is ever touched.
 */
const LIBRARY_MARK = ".pulse-ytlibrary";
const skipFile = (s: WholeSettings, id: string) =>
  path.join(s.stateDir, "notes", `${id}.skip.json`);
const lockFile = (s: WholeSettings, id: string) =>
  path.join(s.stateDir, "locks", `${id}.lock`);
const useDir = (s: WholeSettings) => path.join(s.stateDir, "use");
const statsDir = (stateDir: string) => path.join(stateDir, "stats");

function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}

/** A library's copy of a video, when both its record and its file are there. */
export function readEntry(dir: string, id: string): WholeEntry | undefined {
  const e = readJson<WholeEntry>(metaFile(dir, id));
  // Only the library's own records: the video's id, and a file named after it in the same folder (never a path).
  if (!e?.file || e.videoId !== id || !ownFile(id, e.file)) return undefined;
  try {
    return fs.statSync(path.join(dir, e.file)).size > 0 ? e : undefined;
  } catch {
    return undefined;
  }
}

/** A copy found on disk: the library's own, or a scene index's proxy (read only, never moved or removed). */
export interface Found {
  entry: WholeEntry;
  /** The copy's full path. */
  source: string;
  /** The library holding it; undefined for a proxy. */
  library?: Library;
}

let proxies:
  | { at: number; dataDir: string; map: Map<string, Found> }
  | undefined;
const proxyHeights = new Map<string, number>();

/** Forgets a proxy that could not be cut (released or rewritten since it was read). */
function dropProxy(id: string): void {
  proxies?.map.delete(id);
}

/**
 * The scene indexes' proxies (the downloaded game movies and playthroughs, DATA_DIR/sceneindex/<game>/proxy.mp4), by
 * their YouTube video, read again every ten minutes. Their sound is the smallest stream, so they never serve sound.
 */
export async function proxyCopies(
  dataDir: string,
  now = Date.now(),
): Promise<Map<string, Found>> {
  if (proxies && proxies.dataDir === dataDir && now - proxies.at < 10 * 60_000)
    return proxies.map;
  const map = new Map<string, Found>();
  const root = path.join(dataDir, "sceneindex");
  for (const name of await fsp.readdir(root).catch(() => [] as string[])) {
    try {
      const j = JSON.parse(
        await fsp.readFile(path.join(root, name, "index.json"), "utf8"),
      ) as {
        source?: { videoId?: string; duration?: number };
        proxy?: { file?: string; height?: number; released?: string };
      };
      const id = j.source?.videoId;
      if (
        !id ||
        !j.proxy?.file ||
        j.proxy.released ||
        !j.proxy.height ||
        !j.source?.duration
      )
        continue;
      const source = path.join(root, name, j.proxy.file);
      const st = await fsp.stat(source).catch(() => undefined);
      if (!st || st.size < 1_000_000) continue;
      // The proxy's measured height (the index records the height it asked for), measured once per file.
      const key = `${source}|${st.size}|${st.mtimeMs}`;
      let height = proxyHeights.get(key);
      if (height === undefined) {
        height = await defaultProbe(source)
          .then((p) => p.height)
          .catch(() => 0);
        proxyHeights.set(key, height);
      }
      if (!height) continue;
      map.set(id, {
        source,
        entry: {
          videoId: id,
          file: j.proxy.file,
          height,
          duration: j.source.duration,
          audio: false,
          bytes: st.size,
          at: st.mtime.toISOString(),
        },
      });
    } catch {
      // not an index, or one being written
    }
  }
  proxies = { at: now, dataDir, map };
  return map;
}

/** Every copy of a video on disk that could serve: the libraries' first, then a proxy. */
async function copiesOf(
  id: string,
  s: WholeSettings,
  libs: Library[],
): Promise<Found[]> {
  const out: Found[] = [];
  for (const library of libs) {
    const entry = readEntry(library.dir, id);
    if (entry)
      out.push({ entry, source: path.join(library.dir, entry.file), library });
  }
  const proxy = (await proxyCopies(s.dataDir)).get(id);
  if (proxy) out.push(proxy);
  return out;
}

/** True when the library keeps a whole copy of the video (and is on): pickers prefer such videos when all else is equal. */
export function isWholeCached(
  videoId: string | undefined,
  s: WholeSettings = wholeSettings(),
): boolean {
  if (!s.on || !videoId) return false;
  if (libraries(s).some((l) => Boolean(readEntry(l.dir, videoId)))) return true;
  // A copy the PC holds comes back with no request either (YT_PC_TIER), while the PC's job is running.
  return s.pcTier && pcAlive(s) && pcMirrored(s).has(videoId);
}

/** Reasons a video is not fetched whole for a while (too long, failed as a whole), and until when. */
function readSkip(
  s: WholeSettings,
  id: string,
  now: number,
): { until: number; why: string } | undefined {
  const k = readJson<{ until: number; why: string }>(skipFile(s, id));
  return k && now < k.until ? k : undefined;
}

function writeSkip(
  s: WholeSettings,
  id: string,
  until: number,
  why: string,
): void {
  try {
    fs.mkdirSync(path.dirname(skipFile(s, id)), { recursive: true });
    fs.writeFileSync(skipFile(s, id), JSON.stringify({ until, why }));
  } catch {
    // a note that cannot be written only costs a retry
  }
}

/**
 * A caller that knows a video's length tells the library, so a video longer than YT_WHOLE_MAX_MINUTES never spends a
 * request on a whole download its match filter would refuse (the scene index's longest movies, long uploads).
 */
export function noteVideoDuration(
  videoId: string | undefined,
  seconds: number | undefined,
  s: WholeSettings = wholeSettings(),
  now = Date.now(),
): void {
  if (
    !s.on ||
    !videoId ||
    !seconds ||
    !Number.isFinite(seconds) ||
    seconds <= s.maxSeconds
  )
    return;
  if (readSkip(s, videoId, now)) return;
  writeSkip(
    s,
    videoId,
    now + 30 * DAY,
    `longer than ${Math.round(s.maxSeconds / 60)} minutes`,
  );
}

// ---------------------------------------------------------------- the PC's second tier

const pcDir = (s: Pick<WholeSettings, "stateDir">) => path.join(s.stateDir, "pc");
/** The PC's job counts as running while its heartbeat is younger than this (it runs about 13.5 of every 15 minutes). */
const PC_ALIVE_MS = 3 * 60_000;
/** A list of the PC's copies older than this is not trusted (its job has not run for a week). */
const PC_LIST_STALE_MS = 7 * DAY;

/** The copies the PC holds, by video (DATA_DIR/ytwhole/pc/mirrored.json, written by the PC); empty when off or stale. */
export function pcMirrored(
  s: WholeSettings,
  now = Date.now(),
): Map<string, WholeEntry> {
  const out = new Map<string, WholeEntry>();
  if (!s.on || !s.pcTier) return out;
  const doc = readJson<{ ms?: number; videos?: Record<string, WholeEntry> }>(
    path.join(pcDir(s), "mirrored.json"),
  );
  if (!doc?.videos || !(now - Number(doc.ms ?? 0) < PC_LIST_STALE_MS))
    return out;
  for (const [id, e] of Object.entries(doc.videos))
    if (
      /^[\w-]{11}$/.test(id) &&
      e?.videoId === id &&
      ownFile(id, String(e.file ?? "")) &&
      Number(e.bytes) > 0 &&
      Number(e.duration) > 0
    )
      out.set(id, e);
  return out;
}

/** True while the PC's job is running: its heartbeat (DATA_DIR/ytwhole/pc/pc.json) is under three minutes old. */
export function pcAlive(
  s: Pick<WholeSettings, "stateDir">,
  now = Date.now(),
): boolean {
  const age = now - Number(readJson<{ ms?: number }>(path.join(pcDir(s), "pc.json"))?.ms ?? 0);
  return age > -PC_ALIVE_MS && age < PC_ALIVE_MS;
}

/** Asks the PC to send a video back into the library folder `dir` (one small file per video, written whole). */
export function askPc(
  s: Pick<WholeSettings, "stateDir">,
  videoId: string,
  dir: string,
  priority: YtPriority,
  now = Date.now(),
): void {
  try {
    const wanted = path.join(pcDir(s), "wanted");
    fs.mkdirSync(wanted, { recursive: true });
    const file = path.join(wanted, `${videoId}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify({ videoId, dir, priority, at: new Date(now).toISOString(), ms: now }),
    );
    fs.renameSync(tmp, file);
  } catch {
    // an ask that cannot be written only costs the request it would have saved
  }
}

/**
 * How long a call waits for the PC to send a video back (pure): not at all while its job is not running. Background
 * means a background child (YT_CLASS=background); a call in the factory itself with no episode step around it waits as
 * long as a long video's.
 */
export function pcWaitMs(
  s: Pick<WholeSettings, "pcWaitMs" | "pcLongWaitMs" | "pcShortWaitMs">,
  priority: YtPriority,
  running: boolean,
): number {
  if (!running) return 0;
  return priority === "short"
    ? s.pcShortWaitMs
    : priority === "long"
      ? s.pcLongWaitMs
      : s.pcWaitMs;
}

const alive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
};

const busyHere = new Map<string, number>();

/** Marks a video's copies as being read by this process until the returned function is called. */
function markReading(s: WholeSettings, id: string): () => void {
  const file = path.join(
    useDir(s),
    `${id}.${process.pid}.${Math.random().toString(36).slice(2, 10)}`,
  );
  try {
    fs.mkdirSync(useDir(s), { recursive: true });
    fs.writeFileSync(file, String(Date.now()));
  } catch {
    // unmarked: still protected inside this process (busyHere)
  }
  busyHere.set(id, (busyHere.get(id) ?? 0) + 1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const n = (busyHere.get(id) ?? 1) - 1;
    if (n > 0) busyHere.set(id, n);
    else busyHere.delete(id);
    fs.rmSync(file, { force: true });
  };
}

/** The videos some running step is reading (markers whose process is alive, under six hours old); clears stale markers. */
function busyIds(s: WholeSettings, now: number): Set<string> {
  const busy = new Set<string>(busyHere.keys());
  let names: string[] = [];
  try {
    names = fs.readdirSync(useDir(s));
  } catch {
    return busy;
  }
  for (const name of names) {
    const [id, pid] = name.split(".");
    const file = path.join(useDir(s), name);
    let at = 0;
    try {
      at = fs.statSync(file).mtimeMs;
    } catch {
      continue;
    }
    if (alive(Number(pid)) && now - at < 6 * HOUR) busy.add(id!);
    else fs.rmSync(file, { force: true });
  }
  return busy;
}

/**
 * Keeps one library under its cap, least recently used out first, never a copy being read or `keepId`; clears partial
 * downloads whose process is gone. Only a folder carrying the library's mark is pruned, and in it only the library's
 * own files (<id>.json, the <id>.<ext> it names, <id>.dl.*): nothing else on the drive is ever touched.
 */
export function pruneLibrary(
  s: WholeSettings,
  library: Library,
  now = Date.now(),
  keepId?: string,
): string[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(library.dir);
  } catch {
    return [];
  }
  if (!names.includes(LIBRARY_MARK)) return [];
  const busy = busyIds(s, now);
  if (keepId) busy.add(keepId);
  const onPc = pcMirrored(s, now);
  const entries: Array<{
    id: string;
    bytes: number;
    usedAt: number;
    busy: boolean;
    mirrored: boolean;
  }> = [];
  for (const name of names) {
    if (!/^[\w-]{11}\.json$/.test(name)) continue;
    const id = name.slice(0, 11);
    const e = readEntry(library.dir, id);
    if (!e) continue;
    let usedAt = 0;
    try {
      usedAt = fs.statSync(metaFile(library.dir, id)).mtimeMs;
    } catch {
      continue;
    }
    entries.push({
      id,
      bytes: e.bytes,
      usedAt,
      busy: busy.has(id),
      mirrored: onPc.get(id)?.bytes === e.bytes,
    });
  }
  for (const name of names) {
    const m = /^([\w-]{11})\.dl\./.exec(name);
    if (!m || lockHeld(s, m[1]!, now)) continue;
    try {
      const st = fs.statSync(path.join(library.dir, name));
      if (st.isFile() && now - st.mtimeMs > HOUR)
        fs.rmSync(path.join(library.dir, name), { force: true });
    } catch {
      // gone already
    }
  }
  const gone = evictionPlan(entries, library.cap);
  for (const id of gone) {
    const e = readEntry(library.dir, id);
    if (!e) continue;
    fs.rmSync(metaFile(library.dir, id), { force: true });
    fs.rmSync(path.join(library.dir, e.file), { force: true });
    log("info", "youtube library copy removed to stay under its cap", {
      videoId: id,
      mb: Math.round(e.bytes / 1024 ** 2),
      external: library.external,
      onPc: onPc.get(id)?.bytes === e.bytes,
    });
  }
  return gone;
}

/** A lock is held while its process is alive and it was refreshed in the last ten minutes (the holder refreshes it each minute). */
const LOCK_STALE_MS = 10 * 60_000;

function lockHeld(s: WholeSettings, id: string, now: number): boolean {
  const l = readJson<{ pid: number; at: number }>(lockFile(s, id));
  return Boolean(
    l && alive(Number(l.pid)) && now - Number(l.at) < LOCK_STALE_MS,
  );
}

/**
 * Takes the video's download lock, kept fresh each minute until the returned release is called; undefined: another
 * living process holds it.
 */
function takeLock(
  s: WholeSettings,
  id: string,
  now: () => number,
): (() => void) | undefined {
  const file = lockFile(s, id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const token = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  // The lock is always whole: written beside it, then linked into place (fails if one exists) or renamed over it.
  const tmp = `${file}.${token}`;
  const stage = () => fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, at: now(), token }));
  for (let i = 0; i < 2; i++) {
    try {
      stage();
      fs.linkSync(tmp, file);
    } catch {
      fs.rmSync(tmp, { force: true });
      if (lockHeld(s, id, now())) return undefined;
      fs.rmSync(file, { force: true });
      continue;
    }
    fs.rmSync(tmp, { force: true });
    const timer = setInterval(() => {
      try {
        if (readJson<{ token?: string }>(file)?.token !== token) return;
        stage();
        fs.renameSync(tmp, file);
      } catch {
        fs.rmSync(tmp, { force: true });
      }
    }, 60_000);
    timer.unref?.();
    return () => {
      clearInterval(timer);
      if (readJson<{ token?: string }>(file)?.token === token)
        fs.rmSync(file, { force: true });
    };
  }
  return undefined;
}
// ---------------------------------------------------------------- the day's numbers

export interface StatEvent {
  /**
   * hit: cut from a copy on disk with no request; whole: a request fetched a whole video; section: a request fetched one
   * section; kept: the guard's own file cache answered a section call (no request).
   */
  k: "hit" | "whole" | "section" | "kept" | "pc";
  id: string;
  /** Seconds of footage handed to the caller (hit, section, kept). */
  s?: number;
  /** Seconds of video the request brought onto the disk (whole: the video's length; section: its length). */
  got?: number;
  bytes?: number;
  why?: string;
  /** A hit served by a scene index's proxy. */
  proxy?: boolean;
  /** A hit cut from a copy fetched for this very call (the request is counted under "whole"). */
  fresh?: boolean;
  /** A hit cut from a copy the PC sent back (k "pc" is the PC sending one back, written by windows/ytlibrary-sync.mjs). */
  pc?: boolean;
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Adds one event to the day's file (appends are whole lines, safe across processes) and, from the factory process
 * (not a scene-index turn, whose log is its own), reports each of the last week's finished days once.
 */
export function recordStat(
  stateDir: string,
  ev: StatEvent,
  now = Date.now(),
): void {
  try {
    fs.mkdirSync(statsDir(stateDir), { recursive: true });
    fs.appendFileSync(
      path.join(statsDir(stateDir), `${utcDay(now)}.jsonl`),
      `${JSON.stringify({ t: now, ...ev })}\n`,
    );
    if (process.env.YT_CLASS === "background") return;
    for (let d = 7; d >= 1; d--) reportDayOnce(stateDir, utcDay(now - d * DAY));
  } catch {
    // numbers that cannot be written never stop a clip
  }
}

export interface FootageDay {
  day: string;
  /** Requests to YouTube the guard let through that day (both lanes; every kind of call). */
  guardCalls: number;
  wholeDownloads: number;
  sectionDownloads: number;
  /** Clips cut from copies already on disk (no request at all), and how many of them from a scene index's proxy. */
  cacheHits: number;
  proxyHits: number;
  /** Clips cut from a whole copy fetched for that very clip (its one request is counted in wholeDownloads). */
  clipsFromFreshCopies: number;
  /** Section calls the guard's own file cache answered (no request). */
  guardCacheHits: number;
  /** Seconds of footage handed to callers. */
  servedSeconds: number;
  /** Seconds of video the day's footage requests brought onto the disk. */
  fetchedSeconds: number;
  /** fetchedSeconds per guard call (every call, searches included). */
  secondsPerCall: number;
  /** fetchedSeconds per footage request (whole and section downloads only). */
  secondsPerDownload: number;
  /** Videos the PC sent back into the library (YT_PC_TIER), and clips cut from copies it sent back. */
  pcReturns: number;
  clipsFromPc: number;
}

/** Sums one day's events with the guard's own count of the day's requests (pure). */
export function summariseDay(
  day: string,
  events: readonly StatEvent[],
  guardCalls: number,
): FootageDay {
  const wholes = events.filter((e) => e.k === "whole");
  const sections = events.filter((e) => e.k === "section");
  const hits = events.filter((e) => e.k === "hit");
  const kept = events.filter((e) => e.k === "kept");
  const fetched = [...wholes, ...sections].reduce(
    (n, e) => n + (e.got ?? 0),
    0,
  );
  const downloads = wholes.length + sections.length;
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    day,
    guardCalls,
    wholeDownloads: wholes.length,
    sectionDownloads: sections.length,
    cacheHits: hits.filter((e) => !e.fresh).length,
    proxyHits: hits.filter((e) => e.proxy).length,
    clipsFromFreshCopies: hits.filter((e) => e.fresh).length,
    guardCacheHits: kept.length,
    servedSeconds: round(
      [...hits, ...sections, ...kept].reduce((n, e) => n + (e.s ?? 0), 0),
    ),
    fetchedSeconds: round(fetched),
    secondsPerCall: guardCalls ? round(fetched / guardCalls) : 0,
    secondsPerDownload: downloads ? round(fetched / downloads) : 0,
    pcReturns: events.filter((e) => e.k === "pc").length,
    clipsFromPc: hits.filter((e) => e.pc).length,
  };
}

/** The guard's count of requests on a day (both lanes), from its state file. */
export function guardCallsOn(
  day: string,
  stateFile = path.join(guardDir(), "state.json"),
): number {
  const st = readJson<{
    days?: Record<string, number>;
    signed?: { days?: Record<string, number> };
  }>(stateFile);
  return Number(st?.days?.[day] ?? 0) + Number(st?.signed?.days?.[day] ?? 0);
}

/** One day's numbers from the library's stats file and the guard. */
export function footageDay(
  day: string,
  stateDir = wholeSettings().stateDir,
): FootageDay {
  let events: StatEvent[] = [];
  try {
    events = fs
      .readFileSync(path.join(statsDir(stateDir), `${day}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .flatMap((l) => {
        try {
          return [JSON.parse(l) as StatEvent];
        } catch {
          return [];
        }
      });
  } catch {
    // no events that day
  }
  return summariseDay(day, events, guardCallsOn(day));
}

function reportDayOnce(stateDir: string, day: string): void {
  if (!fs.existsSync(path.join(statsDir(stateDir), `${day}.jsonl`))) return;
  try {
    fs.writeFileSync(
      path.join(statsDir(stateDir), `${day}.reported`),
      new Date().toISOString(),
      { flag: "wx" },
    );
  } catch {
    return; // reported already (by this or another process)
  }
  log("info", "youtube footage day", { ...footageDay(day, stateDir) });
}

/**
 * Whether the guard itself would answer this section call without a request (pure reads): its file cache keeps the
 * exact output, or the same call failed recently and is not asked again yet. The call then goes to the guard as
 * before, so a rebuild or a pause loses nothing the guard used to give (the signed-in form of the call too, as
 * signedPull would send it).
 */
export function guardWouldAnswer(
  args: readonly string[],
  o: { active?: boolean; dir?: string; signedForm?: boolean; cookiesFile?: string; now?: number } = {},
): "kept" | "failed" | undefined {
  if (!(o.active ?? guardActive())) return undefined;
  const variants: string[][] = [[...args]];
  const cookies = o.cookiesFile ?? envCookiesFile();
  const id = videoIdOf(args);
  // The form signedPull sends (src/lib/ytsignin.ts), only when it would send it: SIGNED_CLIPS on, and the anonymous lane
  // closed or the video known to be age-gated. Only to find the guard's kept answer, never to make a call.
  const signed =
    o.signedForm ??
    (envSwitch("SIGNED_CLIPS") && (!ytGuard.anonOpen() || (id !== undefined && ytGuard.needsSignIn(id))));
  if (cookies && signed && laneOfCall(args) === "anon") variants.push([...cookieArgs(cookies, 0, true), ...args]);
  const out = outputFile(args);
  const dir = o.dir ?? guardDir();
  for (const v of variants) {
    if (out) {
      try {
        if (
          fs.statSync(
            path.join(
              dir,
              "files",
              cacheKey(v) + path.extname(out).toLowerCase(),
            ),
          ).size > 0
        )
          return "kept";
      } catch {
        // not kept
      }
    }
  }
  const st = readJson<GuardState>(path.join(dir, "state.json"));
  if (st)
    for (const v of variants)
      if (recentFailure(st, laneOfCall(v), v, o.now ?? Date.now())) return "failed";
  return undefined;
}
// ---------------------------------------------------------------- serving a section

export interface Probe {
  height: number;
  duration: number;
  audio: boolean;
}

export interface WholeDeps<R> {
  /** Today's section download (one request through the guard). */
  section: (args: string[]) => Promise<R>;
  /** A whole download through the guard, on the call's own lane, with its own timeout. */
  whole: (args: string[], timeoutMs: number) => Promise<unknown>;
  settings?: WholeSettings;
  /** Which libraries to use (tests); the drive check by default. */
  libraries?: Library[];
  cut?: (args: string[], timeoutMs: number) => Promise<unknown>;
  probe?: (file: string) => Promise<Probe>;
  freeBytes?: (dir: string) => Promise<number>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Whether the guard answers a section call itself (tests); guardWouldAnswer by default. */
  guardAnswers?: (args: readonly string[]) => "kept" | "failed" | undefined;
  /** The call's urgency (tests); currentYtPriority by default. */
  priority?: () => YtPriority;
}

const defaultCut = (args: string[], timeoutMs: number) =>
  exec(FFMPEG, args, {
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
    killSignal: "SIGKILL",
  });

async function defaultProbe(file: string): Promise<Probe> {
  const { stdout } = await exec(
    FFPROBE,
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,height:format=duration",
      "-of",
      "json",
      file,
    ],
    { timeout: 120_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
  );
  const j = JSON.parse(String(stdout)) as {
    streams?: Array<{ codec_type?: string; height?: number }>;
    format?: { duration?: string };
  };
  const v = (j.streams ?? []).find((x) => x.codec_type === "video");
  return {
    height: Number(v?.height ?? 0),
    duration: Number(j.format?.duration ?? 0),
    audio: (j.streams ?? []).some((x) => x.codec_type === "audio"),
  };
}

async function defaultFree(dir: string): Promise<number> {
  try {
    await fsp.mkdir(dir, { recursive: true });
    const st = await fsp.statfs(dir);
    return Number(st.bavail) * Number(st.bsize);
  } catch {
    return 0;
  }
}

const inflight = new Map<string, Promise<Found | undefined>>();

/** Room a whole download needs beyond the free-space floor (pure): the longest allowed video at about 5 Mbit/s. */
export function headroomBytes(s: Pick<WholeSettings, "maxSeconds">): number {
  return Math.round(s.maxSeconds * 625_000);
}

/** True when ffmpeg's failure was about the copy it read (pure): a broken file, not a timeout or the output side. */
export function inputFault(err: unknown): boolean {
  if ((err as { killed?: boolean } | undefined)?.killed) return false;
  return /moov atom not found|invalid data found when processing input|could not find codec parameters/i.test(failText(err));
}

/** How long a whole download may take (reads the call's urgency): background library work longer than a video's own call. */
export function wholeTimeoutMs(s: Pick<WholeSettings, "timeoutMs" | "urgentTimeoutMs">, priority: YtPriority = currentYtPriority()): number {
  return priority === "background" ? s.timeoutMs : Math.min(s.timeoutMs, s.urgentTimeoutMs);
}

/**
 * A whole download's time after a wait for the PC (pure): a Short's wait comes off its whole download's time, so the
 * Short never waits longer than before (never under a minute); a long video or background work keeps its full time.
 */
export function wholeTimeoutAfterWait(
  s: Pick<WholeSettings, "timeoutMs" | "urgentTimeoutMs">,
  priority: YtPriority,
  waitedMs: number,
): number {
  const full = wholeTimeoutMs(s, priority);
  return priority === "short" && waitedMs > 0
    ? Math.max(60_000, full - waitedMs)
    : full;
}

/**
 * Serves one yt-dlp call. A section of a YouTube video is cut from a copy on disk, or one request fetches the whole
 * video into the library and the section is cut from that; anything else, or anything no copy can serve, goes to
 * `deps.section` exactly as before. The answer has the shape of the call's own ({ stdout, stderr }).
 */
export async function viaWholeVideo<R>(
  cmd: string,
  args: readonly string[],
  deps: WholeDeps<R>,
): Promise<R> {
  if (!args.includes("--download-sections")) return deps.section([...args]);
  const s = deps.settings ?? wholeSettings();
  if (!s.on) return deps.section([...args]);
  const call = parseSectionCall(cmd, args);
  if (!call) return deps.section([...args]);
  const now = deps.now ?? Date.now;
  const seconds = call.to - call.from;
  const guardAnswers = deps.guardAnswers ?? guardWouldAnswer;
  // Today's section call. When the guard's own cache keeps it, no request is made and it is counted as such.
  const passOn = async (why: string): Promise<R> => {
    const kept = guardAnswers(args) === "kept";
    const r = await deps.section([...args]);
    recordStat(
      s.stateDir,
      kept
        ? { k: "kept", id: call.videoId, s: seconds }
        : { k: "section", id: call.videoId, s: seconds, got: seconds, why },
      now(),
    );
    if (!kept)
      log("info", "youtube section downloaded (no whole copy)", {
        videoId: call.videoId,
        seconds: Math.round(seconds),
        why,
      });
    return r;
  };
  const libs = deps.libraries ?? libraries(s);

  const copies = await copiesOf(call.videoId, s, libs);
  let found = copies.find((c) => servesCall(c.entry, call).ok);
  let fresh = false;
  if (!found) {
    const beyond = copies.find(
      (c) =>
        !servesCall(c.entry, call).ok &&
        (servesCall(c.entry, call) as { why: string }).why ===
          "the section starts after the video ends",
    );
    if (beyond && beyond.library)
      throw new Error(
        `youtube section ${call.from}-${call.to} starts after the end of ${call.videoId} (${beyond.entry.duration.toFixed(1)} s)`,
      );
    const own = copies.find((c) => c.library);
    // The library's whole copy is all a whole download would give: no second one.
    if (own)
      return passOn(
        (servesCall(own.entry, call) as { why?: string }).why ??
          "no copy serves",
      );
    // Taller than a whole copy is fetched at (a 4K quote or callback clip): a whole copy could not serve it.
    if (call.video && call.heightCap && call.heightCap > s.maxHeight)
      return passOn(
        `${call.heightCap} lines asked for; whole copies are ${s.maxHeight}`,
      );
    // The guard answers this call itself (its file cache, or a recent failure it will not ask again): as before.
    if (guardAnswers(args)) return passOn("the guard answers it");
    // The PC holds the video (YT_PC_TIER): asked back before any request is spent, and waited for a while.
    const back = await backFromPc(call, s, libs, deps);
    if (back.found) found = back.found;
    else {
      const skip = readSkip(s, call.videoId, now());
      if (skip) return passOn(skip.why);
      // One fetch per video and lane at a time in this process (the signed-in and the anonymous form are different calls).
      const key = `${call.videoId}|${laneOfCall(args)}`;
      let pending = inflight.get(key);
      if (!pending) {
        pending = fetchWhole(call, s, libs, deps, back.waitedMs).finally(() =>
          inflight.delete(key),
        );
        inflight.set(key, pending);
        fresh = true;
      }
      let got: Found | undefined;
      try {
        got = await pending;
      } catch (err) {
        // A pause or bot check (no request, or one that met the check): the section call goes to the guard as before, which
        // answers it from its own cache when it can and otherwise refuses it without a request.
        if (laneWideFailure(err)) return passOn("YouTube is held back");
        throw err;
      }
      if (!got)
        return passOn(readSkip(s, call.videoId, now())?.why ?? "no whole copy");
      const fits = servesCall(got.entry, call);
      if (!fits.ok) {
        if (fits.why === "the section starts after the video ends")
          throw new Error(
            `youtube section ${call.from}-${call.to} starts after the end of ${call.videoId} (${got.entry.duration.toFixed(1)} s)`,
          );
        return passOn(fits.why);
      }
      found = got;
    }
  }
  await fsp.mkdir(path.dirname(path.resolve(call.out)), { recursive: true });
  const done = markReading(s, call.videoId);
  try {
    await (deps.cut ?? defaultCut)(
      cutArgs(found.source, found.entry, call),
      Math.max(120_000, seconds * 4000),
    );
  } catch (err) {
    done();
    await fsp.rm(call.out, { force: true }).catch(() => undefined);
    // Broken only when ffprobe itself, run to the end, finds no length or names an input fault (a slow drive or a
    // timed-out probe never costs the copy).
    let broken = false;
    if (inputFault(err))
      broken = await (deps.probe ?? defaultProbe)(found.source)
        .then((p) => !(p.duration > 0))
        .catch((e: unknown) => inputFault(e) || /no such file or directory/i.test(failText(e)));
    log(
      "warn",
      "youtube copy could not be cut; the section is downloaded instead",
      {
        videoId: call.videoId,
        proxy: !found.library,
        broken,
        error: errorMessage(err).slice(0, 200),
      },
    );
    if (!found.library) dropProxy(call.videoId);
    else if (broken && !busyIds(s, now()).has(call.videoId)) {
      // A library copy ffmpeg cannot read at all is dropped (fetched again another time); a slow or full disk keeps it.
      fs.rmSync(metaFile(found.library.dir, call.videoId), { force: true });
      fs.rmSync(found.source, { force: true });
    }
    return passOn("the copy on disk could not be cut");
  }
  done();
  if (found.library) {
    const t = new Date(now());
    try {
      fs.utimesSync(metaFile(found.library.dir, call.videoId), t, t);
    } catch {
      // the copy stays, only its place in the queue is not refreshed
    }
  }
  const servedSeconds = Math.min(call.to, found.entry.duration) - call.from;
  recordStat(
    s.stateDir,
    {
      k: "hit",
      id: call.videoId,
      s: servedSeconds,
      ...(fresh ? { fresh: true } : {}),
      ...(found.library ? {} : { proxy: true }),
      ...(found.entry.fromPc ? { pc: true } : {}),
    },
    now(),
  );
  log("info", "youtube clip cut from a copy on disk", {
    videoId: call.videoId,
    at: call.from,
    seconds: Math.round(servedSeconds * 10) / 10,
    copy: found.library
      ? found.library.external
        ? "library (external drive)"
        : "library (Mac disk)"
      : "scene index proxy",
    ...(found.entry.fromPc ? { fromPc: true } : {}),
    fresh,
  });
  return { stdout: "", stderr: "" } as R;
}

/**
 * A video the PC holds (YT_PC_TIER) is asked back, and waited for while the PC's job is running (pcWaitMs); the copy
 * when it arrived in time, and how long the call waited either way.
 */
async function backFromPc<R>(
  call: SectionCall,
  s: WholeSettings,
  libs: Library[],
  deps: WholeDeps<R>,
): Promise<{ found?: Found; waitedMs: number }> {
  if (!s.on || !s.pcTier || !libs.length) return { waitedMs: 0 };
  const now = deps.now ?? Date.now;
  const held = pcMirrored(s, now()).get(call.videoId);
  if (!held || !servesCall(held, call).ok) return { waitedMs: 0 };
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const priority = deps.priority?.() ?? currentYtPriority();
  const running = pcAlive(s, now());
  // Not waited for when another process is already fetching the video (its copy comes anyway), nor, for a Short, when a
  // note sends the call to today's section download (the wait would only add to it). The ask is written either way.
  const pointless =
    lockHeld(s, call.videoId, now()) ||
    (priority === "short" && Boolean(readSkip(s, call.videoId, now())));
  const wait = pointless
    ? 0
    : pcWaitMs(
        s,
        priority === "background" && !deps.priority && callClass() !== "background"
          ? "long"
          : priority,
        running,
      );
  // Into the library a whole download would write to: the external drive when it can be written.
  askPc(s, call.videoId, libs[0]!.dir, priority, now());
  const asked = path.join(pcDir(s), "wanted", `${call.videoId}.json`);
  log("info", "youtube video asked back from the PC", {
    videoId: call.videoId,
    priority,
    pcRunning: running,
    waitSeconds: Math.round(wait / 1000),
  });
  const start = now();
  const arrived = (): Found | undefined => {
    // The drive check again each pass (kept ten minutes, a timed child when stale): never a stale answer about /Volumes.
    for (const library of deps.libraries ?? libraries(s)) {
      const entry = readEntry(library.dir, call.videoId);
      if (entry && servesCall(entry, call).ok)
        return { entry, source: path.join(library.dir, entry.file), library };
    }
    return undefined;
  };
  for (;;) {
    let got = arrived();
    // The PC clears an ask it will not answer (it does not hold the video any more, the Mac has no room, the folder is
    // not one it knows): the wait ends there. It clears an answered ask only after the record, so one more look.
    if (!got && !fs.existsSync(asked)) {
      got = arrived();
      if (!got) {
        if (wait > 0)
          log("info", "youtube video not sent back by the PC; fetched as before", {
            videoId: call.videoId,
            seconds: Math.round((now() - start) / 1000),
          });
        return { waitedMs: now() - start };
      }
    }
    if (got) {
      const waitedMs = now() - start;
      log("info", "youtube video back from the PC", {
        videoId: call.videoId,
        seconds: Math.round(waitedMs / 1000),
        external: got.library!.external,
      });
      pruneLibrary(s, got.library!, now(), call.videoId);
      return { found: got, waitedMs };
    }
    const left = wait - (now() - start);
    if (left <= 0) break;
    await sleep(Math.min(5_000, left));
  }
  if (wait > 0)
    log("info", "youtube video not back from the PC in time; fetched as before", {
      videoId: call.videoId,
      waitSeconds: Math.round(wait / 1000),
    });
  return { waitedMs: now() - start };
}

/**
 * One request for the whole video (or a wait for another process fetching it); undefined: keep today's section.
 * `waitedMs`: how long the call already waited for the PC (a Short's whole download gets that much less time).
 */
async function fetchWhole<R>(
  call: SectionCall,
  s: WholeSettings,
  libs: Library[],
  deps: WholeDeps<R>,
  waitedMs = 0,
): Promise<Found | undefined> {
  const now = deps.now ?? Date.now;
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const release = takeLock(s, call.videoId, now);
  if (!release) {
    // Another process (the factory or a scene-index turn) is fetching this video: its copy, not a second request.
    const until = now() + s.shareWaitMs;
    while (now() < until && lockHeld(s, call.videoId, now()))
      await sleep(5_000);
    return (await copiesOf(call.videoId, s, libs)).find(
      (c) => c.library && servesCall(c.entry, call).ok,
    );
  }
  try {
    // A copy that arrived since the call looked (the PC sending it back, another process's fetch): no request.
    const already = (await copiesOf(call.videoId, s, libs)).find(
      (c) => c.library && servesCall(c.entry, call).ok,
    );
    if (already) return already;
    // The first library with room for the longest allowed video above the floor: the external drive, else the Mac's disk.
    const need = s.minFreeBytes + headroomBytes(s);
    const free = (dir: string) => (deps.freeBytes ?? defaultFree)(dir);
    let library: Library | undefined;
    for (const l of libs) {
      if ((await free(l.dir)) >= need) {
        library = l;
        break;
      }
      if (pruneLibrary(s, l, now()).length && (await free(l.dir)) >= need) {
        library = l;
        break;
      }
    }
    if (!library) {
      log("info", "youtube whole download skipped: no library disk has room", {
        videoId: call.videoId,
      });
      return undefined;
    }
    return await fetchInto(call, s, library, deps, waitedMs);
  } finally {
    release();
  }
}

async function fetchInto<R>(
  call: SectionCall,
  s: WholeSettings,
  library: Library,
  deps: WholeDeps<R>,
  waitedMs = 0,
): Promise<Found | undefined> {
  const now = deps.now ?? Date.now;
  const dir = library.dir;
  const base = path.join(dir, `${call.videoId}.dl`);
  const clear = async () => {
    for (const name of await fsp.readdir(dir).catch(() => [] as string[]))
      if (name.startsWith(`${call.videoId}.dl.`))
        await fsp
          .rm(path.join(dir, name), { force: true })
          .catch(() => undefined);
  };
  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp
      .writeFile(path.join(dir, LIBRARY_MARK), "Pulse's YouTube footage library (src/lib/ytwhole.ts)\n", { flag: "wx" })
      .catch(() => undefined);
    await clear();
    let r: unknown;
    try {
      r = await deps.whole(
        wholeDownloadArgs(call, base, s),
        wholeTimeoutAfterWait(s, deps.priority?.() ?? currentYtPriority(), waitedMs),
      );
    } catch (err) {
      await clear();
      const final = failureIsFinal(err);
      // The guard holding calls back, or a bot check, says nothing about this video: no note, and the next call after
      // the pause tries it whole again. A timeout (too big for the time allowed) keeps sections for three days; anything
      // else (a refused stream) for six hours.
      if (!laneWideFailure(err))
        writeSkip(
          s,
          call.videoId,
          now() + ((err as { killed?: boolean } | undefined)?.killed ? 3 * DAY : 6 * HOUR),
          `whole download failed: ${errorMessage(err).split("\n")[0]!.slice(0, 120)}`,
        );
      log(
        "warn",
        final
          ? "youtube whole download failed"
          : "youtube whole download failed; the section is downloaded instead",
        {
          videoId: call.videoId,
          error: errorMessage(err).split("\n").pop()?.slice(0, 200),
        },
      );
      if (final) throw err;
      return undefined;
    }
    const names = await fsp.readdir(dir).catch(() => [] as string[]);
    const got = names.find(
      (n) =>
        n.startsWith(`${call.videoId}.dl.`) &&
        /\.(mp4|mkv|webm|mov)$/i.test(n) &&
        !/\.f\d+\./.test(n) &&
        !/\.temp\./.test(n) &&
        !/\.part$/.test(n),
    );
    if (!got) {
      // The match filter refused it inside the request: too long or live. Today's section download from now on.
      const said = String(
        (r as { stdout?: unknown } | undefined)?.stdout ?? "",
      );
      writeSkip(
        s,
        call.videoId,
        now() + 30 * DAY,
        /does not pass filter/i.test(said)
          ? `longer than ${Math.round(s.maxSeconds / 60)} minutes or live`
          : "the whole download left no file",
      );
      log(
        "info",
        "youtube whole download refused by its length or live filter; sections from now on",
        { videoId: call.videoId },
      );
      await clear();
      return undefined;
    }
    const info = readJson<{ formats?: Array<{ height?: number | null }> }>(
      `${base}.info.json`,
    );
    const heights = (info?.formats ?? [])
      .map((f) => Number(f.height ?? 0))
      .filter((h) => Number.isFinite(h) && h > 0);
    const sourceHeight = heights.length ? Math.max(...heights) : undefined;
    const file = `${call.videoId}${path.extname(got).toLowerCase()}`;
    const probe = await (deps.probe ?? defaultProbe)(path.join(dir, got));
    if (!probe.duration) throw new Error("the whole download has no length");
    await fsp.rename(path.join(dir, got), path.join(dir, file));
    const bytes = (await fsp.stat(path.join(dir, file))).size;
    const entry: WholeEntry = {
      videoId: call.videoId,
      file,
      height: probe.height,
      ...(sourceHeight ? { sourceHeight } : {}),
      duration: probe.duration,
      audio: probe.audio,
      bytes,
      at: new Date(now()).toISOString(),
    };
    await fsp.writeFile(metaFile(dir, call.videoId), JSON.stringify(entry));
    await clear();
    recordStat(
      s.stateDir,
      { k: "whole", id: call.videoId, got: probe.duration, bytes },
      now(),
    );
    log("info", "youtube whole video fetched into the library", {
      videoId: call.videoId,
      minutes: Math.round(probe.duration / 6) / 10,
      height: probe.height,
      mb: Math.round(bytes / 1024 ** 2),
      external: library.external,
    });
    pruneLibrary(s, library, now(), call.videoId);
    return { entry, source: path.join(dir, file), library };
  } catch (err) {
    if (failureIsFinal(err)) throw err;
    await clear();
    writeSkip(
      s,
      call.videoId,
      now() + 6 * HOUR,
      "the whole download could not be kept",
    );
    log(
      "warn",
      "youtube whole download could not be kept; the section is downloaded instead",
      {
        videoId: call.videoId,
        error: errorMessage(err).slice(0, 200),
      },
    );
    return undefined;
  }
}
