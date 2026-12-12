// Node-side render driver: bundles the Remotion project once per process,
// serves the episode's files over a loopback HTTP server, and renders the MP4
// plus a poster frame.

import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import {
  makeCancelSignal,
  openBrowser,
  renderMedia,
  renderStill,
  selectComposition,
} from "@remotion/renderer";
import type { ShortProps } from "./props.ts";
import { unloadLocalVision } from "../assets/localvision.ts";
import { errorMessage, log } from "../lib/util.ts";
import { PcTurnTimeout } from "../pcschedule.ts";
import { leaseStrict, loadOrch, NoOrchestrator } from "../lib/orch.ts";
import type { LongProps } from "./Long.tsx";
import { BEDS, MOOD_BEDS } from "./soundscape.ts";
import { pocketOf } from "./soundfx.ts";
import type { ThumbProps } from "./Brand.tsx";
import type { EngageProps } from "./Engage.tsx";
import type { CutdownProps } from "./Cutdown.tsx";
import type { GameplayShortProps } from "./GameplayShort.tsx";
import { sampleReviewFrame, validateReview } from "./gameplay-review.ts";
import type { CallbackShortProps } from "./CallbackShort.tsx";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG, FFPROBE } from "../lib/bin.ts";
import {
  bundleHash,
  chunkDirFor,
  chunkKey,
  concatList,
  countArgs,
  fileStamps,
  joinArgs,
  renderChunked,
  servedFiles,
} from "./chunked.ts";
import { masterEncoder, type RenderSpeed } from "./renderspeed.ts";

/**
 * A file name as a URL path: on Windows path.join writes backslashes, and inside a CSS url() a backslash
 * starts an escape ("\\a" is a newline), so "entry_2\\assets\\hero_0.jpg" loaded as "entry_2ssetshero_0.jpg"
 * and the graphic cards that use a background picture showed none (29-30 Oct 2026 renders).
 */
export const webPath = (file: string): string => file.replace(/\\/g, "/");

/**
 * A still's props with today's card opening (pure, SHORT_LAYOUTS): the chosen shape left out, so frame 0 carries the
 * headline card. A "footage" opening has no headline at frame 0 and a "lower" one fades in from nothing, so a still
 * of either would upload a title-less custom thumbnail. Props with no shape are returned as they are.
 */
export function cardStillProps<P extends { shape?: unknown }>(props: P): P {
  if (props.shape === undefined) return props;
  const { shape: _s, ...rest } = props;
  return rest as P;
}

/**
 * The cover still's props (pure, SHORT_FULL_COVER): the Short's own props with the whole headline back in place of the
 * opening words, the caption left out and today's card opening whatever the layout test chose (cardStillProps), so
 * frame 0 reads as a complete title on a profile grid.
 */
export function coverStillProps<P extends { openingWords?: string; coverStill?: boolean; shape?: unknown }>(props: P): P {
  const { openingWords: _w, ...rest } = cardStillProps(props);
  return { ...rest, coverStill: true } as P;
}

/**
 * Whether Chrome draws pages in software while still compositing on the GPU (pure). Off by default, so pages
 * rasterise on the GPU everywhere; REMOTION_GPU_RASTER=false is the way back to software. On the Mac mini
 * (1 Nov 2026 rehearsal) Chrome's Metal rasteriser, Skia Graphite, aborted the GPU process ~10 minutes into
 * long renders, and software raster was the workaround (a 34-minute documentary took ~80 minutes). The cause
 * was a rounded clip under a scale of exactly 0, now kept off zero (safetransform.ts): the same documentary
 * then rendered with no abort in 36 minutes. Remotion exposes no flag for this, so software mode uses the
 * variable its own Lambda renders read, which only adds Chrome's --disable-gpu-rasterization (and changes one
 * error text).
 */
export function gpuRasterOff(env: Record<string, string | undefined>): boolean {
  return env.REMOTION_GPU_RASTER?.toLowerCase() === "false";
}
if (gpuRasterOff(process.env))
  process.env.__RESERVED_IS_INSIDE_REMOTION_LAMBDA = "true";

const here = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = path.join(here, "index.ts");
const PUBLIC_DIR = path.join(here, "..", "..", "public");

/**
 * The Epidemic Sound beds (src/assets/epidemic_beds.json, chosen by src/tools/sfxlab/pickepidemic.py) that
 * this bundle carries: they live outside git, so a machine or a bundle without them simply goes without.
 */
function extraBeds(serveUrl: string): NonNullable<LongProps["extraBeds"]> {
  try {
    const list = JSON.parse(
      fs.readFileSync(
        path.join(here, "..", "assets", "epidemic_beds.json"),
        "utf8",
      ),
    ) as { beds: Array<{ file: string; key: "D" | "E"; mood: string }> };
    return list.beds
      .filter((b) => fs.existsSync(path.join(serveUrl, "public", b.file)))
      .map(({ file, key, mood }) => ({ file, key, mood }));
  } catch {
    return [];
  }
}

/**
 * The music beds whose pocketed copy (public/music/pocket, data/smoke/pocketbeds.mts) this bundle carries: a
 * bed without one plays plain, as before, so a machine without the copies simply goes without the dip.
 */
function pocketBeds(serveUrl: string): string[] {
  const all = [
    ...BEDS.map((b) => b.file),
    ...Object.values(MOOD_BEDS)
      .flat()
      .map((b) => b.file),
  ];
  return all.filter((b) =>
    fs.existsSync(path.join(serveUrl, "public", pocketOf(b))),
  );
}

/** True while a bundle folder still holds its page and every music bed that public/ has. */
export function bundleIntact(dir: string, publicDir = PUBLIC_DIR): boolean {
  if (!fs.existsSync(path.join(dir, "index.html"))) return false;
  const beds = [
    ...BEDS.map((b) => b.file),
    ...Object.values(MOOD_BEDS)
      .flat()
      .map((b) => b.file),
  ];
  // 20 Nov 2026: a bundle on the Mac kept every bed but lost 3 of the 11 sound effects (land-D, swell-D), and a
  // render failed on a 404 for one of them. Every sound effect public/ has must be there too.
  const sfx = listFiles(path.join(publicDir, "sfx")).map((f) =>
    path.join("sfx", f),
  );
  return [...beds, ...sfx].every(
    (b) =>
      !fs.existsSync(path.join(publicDir, b)) ||
      fs.existsSync(path.join(dir, "public", b)),
  );
}

/** Every file under a folder, as paths relative to it; none when the folder is missing. */
function listFiles(root: string, sub = ""): string[] {
  let names: fs.Dirent[];
  try {
    names = fs.readdirSync(path.join(root, sub), { withFileTypes: true });
  } catch {
    return [];
  }
  return names.flatMap((d) =>
    d.isDirectory()
      ? listFiles(root, path.join(sub, d.name))
      : d.isFile()
        ? [path.join(sub, d.name)]
        : [],
  );
}

/**
 * Marks every file in a bundle as just opened, keeping each one's modified time. 5 Dec 2026: macOS clears
 * files in its temp folder that nobody has opened for 3 days, every night at 03:35. Bundle copies keep the
 * source file's last-opened date (1 Nov for the sound effects), so the cleaner removed sting-D.mp3 from a
 * live bundle mid-render and a long video failed on a 404 (the 20 Nov land-D and swell-D losses too).
 * Returns how many files were marked.
 */
export function freshenBundle(dir: string, now = new Date()): number {
  let n = 0;
  for (const rel of listFiles(dir)) {
    const p = path.join(dir, rel);
    try {
      fs.utimesSync(p, now, fs.statSync(p).mtime);
      n++;
    } catch {
      /* a file that can't be marked is left as it is */
    }
  }
  return n;
}

