// Wave 15: Local Real-ESRGAN upscaler with zero-failure broadcast-grade FFmpeg Lanczos + unsharp fallback.
// Complements src/assets/upscale.ts (PC orchestrator upscaler) when running offline or locally on pulse-mac.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, constants } from "node:fs/promises";

const execFileAsync = promisify(execFile);

export type UpscalerBackend = "realesrgan-ncnn-vulkan" | "ffmpeg-lanczos";

export interface UpscaleOptions {
  targetWidth?: number;
  targetHeight?: number;
  scale?: 2 | 3 | 4;
  binaryPath?: string;
  modelName?: string;
  forceBackend?: UpscalerBackend;
}

export interface UpscaleResult {
  backend: UpscalerBackend;
  outputPath: string;
  upscaled: boolean;
}

async function isExecutable(bin: string): Promise<boolean> {
  if (!bin) return false;
  try {
    await access(bin, constants.X_OK);
    return true;
  } catch {
    try {
      const cmd = process.platform === "win32" ? "where" : "which";
      await execFileAsync(cmd, [bin], { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }
}

export async function detectUpscalerBackend(binaryPath?: string): Promise<UpscalerBackend> {
  const candidate = binaryPath || process.env.REALESRGAN_BIN || "realesrgan-ncnn-vulkan";
  if (await isExecutable(candidate)) {
    return "realesrgan-ncnn-vulkan";
  }
  return "ffmpeg-lanczos";
}

export function buildRealEsrganArgs(
  inputPath: string,
  outputPath: string,
  opts: { scale?: 2 | 3 | 4; modelName?: string } = {},
): string[] {
  const scale = opts.scale ?? 2;
  const model = opts.modelName ?? "realesrgan-x4plus";
  return ["-i", inputPath, "-o", outputPath, "-s", String(scale), "-n", model];
}

export function buildFfmpegUpscaleArgs(
  inputPath: string,
  outputPath: string,
  opts: { targetWidth?: number; targetHeight?: number } = {},
): string[] {
  const w = Math.max(640, Math.round(opts.targetWidth ?? 1920));
  const h = Math.max(360, Math.round(opts.targetHeight ?? 1080));
  const vf = `scale='max(iw,${w})':'max(ih,${h})':force_original_aspect_ratio=increase:flags=lanczos,unsharp=5:5:0.75:5:5:0.0`;
  return ["-y", "-hide_banner", "-loglevel", "error", "-i", inputPath, "-vf", vf, "-frames:v", "1", outputPath];
}

export async function upscaleStillIfSmall(
  inputPath: string,
  outputPath: string,
  sourceDims: { width: number; height: number },
  opts: UpscaleOptions = {},
): Promise<UpscaleResult> {
  const targetWidth = opts.targetWidth ?? 1920;
  const targetHeight = opts.targetHeight ?? 1080;

  if (sourceDims.width >= targetWidth && sourceDims.height >= targetHeight) {
    return {
      backend: opts.forceBackend ?? "ffmpeg-lanczos",
      outputPath: inputPath,
      upscaled: false,
    };
  }

  const backend = opts.forceBackend ?? (await detectUpscalerBackend(opts.binaryPath));
  if (backend === "realesrgan-ncnn-vulkan") {
    const bin = opts.binaryPath || process.env.REALESRGAN_BIN || "realesrgan-ncnn-vulkan";
    try {
      await execFileAsync(bin, buildRealEsrganArgs(inputPath, outputPath, opts), { timeout: 60_000 });
      return { backend, outputPath, upscaled: true };
    } catch {
      // Never fail a render due to driver quirk — fall through to FFmpeg Lanczos.
    }
  }

  await execFileAsync("ffmpeg", buildFfmpegUpscaleArgs(inputPath, outputPath, { targetWidth, targetHeight }), {
    timeout: 30_000,
  });
  return { backend: "ffmpeg-lanczos", outputPath, upscaled: true };
}
