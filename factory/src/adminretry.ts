import { lacksNarrator } from "./narratorwait.ts";
import { sentencesOf } from "./editorial/longform.ts";

/**
 * Which episodes /admin/retry?rewrite=1 writes again from their stored topic (src/server.ts). Pure, so it is tested
 * without a server or a database.
 *
 * A failed episode that never reached the voice was always allowed (20 Nov 2026: the weekly explainer after a
 * spoiler fix). From 25 Nov 2026 a rejected long video is too, voiced or not, so one rejected by hand for a fault
 * since fixed is written again under the new rules: "The Fall and Return of Cyberpunk 2077" was rejected for 18 lines
 * its fact check disputed, before DOC_FACT_DISCIPLINE. Its script, voice and every upload and approval field go; the
 * stored topic (factcheck_json) stays. Never a rejected Short (rumours, thin sources, twins and rehearsals are
 * rejected on purpose), and never one that reached YouTube: that one is the owner's to handle.
 */
export interface RetryCandidate {
  status: string;
  lane: string;
  assets_json: { audio?: unknown } | null;
  youtube_video_id: string | null;
}

export function rewriteRetry(
  ep: RetryCandidate,
): { ok: true; clearAssets: boolean } | { ok: false; why: string } {
  if (ep.status === "failed" && !ep.assets_json?.audio)
    return { ok: true, clearAssets: false };
  if (ep.status === "rejected") {
    if (ep.lane !== "longform")
      return {
        ok: false,
        why: "only a rejected long video is written again; a rejected Short was rejected on purpose",
      };
    if (ep.youtube_video_id)
      return {
        ok: false,
        why: "a rejected episode that reached YouTube is not rewritten",
      };
    return { ok: true, clearAssets: true };
  }
  return {
    ok: false,
    why: "only a failed episode that never reached the voice, or a rejected long video, is written again",
  };
}

/** The columns a rewritten rejected episode starts afresh: its script, voice, approval and any upload state. */
export const REWRITE_CLEARED_COLUMNS = [
  "script_json",
  "assets_json",
  "qa_json",
  "approved_by",
  "approval_mode",
  "approval_requested_at",
  "upload_session_uri",
  "publish_at",
  "youtube_status",
] as const;

/**
 * A written long video that failed only because no narrator was free, or whose takes came out wrong (4 Dec 2026: the
 * Half-Life ranking ep_20261203_617090fe, garbled three times by the backup voice's overlapping takes) (3 Dec 2026: the Cyberpunk 2077 documentary
 * ep_20261202_c59c3b05 failed three times on 2 Dec while ElevenLabs was short and the PC's voice gave way to an Orryy
 * render, before src/narratorwait.ts kept such scripts waiting). /admin/retry puts it back to "scripted" with its
 * script and slot, so it is voiced as written rather than written again. Pure.
 */
export interface RevoiceCandidate {
  status: string;
  lane: string;
  assets_json: { audio?: unknown } | null;
  script_json: unknown;
  last_error: string | null;
}

/** The narration itself came out wrong (src/pipeline.ts): the words are sound, so they are voiced again, not written again. */
const BAD_TAKES = /^narration check failed/;

export function revoiceRetry(ep: RevoiceCandidate): boolean {
  return (
    ep.status === "failed" &&
    ep.lane === "longform" &&
    !ep.assets_json?.audio &&
    ep.script_json != null &&
    (lacksNarrator(ep.last_error ?? "") || BAD_TAKES.test(ep.last_error ?? ""))
  );
}

/**
 * /admin/retry?revoice=1 (src/server.ts): a rejected long video whose narration came out wrong is voiced again from its
 * script (11 Dec 2026: the Ace Combat ranking ep_20261211_3321f559 went on with "21 missions" and "YF-22" cut off at the
 * ends of their takes and was rejected by hand before its render). Its voice and everything made from it go; its script
 * and slot stay. Never a Short, and never one that reached YouTube: that one is the owner's to handle. Pure.
 */
