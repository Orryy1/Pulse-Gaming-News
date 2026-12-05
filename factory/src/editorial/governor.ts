// Priority-tiered weekly LLM budget governor and provider circuit breaker.
// Prevents the dual-provider exhaustion deadlock (Claude limit + Codex 100% weekly limit)
// by (1) shedding non-essential experimental multi-pass LLM work once weekly usage crosses
// a soft threshold, and (2) trip-holding Codex on usage-limit errors instead of hammering
// codex_runner.py in a retry storm.

import { log } from "../lib/util.ts";
import type { WeekReading } from "./maxplan.ts";

/**
 * Budget tier of a pipeline LLM site:
 * - "core": daily Shorts & weekly long-form production (selection, writing, factcheck).
 * - "standard": titles, clips, QA, captions, community.
 * - "experimental": optional multi-pass A/B enhancers that burn extra calls per episode
 *   (writers' room, script desk, clarity, humaniser, panels, packaging lab).
 */
export type BudgetTier = "core" | "standard" | "experimental";

const EXPERIMENTAL_FAMILIES = new Set([
  "room",
  "desk",
  "clarity",
  "humanise",
  "planpanel",
  "firstsecond",
  "packaging",
  "framefocus",
  "explainers",
  "argues",
]);

const CORE_FAMILIES = new Set([
  "editorial",
  "why",
  "documentary",
  "doc",
  "longform",
  "evergreen",
  "recap",
  "retro",
  "factcheck",
  "factrepair",
  "longfacts",
  "selection",
  "pipeline",
  "bigstories",
  "search",
]);

/** Classifies a site ("room.critic", "doc.chapter", "releasegate") into its budget tier (pure). */
export function siteBudgetTier(site: string): BudgetTier {
  const s = site.trim().toLowerCase();
  const family = s.split(".")[0] ?? s;
  if (EXPERIMENTAL_FAMILIES.has(family) || EXPERIMENTAL_FAMILIES.has(s)) {
    return "experimental";
  }
  if (CORE_FAMILIES.has(family) || CORE_FAMILIES.has(s)) {
    return "core";
  }
  return "standard";
}

/** Recognises OpenAI / Codex weekly or credit usage-limit refusals (pure). */
export function isCodexUsageLimit(err: unknown): boolean {
  const msg = (err as Error)?.message ?? String(err ?? "");
  return /rate_limit_reached|you['’]ve hit your usage limit|usage limit|purchase more credits|100% of the week|codex not allowed now|quota exceeded|weekly limit/i.test(
    msg,
  );
}

/**
 * CODEX_PAUSE_UNTIL as epoch ms (pure): only a full time with Z or an offset ("2026-12-10T07:41Z"), so the moment
 * never depends on the machine's clock zone; anything else is NaN (no pause).
 */
export function codexPauseMs(value: string | undefined): number {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/i.test(v)) return NaN;
  return Date.parse(v);
}

/** Error thrown cleanly when a non-essential experimental step is shed to protect core slots. */
export class QuotaShedError extends Error {
  readonly site: string;
  readonly tier: BudgetTier;
  readonly weeklyPercent: number;

  constructor(site: string, tier: BudgetTier, weeklyPercent: number) {
    super(
      `quota governor shed ${tier} site "${site}" at ${weeklyPercent}% weekly usage to protect core slots`,
    );
    this.name = "QuotaShedError";
    this.site = site;
    this.tier = tier;
    this.weeklyPercent = weeklyPercent;
  }
}

export interface CircuitState {
  open: boolean;
  until: string | null;
  trips: number;
  lastReason: string | null;
}

/**
 * In-process circuit breaker for a rate-limited provider (Codex or Claude).
 * Trips on usage-limit errors with exponential backoff capped at maxHoldMs,
 * and automatically closes once the hold window (or provider reset timestamp) passes.
 */