function touchDir(dir: string): void {
  try {
    const now = new Date();
    fs.utimesSync(dir, now, now);
  } catch {
    /* a folder that can't be touched is still usable */
  }
}

let bundlePromise: Promise<string> | undefined;
let bundleDir: string | undefined;
export function getBundle(): Promise<string> {
  // A bundle swept away from the temp folder is rebuilt rather than rendered from a missing folder.
  // A bundle that lost files is rebuilt too: on 15 Nov 2026 a half-removed temp bundle kept 1 of 4
  // music beds, so every Short given another bed failed to render.
  if (bundleDir && !bundleIntact(bundleDir))
    bundlePromise = bundleDir = undefined;
  // Touch the folder so other processes' age-based temp sweeps see it as in use, and its files so the
  // system's own temp cleaner does too.
  if (bundleDir) {
    touchDir(bundleDir);
    freshenBundle(bundleDir);
  }
  // The Mac worker keeps one bundle per commit beside the code: a fresh process per job would rebuild it each time.
  const kept = process.env.REMOTION_BUNDLE_DIR;
  if (kept && bundleIntact(kept)) {
    // Already freshened above when this process built it.
    if (path.resolve(kept) !== (bundleDir && path.resolve(bundleDir))) freshenBundle(kept);
    return Promise.resolve(kept);
  }
  bundlePromise ??= bundle({
    entryPoint: ENTRY,
    publicDir: PUBLIC_DIR,
    onProgress: () => undefined,
    ...(kept ? { outDir: kept } : {}),
  }).then((dir) => {
    freshenBundle(dir);
    return (bundleDir = dir);
  });
  return bundlePromise;
}

/**
 * Deletes the renderer's leftovers in the system temp folder (a webpack bundle per process start, an
 * assets folder per render) older than `hours`, never this process's own bundle. Nothing removed them:
 * 192 folders, 7.7 GB by 23 Oct 2026. Returns the gigabytes freed.
 */
export async function sweepRenderTemp(hours = 6): Promise<number> {
  const tmp = os.tmpdir();
  const cutoff = Date.now() - hours * 3_600_000;
  const keep = bundleDir ? path.resolve(bundleDir) : undefined;
  let freed = 0;
  for (const name of await fsp.readdir(tmp).catch(() => [] as string[])) {
    if (!/^(remotion-|react-motion-render)/.test(name)) continue;
    const dir = path.join(tmp, name);
    if (keep && (keep === dir || keep.startsWith(dir + path.sep))) continue;
    const st = await fsp.stat(dir).catch(() => undefined);
    if (!st?.isDirectory() || st.mtimeMs > cutoff) continue;
    freed += await dirBytes(dir);
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  return freed / 1024 ** 3;
}

async function dirBytes(dir: string): Promise<number> {
  let n = 0;
  for (const e of await fsp
    .readdir(dir, { withFileTypes: true })
    .catch(() => [])) {
    const p = path.join(dir, e.name);
    n += e.isDirectory()
      ? await dirBytes(p)
      : ((await fsp.stat(p).catch(() => undefined))?.size ?? 0);
  }
  return n;
}

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
};

/**
 * Memory for a render. The local vision model stays loaded for 15 minutes after a frame check and
 * holds gigabytes; with it resident Remotion sized its frame cache from the little memory left and
 * evicted frames before they were used ("No frame found at position"). The model is unloaded first
 * and the cache gets a floor.
 */
/**
 * A good neighbour on a shared machine: while another program holds most of the memory (After Effects
 * held 9 GB on 22 Oct 2026 and long renders kept failing), a render waits for room, checking every 30 s,
 * then starts anyway after RENDER_WAIT_MINUTES (default 20) so no slot is missed. The bar is
 * RENDER_MIN_FREE_GB (default 6).
 */
export async function waitForHeadroom(
  freemem: () => number = os.freemem,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((r) => setTimeout(r, ms)),
  now: () => number = Date.now,
): Promise<number> {
  const GB = 1024 ** 3;
  const need = Number(process.env.RENDER_MIN_FREE_GB || 6) * GB;
  const until = now() + Number(process.env.RENDER_WAIT_MINUTES || 20) * 60_000;
  const started = now();
  let told = false;
  while (freemem() < need && now() < until) {
    if (!told) {
      log("info", "render waiting for memory", {
        freeGB: Math.round((freemem() / GB) * 10) / 10,
        needGB: need / GB,
      });
      told = true;
    }
    await sleep(30_000);
  }
  return now() - started;
}

/**
 * Martin's PC runs Orryy's After Effects renders, the explainer and other projects too. A render here holds
 * all 8 cores and 3-12 GB for 10-40 min, so it takes a turn from the PC orchestrator (C:\Claude\orchestrator)
 * first, then holds the PC until it's done. Inside the window before one of its slots (src/pcschedule.ts) it
 * goes ahead of everything, and starts regardless at the last moment that still makes the slot; outside one it
 * waits behind Orryy's renders, for up to 3 hours. Without the orchestrator it's a no-op. A long render waits
 * only `yieldAfter` minutes, then hands back (PcTurnTimeout) rather than take a Short's coming slot.
 */
async function withPcTurn<T>(
  job: string,
  fn: (granted: boolean) => Promise<T>,
  yieldAfter?: number,
): Promise<T> {
  let release = () => {};
  let granted = false;
  try {
    const orch = await loadOrch();
    release = await leaseStrict(orch, "heavy", {
      job,
      project: "pulse",
      priority: 60,
      kind: `pulse:${job.split(" ")[0]}`,
      ram: 6,
      maxWait: yieldAfter ?? 180,
      onWait: (why: string) =>
        log("info", "render waiting for the PC", { why }),
    });
    granted = true;
  } catch (e) {
    // The Mac: no PC to share, so no turn to take (its other jobs wait behind renders in ~/orch/macrun.sh).
    if (e instanceof NoOrchestrator) return fn(false);
    if (yieldAfter !== undefined && String(e).includes("orchestrator:"))
      throw new PcTurnTimeout(
        `${job}: no turn within ${Math.round(yieldAfter)} min`,
      );
    log(
      "warn",
      "PC orchestrator unavailable or wait ran out; rendering anyway",
      {
        error: String(e),
      },
    );
  }
  try {
    return await fn(granted);
  } finally {
    release();
  }
}

/**
 * A render whose browser page crashed is drawn again, whole, in REMOTION_BROWSER_FALLBACK (another Chrome). 4 Dec 2026:
 * Chrome 157 aborts inside V8 (JSObject::MigrateToMap) on some videos, on every try: one lost on 1 Dec, the co-op
 * ranking 13 minutes into its render. Remotion's own build draws limited-range frames, a stock Chrome full-range ones;
 * bt709 makes both masters the same range.
 */
export async function withSpareBrowser(
  first: () => Promise<void>,
  again: (spare: { browserExecutable: string; colorSpace: "bt709" }) => Promise<void>,
  o: { job: string; using?: string | null; fallback?: string },
): Promise<void> {
  try {
    await first();
  } catch (err) {
    const spare = o.fallback ?? process.env.REMOTION_BROWSER_FALLBACK?.trim();
    if (!spare || spare === o.using || !/page crashed/i.test(errorMessage(err)) || !fs.existsSync(spare)) throw err;
    log("warn", "the render's browser crashed; drawing it again in the spare browser", { job: o.job });
    await again({ browserExecutable: spare, colorSpace: "bt709" });
  }
}

