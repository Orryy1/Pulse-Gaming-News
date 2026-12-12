// SHORT_PIP (owner, 9 Dec 2026: "content aware visualisations everywhere"): a Short's picture-in-picture group never
// covers a face. For each group the pipeline samples the frames it will sit over (every half second, and every shot
// it overlaps, including the few frames the clean frame may move it by), takes the picture each one shows from the
// plan (a clip at its trim point, or a still), asks Apple Vision (the Mac mini) where the faces are, maps them into
// the upright frame the way Background.tsx draws that picture (full bleed, or in the full chrome's framed panel), and
// puts the group on the side no face is under (src/render/mentions.ts pipAnchor); with a face under both sides the
// group is left out. Where no face can be read (off the Mac, or Vision failed) the group keeps its usual place, and
// says so.

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG } from "../lib/bin.ts";
import { pipAnchor, type MentionSlot } from "../render/mentions.ts";
import { CLIP_ZOOM, cropAt, type ClipCrop } from "../render/smartcrop.ts";

const run = promisify(execFile);

type Box = { x: number; y: number; w: number; h: number };

/** What Vision read in one picture: its size and the faces (fractions of the picture, origin top-left). */
export interface FacesRead {
  width?: number;
  height?: number;
  faces: Box[];
}

/**
 * How a picture fills the upright frame: its aspect, where the crop centres across (0-1) and the zoom on it; inside
 * `panel` (px in the 1080 x 1920 frame) when it is drawn in the full chrome's framed panel, else full bleed.
 */
export interface FrameFit {
  aspect: number;
  cx: number;
  zoom: number;
  /** The zoom's origin down the picture (0-1, default the middle): a face-top crop (FACE_TOP_CROP) zooms about it. */
  oy?: number;
  panel?: { x: number; y: number; w: number; h: number };
}

/** The full chrome's framed panel (Background.tsx FramedFootage: 16 px in, from the hero band's top, 740 high). */
export const FRAMED_PANEL = { x: 16, y: 360, w: 1048, h: 740 };

/**
 * A box in a picture (fractions, origin top-left) as fractions of the upright frame that shows it (pure): the picture
 * is cover-fitted to the frame (or the panel), centred across at `cx` (kept inside the picture) and down the middle,
 * then zoomed about the centre. Undefined when the box is wholly off screen; otherwise clipped to what shows.
 */
export function boxInFrame(b: Box, fit: FrameFit): Box | undefined {
  const area = fit.panel ?? { x: 0, y: 0, w: 1080, h: 1920 };
  const areaAspect = area.w / area.h;
  const a = Math.max(0.01, fit.aspect);
  const z = Math.max(1, fit.zoom);
  // The share of the picture's width and height the area shows.
  const vw = (a >= areaAspect ? areaAspect / a : 1) / z;
  const vh = (a >= areaAspect ? 1 : a / areaAspect) / z;
  const cx = Math.min(1 - vw / 2, Math.max(vw / 2, fit.cx));
  const left = cx - vw / 2;
  const top = (fit.oy ?? 0.5) * (1 - vh);
  const x0 = Math.max(0, (b.x - left) / vw);
  const y0 = Math.max(0, (b.y - top) / vh);
  const x1 = Math.min(1, (b.x + b.w - left) / vw);
  const y1 = Math.min(1, (b.y + b.h - top) / vh);
  if (x1 <= x0 || y1 <= y0) return undefined;
  // From the area's fractions to the frame's.
  return {
    x: (area.x + x0 * area.w) / 1080,
    y: (area.y + y0 * area.h) / 1920,
    w: ((x1 - x0) * area.w) / 1080,
    h: ((y1 - y0) * area.h) / 1920,
  };
}

/** One sampled frame of a group: the picture file to read and how the frame shows it. */
export interface PipSample {
  frame: number;
  file?: string;
  /** Seconds into a clip file (a still has none). */
  at?: number;
  fit?: FrameFit;
  /** The fit's aspect is a guess (a clip with no smart crop): Vision's own size of the frame replaces it. */
  guessed?: boolean;
}

type PlanShot = {
  start: number;
  end: number;
  framed?: boolean;
  media: { type: string; index?: number; trimFrom?: number };
};

