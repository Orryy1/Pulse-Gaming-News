import { createHash } from "node:crypto";
// Client for the Codex local voice server (tts_server/, VoxCPM 2 + WhisperX
// alignment, "Liam" voice) on this PC. It speaks the same /with-timestamps
// contract as ElevenLabs, but VoxCPM is only stable for short takes on
// Windows CUDA, so long narration is split into sentence-aligned chunks,
// synthesised one by one, and stitched with the timings offset.

import { spawn } from "node:child_process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { FFMPEG } from "../lib/bin.ts";
import { errorMessage, fetchWithTimeout, FatalError, log } from "../lib/util.ts";
import {
  wordsFromAlignment,
  type Alignment,
  type Narration,
  type TakeSpan,
  type Word,
} from "./elevenlabs.ts";
import { probe } from "../qa/media.ts";

const run = promisify(execFile);

export interface LocalVoiceOptions {
  baseUrl: string; // e.g. http://127.0.0.1:8765
  voiceId: string; // tts_server/voices.json key; Liam is TX3LPaxmHKxFdv7VOQHJ
  speakingRate: number;
  /** How long to wait before asking a server that went away again (20 s). */
  reconnectMs?: number;
  startScript?: string; // windows\start-liam.bat (or tts_server\start.bat), launched with the port if the server is down
  maxWordsPerTake?: number;
  /** A whole narration's takes stay on disk for keepTakes and the next voicing (the narration check's mend). */
  keepTakes?: boolean;
}

/** The text's sentences, each ending at its full stop, question or exclamation mark (and any closing quote). */
export function splitSentences(text: string): string[] {
  return (
    text
      .match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [text]
  );
}

/** Splits narration at sentence (then clause) boundaries into takes of at most maxWords. */
export function chunkText(text: string, maxWords = 36): string[] {
  const sentences = splitSentences(text);
  const pieces: string[] = [];
  for (const s of sentences) {
    const words = s.split(/\s+/);
    if (words.length <= maxWords) {
      pieces.push(s);
      continue;
    }
    // Over-long sentence: break at commas, then hard-wrap.
    let cur: string[] = [];
    for (const w of words) {
      cur.push(w);
      if (
        (cur.length >= maxWords * 0.6 && /[,;:]$/.test(w)) ||
        cur.length >= maxWords
      ) {
        pieces.push(cur.join(" "));
        cur = [];
      }
    }
    if (cur.length) pieces.push(cur.join(" "));
  }
  const takes: string[] = [];
  let cur = "";
  for (const p of pieces) {
    const joined = cur ? `${cur} ${p}` : p;
    if (cur && joined.split(/\s+/).length > maxWords) {
      takes.push(cur);
      cur = p;
    } else cur = joined;
  }
  if (cur) takes.push(cur);
  return takes;
}

/** "ready" once the server answers /health and (if it reports a phase) has loaded its engine. */
async function healthy(baseUrl: string, timeoutMs = 5_000): Promise<"ready" | "warming" | "down"> {
  try {
    const res = await fetchWithTimeout(`${baseUrl}/health`, {}, timeoutMs);
    if (!res.ok) return "down";
    const body = (await res.json().catch(() => ({}))) as { ready?: boolean };
    return body.ready === false ? "warming" : "ready";
  } catch {
    return "down";
  }
}

/**
 * Port 8765 on the production PC is also used by the old governed VoxCPM
 * service, which answers /health but not /with-timestamps. Starting our own
 * server on top of it would fail to bind, so refuse early with a clear message.
 */
async function assertSpeaksOurContract(opts: LocalVoiceOptions): Promise<void> {
  try {
    const res = await fetchWithTimeout(
      `${opts.baseUrl}/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}/with-timestamps`,
      {},
      5_000,
    );
    if (res.status === 404) {
      throw new FatalError(
        `a different server answers on ${opts.baseUrl} (no /with-timestamps route); set LOCAL_TTS_URL to a free port such as http://127.0.0.1:8766 so the factory can start its own tts_server there`,
      );
    }
  } catch (e) {
    if (e instanceof FatalError) throw e;
    // Any other failure (405 is the normal answer to GET, timeouts, etc.) is not a contract mismatch.
  }
}

/** True when this machine can start the voice server itself: a start script, and Windows to run it. */
export function canStartLocally(
  startScript: string | undefined,
  platform: string,
): boolean {
  return Boolean(startScript) && platform === "win32";
}

