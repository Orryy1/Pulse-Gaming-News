// SHORT_EDGE_READ: source subtitles cut off along the bottom of a finished Short, read by the machine's own OCR (free,
// local, up when the PC's vision relay is not). On 2 Dec 2026 "GTA 6 Can You Sell Weapons?" went out with a swearing
// cutscene subtitle along its bottom edge in the first four seconds: that clip came by a route with no edge screen and
// the vision check's sampled frames fell between the lines. Nothing of Pulse's is drawn in this strip.

import fs from "node:fs/promises";
import path from "node:path";
import { runCapped } from "../lib/child.ts";
import { FFMPEG } from "../lib/bin.ts";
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

/** Seconds into the finished Short where a cut-off line shows. Any failure, or no OCR here: none. */
export async function renderedEdgeText(
  video: string,
  dir: string,
  read: (files: string[]) => Promise<Map<string, OcrPage>> = (files) => readText(files),
): Promise<number[]> {
  const work = path.join(dir, "edge");
  try {
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    await runCapped(FFMPEG, [
      "-hide_banner", "-loglevel", "error", "-i", video,
      "-vf", `fps=${1 / EDGE_READ_STEP},crop=iw:trunc(ih*${EDGE_READ_STRIP}/2)*2:0:ih-oh`,
      "-q:v", "3", path.join(work, "e%03d.jpg"),
    ]);
    const files = (await fs.readdir(work)).filter((f) => f.endsWith(".jpg")).sort().map((f) => path.join(work, f));
    if (!files.length) return [];
    const pages = await read(files);
    return edgeFaults(files.map((f) => pages.get(f))).map((i) => i * EDGE_READ_STEP);
  } catch {
    return [];
  } finally {
    await fs.rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The shots on screen at those times (a sample's frame may fall either side of a cut: both are taken). */
export function shotsAt<S extends { start: number; end: number }>(shots: readonly S[], fps: number, times: readonly number[]): S[] {
  return shots.filter((s) => times.some((t) => t >= s.start / fps - 0.05 && t < s.end / fps));
}
