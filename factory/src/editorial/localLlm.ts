// Zero-cost local Ollama structured-JSON Llm fallback (text + vision).
// Used strictly as an emergency resilience tier when both Claude and Codex have
// hit usage limits (or for Codex-only vision/review steps during a Codex hold),
// preventing mechanical/triage/review steps from deadlocking the channel.

import { z } from "zod";
import { fetchWithTimeout, log } from "../lib/util.ts";
import {
  dropNulls,
  extractJson,
  imagesOf,
  siteListed,
  siteOf,
  strictJsonSchema,
  textOf,
} from "./codex.ts";
import { jobOf, recordUsage, type Llm, type StructuredOptions } from "./llm.ts";

/** Mechanical, classification and review sites safe to serve via local Ollama when cloud providers are exhausted. */
export const DEFAULT_LOCAL_FALLBACK_SITES = [
  "releasegate",
  "vision",
  "gameplay",
  "scenematch",
  "footagelook",
  "spoiler.reveal",
  "streamasks.extract",
  "comment",
  "reply",
  "classify",
  "selection",
  "pipeline",
  "longform.topic",
  "bigstories",
];

/** Creative & planning sites that benefit from a larger local model (e.g. qwen3.6:27b / gemma4:31b) with automatic downgrade to 9B. */
export const CREATIVE_LOCAL_SITES = [
  "longform.plan",
  "longform.script",
  "doc.chapter",
  "doc.outline",
  "short",
  "script",
  "titles.long",
  "packaging.titlefirst",
  "editorial",
];

export interface LocalLlmOptions {
  /** Ollama base URL, e.g. http://127.0.0.1:11434 */
  baseUrl?: string;
  /** Text model tag in Ollama (default qwen3.5:9b, or LOCAL_LLM_MODEL). */
  textModel?: string;
  /** Optional larger local model for creative/planning sites (e.g. qwen3.6:27b via LOCAL_CREATIVE_MODEL). */
  creativeModel?: string;
  /** Vision model tag in Ollama (default qwen3-vl:8b, or LOCAL_VISION_MODEL). */
  visionModel?: string;
  /** Sites allowed to fall back to local inference; "*" allows all. */
  allowedSites?: string[];
  /** Per-request timeout in milliseconds (default 120s). */
  timeoutMs?: number;
  /** Optional custom fetch for unit tests. */
  fetchFn?: typeof fetch;
}