/** Makes sure the voice server is up, starting it with its own start.bat if needed. */
export async function ensureLocalVoice(
  opts: LocalVoiceOptions,
  waitMs = 8 * 60_000,
): Promise<void> {
  // The PC's relay (lan_relay.py) starts Liam on demand when a request arrives and holds the connection until it
  // answers: about 30 s cold, up to 2 minutes more waiting for a GPU turn. A machine that cannot start the server
  // itself (the Mac) waits for that first answer instead of calling it down after 5 s.
  const remote = !canStartLocally(opts.startScript, process.platform);
  let state = await healthy(opts.baseUrl, remote ? 180_000 : 5_000);
  if (state !== "down") await assertSpeaksOurContract(opts);
  if (state === "ready") return;
  if (state === "down") {
    // Only Windows can run the start.bat; the Mac uses the PC's Liam over the LAN and cannot start it, so a
    // down server is an ordinary error there (the episode retries), never a spawn of cmd.exe, which crashed
    // the whole process with an unhandled ENOENT.
    if (!canStartLocally(opts.startScript, process.platform))
      throw new Error(
        `local voice server is not running at ${opts.baseUrl}${opts.startScript ? " (its start script only runs on Windows)" : ""}`,
      );
    const port = new URL(opts.baseUrl).port || "8765";
    log("info", "starting local voice server", {
      script: opts.startScript,
      port,
    });
    // The start script receives the port so one script can serve any LOCAL_TTS_URL.
    const child = spawn("cmd.exe", ["/c", opts.startScript!, port], {
      cwd: path.dirname(opts.startScript!),
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", (err) =>
      log("warn", "local voice server start failed", { error: String(err) }),
    );
    child.unref();
  } else {
    log("info", "local voice server is still loading", { url: opts.baseUrl });
  }
  const until = Date.now() + waitMs; // a cold VoxCPM load takes 2-5 minutes
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    state = await healthy(opts.baseUrl);
    if (state === "ready") return;
  }
  throw new Error(
    `local voice server did not become ready within ${Math.round(waitMs / 60_000)} minutes`,
  );
}

/**
 * POSTs JSON and waits up to timeoutMs for the whole answer. Node's fetch drops any request whose response headers
 * take over 5 minutes (undici's headersTimeout, "UND_ERR_HEADERS_TIMEOUT"), whatever its AbortController allows. The
 * PC's Liam loads VoxCPM inside its first request, and on 2 Dec 2026, with the GPU shared, the load took 8 minutes
 * and the first take 11 more, so every long video failed its voice step at the 5-minute mark. node:http has no such
 * limit; this timer is the only one.
 */
export function postJsonLong(
  url: string,
  body: string,
  timeoutMs: number,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = (u.protocol === "https:" ? https : http).request(
      u,
      {
        method: "POST",
        // A fresh connection per take: a kept-alive socket reused just as uvicorn closes it (5 s idle) would reset
        // mid-narration and throw away every take made so far.
        agent: false,
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          clearTimeout(timer);
          resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") });
        });
        res.on("error", (e) => {
          clearTimeout(timer);
          reject(e);
        });
      },
    );
    const timer = setTimeout(
      () => req.destroy(new Error(`local voice timed out: no answer within ${Math.round(timeoutMs / 60_000)} minutes`)),
      timeoutMs,
    );
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.end(body);
  });
}

/** A cold engine load plus the first take, on a shared GPU, has taken 19 minutes; later takes are much quicker. */
export const TAKE_TIMEOUT_MS = 30 * 60_000;

async function synthTake(
  text: string,
  opts: LocalVoiceOptions,
): Promise<{ audio: Buffer; alignment: Alignment }> {
  const res = await postJsonLong(
    `${opts.baseUrl}/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}/with-timestamps`,
    JSON.stringify({
        text,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.8,
          style: 0.3,
          speaking_rate: opts.speakingRate,
        },
        output_format: "mp3_44100_128",
        alignment_mode: "forced",
    }),
    TAKE_TIMEOUT_MS,
  );
  if (res.status === 404)
    throw new FatalError(
      `local voice "${opts.voiceId}" is not registered in tts_server/voices.json`,
    );
  if (res.status < 200 || res.status >= 300)
    throw new Error(`local voice HTTP ${res.status}: ${res.text.slice(0, 300)}`);
  const body = JSON.parse(res.text) as {
    audio_base64: string;
    alignment: Alignment;
  };
  if (!body.alignment?.characters?.length)
    throw new Error("local voice returned no alignment");
  return {
    audio: Buffer.from(body.audio_base64, "base64"),
    alignment: body.alignment,
  };
}

