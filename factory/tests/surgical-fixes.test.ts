import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { PERMANENT_LOCAL_SITES } from "../src/editorial/localFirstRouter.ts";
import { rankStills } from "../src/assets/stillscore.ts";
import { judgeComments } from "../src/youtube/replies.ts";
import { translateMetadata } from "../src/editorial/localize.ts";
import { selectWhyTopic } from "../src/editorial/why.ts";
import { selectEvergreenTopic } from "../src/editorial/evergreen.ts";
import { selectLongformTopic } from "../src/editorial/longform.ts";
import { selectDocTopic } from "../src/editorial/documentary.ts";
import { visionQa } from "../src/qa/vision.ts";
import { runAutoLocalizeJob } from "../src/youtube/autoLocalize.ts";
import { runDubQueueJob } from "../src/voice/dubJob.ts";
import { runWeeklyMegaCompilationJob } from "../src/analytics/megaCompilationJob.ts";
import { YouTubeClient } from "../src/youtube/upload.ts";
import { synthesise } from "../src/voice/elevenlabs.ts";
import { advance, confirmPublished } from "../src/pipeline.ts";
import { getEpisode, logEvent } from "../src/episodes.ts";
import { FatalError } from "../src/lib/util.ts";
import { FFMPEG } from "../src/lib/bin.ts";
import type { Llm } from "../src/editorial/llm.ts";
import { goodScript, testConfig, testDb, tmpDir } from "./helpers.ts";

function makeTinyJpg(file: string) {
  execFileSync(FFMPEG, [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=blue:s=32x32:d=0.04",
    "-frames:v",
    "1",
    file,
  ]);
}

test("fix 1: stillscore and replies stay on the cloud models (9 Dec review); localize keeps its low tier", async () => {
  const dir = await tmpDir();
  const img = path.join(dir, "sample.jpg");
  makeTinyJpg(img);

  const seen: Array<{ site?: string; tier?: string }> = [];
  const captureLlm = (reply: unknown): Llm => ({
    async structured(opts) {
      seen.push({ site: opts.site, tier: opts.tier });
      return reply as never;
    },
  });

  await rankStills(
    captureLlm({ images: [{ index: 0, label: "blue", has_text: false }], picks: [] }),
    [{ key: "m0", show: "sky", sentence: "The sky turned blue." }],
    [{ file: img }],
    path.join(dir, "work"),
  );
  assert.equal(seen[0]?.site, undefined, "still ranking keeps no local-first site key");

  await judgeComments(
    captureLlm({ decisions: [] }),
    goodScript(),
    [{ id: "c1", text: "Great breakdown!" }],
  );
  assert.equal(seen[1]?.site, undefined, "public replies keep no local-first site key");

  await translateMetadata(
    captureLlm({
      localizations: [{ language: "es", title: "Titulo", description: "Descripcion larga de prueba." }],
    }),
    { title: "Test Title", description: "Test description line." },
    ["es"],
  );
  assert.equal(seen[2]?.site, "translate.localize");
  assert.equal(seen[2]?.tier, "low");
  assert.ok(PERMANENT_LOCAL_SITES.includes("translate.localize"));
});

test("fix 2: topic pickers stay on the top tier; shortgraphics vision QA runs on mid", async () => {
  const tiers: Record<string, string | undefined> = {};
  const stubLlm = (label: string, reply: unknown): Llm => ({
    async structured(opts) {
      tiers[label] = opts.tier;
      return reply as never;
    },
  });

  await selectWhyTopic(
    stubLlm("why", {
      candidate_index: 0,
      question: "Why no GTA 4 remaster?",
      title: "Why Rockstar Ignores GTA 4",
      game: "Grand Theft Auto IV",
      wikipedia_title: "Grand Theft Auto IV",
      arc: "a / b / c",
      angle: "angle",
      reason: "reason",
    }),
    [{ name: "Grand Theft Auto IV", source: "seed" }],
    [],
  );

  await selectEvergreenTopic(
    stubLlm("evergreen", {
      candidate_index: 0,
      format: "ranking",
      theme: "Halo",
      title_idea: "Ranking Halo",
      criterion: "campaign",
      reason: "reason",
    }),
    [{ name: "Halo", source: "seed" }],
    [],
  );

  await selectLongformTopic(
    stubLlm("longform", {
      candidate_index: 0,
      format: "ranking",
      theme: "Halo",
      title_idea: "Ranking Halo",
      criterion: "campaign",
      reason: "reason",
    }),
    [{ name: "Halo", source: "seed" }],
    [],
  );

  await selectDocTopic(
    stubLlm("doc", {
      kind: "story",
      franchise_index: -1,
      story_index: 0,
      title_idea: "GTA VI Story",
      angle: "angle",
      reason: "reason",
    }),
    [],
    [],
  );

  const dir = await tmpDir();
  const frame = path.join(dir, "frame.jpg");
  makeTinyJpg(frame);
  await visionQa(
    stubLlm("shortgraphics", { verdict: "pass", issues: [], summary: "ok" }),
    [frame],
    { headline: "Test", gameTitle: "Halo", format: "shortgraphics" },
  );
  await visionQa(
    stubLlm("short", { verdict: "pass", issues: [], summary: "ok" }),
    [frame],
    { headline: "Test", gameTitle: "Halo", format: "short" },
  );

  // 9 Dec review: what gets made stays on the strongest tier (the default); only the Shorts graphics check is mid.
  assert.equal(tiers.why, undefined);
  assert.equal(tiers.evergreen, undefined);
  assert.equal(tiers.longform, undefined);
  assert.equal(tiers.doc, undefined);
  assert.equal(tiers.shortgraphics, "mid");
  assert.equal(tiers.short, undefined);
});

