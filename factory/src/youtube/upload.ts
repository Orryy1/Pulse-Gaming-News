// YouTube resumable upload with the three properties that matter for an
// unattended publisher:
//  1. the session URI is persisted before any bytes move, so a crash resumes
//     the same upload instead of starting a second one;
//  2. every video carries a private marker tag, so after an ambiguous failure
//     we can find an upload that did complete before trying again;
//  3. hard failures (quota, auth, policy) are surfaced, never retried blindly.

import fs from "node:fs/promises";
import { FatalError, fetchWithTimeout } from "../lib/util.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos";
const CAPTIONS_UPLOAD = "https://www.googleapis.com/upload/youtube/v3/captions";

export interface VideoMetadata {
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  privacyStatus: "public" | "unlisted" | "private";
  publishAt?: string; // ISO; only honoured with privacyStatus private
  containsSyntheticMedia: boolean;
  defaultLanguage: string;
}

export class SessionGone extends Error {}

/** One piece of a resumable upload: a multiple of 256 KiB, as YouTube requires. */
export const UPLOAD_CHUNK = 64 * 1024 * 1024;

/** Video bytes being sent to YouTube right now, in this process. */
let uploadsActive = 0;
export const activeUploads = () => uploadsActive;

/** Characters YouTube counts for a tag list: each tag, two quotes for one with a space, a comma between. */
export const tagChars = (tags: string[]) =>
  tags.reduce((n, t) => n + t.length + (/\s/.test(t) ? 2 : 0), 0) +
  Math.max(0, tags.length - 1);

export function markerTag(episodeId: string): string {
  return `pulseref${episodeId.replace(/[^a-z0-9]/gi, "").toLowerCase()}`;
}

export function buildResource(meta: VideoMetadata, marker: string) {
  const tags = [
    ...new Set([
      ...meta.tags.map((t) => t.replace(/[<>]/g, "").slice(0, 60)),
      marker,
    ]),
  ];
  // YouTube caps the combined tag length at 500 characters, counting the quotes around a tag with a
  // space (tagChars); keep the marker.
  while (tagChars(tags) > 490 && tags.length > 1)
    tags.splice(tags.length - 2, 1);
  return {
    snippet: {
      title: meta.title.replace(/[<>]/g, "").slice(0, 100),
      description: meta.description.replace(/[<>]/g, "").slice(0, 4900),
      tags,
      categoryId: meta.categoryId,
      defaultLanguage: meta.defaultLanguage,
      defaultAudioLanguage: meta.defaultLanguage,
    },
    status: {
      // Scheduling makes a video public at publishAt, so only schedule public uploads.
      privacyStatus:
        meta.publishAt && meta.privacyStatus === "public"
          ? "private"
          : meta.privacyStatus,
      ...(meta.publishAt && meta.privacyStatus === "public"
        ? { publishAt: meta.publishAt }
        : {}),
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: meta.containsSyntheticMedia,
      embeddable: true,
    },
  };
}

async function apiError(res: Response, what: string): Promise<Error> {
  const text = await res.text();
  let reason = "";
  try {
    reason = (JSON.parse(text) as any)?.error?.errors?.[0]?.reason ?? "";
  } catch {
    /* not JSON */
  }
  const msg =
    `${what}: HTTP ${res.status} ${reason} ${text.slice(0, 300)}`.trim();
  if (res.status === 401) return new FatalError(msg);
  if (
    res.status === 403 &&
    (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")
  )
    return new Error(msg);
  if (res.status === 403 || res.status === 400) return new FatalError(msg); // quota, scope, policy or bad metadata
  return new Error(msg);
}

const MAX_UPLOAD_STALLS = 3;
const MAX_CHUNK_ATTEMPTS = 3;

function parseRangeOffset(range: string | null, size: number): number | null {
  if (!range) return 0;
  const m = range.match(/bytes=\d+-(\d+)/i);
  if (!m) return null;
  const next = Number(m[1]) + 1;
  if (!Number.isFinite(next) || next < 0 || next > size) return null;
  return next;
}

async function readExact(
  handle: fs.FileHandle,
  length: number,
  position: number,
): Promise<Buffer<ArrayBuffer>> {
  const buf = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    const { bytesRead } = await handle.read(
      buf,
      filled,
      length - filled,
      position + filled,
    );
    if (bytesRead === 0) {
      throw new Error(
        `unexpected EOF while reading upload chunk at offset ${position + filled} (wanted ${length} bytes, got ${filled})`,
      );
    }
    filled += bytesRead;
  }
  return buf;
}

export class YouTubeClient {
  constructor(
    private token: () => Promise<string>,
    private fetchFn: FetchLike = (url, init) => fetchWithTimeout(url, init, 300_000),
  ) {}

  private async auth(): Promise<Record<string, string>> {
    return { authorization: `Bearer ${await this.token()}` };
  }