export const GAP_SECONDS = 0.18; // breath between takes
const TAIL_SECONDS = 0.35; // audio kept after the last aligned character
const MAX_INTERNAL_SILENCE = 2.0; // a cold VoxCPM engine sometimes stalls mid-take
const MAX_OVERRUN = 2.5; // audio running on past the last aligned word is not the script

/** Longest silence (seconds) inside the first `until` seconds of a file. */
async function longestSilence(file: string, until: number): Promise<number> {
  const { stderr } = await run(FFMPEG, [
    "-hide_banner",
    "-i",
    file,
    "-t",
    String(Math.max(until, 0.1)),
    "-af",
    "silencedetect=noise=-35dB:d=0.8",
    "-f",
    "null",
    "-",
  ]);
  let max = 0;
  for (const m of String(stderr).matchAll(/silence_duration: ([\d.]+)/g))
    max = Math.max(max, Number(m[1]));
  return max;
}

/** Liam's process has gone, not refused: the PC's relay starts it again on the next request. */
export const CONNECTION_LOST = /socket hang up|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|EHOSTUNREACH/;
/** How many times one narration waits out a voice server that went away. */
export const MAX_RECONNECTS = 6;
const KEPT_TAKES_MS = 7 * 86_400_000;

/** A finished take kept beside the narration until all of them are in, so a lost server costs one take, not all. */
interface KeptTake {
  alignment: Alignment;
}

/**
 * The takes of the last whole narration in a takes folder, and those of them to use again (10 Dec 2026). The Zelda
 * ranking's two takes of 111 lines each failed the narration check on four or five slips, every one inside a single
 * take, and each retry voiced all 111 again and rolled new slips elsewhere. Now the step voices only the takes with a
 * slip again (keepTakes, then the same call), and a narration nobody asked to mend is voiced afresh, as before.
 */
const WHOLE_FILE = "takes_whole.json";
const KEEP_FILE = "takes_keep.json";
/** How many times one voice step mends a narration take by take before it falls back to voicing it all again. */
export const TAKE_REDO_ROUNDS = 2;
/** Seconds either side of a take's first and last word in which a fault is still that take's: its kept tail is 0.35 s. */
export const TAKE_REDO_MARGIN = 0.4;

async function readKeys(file: string): Promise<string[] | undefined> {
  try {
    const keys = JSON.parse(await fs.readFile(file, "utf8")) as unknown;
    return Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : undefined;
  } catch {
    return undefined;
  }
}

const takesDir = (outPath: string) => path.join(path.dirname(outPath), "takes");

async function dropKept(dir: string, keys: Iterable<string>): Promise<void> {
  for (const key of keys)
    for (const ext of ["mp3", "json"]) await fs.rm(path.join(dir, `kept_${key}.${ext}`), { force: true });
}

/** The next voicing of this narration uses these takes of the last one again and voices the rest afresh. */
export async function keepTakes(outPath: string, keys: string[]): Promise<void> {
  await fs.mkdir(takesDir(outPath), { recursive: true });
  await fs.writeFile(path.join(takesDir(outPath), KEEP_FILE), JSON.stringify(keys));
}

/** The last whole narration's takes go: nothing of it is used again. */
export async function clearTakes(outPath: string): Promise<void> {
  const dir = takesDir(outPath);
  await dropKept(dir, (await readKeys(path.join(dir, WHOLE_FILE))) ?? []);
  for (const f of [WHOLE_FILE, KEEP_FILE]) await fs.rm(path.join(dir, f), { force: true });
}

/**
 * The takes to voice again for a failed narration check (pure): every take a fault falls in, give or take
 * TAKE_REDO_MARGIN seconds (a slip at a take's start or end may be either side's). Undefined when the check is not one
 * a few takes can mend: timings that drift, a fault outside every take, timings that do not match the takes, or slips
 * in more than half of them.
 */
export function takesToRedo(
  takes: TakeSpan[] | undefined,
  words: ReadonlyArray<{ start: number; end?: number }>,
  check: { issues: ReadonlyArray<{ at: number }>; drift: number },
  maxDrift = 0.35,
  margin = TAKE_REDO_MARGIN,
): number[] | undefined {
  if (!takes?.length || !check.issues.length || check.drift > maxDrift) return undefined;
  if (takes.at(-1)!.last !== words.length - 1) return undefined;
  const redo = new Set<number>();
  for (const issue of check.issues) {
    let hit = false;
    takes.forEach((t, i) => {
      const first = words[t.first];
      const last = words[t.last];
      if (!first || !last || t.last < t.first) return;
      if (issue.at >= first.start - margin && issue.at <= (last.end ?? last.start) + margin) {
        redo.add(i);
        hit = true;
      }
    });
    if (!hit) return undefined;
  }
  if (redo.size > takes.length / 2) return undefined;
  return [...redo].sort((a, b) => a - b);
}

