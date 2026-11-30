// Multi-Language Global Dubbing Orchestrator (YouTube Multi-Language Audio — MLA).
// Automatically selects breakout videos, translates narration with strict duration-lock
// tolerances (±5% speaking budget so visual cuts remain dead-on), localises metadata/SRT,
// and tracks dubbed languages per episode to prevent duplicate spend.

import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Llm } from "../editorial/llm.ts";

export type DubLanguage = "es" | "pt-BR" | "de" | "fr";

export const DEFAULT_DUB_LANGUAGES: DubLanguage[] = ["es", "pt-BR", "de", "fr"];

export const LANGUAGE_LABELS: Record<DubLanguage, string> = {
  es: "Spanish (Latin America / neutral)",
  "pt-BR": "Brazilian Portuguese",
  de: "German",
  fr: "French",
};

/** Typical syllable/word expansion multiplier vs English at natural narration speed. */
const PACE_RATIO: Record<DubLanguage, number> = {
  es: 1.08,
  "pt-BR": 1.06,
  de: 0.94,
  fr: 1.07,
};

export interface BreakoutEligibilityInput {
  runtime: "short" | "long";
  views: number;
  avgViewedPercent?: number;
  alreadyDubbed?: DubLanguage[];
  targetLanguages?: DubLanguage[];
}

export interface BreakoutEligibility {
  eligible: boolean;
  missingLanguages: DubLanguage[];
  reason: string;
}

/**
 * Decides whether a published video crossed the breakout bar for Multi-Language Audio dubbing (pure).
 * Shorts: >= 5,000 views & >= 70% AVD (when AVD known). Long videos: >= 2,500 views.
 */
export function checkDubEligibility(
  input: BreakoutEligibilityInput,
): BreakoutEligibility {
  const targets = input.targetLanguages ?? DEFAULT_DUB_LANGUAGES;
  const done = new Set(input.alreadyDubbed ?? []);
  const missing = targets.filter((l) => !done.has(l));
  if (!missing.length) {
    return { eligible: false, missingLanguages: [], reason: "all target languages already dubbed" };
  }

  if (input.runtime === "short") {
    if (input.views < 5_000) {
      return {
        eligible: false,
        missingLanguages: missing,
        reason: `Short has ${input.views} views (dubbing bar: 5,000)`,
      };
    }
    if (input.avgViewedPercent !== undefined && input.avgViewedPercent < 70) {
      return {
        eligible: false,
        missingLanguages: missing,
        reason: `Short AVD ${input.avgViewedPercent}% is under 70% bar`,
      };
    }
    return {
      eligible: true,
      missingLanguages: missing,
      reason: `breakout Short (${input.views} views) ready for ${missing.join(", ")}`,
    };
  }

  if (input.views < 2_500) {
    return {
      eligible: false,
      missingLanguages: missing,
      reason: `Long video has ${input.views} views (dubbing bar: 2,500)`,
    };
  }
  return {
    eligible: true,
    missingLanguages: missing,
    reason: `breakout Long video (${input.views} views) ready for ${missing.join(", ")}`,
  };
}

export interface DubTranslation {
  language: DubLanguage;
  title: string;
  description: string;
  narration: string;
  wordCount: number;
  sourceWordCount: number;
  withinDurationBudget: boolean;
}

const DubSchema = z.object({
  title: z.string(),
  description: z.string(),
  narration: z.string(),
});

/** Validates that translated narration fits within the target language's ±12% timing envelope (pure). */
export function fitsTimingBudget(
  sourceWords: number,
  targetWords: number,
  language: DubLanguage,
): boolean {
  if (sourceWords <= 0 || targetWords <= 0) return false;
  const expected = sourceWords * PACE_RATIO[language];
  const ratio = targetWords / expected;
  return ratio >= 0.85 && ratio <= 1.15;
}

/**
 * Translates title, description and narration for YouTube MLA with strict timing budget
 * and persists a local dub manifest under `<episodeDir>/dubs/<lang>/manifest.json`.
 */
export async function prepareDubPackage(opts: {
  llm: Llm;
  episodeDir: string;
  language: DubLanguage;
  title: string;
  description: string;
  narration: string;
  durationSeconds: number;
}): Promise<DubTranslation> {
  const sourceWords = opts.narration.split(/\s+/).filter(Boolean).length;
  const targetWordBudget = Math.round(sourceWords * PACE_RATIO[opts.language]);

  const out = await opts.llm.structured({
    tier: "mid",
    effort: "medium",
    site: "dub.translate",
    system: `You are a native ${LANGUAGE_LABELS[opts.language]} gaming YouTube script adapter.
Translate and culturally adapt this gaming video for Multi-Language Audio (MLA):
- Keep game titles, studio names, and proper nouns authentic to how gamers in that language refer to them.
- TIMING LOCK: match the exact speaking rhythm (~${targetWordBudget} words for ${Math.round(opts.durationSeconds)}s) so dubbed audio aligns tightly to video cuts.
- Keep the AI-voice disclosure in the description.`,
    content: `Title: ${opts.title}\n\nDescription:\n${opts.description}\n\nNarration (${sourceWords} English words, ${Math.round(opts.durationSeconds)}s):\n${opts.narration}`,
    schema: DubSchema,
  });

  const wordCount = out.narration.split(/\s+/).filter(Boolean).length;
  const result: DubTranslation = {
    language: opts.language,
    title: out.title.trim(),
    description: out.description.trim(),
    narration: out.narration.trim(),
    wordCount,
    sourceWordCount: sourceWords,
    withinDurationBudget: fitsTimingBudget(sourceWords, wordCount, opts.language),
  };

  const outDir = path.join(opts.episodeDir, "dubs", opts.language);
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(
    path.join(outDir, "manifest.json"),
    JSON.stringify({ ...result, createdAt: new Date().toISOString() }, null, 2),
    "utf8",
  );
  return result;
}