export class ProviderCircuitBreaker {
  readonly provider: string;
  private readonly baseHoldMs: number;
  private readonly maxHoldMs: number;
  private readonly nowFn: () => number;
  private holdUntil = 0;
  /** pauseUntil: an owner's pause (CODEX_PAUSE_UNTIL), never cleared by a healthy call or a trip. */
  private pausedUntil = 0;
  private consecutiveTrips = 0;
  private totalTrips = 0;
  private lastReason: string | null = null;

  constructor(
    provider: string,
    opts: {
      baseHoldMs?: number;
      maxHoldMs?: number;
      now?: () => number;
    } = {},
  ) {
    this.provider = provider;
    this.baseHoldMs = opts.baseHoldMs ?? 60 * 60_000;
    this.maxHoldMs = opts.maxHoldMs ?? 6 * 60 * 60_000;
    this.nowFn = opts.now ?? Date.now;
  }

  /** True while the circuit is tripped open (provider must not be called). */
  isOpen(): boolean {
    const now = this.nowFn();
    if (this.pausedUntil > now) return true;
    if (this.holdUntil > now) return true;
    if (this.holdUntil > 0 && this.holdUntil <= now) {
      this.holdUntil = 0;
    }
    return false;
  }

  /** Milliseconds remaining in the open hold, or 0 when closed. */
  remainingMs(): number {
    return Math.max(0, Math.max(this.holdUntil, this.pausedUntil) - this.nowFn());
  }

  /**
   * Keeps the provider unused until untilMs whatever its calls do (5 Dec 2026: the owner needed Codex's weekly allowance
   * kept for his own work). Every call then takes the path an exhausted provider takes. A past time does nothing.
   */
  pauseUntil(untilMs: number, reason: string): void {
    if (!Number.isFinite(untilMs) || untilMs <= this.nowFn()) return;
    this.pausedUntil = untilMs;
    this.lastReason = reason.slice(0, 240);
  }

  /** Trips the breaker open on a usage-limit refusal. Returns the hold expiry epoch ms. */
  trip(reason: string, resetIso?: string): number {
    const now = this.nowFn();
    this.consecutiveTrips++;
    this.totalTrips++;
    this.lastReason = reason.slice(0, 240);
    const backoff = Math.min(
      this.maxHoldMs,
      this.baseHoldMs * 2 ** Math.min(3, this.consecutiveTrips - 1),
    );
    const resetMs = resetIso ? Date.parse(resetIso) : NaN;
    const target =
      Number.isFinite(resetMs) && resetMs > now
        ? Math.min(now + this.maxHoldMs, resetMs)
        : now + backoff;
    this.holdUntil = Math.max(this.holdUntil, target);
    log("warn", `${this.provider} circuit breaker tripped`, {
      provider: this.provider,
      trips: this.totalTrips,
      holdMinutes: Math.round((this.holdUntil - now) / 60_000),
      until: new Date(this.holdUntil).toISOString(),
      reason: this.lastReason,
    });
    return this.holdUntil;
  }

  /** Records a healthy call, resetting consecutive backoff escalation. */
  recordSuccess(): void {
    this.consecutiveTrips = 0;
    this.holdUntil = 0;
  }

  snapshot(): CircuitState {
    const open = this.isOpen();
    return {
      open,
      until: open ? new Date(Math.max(this.holdUntil, this.pausedUntil)).toISOString() : null,
      trips: this.totalTrips,
      lastReason: this.lastReason,
    };
  }
}

export interface GovernorOptions {
  /** Weekly usage % at which experimental multi-pass sites are shed (default 75). */
  shedExperimentalAt?: number;
  /** Weekly usage % at which standard non-core sites are also shed (default 92). */
  shedStandardAt?: number;
  /** Optional shared weekly budget reader (e.g. weekReader(MAX_USAGE_URL)). */
  week?: () => Promise<WeekReading | undefined>;
  now?: () => number;
}