  /** Looks through the channel's most recent uploads for one carrying our marker tag. */
  async findByMarker(marker: string): Promise<string | undefined> {
    const h = await this.auth();
    const ch = await this.fetchFn(
      `${API}/channels?part=contentDetails&mine=true`,
      { headers: h },
    );
    if (!ch.ok) throw await apiError(ch, "channels.list");
    const uploads = ((await ch.json()) as any).items?.[0]?.contentDetails
      ?.relatedPlaylists?.uploads;
    if (!uploads) return undefined;
    const pl = await this.fetchFn(
      `${API}/playlistItems?part=contentDetails&maxResults=25&playlistId=${uploads}`,
      { headers: h },
    );
    if (!pl.ok) throw await apiError(pl, "playlistItems.list");
    const ids: string[] = (((await pl.json()) as any).items ?? [])
      .map((i: any) => i.contentDetails?.videoId)
      .filter(Boolean);
    if (ids.length === 0) return undefined;
    const vids = await this.fetchFn(
      `${API}/videos?part=snippet&id=${ids.join(",")}`,
      { headers: h },
    );
    if (!vids.ok) throw await apiError(vids, "videos.list");
    const hit = (((await vids.json()) as any).items ?? []).find((v: any) =>
      (v.snippet?.tags ?? []).includes(marker),
    );
    return hit?.id;
  }

  async createSession(resource: object, size: number): Promise<string> {
    const res = await this.fetchFn(
      `${UPLOAD}?uploadType=resumable&part=snippet,status`,
      {
        method: "POST",
        headers: {
          ...(await this.auth()),
          "content-type": "application/json; charset=UTF-8",
          "x-upload-content-type": "video/mp4",
          "x-upload-content-length": String(size),
        },
        body: JSON.stringify(resource),
      },
    );
    if (!res.ok) throw await apiError(res, "videos.insert (session)");
    const loc = res.headers.get("location");
    if (!loc) throw new Error("videos.insert returned no session URI");
    return loc;
  }

  /** Sends whatever the server is missing. Returns the new video id. */
  async uploadToSession(
    sessionUri: string,
    file: string,
    chunk = UPLOAD_CHUNK,
  ): Promise<string> {
    const size = (await fs.stat(file)).size;
    // Ask the server how much it already has.
    const statusRes = await this.fetchFn(sessionUri, {
      method: "PUT",
      headers: {
        ...(await this.auth()),
        "content-length": "0",
        "content-range": `bytes */${size}`,
      },
    });
    if (statusRes.status === 200 || statusRes.status === 201)
      return this.idFrom(statusRes);
    if (statusRes.status === 404 || statusRes.status === 410)
      throw new SessionGone(
        `upload session expired (HTTP ${statusRes.status})`,
      );
    if (statusRes.status !== 308)
      throw await apiError(statusRes, "upload status");
    const range = statusRes.headers.get("range"); // e.g. "bytes=0-1048575"
    const parsedInitial = parseRangeOffset(range, size);
    if (parsedInitial === null)
      throw new Error(`upload status returned invalid Range header: ${range}`);
    let offset = parsedInitial;

    // Sent in 64 MiB pieces read from disk one at a time: a 1.9 GB documentary sent in one body failed
    // with "fetch failed" every time (26 Oct 2026). A Short under one piece goes in a single request as before.
    // Counted so a restart waits for the bytes to finish (/health uploads_active): three videos sat at
    // "Processing will begin shortly" after restarts and a dropped connection cut their uploads.
    const handle = await fs.open(file, "r");
    const retryBaseMs = process.env.NODE_TEST_CONTEXT ? 10 : 1000;
    uploadsActive++;
    try {
      let stalls = 0;
      for (;;) {
        if (offset >= size) {
          throw new Error(
            `upload offset ${offset} reached end of file (${size}) without completion`,
          );
        }
        const end = Math.min(offset + chunk, size) - 1;
        const body = await readExact(handle, end - offset + 1, offset);
        const whole = offset === 0 && end === size - 1;
        let res: Response | undefined;
        let lastErr: unknown;
        for (let attempt = 1; attempt <= MAX_CHUNK_ATTEMPTS; attempt++) {
          try {
            res = await this.fetchFn(sessionUri, {
              method: "PUT",
              headers: {
                ...(await this.auth()),
                "content-type": "video/mp4",
                "content-length": String(body.length),
                ...(whole
                  ? {}
                  : { "content-range": `bytes ${offset}-${end}/${size}` }),
              },
              body,
            });
            if (
              res.status >= 500 &&
              res.status < 600 &&
              attempt < MAX_CHUNK_ATTEMPTS
            ) {
              await res.text().catch(() => "");
              await new Promise((resolve) =>
                setTimeout(resolve, retryBaseMs * attempt),
              );
              continue;
            }
            break;
          } catch (err) {
            lastErr = err;
            if (err instanceof FatalError || attempt >= MAX_CHUNK_ATTEMPTS)
              throw err;
            await new Promise((resolve) =>
              setTimeout(resolve, retryBaseMs * attempt),
            );
          }
        }
        if (!res) throw lastErr ?? new Error("upload chunk failed");
        if (res.status === 200 || res.status === 201) return this.idFrom(res);
        if (res.status === 404 || res.status === 410)
          throw new SessionGone(`upload session expired (HTTP ${res.status})`);
        if (res.status !== 308) throw await apiError(res, "upload");
        // The server says how far it has got; a 308 with no range means it kept nothing.
        const got = res.headers.get("range");
        const nextOffset = parseRangeOffset(got, size);
        if (nextOffset === null)
          throw new Error(`upload returned invalid Range header: ${got}`);
        if (nextOffset <= offset) {
          stalls++;
          if (stalls >= MAX_UPLOAD_STALLS) {
            throw new Error(
              `upload stalled: server did not advance offset past ${offset} after ${stalls} chunks`,
            );
          }
        } else {
          stalls = 0;
        }
        offset = nextOffset;
      }
    } finally {
      uploadsActive--;
      await handle.close();
    }
  }

