// Multi-Language Auto-Dub Pack Builder (ES + PT-BR + DE + FR).
// Prefers $0 local GPU voice synthesis (RTX 4090 VoxCPM 2 via LOCAL_TTS_URL, cloning
// Martin's exact channel voice cross-lingually at zero ElevenLabs characters), falling
// back to ElevenLabs eleven_multilingual_v2 ONLY when local TTS is unavailable and
// remaining ElevenLabs quota stays safely above the 50,000-char English core reserve.

import fs from "node:fs/promises";
import path from "node:path";
import { fetchWithTimeout, log } from "../lib/util.ts";
import type { DubLanguage } from "./multilang.ts";

export interface DubCueItem {
  index: number;
  startSec: number;
  endSec: number;
  translatedText: string;
}

export const ELEVENLABS_ENGLISH_RESERVE_CHARS = 50_000;
export const DEFAULT_MULTILANG_MODEL = "eleven_multilingual_v2";

export interface DubBudgetDecision {
  allow: boolean;
  charsNeeded: number;
  remainingChars: number;
  reserveFloor: number;
  reason: string;
}

export interface DubPackManifest {
  episodeId: string;
  youtubeVideoId: string;
  language: DubLanguage;
  createdAt: string;
  charCount: number;
  provider: "local_gpu_voxcpm" | "elevenlabs" | "none";
  status: "ready_for_synth" | "synthesised" | "skipped_budget";
  audioFile?: string;
  cues: DubCueItem[];
}

/** Pure budget guard: never lets multi-language dubbing eat into the English core character reserve. */
export function evaluateDubCharBudget(opts: {
  cues: readonly { translatedText: string }[];
  remainingElevenLabsChars: number;
  reserveFloor?: number;
}): DubBudgetDecision {
  const reserveFloor = opts.reserveFloor ?? ELEVENLABS_ENGLISH_RESERVE_CHARS;
  const charsNeeded = opts.cues.reduce(
    (sum, c) => sum + c.translatedText.trim().length,
    0,
  );
  const after = opts.remainingElevenLabsChars - charsNeeded;
  if (charsNeeded === 0) {
    return {
      allow: false,
      charsNeeded: 0,
      remainingChars: opts.remainingElevenLabsChars,
      reserveFloor,
      reason: "no translated cue text to synthesise",
    };
  }
  if (after < reserveFloor) {
    return {
      allow: false,
      charsNeeded,
      remainingChars: opts.remainingElevenLabsChars,
      reserveFloor,
      reason: `would drop ElevenLabs balance (${opts.remainingElevenLabsChars}) below ${reserveFloor}-char English reserve`,
    };
  }
  return {
    allow: true,
    charsNeeded,
    remainingChars: opts.remainingElevenLabsChars,
    reserveFloor,
    reason: `safe (${after.toLocaleString()} chars remain after dub)`,
  };
}

/**
 * Builds a persisted dub pack under data/dubs/<episodeId>/<lang>/dub-pack.json.
 * When `synthesise` is true:
 *  1. Tries $0 local RTX 4090 VoxCPM 2 (`localTtsUrl` + `localVoiceId`) FIRST (zero ElevenLabs spend).
 *  2. Falls back to ElevenLabs `eleven_multilingual_v2` only if local is unavailable AND balance stays above 50k chars.
 */
export async function buildDubPack(opts: {
  dataDir: string;
  episodeId: string;
  youtubeVideoId: string;
  language: DubLanguage;
  cues: DubCueItem[];
  remainingElevenLabsChars: number;
  localTtsUrl?: string;
  localVoiceId?: string;
  elevenLabsApiKey?: string;
  voiceId?: string;
  synthesise?: boolean;
  fetchFn?: typeof fetch;
  now?: Date;
}): Promise<DubPackManifest> {
  const now = opts.now ?? new Date();
  const dir = path.join(opts.dataDir, "dubs", opts.episodeId, opts.language);
  await fs.mkdir(dir, { recursive: true });

  const fullText = opts.cues
    .map((c) => c.translatedText.trim())
    .filter(Boolean)
    .join(" ");
  const charCount = fullText.length;

  const budget = evaluateDubCharBudget({
    cues: opts.cues,
    remainingElevenLabsChars: opts.remainingElevenLabsChars,
  });

  const manifest: DubPackManifest = {
    episodeId: opts.episodeId,
    youtubeVideoId: opts.youtubeVideoId,
    language: opts.language,
    createdAt: now.toISOString(),
    charCount,
    provider: "none",
    status: opts.localTtsUrl || budget.allow ? "ready_for_synth" : "skipped_budget",
    cues: opts.cues,
  };

  const doFetch =
    opts.fetchFn ??
    ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(String(url), init, 180_000));

  // 1. $0 Local GPU VoxCPM 2 synthesis FIRST (zero ElevenLabs characters spent)
  if (opts.synthesise && charCount > 0 && opts.localTtsUrl && opts.localVoiceId) {
    try {
      const base = opts.localTtsUrl.replace(/\/+$/, "");
      const res = await doFetch(
        `${base}/v1/text-to-speech/${encodeURIComponent(opts.localVoiceId)}/with-timestamps`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            text: fullText,
            output_format: "mp3_44100_128",
          }),
        },
      );
      if (!res.ok) throw new Error(`local VoxCPM HTTP ${res.status}`);
      const payload = (await res.json()) as { audio_base64?: string };
      if (!payload.audio_base64) {
        throw new Error("local VoxCPM returned empty audio_base64");
      }
      const audioBuf = Buffer.from(payload.audio_base64, "base64");
      if (audioBuf.length < 10) {
        throw new Error("local VoxCPM returned truncated audio");
      }
      const audioFile = path.join(dir, `dub_${opts.language}.mp3`);
      await fs.writeFile(audioFile, audioBuf);
      manifest.audioFile = audioFile;
      manifest.provider = "local_gpu_voxcpm";
      manifest.status = "synthesised";
      log("info", "multilang dub track synthesised on local GPU VoxCPM ($0)", {
        episodeId: opts.episodeId,
        language: opts.language,
        chars: charCount,
        bytes: audioBuf.length,
      });
    } catch (err) {
      log("warn", "local GPU VoxCPM dub synthesis failed; checking ElevenLabs reserve", {
        episodeId: opts.episodeId,
        language: opts.language,
        error: (err as Error)?.message?.slice(0, 180) ?? String(err),
      });
    }
  }

  // 2. Fallback to ElevenLabs multilingual v2 only if local did not synthesise AND within 50k reserve
  if (
    manifest.status !== "synthesised" &&
    budget.allow &&
    opts.synthesise &&
    opts.elevenLabsApiKey &&
    opts.voiceId
  ) {
    const res = await doFetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": opts.elevenLabsApiKey,
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: fullText,
          model_id: DEFAULT_MULTILANG_MODEL,
          voice_settings: { stability: 0.45, similarity_boost: 0.78 },
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`ElevenLabs dub HTTP ${res.status}`);
    }
    const audioBuf = Buffer.from(await res.arrayBuffer());
    const audioFile = path.join(dir, `dub_${opts.language}.mp3`);
    await fs.writeFile(audioFile, audioBuf);
    manifest.audioFile = audioFile;
    manifest.provider = "elevenlabs";
    manifest.status = "synthesised";
    log("info", "multilang dub track synthesised", {
      episodeId: opts.episodeId,
      language: opts.language,
      chars: budget.charsNeeded,
      bytes: audioBuf.length,
    });
  }

  const out = path.join(dir, "dub-pack.json");
  await fs.writeFile(`${out}.tmp`, JSON.stringify(manifest, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);
  return manifest;
}