/** Strips <think>...</think> reasoning blocks emitted by local reasoning models before JSON parsing (pure). */
export function stripThinking(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Creates a free local Ollama Llm that validates structured JSON responses against Zod schemas.
 * Supports both text-only calls and base64-image vision calls (using visionModel).
 */
export function createLocalLlm(opts: LocalLlmOptions = {}): Llm {
  const baseUrl = (
    opts.baseUrl ||
    process.env.LOCAL_VISION_URL ||
    "http://127.0.0.1:11434"
  ).replace(/\/+$/, "");
  const textModel =
    opts.textModel || process.env.LOCAL_LLM_MODEL || process.env.LOCAL_VISION_MODEL || "qwen3-vl:8b";
  const creativeModel =
    opts.creativeModel || process.env.LOCAL_CREATIVE_MODEL || "";
  const visionModel =
    opts.visionModel || process.env.LOCAL_VISION_MODEL || "qwen3-vl:8b";
  const keepAlive = process.env.LOCAL_VISION_KEEP_ALIVE || "30m";
  const envSites = process.env.LOCAL_FALLBACK_SITES
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed =
    opts.allowedSites ??
    (envSites && envSites.length > 0 ? envSites : DEFAULT_LOCAL_FALLBACK_SITES);
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const doFetch =
    opts.fetchFn ??
    ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(String(url), init, timeoutMs));

  return {
    async structured<S extends z.ZodType>(
      o: StructuredOptions<S>,
    ): Promise<z.infer<S>> {
      const site = siteOf(o.site);
      if (allowed.length > 0 && !siteListed(site, allowed)) {
        throw new Error(
          `local fallback refused for "${site}" (not in allowed local fallback sites)`,
        );
      }
      const allImages = imagesOf(o.content);
      const primaryModel =
        allImages.length > 0
          ? visionModel
          : creativeModel && siteListed(site, CREATIVE_LOCAL_SITES)
            ? creativeModel
            : textModel;
      let model = primaryModel;
      const jsonSchema = strictJsonSchema(
        z.toJSONSchema(o.schema, { unrepresentable: "any" }),
      );
      const userText = textOf(o.content);
      const numCtx = Math.max(
        16384,
        Number(process.env.LOCAL_LLM_NUM_CTX) || 32768,
      );
      const started = Date.now();
      let lastError = "";
      let activeImages = allImages;

      // Stride-sample images down when a local server has a fixed smaller context window (e.g. 8192 tokens).
      const sampleDown = <T,>(arr: readonly T[], target: number): T[] => {
        if (arr.length <= target) return [...arr];
        const out: T[] = [];
        for (let i = 0; i < target; i++) {
          const idx = Math.round((i * (arr.length - 1)) / Math.max(1, target - 1));
          out.push(arr[idx]!);
        }
        return out;
      };

      const temps = [0.1, 0.25, 0.35];
      for (let attempt = 0; attempt < 3; attempt++) {
        const promptText =
          lastError === ""
            ? `${userText}\n\nReply with one valid JSON object matching the schema only.`
            : `${userText}\n\nYour previous reply failed schema validation: ${lastError}\nReply with one valid JSON object matching the schema only.`;
        const isQwen3 = model.toLowerCase().startsWith("qwen3");
        const body = {
          model,
          stream: false,
          keep_alive: keepAlive,
          ...(isQwen3 ? { think: process.env.LOCAL_LLM_THINK === "true" } : {}),
          format: jsonSchema,
          options: {
            temperature: temps[attempt] ?? 0.25,
            num_ctx: numCtx,
            num_predict: Math.min(o.maxTokens ?? 4096, 8192),
          },
          messages: [
            { role: "system", content: o.system },
            {
              role: "user",
              content: promptText,
              ...(activeImages.length > 0
                ? { images: activeImages.map((img) => img.data) }
                : {}),
            },
          ],
        };

        let res: Response;
        try {
          res = await doFetch(`${baseUrl}/api/chat`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
        } catch (netErr) {
          if (model !== textModel && allImages.length === 0 && attempt < 2) {
            log("warn", "creative local model unreachable/timed out; cascading to fast local model", {
              site,
              fromModel: model,
              toModel: textModel,
              error: (netErr as Error).message.slice(0, 140),
            });
            model = textModel;
            continue;
          }
          throw netErr;
        }
        if (!res.ok) {
          const errBody = (await res.text().catch(() => "")).slice(0, 240);
          if (
            res.status === 400 &&
            /exceeds the available context size|context length|too many tokens/i.test(errBody) &&
            activeImages.length > 2 &&
            attempt < 2
          ) {
            const nextCount = Math.max(2, Math.floor(activeImages.length / 2));
            log("info", "local Ollama context cap hit; downsampling vision frames", {
              site,
              model,
              fromImages: activeImages.length,
              toImages: nextCount,
            });
            activeImages = sampleDown(activeImages, nextCount);
            continue;
          }
          if (model !== textModel && allImages.length === 0 && attempt < 2) {
            log("warn", "creative local model HTTP error; cascading to fast local model", {
              site,
              fromModel: model,
              toModel: textModel,
              status: res.status,
            });
            model = textModel;
            continue;
          }
          throw new Error(`local Ollama ${model} HTTP ${res.status}: ${errBody.slice(0, 200)}`);
        }
        const payload = (await res.json()) as {
          message?: { content?: string; thinking?: string };
          prompt_eval_count?: number;
          eval_count?: number;
        };
        const rawText = stripThinking(
          payload.message?.content?.trim() ||
            payload.message?.thinking?.trim() ||
            "",
        );
        let parsed: unknown;
        try {
          parsed = dropNulls(JSON.parse(extractJson(rawText)));
        } catch (err) {
          lastError = `invalid JSON (${(err as Error).message.slice(0, 120)})`;
          continue;
        }
        const checked = o.schema.safeParse(parsed);
        if (checked.success) {
          const ms = Date.now() - started;
          recordUsage(
            {
              t: new Date().toISOString(),
              model: `local:${model}`,
              job: jobOf(o.system),
              in: payload.prompt_eval_count ?? 0,
              out: payload.eval_count ?? 0,
              cacheRead: 0,
              cacheWrite: 0,
              provider: "local",
              site,
              ms,
            },
            o.system,
          );
          log("info", "local Ollama fallback answered", {
            site,
            model,
            ms,
            attempt,
            images: activeImages.length,
          });
          return checked.data as z.infer<S>;
        }
        lastError = checked.error.issues
          .slice(0, 6)
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ");
      }
      throw new Error(
        `local Ollama (${model}) answer did not match schema for "${site}": ${lastError}`,
      );
    },
  };
}
