// A pacer on the paid API key (API_CYCLE_USD, 0 = off). 5 Dec 2026: $149 went on the key in one week, nearly all on
// 1-2 Dec while Codex and the Max plan were both out (documentary chapters $58, their checks $32). The owner's billing:
// a monthly credit (US$200) for the cycle from CLAUDE_CREDIT_RENEW_DAY (the 25th) to the next, auto-reload off; unused
// credit is wasted and overspending is not allowed. So the credit is spread over the cycle rather than spent in a burst:
//
//   budget            = API_CYCLE_USD - API_RESERVE_USD (the reserve is for other users of the key)
//   today's allowance = (budget - spent this cycle before today) / days left in the cycle, today included
//
// so a quiet day rolls its share forward. A call may reach the key only while today's spend is under today's allowance
// and the cycle's under the budget; a cycle whose spend cannot be read counts as spent (fail closed). The cycle is the
// credit's own (src/claudecredit.ts creditPeriod), in UTC like the usage logs.
//
// Priority goes to the work that decides how good a video is and has nowhere else to go: the top tier (writers, fact
// checks) and mid-tier calls with pictures (the vision scorers) use the key within the allowance and otherwise wait.
// Simple work (the low tier and mid-tier text) goes to the free fallback (Gemini or local Ollama) first, the key only
// as a last resort within the allowance. A wait fails the call with "waiting for allowance until <time>", which the
// episode worker treats as a wait, not a fault (src/pipeline.ts waitForAllowance): the video keeps its tries and is
// tried again until Max or Codex is back or the allowance renews (the next UTC day, or the next cycle). Catches that
// would carry on without an answer (a critic, a cold read) pass the wait up (rethrowIfWaiting).
// The figure is the usage logs on this machine (the live factory and its sandboxes) read every minute and a half, so a
// few calls in flight can pass it: keep the reserve for that. This sits on the key itself, under Max and Codex, so it
// only acts when a call would otherwise have been paid for.

import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { creditPeriod } from "../claudecredit.ts";
import { log } from "../lib/util.ts";
import { imagesOf, routeHintNow, siteOf } from "./codex.ts";
import {
  flushUsageSync,
  usageCost,
  type Llm,
  type StructuredOptions,
} from "./llm.ts";

/** How long one reading of the cycle's spend is trusted (it reads every usage file of the cycle). */
export const SPEND_CACHE_MS = 90_000;
/** A waiting video is looked at again this often: Max can come back within the hour (its holds are an hour). */
export const ALLOWANCE_RETRY_MINUTES = 60;
/**
 * How long a video waits for allowance at one step before its ordinary tries count again: long enough for Max's week
 * to reset and for a paused Codex to return (5 Dec 2026: Max back 9 Dec, Codex 10 Dec), so a wait never ends in a
 * rejection.
 */
export const ALLOWANCE_WAIT_HOURS = 8 * 24;
const DAY_MS = 86_400_000;

const WAIT = /waiting for allowance until (\S+?): /;

/** A call refused because the key's allowance is used up for now: a wait, never a fault of the video. */
export class AllowanceWaitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AllowanceWaitError";
  }
}

/** What has been spent on the key: this cycle (today included) and today, in dollars. Infinity: unreadable. */
export interface Spend {
  cycle: number;
  today: number;
}

/** Where the pacer stands now (pure). */
export interface Pace {
  budget: number;
  spentCycle: number;
  spentToday: number;
  /** Days left in the cycle, today included. */
  daysLeft: number;
  /** Today's allowance in dollars. */
  allowance: number;
  /** True while a call may reach the key. */
  open: boolean;
  /** When it opens again: the next UTC day, or the next cycle once the budget is spent. */
  reopens: Date;
  /** The cycle's first day and the day it renews, YYYY-MM-DD. */
  cycleStart: string;
  renews: string;
}

