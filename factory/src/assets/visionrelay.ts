// Whether the PC's vision relay (Ollama behind the PulseGaming-Ollama service) is answering, and the guard that
// keeps picture work off the paid Claude API while it is not. 7-11 Nov 2026: the relay's service host died on a
// log folder it could not write and stayed down for four days, and every frame check it would have screened went
// to Claude instead. The owner's rule since: no extra paid spend. With VISION_PAID_FALLBACK off (the default) a
// call carrying images is never sent to Claude while the relay is down. Codex takes it where CODEX_VISION allows
// (src/editorial/codex.ts); otherwise the call fails with VisionPausedError and each caller falls back to what it
// does without a model (the motion rule for clips, no picks for stills, the check skipped), so no slot waits.
// One alert when the relay goes down and one when it is back, never one per call.

import type { Llm, LlmContent } from "../editorial/llm.ts";
import { log } from "../lib/util.ts";

export const PAUSED_ALERT =
  "Picture checks paused: the PC vision relay is down";
export const BACK_ALERT =
  "Picture checks back on: the PC vision relay is answering again";
/** The PC is up but its render guard refuses Mac vision during an Orryy render or a big GPU job: expected, not a fault. */
export const GUARD_ALERT =
  "Picture checks paused by the PC's render guard (expected during Orryy renders or big GPU jobs)";
/** A pause past guardMaxMs that the PC's render guard no longer explains (guard off for guardOffGraceMs and the relay
 *  still refusing): the relay itself is probably down. Keep "3 hours" in step with guardMaxMs's default.
 *  2 Dec 2026: an Orryy render ran past 3 hours with the guard still on and this fired as a false outage on elapsed
 *  time alone, so the PC is asked again before it is said. */
export const GUARD_LONG_ALERT =
  "Picture checks paused for over 3 hours and the PC's render guard no longer explains it: the PC vision relay is probably down";
/** The guard has said "on" for longer than guardHardMaxMs: no render runs that long, so the guard may be stuck. */
export const GUARD_STUCK_ALERT =
  "Picture checks paused for over 12 hours with the PC's render guard still on: the guard may be stuck";

/** A picture call refused because the relay is down and the paid fallback is off. */
export class VisionPausedError extends Error {
  constructor() {
    super(
      "picture check skipped: the PC vision relay is down and VISION_PAID_FALLBACK is off",
    );
    this.name = "VisionPausedError";
  }
}

export function isVisionPaused(err: unknown): boolean {
  return (
    err instanceof VisionPausedError ||
    (err as Error | undefined)?.name === "VisionPausedError"
  );
}

/** `value` for a refused picture call, anything else thrown on: `.catch(whenVisionPaused(fallback))`. */
export function whenVisionPaused<T>(value: T): (err: unknown) => T {
  return (err) => {
    if (isVisionPaused(err)) return value;
    throw err;
  };
}

/** True when a call's content carries at least one image. */
export function hasImages(content: string | LlmContent): boolean {
  return typeof content !== "string" && content.some((p) => p.type === "image");
}

export type RelayState = "unknown" | "up" | "down";

export interface VisionRelay {
  /** True while the relay is down. Probes it when the last word on it is older than `probeEveryMs`. */
  down(): Promise<boolean>;
  /**
   * A real vision call's outcome. A failed call marks the relay down until a call succeeds: a server that answers
   * the probe but cannot run the model is still down for picture work.
   */
  report(up: boolean, error?: string): void;
  state(): RelayState;
}

export interface RelayOptions {
  /** True when the relay answers (a cheap request, no model run). */
  probe: () => Promise<boolean>;
  /** The owner's alert: called once when the relay goes down and once when it is back. */
  alert: (text: string) => unknown;
  /** Called when the relay comes back, so local screening resumes at once. */
  onUp?: () => void;
  now?: () => number;
  /** How long a probe's answer stands (default one minute). */
  probeEveryMs?: number;
  /**
   * True when the PC says its render guard is refusing Mac vision right now. The relay refuses by closing the
   * connection, which looks the same as the vision service being off, so only the PC's own word counts: with the
   * guard on, the pause is announced as GUARD_ALERT, and only a pause past guardMaxMs is called an outage.
   */
  pcUp?: () => Promise<boolean>;
  /**
   * How long a guard pause may last before the PC is asked again (default 3 hours). Past it, the pause is an outage
   * only once the PC's guard has been off for guardOffGraceMs with the relay still refusing: some Orryy renders run
   * far longer than 3 hours, and when one ends the guard drops minutes before the relay is seen answering again.
   */
  guardMaxMs?: number;
  /** How long the guard must be off, with the relay still down, before the outage is said (default 15 minutes). */
  guardOffGraceMs?: number;
  /** A guard still on after this long is called stuck (default 12 hours). */
  guardHardMaxMs?: number;
}

