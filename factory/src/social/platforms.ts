// Posting a finished Short to the other platforms: Facebook Reels and
// Instagram Reels through Meta's Graph API (the same three-step flow the old
// pipeline proved), TikTok through the Content Posting API, and X as a link
// to the YouTube Short. Each returns the platform's id for the post, or throws
// with the platform's own error text.

import { trialParams, trialRefused } from "../levers/trial.ts";
import type { TrialGraduation } from "../levers/settings.ts";
import fs from "node:fs/promises";
import { oauth1Header, type OAuth1Keys } from "./oauth1.ts";

type FetchLike = typeof fetch;
export const GRAPH = "https://graph.facebook.com/v21.0";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const API_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 180_000;
const FB_MAX_TRANSIENT_POLL_ERRORS = 4;

function withTimeout(
  init?: RequestInit,
  ms = API_TIMEOUT_MS,
): RequestInit {
  return { ...init, signal: init?.signal ?? AbortSignal.timeout(ms) };
}

function isTransientFbPollError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (!/^facebook status failed \(HTTP \d+\):/.test(msg)) return true; // network / timeout / abort
  return (
    /HTTP (?:429|5\d\d)\b/.test(msg) || /"is_transient"\s*:\s*true/i.test(msg)
  );
}

async function json(res: Response, what: string): Promise<any> {
  const text = await res.text();
  let body: any;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  if (
    !res.ok ||
    body?.error?.message ||
    (body?.error && body.error.code && body.error.code !== "ok")
  )
    throw new Error(
      `${what} failed (HTTP ${res.status}): ${JSON.stringify(body?.error ?? body).slice(0, 400)}`,
    );
  return body;
}

// ------------------------------------------------------------------ Facebook

export interface FacebookReel {
  pageId: string;
  token: string;
  file: string;
  title: string;
  description: string;
}

/** start → upload the bytes → finish with PUBLISHED, then wait until Meta says the Reel is live. */
export async function postFacebookReel(
  r: FacebookReel,
  fetchFn: FetchLike = fetch,
  pollMs = 10_000,
): Promise<string> {
  const start = await json(
    await fetchFn(
      `${GRAPH}/${r.pageId}/video_reels`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ upload_phase: "start", access_token: r.token }),
      }),
    ),
    "facebook start",
  );
  const videoId: string = start.video_id;
  if (!videoId || !start.upload_url)
    throw new Error(
      `facebook start returned no upload URL: ${JSON.stringify(start).slice(0, 200)}`,
    );
  const data = await fs.readFile(r.file);
  await json(
    await fetchFn(
      start.upload_url,
      withTimeout(
        {
          method: "POST",
          headers: {
            authorization: `OAuth ${r.token}`,
            offset: "0",
            file_size: String(data.length),
            "content-type": "application/octet-stream",
          },
          body: data,
        },
        UPLOAD_TIMEOUT_MS,
      ),
    ),
    "facebook upload",
  );
  await json(
    await fetchFn(
      `${GRAPH}/${r.pageId}/video_reels`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          upload_phase: "finish",
          video_id: videoId,
          video_state: "PUBLISHED",
          title: r.title.slice(0, 100),
          description: r.description.slice(0, 2000),
          access_token: r.token,
        }),
      }),
    ),
    "facebook finish",
  );
  // Finish says success even when processing later fails: wait for ready and published.
  // Because finish has already published the Reel, retry bounded transient status-poll errors
  // instead of immediately failing and risking a duplicate upload on retry.
  let transientPollErrors = 0;
  for (let i = 0; i < 36; i++) {
    await sleep(pollMs);
    let st: any;
    try {
      st = await json(
        await fetchFn(
          `${GRAPH}/${videoId}?fields=status&access_token=${encodeURIComponent(r.token)}`,
          withTimeout(),
        ),
        "facebook status",
      );
      transientPollErrors = 0;
    } catch (err) {
      transientPollErrors++;
      if (
        !isTransientFbPollError(err) ||
        transientPollErrors >= FB_MAX_TRANSIENT_POLL_ERRORS
      )
        throw err;
      continue;
    }
    const video = st.status?.video_status;
    const publishing = st.status?.publishing_phase?.status;
    if (video === "error" || st.status?.processing_phase?.status === "error")
      throw new Error(
        `facebook processing failed: ${JSON.stringify(st.status).slice(0, 300)}`,
      );
    if (
      video === "ready" &&
      (publishing === "complete" || publishing === "published" || !publishing)
    )
      return videoId;
  }
  throw new Error(
    `facebook reel ${videoId} still processing after six minutes`,
  );
}