/** The pacer's reading for `now` (pure). Unreadable spend (Infinity) is closed. */
export function pace(
  spend: Spend,
  now: Date,
  opts: { cycleUsd: number; reserveUsd: number; renewDay: number },
): Pace {
  const { start, renews } = creditPeriod(now, opts.renewDay);
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const daysLeft = Math.max(1, Math.round((renews.getTime() - today) / DAY_MS));
  const budget = Math.max(0, opts.cycleUsd - opts.reserveUsd);
  const readable = Number.isFinite(spend.cycle) && Number.isFinite(spend.today);
  const before = readable ? Math.max(0, spend.cycle - spend.today) : Infinity;
  const allowance = readable ? Math.max(0, (budget - before) / daysLeft) : 0;
  const cycleOpen = readable && spend.cycle < budget;
  const open = cycleOpen && spend.today < allowance;
  return {
    budget,
    spentCycle: spend.cycle,
    spentToday: spend.today,
    daysLeft,
    allowance,
    open,
    reopens: readable && !cycleOpen ? renews : new Date(today + DAY_MS),
    cycleStart: start.toISOString().slice(0, 10),
    renews: renews.toISOString().slice(0, 10),
  };
}

const usd = (n: number) =>
  Number.isFinite(n) ? `$${n.toFixed(2)}` : "unreadable";

/** One line for the owner (pure): spent today, today's allowance, the cycle spent and left, days left. */
export function paceLine(p: Pace): string {
  return `API key: ${usd(p.spentToday)} spent today of ${usd(p.allowance)} allowed; this cycle (${p.cycleStart} to ${p.renews}) ${usd(p.spentCycle)} spent of ${usd(p.budget)}, ${Number.isFinite(p.spentCycle) ? usd(Math.max(0, p.budget - p.spentCycle)) : "unknown"} left, ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} to go.`;
}

/** The refusal's text (pure); the time is when the allowance opens again. */
export function allowanceMessage(p: Pace, site?: string): string {
  const why =
    !Number.isFinite(p.spentCycle) || !Number.isFinite(p.spentToday)
      ? "the API key's spend could not be read, so it counts as spent"
      : p.spentCycle >= p.budget
        ? `the API key has spent ${usd(p.spentCycle)} of this cycle's ${usd(p.budget)}; it reopens ${p.renews}`
        : `the API key has spent ${usd(p.spentToday)} of today's ${usd(p.allowance)} allowance (cycle: ${usd(p.spentCycle)} of ${usd(p.budget)}, ${p.daysLeft} days left)`;
  return `waiting for allowance until ${p.reopens.toISOString()}: ${why} (API_CYCLE_USD)${site ? `, so ${site} waits for Max, Codex or the next allowance rather than going to the local model` : ""}`;
}

/** Whether a step failed only for want of paid allowance (pure). */
export function lacksAllowance(message: string): boolean {
  return WAIT.test(message);
}

/** Whether an error is the allowance wait. */
export function isAllowanceWait(err: unknown): boolean {
  return (
    (err as Error)?.name === "AllowanceWaitError" ||
    lacksAllowance((err as Error)?.message ?? "")
  );
}

/**
 * For a catch that would carry on without a model's answer (a critic, a cold read, a frame ranking): the wait is not a
 * failed answer, so it goes up and the step waits instead of shipping less checked work.
 */
export function rethrowIfWaiting(err: unknown): void {
  if (isAllowanceWait(err)) throw err;
}

/** A small, steady spread (pure): the same key always lands on the same minute in 0..spreadMinutes-1. */
function spreadOf(key: string, spreadMinutes: number): number {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % spreadMinutes;
}

/** Minutes over which the videos waiting for the same reopening are spread, so they do not all rush the new allowance. */
export const REOPEN_SPREAD_MINUTES = 30;

/**
 * When to try again (pure): within the hour (times `gaps`), sooner if the allowance opens first, never within five
 * minutes. A try at the reopening is spread over REOPEN_SPREAD_MINUTES by `key` (the episode).
 */
export function allowanceRetryAt(message: string, now: Date, gaps = 1, key = ""): Date {
  const usual = now.getTime() + ALLOWANCE_RETRY_MINUTES * gaps * 60_000;
  const until = Date.parse(message.match(WAIT)?.[1] ?? "");
  if (!Number.isFinite(until)) return new Date(usual);
  const reopen = until + 60_000 + spreadOf(key, REOPEN_SPREAD_MINUTES) * 60_000;
  return new Date(Math.min(usual, Math.max(reopen, now.getTime() + 5 * 60_000)));
}

/**
 * Where the pacer reads spend for a data folder (pure): a sandbox (data/smoke/<name>) reads the live data folder, which
 * holds every sandbox's usage too, so a sandbox can never spend the live factory's allowance a second time.
 */