/** renderMedia inside a PC turn; the frame cache is sized from the memory free once the turn starts. */
export async function renderWithTurn(
  job: string,
  options: Omit<
    Parameters<typeof renderMedia>[0],
    "offthreadVideoCacheSizeInBytes"
  >,
  yieldAfter?: number,
  chunks?: ChunkSetup,
): Promise<void> {
  await withPcTurn(
    job,
    async (granted) => {
      rendersActive++;
      try {
        const all = { ...(await renderMemory(granted)), ...options };
        await withSpareBrowser(
          () => (chunks ? renderMediaChunked(all, chunks) : renderMediaWatched(all)),
          (spare) => renderMediaWatched({ ...all, ...spare }),
          { job, using: all.browserExecutable },
        );
      } finally {
        rendersActive--;
      }
    },
    yieldAfter,
  );
}

/** RENDER_CHUNKED: how a render is split, and what its fingerprint must cover beyond the render options. */
export interface ChunkSetup {
  seconds: number;
  keep: boolean;
  /** The loopback server's address, taken out of the props before they are fingerprinted. */
  filesUrl: string;
  /** The folder the props' files are served from: their sizes and times join the fingerprint. */
  episodeDir: string;
}

/** The chunk setup for a render, or undefined when chunking is off for this kind of video. */
export function chunkSetupFor(
  speed: RenderSpeed | undefined,
  kind: "long" | "short",
  filesUrl: string,
  episodeDir: string,
): ChunkSetup | undefined {
  if (!speed || !(kind === "long" ? speed.chunkedLong : speed.chunkedShorts))
    return undefined;
  return {
    seconds: speed.chunkSeconds,
    keep: speed.keepChunks,
    filesUrl,
    episodeDir,
  };
}

/**
 * A render drawn as resumable chunks (src/render/chunked.ts): picture-only chunks through the same freeze-guarded
 * renderMedia, the sound once for the whole range, then a stream-copy join into the requested output.
 */
async function renderMediaChunked(
  options: Parameters<typeof renderMedia>[0],
  setup: ChunkSetup,
): Promise<void> {
  const { composition, serveUrl, outputLocation } = options;
  if (!outputLocation) throw new Error("chunked render needs an output file");
  const fr = options.frameRange;
  const range: [number, number] = Array.isArray(fr)
    ? [
        fr[0] as number,
        (fr[1] as number | null) ?? composition.durationInFrames - 1,
      ]
    : typeof fr === "number"
      ? [fr, fr]
      : [0, composition.durationInFrames - 1];
  const propsJson = JSON.stringify(options.inputProps ?? {});
  const key = chunkKey({
    composition: [
      composition.id,
      composition.width,
      composition.height,
      composition.fps,
      composition.durationInFrames,
    ],
    props: propsJson.split(setup.filesUrl).join("@files"),
    files: fileStamps(setup.episodeDir, servedFiles(propsJson, setup.filesUrl)),
    bundle: bundleHash(serveUrl),
    codec: options.codec,
    crf: options.crf,
    pixelFormat: options.pixelFormat,
    x264Preset: options.x264Preset,
    hw: options.hardwareAcceleration,
    videoBitrate: options.videoBitrate,
    audio: [options.audioCodec, options.audioBitrate],
    gl: options.chromiumOptions?.gl,
    jpegQuality: options.jpegQuality,
  });
  const chunkFrames = Math.max(1, Math.round(setup.seconds * composition.fps));
  const report = options.onProgress;
  const {
    onProgress: _p,
    audioCodec: _a,
    audioBitrate: _b,
    ...videoOptions
  } = options;
  const result = await renderChunked(
    {
      dir: chunkDirFor(outputLocation),
      key,
      range,
      chunkFrames,
      outFile: outputLocation,
      keepChunks: setup.keep,
      onProgress: (share) =>
        report?.({ progress: share } as Parameters<
          NonNullable<typeof report>
        >[0]),
    },
    {
      renderVideo: (from, to, file, onShare) =>
        renderMediaWatched({
          ...videoOptions,
          muted: true,
          frameRange: [from, to],
          outputLocation: file,
          onProgress: (p) => onShare(p.progress),
        }),
      renderAudio: (file) =>
        renderMediaWatched({
          composition,
          serveUrl,
          inputProps: options.inputProps,
          codec: "aac",
          audioBitrate: options.audioBitrate ?? "192k",
          outputLocation: file,
          frameRange: range,
          concurrency: options.concurrency,
          browserExecutable: options.browserExecutable,
          chromiumOptions: options.chromiumOptions,
          timeoutInMilliseconds: options.timeoutInMilliseconds,
          offthreadVideoCacheSizeInBytes:
            options.offthreadVideoCacheSizeInBytes,
        }),
      countFrames: async (file) => {
        const { stdout } = await execFileP(FFPROBE, countArgs(file), {
          timeout: 120_000,
        });
        return Number(stdout.trim()) || 0;
      },
      join: async (files, audio, out) => {
        const list = `${out}.list.txt`;
        await fsp.writeFile(list, concatList(files));
        try {
          await execFileP(FFMPEG, joinArgs(list, audio, out), {
            timeout: 30 * 60_000,
          });
        } finally {
          await fsp.rm(list, { force: true });
        }
      },
      log: (msg, extra) => log("info", msg, extra ?? {}),
    },
  );
  log("info", "chunked render joined", {
    out: path.basename(outputLocation),
    ...result,
  });
}

const execFileP = promisify(execFile);

/** Renders drawing frames right now (the wait for a PC turn does not count): the lane watchdog never acts during one. */
let rendersActive = 0;
export const activeRenders = (): number => rendersActive;
/** A render running elsewhere (the Mac) counts too: the lane watchdog must not act on a step waiting for one. */
export async function countAsRender<T>(fn: () => Promise<T>): Promise<T> {
  rendersActive++;
  try {
    return await fn();
  } finally {
    rendersActive--;
  }
}

/** Minutes without a new frame before a render counts as frozen (before the first frame, and after it). */
export const STALL_MINUTES = { first: 15, between: 10 };

/** Whether a render whose last frame (or start) was at `since` has frozen by `now`. */
export function renderStalled(
  now: number,
  since: number,
  framesSeen: boolean,
): boolean {
  const limit = framesSeen ? STALL_MINUTES.between : STALL_MINUTES.first;
  return now - since > limit * 60_000;
}

/** Thread wait states of the renderer's processes, e.g. "Suspended=180 UserRequest=12" (Windows only). */
async function threadStates(): Promise<string> {
  if (process.platform !== "win32") return "";
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { stdout } = await promisify(execFile)(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      'Get-Process chrome-headless-shell,remotion,ffmpeg -ErrorAction SilentlyContinue | ForEach-Object { $_.Threads } | ForEach-Object { if ($_.ThreadState -eq "Wait") { [string]$_.WaitReason } else { [string]$_.ThreadState } } | Group-Object | ForEach-Object { "$($_.Name)=$($_.Count)" }',
    ],
    { timeout: 20_000 },
  );
  return stdout.trim().split(/\r?\n/).join(" ");
}

/**
 * renderMedia with a freeze guard. 30 Oct 2026: the Vice City documentary's render stopped at about a fifth
 * of the way with Chrome, the decoder and ffmpeg all at zero CPU and no error; Remotion's per-frame timeout
 * never fired and the episode sat for 85 minutes. Now the render is cancelled when no frame arrives for
 * STALL_MINUTES, and the error lets the pipeline's normal retry start it again.
 */