const takeKey = (text: string, opts: LocalVoiceOptions, outPath: string) =>
  createHash("sha1").update(JSON.stringify([path.basename(outPath), text, opts.voiceId, opts.speakingRate])).digest("hex").slice(0, 16);

async function keptTake(dir: string, key: string): Promise<{ file: string; alignment: Alignment } | undefined> {
  const file = path.join(dir, `kept_${key}.mp3`);
  try {
    const { alignment } = JSON.parse(await fs.readFile(path.join(dir, `kept_${key}.json`), "utf8")) as KeptTake;
    if (!alignment?.characters?.length || !((await fs.stat(file)).size > 0)) return undefined;
    return { file, alignment };
  } catch {
    return undefined;
  }
}

/**
 * Synthesises one take and keeps only the audio that the aligner matched to
 * the text. VoxCPM occasionally stalls for seconds mid-take or keeps talking
 * after the script ends (seen on the first take after a cold load); such a
 * take is re-synthesised once, and whatever trails the last aligned word is
 * cut so the stitched timeline stays tight.
 */
async function synthTakeChecked(
  take: string,
  index: number,
  dir: string,
  opts: LocalVoiceOptions,
): Promise<{ file: string; alignment: Alignment }> {
  const file = path.join(dir, `take_${index}.mp3`);
  const raw = path.join(dir, `take_${index}_raw.mp3`);
  let last: { alignment: Alignment; cutAt: number } | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { audio, alignment } = await synthTake(take, opts);
    await fs.writeFile(raw, audio);
    const alignedEnd = alignment.character_end_times_seconds.at(-1) ?? 0;
    const rawDuration = (await probe(raw)).durationSeconds;
    const overrun = rawDuration > 0 ? rawDuration - alignedEnd : 0;
    const stall = await longestSilence(raw, alignedEnd);
    last = {
      alignment,
      cutAt:
        rawDuration > 0
          ? Math.min(rawDuration, alignedEnd + TAIL_SECONDS)
          : alignedEnd + TAIL_SECONDS,
    };
    if (stall <= MAX_INTERNAL_SILENCE && overrun <= MAX_OVERRUN) break;
    log(
      "warn",
      attempt === 1
        ? "take looks broken, re-synthesising"
        : "take still looks off, keeping it",
      { take: index, stall: stall.toFixed(1), overrun: overrun.toFixed(1) },
    );
  }
  await run(FFMPEG, [
    "-loglevel",
    "error",
    "-y",
    "-i",
    raw,
    "-t",
    last!.cutAt.toFixed(3),
    "-c",
    "copy",
    file,
  ]);
  await fs.rm(raw, { force: true });
  return { file, alignment: last!.alignment };
}

