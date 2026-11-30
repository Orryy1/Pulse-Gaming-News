// Multi-Language Auto-Dub Pack Builder (ES + PT-BR) with strict ElevenLabs Character Reserve.
// Closes the last mile from DubQueueJob detection -> translated cues -> budget-guarded
// ElevenLabs multilingual v2 voice synthesis (preserving a 50,000-char safety floor for English).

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
  status: "ready_for_synth" | "synthesised" | "skipped_budget";
  audioFile?: string;
  cues: Array<{
    index: number;
    startSec: number;
    endSec: number;
    translatedText: string;
  }>;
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
 * Optionally synthesises the MP3 via ElevenLabs eleven_multilingual_v2 when enabled & within reserve.
 */
export async function buildDubPack(opts: {
  dataDir: string;
  episodeId: string;
  youtubeVideoId: string;
  language: DubLanguage;
  cues: DubCueItem[];
  remainingElevenLabsChars: number;
  elevenLabsApiKey?: string;
  voiceId?: string;
  synthesise?: boolean;
  fetchFn?: typeof fetch;
  now?: Date;
}): Promise<DubPackManifest> {
  const now = opts.now ?? new Date();
  const dir = path.join(opts.dataDir, "dubs", opts.episodeId, opts.language);
  await fs.mkdir(dir, { recursive: true });

  const budget = evaluateDubCharBudget({
    cues: opts.cues,
    remainingElevenLabsChars: opts.remainingElevenLabsChars,
  });

  const manifest: DubPackManifest = {
    episodeId: opts.episodeId,
    youtubeVideoId: opts.youtubeVideoId,
    language: opts.language,
    createdAt: now.toISOString(),
    charCount: budget.charsNeeded,
    status: budget.allow ? "ready_for_synth" : "skipped_budget",
    cues: opts.cues,
  };

  if (
    budget.allow &&
    opts.synthesise &&
    opts.elevenLabsApiKey &&
    opts.voiceId
  ) {
    const fullText = opts.cues.map((c) => c.translatedText.trim()).join(" ");
    const doFetch =
      opts.fetchFn ??
      ((url: string | URL | Request, init?: RequestInit) =>
        fetchWithTimeout(String(url), init, 90_000));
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
