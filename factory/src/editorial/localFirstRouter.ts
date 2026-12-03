// GPU-Guard-Aware RTX 4090 Local-First Router.
// Routes zero-quality-loss mechanical/JSON/vision/translation sites directly to the PC's
// RTX 4090 Ollama models (qwen3.6:27b for text/JSON, qwen3-vl:30b for precision vision,
// qwen3-vl:8b for fast bulk vision) while dynamically absorbing overflow sites whenever
// WeeklyQuotaPacer reports "hot" or a cloud circuit breaker is open.
//
// Gaming & Render Safety: checks the PC's /vision-guard endpoint (cached 20s) before
// sending any local request. If Martin is gaming or running a heavy render on the 4090
// (`guard: true`), or if the PC is offline/errors, falls through seamlessly to cloud!

import type { z } from "zod";
import { fetchWithTimeout, log } from "../lib/util.ts";
import { imagesOf, siteListed, siteOf } from "./codex.ts";
import type { QuotaGovernor } from "./governor.ts";
import type { Llm, StructuredOptions } from "./llm.ts";
import { createLocalLlm } from "./localLlm.ts";
import { computeWeeklyPace, type WeeklyPaceState } from "./quotaPacer.ts";
import type { WeekReading } from "./maxplan.ts";

/**
 * Mechanical sites -> permanent Local-First. 3 Dec 2026: what to make (selection, the topic picks), what is shown for
 * each line (the shot lists, explainers, quotes) and the fact checks went back to the strong models: they decide how
 * good a video is, the local model is a 9B, and no before/after was ever shown for them.
 */
export const PERMANENT_LOCAL_SITES = [
  "scenematch",
  "footagelook",
  "stillrank",
  "sceneindex.speakers",
  "spoiler.reveal",
  "streamasks.extract",
  "community.reply",
  "reply.write",
  "dub.translate",
  "translate.localize",
  "pipeline",
];

/** High-precision vision & grounded-checking sites -> Codex/Claude when on_pace/surplus, RTX 4090 when hot/circuit-open. */
export const ELASTIC_OVERFLOW_SITES = [
  // Not "vision" or "releasegate": the last look at a finished video goes to Max when Codex is out (3 Dec 2026).
  "gameplay",
];

/** After this many local timeouts in a row, the GPU is busy with something else: local calls rest this long. */
export const LOCAL_TIMEOUTS_IN_ROW = 2;
export const LOCAL_REST_MS = 20 * 60_000;

/** Fast bulk vision sites that run 5x faster on qwen3-vl:8b without losing accuracy. */
const FAST_VISION_SITES = new Set(["scenematch", "footagelook"]);

export interface LocalFirstTelemetry {
  enabled: boolean;
  models: {
    text: string;
    visionPrecision: string;
    visionFast: string;
  };
  gpuGuardBlocked: boolean;
  localFirstHits: number;
  localFirstFallbacks: number;
  gpuGuardYields: number;
  cloudCalls: number;
  pace: WeeklyPaceState;
  bySite: Record<string, number>;
}

export interface LocalFirstRouterOptions {
  enabled: boolean;
  baseUrl?: string;
  guardUrl?: string;
  textModel?: string;
  visionPrecisionModel?: string;
  visionFastModel?: string;
  permanentSites?: string[];
  elasticSites?: string[];
  governor?: QuotaGovernor;
  week?: () => Promise<WeekReading | undefined>;
  capPercent?: number;
  fetchFn?: typeof fetch;
  /** Optional custom local LLMs for testing. */
  precisionLlm?: Llm;
  fastLlm?: Llm;
}

export interface LocalFirstRouterResult {
  llm: Llm;
  snapshot: () => LocalFirstTelemetry;
}

/**
 * Wraps the primary cloud Llm with a GPU-guard-aware, WeeklyQuotaPacer-driven RTX 4090 Local-First tier.
 */
