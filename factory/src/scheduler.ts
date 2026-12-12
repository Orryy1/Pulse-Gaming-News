// Unified quota-aware, single-flight job scheduler for the factory server.
// Replaces ad-hoc overlapping setInterval loops with observable, jittered,
// failure-backed-off, and budget-sheddable scheduled jobs.

import { errorMessage, log } from "./lib/util.ts";
import type { BudgetTier, QuotaGovernor } from "./editorial/governor.ts";

export interface ScheduledJobDef {
  name: string;
  /** Interval between runs in milliseconds. */
  intervalMs: number;
  /** Initial delay before first run (default: deterministic jitter up to 15% of interval). */
  initialDelayMs?: number;
  /** Budget tier: "experimental" jobs automatically skip ticks while the QuotaGovernor is shedding. */
  tier?: BudgetTier;
  /** Max consecutive failure backoff multiplier (default 4 -> up to 4x interval). */
  maxBackoffFactor?: number;
  run: () => Promise<void> | void;
}

export interface JobStatus {
  name: string;
  tier: BudgetTier;
  intervalMs: number;
  running: boolean;
  runs: number;
  skipsOverlap: number;
  skipsShed: number;
  failures: number;
  consecutiveFailures: number;
  lastRunAt: string | null;
  lastDurationMs: number | null;
  lastError: string | null;
  nextRunAt: string | null;
}

interface InternalJob {
  def: ScheduledJobDef;
  tier: BudgetTier;
  running: boolean;
  runs: number;
  skipsOverlap: number;
  skipsShed: number;
  failures: number;
  consecutiveFailures: number;
  lastRunAt: number | null;
  lastDurationMs: number | null;
  lastError: string | null;
  nextRunAt: number | null;
  timer?: ReturnType<typeof setTimeout>;
}

/** Deterministic small startup hash (0..1) so jobs don't stampede at boot. */
function nameJitterFraction(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export class JobScheduler {
  private readonly jobs = new Map<string, InternalJob>();
  private readonly governor?: QuotaGovernor;
  private readonly nowFn: () => number;
  private stopped = false;

  constructor(opts: { governor?: QuotaGovernor; now?: () => number } = {}) {
    this.governor = opts.governor;
    this.nowFn = opts.now ?? Date.now;
  }

  /** Registers and schedules a recurring job. Throws on duplicate job names. */
  register(def: ScheduledJobDef): void {
    if (this.jobs.has(def.name)) {
      throw new Error(`JobScheduler: duplicate job "${def.name}"`);
    }
    const tier: BudgetTier = def.tier ?? "standard";
    const entry: InternalJob = {
      def,
      tier,
      running: false,
      runs: 0,
      skipsOverlap: 0,
      skipsShed: 0,
      failures: 0,
      consecutiveFailures: 0,
      lastRunAt: null,
      lastDurationMs: null,
      lastError: null,
      nextRunAt: null,
    };
    this.jobs.set(def.name, entry);
    if (!this.stopped) {
      const delay =
        def.initialDelayMs !== undefined
          ? Math.max(0, def.initialDelayMs)
          : Math.round(
              Math.min(def.intervalMs * 0.15, 30_000) *
                nameJitterFraction(def.name),
            );
      this.arm(entry, delay);
    }
  }

  private arm(entry: InternalJob, delayMs: number): void {
    if (this.stopped) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.nextRunAt = this.nowFn() + delayMs;
    entry.timer = setTimeout(() => {
      void this.execute(entry);
    }, delayMs);
    entry.timer.unref();
  }

  /** Runs a job once immediately (used by tests or manual trigger). */
  async runNow(name: string): Promise<boolean> {
    const entry = this.jobs.get(name);
    if (!entry) throw new Error(`JobScheduler: unknown job "${name}"`);
    return this.execute(entry, false);
  }

  private async execute(entry: InternalJob, reschedule = true): Promise<boolean> {
    if (this.stopped) return false;
    if (entry.running) {
      entry.skipsOverlap++;
      if (reschedule) this.arm(entry, entry.def.intervalMs);
      return false;
    }

    if (this.governor && entry.tier !== "core") {
      const snap = this.governor.snapshot();
      const shed =
        (entry.tier === "experimental" && snap.sheddingExperimental) ||
        (entry.tier === "standard" && snap.sheddingStandard);
      if (shed) {
        entry.skipsShed++;
        log("info", "scheduler skipped job under quota shedding", {
          job: entry.def.name,
          tier: entry.tier,
          weeklyPercent: snap.weeklyPercent,
        });
        if (reschedule) this.arm(entry, entry.def.intervalMs);
        return false;
      }
    }

    entry.running = true;
    const started = this.nowFn();
    let ok = true;
    try {
      await entry.def.run();
      entry.runs++;
      entry.consecutiveFailures = 0;
      entry.lastError = null;
    } catch (err) {
      ok = false;
      entry.runs++;
      entry.failures++;
      entry.consecutiveFailures++;
      entry.lastError = errorMessage(err).slice(0, 300);
      log("warn", "scheduled job failed", {
        job: entry.def.name,
        consecutiveFailures: entry.consecutiveFailures,
        error: entry.lastError,
      });
    } finally {
      entry.running = false;
      entry.lastRunAt = started;
      entry.lastDurationMs = Math.max(0, this.nowFn() - started);
      if (reschedule && !this.stopped) {
        const maxFactor = Math.max(1, entry.def.maxBackoffFactor ?? 4);
        const factor =
          entry.consecutiveFailures > 0
            ? Math.min(maxFactor, 2 ** Math.min(4, entry.consecutiveFailures - 1))
            : 1;
        this.arm(entry, entry.def.intervalMs * factor);
      }
    }
    return ok;
  }

  /** Stops all pending timers cleanly (graceful shutdown). */
  stopAll(): void {
    this.stopped = true;
    for (const entry of this.jobs.values()) {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = undefined;
      }
      entry.nextRunAt = null;
    }
  }

  /** Machine-readable telemetry snapshot for /admin/jobs and /health. */
  snapshot(): JobStatus[] {
    return [...this.jobs.values()].map((e) => ({
      name: e.def.name,
      tier: e.tier,
      intervalMs: e.def.intervalMs,
      running: e.running,
      runs: e.runs,
      skipsOverlap: e.skipsOverlap,
      skipsShed: e.skipsShed,
      failures: e.failures,
      consecutiveFailures: e.consecutiveFailures,
      lastRunAt: e.lastRunAt !== null ? new Date(e.lastRunAt).toISOString() : null,
      lastDurationMs: e.lastDurationMs,
      lastError: e.lastError,
      nextRunAt: e.nextRunAt !== null ? new Date(e.nextRunAt).toISOString() : null,
    }));
  }
}