async function renderMediaWatched(
  options: Parameters<typeof renderMedia>[0],
): Promise<void> {
  const { cancelSignal, cancel } = makeCancelSignal();
  let since = Date.now();
  let frames = -1;
  let stalled = false;
  const timer = setInterval(() => {
    if (!renderStalled(Date.now(), since, frames > 0)) return;
    stalled = true;
    clearInterval(timer);
    // Whether something outside froze it (a "sleep mode" optimiser suspends programs): the renderer's
    // threads' wait states, logged before the cancel tears them down.
    void threadStates()
      .then((states) => log("warn", "render frozen", { frames, states }))
      .catch(() => undefined)
      .finally(() => cancel());
  }, 30_000);
  const report = options.onProgress;
  try {
    await renderMedia({
      ...options,
      cancelSignal,
      onProgress: (p) => {
        if (p.renderedFrames !== frames) {
          frames = p.renderedFrames;
          since = Date.now();
        }
        report?.(p);
      },
    });
  } catch (err) {
    if (stalled) {
      const minutes = frames > 0 ? STALL_MINUTES.between : STALL_MINUTES.first;
      throw new Error(
        `render froze: no new frame for ${minutes} min after frame ${Math.max(0, frames)}`,
      );
    }
    throw err;
  } finally {
    clearInterval(timer);
  }
}

async function renderMemory(turnGranted = false): Promise<{
  offthreadVideoCacheSizeInBytes: number;
}> {
  await unloadLocalVision();
  // The orchestrator already weighed memory when it gave the turn (and lets a slot's render through
  // regardless), so waiting again here only made slots late (28 Oct: 20 min on a breaking Short). On a
  // Mac the factory has the machine to itself, and os.freemem() leaves out the memory macOS keeps as
  // cache, so it would read "short" before every render.
  if (!turnGranted && process.platform !== "darwin") await waitForHeadroom();
  const GB = 1024 ** 3;
  // The old 6 GB ceiling sat below Remotion's own default (half the free memory) and a long video
  // drawing on ~100 clips and their blurred plates evicted frames mid-render ("No frame found at
  // position"), three attempts running. Now 60% of free memory, between 3 and 12 GB.
  return {
    offthreadVideoCacheSizeInBytes: Math.round(
      Math.min(12 * GB, Math.max(3 * GB, os.freemem() * 0.6)),
    ),
  };
}

/** A single inclusive byte interval. Unknown units and multipart requests use the full file. */
function mediaRange(value:string|undefined, size:number) {
  const range = /^bytes=(\d*)-(\d*)$/i.exec(value?.trim() ?? "");
  if (!range || (!range[1] && !range[2])) return undefined;
  const first=range[1] ? Number(range[1]) : Math.max(0,size-Number(range[2]));
  const last=range[1] && range[2] ? Math.min(size-1, Number(range[2])) : size-1;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first>=size || first>last)
    return null;
  return {start:first,end:last};
}

/** Read-only loopback file server rooted at one directory. Video seeks do
 * not need to transfer or decode the full recording. */