export function createLocalFirstRouter(
  cloud: Llm,
  opts: LocalFirstRouterOptions,
): LocalFirstRouterResult {
  const baseUrl = (
    opts.baseUrl ||
    process.env.LOCAL_VISION_URL ||
    "http://10.77.0.1:11434"
  ).replace(/\/+$/, "");
  const guardUrl = (
    opts.guardUrl ||
    process.env.LOCAL_VISION_GUARD_URL ||
    ""
  ).trim();
  const textModel =
    opts.textModel || process.env.LOCAL_LLM_MODEL || "qwen3.5:9b";
  const visionPrecisionModel =
    opts.visionPrecisionModel ||
    process.env.LOCAL_VISION_MODEL ||
    "qwen3-vl:8b";
  const visionFastModel =
    opts.visionFastModel ||
    process.env.LOCAL_VISION_FAST_MODEL ||
    "qwen3-vl:8b";
  const permanentSites = opts.permanentSites ?? PERMANENT_LOCAL_SITES;
  const elasticSites = opts.elasticSites ?? ELASTIC_OVERFLOW_SITES;
  const doFetch =
    opts.fetchFn ??
    ((url: string | URL | Request, init?: RequestInit) =>
      fetchWithTimeout(String(url), init, 3_000));

  const allLocalSites = [...new Set([...permanentSites, ...elasticSites])];
  const precisionLlm =
    opts.precisionLlm ??
    createLocalLlm({
      baseUrl,
      textModel,
      visionModel: visionPrecisionModel,
      allowedSites: allLocalSites,
      fetchFn: opts.fetchFn,
    });
  const fastLlm =
    opts.fastLlm ??
    createLocalLlm({
      baseUrl,
      textModel,
      visionModel: visionFastModel,
      allowedSites: allLocalSites,
      fetchFn: opts.fetchFn,
    });

  // 3 Dec 2026: sixteen calls in a day each waited out the two-minute limit on a busy GPU before the cloud was asked.
  let timeouts = 0;
  let restUntil = 0;
  let guardCache: { at: number; blocked: boolean } = { at: 0, blocked: false };
  let readingCache: { at: number; reading?: WeekReading } = { at: 0 };
  let lastPace: WeeklyPaceState = computeWeeklyPace({
    capPercent: opts.capPercent,
    codexCircuitOpen: opts.governor?.codex.isOpen() ?? false,
  });

  const stats = {
    localFirstHits: 0,
    localFirstFallbacks: 0,
    gpuGuardYields: 0,
    cloudCalls: 0,
    bySite: {} as Record<string, number>,
  };

  async function isGpuGuarded(): Promise<boolean> {
    if (!guardUrl) return false;
    const now = Date.now();
    if (now - guardCache.at < 20_000) return guardCache.blocked;
    try {
      const res = await doFetch(guardUrl);
      if (!res.ok) {
        guardCache = { at: now, blocked: false };
        return false;
      }
      const data = (await res.json()) as { guard?: boolean; stale?: boolean };
      const blocked = data.guard === true && data.stale !== true;
      guardCache = { at: now, blocked };
      return blocked;
    } catch {
      guardCache = { at: now, blocked: false };
      return false;
    }
  }

  async function refreshPace(): Promise<WeeklyPaceState> {
    const now = Date.now();
    if (opts.week && now - readingCache.at >= 60_000) {
      readingCache = {
        at: now,
        reading: await opts.week().catch(() => readingCache.reading),
      };
    }
    lastPace = computeWeeklyPace({
      reading: readingCache.reading,
      capPercent: opts.capPercent,
      codexCircuitOpen: opts.governor?.codex.isOpen() ?? false,
      now: new Date(now),
    });
    return lastPace;
  }

  const llm: Llm = {
    async structured<S extends z.ZodType>(
      o: StructuredOptions<S>,
    ): Promise<z.infer<S>> {
      if (!opts.enabled) {
        stats.cloudCalls++;
        return cloud.structured(o);
      }

      const site = siteOf(o.site);
      const isPermanent = siteListed(site, permanentSites);
      const isElastic = !isPermanent && siteListed(site, elasticSites);

      if (!isPermanent && !isElastic) {
        stats.cloudCalls++;
        return cloud.structured(o);
      }

      const pace = await refreshPace();
      const shouldGoLocal =
        isPermanent || (isElastic && pace.mode === "hot");

      if (!shouldGoLocal) {
        stats.cloudCalls++;
        return cloud.structured(o);
      }

      // Pictures keep trying the PC: in bulk they would cost the plans far more than the wait.
      const hasImgs = imagesOf(o.content).length > 0;
      if (!hasImgs && Date.now() < restUntil) {
        stats.cloudCalls++;
        return cloud.structured(o);
      }

      if (await isGpuGuarded()) {
        stats.gpuGuardYields++;
        stats.cloudCalls++;
        log("info", "RTX 4090 GPU guard active; yielding site to cloud", {
          site,
        });
        return cloud.structured(o);
      }

      const target =
        hasImgs && FAST_VISION_SITES.has(site.toLowerCase())
          ? fastLlm
          : precisionLlm;

      try {
        const result = await target.structured(o);
        if (!hasImgs) timeouts = 0;
        stats.localFirstHits++;
        stats.bySite[site] = (stats.bySite[site] ?? 0) + 1;
        return result;
      } catch (err) {
        stats.localFirstFallbacks++;
        stats.cloudCalls++;
        const message = (err as Error)?.message ?? String(err);
        if (!hasImgs) timeouts = /abort|timed? ?out/i.test(message) ? timeouts + 1 : 0;
        if (timeouts >= LOCAL_TIMEOUTS_IN_ROW) {
          timeouts = 0;
          restUntil = Date.now() + LOCAL_REST_MS;
          log("warn", "local-first RTX 4090 resting: calls time out", { minutes: LOCAL_REST_MS / 60_000 });
        }
        log("warn", "local-first RTX 4090 call fell back to cloud", {
          site,
          error: (err as Error)?.message?.slice(0, 180) ?? String(err),
        });
        return cloud.structured(o);
      }
    },
  };

  return {
    llm,
    snapshot: () => ({
      enabled: opts.enabled,
      models: {
        text: textModel,
        visionPrecision: visionPrecisionModel,
        visionFast: visionFastModel,
      },
      gpuGuardBlocked: guardCache.blocked,
      localFirstHits: stats.localFirstHits,
      localFirstFallbacks: stats.localFirstFallbacks,
      gpuGuardYields: stats.gpuGuardYields,
      cloudCalls: stats.cloudCalls,
      pace: {
        ...lastPace,
        codexCircuitOpen: opts.governor?.codex.isOpen() ?? lastPace.codexCircuitOpen,
      },
      bySite: { ...stats.bySite },
    }),
  };
}