export interface GovernorSnapshot {
  weeklyPercent: number | null;
  sheddingExperimental: boolean;
  sheddingStandard: boolean;
  shedCounts: Record<string, number>;
  circuits: Record<string, CircuitState>;
}

/**
 * Coordinates weekly quota shedding and provider circuit breakers across the factory.
 */
export class QuotaGovernor {
  readonly codex: ProviderCircuitBreaker;
  readonly claude: ProviderCircuitBreaker;
  private readonly shedExperimentalAt: number;
  private readonly shedStandardAt: number;
  private readonly weekFn?: () => Promise<WeekReading | undefined>;
  private readonly nowFn: () => number;
  private lastWeeklyPercent: number | null = null;
  private readonly shedCounts = new Map<string, number>();

  constructor(opts: GovernorOptions = {}) {
    this.shedExperimentalAt = opts.shedExperimentalAt ?? 75;
    this.shedStandardAt = opts.shedStandardAt ?? 92;
    this.weekFn = opts.week;
    this.nowFn = opts.now ?? Date.now;
    this.codex = new ProviderCircuitBreaker("codex", { now: this.nowFn });
    this.claude = new ProviderCircuitBreaker("claude", { now: this.nowFn });
  }

  /** Updates the latest observed weekly utilisation percentage (0-100). */
  observeWeekly(percent: number): void {
    if (Number.isFinite(percent)) {
      this.lastWeeklyPercent = Math.max(0, Math.min(100, Math.round(percent)));
    }
  }

  /** Resolves the current weekly utilisation percentage, refreshing from weekFn if configured. */
  async currentWeeklyPercent(): Promise<number | null> {
    if (this.weekFn) {
      const r = await this.weekFn().catch(() => undefined);
      if (typeof r?.weekly === "number" && Number.isFinite(r.weekly)) {
        const resetMs = r.resets_at ? Date.parse(r.resets_at) : NaN;
        if (Number.isFinite(resetMs) && this.nowFn() >= resetMs) {
          this.lastWeeklyPercent = 0;
        } else {
          this.lastWeeklyPercent = Math.max(0, Math.min(100, Math.round(r.weekly)));
        }
      }
    }
    return this.lastWeeklyPercent;
  }

  /**
   * Decides whether a site is allowed to run under the current weekly budget.
   * Core sites are never shed by the soft governor.
   */
  async allowSite(site: string): Promise<{ allow: boolean; tier: BudgetTier; weeklyPercent: number | null }> {
    const tier = siteBudgetTier(site);
    const weekly = await this.currentWeeklyPercent();
    if (tier === "core" || weekly === null) {
      return { allow: true, tier, weeklyPercent: weekly };
    }
    if (tier === "experimental" && weekly >= this.shedExperimentalAt) {
      this.shedCounts.set(site, (this.shedCounts.get(site) ?? 0) + 1);
      log("info", "quota governor shed experimental site", {
        site,
        tier,
        weekly,
        threshold: this.shedExperimentalAt,
      });
      return { allow: false, tier, weeklyPercent: weekly };
    }
    if (tier === "standard" && weekly >= this.shedStandardAt) {
      this.shedCounts.set(site, (this.shedCounts.get(site) ?? 0) + 1);
      log("info", "quota governor shed standard site", {
        site,
        tier,
        weekly,
        threshold: this.shedStandardAt,
      });
      return { allow: false, tier, weeklyPercent: weekly };
    }
    return { allow: true, tier, weeklyPercent: weekly };
  }

  snapshot(): GovernorSnapshot {
    const pct = this.lastWeeklyPercent;
    return {
      weeklyPercent: pct,
      sheddingExperimental: pct !== null && pct >= this.shedExperimentalAt,
      sheddingStandard: pct !== null && pct >= this.shedStandardAt,
      shedCounts: Object.fromEntries(this.shedCounts),
      circuits: {
        claude: this.claude.snapshot(),
        codex: this.codex.snapshot(),
      },
    };
  }
}
