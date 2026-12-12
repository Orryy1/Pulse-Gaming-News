// Title & Thumbnail-First Packaging Gate (the MrBeast / Veritasium rule).
// Evaluates and scores packaging concepts BEFORE spending LLM/TTS/render tokens
// on scripting and production, killing weak or answer-leaking premises at birth.

import { z } from "zod";
import type { Llm } from "../editorial/llm.ts";

export interface PackagingConcept {
  title: string;
  thumbText: string;
  visualHook: string;
  angle: "curiosity" | "conflict" | "versus" | "shock_stat" | "tested_live";
}

export interface PackagingAudit {
  concept: PackagingConcept;
  score: number; // 0-10
  pass: boolean;
  strengths: string[];
  problems: string[];
}

export interface TitleFirstGateResult {
  pass: boolean;
  minScore: number;
  winner?: PackagingAudit;
  ranked: PackagingAudit[];
  killReason?: string;
}

const STOP_WORDS = new Set([
  "the", "a", "an", "to", "of", "in", "on", "for", "with", "is", "are", "was",
  "were", "be", "and", "or", "but", "it", "this", "that", "how", "why", "what",
  "can", "you", "your", "just", "now", "all", "new", "from", "into", "about",
]);

const ANSWER_LEAK_RE = /\b(?:because|turns out|the reason is|confirmed to be|was actually)\b|\bhere['’]?s why\s*:/i;
const WEAK_WIRE_RE = /^(announced:|breaking:|patch notes|update \d|new trailer for|official reveal)/i;
const STRONG_STAKES_RE = /[$£€]\s?\d+|\b\d+(?:\.\d+)?\s?%|\b(?:\d+\s?(?:gb|tb|fps|hours?|years?|million|billion)|deleted|banned|cancelled|canceled|shut down|shutdown|busted|tested|lied|broken|free|worse|secret|never|cost|ruined|saved)\b/i;

function contentWords(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w)),
  );
}

/**
 * Deterministic viral packaging scorer (0-10) checking the 4 proven YouTube CTR laws:
 *  1. Curiosity gap without leaking the answer.
 *  2. Mobile-readable 2-4 word thumbnail text (<=24 chars).
 *  3. Zero redundant title/thumbnail word echo (<40% overlap).
 *  4. Concrete stakes, conflict, or tension (never generic press-release phrasing).
 */
export function scorePackagingConcept(
  concept: PackagingConcept,
  minScore = 7.5,
): PackagingAudit {
  let score = 6.5;
  const strengths: string[] = [];
  const problems: string[] = [];

  const title = concept.title.trim();
  const thumb = concept.thumbText.trim();
  const titleLen = title.length;
  const thumbWords = thumb.split(/\s+/).filter(Boolean);

  // 1. Title length & punch
  if (titleLen < 18) {
    score -= 1.0;
    problems.push("title too short to establish stakes");
  } else if (titleLen <= 62) {
    score += 0.7;
    strengths.push("mobile-clean title length");
  } else if (titleLen > 75) {
    score -= 1.2;
    problems.push(`title truncates on mobile (${titleLen} chars; aim for <= 62)`);
  }

  // 2. Curiosity gap vs answer leak
  if (ANSWER_LEAK_RE.test(title)) {
    score -= 2.2;
    problems.push("title leaks the answer instead of holding a curiosity gap");
  }
  if (WEAK_WIRE_RE.test(title)) {
    score -= 1.8;
    problems.push("reads like a generic press wire headline");
  }

  // 3. Stakes / conflict / specificity
  if (STRONG_STAKES_RE.test(title) || STRONG_STAKES_RE.test(thumb)) {
    score += 1.4;
    strengths.push("carries concrete stakes, numbers, or conflict");
  } else {
    score -= 0.8;
    problems.push("lacks concrete stakes, numbers, or player conflict");
  }

  // 4. Curiosity framing
  if (/^(why|how|can|what|did|the \d+|ranking|we tested|i tested)\b/i.test(title) || /\?$/.test(title)) {
    score += 0.8;
    strengths.push("opens an immediate curiosity loop");
  }

  // 5. Thumbnail text discipline (2-4 words, <=24 chars)
  if (thumbWords.length === 0) {
    score -= 1.5;
    problems.push("missing thumbnail text");
  } else if (thumbWords.length >= 1 && thumbWords.length <= 4 && thumb.length <= 24) {
    score += 0.8;
    strengths.push("readable mobile thumbnail copy (<=4 words)");
  } else {
    score -= 1.5;
    problems.push(
      `thumbnail text too dense (${thumbWords.length} words / ${thumb.length} chars; max 4 words / 24 chars)`,
    );
  }

  // 6. Zero title/thumbnail echo (1-2 punch rule)
  const tw = contentWords(title);
  const thw = contentWords(thumb);
  if (thw.size > 0) {
    const shared = [...thw].filter((w) => tw.has(w)).length;
    const overlap = shared / thw.size;
    if (overlap > 0.5) {
      score -= 1.6;
      problems.push(
        `thumbnail echoes ${Math.round(overlap * 100)}% of title words (must add new contrast, not repeat)`,
      );
    } else if (overlap === 0) {
      score += 0.8;
      strengths.push("zero title-thumbnail echo (true 1-2 punch)");
    }
  }

  // 7. Visual hook specificity
  if (concept.visualHook.trim().length >= 18) {
    score += 0.5;
    strengths.push("concrete visual focal concept");
  } else {
    score -= 0.6;
    problems.push("visual focal concept is vague");
  }

  const finalScore = Math.max(0, Math.min(10, Math.round(score * 10) / 10));
  return {
    concept,
    score: finalScore,
    pass: !!title && !!thumb && finalScore >= minScore && !ANSWER_LEAK_RE.test(title),
    strengths,
    problems,
  };
}