export async function serveDir(
  root: string,
): Promise<{ url: string; close: () => Promise<void> }> {
  const base = await fsp.realpath(root);
  const inside = (name:string) => {
    const rel=path.relative(base,name);
    return !!rel && rel!==".." && !rel.startsWith(".."+path.sep) && !path.isAbsolute(rel);
  };
  const server = http.createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin","*");
    if (req.method!=="GET" && req.method!=="HEAD") {
      res.writeHead(405,{Allow:"GET, HEAD"}).end();
      return;
    }
    try {
      const rel=decodeURIComponent((req.url ?? "/").split("?")[0]!).replace(/^\/+/,"");
      const target=path.resolve(base,rel);
      if (!inside(target)) {
        res.writeHead(404).end();
        return;
      }
      const file=await fsp.realpath(target);
      if (!inside(file)) {
        res.writeHead(404).end();
        return;
      }
      const stat=await fsp.stat(file);
      if (!stat.isFile()) {
        res.writeHead(404).end();
        return;
      }
      const {size}=stat;
      const range=mediaRange(req.headers.range,size);
      res.setHeader("accept-ranges","bytes");
      res.setHeader("access-control-expose-headers","Accept-Ranges, Content-Range");
      if (range===null) {
        res.writeHead(416,{"content-range":"bytes */"+size}).end();
        return;
      }
      if(range) res.setHeader("content-range", "bytes "+range.start+"-"+range.end+"/"+size);
      res.writeHead(range?206:200,{
        "content-type":MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "content-length":range ? range.end-range.start+1 : size,
      });
      if (req.method==="HEAD" || !size || res.destroyed) {
        res.end();
        return;
      }
      const stream=fs.createReadStream(file,range);
      res.once("close",()=>stream.destroy());
      stream.once("error",()=>res.destroy());
      stream.pipe(res);
    } catch (error) {
      if (res.headersSent) res.destroy();
      else res.writeHead(error instanceof URIError ? 400 : 404).end();
    }
  });
  await new Promise<void>((resolve,reject)=>{
    server.once("error",reject);
    server.listen(0,"127.0.0.1",()=>{
      server.off("error",reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: "http://127.0.0.1:"+port,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

export interface RenderInput {
  episodeDir: string;
  props: Omit<
    ShortProps,
    | "audioSrc"
    | "images"
    | "clips"
    | "logoSrc"
    | "musicSrc"
    | "quotes"
    | "gameBed"
    | "people"
    | "mentions"
  > & {
    audioFile: string | null;
    /** MENTION_*: the scheduled mention insets, each picture's src relative to the episode folder. */
    mentionFiles?: import("./mentions.ts").MentionSlot[];
    /** PEOPLE_INSETS: the people's face photos, relative to the episode folder, with when each name is said. */
    peopleFiles?: Array<{
      name: string;
      file: string;
      credit: string;
      at: number;
    }>;
    /** CHARACTER_QUOTES: the quotes' clips, relative to the episode folder. */
    quoteFiles?: Array<
      Omit<import("./props.ts").ShortQuote, "src"> & { file: string }
    >;
    /** GAME_AUDIO_BED: the footage's own sound, mixed (src/assets/gameaudio.ts), relative to the episode folder. */
    gameBedFile?: Omit<import("./gamebed.ts").GameBed, "src"> & {
      file: string;
    };
    imageFiles: Array<{
      file: string;
      kind: string;
      aspect: number;
      blurFile?: string;
      fillFile?: string;
      upFile?: string;
      beatIndex?: number;
      credit?: string;
      focusX?: number;
      noCollage?: boolean;
      /** mesh: PARALLAX_DEEP's 3D photo maps, only when the switch is on. */
      layers?: {
        bg: string;
        mid: string;
        fg: string;
        mesh?: import("./parallax.ts").Mesh;
      };
    }>;
    clipFiles: Array<{
      file: string;
      durationSeconds: number;
      blurFile?: string;
      beatIndex?: number;
      role?: "hook";
      motion?: number;
      luma?: number;
      stock?: boolean;
      credit?: string;
      crop?: import("./smartcrop.ts").ClipCrop;
    }>;
    musicFile: string | null;
    /** The new-look opening's cut-out of the hero art, relative to the episode folder. */
    heroCutFile?: { fg: string; x?: number };
  };
  outFile: string;
  posterFile: string;
  /** The new-look Shorts' custom thumbnail: frame 0, the opening poster, as its own image. */
  thumbFile?: string;
  /**
   * SHORT_FULL_COVER: the cover still, frame 0 with the whole headline and no caption (src/social/cover.ts). When set, the
   * thumbnail above is that same picture, since frame 0 itself may carry only the opening words and a caption fragment.
   */
  coverFile?: string;
  concurrency: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
  onProgress?: (p: number) => void;
  /** Render speed and resume settings (cfg.renderSpeed); the old single-pass x264 render when absent. */
  speed?: RenderSpeed;
}

/** Every render-speed setting off: the single-pass x264 render as before. */
const NO_SPEED: RenderSpeed = {
  chunkedLong: false,
  chunkedShorts: false,
  chunkSeconds: 60,
  keepChunks: false,
  hwMaster: false,
  hwBitrate: "16M",
};

export interface LongRenderInput {
  /** Render speed and resume settings (cfg.renderSpeed); the old single-pass x264 render when absent. */
  speed?: RenderSpeed;
  episodeDir: string;
  props: Omit<
    LongProps,
    | "audioSrc"
    | "images"
    | "clips"
    | "logoSrc"
    | "musicSrc"
    | "next"
    | "voiceFx"
    | "pocketBeds"
    | "quotes"
    | "mentions"
    | "blender"
  > & {
    audioFile: string | null;
    /** BLENDER_SCENES: the 3D clips (src/render/blender.ts), each file relative to the episode folder. */
    blenderFiles?: import("./blender.ts").BlenderClip[];
    /** MENTION_*: the mention insets on their words, each picture's src relative to the episode folder. */
    mentionFiles?: import("./mentions.ts").MentionInset[];
    /** The narration's texture slices (src/render/voicefx.ts makeVoiceFx), relative to the episode folder. */
    voiceFxFiles?: Array<{
      kind: "phone" | "reverb";
      from: number;
      to: number;
      file: string;
    }>;
    /** A documentary's end card: the next documentary and its thumbnail file (null: a card with no next; absent: no card). */
    next?: { title: string; thumbFile: string | null } | null;
    imageFiles: Array<{
      file: string;
      kind: string;
      aspect: number;
      beatIndex?: number;
      credit?: string;
      moment?: number;
      label?: string;
      fillFile?: string;
      upFile?: string;
      layers?: {
        bg: string;
        mid: string;
        fg: string;
        mesh?: import("./parallax.ts").Mesh;
      };
    }>;
    clipFiles: Array<{
      file: string;
      durationSeconds: number;
      beatIndex?: number;
      role?: "hook";
      moment?: number;
      credit?: string;
      audio?: boolean;
      label?: string;
    }>;
    musicFile: string | null;
    /** CHARACTER_QUOTES: the quotes' clips, relative to the episode folder. */
    quoteFiles?: Array<
      Omit<import("./props.ts").ShortQuote, "src"> & { file: string }
    >;
  };
  outFile: string;
  posterFile: string;
  thumbFile: string;
  thumb: ThumbInput;
  /** Extra designs for YouTube's Test & compare, each rendered beside the main thumbnail. */
  thumbVariants?: Array<{ file: string; thumb: ThumbInput }>;
  concurrency: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
  onProgress?: (p: number) => void;
  /** Only these frames (a preview excerpt); the whole video when absent. */
  frameRange?: [number, number];
  /** How long the PC turn may wait before it is handed back (PcTurnTimeout); 3 hours, then render anyway, when absent. */
  turnWaitMinutes?: number;
  /** Who makes the thumbnails; here, through renderLongThumbs, when absent (the Mac worker: MAC_STILLS). */
  thumbRenderer?: (input: LongThumbsInput) => Promise<void>;
}

export interface LongThumbsInput {
  episodeDir: string;
  thumbs: Array<{ file: string; thumb: ThumbInput }>;
  gl?: LongRenderInput["gl"];
  browserExecutable?: string;
}

type ThumbInput = Omit<
  ThumbProps,
  "imageSrc" | "image2Src" | "fgSrc" | "pictureSrcs" | "logoSrc" | "logo2Src"
> & {
  imageFile: string | null;
  image2File?: string | null;
  fgFile?: string | null; // depth: the art's foreground layer
  pictureFiles?: string[]; // motif: pictures for its panels and screens
  logoFile?: string | null; // vsplit: the old game's logo
  logo2File?: string | null; // vsplit: the new game's logo
};

/** The long composition's props with every episode file as a URL on the loopback server. */
export function longProps(
  filesUrl: string,
  serveUrl: string,
  p: LongRenderInput["props"],
): LongProps {
  const {
    audioFile,
    imageFiles,
    clipFiles,
    musicFile,
    next,
    voiceFxFiles,
    quoteFiles,
    mentionFiles,
    blenderFiles,
    ...rest
  } = p;
  return {
    ...rest,
    // MAP_PINS: each game map's picture, staged in the episode's folder (src/assets/gamemaps.ts), as a URL.
    ...(rest.moments ? { moments: gameMapUrls(rest.moments, filesUrl) } : {}),
    ...(blenderFiles?.length
      ? {
          blender: blenderFiles.map(({ file, ...c }) => ({
            ...c,
            src: `${filesUrl}/${webPath(file)}`,
          })),
        }
      : {}),
    ...(mentionFiles?.length
      ? { mentions: mentionUrls(mentionFiles, filesUrl) }
      : {}),
    ...(quoteFiles?.length
      ? {
          quotes: quoteFiles.map(({ file, ...q }) => ({
            ...q,
            src: `${filesUrl}/${webPath(file)}`,
          })),
        }
      : {}),
    // The narration's texture slices (src/render/voicefx.ts), made in the episode's folder before the render.
    ...(voiceFxFiles?.length
      ? {
          voiceFx: voiceFxFiles.map((v) => ({
            kind: v.kind,
            from: v.from,
            to: v.to,
            src: `${filesUrl}/${webPath(v.file)}`,
          })),
        }
      : {}),
    pocketBeds: pocketBeds(serveUrl),
    // The end card's thumbnail: a copy of the next documentary's thumb inside this episode's folder.
    ...(next === undefined
      ? {}
      : {
          next: next && {
            title: next.title,
            thumbSrc: next.thumbFile
              ? `${filesUrl}/${webPath(next.thumbFile)}`
              : null,
          },
        }),
    audioSrc: audioFile ? `${filesUrl}/${webPath(audioFile)}` : null,
    images: imageFiles.map((i) => ({
      src: `${filesUrl}/${webPath(i.upFile ?? i.file)}`,
      ...(i.upFile ? { origSrc: `${filesUrl}/${webPath(i.file)}` } : {}),
      ...(i.fillFile ? { fillSrc: `${filesUrl}/${webPath(i.fillFile)}` } : {}),
      kind: i.kind,
      aspect: i.aspect,
      beatIndex: i.beatIndex,
      credit: i.credit,
      moment: i.moment,
      label: i.label,
      layers: i.layers
        ? {
            bg: `${filesUrl}/${webPath(i.layers.bg)}`,
            mid: `${filesUrl}/${webPath(i.layers.mid)}`,
            fg: `${filesUrl}/${webPath(i.layers.fg)}`,
            // The 3D photo maps, when the orbit or the pop-out may use this still (src/render/orbit.ts).
            ...(i.layers.mesh
              ? {
                  mesh: {
                    depth: `${filesUrl}/${webPath(i.layers.mesh.depth)}`,
                    far: `${filesUrl}/${webPath(i.layers.mesh.far)}`,
                    farDepth: `${filesUrl}/${webPath(i.layers.mesh.farDepth)}`,
                    pivot: i.layers.mesh.pivot,
                    grid: i.layers.mesh.grid,
                  },
                }
              : {}),
          }
        : undefined,
    })),
    clips: clipFiles.map((c) => ({
      src: `${filesUrl}/${webPath(c.file)}`,
      durationSeconds: c.durationSeconds,
      beatIndex: c.beatIndex,
      role: c.role,
      moment: c.moment,
      credit: c.credit,
      audio: c.audio,
      label: c.label,
    })),
    logoSrc: "logo.png",
    musicSrc: musicFile,
    // The Epidemic beds this bundle carries, then any the pipeline adds (ACE_BEDS, src/render/acebeds.ts) that it carries.
    extraBeds: [
      ...extraBeds(serveUrl),
      ...(p.extraBeds ?? []).filter((b) =>
        fs.existsSync(path.join(serveUrl, "public", b.file)),
      ),
    ],
  };
}

/** MAP_PINS: a game map graphic's episode-relative picture as a URL on the loopback server (src). */
export function gameMapUrls<M extends { graphic: { gameMap?: { file?: string; src?: string } } }>(
  moments: M[][],
  filesUrl: string,
): M[][] {
  return moments.map((ms) =>
    ms.map((m) =>
      m.graphic.gameMap?.file
        ? { ...m, graphic: { ...m.graphic, gameMap: { ...m.graphic.gameMap, src: `${filesUrl}/${webPath(m.graphic.gameMap.file)}` } } }
        : m,
    ),
  );
}

export interface LongStillsInput {
  episodeDir: string;
  props: LongRenderInput["props"];
  /** The frames wanted and where each JPEG goes. */
  stills: Array<{ frame: number; file: string }>;
  /** Output width as a share of 1920 (0.28 gives the 540 px the frame checks use). */
  scale?: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
}

/**
 * Single frames of the long composition, from the same bundle and props as the full render, through one
 * browser: the graphics check looks at every graphic this way before the render (src/qa/graphicscheck.ts),
 * seconds a frame instead of an hour a pass. No PC turn is taken: one headless Chrome drawing one frame at
 * a time is far lighter than a render.
 */
export async function renderLongStills(input: LongStillsInput): Promise<void> {
  if (!input.stills.length) return;
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  const browserExecutable = input.browserExecutable || undefined;
  const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
  const browser = await openBrowser("chrome", {
    browserExecutable,
    chromiumOptions,
  });
  try {
    const props = longProps(files.url, serveUrl, input.props);
    const composition = await selectComposition({
      serveUrl,
      id: "PulseLong",
      inputProps: props,
      browserExecutable,
      puppeteerInstance: browser,
    });
    for (const s of input.stills) {
      await fsp.mkdir(path.dirname(s.file), { recursive: true });
      await renderStill({
        composition,
        serveUrl,
        output: s.file,
        inputProps: props,
        frame: Math.min(composition.durationInFrames - 1, Math.max(0, s.frame)),
        imageFormat: "jpeg",
        jpegQuality: 82,
        scale: input.scale ?? 540 / 1920,
        browserExecutable,
        chromiumOptions,
        puppeteerInstance: browser,
        timeoutInMilliseconds: 180_000,
      });
    }
  } finally {
    await browser.close({ silent: true }).catch(() => undefined);
    await files.close();
  }
}

/** A long video's thumbnails: stills of their own composition, needing only their pictures. */
/** One Short's thumbnail for the search tile (src/shortthumb.ts), rendered where the factory runs. */
export async function renderShortThumb(input: {
  episodeDir: string;
  outFile: string;
  imageFile: string;
  words: string;
  label?: string;
  series?: import("./seriesstrip.ts").SeriesCover;
  gl?: LongRenderInput["gl"];
  browserExecutable?: string;
}): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  const browserExecutable = input.browserExecutable || undefined;
  try {
    const inputProps = {
      imageSrc: `${files.url}/${webPath(input.imageFile)}`,
      words: input.words,
      label: input.label,
      series: input.series,
    };
    const still = await selectComposition({
      serveUrl,
      id: "PulseShortThumb",
      inputProps,
      browserExecutable,
    });
    await renderStill({
      composition: still,
      serveUrl,
      output: input.outFile,
      inputProps,
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions: { gl: input.gl ?? "swangle" },
    });
  } finally {
    await files.close();
  }
}

/** A game on the hardware of its day, as one still (src/render/EraFrame.tsx), for an every-game Short. */
export async function renderEraFrame(input: {
  episodeDir: string;
  outFile: string;
  imageFile: string;
  mode: "screen" | "box";
  device: import("../editorial/everygame.ts").EraDevice;
  gl?: LongRenderInput["gl"];
  browserExecutable?: string;
}): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  const browserExecutable = input.browserExecutable || undefined;
  try {
    const inputProps = {
      imageSrc: `${files.url}/${webPath(input.imageFile)}`,
      mode: input.mode,
      device: input.device,
    };
    const still = await selectComposition({
      serveUrl,
      id: "PulseEraFrame",
      inputProps,
      browserExecutable,
    });
    await renderStill({
      composition: still,
      serveUrl,
      output: input.outFile,
      inputProps,
      imageFormat: "jpeg",
      jpegQuality: 90,
      browserExecutable,
      chromiumOptions: { gl: input.gl ?? "swangle" },
    });
  } finally {
    await files.close();
  }
}

export async function renderLongThumbs(input: LongThumbsInput): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  const browserExecutable = input.browserExecutable || undefined;
  const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
  try {
    for (const t of input.thumbs) {
      const { imageFile, image2File, fgFile, pictureFiles, logoFile, logo2File, ...thumb } = t.thumb;
      const thumbProps: ThumbProps = {
        ...thumb,
        imageSrc: imageFile ? `${files.url}/${webPath(imageFile)}` : null,
        image2Src: image2File ? `${files.url}/${webPath(image2File)}` : null,
        fgSrc: fgFile ? `${files.url}/${webPath(fgFile)}` : null,
        pictureSrcs: pictureFiles?.map((f) => `${files.url}/${webPath(f)}`),
        logoSrc: logoFile ? `${files.url}/${webPath(logoFile)}` : null,
        logo2Src: logo2File ? `${files.url}/${webPath(logo2File)}` : null,
      };
      const still = await selectComposition({
        serveUrl,
        id: "PulseThumb",
        inputProps: thumbProps,
        browserExecutable,
      });
      await renderStill({
        composition: still,
        serveUrl,
        output: t.file,
        inputProps: thumbProps,
        imageFormat: "jpeg",
        jpegQuality: 90,
        browserExecutable,
        chromiumOptions,
      });
    }
  } finally {
    await files.close();
  }
}

/** Renders the 16:9 long-form video, a poster frame and a 1280x720 thumbnail. */
export async function renderLong(input: LongRenderInput): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  try {
    const props = longProps(files.url, serveUrl, input.props);
    const browserExecutable = input.browserExecutable || undefined;
    const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
    const composition = await selectComposition({
      serveUrl,
      id: "PulseLong",
      inputProps: props,
      browserExecutable,
    });
    await renderWithTurn(
      `long ${path.basename(input.outFile)}`,
      {
        composition,
        serveUrl,
        codec: "h264",
        ...masterEncoder(input.speed ?? NO_SPEED, 20),
        pixelFormat: "yuv420p",
        audioCodec: "aac",
        audioBitrate: "192k",
        outputLocation: input.outFile,
        inputProps: props,
        concurrency: input.concurrency,
        browserExecutable,
        chromiumOptions,
        frameRange: input.frameRange ?? null,
        // A busy PC can take far longer than the 30 s default to decode a clip frame.
        timeoutInMilliseconds: 180_000,
        onProgress: ({ progress }) => input.onProgress?.(progress),
      },
      input.turnWaitMinutes,
      chunkSetupFor(input.speed, "long", files.url, input.episodeDir),
    );
    await renderStill({
      composition,
      serveUrl,
      output: input.posterFile,
      inputProps: props,
      frame: Math.min(
        composition.durationInFrames - 1,
        Math.round(2 * composition.fps),
      ),
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions,
    });
    await (input.thumbRenderer ?? renderLongThumbs)({
      episodeDir: input.episodeDir,
      thumbs: [
        { file: input.thumbFile, thumb: input.thumb },
        ...(input.thumbVariants ?? []),
      ],
      gl: input.gl,
      browserExecutable,
    });
  } finally {
    await files.close();
  }
}

/** MENTION_*: each mention picture's episode-relative path as a URL on the loopback server. */
export function mentionUrls<T extends { pictures: Array<{ src: string }> }>(
  list: T[],
  filesUrl: string,
): T[];
export function mentionUrls<
  T extends { m: { pictures: Array<{ src: string }> } },
>(list: T[], filesUrl: string): T[];
export function mentionUrls(list: any[], filesUrl: string): any[] {
  const fix = (m: { pictures: Array<{ src: string }> }) => ({
    ...m,
    pictures: m.pictures.map((p) => ({
      ...p,
      src: /^https?:/.test(p.src) ? p.src : `${filesUrl}/${webPath(p.src)}`,
    })),
  });
  return list.map((x) => ("m" in x ? { ...x, m: fix(x.m) } : fix(x)));
}

/** SHORT_* upgrades with their files (relative to the episode folder) as URLs on the render's file server (pure). */
export function shortUpgradeUrls(
  up: import("./shortupgrades.ts").ShortUpgrades,
  filesUrl: string,
): import("./shortupgrades.ts").ShortUpgrades {
  const url = (f: string) => (/^https?:/.test(f) ? f : `${filesUrl}/${webPath(f)}`);
  return {
    ...up,
    ...(up.maps
      ? {
          maps: up.maps.map((m) => ({
            ...m,
            graphic: {
              ...m.graphic,
              gameMap: {
                ...m.graphic.gameMap,
                ...(m.graphic.gameMap.file ? { src: url(m.graphic.gameMap.file) } : {}),
              },
            },
          })),
        }
      : {}),
    ...(up.blender
      ? {
          blender: up.blender.flatMap(({ file, ...c }) =>
            file ? [{ ...c, src: url(file) }] : c.src ? [c] : [],
          ),
        }
      : {}),
  };
}

export async function renderShort(input: RenderInput): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  try {
    const {
      audioFile,
      imageFiles,
      clipFiles,
      musicFile,
      heroCutFile,
      quoteFiles,
      gameBedFile,
      peopleFiles,
      mentionFiles,
      upgrades,
      ...rest
    } = input.props;
    const props: ShortProps = {
      ...rest,
      // SHORT_* upgrades: the game map's picture and the 3D clips, staged in the episode's folder, as URLs.
      ...(upgrades ? { upgrades: shortUpgradeUrls(upgrades, files.url) } : {}),
      // EXPLAINERS: an anatomy explainer's picture is an episode file, served like the others.
      segments: rest.segments.map((g) =>
        g.explainer?.picture && !/^https?:/.test(g.explainer.picture)
          ? { ...g, explainer: { ...g.explainer, picture: `${files.url}/${webPath(g.explainer.picture)}` } }
          : g,
      ),
      ...(mentionFiles?.length
        ? { mentions: mentionUrls(mentionFiles, files.url) }
        : {}),
      ...(peopleFiles?.length
        ? {
            people: peopleFiles.map(({ file, ...p }) => ({
              ...p,
              src: `${files.url}/${webPath(file)}`,
            })),
          }
        : {}),
      ...(gameBedFile
        ? {
            gameBed: {
              src: `${files.url}/${webPath(gameBedFile.file)}`,
              spans: gameBedFile.spans,
              dip: gameBedFile.dip,
            },
          }
        : {}),
      ...(quoteFiles?.length
        ? {
            quotes: quoteFiles.map(({ file, ...q }) => ({
              ...q,
              src: `${files.url}/${webPath(file)}`,
            })),
          }
        : {}),
      heroCut: heroCutFile
        ? { fg: `${files.url}/${webPath(heroCutFile.fg)}`, x: heroCutFile.x }
        : undefined,
      audioSrc: audioFile ? `${files.url}/${webPath(audioFile)}` : null,
      images: imageFiles.map((i) => ({
        src: `${files.url}/${webPath(i.upFile ?? i.file)}`,
        kind: i.kind,
        aspect: i.aspect,
        blurSrc: i.blurFile ? `${files.url}/${webPath(i.blurFile)}` : null,
        ...(i.fillFile ? { fillSrc: `${files.url}/${webPath(i.fillFile)}` } : {}),
        beatIndex: i.beatIndex,
        credit: i.credit,
        focusX: i.focusX,
        ...(i.noCollage ? { noCollage: true } : {}),
        ...(i.layers
          ? {
              layers: {
                bg: `${files.url}/${webPath(i.layers.bg)}`,
                mid: `${files.url}/${webPath(i.layers.mid)}`,
                fg: `${files.url}/${webPath(i.layers.fg)}`,
                ...(i.layers.mesh
                  ? {
                      mesh: {
                        depth: `${files.url}/${webPath(i.layers.mesh.depth)}`,
                        far: `${files.url}/${webPath(i.layers.mesh.far)}`,
                        farDepth: `${files.url}/${webPath(i.layers.mesh.farDepth)}`,
                        pivot: i.layers.mesh.pivot,
                      },
                    }
                  : {}),
              },
            }
          : {}),
      })),
      clips: clipFiles.map((c) => ({
        src: `${files.url}/${webPath(c.file)}`,
        durationSeconds: c.durationSeconds,
        blurSrc: c.blurFile ? `${files.url}/${webPath(c.blurFile)}` : null,
        beatIndex: c.beatIndex,
        role: c.role,
        motion: c.motion,
        luma: c.luma,
        stock: c.stock,
        credit: c.credit,
        crop: c.crop,
      })),
      // Brand files ship in the bundle's public dir; Short resolves bare
      // names with staticFile().
      logoSrc: "logo.png",
      musicSrc: musicFile,
    };

    const browserExecutable = input.browserExecutable || undefined;
    const composition = await selectComposition({
      serveUrl,
      id: "PulseShort",
      inputProps: props,
      browserExecutable,
    });
    await renderWithTurn(
      `short ${path.basename(input.outFile)}`,
      {
        composition,
        serveUrl,
        codec: "h264",
        ...masterEncoder(input.speed ?? NO_SPEED, 19),
        pixelFormat: "yuv420p",
        audioCodec: "aac",
        audioBitrate: "192k",
        outputLocation: input.outFile,
        inputProps: props,
        concurrency: input.concurrency,
        browserExecutable,
        chromiumOptions: { gl: input.gl ?? "swangle" },
        // A busy PC can take far longer than the 30 s default to decode a clip frame.
        timeoutInMilliseconds: 180_000,
        onProgress: ({ progress }) => input.onProgress?.(progress),
      },
      undefined,
      chunkSetupFor(input.speed, "short", files.url, input.episodeDir),
    );
    const posterFrame = Math.min(
      composition.durationInFrames - 1,
      Math.round(0.9 * composition.fps),
    );
    // The cover: the opening as a still, with the headline in place of the opening words and no caption.
    // The component draws composition.props (the props selectComposition resolved), not inputProps: both carry the cover's.
    const coverProps = coverStillProps(props);
    const coverComposition = { ...composition, props: coverProps };
    if (input.coverFile)
      await renderStill({
        composition: coverComposition,
        serveUrl,
        output: input.coverFile,
        inputProps: coverProps,
        frame: 0,
        imageFormat: "jpeg",
        jpegQuality: 92,
        browserExecutable,
        chromiumOptions: { gl: input.gl ?? "swangle" },
      });
    if (input.thumbFile && input.coverFile && input.thumbFile !== input.coverFile)
      await fsp.copyFile(input.coverFile, input.thumbFile);
    else if (input.thumbFile && !input.coverFile) {
      // The frame-0 thumbnail shows today's card opening whatever the layout test chose (cardStillProps).
      const thumbProps = cardStillProps(props);
      await renderStill({
        composition: thumbProps === props ? composition : { ...composition, props: thumbProps },
        serveUrl,
        output: input.thumbFile,
        inputProps: thumbProps,
        frame: 0,
        imageFormat: "jpeg",
        jpegQuality: 90,
        browserExecutable,
        chromiumOptions: { gl: input.gl ?? "swangle" },
      });
    }
    await renderStill({
      composition,
      serveUrl,
      output: input.posterFile,
      inputProps: props,
      frame: posterFrame,
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions: { gl: input.gl ?? "swangle" },
    });
  } finally {
    await files.close();
  }
}