/**
 * What a frame of the Short shows (pure): the clip at its trim point (crop centre and zoom as Background.tsx's Clip
 * draws it) or the still (cover-fitted, centred on its focus as focusPosition does), full bleed, or in the framed
 * panel for a framed shot in the full chrome (a clean Short draws every shot full bleed); nothing for a card.
 */
export function sampleAt(
  frame: number,
  plan: { fps: number; shots: PlanShot[] },
  clips: Array<{ file: string; crop?: ClipCrop; aspect?: number }>,
  images: Array<{ file: string; aspect?: number; focusX?: number; fillFile?: string }>,
  dir: string,
  clean = true,
): PipSample {
  const shot = plan.shots.find((s) => frame >= s.start && frame < s.end);
  if (!shot) return { frame };
  const i = shot.media.index ?? -1;
  const panel = shot.framed && !clean ? { panel: FRAMED_PANEL } : {};
  if (shot.media.type === "clip" && clips[i]) {
    const c = clips[i]!;
    const at = ((shot.media.trimFrom ?? 0) + (frame - shot.start)) / plan.fps;
    const aspect = c.crop?.aspect ?? c.aspect;
    // A framed clip has no smart crop (Background.tsx: crop only full bleed); the clip zoom is on either way.
    const cx =
      !shot.framed || clean
        ? c.crop?.path.length
          ? cropAt(c.crop.path, at)
          : 0.5
        : 0.5;
    return {
      frame,
      file: path.resolve(dir, c.file),
      at,
      fit: {
        aspect: aspect ?? 16 / 9,
        cx,
        zoom: CLIP_ZOOM,
        ...(c.crop?.y !== undefined && (!shot.framed || clean) ? { oy: c.crop.y / 100 } : {}),
        ...panel,
      },
      ...(aspect ? {} : { guessed: true }),
    };
  }
  if (shot.media.type === "image" && images[i]) {
    const im = images[i]!;
    const a = im.aspect ?? 16 / 9;
    // In the full chrome a framed still is drawn centred in the panel (no focus offset); with FILL_FRAME its filled
    // version fills the frame and the original sits full width from the panel's top (Background.tsx).
    const framedChrome = !!shot.framed && !clean;
    const fit = framedChrome
      ? im.fillFile
        ? { aspect: a, cx: 0.5, zoom: 1, panel: { x: 0, y: FRAMED_PANEL.y, w: 1080, h: Math.round(1080 / a) } }
        : { aspect: a, cx: 0.5, zoom: 1, ...panel }
      : { aspect: a, cx: im.focusX ?? 0.5, zoom: 1 };
    return {
      frame,
      file: path.resolve(dir, im.file),
      fit,
      ...(im.aspect ? {} : { guessed: true }),
    };
  }
  return { frame };
}

/**
 * The frames a group is checked on (pure): every half second from its start to a little past its end (the clean frame
 * may move it up to 12 frames on), plus the middle of every shot it overlaps, so no shot under it goes unread.
 */
export function sampleFrames(
  from: number,
  to: number,
  shots: Array<{ start: number; end: number }> = [],
  late = 12,
): number[] {
  const end = Math.max(from + 1, to + late);
  const out = new Set<number>();
  for (let f = from; f < end; f += 15) out.add(f);
  out.add(end - 1);
  for (const s of shots)
    if (s.start < end && s.end > from)
      out.add(
        Math.round((Math.max(s.start, from) + Math.min(s.end, end) - 1) / 2),
      );
  return [...out].sort((a, b) => a - b);
}

export interface PipFaceReport {
  key: string;
  label: string;
  from: number;
  to: number;
  /** "right" or "left" (placed clear of faces), "left out" (a face under both sides) or "not read" (kept as placed). */
  result: "right" | "left" | "left out" | "not read";
  faces: number;
}

/** Saves one frame of a video file as a small JPEG; false when it could not. */
async function grabFrame(
  file: string,
  at: number,
  out: string,
): Promise<boolean> {
  try {
    await run(
      FFMPEG,
      [
        "-v",
        "error",
        "-y",
        "-ss",
        at.toFixed(3),
        "-i",
        file,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        out,
      ],
      {
        timeout: 60_000,
      },
    );
    return !!(await fs.stat(out).catch(() => undefined))?.size;
  } catch {
    return false;
  }
}

