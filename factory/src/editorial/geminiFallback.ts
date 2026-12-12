// Optional 3rd-tier cloud resilience fallback using Gemini Flash (GEMINI_API_KEY).
// Activates automatically only when GEMINI_API_KEY is configured and both Claude and
// Codex are unavailable, providing ultra-fast structured JSON output before falling
// back to local Ollama ($0).

import { z } from "zod";
import { fetchWithTimeout, log } from "../lib/util.ts";
import {
  dropNulls,
  extractJson,
  imagesOf,
  siteOf,
  textOf,
} from "./codex.ts";
import { jobOf, recordUsage, type Llm, type StructuredOptions } from "./llm.ts";

export interface GeminiFallbackOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

/**
 * Creates a Gemini Flash structured-JSON Llm backed by Google's Generative Language API.
 * Chains cleanly with an optional next fallback (e.g. Local Ollama) on any error.
 */
export function createGeminiFallbackLlm(
  opts: GeminiFallbackOptions = {},
  nextFallback?: Llm,
): Llm {
  const apiKey = (opts.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  const model = (opts.model ?? process.env.GEMINI_FALLBACK_MODEL ?? "gemini-2.5-flash").trim();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const doFetch =
    opts.fetchFn ??
    ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(String(url), init, timeoutMs));

  return {
    async structured<S extends z.ZodType>(
      o: StructuredOptions<S>,
    ): Promise<z.infer<S>> {
      if (!apiKey) {
        if (nextFallback) return nextFallback.structured(o);
        throw new Error("GEMINI_API_KEY not set and no next fallback configured");
      }

      const site = siteOf(o.site);
      const started = Date.now();
      const images = imagesOf(o.content);
      const userText = textOf(o.content);

      const parts: Array<Record<string, unknown>> = [
        {
          text: `${userText}\n\nReply with one valid JSON object matching the required fields only.`,
        },
        ...images.slice(0, 6).map((img) => ({
          inline_data: { mime_type: img.mediaType, data: img.data },
        })),
      ];

      try {
        const res = await doFetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: o.system }] },
              contents: [{ role: "user", parts }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: Math.min(o.maxTokens ?? 4096, 4096),
                responseMimeType: "application/json",
              },
            }),
          },
        );
        if (!res.ok) {
          throw new Error(`Gemini HTTP ${res.status}`);
        }
        const payload = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
          };
        };
        const rawText =
          payload.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? "")
            .join("")
            .trim() ?? "";
        const parsed = dropNulls(JSON.parse(extractJson(rawText)));
        const checked = o.schema.safeParse(parsed);
        if (!checked.success) {
          throw new Error(
            `Gemini schema mismatch: ${checked.error.issues[0]?.message ?? "invalid"}`,
          );
        }
        const ms = Date.now() - started;
        recordUsage(
          {
            t: new Date().toISOString(),
            model: `gemini:${model}`,
            job: jobOf(o.system),
            in: payload.usageMetadata?.promptTokenCount ?? 0,
            out: payload.usageMetadata?.candidatesTokenCount ?? 0,
            cacheRead: 0,
            cacheWrite: 0,
            provider: "gemini",
            site,
            ms,
          },
          o.system,
        );
        log("info", "Gemini 3rd-tier fallback answered", { site, model, ms });
        return checked.data as z.infer<S>;
      } catch (err) {
        if (nextFallback) {
          log("warn", "Gemini 3rd-tier fallback failed; trying local Ollama", {
            site,
            error: (err as Error)?.message ?? String(err),
          });
          return nextFallback.structured(o);
        }
        throw err;
      }
    },
  };
}