/** A community post graphic (1080x1350 jpeg) from pictures in `dir`, named relative to it. */
export async function renderEngage(input: {
  dir: string;
  outFile: string;
  props: Omit<EngageProps, "images"> & { imageFiles: string[] };
  browserExecutable?: string;
}): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.dir);
  try {
    const { imageFiles, ...rest } = input.props;
    const props: EngageProps = {
      ...rest,
      images: imageFiles.map((f) => `${files.url}/${webPath(f)}`),
    };
    const still = await selectComposition({
      serveUrl,
      id: "PulseEngage",
      inputProps: props,
      browserExecutable: input.browserExecutable,
    });
    await renderStill({
      composition: still,
      serveUrl,
      output: input.outFile,
      inputProps: props,
      imageFormat: "jpeg",
      jpegQuality: 92,
      browserExecutable: input.browserExecutable,
    });
  } finally {
    await files.close();
  }
}

/** Renders a Short cut from a long ranking: the entry's section reframed for a phone, plus a poster frame. */
export async function renderCutdown(input: {
  episodeDir: string;
  props: Omit<CutdownProps, "videoSrc" | "backgroundSrc" | "logoSrc"> & {
    videoFile: string;
    backgroundFile: string | null;
  };
  outFile: string;
  posterFile: string;
  concurrency: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
  onProgress?: (p: number) => void;
}): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  try {
    const { videoFile, backgroundFile, ...rest } = input.props;
    const props: CutdownProps = {
      ...rest,
      videoSrc: `${files.url}/${webPath(videoFile)}`,
      backgroundSrc: backgroundFile
        ? `${files.url}/${webPath(backgroundFile)}`
        : null,
      logoSrc: "logo.png",
    };
    const browserExecutable = input.browserExecutable || undefined;
    const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
    const composition = await selectComposition({
      serveUrl,
      id: "PulseCutdown",
      inputProps: props,
      browserExecutable,
    });
    await renderWithTurn(`cutdown ${path.basename(input.outFile)}`, {
      composition,
      serveUrl,
      codec: "h264",
      crf: 20,
      pixelFormat: "yuv420p",
      audioCodec: "aac",
      audioBitrate: "192k",
      outputLocation: input.outFile,
      inputProps: props,
      concurrency: input.concurrency,
      browserExecutable,
      chromiumOptions,
      timeoutInMilliseconds: 180_000,
      onProgress: ({ progress }) => input.onProgress?.(progress),
    });
    await renderStill({
      composition,
      serveUrl,
      output: input.posterFile,
      inputProps: props,
      frame: Math.min(
        composition.durationInFrames - 1,
        Math.round(1.5 * composition.fps),
      ),
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions,
    });
  } finally {
    await files.close();
  }
}