/**
 * Evaluates a set of packaging concepts and returns the winning concept or a hard kill verdict.
 */
export function evaluateTitleFirstGate(
  concepts: PackagingConcept[],
  minScore = 7.5,
): TitleFirstGateResult {
  const ranked = concepts
    .map((c) => scorePackagingConcept(c, minScore))
    .sort((a, b) => b.score - a.score);
  const winner = ranked.find((audit) => audit.pass);
  if (!winner) {
    const best = ranked[0];
    return {
      pass: false,
      minScore,
      ranked,
      killReason: best
        ? `best packaging concept scored ${best.score}/10 (needs ${minScore}): ${best.problems.join("; ")}`
        : "no packaging concepts provided",
    };
  }
  return { pass: true, minScore, winner, ranked };
}

const ConceptListSchema = z.object({
  concepts: z.array(
    z.object({
      title: z.string(),
      thumbText: z.string(),
      visualHook: z.string(),
      angle: z.enum(["curiosity", "conflict", "versus", "shock_stat", "tested_live"]),
    }),
  ),
});

/**
 * Generates 8-10 distinct packaging concepts with an LLM before scripting, scores them
 * with the deterministic viral rubric, and kills weak stories before production spend.
 */
export async function runTitleFirstGate(opts: {
  llm: Llm;
  topic: string;
  game: string;
  factsSummary: string;
  format: "short" | "long";
  minScore?: number;
}): Promise<TitleFirstGateResult> {
  const minScore = opts.minScore ?? 7.5;
  const generated = await opts.llm.structured({
    tier: "mid",
    effort: "medium",
    site: "packaging.titlefirst",
    system: `You are a top-0.1% YouTube gaming packaging strategist. Before any script is written, pitch 8 genuinely distinct (title, thumbText, visualHook) concepts for a ${opts.format} video.
Rules:
- Title: <= 60 chars, British English, concrete stakes/conflict/numbers, NEVER leak the answer, NEVER sound like a press release.
- thumbText: 2-4 punchy words (<= 22 chars) that CONTRAST the title (zero repeated content words).
- visualHook: one single clear focal subject readable on a phone screen.`,
    content: `Game: ${opts.game}\nTopic: ${opts.topic}\nVerified facts:\n${opts.factsSummary.slice(0, 2000)}`,
    schema: ConceptListSchema,
  });

  return evaluateTitleFirstGate(generated.concepts, minScore);
}