/**
 * A Short's picture-in-picture groups kept clear of faces (network-free; Apple Vision through `readFaces`). Other
 * insets pass unchanged; a group whose frames could not all be read keeps its place. Never throws for one picture.
 */
export async function pipFaceAnchors(o: {
  slots: MentionSlot[];
  plan: { fps: number; shots: PlanShot[] };
  clips: Array<{ file: string; crop?: ClipCrop; aspect?: number }>;
  images: Array<{ file: string; aspect?: number; focusX?: number; fillFile?: string }>;
  dir: string;
  /** Whether the Short is drawn in the clean frame (every shot full bleed) or the full chrome (framed panels). */
  clean?: boolean;
  readFaces: (files: string[]) => Promise<Map<string, FacesRead>>;
  /** Whether faces can be read at all here (off the Mac they cannot): no frame is saved when they cannot. */
  ready?: () => Promise<boolean>;
  /** Saves a clip's frame (tests swap it). */
  grab?: (file: string, at: number, out: string) => Promise<boolean>;
}): Promise<{ slots: MentionSlot[]; report: PipFaceReport[] }> {
  const groups = o.slots.filter((s) => s.m.kind === "hardware");
  if (!groups.length) return { slots: o.slots, report: [] };
  const unread = (): { slots: MentionSlot[]; report: PipFaceReport[] } => ({
    slots: o.slots,
    report: groups.map((g) => ({
      key: g.key,
      label: g.m.label ?? g.m.key,
      from: g.from,
      to: g.to,
      result: "not read",
      faces: 0,
    })),
  });
  if (o.ready && !(await o.ready().catch(() => false))) return unread();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-pipfaces-"));
  try {
    const grab = o.grab ?? grabFrame;
    const samples = new Map<string, Array<PipSample & { read?: string }>>();
    for (const g of groups) {
      const list: Array<PipSample & { read?: string }> = [];
      for (const f of sampleFrames(g.from, g.to, o.plan.shots)) {
        const s = sampleAt(
          f,
          o.plan,
          o.clips,
          o.images,
          o.dir,
          o.clean ?? true,
        );
        if (s.file && s.at !== undefined) {
          const out = path.join(tmp, `${g.key}_${f}.jpg`);
          list.push({
            ...s,
            ...((await grab(s.file, s.at, out)) ? { read: out } : {}),
          });
        } else list.push({ ...s, ...(s.file ? { read: s.file } : {}) });
      }
      samples.set(g.key, list);
    }
    const files = [
      ...new Set(
        [...samples.values()].flat().flatMap((s) => (s.read ? [s.read] : [])),
      ),
    ];
    const faces = files.length
      ? await o.readFaces(files)
      : new Map<string, FacesRead>();
    const report: PipFaceReport[] = [];
    const out: MentionSlot[] = [];
    for (const sl of o.slots) {
      if (sl.m.kind !== "hardware") {
        out.push(sl);
        continue;
      }
      const list = samples.get(sl.key) ?? [];
      const base = {
        key: sl.key,
        label: sl.m.label ?? sl.m.key,
        from: sl.from,
        to: sl.to,
      };
      // A frame with a picture that could not be read (no frame saved, or Vision had no answer): not checked.
      if (list.some((s) => s.file && (!s.read || !faces.has(s.read)))) {
        report.push({ ...base, result: "not read", faces: 0 });
        out.push(sl);
        continue;
      }
      const inFrame = list.flatMap((s) => {
        const r = s.read ? faces.get(s.read) : undefined;
        if (!r || !s.fit) return [];
        // A guessed shape gives way to the picture's own, as Vision read it (an upright or 4:3 clip).
        const fit =
          s.guessed && r.width && r.height
            ? { ...s.fit, aspect: r.width / r.height }
            : s.fit;
        return r.faces.flatMap((b) => boxInFrame(b, fit) ?? []);
      });
      const anchor = pipAnchor(sl.m.pictures, inFrame);
      report.push({
        ...base,
        result: anchor ?? "left out",
        faces: inFrame.length,
      });
      if (anchor) out.push({ ...sl, anchor });
    }
    return { slots: out, report };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}