export async function synthesiseLocal(
  text: string,
  outPath: string,
  opts: LocalVoiceOptions,
): Promise<Narration> {
  await ensureLocalVoice(opts);
  const takes = chunkText(text, opts.maxWordsPerTake ?? 36);
  const dir = path.join(path.dirname(outPath), "takes");
  await fs.mkdir(dir, { recursive: true });
  const files: string[] = [];
  const words: Word[] = [];
  const spans: TakeSpan[] = [];
  let offset = 0;
  // 3 Dec 2026: Liam's process crashed partway through every long narration (about twenty takes in), and each crash
  // threw away every take made so far. A take made is kept until the narration is whole; a server that goes away is
  // waited for and the narration goes on from there, in this run or the next.
  let reconnects = 0;
  const kept: string[] = [];
  // Takes nobody came back for within a week go (another narration of this folder may still be waiting for its own).
  // Then the mark of the take the last run stopped on.
  const wanted = new Set(takes.map((t) => takeKey(t, opts, outPath)));
  for (const f of await fs.readdir(dir)) {
    const key = f.match(/^kept_([0-9a-f]+)\.(?:mp3|json)$/)?.[1];
    if (!key || wanted.has(key)) continue;
    const st = await fs.stat(path.join(dir, f)).catch(() => undefined);
    if (st && Date.now() - st.mtimeMs > KEPT_TAKES_MS) await fs.rm(path.join(dir, f), { force: true });
  }
  // The last whole narration's takes: those the step asked to keep are used again, the rest go.
  const whole = await readKeys(path.join(dir, WHOLE_FILE));
  if (whole) {
    const keep = new Set((await readKeys(path.join(dir, KEEP_FILE))) ?? []);
    await dropKept(dir, whole.filter((k) => !keep.has(k)));
    for (const f of [WHOLE_FILE, KEEP_FILE]) await fs.rm(path.join(dir, f), { force: true });
  }
  const stuckFile = path.join(dir, "kept_stuck.txt");
  const stuckBefore = await fs.readFile(stuckFile, "utf8").catch(() => "");
  for (const [i, take] of takes.entries()) {
    const key = takeKey(take, opts, outPath);
    let got = await keptTake(dir, key);
    while (!got) {
      try {
        const made = await synthTakeChecked(take, i, dir, opts);
        const file = path.join(dir, `kept_${key}.mp3`);
        await fs.rename(made.file, file);
        await fs.writeFile(path.join(dir, `kept_${key}.json`), JSON.stringify({ alignment: made.alignment } satisfies KeptTake));
        got = { file, alignment: made.alignment };
      } catch (err) {
        if (!CONNECTION_LOST.test(errorMessage(err))) throw err;
        if (++reconnects > MAX_RECONNECTS) {
          // A server that is simply off says so here, and the video waits for it.
          await ensureLocalVoice(opts);
          // It is up, and the same take ended the last run too: the line is the trouble, so this is a fault, not a wait.
          if (stuckBefore === key) {
            await fs.rm(stuckFile, { force: true });
            throw new Error(`local voice server dies on take ${i + 1} of ${takes.length}: "${take.slice(0, 80)}"`);
          }
          await fs.writeFile(stuckFile, key);
          throw err;
        }
        log("warn", "local voice server went away; carrying on from this take", {
          take: i,
          of: takes.length,
          reconnects,
          error: errorMessage(err),
        });
        await new Promise((r) => setTimeout(r, opts.reconnectMs ?? 20_000));
        await ensureLocalVoice(opts);
      }
    }
    const { file, alignment } = got;
    kept.push(key);
    files.push(file);
    const duration =
      (await decodedSeconds(file)) ||
      (alignment.character_end_times_seconds.at(-1) ?? 0);
    const first = words.length;
    for (const w of wordsFromAlignment(alignment))
      words.push({
        text: w.text,
        start: w.start + offset,
        end: w.end + offset,
      });
    spans.push({ key, first, last: words.length - 1 });
    offset += duration + GAP_SECONDS;
  }
  await stitch(files, outPath);
  await fs.rm(stuckFile, { force: true });
  const narration = {
    audioPath: outPath,
    words,
    durationSeconds: offset - GAP_SECONDS + 0.15,
  };
  // Whole: a caller that asked keeps its takes until it has heard it. The next voicing uses only those keepTakes names
  // again, so a narration sent back whole is voiced afresh, and one sent back for a few slips only redoes those takes.
  if (opts.keepTakes) {
    await fs.writeFile(path.join(dir, WHOLE_FILE), JSON.stringify([...new Set(kept)]));
    return { ...narration, takes: spans };
  }
  for (const key of new Set(kept))
    for (const ext of ["mp3", "json"]) await fs.rm(path.join(dir, `kept_${key}.${ext}`), { force: true });
  return narration;
}

/**
 * A take's length as the stitch will hear it: its decoded samples. An MP3's reported duration
 * includes encoder padding, about 36 ms a take, so offsets built from it ran late by over a
 * second across a 15-minute narration, and the pause trim then cut into words (GTA ranking,
 * 23 Oct 2026).
 */
export async function decodedSeconds(file: string): Promise<number> {
  const { stdout } = await run(
    FFMPEG,
    ["-v", "error", "-i", file, "-ac", "1", "-ar", "44100", "-f", "s16le", "-"],
    {
      encoding: "buffer",
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  return (stdout as unknown as Buffer).length / 2 / 44100;
}

/** Concatenates takes with short silences, normalising format so the timings stay exact. */
export async function stitch(files: string[], outPath: string): Promise<void> {
  const inputs = files.flatMap((f) => ["-i", f]);
  const parts = files.map(
    (_, i) => `[${i}:a]aresample=44100,aformat=channel_layouts=mono[a${i}]`,
  );
  const gaps = files
    .slice(1)
    .map((_, i) => `aevalsrc=0:d=${GAP_SECONDS}:s=44100:c=mono[g${i}]`);
  const order = files
    .map((_, i) => (i === 0 ? `[a0]` : `[g${i - 1}][a${i}]`))
    .join("");
  const n = files.length * 2 - 1;
  const graph = [...parts, ...gaps, `${order}concat=n=${n}:v=0:a=1[out]`].join(
    ";",
  );
  await run(FFMPEG, [
    "-loglevel",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    graph,
    "-map",
    "[out]",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    outPath,
  ]);
}
