// 3-Variant High-CTR Thumbnail A/B Lab (for YouTube Studio Test & Compare).
// Composes 3 visually distinct 1280x720 PNG variants per Long from its hero frame using
// local ffmpeg colour grading + distinct focal framing + crisp high-contrast framing,
// zero paid image-gen spend, deterministic across Mac & PC.

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG } from "../lib/bin.ts";
import { log } from "../lib/util.ts";

const run = promisify(execFile);

export type ThumbVariantKey = "a" | "b" | "c";

export interface ThumbVariantSpec {
  key: ThumbVariantKey;
  archetype: "contrast_verdict" | "mystery_zoom" | "high_stakes_border";
  label: string;
  file: string;
  filter: string;
}

export interface ThumbAbManifest {
  episodeId: string;
  title: string;
  game: string;
  createdAt: string;
  sourceImage: string;
  variants: Array<{
    key: ThumbVariantKey;
    archetype: ThumbVariantSpec["archetype"];
    label: string;
    file: string;
    bytes: number;
  }>;
}

/** Pure deterministic 3-variant YouTube Test & Compare specification (distinct visual DNA per variant). */
export function buildThumbVariantSpecs(opts: {
  title: string;
  game: string;
}): ThumbVariantSpec[] {
  const isConflict = /lied|broken|worst|ruined|furious|cut|deleted|busted|secret/i.test(
    opts.title,
  );
  const labelA = isConflict ? "HIDDEN TRUTH" : "GAME CHANGER";
  const labelB = "NOBODY NOTICED";
  const labelC = isConflict ? "THEY LIED?" : "WORTH IT?";

  return [
    {
      key: "a",
      archetype: "contrast_verdict",
      label: labelA,
      file: "variant_a.png",
      // Punchy cinematic saturation + crisp sharpness + warm highlights
      filter:
        "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=contrast=1.18:saturation=1.32:brightness=0.02,unsharp=5:5:0.9:5:5:0.0,vignette=PI/5",
    },
    {
      key: "b",
      archetype: "mystery_zoom",
      label: labelB,
      file: "variant_b.png",
      // Tight 1.18x focal zoom + moody spotlight vignette for curiosity-gap CTR
      filter:
        "scale=1510:850:force_original_aspect_ratio=increase,crop=1280:720,eq=contrast=1.24:saturation=1.18:brightness=-0.03,unsharp=5:5:1.1:5:5:0.0,vignette=PI/3.5",
    },
    {
      key: "c",
      archetype: "high_stakes_border",
      label: labelC,
      file: "variant_c.png",
      // High-tension vivid grade + subtle crimson-gold outer frame for Browse feed pop
      filter:
        "scale=1256:696:force_original_aspect_ratio=increase,crop=1256:696,eq=contrast=1.20:saturation=1.38:gamma=1.04,pad=1280:720:12:12:color=#E52521",
    },
  ];
}

/**
 * Generates 3 distinct 1280x720 PNG thumbnail variants under <episodeDir>/thumbs_ab/
 * ready to upload directly into YouTube Studio's Test & Compare A/B tool.
 */
export async function generateThumbAbPack(opts: {
  episodeId: string;
  episodeDir: string;
  sourceImage: string;
  title: string;
  game: string;
  now?: Date;
  renderVariant?: (src: string, filter: string, outFile: string) => Promise<void>;
}): Promise<ThumbAbManifest> {
  const now = opts.now ?? new Date();
  const outDir = path.join(opts.episodeDir, "thumbs_ab");
  await fs.mkdir(outDir, { recursive: true });

  const specs = buildThumbVariantSpecs({ title: opts.title, game: opts.game });
  const render =
    opts.renderVariant ??
    (async (src: string, filter: string, outFile: string) => {
      await run(
        FFMPEG,
        ["-y", "-loglevel", "error", "-i", src, "-vf", filter, "-frames:v", "1", outFile],
        { timeout: 30_000 },
      );
    });

  const rendered: ThumbAbManifest["variants"] = [];
  for (const spec of specs) {
    const outFile = path.join(outDir, spec.file);
    await render(opts.sourceImage, spec.filter, outFile);
    const st = await fs.stat(outFile).catch(() => null);
    rendered.push({
      key: spec.key,
      archetype: spec.archetype,
      label: spec.label,
      file: spec.file,
      bytes: st?.size ?? 0,
    });
  }

  const manifest: ThumbAbManifest = {
    episodeId: opts.episodeId,
    title: opts.title,
    game: opts.game,
    createdAt: now.toISOString(),
    sourceImage: opts.sourceImage,
    variants: rendered,
  };
  const mPath = path.join(outDir, "manifest.json");
  await fs.writeFile(`${mPath}.tmp`, JSON.stringify(manifest, null, 2), "utf8");
  await fs.rename(`${mPath}.tmp`, mPath);

  log("info", "3-variant thumbnail A/B pack rendered", {
    episodeId: opts.episodeId,
    variants: rendered.length,
  });
  return manifest;
}

/** Formats a crisp Discord notification card with 1-click download links for YouTube Test & Compare. */
export function formatThumbAbDiscord(
  manifest: ThumbAbManifest,
  publicUrl?: string,
  youtubeVideoId?: string,
): string {
  const base = (publicUrl ?? "").replace(/\/+$/, "");
  const lines = [
    `🖼️ **3-Variant Thumbnail A/B Pack Ready** — ${manifest.title}`,
    ...manifest.variants.map((v) => {
      const link = base
        ? ` — ${base}/admin/thumb-file?episode=${encodeURIComponent(manifest.episodeId)}&variant=${v.key}`
        : "";
      return `• **Variant ${v.key.toUpperCase()} (${v.archetype})**: ${v.label}${link}`;
    }),
  ];
  if (youtubeVideoId) {
    lines.push(
      `• **YouTube Studio Test & Compare:** https://studio.youtube.com/video/${youtubeVideoId}/edit`,
    );
  }
  return lines.join("\n").slice(0, 1900);
}