  private async idFrom(res: Response): Promise<string> {
    const body = (await res.json()) as { id?: string };
    if (!body.id) throw new Error("upload finished but returned no video id");
    return body.id;
  }

  /** The channel's playlist with this title, created public when missing. created says whether it cost an insert (50 units). */
  async findOrCreatePlaylist(
    title: string,
    description: string,
  ): Promise<{ id: string; created: boolean }> {
    const list = await this.fetchFn(
      `${API}/playlists?part=snippet&mine=true&maxResults=50`,
      { headers: await this.auth() },
    );
    if (!list.ok) throw await apiError(list, "playlists.list");
    const found = (((await list.json()) as any).items ?? []).find(
      (p: any) => p.snippet?.title === title,
    );
    if (found?.id) return { id: found.id, created: false };
    const res = await this.fetchFn(`${API}/playlists?part=snippet,status`, {
      method: "POST",
      headers: {
        ...(await this.auth()),
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: { title, description },
        status: { privacyStatus: "public" },
      }),
    });
    if (!res.ok) throw await apiError(res, "playlists.insert");
    const id = ((await res.json()) as { id?: string }).id;
    if (!id) throw new Error("playlists.insert returned no id");
    return { id, created: true };
  }

  /** Adds a video to a playlist (playlistItems.insert, 50 quota units). */
  async addToPlaylist(playlistId: string, videoId: string): Promise<void> {
    const res = await this.fetchFn(`${API}/playlistItems?part=snippet`, {
      method: "POST",
      headers: {
        ...(await this.auth()),
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: { playlistId, resourceId: { kind: "youtube#video", videoId } },
      }),
    });
    if (!res.ok) throw await apiError(res, "playlistItems.insert");
  }

  /** Every video already in a playlist (playlistItems.list, one quota unit per 50). */
  async playlistVideoIds(
    playlistId: string,
  ): Promise<{ ids: string[]; pages: number }> {
    const ids: string[] = [];
    let page = "";
    let pages = 0;
    do {
      const res = await this.fetchFn(
        `${API}/playlistItems?part=contentDetails&maxResults=50&playlistId=${playlistId}${page ? `&pageToken=${page}` : ""}`,
        { headers: await this.auth() },
      );
      if (!res.ok) throw await apiError(res, "playlistItems.list");
      const body = (await res.json()) as any;
      pages++;
      for (const it of body.items ?? [])
        if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
      page = body.nextPageToken ?? "";
    } while (page);
    return { ids, pages };
  }

  /** Posts a top-level comment as the channel (commentThreads.insert, 50 quota units). Returns the comment id. */
  async insertComment(videoId: string, text: string): Promise<string> {
    const res = await this.fetchFn(`${API}/commentThreads?part=snippet`, {
      method: "POST",
      headers: {
        ...(await this.auth()),
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: {
          videoId,
          topLevelComment: { snippet: { textOriginal: text.slice(0, 1000) } },
        },
      }),
    });
    if (!res.ok) throw await apiError(res, "commentThreads.insert");
    const id = ((await res.json()) as { id?: string }).id;
    if (!id) throw new Error("commentThreads.insert returned no id");
    return id;
  }

  /** Rewrites one of the channel's own comments (comments.update, 50 quota units); a pinned comment stays pinned. */
  async updateComment(commentId: string, text: string): Promise<void> {
    const res = await this.fetchFn(`${API}/comments?part=snippet`, {
      method: "PUT",
      headers: {
        ...(await this.auth()),
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        id: commentId,
        snippet: { textOriginal: text.slice(0, 1000) },
      }),
    });
    if (!res.ok) throw await apiError(res, "comments.update");
  }

  /** The newest published top-level comments on a video (commentThreads.list, one quota unit). */
  /** The newest comment threads across every video on a channel (one quota unit a page of 50). */
  async listChannelComments(channelId: string, pages = 1): Promise<
    Array<{
      id: string;
      videoId: string;
      text: string;
      authorChannelId: string;
      likes: number;
      replies: number;
      publishedAt: string;
      authorName: string;
      /** Channels that replied in the thread (the first few YouTube returns with it, at no extra cost). */
      replyAuthors: string[];
    }>
  > {
    const q = new URLSearchParams({
      part: "snippet,replies",
      allThreadsRelatedToChannelId: channelId,
      order: "time",
      maxResults: "50",
      textFormat: "plainText",
    });
    const items: any[] = [];
    for (let i = 0; i < Math.max(1, pages); i++) {
      const res = await this.fetchFn(`${API}/commentThreads?${q}`, {
        headers: await this.auth(),
      });
      if (!res.ok) throw await apiError(res, "commentThreads.list (channel)");
      const body = (await res.json()) as any;
      items.push(...(body.items ?? []));
      if (!body.nextPageToken) break;
      q.set("pageToken", String(body.nextPageToken));
    }
    return items.map((t: any) => {
      const c = t.snippet?.topLevelComment?.snippet ?? {};
      return {
        id: String(t.snippet?.topLevelComment?.id ?? t.id),
        videoId: String(t.snippet?.videoId ?? c.videoId ?? ""),
        text: String(c.textOriginal ?? c.textDisplay ?? ""),
        authorChannelId: String(c.authorChannelId?.value ?? ""),
        likes: Number(c.likeCount ?? 0),
        replies: Number(t.snippet?.totalReplyCount ?? 0),
        publishedAt: String(c.publishedAt ?? ""),
        authorName: String(c.authorDisplayName ?? ""),
        replyAuthors: ((t.replies?.comments ?? []) as any[]).map((r) =>
          String(r.snippet?.authorChannelId?.value ?? ""),
        ),
      };
    });
  }

  /**
   * Viewer comments YouTube is holding for the channel's review (commentThreads.list with moderationStatus, one
   * quota unit; needs the comment scope of the factory's stored login). Read only: nothing here approves or rejects.
   */
  async heldForReview(channelId: string): Promise<
    Array<{ id: string; videoId: string; text: string; publishedAt: string }>
  > {
    const q = new URLSearchParams({
      part: "snippet",
      allThreadsRelatedToChannelId: channelId,
      moderationStatus: "heldForReview",
      maxResults: "100",
      textFormat: "plainText",
    });
    const res = await this.fetchFn(`${API}/commentThreads?${q}`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "commentThreads.list (held)");
    return (((await res.json()) as any).items ?? []).map((t: any) => {
      const c = t.snippet?.topLevelComment?.snippet ?? {};
      return {
        id: String(t.snippet?.topLevelComment?.id ?? t.id),
        videoId: String(t.snippet?.videoId ?? ""),
        text: String(c.textOriginal ?? ""),
        publishedAt: String(c.publishedAt ?? ""),
      };
    });
  }

  /** Titles and descriptions of up to 50 videos (videos.list, one quota unit). */
  async videoSnippets(
    ids: string[],
  ): Promise<Map<string, { title: string; description: string }>> {
    const out = new Map<string, { title: string; description: string }>();
    if (!ids.length) return out;
    const res = await this.fetchFn(
      `${API}/videos?part=snippet&id=${ids.slice(0, 50).map(encodeURIComponent).join(",")}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    for (const v of ((await res.json()) as any).items ?? [])
      out.set(String(v.id), {
        title: String(v.snippet?.title ?? ""),
        description: String(v.snippet?.description ?? ""),
      });
    return out;
  }

  /**
   * Age restriction and status of up to 50 of the channel's videos (videos.list, one quota unit): YouTube marks an
   * age-restricted video with contentDetails.contentRating.ytRating "ytAgeRestricted" (src/agealarm.ts).
   */
  async ageRatings(ids: string[]): Promise<Array<Record<string, unknown>>> {
    if (!ids.length) return [];
    const res = await this.fetchFn(
      `${API}/videos?part=snippet,contentDetails,status&id=${ids.slice(0, 50).map(encodeURIComponent).join(",")}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "videos.list (age rating)");
    return (((await res.json()) as any).items ?? []) as Array<Record<string, unknown>>;
  }

  async listComments(videoId: string): Promise<
    Array<{
      id: string;
      text: string;
      authorChannelId: string;
      likes: number;
      replies: number;
      publishedAt: string;
    }>
  > {
    const q = new URLSearchParams({
      part: "snippet",
      videoId,
      order: "time",
      maxResults: "50",
      textFormat: "plainText",
    });
    const res = await this.fetchFn(`${API}/commentThreads?${q}`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "commentThreads.list");
    return (((await res.json()) as any).items ?? []).map((t: any) => {
      const c = t.snippet?.topLevelComment?.snippet ?? {};
      return {
        id: String(t.snippet?.topLevelComment?.id ?? t.id),
        text: String(c.textOriginal ?? c.textDisplay ?? ""),
        authorChannelId: String(c.authorChannelId?.value ?? ""),
        likes: Number(c.likeCount ?? 0),
        replies: Number(t.snippet?.totalReplyCount ?? 0),
        publishedAt: String(c.publishedAt ?? ""),
      };
    });
  }

  /** The replies under a comment (comments.list, one quota unit). */
  async listReplies(parentId: string): Promise<
    Array<{
      id: string;
      text: string;
      authorChannelId: string;
      authorName: string;
      publishedAt: string;
    }>
  > {
    const q = new URLSearchParams({
      part: "snippet",
      parentId,
      maxResults: "50",
      textFormat: "plainText",
    });
    const res = await this.fetchFn(`${API}/comments?${q}`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "comments.list");
    return (((await res.json()) as any).items ?? []).map((t: any) => {
      const c = t.snippet ?? {};
      return {
        id: String(t.id),
        text: String(c.textOriginal ?? c.textDisplay ?? ""),
        authorChannelId: String(c.authorChannelId?.value ?? ""),
        authorName: String(c.authorDisplayName ?? ""),
        publishedAt: String(c.publishedAt ?? ""),
      };
    });
  }

  /** A comment's moderation status as its channel sees it (comments.list, one quota unit). */
  async commentStatus(id: string): Promise<string> {
    const q = new URLSearchParams({
      part: "snippet",
      id,
      textFormat: "plainText",
    });
    const res = await this.fetchFn(`${API}/comments?${q}`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "comments.list");
    const item = ((await res.json()) as any).items?.[0];
    if (!item) return "not returned";
    return String(item.snippet?.moderationStatus ?? "no status given");
  }

  /** Replies to a comment as the channel (comments.insert, 50 quota units). Returns the reply id. */
  async replyToComment(parentId: string, text: string): Promise<string> {
    const res = await this.fetchFn(`${API}/comments?part=snippet`, {
      method: "POST",
      headers: {
        ...(await this.auth()),
        "content-type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: { parentId, textOriginal: text.slice(0, 1000) },
      }),
    });
    if (!res.ok) throw await apiError(res, "comments.insert");
    const id = ((await res.json()) as { id?: string }).id;
    if (!id) throw new Error("comments.insert returned no id");
    return id;
  }

  /** The channel's subscriber count (channels.list, one quota unit); YouTube rounds it. */
  async subscriberCount(): Promise<number | undefined> {
    const res = await this.fetchFn(`${API}/channels?part=statistics&mine=true`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "channels.list");
    const n = ((await res.json()) as any).items?.[0]?.statistics
      ?.subscriberCount;
    return n === undefined ? undefined : Number(n);
  }

  /** The channel's own id (channels.list, one quota unit), so its own comments are never answered. */
  async myChannelId(): Promise<string> {
    const res = await this.fetchFn(`${API}/channels?part=id&mine=true`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "channels.list");
    return String(((await res.json()) as any).items?.[0]?.id ?? "");
  }

  /** Caption tracks already on a video, so a retried confirm step never uploads twice. */
  /** Sets a custom thumbnail (JPEG under 2 MB); needs a phone-verified channel. */
  async setThumbnail(videoId: string, file: string): Promise<void> {
    const body = await fs.readFile(file);
    const res = await this.fetchFn(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`,
      {
        method: "POST",
        headers: {
          ...(await this.auth()),
          "content-type": "image/jpeg",
          "content-length": String(body.length),
        },
        body,
      },
    );
    if (!res.ok) throw await apiError(res, "thumbnails.set");
  }

  async listCaptions(
    videoId: string,
  ): Promise<Array<{ id: string; language: string; name: string }>> {
    const res = await this.fetchFn(
      `${API}/captions?part=snippet&videoId=${videoId}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "captions.list");
    return (((await res.json()) as any).items ?? []).map((c: any) => ({
      id: c.id,
      language: c.snippet?.language ?? "",
      name: c.snippet?.name ?? "",
    }));
  }

  /** Uploads an SRT file as a published caption track (400 quota units). Returns the caption id. */
  async insertCaption(
    videoId: string,
    file: string,
    language = "en",
    name = "English",
  ): Promise<string> {
    const srt = await fs.readFile(file);
    const boundary = "pulse_caption_boundary";
    const meta = JSON.stringify({
      snippet: { videoId, language, name, isDraft: false },
    });
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: application/octet-stream\r\n\r\n`,
      ),
      srt,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    const res = await this.fetchFn(
      `${CAPTIONS_UPLOAD}?part=snippet&uploadType=multipart`,
      {
        method: "POST",
        headers: {
          ...(await this.auth()),
          "content-type": `multipart/related; boundary=${boundary}`,
          "content-length": String(body.length),
        },
        body,
      },
    );
    if (!res.ok) throw await apiError(res, "captions.insert");
    const id = ((await res.json()) as { id?: string }).id;
    if (!id) throw new Error("captions.insert returned no id");
    return id;
  }

  /** Public view, like and comment counts for up to fifty videos (one quota unit). */
  async stats(
    videoIds: string[],
  ): Promise<
    Map<
      string,
      { views: number; likes: number; comments: number; privacyStatus: string }
    >
  > {
    const out = new Map<
      string,
      { views: number; likes: number; comments: number; privacyStatus: string }
    >();
    if (!videoIds.length) return out;
    const res = await this.fetchFn(
      `${API}/videos?part=statistics,status&id=${videoIds.slice(0, 50).join(",")}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    for (const v of ((await res.json()) as any).items ?? []) {
      out.set(String(v.id), {
        views: Number(v.statistics?.viewCount ?? 0),
        likes: Number(v.statistics?.likeCount ?? 0),
        comments: Number(v.statistics?.commentCount ?? 0),
        privacyStatus: String(v.status?.privacyStatus ?? ""),
      });
    }
    return out;
  }

  /**
   * Watch behaviour from YouTube Analytics (needs yt-analytics.readonly): how
   * much of each video people watched and the subscribers it brought, from
   * `start` to `end` (YYYY-MM-DD). Analytics lags by about two days.
   */
  async retention(
    videoIds: string[],
    start: string,
    end: string,
  ): Promise<
    Map<
      string,
      {
        views: number;
        avgViewSeconds: number;
        avgViewPercent: number;
        subscribersGained: number;
        engagedViews: number;
      }
    >
  > {
    const out = new Map<
      string,
      {
        views: number;
        avgViewSeconds: number;
        avgViewPercent: number;
        subscribersGained: number;
        engagedViews: number;
      }
    >();
    if (!videoIds.length) return out;
    const q = new URLSearchParams({
      ids: "channel==MINE",
      startDate: start,
      endDate: end,
      metrics:
        "views,averageViewDuration,averageViewPercentage,subscribersGained,engagedViews",
      dimensions: "video",
      filters: `video==${videoIds.slice(0, 200).join(",")}`,
      maxResults: "200",
    });
    const res = await this.fetchFn(
      `https://youtubeanalytics.googleapis.com/v2/reports?${q}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "analytics.reports");
    for (const r of (((await res.json()) as any).rows ?? []) as Array<
      [string, number, number, number, number, number]
    >) {
      out.set(String(r[0]), {
        views: Number(r[1]),
        avgViewSeconds: Number(r[2]),
        avgViewPercent: Number(r[3]),
        subscribersGained: Number(r[4]),
        engagedViews: Number(r[5] ?? 0),
      });
    }
    return out;
  }

  /**
   * Every video on the channel with its numbers for a window (YouTube Analytics, one request): views,
   * engaged views (the Shorts "stayed to watch" count), watch time, subscribers, likes, comments, shares.
   */
  async channelReport(
    start: string,
    end: string,
  ): Promise<Array<Record<string, number | string>>> {
    const metrics =
      "views,engagedViews,averageViewDuration,averageViewPercentage,subscribersGained,likes,comments,shares,estimatedMinutesWatched";
    const q = new URLSearchParams({
      ids: "channel==MINE",
      startDate: start,
      endDate: end,
      metrics,
      dimensions: "video",
      sort: "-views",
      maxResults: "200",
    });
    const res = await this.fetchFn(
      `https://youtubeanalytics.googleapis.com/v2/reports?${q}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "analytics.reports (channel)");
    const names = ["video", ...metrics.split(",")];
    return ((((await res.json()) as any).rows ?? []) as unknown[][]).map((r) =>
      Object.fromEntries(r.map((v, i) => [names[i]!, v as number | string])),
    );
  }

  /** Where a video's views came from (Shorts feed, search, suggested, browse, external...), one request. */
  async trafficSources(
    videoId: string,
    start: string,
    end: string,
  ): Promise<Record<string, number>> {
    const q = new URLSearchParams({
      ids: "channel==MINE",
      startDate: start,
      endDate: end,
      metrics: "views",
      dimensions: "insightTrafficSourceType",
      filters: `video==${videoId}`,
    });
    const res = await this.fetchFn(
      `https://youtubeanalytics.googleapis.com/v2/reports?${q}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "analytics.reports (traffic)");
    return Object.fromEntries(
      ((((await res.json()) as any).rows ?? []) as Array<[string, number]>).map(
        ([k, v]) => [k, Number(v)],
      ),
    );
  }

  /**
   * Where each of up to 25 videos' views came from, in one Analytics request (the weekly analytics loop reads
   * every Short this way, about six requests a week). YouTube Analytics quota, not Data API units.
   */
  async trafficSourcesBatch(
    videoIds: string[],
    start: string,
    end: string,
  ): Promise<Record<string, Record<string, number>>> {
    const out: Record<string, Record<string, number>> = {};
    const ids = videoIds.slice(0, 25);
    if (!ids.length) return out;
    const q = new URLSearchParams({
      ids: "channel==MINE",
      startDate: start,
      endDate: end,
      metrics: "views",
      dimensions: "video,insightTrafficSourceType",
      filters: `video==${ids.join(",")}`,
      maxResults: "500",
    });
    const res = await this.fetchFn(
      `https://youtubeanalytics.googleapis.com/v2/reports?${q}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "analytics.reports (traffic batch)");
    for (const [video, source, views] of (((await res.json()) as any).rows ??
      []) as Array<[string, string, number]>)
      (out[String(video)] ??= {})[String(source)] = Number(views);
    return out;
  }

  /** Every upload's title, publish time, length, tags and public counts (about 2 quota units per 50 videos). */
  async allUploads(): Promise<Array<Record<string, unknown>>> {
    const h = await this.auth();
    const ch = await this.fetchFn(
      `${API}/channels?part=contentDetails&mine=true`,
      { headers: h },
    );
    if (!ch.ok) throw await apiError(ch, "channels.list");
    const uploads = ((await ch.json()) as any).items?.[0]?.contentDetails
      ?.relatedPlaylists?.uploads;
    if (!uploads) return [];
    const ids: string[] = [];
    let page = "";
    for (let i = 0; i < 20; i++) {
      const pl = await this.fetchFn(
        `${API}/playlistItems?part=contentDetails&maxResults=50&playlistId=${uploads}${page ? `&pageToken=${page}` : ""}`,
        { headers: h },
      );
      if (!pl.ok) throw await apiError(pl, "playlistItems.list");
      const body = (await pl.json()) as any;
      ids.push(
        ...(body.items ?? [])
          .map((x: any) => x.contentDetails?.videoId)
          .filter(Boolean),
      );
      page = body.nextPageToken ?? "";
      if (!page) break;
    }
    const out: Array<Record<string, unknown>> = [];
    for (let i = 0; i < ids.length; i += 50) {
      const v = await this.fetchFn(
        `${API}/videos?part=snippet,contentDetails,statistics,status&id=${ids.slice(i, i + 50).join(",")}`,
        { headers: h },
      );
      if (!v.ok) throw await apiError(v, "videos.list");
      for (const it of ((await v.json()) as any).items ?? [])
        out.push({
          id: it.id,
          title: it.snippet?.title,
          publishedAt: it.snippet?.publishedAt,
          duration: it.contentDetails?.duration,
          tags: it.snippet?.tags ?? [],
          privacy: it.status?.privacyStatus,
          views: Number(it.statistics?.viewCount ?? 0),
          likes: Number(it.statistics?.likeCount ?? 0),
          comments: Number(it.statistics?.commentCount ?? 0),
        });
    }
    return out;
  }

  /**
   * A video's audience retention curve (YouTube Analytics, one request per video): at each 1% of its length,
   * the share of viewers still watching and how that compares with similar videos (1 = typical).
   */
  async retentionCurve(
    videoId: string,
    start: string,
    end: string,
  ): Promise<Array<{ at: number; watch: number; relative: number }>> {
    const q = new URLSearchParams({
      ids: "channel==MINE",
      startDate: start,
      endDate: end,
      metrics: "audienceWatchRatio,relativeRetentionPerformance",
      dimensions: "elapsedVideoTimeRatio",
      filters: `video==${videoId}`,
    });
    const res = await this.fetchFn(
      `https://youtubeanalytics.googleapis.com/v2/reports?${q}`,
      { headers: await this.auth() },
    );
    if (!res.ok)
      throw await apiError(res, "analytics.reports (retention curve)");
    return (
      (((await res.json()) as any).rows ?? []) as Array<
        [number, number, number]
      >
    ).map((r) => ({
      at: Number(r[0]),
      watch: Number(r[1]),
      relative: Number(r[2]),
    }));
  }

  async status(videoId: string): Promise<
    | {
        uploadStatus: string;
        privacyStatus: string;
        failureReason?: string;
        rejectionReason?: string;
        processingStatus?: string;
        partsProcessed?: number;
      }
    | undefined
  > {
    const res = await this.fetchFn(
      `${API}/videos?part=status,processingDetails&id=${videoId}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    const v = ((await res.json()) as any).items?.[0];
    if (!v) return undefined;
    return {
      uploadStatus: v.status?.uploadStatus,
      privacyStatus: v.status?.privacyStatus,
      failureReason: v.status?.failureReason,
      rejectionReason: v.status?.rejectionReason,
      processingStatus: v.processingDetails?.processingStatus,
      partsProcessed: Number(
        v.processingDetails?.processingProgress?.partsProcessed ?? 0,
      ),
    };
  }

  /**
   * Sets a video's title and description in other languages (videos.update with the localizations part,
   * 50 units). YouTube shows the matching one to viewers whose interface is in that language.
   */
  async setLocalizations(
    videoId: string,
    localizations: Record<string, { title: string; description: string }>,
  ): Promise<void> {
    const put = await this.fetchFn(`${API}/videos?part=localizations`, {
      method: "PUT",
      headers: { ...(await this.auth()), "content-type": "application/json" },
      body: JSON.stringify({ id: videoId, localizations }),
    });
    if (!put.ok) throw await apiError(put, "videos.update (localizations)");
  }

  /**
   * Rewrites a live video's description and its translations (one videos.update, 50 units), keeping
   * the title, tags and category. Returns how many descriptions changed; nothing is sent when none did.
   */
  async rewriteDescriptions(
    videoId: string,
    fn: (description: string, language: string) => string,
  ): Promise<number> {
    const res = await this.fetchFn(
      `${API}/videos?part=snippet,localizations&id=${videoId}`,
      { headers: await this.auth() },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    const item = ((await res.json()) as any).items?.[0];
    if (!item) throw new Error(`video ${videoId} not found`);
    let changed = 0;
    const sn = item.snippet;
    const description = fn(sn.description ?? "", sn.defaultLanguage ?? "en");
    if (description !== sn.description) changed++;
    const localizations: Record<
      string,
      { title: string; description: string }
    > = {};
    for (const [lang, l] of Object.entries(
      (item.localizations ?? {}) as Record<
        string,
        { title: string; description: string }
      >,
    )) {
      const d = fn(l.description ?? "", lang);
      if (d !== l.description) changed++;
      localizations[lang] = { title: l.title, description: d };
    }
    if (!changed) return 0;
    const parts = Object.keys(localizations).length
      ? "snippet,localizations"
      : "snippet";
    const put = await this.fetchFn(`${API}/videos?part=${parts}`, {
      method: "PUT",
      headers: { ...(await this.auth()), "content-type": "application/json" },
      body: JSON.stringify({
        id: videoId,
        snippet: {
          title: sn.title,
          description,
          categoryId: sn.categoryId,
          tags: sn.tags,
          defaultLanguage: sn.defaultLanguage,
          defaultAudioLanguage: sn.defaultAudioLanguage,
        },
        ...(parts.includes("localizations") ? { localizations } : {}),
      }),
    });
    if (!put.ok) throw await apiError(put, "videos.update (description)");
    return changed;
  }

  /** A live video's title, privacy and thumbnail address (videos.list, one unit); undefined when it is gone. */
  async liveVideo(
    videoId: string,
  ): Promise<
    { title: string; privacyStatus: string; thumbUrl?: string } | undefined
  > {
    const res = await this.fetchFn(
      `${API}/videos?part=snippet,status&id=${encodeURIComponent(videoId)}`,
      {
        headers: await this.auth(),
      },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    const v = ((await res.json()) as any).items?.[0];
    if (!v) return undefined;
    const t = v.snippet?.thumbnails ?? {};
    return {
      title: String(v.snippet?.title ?? ""),
      privacyStatus: String(v.status?.privacyStatus ?? ""),
      thumbUrl: (t.medium ?? t.high ?? t.default)?.url,
    };
  }

  /**
   * The Packaging Lab's second chance (src/packaging/secondchance.ts): a new title on a live video and nothing else.
   * Only the snippet is sent (never status, so privacy cannot change), with the description, tags, category and
   * languages read back first. Refuses when the live title is not `expected`: someone changed it by hand.
   */
  async retitle(
    videoId: string,
    expected: string,
    title: string,
  ): Promise<void> {
    const res = await this.fetchFn(
      `${API}/videos?part=snippet&id=${encodeURIComponent(videoId)}`,
      {
        headers: await this.auth(),
      },
    );
    if (!res.ok) throw await apiError(res, "videos.list");
    const sn = ((await res.json()) as any).items?.[0]?.snippet;
    if (!sn) throw new Error(`video ${videoId} not found`);
    if (String(sn.title) !== expected)
      throw new Error(
        `the live title is not the one the factory set ("${String(sn.title).slice(0, 80)}"); left alone`,
      );
    const put = await this.fetchFn(`${API}/videos?part=snippet`, {
      method: "PUT",
      headers: { ...(await this.auth()), "content-type": "application/json" },
      body: JSON.stringify({
        id: videoId,
        snippet: {
          title,
          description: sn.description,
          categoryId: sn.categoryId,
          tags: sn.tags,
          defaultLanguage: sn.defaultLanguage,
          defaultAudioLanguage: sn.defaultAudioLanguage,
        },
      }),
    });
    if (!put.ok) throw await apiError(put, "videos.update (title)");
  }

  /** Makes a video public now, keeping its other status fields as they are. */
  async makePublic(videoId: string): Promise<void> {
    await this.setPrivacy(videoId, "public");
  }

  /** Sets a video's privacy (private hides it from everyone and can be undone), keeping its other status fields. */
  async setPrivacy(
    videoId: string,
    privacy: "public" | "unlisted" | "private",
  ): Promise<void> {
    const res = await this.fetchFn(`${API}/videos?part=status&id=${videoId}`, {
      headers: await this.auth(),
    });
    if (!res.ok) throw await apiError(res, "videos.list");
    const st = ((await res.json()) as any).items?.[0]?.status;
    if (!st) throw new Error(`video ${videoId} not found`);
    const put = await this.fetchFn(`${API}/videos?part=status`, {
      method: "PUT",
      headers: { ...(await this.auth()), "content-type": "application/json" },
      body: JSON.stringify({
        id: videoId,
        status: {
          privacyStatus: privacy,
          embeddable: st.embeddable,
          license: st.license,
          publicStatsViewable: st.publicStatsViewable,
          selfDeclaredMadeForKids: st.madeForKids ?? false,
          containsSyntheticMedia: st.containsSyntheticMedia,
        },
      }),
    });
    if (!put.ok) throw await apiError(put, "videos.update");
  }
}
