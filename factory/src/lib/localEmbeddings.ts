// Zero-cost Local Semantic Embeddings via Ollama (nomic-embed-text on RTX 4090).
// Enables semantic story deduplication, audience comment clustering, and scene-match
// similarity without spending a single cloud LLM token (with pure lexical Jaccard fallback
// whenever the PC is offline or GPU-guarded).

import { fetchWithTimeout } from "./util.ts";

export interface EmbedOptions {
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

/** Cosine similarity between two equal-length vectors in [-1, 1] (pure). */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/** Fetches dense vector embeddings for a batch of texts from local Ollama (/api/embed). */
export async function embedTexts(
  texts: readonly string[],
  opts: EmbedOptions = {},
): Promise<number[][]> {
  if (!texts.length) return [];
  const baseUrl = (
    opts.baseUrl ||
    process.env.LOCAL_VISION_URL ||
    "http://10.77.0.1:11434"
  ).replace(/\/+$/, "");
  const model = opts.model || process.env.LOCAL_EMBED_MODEL || "nomic-embed-text";
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const doFetch =
    opts.fetchFn ??
    ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(String(url), init, timeoutMs));

  const res = await doFetch(`${baseUrl}/api/embed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, input: texts }),
  });
  if (!res.ok) {
    throw new Error(`local embed (${model}) HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { embeddings?: number[][] };
  if (!Array.isArray(payload.embeddings) || payload.embeddings.length !== texts.length) {
    throw new Error(`local embed (${model}) returned unexpected vector count`);
  }
  return payload.embeddings;
}

function lexicalSimilarity(a: string, b: string): number {
  const words = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3),
    );
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

/**
 * Deduplicates candidate items against an existing list using local Ollama embeddings
 * (falling back cleanly to lexical similarity if Ollama is unreachable).
 */
export async function deduplicateBySemantics<T extends { text: string }>(
  candidates: readonly T[],
  existingTexts: readonly string[],
  opts: EmbedOptions & { threshold?: number } = {},
): Promise<{ kept: T[]; dropped: T[]; mode: "embeddings" | "lexical_fallback" }> {
  if (!candidates.length) {
    return { kept: [], dropped: [], mode: "embeddings" };
  }
  const threshold = opts.threshold ?? 0.84;

  try {
    const allTexts = [
      ...existingTexts,
      ...candidates.map((c) => c.text),
    ];
    const vecs = await embedTexts(allTexts, opts);
    const existingVecs = vecs.slice(0, existingTexts.length);
    const kept: T[] = [];
    const keptVecs: number[][] = [];
    const dropped: T[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const vec = vecs[existingTexts.length + i]!;
      const dupExisting = existingVecs.some(
        (ev) => cosineSimilarity(vec, ev) >= threshold,
      );
      const dupKept = keptVecs.some(
        (kv) => cosineSimilarity(vec, kv) >= threshold,
      );
      if (dupExisting || dupKept) {
        dropped.push(candidates[i]!);
      } else {
        kept.push(candidates[i]!);
        keptVecs.push(vec);
      }
    }
    return { kept, dropped, mode: "embeddings" };
  } catch {
    const lexThreshold = Math.min(0.65, threshold - 0.2);
    const kept: T[] = [];
    const dropped: T[] = [];
    for (const c of candidates) {
      const dup =
        existingTexts.some((e) => lexicalSimilarity(c.text, e) >= lexThreshold) ||
        kept.some((k) => lexicalSimilarity(c.text, k.text) >= lexThreshold);
      if (dup) dropped.push(c);
      else kept.push(c);
    }
    return { kept, dropped, mode: "lexical_fallback" };
  }
}