// ------------------------------------------------------------------ Instagram

export interface InstagramReel {
  accountId: string;
  token: string;
  file: string;
  caption: string;
  videoUrl?: string; // a signed public link to the same file, for the fallback
  /** IG_TRIAL_SHARE (src/levers/trial.ts): post as a trial reel, shown to non-followers first. */
  trial?: TrialGraduation;
  /** Told when Instagram refuses the trial and the Reel goes out as an ordinary one instead. */
  onTrialRefused?: (message: string) => void;
  /** SHORT_FULL_COVER: a signed public link to the cover still, which Instagram fetches as the Reel's cover (cover_url). */
  coverUrl?: string;
}

/** The container's cover field (pure): Instagram's cover_url when there is a cover picture, else nothing. */
export function coverParams(coverUrl: string | undefined): { cover_url?: string } {
  return coverUrl ? { cover_url: coverUrl } : {};
}

/**
 * Whether a failed Reel with a cover goes again without it (pure). Instagram's word for a cover it could not fetch is not
 * always "cover" (a processing failure just says ERROR), so any failure before publishing retries with Instagram's own
 * frame. A failed publish or transport/network failure never does: retrying after a dropped publish could post twice.
 */
export function coverRefused(message: string): boolean {
  if (/instagram publish/i.test(message)) return false;
  if (
    /fetch failed|aborted|timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|socket hang up|network/i.test(
      message,
    )
  )
    return false;
  return true;
}

/**
 * A REELS container from the file bytes (resumable upload); when Meta's upload
 * service refuses the bytes, a second container from a signed link to the same
 * file on this PC, which Instagram fetches itself. Then wait for FINISHED and publish.
 */
export async function postInstagramReel(
  r: InstagramReel,
  fetchFn: FetchLike = fetch,
  pollMs = 10_000,
): Promise<string> {
  if (!r.coverUrl) return postInstagramReelTrial(r, fetchFn, pollMs);
  try {
    return await postInstagramReelTrial(r, fetchFn, pollMs);
  } catch (err) {
    // A cover Instagram could not take never costs the Reel: it goes again with the frame Instagram picks.
    if (!coverRefused(err instanceof Error ? err.message : String(err))) throw err;
    return postInstagramReelTrial({ ...r, coverUrl: undefined }, fetchFn, pollMs);
  }
}

async function postInstagramReelTrial(
  r: InstagramReel,
  fetchFn: FetchLike,
  pollMs: number,
): Promise<string> {
  if (r.trial) {
    try {
      return await postInstagramReelOnce(r, fetchFn, pollMs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!trialRefused(msg)) throw err;
      r.onTrialRefused?.(msg);
      return postInstagramReelOnce({ ...r, trial: undefined }, fetchFn, pollMs);
    }
  }
  return postInstagramReelOnce(r, fetchFn, pollMs);
}

async function postInstagramReelOnce(
  r: InstagramReel,
  fetchFn: FetchLike,
  pollMs: number,
): Promise<string> {
  const fromLink = async () =>
    (
      await json(
        await fetchFn(
          `${GRAPH}/${r.accountId}/media`,
          withTimeout({
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              media_type: "REELS",
              video_url: r.videoUrl,
              caption: r.caption.slice(0, 2200),
              share_to_feed: true,
              ...coverParams(r.coverUrl),
              ...trialParams(r.trial),
              access_token: r.token,
            }),
          }),
        ),
        "instagram container (link)",
      )
    ).id as string;
  let id: string;
  try {
    id = await instagramFromBytes(r, fetchFn);
  } catch (err) {
    if (!r.videoUrl) throw err;
    id = await fromLink();
  }
  try {
    return await instagramFinish(r, id, fetchFn, pollMs);
  } catch (err) {
    // Processing refused the uploaded bytes (error 2207076 and kin) or never got going: Instagram gets one
    // more go fetching the file itself.
    if (!r.videoUrl || !/processing failed|still processing/.test(String(err)))
      throw err;
    return instagramFinish(r, await fromLink(), fetchFn, pollMs);
  }
}