export function rejectedRevoice(
  ep: Pick<RevoiceCandidate, "status" | "lane" | "script_json"> & { youtube_video_id: string | null },
): { ok: true } | { ok: false; why: string } {
  if (ep.status !== "rejected") return { ok: false, why: "only a rejected long video is voiced again this way" };
  if (ep.lane !== "longform") return { ok: false, why: "only a long video is voiced again this way; a rejected Short was rejected on purpose" };
  if (ep.youtube_video_id) return { ok: false, why: "a rejected episode that reached YouTube is not voiced again" };
  if (ep.script_json == null) return { ok: false, why: "it has no script to voice" };
  return { ok: true };
}

/** The columns a rejected long video voiced again starts afresh: everything made from its voice, and its approval and upload state. */
export const REVOICE_CLEARED_COLUMNS = [
  "assets_json",
  "qa_json",
  "approved_by",
  "approval_mode",
  "approval_requested_at",
  "upload_session_uri",
  "publish_at",
  "youtube_status",
] as const;

/**
 * /admin/edit (src/server.ts): a long video's written script corrected line by line before it is voiced (4 Dec 2026:
 * the Cyberpunk 2077 documentary read in full had an unanswered question, two empty "case" lines and a description
 * promising a chapter it no longer had; writing it again would cost hours and bring new faults).
 * - Only a script /admin/retry can then voice as written (revoiceRetry): failed, never voiced, never uploaded. A
 *   "scripted" one may be in the voice step, which writes its own copy back, so it is never edited.
 * - Edits apply one after another, each found exactly once (as written, no unescaping) in the script as it stands.
 * - Each edit keeps its string's sentence count, so every sentence outside it keeps its place and its picture.
 * - Nothing is emptied, and on-screen words (a moment's emphasis, a card's main line) the edited text spoke stay spoken.
 * Pure.
 */
export function scriptEdit(
  ep: RevoiceCandidate & { youtube_video_id?: string | null },
  edits: unknown,
): { ok: true; script: unknown } | { ok: false; why: string } {
  if (ep.lane !== "longform") return { ok: false, why: "only a long video's script is edited here" };
  if (!revoiceRetry(ep) || ep.youtube_video_id)
    return { ok: false, why: "only a failed long video waiting to be voiced as written can be edited" };
  if (
    !Array.isArray(edits) ||
    !edits.length ||
    edits.some((e) => typeof e?.find !== "string" || typeof e?.replace !== "string" || e.find.trim().length < 8)
  )
    return { ok: false, why: "edits must be a list of { find, replace } with a find of 8 characters or more" };
  const shown = new Set<string>();
  const cards = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(cards);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.emphasis === "string" && o.emphasis.trim().length > 2) shown.add(o.emphasis.trim());
      const g = o.graphic as { primary?: unknown } | undefined;
      if (typeof g?.primary === "string" && g.primary.trim().length > 2) shown.add(g.primary.trim());
      Object.values(o).forEach(cards);
    }
  };
  cards(ep.script_json);
  let script: unknown = ep.script_json;
  for (const e of edits as Array<{ find: string; replace: string }>) {
    const n = stringsOf(script).reduce((sum, x) => sum + (x.split(e.find).length - 1), 0);
    if (n !== 1) return { ok: false, why: `"${e.find.slice(0, 60)}" appears ${n} times, not once` };
    let was = "";
    let now = "";
    const walk = (v: unknown): unknown => {
      if (typeof v === "string") {
        if (!v.includes(e.find)) return v;
        was = v;
        now = v.split(e.find).join(e.replace);
        return now;
      }
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    script = walk(script);
    if (was.trim() && !now.trim()) return { ok: false, why: `a line would be emptied: "${was.slice(0, 60)}"` };
    if (sentencesOf(was).length !== sentencesOf(now).length)
      return { ok: false, why: `a sentence count would change, so its pictures would slip: "${e.replace.slice(0, 80)}"` };
    const lost = [...shown].find((t) => was.includes(t) && !now.includes(t));
    if (lost) return { ok: false, why: `"${lost}" is on screen with this line and would no longer be spoken` };
  }
  return { ok: true, script };
}

/** Every string in a script, in order. */
function stringsOf(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => stringsOf(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => stringsOf(x, out));
  return out;
}