export function spendDirFor(dataDir: string): string {
  const abs = path.resolve(dataDir);
  return path.basename(path.dirname(abs)) === "smoke" ? path.dirname(path.dirname(abs)) : abs;
}

/**
 * The key's spend this credit cycle and today: every usage/<YYYY-MM-DD>.jsonl from the cycle's first day to today,
 * priced line by line as claudeSpend prices a day (Max, Codex and local lines cost nothing; Gemini is another bill),
 * the sandboxes' usage folders (data/smoke/<name>/usage, same key) included. A missing day is nothing spent; a live
 * folder with no usage folder yet is nothing spent only if the folder itself can be read; anything that cannot be read
 * throws, so the caller can fail closed. A torn line is skipped.
 */
export function readSpend(dataDir: string, now: Date, renewDay: number, emptyOk = false): Spend {
  flushUsageSync();
  const { start, renews } = creditPeriod(now, renewDay);
  const range = {
    from: start.toISOString().slice(0, 10),
    to: renews.toISOString().slice(0, 10),
    today: now.toISOString().slice(0, 10),
  };
  const usage = path.join(dataDir, "usage");
  let total: Spend;
  if (emptyOk && !fs.existsSync(usage)) {
    fs.readdirSync(dataDir); // throws when the data folder itself is missing or unreadable
    total = { cycle: 0, today: 0 };
  } else total = spendIn(usage, range);
  let smoke: string[] = [];
  try {
    smoke = fs.readdirSync(path.join(dataDir, "smoke"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
  }
  for (const name of smoke) {
    const sub = path.join(dataDir, "smoke", name, "usage");
    if (!fs.existsSync(sub)) continue;
    const s = spendIn(sub, range);
    total.cycle += s.cycle;
    total.today += s.today;
  }
  return total;
}

/** One usage folder's spend on the key for days from `from` (inclusive) to `to` (exclusive), and on `today`. */
function spendIn(dir: string, range: { from: string; to: string; today: string }): Spend {
  const out: Spend = { cycle: 0, today: 0 };
  for (const name of fs.readdirSync(dir)) {
    const day = name.match(/^(\d{4}-\d{2}-\d{2})\.jsonl$/)?.[1];
    if (!day || day < range.from || day >= range.to) continue;
    for (const line of fs.readFileSync(path.join(dir, name), "utf8").split("\n")) {
      if (!line.trim()) continue;
      let r: Parameters<typeof usageCost>[0] & { provider?: string };
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      if (r.provider === "gemini") continue;
      const cost = usageCost(r);
      if (!Number.isFinite(cost)) continue;
      out.cycle += cost;
      if (day === range.today) out.today += cost;
    }
  }
  return out;
}

/** The spend reading, with refresh() to drop the cached figure (after a call on the key has been metered). */
export type SpendFn = (() => Spend) & { refresh?: () => void };

/**
 * The spend, read at most once every SPEND_CACHE_MS (a new day is read at once). A failed read gives Infinity, so the
 * key counts as spent (fail closed), and is tried again after a minute.
 */
export function spendReader(
  dataDir: string,
  renewDay: number,
  opts: {
    ttlMs?: number;
    now?: () => Date;
    read?: (dataDir: string, now: Date, renewDay: number) => Spend;
    /** The live folder, named on purpose: a missing usage folder there is nothing spent (else it fails closed). */
    live?: boolean;
  } = {},
): SpendFn {
  const ttl = opts.ttlMs ?? SPEND_CACHE_MS;
  const now = opts.now ?? (() => new Date());
  const read = opts.read ?? ((d: string, n: Date, r: number) => readSpend(d, n, r, opts.live ?? false));
  let cached: { at: number; day: string; spend: Spend; ttl: number } | undefined;
  let warned = false;
  const fn: SpendFn = () => {
    const t = now();
    const day = t.toISOString().slice(0, 10);
    if (cached && cached.day === day && t.getTime() - cached.at < cached.ttl) return cached.spend;
    let spend: Spend;
    try {
      spend = read(dataDir, t, renewDay);
      if (!Number.isFinite(spend.cycle) || !Number.isFinite(spend.today)) throw new Error("not a number");
      warned = false;
    } catch (err) {
      spend = { cycle: Infinity, today: Infinity };
      if (!warned)
        log("warn", "API spend could not be read; the API key counts as spent", {
          error: ((err as Error)?.message ?? String(err)).slice(0, 200),
        });
      warned = true;
    }
    cached = { at: t.getTime(), day, spend, ttl: Number.isFinite(spend.cycle) ? ttl : 60_000 };
    return spend;
  };
  fn.refresh = () => {
    cached = undefined;
  };
  return fn;
}

/**
 * A rough cost per call on the key by tier, held against the allowance while the call runs (its usage line is only
 * written when it ends), so calls made side by side cannot all pass under the same reading.
 */
export const IN_FLIGHT_USD: Record<"top" | "mid" | "low", number> = { top: 0.5, mid: 0.1, low: 0.02 };

/** The refusal of a key that says it has no credit left (Anthropic's "credit balance is too low"). */
export function isOutOfCredit(err: unknown): boolean {
  return /credit balance|insufficient (?:credit|funds)|billing|reached your specified API usage limits/i.test(
    (err as Error)?.message ?? String(err),
  );
}

/**
 * When the key says it opens again (9 Dec 2026: "You have reached your specified API usage limits. You will regain
 * access on 2027-01-01 at 00:00 UTC.", the account's own monthly limit, apart from the credit cycle). Pure.
 */
export function keyReopensAt(err: unknown): Date | undefined {
  const m = /regain access on (\d{4}-\d{2}-\d{2})(?: at (\d{2}:\d{2}))?/i.exec((err as Error)?.message ?? String(err));
  if (!m) return undefined;
  const d = new Date(`${m[1]}T${m[2] ?? "00:00"}:00Z`);
  return Number.isFinite(d.getTime()) ? d : undefined;
}

/** The refusal's text once the key said it has no credit (pure). */
export function noCreditMessage(reopens: Date, site: string): string {
  return `waiting for allowance until ${reopens.toISOString()}: the API key refused for lack of credit, so it is closed until the cycle renews (${reopens.toISOString().slice(0, 10)}) (API_CYCLE_USD), and ${site} waits for Max or Codex rather than going to the local model`;
}

/** Marks a call apiFirst already sent to the key, with the key's error, so the layers below never pay for it twice. */
const keyTried = new AsyncLocalStorage<{ err: unknown }>();

export interface SpendCapOptions {
  /** API_CYCLE_USD: the credit per cycle; 0 or less, no pacer. */
  cycleUsd: number;
  /** API_RESERVE_USD: kept back for other users of the key. */
  reserveUsd?: number;
  /** CLAUDE_CREDIT_RENEW_DAY: the day the cycle starts (default 1). */
  renewDay?: number;
  /** The key's spend so far (spendReader); Infinity when it cannot be read. */
  spent: SpendFn;
  /** The free fallback (Gemini or local Ollama) for the low tier and mid-tier text. */
  local?: Llm;
  /**
   * True while Max and Codex are both unavailable (capped, paused or out): simple work tries the free fallback first
   * and the key only if that fails (owner, 5 Dec 2026). With the pacer on, simple work always goes local first.
   */
  localFirst?: () => boolean;
  /** Told of the pacer's reading on a call that reaches it; the caller says it once a day. */
  onPace?: (p: Pace) => void;
  /** Told on every refused call; the caller says it once a day. */
  onCapped?: (p: Pace) => void;
  now?: () => Date;
}

/** The key with the pacer in front, and whether the key is closed now (Max takes pictures then). */
export type CappedLlm = Llm & { capped?: () => boolean };

/** Whether a call may go to the free fallback (pure): never the top tier, never mid-tier pictures (the vision scorers). */
export function localAllowed(tier: "top" | "mid" | "low" | undefined, pictures: boolean): boolean {
  return tier === "low" || (tier === "mid" && !pictures);
}

/**
 * The API key with the free fallback and the pacer in front of it:
 *  - simple work (localAllowed) goes to the free fallback first (pacer on, or Max and Codex both out), the key only if
 *    it fails and the allowance is open;
 *  - the top tier and pictures go to the key while the allowance is open, and otherwise wait;
 *  - simple work the fallback failed waits when the allowance is closed;
 *  - a key that says it has no credit left is closed until the cycle renews, and the call waits (never "a usage
 *    limit", which Codex's router would answer from its emergency fallback);
 *  - a call apiFirst already sent to the key is never sent again.
 * With no pacer and no localFirst, the key itself.
 */
export function withSpendCap(api: Llm, opts: SpendCapOptions): CappedLlm {
  const on = opts.cycleUsd > 0;
  if (!on && !opts.localFirst) return api;
  const now = opts.now ?? (() => new Date());
  let inFlight = 0;
  let noCreditUntil = 0;
  const reading = (): Pace => {
    const s = opts.spent();
    const p = pace({ cycle: s.cycle + inFlight, today: s.today + inFlight }, now(), {
      cycleUsd: opts.cycleUsd,
      reserveUsd: opts.reserveUsd ?? 0,
      renewDay: opts.renewDay ?? 1,
    });
    if (now().getTime() < noCreditUntil) return { ...p, open: false, reopens: new Date(noCreditUntil) };
    return p;
  };
  const capped = () => on && !reading().open;
  return {
    capped,
    async structured<S extends z.ZodType>(o: StructuredOptions<S>): Promise<z.infer<S>> {
      const site = siteOf(o.site);
      const pictures = imagesOf(o.content).length > 0;
      const simple = Boolean(opts.local) && localAllowed(o.tier, pictures);
      if (simple && (on || opts.localFirst?.())) {
        try {
          return await opts.local!.structured({ ...o, site });
        } catch (err) {
          log("warn", "free fallback failed; the API key is the last resort", {
            site,
            error: ((err as Error)?.message ?? String(err)).slice(0, 200),
          });
        }
      }
      // apiFirst already paid the key for this call and it failed: its own error stands (a counted try), never a wait
      // that would pay for it again every hour.
      const tried = keyTried.getStore();
      if (tried) throw tried.err;
      if (!on) return api.structured(o);
      const p = reading();
      opts.onPace?.(p);
      if (!p.open) {
        opts.onCapped?.(p);
        throw new AllowanceWaitError(
          now().getTime() < noCreditUntil ? noCreditMessage(p.reopens, site) : allowanceMessage(p, site),
        );
      }
      const cost = IN_FLIGHT_USD[o.tier ?? "top"] * (pictures ? 2 : 1);
      inFlight += cost;
      try {
        return await api.structured(o);
      } catch (err) {
        if (!isOutOfCredit(err)) throw err;
        // The account's own limit names its date; otherwise the cycle's renewal.
        const reopens = keyReopensAt(err) ?? creditPeriod(now(), opts.renewDay ?? 1).renews;
        noCreditUntil = reopens.getTime();
        log("warn", "API key has no credit left; closed until the cycle renews (a restart reopens it after a top-up)", {
          site,
          reopens: reopens.toISOString(),
        });
        opts.onCapped?.(reading());
        throw new AllowanceWaitError(noCreditMessage(reopens, site));
      } finally {
        inFlight = Math.max(0, inFlight - cost);
        opts.spent.refresh?.();
      }
    },
  };
}

/**
 * Top-tier text work spends today's API allowance before Max while Codex is out (owner, 5 Dec 2026: unused credit is
 * wasted; with Codex available its steps go to Codex first, as before, so neither allowance is wasted): while the pacer
 * is open such a call goes to the key; when it is closed, or the key fails, it goes on to `next` (Max, then its usual
 * routing), marked so the key below is never asked for it again. Pictures, simple work and calls a WRITER_SPLIT test
 * sends to Codex keep their routing. Off, or a key with no pacer: `next` itself.
 */
export function apiFirst(next: Llm, key: CappedLlm, opts: { enabled: boolean; when?: () => boolean }): Llm {
  const capped = key.capped;
  if (!opts.enabled || !capped) return next;
  return {
    async structured<S extends z.ZodType>(o: StructuredOptions<S>): Promise<z.infer<S>> {
      const top = (o.tier ?? "top") === "top" && imagesOf(o.content).length === 0;
      if (!top || routeHintNow() === "codex" || !(opts.when?.() ?? true) || capped()) return next.structured(o);
      try {
        return await key.structured(o);
      } catch (err) {
        log("warn", "API key did not answer; Max takes the call", {
          site: siteOf(o.site),
          error: ((err as Error)?.message ?? String(err)).slice(0, 200),
        });
        // A wait cost nothing, so the key below may still be asked later; any other failure may have been paid for.
        return isAllowanceWait(err) ? next.structured(o) : keyTried.run({ err }, () => next.structured(o));
      }
    },
  };
}
