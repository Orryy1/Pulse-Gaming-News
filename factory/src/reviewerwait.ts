// A Short waits for a writer instead of spending its tries (2 Dec 2026). With Codex over its limit and Claude out too,
// eight stories failed at "selected" on 30 Nov, all three tries gone within the hour on an outage that had nothing to do
// with the story. REVIEWER_WAIT_HOURS (0 = off). Writing steps only: at "voiced" every try renders again, and an
// unscored shot or a dropped fetch there can be the video's own fault.
import type { Db } from "./db.ts";

export const REVIEWER_RETRY_MINUTES = 30;

const CIRCUIT = /^codex circuit open until (\S+) \(/;

/** A Short with a slot stops waiting this long before it, so its three tries and a spare still fit. */
export const REVIEWER_SLOT_MARGIN_MINUTES = 90;

/** Whether a Short's failed step is only the lack of a writer (pure). */
export function lacksReviewer(status: string, message: string): boolean {
  return (status === "selected" || status === "scripted") && CIRCUIT.test(message);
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
