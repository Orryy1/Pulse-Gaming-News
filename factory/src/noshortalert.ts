// The dead man's switch (src/server.ts): once a day, after the publish window closes, one alert if no Short went out in
// the last 26 hours, saying what the Shorts did instead. Before 11 Dec 2026 it fired again on every restart in that hour
// (7 Dec: four alerts in 38 minutes while the factory crash-looped), counted a long video as a Short, and quoted the
// newest episode of any lane with its raw error body ('Latest episode is "selected". 400 {"type":"error",...}': a
// long-form episode waiting on the Claude API limit), which read as a fault in a Short that did not exist.
import type { Db } from "./db.ts";

export const NO_SHORT_HOURS = 26;
/** Lanes that are not Shorts: a long video going out says nothing about the Shorts. */
export const NOT_SHORT_SQL = `coalesce(lane, '') NOT IN ('longform', 'documentary', 'twin')`;
/** The settings row holding the last day the check ran, so a restart in the hour does not run it again. */
export const NO_SHORT_KEY = "no_short_alert_day";
/** Statuses a Short ends in without going out; anything else not published is still being made. */
const STOPPED = new Set(["failed", "rejected"]);

/** A stored error in plain words (pure): an API's JSON body gives its message, nothing else; one line, at most 200 characters. */
export function plainError(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  const message = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1];
  const code = /^(\d{3})\s*\{/.exec(text)?.[1];
  const out = message
    ? `${code ? `API error ${code}: ` : ""}${message.replace(/\\[nrt]/g, " ").replace(/\\(.)/g, "$1")}`
    : text;
  const line = out.replace(/\s+/g, " ").trim();
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/**
 * Claims today's check (survives restarts): today's key once the publish window has closed and no process has claimed
 * the day yet, else undefined. The claim is one statement, so two processes on one database cannot both run it.
 */
export async function claimNoShortCheck(db: Db, endHourUtc: number, now: Date): Promise<string | undefined> {
  if (now.getUTCHours() < endHourUtc) return undefined;
  const day = now.toISOString().slice(0, 10);
  const won = await db.query<{ key: string }>(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
     WHERE settings.value IS DISTINCT FROM EXCLUDED.value
     RETURNING key`,
    [NO_SHORT_KEY, day],
  );
  return won.length ? day : undefined;
}

interface ShortRow {
  id: string;
  lane: string | null;
  status: string;
  last_error: string | null;
  headline: string | null;
}

/**
 * The alert when no Short went out in the last NO_SHORT_HOURS (published, its go-live time or, without one, its upload,
 * or last of all its last update, in the window; a Short scheduled later counts, it is uploaded), else undefined. It names the newest Short and
 * what it is waiting on, how the window's Shorts ended, and the most common stop, in plain words.
 */
export async function noShortAlert(
  db: Db,
  now: Date,
): Promise<{ title: string; detail: string } | undefined> {
  const since = new Date(
    now.getTime() - NO_SHORT_HOURS * 3600_000,
  ).toISOString();
  const [out] = await db.query<{ n: string }>(
    `SELECT count(*) AS n FROM episodes
     WHERE status = 'published' AND ${NOT_SHORT_SQL} AND coalesce(publish_at, (SELECT max(v.created_at) FROM events v WHERE v.episode_id = episodes.id AND v.kind = 'uploaded'), updated_at) > $1::timestamptz`,
    [since],
  );
  if (Number(out?.n ?? 0) > 0) return undefined;
  const recent = await db.query<ShortRow>(
    `SELECT id, lane, status, last_error, coalesce(script_json->>'headline', story_json->>'headline') AS headline
     FROM episodes WHERE ${NOT_SHORT_SQL} AND created_at > $1::timestamptz ORDER BY created_at DESC`,
    [since],
  );
  const [newest] = recent.length
    ? recent
    : await db.query<ShortRow>(
        `SELECT id, lane, status, last_error, coalesce(script_json->>'headline', story_json->>'headline') AS headline
         FROM episodes WHERE ${NOT_SHORT_SQL} ORDER BY created_at DESC LIMIT 1`,
      );
  const lines: string[] = [];
  if (!newest) lines.push("No Shorts yet.");
  else {
    const name = newest.headline
      ? `"${newest.headline}" (${newest.lane ?? "short"}, ${newest.id})`
      : `${newest.id} (${newest.lane ?? "short"})`;
    const why = plainError(newest.last_error);
    const state = STOPPED.has(newest.status)
      ? `${newest.status}${why ? `: ${why}` : ""}`
      : `still in progress (${newest.status})${why ? `, retrying after: ${why}` : ""}`;
    lines.push(
      `Newest Short: ${name}, ${state}.`,
    );
  }
  if (recent.length) {
    const by = new Map<string, number>();
    for (const r of recent) {
      const k =
        STOPPED.has(r.status) || r.status === "published"
          ? r.status
          : "in progress";
      by.set(k, (by.get(k) ?? 0) + 1);
    }
    lines.push(
      `Shorts started in the last ${NO_SHORT_HOURS} hours: ${recent.length} (${[...by].map(([k, n]) => `${n} ${k}`).join(", ")}).`,
    );
    const reasons = new Map<string, number>();
    for (const r of recent)
      if (STOPPED.has(r.status) && r.last_error) {
        const k = plainError(r.last_error).slice(0, 120);
        reasons.set(k, (reasons.get(k) ?? 0) + 1);
      }
    const top = [...reasons].sort((a, b) => b[1] - a[1])[0];
    if (top) lines.push(`Most common stop (${top[1]}x): ${top[0]}`);
  } else
    lines.push(`No Short was started in the last ${NO_SHORT_HOURS} hours.`);
  return {
    title: `No Short published in the last ${NO_SHORT_HOURS} hours`,
    detail: lines.join("\n"),
  };
}