test("fix 3: autoLocalize returns early when apply is false and skips already-localized episodes", async () => {
  const db = await testDb();
  const dataDir = await tmpDir();
  try {
    await db.query(
      `INSERT INTO episodes (id, story_hash, status, lane, story_json, script_json, youtube_video_id)
       VALUES
         ('ep_done', 'h_done', 'published', 'news', '{}'::jsonb, '{"youtube":{"title":"Already Localized","description":"Desc 1"}}'::jsonb, 'vid_done'),
         ('ep_todo', 'h_todo', 'published', 'news', '{}'::jsonb, '{"youtube":{"title":"Needs Localization","description":"Desc 2"}}'::jsonb, 'vid_todo')`,
    );
    await logEvent(db, "ep_done", "localized", { langs: ["es", "de"] });

    let llmCalls = 0;
    const llm: Llm = {
      async structured() {
        llmCalls++;
        return {
          es: { title: "Titulo ES", description: "Descripcion en espanol valida." },
          "pt-BR": { title: "Titulo PT", description: "Descricao em portugues valida." },
          de: { title: "Titel DE", description: "Beschreibung auf Deutsch gueltig." },
          fr: { title: "Titre FR", description: "Description en francais valide." },
        } as never;
      },
    };

    // Dry/disabled mode must NOT call LLM
    const dry = await runAutoLocalizeJob({ db, dataDir, llm, apply: false });
    assert.equal(dry.processed, 0);
    assert.equal(dry.applied, 0);
    assert.equal(llmCalls, 0);

    // Apply mode must skip ep_done (events.kind = 'localized') and only translate ep_todo
    const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
      if ((init?.method || "GET") === "GET") {
        return new Response(
          JSON.stringify({
            items: [{ id: "vid_todo", snippet: { title: "Needs Localization", description: "Desc 2" } }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const live = await runAutoLocalizeJob({
      db,
      dataDir,
      llm,
      apply: true,
      getToken: async () => "tok",
      fetchFn,
    });
    assert.equal(live.processed, 1);
    assert.equal(live.applied, 1);
    assert.equal(llmCalls, 1);
  } finally {
    await db.close();
  }
});

test("fix 4: dubJob derives narration via narrationOf from real Script script_json", async () => {
  const db = await testDb();
  const dir = await tmpDir();
  const now = new Date("2026-12-06T12:00:00Z");
  try {
    const script = goodScript();
    await db.query(
      `INSERT INTO episodes (id, story_hash, status, story_json, script_json, assets_json, lane, created_at, publish_at, youtube_video_id)
       VALUES ('ep_dub_real', 'h_dub_real', 'published', '{}'::jsonb, $1::jsonb, '{"durationSeconds":35}'::jsonb, 'news', $2, $2, 'yt_dub1')`,
      [JSON.stringify(script), now],
    );
    await db.query(
      `INSERT INTO video_metrics (episode_id, label, views, likes, comments, raw, captured_at)
       VALUES ('ep_dub_real', '72h', 12000, 500, 40, '{"averageViewPercentage":85}'::jsonb, $1)`,
      [now],
    );

    let receivedNarration = "";
    const llm: Llm = {
      async structured(opts) {
        receivedNarration = String(opts.content);
        return {
          title: "Starfield retrasado",
          description: "Resumen completo en espanol.",
          narration: "Bethesda ha retrasado la segunda expansion de Starfield.",
        } as never;
      },
    };

    const snap = await runDubQueueJob({
      db,
      dataDir: dir,
      episodeDir: (id) => path.join(dir, "episodes", id),
      llm,
      prepare: true,
      now,
    });
    assert.equal(snap.eligibleCount, 1);
    assert.equal(snap.preparedCount, 1);
    assert.match(receivedNarration, /Starfield/i);
  } finally {
    await db.close();
  }
});

test("fix 5: megaCompilationJob resolves video.mp4 and never a Short (short.mp4)", async () => {
  const dataDir = await tmpDir();
  for (const id of ["s1", "s2", "s3"]) {
    const dir = path.join(dataDir, "episodes", id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "video.mp4"), Buffer.alloc(15_000, 2));
  }
  await fs.writeFile(
    path.join(dataDir, "mega-compilations.json"),
    JSON.stringify({
      updatedAt: "2026-12-06T00:00:00Z",
      candidates: [
        {
          franchise: "GTA 6",
          suggestedTitle: "GTA 6 Shorts Mega",
          episodeCount: 3,
          totalDurationSeconds: 180,
          totalMinutes: 3,
          combinedViews: 6000,
          estimatedYppHoursPer1kViews: 20,
          chapters: [
            { index: 1, timestamp: "0:00", episodeId: "s1", title: "S1", durationSeconds: 60 },
            { index: 2, timestamp: "1:00", episodeId: "s2", title: "S2", durationSeconds: 60 },
            { index: 3, timestamp: "2:00", episodeId: "s3", title: "S3", durationSeconds: 60 },
          ],
          descriptionChaptersBlock: "0:00 S1\n1:00 S2\n2:00 S3",
        },
      ],
    }),
  );

  let ffmpegInputs: string[] = [];
  const res = await runWeeklyMegaCompilationJob({
    dataDir,
    episodeDir: (id) => path.join(dataDir, "episodes", id),
    enabled: true,
    runFfmpeg: async (_bin, args) => {
      ffmpegInputs = args.filter((a) => a.endsWith("video.mp4"));
      await fs.writeFile(args[args.length - 1]!, Buffer.from("MP4"));
    },
  });
  assert.equal(res.reason, "rendered");
  assert.equal(res.rendered?.chaptersUsed, 3);
  assert.equal(ffmpegInputs.length, 3);
});

test("fix 6: YouTubeClient treats rateLimitExceeded as retryable, retries transient 5xx/network errors, and guards stalled/invalid 308 loops", async () => {
  const dir = await tmpDir();
  const file = path.join(dir, "clip.mp4");
  await fs.writeFile(file, Buffer.alloc(64, 7));

  // 1) 403 rateLimitExceeded & userRateLimitExceeded are retryable Error (not FatalError)
  for (const reason of ["rateLimitExceeded", "userRateLimitExceeded"]) {
    const yt = new YouTubeClient(
      async () => "tok",
      async () =>
        new Response(JSON.stringify({ error: { errors: [{ reason }] } }), {
          status: 403,
        }),
    );
    await assert.rejects(
      yt.createSession({}, 64),
      (err: unknown) =>
        err instanceof Error &&
        !(err instanceof FatalError) &&
        err.message.includes(reason),
    );
  }

  // 2) Transient 503 and network error retry up to 3 attempts and succeed
  let putAttempts = 0;
  const retryYt = new YouTubeClient(async () => "tok", async (_url, init) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    if (h["content-length"] === "0") return new Response(null, { status: 308 });
    putAttempts++;
    if (putAttempts === 1) return new Response("backend error", { status: 503 });
    if (putAttempts === 2) throw new Error("ECONNRESET");
    return new Response(JSON.stringify({ id: "vid_retry_ok" }), { status: 200 });
  });
  assert.equal(await retryYt.uploadToSession("https://up/s", file, 64), "vid_retry_ok");
  assert.equal(putAttempts, 3);

  // 3) Stalled 308 (non-advancing offset) stops after 3 iterations
  let stallCalls = 0;
  const stallYt = new YouTubeClient(async () => "tok", async (_url, init) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    if (h["content-length"] === "0") return new Response(null, { status: 308 });
    stallCalls++;
    return new Response(null, { status: 308 }); // no range => offset stays 0
  });
  await assert.rejects(
    stallYt.uploadToSession("https://up/s", file, 32),
    /upload stalled/,
  );
  assert.equal(stallCalls, 3);

  // 4) Malformed Range header throws instead of spinning with NaN
  const badRangeYt = new YouTubeClient(async () => "tok", async (_url, init) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    if (h["content-length"] === "0")
      return new Response(null, { status: 308, headers: { range: "bytes=bad" } });
    return new Response(JSON.stringify({ id: "never" }), { status: 200 });
  });
  await assert.rejects(
    badRangeYt.uploadToSession("https://up/s", file, 32),
    /invalid Range header/,
  );
});

test("fix 7: confirmPublished polls up to 60 min past publish_at before giving up on private videos", async () => {
  const db = await testDb();
  const dir = await tmpDir();
  try {
    let clock = new Date("2026-10-16T12:30:00Z"); // 30m past publish_at
    let privacy = "private";
    const notes: string[] = [];
    const comments: string[] = [];

    const yt = new YouTubeClient(async () => "tok", async () => new Response("{}"));
    yt.status = async () => ({ uploadStatus: "processed", privacyStatus: privacy });
    yt.insertComment = async (_v, text) => {
      comments.push(text);
      return "c1";
    };

    const s = {
      db,
      cfg: testConfig(dir, { youtubePrivacy: "public" }),
      now: () => clock,
      youtube: () => yt,
      notify: async (m: { content: string }) => {
        notes.push(m.content);
      },
    } as never;

    await db.query(
      `INSERT INTO episodes (id, story_hash, story_json, status, lane, script_json, youtube_video_id, publish_at, updated_at)
       VALUES
         ('ep_slow_pub', 'h_slow_pub', '{"headline":"x","items":[]}', 'published', 'news', $1, 'vid_slow', '2026-10-16T12:00:00Z', now()),
         ('ep_stuck_priv', 'h_stuck_priv', '{"headline":"y","items":[]}', 'published', 'news', $1, 'vid_stuck', '2026-10-16T10:30:00Z', now())`,
      [JSON.stringify(goodScript())],
    );

    // At 12:30: ep_slow_pub is 30 min past publish_at -> public_pending (NOT made_public)
    // ep_stuck_priv is 120 min past publish_at -> made_public skipped + notify
    await confirmPublished(s);

    const slowEvents1 = await db.query<{ kind: string }>(
      `SELECT kind FROM events WHERE episode_id = 'ep_slow_pub'`,
    );
    assert.deepEqual(
      slowEvents1.map((e) => e.kind),
      ["public_pending"],
      "30m past publish_at stays pending",
    );

    const stuckEvents = await db.query<{ kind: string }>(
      `SELECT kind FROM events WHERE episode_id = 'ep_stuck_priv'`,
    );
    assert.deepEqual(
      stuckEvents.map((e) => e.kind),
      ["made_public"],
      ">60m past publish_at logs made_public skipped",
    );
    assert.equal(notes.length, 1);

    // At 12:45: YouTube finally flips ep_slow_pub to public -> confirmed & commented
    privacy = "public";
    clock = new Date("2026-10-16T12:45:00Z");
    await confirmPublished(s);

    const slowConfirmed = await db.query<{ kind: string }>(
      `SELECT kind FROM events WHERE episode_id = 'ep_slow_pub' AND kind = 'public_confirmed'`,
    );
    assert.equal(slowConfirmed.length, 1);
    assert.equal(comments.length, 1);

    // stepConfirm must not attempt to comment on a private video even when publish_at is null
    privacy = "private";
    const beforeComments = comments.length;
    await db.query(
      `INSERT INTO episodes (id, story_hash, story_json, status, lane, script_json, youtube_video_id, publish_at, updated_at)
       VALUES ('ep_priv_confirm', 'h_priv_confirm', '{"headline":"z","items":[]}', 'uploaded', 'news', $1, 'vid_priv_c', NULL, now())`,
      [JSON.stringify(goodScript())],
    );
    const ep = (await getEpisode(db, "ep_priv_confirm"))!;
    await advance(s, ep);
    assert.equal(
      comments.length,
      beforeComments,
      "stepConfirm never calls addPinnedComment on a private video",
    );
  } finally {
    await db.close();
  }
});

test("fix 8: server 04:00 restart guard checks all active work + ElevenLabs retries 429/5xx/network but never 401/403", async () => {
  // 8A: verify server.ts guard structure
  const serverSrc = fsSync.readFileSync(
    path.join(import.meta.dirname, "../src/server.ts"),
    "utf8",
  );
  assert.match(
    serverSrc,
    /running \|\|\s*runningLong \|\|\s*activeUploads\(\) > 0 \|\|\s*activeRenders\(\) > 0/,
  );
  assert.match(serverSrc, /daily restart check failed/);

  // 8B: ElevenLabs transient retry on 429/503 and no retry on 401/403
  const dir = await tmpDir();
  const dummyMp3 = Buffer.from("ID3fake").toString("base64");
  const okPayload = JSON.stringify({
    audio_base64: dummyMp3,
    alignment: {
      characters: ["H", "i"],
      character_start_times_seconds: [0, 0.1],
      character_end_times_seconds: [0.1, 0.2],
    },
  });

  let mode: "retry_ok" | "auth_401" | "auth_403" = "retry_ok";
  let hits = 0;
  const server = http.createServer((_req, res) => {
    hits++;
    if (mode === "auth_401") {
      res.writeHead(401).end("unauthorized");
      return;
    }
    if (mode === "auth_403") {
      res.writeHead(403).end("forbidden");
      return;
    }
    if (hits === 1) {
      res.writeHead(429).end("rate limited");
      return;
    }
    if (hits === 2) {
      res.writeHead(503).end("unavailable");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(okPayload);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const out = await synthesise("Hi", path.join(dir, "ok.mp3"), {
      apiKey: "test-key",
      voiceId: "v1",
      modelId: "eleven_v3",
      baseUrl,
    });
    assert.equal(hits, 3);
    assert.equal(out.words.length, 1);

    hits = 0;
    mode = "auth_401";
    await assert.rejects(
      synthesise("Hi", path.join(dir, "no401.mp3"), {
        apiKey: "bad-key",
        voiceId: "v1",
        modelId: "eleven_v3",
        baseUrl,
      }),
      FatalError,
    );
    assert.equal(hits, 1, "401 must never be retried");

    hits = 0;
    mode = "auth_403";
    await assert.rejects(
      synthesise("Hi", path.join(dir, "no403.mp3"), {
        apiKey: "bad-key",
        voiceId: "v1",
        modelId: "eleven_v3",
        baseUrl,
      }),
      FatalError,
    );
    assert.equal(hits, 1, "403 must never be retried");
  } finally {
    server.close();
  }
});

test("fix 9: stepUpload adopts completed video after <15m reschedule clears upload_session_uri (no duplicate upload)", async () => {
  const db = await testDb();
  const dir = await tmpDir();
  try {
    const epId = "ep_resched_adopt";
    const epDir = path.join(dir, "episodes", epId);
    await fs.mkdir(epDir, { recursive: true });
    await fs.writeFile(path.join(epDir, "short.mp4"), Buffer.alloc(64, 9));

    const now = new Date("2026-12-06T12:00:00Z");
    const soon = new Date("2026-12-06T12:05:00Z"); // <15m -> triggers reschedule & clears upload_session_uri
    await db.query(
      `INSERT INTO episodes (id, story_hash, story_json, status, lane, script_json, attempts, upload_session_uri, publish_at, updated_at)
       VALUES ($1, 'h_resched_adopt', '{"headline":"x","items":[]}', 'uploading', 'news', $2, 1, 'https://up/stale-session', $3, now())`,
      [epId, JSON.stringify(goodScript()), soon],
    );

    let createCalls = 0;
    let findCalls = 0;
    const yt = new YouTubeClient(async () => "tok", async () => new Response("{}"));
    yt.findByMarker = async () => {
      findCalls++;
      return "vid_already_done";
    };
    yt.status = async () => ({
      uploadStatus: "processed",
      privacyStatus: "private",
      processingStatus: "succeeded",
    });
    yt.createSession = async () => {
      createCalls++;
      return "https://up/dup-session";
    };

    const s = {
      db,
      cfg: testConfig(dir),
      now: () => now,
      youtube: () => yt,
      notify: async () => {},
    } as never;

    const ep = (await getEpisode(db, epId))!;
    await advance(s, ep);

    const updated = (await getEpisode(db, epId))!;
    assert.equal(updated.status, "uploaded");
    assert.equal(updated.youtube_video_id, "vid_already_done");
    assert.equal(findCalls, 1, "findByMarker runs once after reschedule clears upload_session_uri");
    assert.equal(createCalls, 0, "must never create a duplicate upload session");
  } finally {
    await db.close();
  }
});

test("fix 10: megaCompilationJob enforces dryRun, publishHeld, daily upload quota, and persists/resumes uploadSessionUri", async () => {
  const db = await testDb();
  const dataDir = await tmpDir();
  try {
    for (const id of ["m1", "m2", "m3"]) {
      const dir = path.join(dataDir, "episodes", id);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, "video.mp4"), Buffer.alloc(15_000, 3));
    }
    await fs.writeFile(
      path.join(dataDir, "mega-compilations.json"),
      JSON.stringify({
        updatedAt: "2026-12-06T00:00:00Z",
        candidates: [
          {
            franchise: "Halo",
            suggestedTitle: "Halo Shorts Mega",
            episodeCount: 3,
            totalDurationSeconds: 180,
            totalMinutes: 3,
            combinedViews: 9000,
            estimatedYppHoursPer1kViews: 20,
            chapters: [
              { index: 1, timestamp: "0:00", episodeId: "m1", title: "M1", durationSeconds: 60 },
              { index: 2, timestamp: "1:00", episodeId: "m2", title: "M2", durationSeconds: 60 },
              { index: 3, timestamp: "2:00", episodeId: "m3", title: "M3", durationSeconds: 60 },
            ],
            descriptionChaptersBlock: "0:00 M1\n1:00 M2\n2:00 M3",
          },
        ],
      }),
    );

    let created = 0;
    let uploaded = 0;
    const yt = {
      findByMarker: async () => undefined,
      createSession: async () => {
        created++;
        return "https://up/mega-session-1";
      },
      uploadToSession: async () => {
        uploaded++;
        if (uploaded === 1) throw new Error("transient drop");
        return "vid_mega_ok";
      },
    };
    const runFfmpeg = async (_bin: string, args: string[]) => {
      await fs.writeFile(args[args.length - 1]!, Buffer.from("MP4"));
    };

    // dryRun skips upload completely
    await runWeeklyMegaCompilationJob({
      dataDir,
      episodeDir: (id) => path.join(dataDir, "episodes", id),
      enabled: true,
      upload: true,
      dryRun: true,
      db,
      yt,
      runFfmpeg,
    });
    assert.equal(created, 0);

    // publishHeld skips upload completely
    await runWeeklyMegaCompilationJob({
      dataDir,
      episodeDir: (id) => path.join(dataDir, "episodes", id),
      enabled: true,
      upload: true,
      publishHeld: true,
      db,
      yt,
      runFfmpeg,
    });
    assert.equal(created, 0);

    // First real attempt creates session, persists it to ledger, then catches transient drop gracefully
    const res1 = await runWeeklyMegaCompilationJob({
      dataDir,
      episodeDir: (id) => path.join(dataDir, "episodes", id),
      enabled: true,
      upload: true,
      db,
      yt,
      runFfmpeg,
    });
    assert.equal(created, 1);
    assert.equal(res1.rendered?.youtubeVideoId, undefined);
    const ledgerRaw = JSON.parse(
      await fs.readFile(path.join(dataDir, "compilations", "ledger.json"), "utf8"),
    );
    const savedEntry = Object.values(ledgerRaw.rendered)[0] as { uploadSessionUri?: string };
    assert.equal(savedEntry.uploadSessionUri, "https://up/mega-session-1");

    // Second attempt resumes saved uploadSessionUri without calling createSession again
    const res = await runWeeklyMegaCompilationJob({
      dataDir,
      episodeDir: (id) => path.join(dataDir, "episodes", id),
      enabled: true,
      upload: true,
      db,
      yt,
      runFfmpeg,
    });
    assert.equal(created, 1, "must resume persisted uploadSessionUri instead of creating a new session");
    assert.equal(res.rendered?.youtubeVideoId, "vid_mega_ok");

    // Verify social platforms.ts wraps fetches with AbortSignal timeout helper
    const platformsSrc = fsSync.readFileSync(
      path.join(import.meta.dirname, "../src/social/platforms.ts"),
      "utf8",
    );
    assert.match(platformsSrc, /function withTimeout\(/);
    assert.match(platformsSrc, /AbortSignal\.timeout/);
  } finally {
    await db.close();
  }
});

test("9 Dec review: the weekly compilation never takes a Short (short.mp4) and uploads private", async () => {
  const { buildCompilationUploadMeta } = await import("../src/analytics/megaCompilationJob.ts");
  const meta = buildCompilationUploadMeta({ franchise: "GTA 6", suggestedTitle: "t", chapters: [] } as any);
  assert.equal(meta.privacyStatus, "private");
});
