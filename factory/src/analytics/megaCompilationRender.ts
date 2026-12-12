// Automated YPP Mega-Compilation FFmpeg Video Assembler.
// Stitches a franchise's top-performing published MP4 episodes (from MegaCompilationBlueprint)
// into one seamless 25-55 minute broadcast-mastered 1080p MP4 (-14 LUFS loudness normalised,
// 30fps CFR, exact chapter timestamps + upload-ready metadata.json) at $0 cloud cost.

import { randomUUID } from "node:crypto";
import { normaliseLoudness } from "../qa/media.ts";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile as execFileCb } from "node:child_process";
import { promisify } from "node:util";
import type { MegaCompilationBlueprint } from "./megaCompilation.ts";

const execFile = promisify(execFileCb);

export interface CompilationRenderResult {
  franchise: string;
  slug: string;
  videoPath: string;
  metadataPath: string;
  chaptersUsed: number;
  estimatedMinutes: number;
  bytes: number;
}

export function compilationSlug(franchise: string, dateIso = new Date().toISOString().slice(0, 10)): string {
  const clean = franchise
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `mega-${clean || "gaming"}-${dateIso}`;
}

/** Builds a safe ffmpeg concat filtergraph scaling every chapter cleanly to 1920x1080@30fps + -14 LUFS audio. */
export function buildCompilationFfmpegArgs(
  inputFiles: readonly string[],
  outputPath: string,
  intermediate = false,
): string[] {
  const args: string[] = ["-y", "-loglevel", "error"];
  for (const f of inputFiles) {
    args.push("-i", f);
  }
  const vFilters: string[] = [];
  const concatInputs: string[] = [];
  for (let i = 0; i < inputFiles.length; i++) {
    vFilters.push(
      `[${i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#090b10,fps=30,setsar=1,format=yuv420p[v${i}]`,
    );
    vFilters.push(
      `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`,
    );
    concatInputs.push(`[v${i}][a${i}]`);
  }
  vFilters.push(
    `${concatInputs.join("")}concat=n=${inputFiles.length}:v=1:a=1[vout][araw]`,
  );
  if (!intermediate) vFilters.push(`[araw]loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);

  args.push(
    "-filter_complex",
    vFilters.join(";"),
    "-map",
    "[vout]",
    "-map",
    intermediate ? "[araw]" : "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    "-movflags",
    "+faststart",
    "-c:a",
    ...(intermediate ? ["alac"] : ["aac", "-b:a", "256k", "-ar", "48000"]),
    outputPath,
  );
  return args;
}

/** Assembles a MegaCompilationBlueprint into a broadcast-ready 1080p MP4 + YouTube metadata bundle. */
export async function renderMegaCompilation(opts: {
  blueprint: MegaCompilationBlueprint;
  resolveVideoPath: (episodeId: string) => Promise<string | null>;
  outDir: string;
  ffmpegBin?: string;
  runFfmpeg?: (bin: string, args: string[]) => Promise<void>;
}): Promise<CompilationRenderResult> {
  const inputs: string[] = [];
  const usedChapters = [];
  for (const ch of opts.blueprint.chapters) {
    const p = await opts.resolveVideoPath(ch.episodeId);
    if (p) {
      inputs.push(p);
      usedChapters.push(ch);
    }
  }
  if (inputs.length < 2) {
    throw new Error(`Need at least 2 local video files to assemble ${opts.blueprint.franchise} compilation (found ${inputs.length})`);
  }

  const slug = compilationSlug(opts.blueprint.franchise);
  const targetDir = path.join(opts.outDir, slug);
  await fs.mkdir(targetDir, { recursive: true });
  const videoPath = path.join(targetDir, `${slug}.mp4`);
  const metadataPath = path.join(targetDir, "metadata.json");

  const bin = opts.ffmpegBin || "ffmpeg";
  if (opts.runFfmpeg) {
    await opts.runFfmpeg(bin, buildCompilationFfmpegArgs(inputs, videoPath));
  } else {
    const raw = path.join(targetDir, ".assembly-" + randomUUID() + ".mp4");
    try {
      await execFile(bin, buildCompilationFfmpegArgs(inputs, raw, true), { timeout: 30 * 60_000 });
      await normaliseLoudness(raw, videoPath, -14);
    } finally {
      await fs.rm(raw, { force: true });
    }
  }

  const stat = await fs.stat(videoPath).catch(() => ({ size: 0 }));
  const metadata = {
    slug,
    franchise: opts.blueprint.franchise,
    title: opts.blueprint.suggestedTitle,
    description: [
      `Everything proven so far in ${opts.blueprint.franchise} — compiled into one uninterrupted guide.`,
      "",
      "CHAPTERS:",
      usedChapters.map((c) => `${c.timestamp} ${c.title}`).join("\n"),
      "",
      "Winding down tonight? Listen to calm 2-hour gaming lore on The Lodge Between Quests (@LodgeBetweenQuests).",
    ].join("\n"),
    chapters: usedChapters,
    estimatedMinutes: opts.blueprint.totalMinutes,
    estimatedYppHoursPer1kViews: opts.blueprint.estimatedYppHoursPer1kViews,
    renderedAt: new Date().toISOString(),
  };
  await fs.writeFile(metadataPath, JSON.stringify(metadata, null, 2), "utf8");

  return {
    franchise: opts.blueprint.franchise,
    slug,
    videoPath,
    metadataPath,
    chaptersUsed: usedChapters.length,
    estimatedMinutes: opts.blueprint.totalMinutes,
    bytes: stat.size,
  };
}