/** The HUD overlay's pictures (episode-folder paths) as served URLs (pure). */
export function servedHud(
  hud: NonNullable<GameplayShortProps["hud"]>,
  base: string,
): NonNullable<GameplayShortProps["hud"]> {
  const url = (p: string) =>
    /^(https?:|data:|blob:)/.test(p) ? p : `${base}/${webPath(p)}`;
  return {
    ...hud,
    ...(hud.pin
      ? {
          pin: {
            ...hud.pin,
            ...(hud.pin.mapImage ? { mapImage: url(hud.pin.mapImage) } : {}),
          },
        }
      : {}),
    ...(hud.endMap
      ? { endMap: { ...hud.endMap, image: url(hud.endMap.image) } }
      : {}),
  };
}

/** Renders the callback chain Short (src/render/CallbackShort.tsx), with a poster on its opening frame. */
export async function renderCallbackShort(input: {
  episodeDir: string;
  props: Omit<CallbackShortProps, "videoSrc" | "voiceSrc"> & { videoFile: string; voiceFile: string };
  outFile: string;
  posterFile: string;
  concurrency: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
}): Promise<void> {
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  try {
    const { videoFile, voiceFile, ...rest } = input.props;
    const props: CallbackShortProps = {
      ...rest,
      videoSrc: `${files.url}/${webPath(videoFile)}`,
      voiceSrc: `${files.url}/${webPath(voiceFile)}`,
    };
    const browserExecutable = input.browserExecutable || undefined;
    const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
    const composition = await selectComposition({
      serveUrl,
      id: "PulseCallbackShort",
      inputProps: props,
      browserExecutable,
    });
    await renderWithTurn(`callback ${path.basename(input.outFile)}`, {
      composition,
      serveUrl,
      codec: "h264",
      crf: 20,
      pixelFormat: "yuv420p",
      audioCodec: "aac",
      audioBitrate: "192k",
      outputLocation: input.outFile,
      inputProps: props,
      concurrency: input.concurrency,
      browserExecutable,
      chromiumOptions,
      timeoutInMilliseconds: 180_000,
    });
    await renderStill({
      composition,
      serveUrl,
      output: input.posterFile,
      inputProps: props,
      frame: Math.min(composition.durationInFrames - 1, Math.round(0.5 * composition.fps)),
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions,
    });
  } finally {
    await files.close();
  }
}