async function instagramFinish(
  r: InstagramReel,
  id: string,
  fetchFn: FetchLike,
  pollMs: number,
): Promise<string> {
  let status = "IN_PROGRESS";
  for (let i = 0; i < 40 && status !== "FINISHED"; i++) {
    await sleep(pollMs);
    const st = await json(
      await fetchFn(
        `${GRAPH}/${id}?fields=status_code,status&access_token=${encodeURIComponent(r.token)}`,
        withTimeout(),
      ),
      "instagram status",
    );
    status = st.status_code ?? "IN_PROGRESS";
    if (status === "ERROR" || status === "EXPIRED")
      throw new Error(`instagram processing failed: ${st.status ?? status}`);
  }
  if (status !== "FINISHED")
    throw new Error(
      `instagram container ${id} still processing after the wait`,
    );
  let pubRes: Response;
  try {
    pubRes = await fetchFn(
      `${GRAPH}/${r.accountId}/media_publish`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ creation_id: id, access_token: r.token }),
      }),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`instagram publish failed: ${msg}`, { cause: err });
  }
  const pub = await json(pubRes, "instagram publish");
  return pub.id;
}

async function instagramFromBytes(
  r: InstagramReel,
  fetchFn: FetchLike,
): Promise<string> {
  const container = await json(
    await fetchFn(
      `${GRAPH}/${r.accountId}/media`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          media_type: "REELS",
          upload_type: "resumable",
          caption: r.caption.slice(0, 2200),
          share_to_feed: true,
          ...coverParams(r.coverUrl),
          ...trialParams(r.trial),
          access_token: r.token,
        }),
      }),
    ),
    "instagram container",
  );
  const id: string = container.id;
  const uploadUrl: string =
    container.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${id}`;
  const data = await fs.readFile(r.file);
  const up = await fetchFn(
    uploadUrl,
    withTimeout(
      {
        method: "POST",
        headers: {
          authorization: `OAuth ${r.token}`,
          offset: "0",
          file_size: String(data.length),
          "content-type": "application/octet-stream",
        },
        body: data,
      },
      UPLOAD_TIMEOUT_MS,
    ),
  );
  // The upload host answers 400 "ProcessingFailedError" even when the bytes arrived and the container
  // goes on to finish (tested 22 Oct 2026), so its status decides, not this reply; the caller falls
  // back to a link upload if the container errors or never progresses.
  if (!up.ok && !/ProcessingFailedError/.test(await up.text()))
    throw new Error(`instagram upload: HTTP ${up.status}`);
  return id;
}

// ------------------------------------------------------------------ TikTok

export interface TikTokToken {
  access_token: string;
  refresh_token: string;
  expires_at?: number | string; // seconds or ISO
  [k: string]: unknown;
}

/** Reads the saved token, refreshes it when it has under an hour left, and saves the new one. */
export async function tiktokAccessToken(
  tokenPath: string,
  clientKey: string,
  clientSecret: string,
  fetchFn: FetchLike = fetch,
  now = Date.now(),
): Promise<string> {
  const t = JSON.parse(await fs.readFile(tokenPath, "utf8")) as TikTokToken;
  const exp =
    typeof t.expires_at === "number"
      ? t.expires_at * (t.expires_at < 1e12 ? 1000 : 1)
      : t.expires_at
        ? Date.parse(String(t.expires_at))
        : 0;
  if (t.access_token && exp - now > 3_600_000) return t.access_token;
  const res = await fetchFn(
    "https://open.tiktokapis.com/v2/oauth/token/",
    withTimeout({
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: t.refresh_token,
      }),
    }),
  );
  const j = await res.json();
  if (!res.ok || !j.access_token)
    throw new Error(
      `tiktok refresh failed: ${j.error ?? res.status} ${j.error_description ?? ""}`.trim(),
    );
  const next = {
    ...t,
    ...j,
    expires_at: Math.floor(now / 1000) + Number(j.expires_in ?? 86400),
    saved_at: new Date(now).toISOString(),
  };
  await fs.writeFile(tokenPath, JSON.stringify(next, null, 2));
  return j.access_token;
}

export interface TikTokPost {
  accessToken: string;
  file: string;
  title: string; // the caption, hashtags included, up to 2200 characters
  inbox?: boolean; // send to the creator's TikTok inbox as a draft instead of posting
  /** SHORT_FULL_COVER: the cover moment in ms (src/social/cover.ts); 1500 ms as before when absent. */
  coverMs?: number;
}

/** Direct post from a file: init, upload the bytes in one or more chunks, then wait for PUBLISH_COMPLETE. */
export async function postTikTok(
  p: TikTokPost,
  fetchFn: FetchLike = fetch,
  pollMs = 10_000,
): Promise<string> {
  const data = await fs.readFile(p.file);
  const size = data.length;
  // One chunk up to 64 MB; above that, 10 MB chunks with the remainder folded into the last.
  // One chunk up to 64 MB (a single chunk must be the whole file); above that, 32 MB chunks with the
  // remainder folded into the last, which TikTok allows up to 128 MB.
  const chunk = size <= 64 * 1024 * 1024 ? size : 32 * 1024 * 1024;
  const count = Math.max(1, Math.floor(size / chunk));
  const headers = {
    authorization: `Bearer ${p.accessToken}`,
    "content-type": "application/json; charset=UTF-8",
  };
  const source_info = {
    source: "FILE_UPLOAD",
    video_size: size,
    chunk_size: chunk,
    total_chunk_count: count,
  };
  const init = await json(
    p.inbox
      ? await fetchFn(
          "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
          withTimeout({ method: "POST", headers, body: JSON.stringify({ source_info }) }),
        )
      : await fetchFn(
          "https://open.tiktokapis.com/v2/post/publish/video/init/",
          withTimeout({
            method: "POST",
            headers,
            body: JSON.stringify({
              post_info: {
                title: p.title.slice(0, 2200),
                privacy_level: "PUBLIC_TO_EVERYONE",
                disable_comment: false,
                disable_duet: false,
                disable_stitch: false,
                video_cover_timestamp_ms: p.coverMs ?? 1500,
                is_aigc: true,
              },
              source_info,
            }),
          }),
        ),
    "tiktok init",
  );
  const publishId: string = init.data?.publish_id;
  const uploadUrl: string = init.data?.upload_url;
  if (!publishId || !uploadUrl)
    throw new Error(
      `tiktok init returned no upload URL: ${JSON.stringify(init).slice(0, 200)}`,
    );
  for (let i = 0; i < count; i++) {
    const from = i * chunk;
    const to = i === count - 1 ? size : from + chunk;
    // TikTok's upload hosts throw the odd 5xx: try a chunk up to three times.
    let res: Response | undefined;
    for (let attempt = 1; attempt <= 3; attempt++) {
      res = await fetchFn(
        uploadUrl,
        withTimeout(
          {
            method: "PUT",
            headers: {
              "content-type": "video/mp4",
              "content-length": String(to - from),
              "content-range": `bytes ${from}-${to - 1}/${size}`,
            },
            body: data.subarray(from, to),
          },
          UPLOAD_TIMEOUT_MS,
        ),
      );
      if (res.status < 500) break;
      await sleep(attempt * 5000);
    }
    if (![200, 201, 206].includes(res!.status))
      throw new Error(
        `tiktok upload chunk ${i + 1}/${count} failed (HTTP ${res!.status}): ${(await res!.text()).slice(0, 200)}`,
      );
  }
  for (let i = 0; i < 40; i++) {
    await sleep(pollMs);
    const st = await json(
      await fetchFn(
        "https://open.tiktokapis.com/v2/post/publish/status/fetch/",
        withTimeout({
          method: "POST",
          headers,
          body: JSON.stringify({ publish_id: publishId }),
        }),
      ),
      "tiktok status",
    );
    const status = st.data?.status;
    if (status === "PUBLISH_COMPLETE")
      return String(st.data?.publicaly_available_post_id?.[0] ?? publishId);
    if (status === "SEND_TO_USER_INBOX") return `inbox:${publishId}`;
    if (status === "FAILED")
      throw new Error(
        `tiktok publish failed: ${st.data?.fail_reason ?? "no reason given"}`,
      );
  }
  // The bytes are in: an inbox draft arrives once TikTok finishes processing, however long that takes.
  if (p.inbox) return `inbox:${publishId}`;
  throw new Error(`tiktok post ${publishId} still processing after the wait`);
}

// ------------------------------------------------------------------ X

/** A post on X: the headline and the link to the YouTube Short (X turns it into a playable card). */
export async function postX(
  keys: OAuth1Keys,
  text: string,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const url = "https://api.twitter.com/2/tweets";
  const res = await fetchFn(
    url,
    withTimeout({
      method: "POST",
      headers: {
        authorization: oauth1Header("POST", url, keys),
        "content-type": "application/json",
      },
      body: JSON.stringify({ text }),
    }),
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.data?.id)
    throw new Error(
      `x post failed (HTTP ${res.status}): ${JSON.stringify(body).slice(0, 300)}`,
    );
  return body.data.id;
}

// ------------------------------------------------------------------ community posts

/** A photo post on the Facebook page from a public image URL; returns the post id. */
export async function postFacebookPhoto(
  pageId: string,
  token: string,
  imageUrl: string,
  message: string,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const r = await json(
    await fetchFn(
      `${GRAPH}/${pageId}/photos`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: imageUrl,
          message: message.slice(0, 5000),
          access_token: token,
        }),
      }),
    ),
    "facebook photo",
  );
  return String(r.post_id ?? r.id);
}

/** A single-image Instagram post from a public image URL; returns the media id. */
export async function postInstagramImage(
  accountId: string,
  token: string,
  imageUrl: string,
  caption: string,
  fetchFn: FetchLike = fetch,
  pollMs = 5_000,
): Promise<string> {
  const c = await json(
    await fetchFn(
      `${GRAPH}/${accountId}/media`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          image_url: imageUrl,
          caption: caption.slice(0, 2200),
          access_token: token,
        }),
      }),
    ),
    "instagram image container",
  );
  for (let i = 0; i < 24; i++) {
    const st = await json(
      await fetchFn(
        `${GRAPH}/${c.id}?fields=status_code&access_token=${encodeURIComponent(token)}`,
        withTimeout(),
      ),
      "instagram image status",
    );
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR")
      throw new Error("instagram image processing failed");
    await sleep(pollMs);
  }
  const pub = await json(
    await fetchFn(
      `${GRAPH}/${accountId}/media_publish`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ creation_id: c.id, access_token: token }),
      }),
    ),
    "instagram image publish",
  );
  return String(pub.id);
}

/** The page's own comment under a Facebook post or an Instagram media. */
export async function graphComment(
  objectId: string,
  token: string,
  text: string,
  instagram: boolean,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const r = await json(
    await fetchFn(
      `${GRAPH}/${objectId}/${instagram ? "comments" : "comments"}`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          instagram
            ? { message: text, access_token: token }
            : { message: text, access_token: token },
        ),
      }),
    ),
    instagram ? "instagram comment" : "facebook comment",
  );
  return String(r.id);
}

/** Replaces a Facebook video's description (the reel's caption), e.g. to put back a link a comment could not carry. */
export async function facebookVideoDescription(
  videoId: string,
  token: string,
  description: string,
  fetchFn: FetchLike = fetch,
): Promise<void> {
  await json(
    await fetchFn(
      `${GRAPH}/${videoId}`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          description: description.slice(0, 2000),
          access_token: token,
        }),
      }),
    ),
    "facebook description",
  );
}

/** How many comments a post has drawn. */
/** A post's comments, newest page: id, text and who wrote it (Instagram: username; Facebook: the page or person's id). */
export async function graphListComments(
  objectId: string,
  token: string,
  instagram: boolean,
  fetchFn: FetchLike = fetch,
): Promise<Array<{ id: string; text: string; author: string }>> {
  const fields = instagram ? "id,text,username" : "id,message,from";
  const r = await json(
    await fetchFn(
      `${GRAPH}/${objectId}/comments?fields=${fields}&limit=50&access_token=${encodeURIComponent(token)}`,
      withTimeout(),
    ),
    "comment list",
  );
  return ((r.data ?? []) as any[]).map((c) => ({
    id: String(c.id),
    text: String((instagram ? c.text : c.message) ?? ""),
    author: String((instagram ? c.username : c.from?.id) ?? ""),
  }));
}

/** An account's own name or id, so its own comments are never answered. */
export async function graphOwnName(
  objectId: string,
  token: string,
  instagram: boolean,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const r = await json(
    await fetchFn(
      `${GRAPH}/${objectId}?fields=${instagram ? "username" : "id"}&access_token=${encodeURIComponent(token)}`,
      withTimeout(),
    ),
    "own account",
  );
  return String((instagram ? r.username : r.id) ?? "");
}

/** Answers one comment as the account. Returns the reply's id. */
export async function graphReply(
  commentId: string,
  token: string,
  text: string,
  instagram: boolean,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const r = await json(
    await fetchFn(
      `${GRAPH}/${commentId}/${instagram ? "replies" : "comments"}`,
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text, access_token: token }),
      }),
    ),
    "comment reply",
  );
  return String(r.id);
}

export async function graphCommentCount(
  objectId: string,
  token: string,
  instagram: boolean,
  fetchFn: FetchLike = fetch,
): Promise<number> {
  const r = await json(
    await fetchFn(
      `${GRAPH}/${objectId}?fields=${instagram ? "comments_count" : "comments.summary(true).limit(0)"}&access_token=${encodeURIComponent(token)}`,
      withTimeout(),
    ),
    "comment count",
  );
  return (
    Number(instagram ? r.comments_count : r.comments?.summary?.total_count) || 0
  );
}

// ------------------------------------------------------------------ Threads

export const THREADS = "https://graph.threads.net/v1.0";

export interface ThreadsLogin {
  userId: string;
  token: string;
  /** ISO time the long-lived token was last issued or refreshed (it lasts 60 days). */
  refreshedAt?: string;
}

/** The saved Threads login, refreshed when it is over 20 days old (a long-lived token lasts 60). */
export async function threadsLogin(
  file: string,
  fetchFn: FetchLike = fetch,
  now = new Date(),
): Promise<ThreadsLogin> {
  const saved = JSON.parse(await fs.readFile(file, "utf8")) as ThreadsLogin;
  if (!saved.userId || !saved.token) throw new Error("Threads login file is incomplete");
  const age = now.getTime() - new Date(saved.refreshedAt ?? 0).getTime();
  if (age < 20 * 86_400_000) return saved;
  const res = await fetchFn(
    `https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(saved.token)}`,
    withTimeout(),
  );
  const body = await json(res, "threads token refresh");
  const next = { ...saved, token: body.access_token as string, refreshedAt: now.toISOString() };
  await fs.writeFile(file, JSON.stringify(next), { mode: 0o600 });
  return next;
}

/** A video post on Threads from a public video URL: container, wait until Meta has it, publish. */
export async function postThreadsVideo(
  login: ThreadsLogin,
  videoUrl: string,
  text: string,
  fetchFn: FetchLike = fetch,
  waitMs = 5000,
): Promise<string> {
  const q = (o: Record<string, string>) =>
    new URLSearchParams({ ...o, access_token: login.token }).toString();
  const made = await json(
    // "me", not the saved id: Threads ids exceed 2^53, and one rounded by JSON.parse (39...958 saved as 39...960)
    // made every post fail with "does not exist" from 25 to 28 Oct 2026.
    await fetchFn(
      `${THREADS}/me/threads?${q({ media_type: "VIDEO", video_url: videoUrl, text: text.slice(0, 500) })}`,
      withTimeout({ method: "POST" }),
    ),
    "threads container",
  );
  const id = made.id as string;
  for (let i = 0; i < 60; i++) {
    const st = await json(
      await fetchFn(`${THREADS}/${id}?${q({ fields: "status,error_message" })}`, withTimeout()),
      "threads container status",
    );
    if (st.status === "FINISHED") break;
    if (st.status === "ERROR" || st.status === "EXPIRED")
      throw new Error(`threads video refused: ${st.error_message ?? st.status}`);
    if (i === 59) throw new Error("threads video still processing after 5 minutes");
    await sleep(waitMs);
  }
  const pub = await json(
    await fetchFn(`${THREADS}/me/threads_publish?${q({ creation_id: id })}`, withTimeout({ method: "POST" })),
    "threads publish",
  );
  return pub.id as string;
}

// ------------------------------------------------------------------ Bluesky

export interface BlueskyLogin {
  identifier: string; // the handle, e.g. pulsegmg.bsky.social
  appPassword: string; // an app password from Bluesky's settings, never the account password
}

interface BlueskySession {
  did: string;
  accessJwt: string;
  pds: string;
}

async function blueskySession(login: BlueskyLogin, fetchFn: FetchLike): Promise<BlueskySession> {
  const body = await json(
    await fetchFn(
      "https://bsky.social/xrpc/com.atproto.server.createSession",
      withTimeout({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: login.identifier, password: login.appPassword }),
      }),
    ),
    "bluesky sign-in",
  );
  const pds =
    (body.didDoc?.service ?? []).find((s: any) => s.id === "#atproto_pds")?.serviceEndpoint ??
    "https://bsky.social";
  return { did: body.did, accessJwt: body.accessJwt, pds: String(pds).replace(/\/$/, "") };
}

/** Byte ranges Bluesky needs to make each URL in the text a link (it counts UTF-8 bytes, not characters). */
export function linkFacets(text: string): Array<{ index: { byteStart: number; byteEnd: number }; features: Array<{ $type: string; uri: string }> }> {
  const out: ReturnType<typeof linkFacets> = [];
  for (const m of text.matchAll(/https?:\/\/[^\s)]+/g)) {
    const byteStart = Buffer.byteLength(text.slice(0, m.index!), "utf8");
    out.push({
      index: { byteStart, byteEnd: byteStart + Buffer.byteLength(m[0], "utf8") },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }],
    });
  }
  return out;
}

/**
 * A Bluesky post with the Short as native video (Bluesky's video service: service token, upload, wait for
 * the job, then the post). When video upload is refused (new accounts must verify their email first, and
 * there is a daily video allowance) it posts a link card to the YouTube Short instead.
 */
export async function postBluesky(
  login: BlueskyLogin,
  file: string,
  text: string,
  link: { url: string; title: string; description: string },
  fetchFn: FetchLike = fetch,
  waitMs = 4000,
): Promise<string> {
  const s = await blueskySession(login, fetchFn);
  const auth = { authorization: `Bearer ${s.accessJwt}` };
  let embed: Record<string, unknown> | undefined;
  try {
    const pdsHost = new URL(s.pds).host;
    const svc = await json(
      await fetchFn(
        `${s.pds}/xrpc/com.atproto.server.getServiceAuth?aud=${encodeURIComponent(`did:web:${pdsHost}`)}&lxm=com.atproto.repo.uploadBlob&exp=${Math.floor(Date.now() / 1000) + 1800}`,
        withTimeout({ headers: auth }),
      ),
      "bluesky service auth",
    );
    const bytes = await fs.readFile(file);
    const up = await fetchFn(
      `https://video.bsky.app/xrpc/app.bsky.video.uploadVideo?did=${encodeURIComponent(s.did)}&name=${encodeURIComponent(`pulse_${Date.now()}.mp4`)}`,
      withTimeout(
        { method: "POST", headers: { authorization: `Bearer ${svc.token}`, "content-type": "video/mp4" }, body: bytes },
        UPLOAD_TIMEOUT_MS,
      ),
    );
    const upBody: any = await up.json().catch(() => ({}));
    const jobId: string | undefined = upBody.jobId ?? upBody.jobStatus?.jobId;
    if (!jobId) throw new Error(`bluesky video upload failed (HTTP ${up.status}): ${JSON.stringify(upBody).slice(0, 300)}`);
    let blob: unknown;
    for (let i = 0; i < 75 && !blob; i++) {
      const st: any = await (await fetchFn(`https://video.bsky.app/xrpc/app.bsky.video.getJobStatus?jobId=${encodeURIComponent(jobId)}`, withTimeout())).json().catch(() => ({}));
      const job = st.jobStatus ?? st;
      if (job.blob) blob = job.blob;
      else if (job.state === "JOB_STATE_FAILED") throw new Error(`bluesky video processing failed: ${job.error ?? job.message ?? "no reason"}`);
      else await sleep(waitMs);
    }
    if (!blob) throw new Error("bluesky video still processing after 5 minutes");
    embed = { $type: "app.bsky.embed.video", video: blob, aspectRatio: { width: 1080, height: 1920 }, alt: link.title };
  } catch {
    embed = {
      $type: "app.bsky.embed.external",
      external: { uri: link.url, title: link.title.slice(0, 300), description: link.description.slice(0, 1000) },
    };
  }
  const body = text.slice(0, 300);
  const rec = await json(
    await fetchFn(
      `${s.pds}/xrpc/com.atproto.repo.createRecord`,
      withTimeout({
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({
          repo: s.did,
          collection: "app.bsky.feed.post",
          record: { $type: "app.bsky.feed.post", text: body, createdAt: new Date().toISOString(), langs: ["en"], facets: linkFacets(body), embed },
        }),
      }),
    ),
    "bluesky post",
  );
  return String(rec.uri);
}

/** Checks a Bluesky handle and app password by signing in once; true when they work. */
export async function checkBluesky(login: BlueskyLogin, fetchFn: FetchLike = fetch): Promise<boolean> {
  return blueskySession(login, fetchFn).then(() => true, () => false);
}
