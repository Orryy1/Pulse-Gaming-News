import type { Episode } from "./episodes.ts";
import { lacksNarrator } from "./narratorwait.ts";
import { wrongFiles, type ScoredShot } from "./qa/releaseGate.ts";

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
 * A written long video that failed only because no narrator was free (3 Dec 2026: the Cyberpunk 2077 documentary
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

export function revoiceRetry(ep: RevoiceCandidate): boolean {
  return (
    ep.status === "failed" &&
    ep.lane === "longform" &&
    !ep.assets_json?.audio &&
    ep.script_json != null &&
    lacksNarrator(ep.last_error ?? "")
  );
}

/**
 * /admin/retry?recut=1: a long video the release gate rejected is cut again from its own script and voice
 * (3 Dec 2026: the co-op ranking ep_20261202_8148516d, rejected at a limit no film could meet after a swapping fault
 * had spent its one recut). Clips the last review scored 0 stay out; every file an earlier recut had dropped comes
 * back, and each line still bare is searched for again. Undefined when the episode is not one. Pure.
 */
export function recutAssets(
  ep: Pick<Episode, "status" | "lane" | "assets_json" | "qa_json" | "script_json"> & { youtube_video_id: string | null },
): NonNullable<Episode["assets_json"]> | undefined {
  if (ep.status !== "rejected" || ep.lane !== "longform" || ep.youtube_video_id) return undefined;
  if (!ep.script_json || !ep.assets_json?.audio) return undefined;
  const shots = (ep.qa_json?.release as { pass?: boolean; shots?: ScoredShot[] } | undefined)?.shots;
  if (!shots?.length) return undefined;
  const wrong = new Set(wrongFiles(shots, ep.assets_json));
  const next = { ...ep.assets_json };
  for (const k of ["longPlan", "preRenderChecked", "graphicsPasses", "filled"] as const) delete next[k];
  if (next.images) next.images = next.images.filter((i) => !wrong.has(i.file));
  // One recut counted: a second failure still has one left.
  next.releaseRepair = { excludedFiles: [...wrong], recuts: 1 };
  return next;
}

/** The same hour on the first later day no other video holds. */
export function nextSameHour(slot: Date, now: Date, taken: Date[]): Date {
  const held = new Set(taken.map((t) => t.getTime()));
  let at = slot.getTime();
  while (at < now.getTime() + 3 * 3_600_000 || held.has(at)) at += 24 * 3_600_000;
  return new Date(at);
}
