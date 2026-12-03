// SHORT_EDGE_READ: source subtitles cut off along the bottom of a finished Short, read by the machine's own OCR (free,
// local, up when the PC's vision relay is not). On 2 Dec 2026 "GTA 6 Can You Sell Weapons?" went out with a swearing
// cutscene subtitle along its bottom edge in the first four seconds: that clip came by a route with no edge screen and
// the vision check's sampled frames fell between the lines. Only times on a source
// clip count (a still or a graphic is not swapped by a retry). Cutdowns and gameplay Shorts render elsewhere: not read.

import fs from "node:fs/promises";
import path from "node:path";
import { runCapped } from "../lib/child.ts";
import { FFMPEG } from "../lib/bin.ts";
import { errorMessage, log } from "../lib/util.ts";
import { readText, type OcrPage } from "../assets/ocr.ts";

/** The strip read, as a share of the height. */
export const EDGE_READ_STRIP = 0.08;
/** A word whose bottom is past this share of the strip runs into the frame's edge. */
export const EDGE_READ_TOUCH = 0.965;
export const EDGE_READ_STEP = 0.5;

/** Whether a strip shows a line of lettering that runs into the bottom edge. Cut letters read as nonsense, so any count. */
export function edgeLine(page: OcrPage): { words: number; letters: number } {
  const hits = page.height
    ? page.words.filter((w) => (w.y + w.h) / page.height >= EDGE_READ_TOUCH && w.text.replace(/[^\p{L}]/gu, "").length >= 2)
    : [];
  return {
    words: hits.length,
    letters: hits.reduce((n, w) => n + w.text.replace(/[^\p{L}]/gu, "").length, 0),
  };
}

/** The sample indices that fault: a line of several words, or a single long word that stays for two samples. */
export function edgeFaults(pages: ReadonlyArray<OcrPage | undefined>): number[] {
  const lines = pages.map((p) => (p ? edgeLine(p) : { words: 0, letters: 0 }));
  const word = (i: number) => (lines[i]?.letters ?? 0) >= 4;
  return lines.flatMap((l, i) =>
    (l.words >= 2 && l.letters >= 6) || (word(i) && (word(i - 1) || word(i + 1))) ? [i] : [],
  );
}

/**
 * Seconds into the finished Short where a cut-off line shows, exact to the frame (every fps/2th frame is read, so a cut
 * never blames the clip before it). Any failure, or no OCR here: none, and the log says it was not read.
 */
export async function renderedEdgeText(
  video: string,
  dir: string,
  fps: number,
  read: (files: string[]) => Promise<Map<string, OcrPage>> = (files) => readText(files),
): Promise<number[]> {
  const work = path.join(dir, "edge");
  const step = Math.max(1, Math.round(fps * EDGE_READ_STEP));
  try {
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    await runCapped(FFMPEG, [
      "-hide_banner", "-loglevel", "error", "-i", video,
      "-vf", `select=not(mod(n\\,${step})),crop=iw:trunc(ih*${EDGE_READ_STRIP}/2)*2:0:ih-oh`,
      "-fps_mode", "vfr", "-q:v", "3", path.join(work, "e%03d.jpg"),
    ]);
    const files = (await fs.readdir(work)).filter((f) => f.endsWith(".jpg")).sort().map((f) => path.join(work, f));
    if (!files.length) return [];
    const pages = await read(files);
    if (!pages.size) log("info", "Short's bottom edge not read: no picture text came back", { video });
    return edgeFaults(files.map((f) => pages.get(f))).map((i) => (i * step) / fps);
  } catch (err) {
    log("warn", "Short's bottom edge not read", { video, error: errorMessage(err) });
    return [];
  } finally {
    await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The shots on screen at those times. */
export function shotsAt<S extends { start: number; end: number }>(shots: readonly S[], fps: number, times: readonly number[]): S[] {
  return shots.filter((s) => times.some((t) => t * fps >= s.start - 0.01 && t * fps < s.end - 0.01));
}
