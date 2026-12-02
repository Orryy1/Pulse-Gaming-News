// Clips from recordings that have left the PC (2 Dec 2026): src/vodindex/archive.ts moves them to the Mac mini's USB
// drive after their days, and until now a moved recording could not be cut from, so the launch streams were lost to new
// videos. The archive log says where each one went; the cut is made on the Mac over ssh and brought here.
import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { shQuote } from "./archive.ts";

export interface ArchivedClips {
  /** The recording's place on the archive drive, when it was moved there. */
  place: (file: string) => Promise<string | undefined>;
  /** Cuts [from, to) of an archived recording, muted, into the local file dest (NUT). */
  cut: (remote: string, from: number, to: number, dest: string) => Promise<void>;
}

/** Where each moved recording went, by its file name (pure over the log's text; the newest line wins). */
export function archivedPlaces(text: string, root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split("\n")) {
    let r: { file?: unknown; action?: unknown; remote?: unknown };
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (r.action !== "archived" && r.action !== "already") continue;
    if (typeof r.file !== "string" || typeof r.remote !== "string") continue;
    if (!r.remote.startsWith(root + "/") || r.remote.split("/").includes("..")) continue;
    out.set(path.win32.basename(r.file), r.remote);
  }
  return out;
}

/**
 * The Mac's command for one cut, sent to its standard output (pure). NUT, not Matroska: Matroska's whole milliseconds
 * make a 60 fps clip judder at 30. A read error ends it (-xerror): a half-read recording must not pass as a whole clip.
 * The drive must be mounted (not a stray folder), the Mac's own renders come first (nice), and it ends itself.
 */
export function cutCommand(ffmpeg: string, remote: string, from: number, to: number, root = "/Volumes/Storage"): string {
  const mount = shQuote(root.split("/").slice(0, 3).join("/") || root);
  return [
    "test -d " + mount + " && [ \"$(stat -f %d " + mount + ")\" != \"$(stat -f %d /)\" ] || { echo drive not mounted >&2; exit 9; };",
    "exec nice -n 10 perl -e 'alarm shift; exec @ARGV' " + REMOTE_LIMIT_S,
    ffmpeg, "-nostdin", "-loglevel", "error", "-xerror",
    "-ss", from.toFixed(2), "-i", shQuote(remote), "-t", (to - from).toFixed(2),
    "-an", "-sn", "-dn", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
    "-f", "nut", "-",
  ].join(" ");
}

const CUT_TIMEOUT_MS = 45_000;
const REMOTE_LIMIT_S = 40;
/** After a failed or slow cut the drive is left alone this long: it hangs at times, and a Short must not wait for it. */
const DOWN_MS = 10 * 60_000;
const SLOW_MS = 30_000;

/** A failure of the drive or the line to it, not of one recording (pure over the message). */
export const driveFailed = (message: string) =>
  /^the Mac's archive drive did not answer|^ssh exit (?:255|142|9|null)\b|Input\/output error|Operation timed out|^spawn /i.test(message);

export function sshArchivedClips(
  env: NodeJS.ProcessEnv,
  o: { now?: () => number; run?: (host: string, command: string, dest: string) => Promise<void> } = {},
): ArchivedClips {
  const host = env.VOD_ARCHIVE_HOST || "pulse-mac";
  const root = env.VOD_ARCHIVE_ROOT || "/Volumes/Storage";
  const logFile = path.join(env.VOD_ROOT || "D:/pulse-data/vods", "archive.log");
  const ffmpeg = env.VOD_ARCHIVE_FFMPEG || "/opt/homebrew/bin/ffmpeg";
  const now = o.now ?? Date.now;
  const run = o.run ?? ((h, c, d) => sshToFile(h, c, d));
  let read: { mtimeMs: number; places: Map<string, string> } | undefined;
  let downUntil = 0;
  const badUntil = new Map<string, number>();
  return {
    place: async (file) => {
      if (env.VOD_ARCHIVE_CLIPS === "false") return undefined;
      const st = await fsp.stat(logFile).catch(() => undefined);
      if (st && read?.mtimeMs !== st.mtimeMs) {
        // A read that fails keeps what was known: an empty list would make the Mac drop its copies of the indexes.
        const text = await fsp.readFile(logFile, "utf8").catch(() => undefined);
        if (text !== undefined) read = { mtimeMs: st.mtimeMs, places: archivedPlaces(text, root) };
      }
      return read?.places.get(path.win32.basename(file));
    },
    cut: async (remote, from, to, dest) => {
      // Still listed while the drive rests (the Mac would drop its copy of the index and fetch it again), but refused at once.
      if (now() < downUntil || now() < (badUntil.get(remote) ?? 0)) throw new Error("the archive drive failed a moment ago");
      const t0 = now();
      try {
        await run(host, cutCommand(ffmpeg, remote, from, to, root), dest);
        if (!((await fsp.stat(dest)).size > 1000)) throw new Error("the Mac sent an empty clip");
      } catch (err) {
        if (driveFailed(err instanceof Error ? err.message : String(err))) downUntil = now() + DOWN_MS;
        else badUntil.set(remote, now() + DOWN_MS);
        throw err;
      }
      if (now() - t0 > SLOW_MS) downUntil = now() + DOWN_MS;
    },
  };
}

/** Runs a command on the Mac with its output written to dest, with a time limit. Tests pass their own program. */
export function sshToFile(
  host: string,
  command: string,
  dest: string,
  o: { bin?: string; args?: string[]; timeoutMs?: number } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      o.bin ?? "ssh",
      o.args ?? ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host, command],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    const file = fs.createWriteStream(dest);
    let err = "";
    let done = false;
    const end = (e?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (e) {
        child.kill("SIGKILL");
        file.destroy();
        // Windows keeps the file while its handle is open: the caller removes it after this.
        file.once("close", () => reject(e));
        if (file.closed) reject(e);
      } else resolve();
    };
    const timer = setTimeout(() => end(new Error("the Mac's archive drive did not answer in time")), o.timeoutMs ?? CUT_TIMEOUT_MS);
    child.stderr!.on("data", (d) => (err += String(d)));
    child.on("error", end);
    file.on("error", end);
    child.stdout!.pipe(file);
    let code: number | null | undefined;
    const both = () => {
      if (code === undefined || !file.writableFinished) return;
      end(code === 0 ? undefined : new Error("ssh exit " + code + ": " + err.trim().slice(0, 200)));
    };
    file.on("finish", both);
    child.on("close", (c) => {
      code = c;
      both();
    });
  });
}
