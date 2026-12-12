// A written long video waits for a narrator (2 Dec 2026). Two Cyberpunk documentaries were written the same day, each
// failed three times because ElevenLabs was short and the PC's voice was off for Orryy's render, and nearly six hours of
// Codex went on them. A script that only lacks a voice is kept, its tries unspent, and no new documentary is picked while
// one waits.
// 3 Dec 2026: Shorts wait too (SHORT_NARRATOR_WAIT_HOURS, 0 = off). With ElevenLabs spent and the PC's voice queued for
// memory, each Short spent its three tries within the hour and was lost. Nothing downstream holds a Short that is late at
// the voice step, so the wait is short (eight hours at most, breaking news three) and ends ninety minutes before a slot,
// which also leaves a ready spare time to fill it.
import type { Db } from "./db.ts";

/** How long a written long video waits: past it, it fails as before. The longest gap is a quiet weekend for the PC. */
export const NARRATOR_WAIT_HOURS = 96;
export const NARRATOR_RETRY_MINUTES = 30;
export const SHORT_NARRATOR_RETRY_MINUTES = 15;
/** Breaking news is not worth voicing much later than this. */
export const BREAKING_NARRATOR_WAIT_HOURS = 3;

/** Under every lane's stale limit (src/lanes.ts) and the hourly watch's own eight hours. */
export const SHORT_NARRATOR_MAX_HOURS = 8;
/** A Short with a slot stops waiting this long before it, then has its ordinary three tries. */
export const NARRATOR_SLOT_MARGIN_MINUTES = 90;

/** How long a Short in this lane waits for a narrator (pure); 0 = it does not. */
export function shortNarratorWaitHours(lane: string, setting: number): number {
  return Math.min(setting, lane === "news_breaking" ? BREAKING_NARRATOR_WAIT_HOURS : SHORT_NARRATOR_MAX_HOURS);
}

/** What each provider says when it has no voice to give, before anything is bought or rendered. */
const UNAVAILABLE =
  /^(?:ElevenLabs is not configured|ElevenLabs has -?\d+ characters left this month|ElevenLabs balance unknown\b.*|ElevenLabs keeps \d+ characters for the Shorts until its reset \(-?\d+ left\), so a long video waits for the local voice|local voice server is not running at \S+(?: \(its start script only runs on Windows\))?|local voice server did not become ready within \d+ minutes)$/;

/**
 * The backup voice going away partway costs nothing but time, and its finished takes are kept (src/voice/local.ts), so
 * it waits too, as long as no paid voice was reached (3 Dec 2026: three crashes of Liam ended two written videos).
 */
const LOCAL_LOST =
  /^(?:socket hang up|(?:read|connect|write) E[A-Z]+\b.*|fetch failed \([A-Z_]+\)|local voice timed out: no answer within \d+ minutes)$/;

/**
 * A step's failure that is only the lack of a voice (pure): every provider unavailable. narrate() folds every provider's
 * error into one line, so a take that failed partway, a refused key or a wrong server reads much the same; those go
 * through the ordinary three tries, or a fault after the narration was paid for would buy it again for days.
 */
export function lacksNarrator(message: string): boolean {
  const m = message.match(/^no narrator available \((.*)\)$/s);
  if (!m) return false;
  const parts = m[1]!.split(/; (?=(?:elevenlabs|local): )/);
  return parts.every((p) => {
    const why = p.replace(/^(?:elevenlabs|local): /, "").trim();
    return UNAVAILABLE.test(why) || (p.startsWith("local: ") && LOCAL_LOST.test(why));
  });
}

/** Since when an episode has waited, undefined when it has not. */
export async function waitingSince(db: Db, id: string): Promise<Date | undefined> {
  const [row] = await db.query<{ at: string | null }>(
    "SELECT min(created_at) AS at FROM events WHERE episode_id = $1 AND kind = 'narrator_wait' AND created_at > COALESCE((SELECT max(created_at) FROM events WHERE episode_id = $1 AND kind = 'retried'), '-infinity')",
    [id],
  );
  return row?.at ? new Date(row.at) : undefined;
}

/**
 * A long video already written but not yet rendered, oldest first: it is finished before another is begun (3 Dec 2026:
 * 92 long videos begun in 30 days, 6 published, and new rankings written while written ones waited for a voice or a
 * render). One begun or brought back longer ago than NARRATOR_WAIT_HOURS is stuck, and holds nothing back.
 */
export async function longUnfinished(db: Db, now: Date): Promise<string | undefined> {
  const [row] = await db.query<{ id: string }>(
    `SELECT e.id FROM episodes e WHERE e.lane = 'longform' AND e.status IN ('scripted','voiced')
       AND GREATEST(e.created_at, COALESCE((SELECT max(v.created_at) FROM events v WHERE v.episode_id = e.id AND v.kind = 'retried'), e.created_at))
         > $1::timestamptz - make_interval(hours => ${NARRATOR_WAIT_HOURS})
     ORDER BY e.created_at LIMIT 1`,
    [now],
  );
  return row?.id;
}

/** The faults of the failed narration check before the latest one, since the last retry (src/qa/narration.ts heardAgain). */
export async function earlierFaults(db: Db, id: string): Promise<Array<{ at: number; meant: string; heard: string }>> {
  const rows = await db.query<{ issues: unknown }>(
    `SELECT detail->'issues' AS issues FROM events WHERE episode_id = $1 AND kind = 'narration_check' AND detail->>'ok' = 'false'
       AND created_at > COALESCE((SELECT max(created_at) FROM events WHERE episode_id = $1 AND kind = 'retried'), '-infinity')
     ORDER BY created_at DESC, id DESC LIMIT 2`,
    [id],
  );
  const issues = rows[1]?.issues;
  return Array.isArray(issues)
    ? // A line a second listen heard as written (found) was never lost: it does not make a loss there now a second one.
      issues.filter((x) => typeof x?.at === "number" && typeof x?.heard === "string" && !x?.found).map((x) => ({ at: x.at, meant: String(x.meant ?? ""), heard: x.heard }))
    : [];
}

/** Takes of this episode the narration check found fault with, since it was last brought back by hand. */
export async function failedChecks(db: Db, id: string): Promise<number> {
  const [row] = await db.query<{ n: string | number }>(
    `SELECT count(*) AS n FROM events WHERE episode_id = $1 AND kind = 'narration_check' AND detail->>'ok' = 'false'
       AND created_at > COALESCE((SELECT max(created_at) FROM events WHERE episode_id = $1 AND kind = 'retried'), '-infinity')`,
    [id],
  );
  return Number(row?.n ?? 0);
}
