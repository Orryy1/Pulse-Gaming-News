// A written long video waits for a narrator (2 Dec 2026). Two Cyberpunk documentaries were written the same day, each
// failed three times because ElevenLabs was short and the PC's voice was off for Orryy's render, and nearly six hours of
// Codex went on them. A script that only lacks a voice is kept, its tries unspent, and no new documentary is picked while
// one waits.
// 3 Dec 2026: Shorts wait too (SHORT_NARRATOR_WAIT_HOURS, 0 = off). With ElevenLabs spent and the PC's voice queued for
// memory, each Short spent its three tries within the hour and was lost. A refilled slot could not be voiced either, so
// a slot does not end the wait; the upload step already re-slots a late Short or holds stale news for the owner.
import type { Db } from "./db.ts";

/** How long a written long video waits: past it, it fails as before. The longest gap is a quiet weekend for the PC. */
export const NARRATOR_WAIT_HOURS = 96;
export const NARRATOR_RETRY_MINUTES = 30;
export const SHORT_NARRATOR_RETRY_MINUTES = 15;
/** Breaking news is not worth voicing much later than this. */
export const BREAKING_NARRATOR_WAIT_HOURS = 3;

/** How long a Short in this lane waits for a narrator (pure); 0 = it does not. */
export function shortNarratorWaitHours(lane: string, setting: number): number {
  return lane === "news_breaking" ? Math.min(setting, BREAKING_NARRATOR_WAIT_HOURS) : setting;
}

/** What each provider says when it has no voice to give, before anything is bought or rendered. */
const UNAVAILABLE =
  /^(?:ElevenLabs is not configured|ElevenLabs has -?\d+ characters left this month|ElevenLabs balance unknown\b.*|local voice server is not running at \S+(?: \(its start script only runs on Windows\))?|local voice server did not become ready within \d+ minutes)$/;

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

/** A written documentary held for a narrator, oldest first. */
export async function documentaryWaiting(db: Db): Promise<string | undefined> {
  const [row] = await db.query<{ id: string }>(
    "SELECT id FROM episodes WHERE lane = 'longform' AND status = 'scripted' AND factcheck_json->>'doc' = 'true' AND last_error LIKE 'no narrator available%' ORDER BY created_at LIMIT 1",
  );
  return row?.id;
}
