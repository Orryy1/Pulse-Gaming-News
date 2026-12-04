import { lacksNarrator } from "./narratorwait.ts";
import { applyEdits } from "./editorial/revise.ts";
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
 * /admin/edit (src/server.ts): a long video's written script corrected line by line before it is voiced (4 Dec 2026:
 * the Cyberpunk 2077 documentary read in full had an unanswered question, two empty "case" lines and a description
 * promising a chapter it no longer had; writing it again would cost hours and bring new faults). Each find must
 * appear exactly once; every string keeps its sentence count, so each sentence keeps its picture; nothing is emptied.
 * Only a long video not yet voiced or uploaded. Pure.
 */
export function scriptEdit(
  ep: RevoiceCandidate & { youtube_video_id?: string | null },
  edits: ReadonlyArray<{ find: string; replace: string }>,
): { ok: true; script: unknown } | { ok: false; why: string } {
  if (ep.lane !== "longform") return { ok: false, why: "only a long video's script is edited here" };
  if (!["failed", "rejected", "scripted"].includes(ep.status) || ep.assets_json?.audio || ep.youtube_video_id)
    return { ok: false, why: "only a script not yet voiced or uploaded can be edited" };
  if (ep.script_json == null) return { ok: false, why: "no script" };
  if (!edits.length || edits.some((e) => typeof e?.find !== "string" || typeof e?.replace !== "string" || e.find.trim().length < 8))
    return { ok: false, why: "edits must be { find, replace } with a find of 8 characters or more" };
  const strings = stringsOf(ep.script_json);
  for (const e of edits) {
    const n = strings.reduce((sum, s) => sum + (s.split(e.find).length - 1), 0);
    if (n !== 1) return { ok: false, why: `"${e.find.slice(0, 60)}" appears ${n} times, not once` };
  }
  const script = applyEdits(ep.script_json, [...edits]);
  if (!script) return { ok: false, why: "the edits did not apply" };
  const after = stringsOf(script);
  if (after.length !== strings.length) return { ok: false, why: "the script's shape changed" };
  for (let i = 0; i < strings.length; i++) {
    const was = strings[i]!;
    const now = after[i] ?? "";
    if (was === now) continue;
    if (was.trim() && !now.trim()) return { ok: false, why: `a line would be emptied: "${was.slice(0, 60)}"` };
    if (sentencesOf(was).length !== sentencesOf(now).length)
      return { ok: false, why: `a sentence count would change, so its pictures would slip: "${now.slice(0, 80)}"` };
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