export function createVisionRelay(opts: RelayOptions): VisionRelay {
  const now = opts.now ?? Date.now;
  const every = opts.probeEveryMs ?? 60_000;
  let state: RelayState = "unknown";
  // A down set by a failed call is lifted only by a call that works, never by the probe alone.
  let sticky = false;
  let heardAt = 0;
  let probing: Promise<boolean> | undefined;
  const guardMax = opts.guardMaxMs ?? 3 * 3_600_000;
  const guardGrace = opts.guardOffGraceMs ?? 15 * 60_000;
  const guardHardMax = opts.guardHardMaxMs ?? 12 * 3_600_000;
  // When this pause began, and whether the owner has been told it is an outage (not just the guard).
  let downSince = 0;
  // Which pause this is: an answer asked for in an earlier one is dropped, even at the same clock time.
  let pause = 0;
  let outageSaid = false;
  // Past guardMax: when the PC was last asked about its guard, which ask is in flight (0: none; a counter, so an
  // earlier pause's late answer never clears a newer ask), and since when it is off.
  let guardAskedAt = 0;
  let asks = 0;
  let guardAsking = 0;
  let guardOffSince = 0;
  let guardLongLogged = false;
  const say = (text: string) => {
    try {
      Promise.resolve(opts.alert(text)).catch(() => undefined);
    } catch {
      // an alert that cannot be sent never stops the work
    }
  };
  const askGuard = () => {
    guardAskedAt = now();
    const ask = ++asks;
    guardAsking = ask;
    const since = pause;
    // Never awaited: down() sits on the frame path, and pcUp can take up to its own timeout.
    void Promise.resolve()
      .then(() => (opts.pcUp ? opts.pcUp() : false))
      .catch(() => false)
      .then((guardOn) => {
        if (guardAsking === ask) guardAsking = 0;
        if (state !== "down" || pause !== since || outageSaid) return;
        if (guardOn) {
          guardOffSince = 0;
          if (now() - downSince > guardHardMax) {
            outageSaid = true;
            log("warn", "PC render guard on for over 12 hours: calling it stuck");
            say(GUARD_STUCK_ALERT);
          } else if (!guardLongLogged) {
            guardLongLogged = true;
            log("info", "PC vision relay paused past 3 hours, but the PC's render guard is still on: still expected");
          }
          return;
        }
        if (!guardOffSince) guardOffSince = now();
        if (now() - guardOffSince < guardGrace) return;
        outageSaid = true;
        log("warn", "PC vision relay still down with the PC's guard off: calling it an outage");
        say(GUARD_LONG_ALERT);
      });
  };
  const set = (up: boolean, fromCall: boolean, error?: string) => {
    heardAt = now();
    if (up) {
      if (state === "down" && sticky && !fromCall) return;
      const was = state;
      state = "up";
      sticky = false;
      if (was === "down") {
        log("info", "PC vision relay is back; picture checks on again");
        // A guard pause ending is routine: only an announced outage gets a "back" alert.
        if (outageSaid) say(BACK_ALERT);
        outageSaid = false;
        opts.onUp?.();
      }
      return;
    }
    if (fromCall) sticky = true;
    if (state === "down") return;
    state = "down";
    downSince = now();
    pause++;
    guardAskedAt = 0;
    guardAsking = 0;
    guardOffSince = 0;
    guardLongLogged = false;
    log(
      "warn",
      "PC vision relay is down; picture checks paused, nothing goes to the paid API",
      { error },
    );
    if (!opts.pcUp) {
      outageSaid = true;
      say(PAUSED_ALERT);
      return;
    }
    const since = pause;
    const pcUp = opts.pcUp;
    void Promise.resolve()
      .then(() => pcUp())
      .catch(() => false)
      .then((pc) => {
        if (state !== "down" || pause !== since) return;
        if (pc) {
          log("info", "PC is up: the pause is its render guard (expected)");
          say(GUARD_ALERT);
        } else {
          outageSaid = true;
          say(PAUSED_ALERT);
        }
      });
  };
  return {
    async down() {
      if (
        state === "down" &&
        !outageSaid &&
        now() - downSince > guardMax &&
        !guardAsking &&
        now() - guardAskedAt >= every
      )
        askGuard();
      if (state !== "unknown" && now() - heardAt < every)
        return state === "down";
      if (state === "down" && sticky) {
        // A failed real call keeps it down until a call works: a probe alone cannot lift it, so none is sent.
        heardAt = now();
        return true;
      }
      probing ??= opts
        .probe()
        .catch(() => false)
        .then((up) => {
          set(up, false, up ? undefined : "no answer to the probe");
          return !up;
        })
        .finally(() => {
          probing = undefined;
        });
      return probing;
    },
    report(up, error) {
      set(up, true, error);
    },
    state: () => state,
  };
}

/**
 * Claude with picture calls refused while the relay is down (VISION_PAID_FALLBACK off). Text calls, and every
 * call while the relay answers, go through untouched. With the paid fallback on this is Claude as before.
 */
export function withVisionGuard(
  llm: Llm,
  opts: { paidFallback: boolean; relayDown: () => Promise<boolean> },
): Llm {
  if (opts.paidFallback) return llm;
  return {
    async structured(o) {
      // Not knowing is not a licence to spend: a relay check that throws counts as down.
      if (hasImages(o.content) && (await opts.relayDown().catch(() => true)))
        throw new VisionPausedError();
      return llm.structured(o);
    },
  };
}