/** Renders the rebuilt gameplay Short (src/render/GameplayShort.tsx), with a poster on the outcome. */
export async function renderGameplayShort(input: {
  episodeDir: string;
  props: Omit<GameplayShortProps, "videoSrc" | "voiceSrc" | "review"> & { videoFile: string } & (
    | { review?: undefined; voiceFile: string }
    | { review: NonNullable<GameplayShortProps["review"]>; voiceFile: null }
  );
  outFile: string;
  posterFile: string;
  concurrency: number;
  gl?: "swangle" | "angle" | "egl" | "swiftshader" | "vulkan" | "angle-egl";
  browserExecutable?: string;
}): Promise<void> {
  if (input.props.review) {
    validateReview(input.props.review, input.props);
    if (input.props.voiced.length || input.props.words.length || input.props.voiceFile)
      throw new Error("An unvoiced review cut must not discard narration");
  }
  const serveUrl = await getBundle();
  const files = await serveDir(input.episodeDir);
  try {
    const { videoFile, voiceFile, ...rest } = input.props;
    const props: GameplayShortProps = {
      ...rest,
      videoSrc: `${files.url}/${webPath(videoFile)}`,
      voiceSrc: voiceFile ? `${files.url}/${webPath(voiceFile)}` : null,
      ...(rest.hud ? { hud: servedHud(rest.hud, files.url) } : {}),
    };
    const browserExecutable = input.browserExecutable || undefined;
    const chromiumOptions = { gl: input.gl ?? "swangle" } as const;
    const composition = await selectComposition({
      serveUrl,
      id: "PulseGameplayShort",
      inputProps: props,
      browserExecutable,
    });
    await renderWithTurn(`gameplay ${path.basename(input.outFile)}`, {
      composition,
      serveUrl,
      codec: "h264",
      crf: 20,
      pixelFormat: "yuv420p",
      audioCodec: "aac",
      audioBitrate: "192k",
      outputLocation: input.outFile,
      inputProps: props,
      concurrency: input.concurrency,
      browserExecutable,
      chromiumOptions,
      timeoutInMilliseconds: 180_000,
    });
    await renderStill({
      composition,
      serveUrl,
      output: input.posterFile,
      inputProps: props,
      frame: sampleReviewFrame(props.durationSeconds, props.payoffAt, composition.fps),
      imageFormat: "jpeg",
      jpegQuality: 88,
      browserExecutable,
      chromiumOptions,
    });
  } finally {
    await files.close();
  }
}
