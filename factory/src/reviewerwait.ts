// A Short waits for a writer or reviewer instead of spending its tries (2 Dec 2026). With Codex over its limit and the
// PC's vision relay refused, eight stories failed at "selected" on 30 Nov and Shorts failed at "voiced" on 1-2 Dec, all
// three tries gone in under an hour on an outage that had nothing to do with the video. REVIEWER_WAIT_HOURS (0 = off).
// The review itself is never skipped: the same step runs again later and must pass.
import type { Db } from "./db.ts";

export const REVIEWER_RETRY_MINUTES = 30;

const CIRCUIT = /^codex circuit open until (\S+) \(/;
// Taken only from the render step, where the picture checks are the network calls that drop.
const DROPPED = /^fetch failed \((?:ECONNRESET|EPIPE|ECONNREFUSED)\)$/;
const UNSCORED = "Incomplete ChatGPT shot review";

/** Whether a Short's failed step is only the lack of a writer or reviewer (pure). */
export function lacksReviewer(status: string, message: string): boolean {
  if (CIRCUIT.test(message)) return status === "selected" || status === "scripted" || status === "voiced";
  return status === "voiced" && (message === UNSCORED || DROPPED.test(message));
}

/** When to try again (pure): as the circuit closes if that is sooner than the usual gap, never within five minutes. */
export function reviewerRetryAt(message: string, now: Date): Date {
  const usual = now.getTime() + REVIEWER_RETRY_MINUTES * 60_000;
  const until = Date.parse(message.match(CIRCUIT)?.[1] ?? "");
  if (!Number.isFinite(until)) return new Date(usual);
  return new Date(Math.min(usual, Math.max(until + 60_000, now.getTime() + 5 * 60_000)));
}

/** Since when an episode has waited, undefined when it has not. A manual retry starts the clock again. */
export async function reviewerWaitingSince(db: Db, id: string): Promise<Date | undefined> {
  const [row] = await db.query<{ at: string | null }>(
    "SELECT min(created_at) AS at FROM events WHERE episode_id = $1 AND kind = 'reviewer_wait' AND created_at > COALESCE((SELECT max(created_at) FROM events WHERE episode_id = $1 AND kind = 'retried'), '-infinity')",
    [id],
  );
  return row?.at ? new Date(row.at) : undefined;
}
