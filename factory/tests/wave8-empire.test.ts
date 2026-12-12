import fsSync from "node:fs";
import nodePath from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import {
  applyYoutubeLocalizations,
  clampYoutubeTitle,
  runAutoLocalizeJob,
} from "../src/youtube/autoLocalize.ts";
import {
  buildMegaCompilationBlueprints,
  detectFranchise,
  formatTimestamp,
  runMegaCompilationJob,
} from "../src/analytics/megaCompilation.ts";
import { renderSponsorMediaKitHtml, sponsorPagesOn } from "../src/site/sponsorKit.ts";
import { createLocalLlm } from "../src/editorial/localLlm.ts";
import { PERMANENT_LOCAL_SITES } from "../src/editorial/localFirstRouter.ts";
import {
  classifyTitlePatterns,
  computeWinningPatterns,
  runWinningPatternsJob,
} from "../src/analytics/winningPatterns.ts";
import { createEmbeddedDb, migrate } from "../src/db.ts";
import { buildCompilationFfmpegArgs, renderMegaCompilation } from "../src/analytics/megaCompilationRender.ts";
import {
  applyLiveArchiveOptimizations,
  buildLiveArchiveYppPlan,
} from "../src/youtube/liveArchiveOptimizer.ts";
import {
  buildCompilationUploadMeta,
  runWeeklyMegaCompilationJob,
} from "../src/analytics/megaCompilationJob.ts";
import { readBoundedHtml } from "../src/discovery/article.ts";
import { tmpDir } from "./helpers.ts";

test("wave8: autoLocalize translates es/pt-BR/de/fr and merges without overwriting existing YouTube localizations", async () => {
  assert.equal(clampYoutubeTitle("A".repeat(120)).length, 100);

  let putBody: Record<string, unknown> | null = null;
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    if ((init?.method || "GET") === "GET") {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "vid12345678",
              snippet: { title: "GTA 6 Secrets", description: "Desc", categoryId: "20" },
              localizations: { de: { title: "Custom German", description: "Keep me" } },
            },
          ],
        }),
        { status: 200 },
      );
    }
    putBody = JSON.parse(String(init?.body || "{}"));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  const res = await applyYoutubeLocalizations(
    "vid12345678",
    {
      es: { title: "Secretos de GTA 6", description: "Descripcion en espanol" },
      "pt-BR": { title: "Segredos de GTA 6", description: "Descricao em portugues" },
      de: { title: "Should not overwrite", description: "No" },
      fr: { title: "Secrets de GTA 6", description: "Description en francais" },
    },
    "tok",
    fetchFn,
  );
  assert.equal(res.ok, true);
  assert.deepEqual(res.languagesApplied.sort(), ["es", "fr", "pt-BR"]);
  assert.equal(
    ((putBody as unknown as { localizations?: Record<string, { title: string }> })?.localizations?.de)?.title,
    "Custom German",
  );

  // Full job run writes idempotent ledger
  const dataDir = await tmpDir();
  const fakeDb = {
    async query() {
      return [
        {
          id: "ep_1",
          youtube_video_id: "vid12345678",
          title: "GTA 6 Launch Breakdown",
          description: "Full breakdown of Leonida.",
        },
      ];
    },
  };
  const fakeLlm = {
    async structured<S extends z.ZodType>() {
      return {
        es: { title: "Analisis GTA 6", description: "Analisis completo de Leonida." },
        "pt-BR": { title: "Analise GTA 6", description: "Analise completa de Leonida." },
        de: { title: "GTA 6 Analyse", description: "Komplette Leonida Analyse." },
        fr: { title: "Analyse GTA 6", description: "Analyse complete de Leonida." },
      } as z.infer<S>;
    },
  };
  const out = await runAutoLocalizeJob({
    db: fakeDb as never,
    dataDir,
    llm: fakeLlm,
    apply: true,
    getToken: async () => "tok",
    fetchFn,
  });
  assert.equal(out.processed, 1);
  assert.equal(out.applied, 1);
  assert.equal(out.ledgerSize, 1);
});

test("wave8: megaCompilation clusters franchise videos into chaptered YPP watch-hour blueprints", () => {
  assert.equal(detectFranchise("GTA 6 Vice City Map Secrets"), "GTA 6");
  assert.equal(detectFranchise("Hollow Knight Silksong Boss Guide"), "Hollow Knight");
  assert.equal(formatTimestamp(3665), "1:01:05");

  const blueprints = buildMegaCompilationBlueprints([
    { id: "e1", youtubeVideoId: "a", lane: "longform", title: "GTA 6 Map Secrets", franchise: "GTA 6", durationSeconds: 900, views: 2500, createdAt: "2026-11-28" },
    { id: "e2", youtubeVideoId: "b", lane: "longform", title: "GTA 6 Physics Tested", franchise: "GTA 6", durationSeconds: 840, views: 1800, createdAt: "2026-11-29" },
    { id: "e3", youtubeVideoId: "c", lane: "news", title: "GTA 6 Hidden Radio Stations", franchise: "GTA 6", durationSeconds: 600, views: 900, createdAt: "2026-11-30" },
    { id: "e4", youtubeVideoId: "d", lane: "news", title: "Random Indie Trailer", franchise: "", durationSeconds: 50, views: 100, createdAt: "2026-11-30" },
  ]);
  assert.equal(blueprints.length, 1);
  assert.equal(blueprints[0]!.franchise, "GTA 6");
  assert.equal(blueprints[0]!.episodeCount, 3);
  assert.equal(blueprints[0]!.totalMinutes, 39);
  assert.ok(blueprints[0]!.estimatedYppHoursPer1kViews > 200);
  assert.match(blueprints[0]!.descriptionChaptersBlock, /^0:00 GTA 6 Map Secrets/m);
  assert.match(blueprints[0]!.descriptionChaptersBlock, /^15:00 GTA 6 Physics Tested/m);
});

test("wave8: sponsorKit renders Orr Media Network multi-channel bundles cleanly", () => {
  const html = renderSponsorMediaKitHtml({
    northStar: {
      generatedAt: "2026-11-30T23:00:00Z",
      yppDeadline: "2027-01-31",
      daysToYppDeadline: 62,
      kpis: {
        longPublished7d: 3,
        longTarget7d: 2,
        shortsPublished7d: 25,
        shortsMedianViews7d: 300,
        shortsMeanAvdPercent: 95,
        shortsOver100AvdShare: 0.4,
        failed7d: 1,
        published7d: 28,
        failureRatePercent: 3.4,
        watchHours365d: 120,
        watchHours28d: 100,
        shortsHours365d: 400,
        subscribers: 75,
        recentSubs28d: 30,
        publicLiveArchives: 13,
        pendingEraseSongArchives: 0,
        projectedWatchHoursByDeadline: 4200,
        dailyWatchHoursNeeded: 60,
      },
      status: "on_track",
      priorities: [],
    },
    series: {
      updatedAt: "2026-11-30T23:00:00Z",
      channelMedianViews21d: 300,
      franchises: [],
      topBreakouts: [],
    },
    dubs: { updatedAt: "2026-11-30T23:00:00Z", eligibleCount: 6, preparedCount: 2, items: [] },
  });
  assert.match(html, /Orr Media Network/);
  assert.match(html, /@LodgeBetweenQuests/);
  assert.match(html, /orryy\.com/);
  assert.match(html, /Brand Safety/);
  // Which explainers a Short gets is a judgement: not the 9B, since 3 Dec 2026 (tests/wave4-localfirst.test.ts).
  assert.ok(!PERMANENT_LOCAL_SITES.includes("short.explainers"));
});

test("wave9: createLocalLlm routes creative sites to 27B model and cascades cleanly to 9B on HTTP 500", async () => {
  const modelsTried: string[] = [];
  const llm = createLocalLlm({
    textModel: "qwen3.5:9b",
    creativeModel: "qwen3.6:27b",
    allowedSites: ["*"],
    fetchFn: (async (_url, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      modelsTried.push(body.model);
      if (body.model === "qwen3.6:27b") {
        return new Response("CUDA OOM", { status: 500 });
      }
      return new Response(
        JSON.stringify({ message: { content: JSON.stringify({ plan: "Witcher Guide" }) } }),
        { status: 200 },
      );
    }) as typeof fetch,
  });

  const out = await llm.structured({
    system: "plan long-form",
    content: "The Witcher",
    schema: z.object({ plan: z.string() }),
    site: "longform.plan",
  });
  assert.equal(out.plan, "Witcher Guide");
  assert.deepEqual(modelsTried, ["qwen3.6:27b", "qwen3.5:9b"]);
});

test("wave10: winningPatterns extracts real Channel DNA and megaCompilationRender builds broadcast-safe ffmpeg pipeline", async () => {
  assert.ok(classifyTitlePatterns("GTA 6: 7 Hidden Secrets Tested Live?").includes("hidden_truth"));
  assert.ok(classifyTitlePatterns("GTA 6: 7 Hidden Secrets Tested Live?").includes("proof_or_verdict"));

  const dna = computeWinningPatterns([
    { id: "1", lane: "news", title: "GTA 6: 5 Hidden Secrets Tested", gameTitle: "GTA 6", durationSeconds: 36, views: 2400, avdPercent: 104, likes: 120 },
    { id: "2", lane: "news", title: "GTA 6: Real Reason Map Leaks Matter", gameTitle: "GTA 6", durationSeconds: 42, views: 1900, avdPercent: 98, likes: 90 },
    { id: "3", lane: "news", title: "Patch Notes Summary", gameTitle: "Halo", durationSeconds: 58, views: 180, avdPercent: 60, likes: 8 },
    { id: "4", lane: "longform", title: "Every Elden Ring Boss Ranked", gameTitle: "Elden Ring", durationSeconds: 920, views: 3200, avdPercent: 52, likes: 180 },
  ]);
  assert.equal(dna.episodesAnalysed, 4);
  assert.equal(dna.topGames[0]?.game, "Elden Ring");
  assert.match(dna.promptDNA, /LIVE CHANNEL DNA/);

  const args = buildCompilationFfmpegArgs(["a.mp4", "b.mp4"], "out.mp4");
  assert.ok(args.includes("loudnorm=I=-14:TP=-1.5:LRA=11") || args.some((a) => a.includes("loudnorm=I=-14")));

  const bp = buildMegaCompilationBlueprints([
    { id: "e1", youtubeVideoId: "a", lane: "longform", title: "GTA 6 Part 1", franchise: "GTA 6", durationSeconds: 700, views: 1500, createdAt: "2026-11-28" },
    { id: "e2", youtubeVideoId: "b", lane: "longform", title: "GTA 6 Part 2", franchise: "GTA 6", durationSeconds: 650, views: 1200, createdAt: "2026-11-29" },
    { id: "e3", youtubeVideoId: "c", lane: "news", title: "GTA 6 Part 3", franchise: "GTA 6", durationSeconds: 500, views: 900, createdAt: "2026-11-30" },
  ])[0]!;
  const outDir = await tmpDir();
  const rendered = await renderMegaCompilation({
    blueprint: bp,
    outDir,
    resolveVideoPath: async (id) => `${outDir}/${id}.mp4`,
    runFfmpeg: async (_bin, fArgs) => {
      const target = fArgs[fArgs.length - 1]!;
      await import("node:fs/promises").then((fs) => fs.writeFile(target, Buffer.from("MP4_BYTES")));
    },
  });
  assert.equal(rendered.chaptersUsed, 3);
  assert.ok(rendered.bytes > 0);
});

test("wave11: liveArchiveOptimizer prioritises GTA 6 pending-Erase-Song archives and weekly compilation runner stitches cleanly", async () => {
  const plan = buildLiveArchiveYppPlan([
    {
      videoId: "vidA",
      title: "GTA VI Day 2",
      game: "Grand Theft Auto VI",
      day: 2,
      startedAt: "2026-11-29T10:00:00Z",
      endedAt: "2026-11-29T14:00:00Z",
      eraseSong: "pending",
    },
    {
      videoId: "vidB",
      title: "GTA V Day 1",
      game: "Grand Theft Auto V",
      day: 1,
      startedAt: "2026-11-18T11:00:00Z",
      endedAt: "2026-11-18T11:10:00Z",
      eraseSong: "done",
    },
  ]);
  assert.equal(plan.totalArchives, 2);
  assert.equal(plan.pendingEraseSongCount, 1);
  assert.equal(plan.recommendations[0]?.videoId, "vidA");
  assert.match(plan.recommendations[0]?.suggestedDescriptionFooter || "", /@LodgeBetweenQuests/);

  const dataDir = await tmpDir();
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  for (const id of ["e1", "e2", "e3"]) {
    const dir = path.join(dataDir, "episodes", id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "video.mp4"), Buffer.alloc(12_000, 1));
  }
  await fs.writeFile(
    path.join(dataDir, "mega-compilations.json"),
    JSON.stringify({
      updatedAt: "2026-12-01T00:00:00Z",
      candidates: [
        {
          franchise: "GTA 6",
          suggestedTitle: "GTA 6 Complete Guide",
          episodeCount: 3,
          totalDurationSeconds: 1800,
          totalMinutes: 30,
          combinedViews: 5000,
          estimatedYppHoursPer1kViews: 190,
          chapters: [
            { index: 1, timestamp: "0:00", episodeId: "e1", title: "Ch1", durationSeconds: 600 },
            { index: 2, timestamp: "10:00", episodeId: "e2", title: "Ch2", durationSeconds: 600 },
            { index: 3, timestamp: "20:00", episodeId: "e3", title: "Ch3", durationSeconds: 600 },
          ],
          descriptionChaptersBlock: "0:00 Ch1\n10:00 Ch2\n20:00 Ch3",
        },
      ],
    }),
  );
  const res = await runWeeklyMegaCompilationJob({
    dataDir,
    episodeDir: (id) => path.join(dataDir, "episodes", id),
    enabled: true,
    runFfmpeg: async (_bin, args) => {
      await fs.writeFile(args[args.length - 1]!, Buffer.from("COMPILED_MP4"));
    },
  });
  assert.equal(res.reason, "rendered");
  assert.equal(res.rendered?.chaptersUsed, 3);
});

test("wave12: readBoundedHtml rejects binary content-types and caps runaway streams to prevent Node 4GB OOM", async () => {
  const pdfRes = new Response(Buffer.alloc(1024, 1), {
    status: 200,
    headers: { "content-type": "application/pdf" },
  });
  await assert.rejects(() => readBoundedHtml(pdfRes, 1024), /non-HTML content-type/);

  const hugeHtml = new Response("<html>" + "A".repeat(20_000) + "</html>", {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  const bounded = await readBoundedHtml(hugeHtml, 2048);
  assert.equal(bounded.length, 2048);
});

test("wave12b: runWinningPatternsJob & runMegaCompilationJob execute cleanly against real PGlite video_metrics schema", async () => {
  const dir = await tmpDir();
  const db = await createEmbeddedDb(`${dir}/db`);
  try {
    await migrate(db);
    for (let i = 1; i <= 3; i++) {
      const id = `ep_gta_${i}`;
      await db.query(
        `INSERT INTO episodes (id, story_hash, status, lane, story_json, script_json, qa_json, youtube_video_id)
         VALUES ($1, $2, 'published', 'news', '{}'::jsonb, $3::jsonb, $4::jsonb, $5)`,
        [
          id,
          `hash_${i}`,
          JSON.stringify({ game_title: "GTA 6", youtube: { title: `GTA 6 Secret #${i} Tested` } }),
          JSON.stringify({ technical: { probe: { durationSeconds: 45 + i * 5 } } }),
          `yt_vid_${i}`,
        ],
      );
      await db.query(
        `INSERT INTO video_metrics (episode_id, label, views, likes, comments, raw)
         VALUES ($1, '24h', $2, $3, 5, $4::jsonb)`,
        [id, 1000 * i, 50 * i, JSON.stringify({ averageViewPercentage: 95 + i * 2 })],
      );
    }

    const dna = await runWinningPatternsJob({ db, dataDir: dir });
    assert.equal(dna.episodesAnalysed, 3);
    assert.equal(dna.topGames[0]?.game, "GTA 6");

    const mega = await runMegaCompilationJob({ db, dataDir: dir });
    assert.equal(mega.candidates.length, 1);
    assert.equal(mega.candidates[0]?.franchise, "GTA 6");
    assert.equal(mega.candidates[0]?.episodeCount, 3);
  } finally {
    await db.close();
  }
});

test("wave13: liveArchiveOptimizer applies descriptions/comments idempotently, retitles post-Erase-Song, and megaCompilationJob auto-uploads with chapters", async () => {
  const dataDir = await tmpDir();
  const snapshot = buildLiveArchiveYppPlan([
    {
      videoId: "vidPending",
      title: "GTA 6 Live Day 2",
      game: "Grand Theft Auto VI",
      day: 2,
      startedAt: "2026-11-29T10:00:00Z",
      endedAt: "2026-11-29T14:00:00Z",
      eraseSong: "pending",
    },
    {
      videoId: "vidDone",
      title: "GTA 6 Live Day 1",
      game: "Grand Theft Auto VI",
      day: 1,
      startedAt: "2026-11-28T10:00:00Z",
      endedAt: "2026-11-28T13:00:00Z",
      eraseSong: "done",
    },
  ]);

  const retitled: string[] = [];
  const commented: string[] = [];
  const descUpdated: string[] = [];
  const fakeYt = {
    async rewriteDescriptions(videoId: string, fn: (d: string, lang: string) => string) {
      const next = fn("Original stream description", "en");
      assert.match(next, /@LodgeBetweenQuests/);
      // The sponsor pages are off (2 Dec 2026): no public description links to them.
      assert.doesNotMatch(next, /sponsors/);
      descUpdated.push(videoId);
      return 1;
    },
    async retitle(videoId: string, _expected: string, nextTitle: string) {
      assert.match(nextTitle, /Full Live Gameplay/);
      retitled.push(videoId);
    },
    async listComments() {
      return [];
    },
    async insertComment(videoId: string, text: string) {
      assert.match(text, /Drop a timestamp below/);
      commented.push(videoId);
      return `cmt_${videoId}`;
    },
  };

  const first = await applyLiveArchiveOptimizations({ dataDir, snapshot, yt: fakeYt, maxPerRun: 5 });
  assert.equal(first.descriptionsUpdated, 2);
  assert.equal(first.commentsPosted, 2);
  assert.deepEqual(retitled, ["vidDone"]); // only post-Erase-Song retitled!

  // Second run must be 100% idempotent (zero duplicate API writes)
  const second = await applyLiveArchiveOptimizations({ dataDir, snapshot, yt: fakeYt, maxPerRun: 5 });
  assert.equal(second.descriptionsUpdated, 0);
  assert.equal(second.commentsPosted, 0);
  assert.equal(second.titlesUpdated, 0);

  // Mega-compilation auto-upload with chapters + synthetic media disclosure + marker dedupe
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  for (const id of ["c1", "c2", "c3"]) {
    const dir = path.join(dataDir, "episodes", id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "video.mp4"), Buffer.alloc(12_000, 2));
  }
  const bp = {
    franchise: "GTA 6",
    suggestedTitle: "GTA 6: Complete 2026 Breakdown",
    episodeCount: 3,
    totalDurationSeconds: 1800,
    totalMinutes: 30,
    combinedViews: 6000,
    estimatedYppHoursPer1kViews: 190,
    chapters: [
      { index: 1, timestamp: "0:00", episodeId: "c1", title: "Ch 1", durationSeconds: 600 },
      { index: 2, timestamp: "10:00", episodeId: "c2", title: "Ch 2", durationSeconds: 600 },
      { index: 3, timestamp: "20:00", episodeId: "c3", title: "Ch 3", durationSeconds: 600 },
    ],
    descriptionChaptersBlock: "0:00 Ch 1\n10:00 Ch 2\n20:00 Ch 3",
  };
  const meta = buildCompilationUploadMeta(bp);
  assert.equal(meta.containsSyntheticMedia, true);
  assert.equal(meta.privacyStatus, "public");
  assert.match(meta.description, /0:00 Ch 1/);
  assert.doesNotMatch(meta.description, /sponsor|Orr Media/i);
  assert.match(meta.description, /@LodgeBetweenQuests/);

  await fs.writeFile(
    path.join(dataDir, "mega-compilations.json"),
    JSON.stringify({ updatedAt: "2026-12-01T00:00:00Z", candidates: [bp] }),
  );
  let uploads = 0;
  const uploadYt = {
    async findByMarker() {
      return undefined;
    },
    async createSession() {
      return "https://upload.example/session/1";
    },
    async uploadToSession() {
      uploads++;
      return "yt_mega_123";
    },
  };
  const res = await runWeeklyMegaCompilationJob({
    dataDir,
    episodeDir: (id) => path.join(dataDir, "episodes", id),
    enabled: true,
    upload: true,
    yt: uploadYt,
    runFfmpeg: async (_bin, args) => {
      await fs.writeFile(args[args.length - 1]!, Buffer.from("MEGA_MP4"));
    },
  });
  assert.equal(res.reason, "rendered_and_uploaded");
  assert.equal(res.rendered?.youtubeVideoId, "yt_mega_123");
  assert.equal(uploads, 1);

  // Re-run must not double-upload
  const rerun = await runWeeklyMegaCompilationJob({
    dataDir,
    episodeDir: (id) => path.join(dataDir, "episodes", id),
    enabled: true,
    upload: true,
    yt: uploadYt,
  });
  assert.equal(uploads, 1);
  assert.equal(rerun.rendered, null);
});

test("wave14: siteOf skips localFirstRouter/localLlm wrappers, speakable handles GPS/NPD/FIA/1UP, and strictMomentVisuals uses topped-up entry stills", async () => {
  const { siteOf } = await import("../src/editorial/codex.ts");
  const fakeStack = [
    "Error",
    "    at siteOf (src/editorial/codex.ts:181:10)",
    "    at Object.structured (src/editorial/localFirstRouter.ts:210:15)",
    "    at Object.structured (src/editorial/localLlm.ts:145:11)",
    "    at rankStills (src/assets/stillrank.ts:88:20)",
  ].join("\n");
  assert.equal(siteOf(undefined, fakeStack), "stillrank");
  assert.ok(PERMANENT_LOCAL_SITES.includes("stillrank"));

  const { SAID_AS_LETTERS, speakable } = await import("../src/voice/speakable.ts");
  for (const abbr of ["GPS", "LT", "BC", "NPD", "FIA"]) {
    assert.ok(SAID_AS_LETTERS.has(abbr), `missing ${abbr} in SAID_AS_LETTERS`);
  }
  assert.match(speakable("1UP gave it a ten."), /one-up/i);

  const { buildLongPlan } = await import("../src/render/longplan.ts");
  const plan = buildLongPlan({
    segments: [
      { kind: "hook", text: "Intro.", start: 0, end: 2 },
      {
        kind: "beat",
        text: "Sentence one goes on. Sentence two goes on.",
        start: 2,
        end: 14,
        visual: { kind: "chapter", primary: "1", secondary: "Gran Turismo", items: ["1997"] } as never,
      },
      { kind: "take", text: "Wrap.", start: 14, end: 16 },
    ],
    words: [
      { text: "Intro.", start: 0, end: 1.5 },
      { text: "Sentence", start: 2, end: 4 },
      { text: "one", start: 4, end: 5.5 },
      { text: "goes", start: 5.5, end: 6.5 },
      { text: "on.", start: 6.5, end: 7.5 },
      { text: "Sentence", start: 8, end: 9.5 },
      { text: "two", start: 9.5, end: 11 },
      { text: "goes", start: 11, end: 12.5 },
      { text: "on.", start: 12.5, end: 13.5 },
      { text: "Wrap.", start: 14, end: 15.5 },
    ],
    durationSeconds: 18,
    images: [
      // Topped-up official entry screenshot (moment: undefined, not named)
      { kind: "screenshot", aspect: 16 / 9, beatIndex: 0, file: "gt_topup_0.jpg" },
    ],
    clips: [],
    variant: 0,
    momentCounts: [2],
    movingFirst: true,
    strictMomentVisuals: true,
  });
  assert.ok(
    plan.shots.some((s) => s.media.type === "image" && s.media.index === 0),
    "strictMomentVisuals should use topped-up entry stills instead of empty slate",
  );
  assert.ok(
    plan.shots.every((s) => s.media.type !== "plate"),
    "no empty slate plates when topped-up entry stills cover the chapter",
  );
});

test("wave15: PressCollage highlight phrase splitter and sweep progress are deterministic", async () => {
  const { splitHighlightPhrase, highlightSweepProgress } = await import(
    "../src/render/components/PressCollage.tsx"
  );
  const exact = splitHighlightPhrase("Rockstar Delays GTA VI To Autumn 2026", "GTA VI");
  assert.equal(exact.before, "Rockstar Delays ");
  assert.equal(exact.match, "GTA VI");
  assert.equal(exact.after, " To Autumn 2026");

  const fallback = splitHighlightPhrase("PlayStation Reveals Next Console");
  assert.ok(fallback.match.length > 0);
  assert.equal(highlightSweepProgress(0, 10, 14), 0);
  assert.equal(highlightSweepProgress(24, 10, 14), 1);
  const mid = highlightSweepProgress(17, 10, 14);
  assert.ok(mid > 0.3 && mid < 0.95);
});

test("wave15: upscale helper builds Real-ESRGAN and FFmpeg Lanczos args and skips >=1080p stills", async () => {
  const { buildRealEsrganArgs, buildFfmpegUpscaleArgs, upscaleStillIfSmall } = await import(
    "../src/assets/localUpscale.ts"
  );
  const esrArgs = buildRealEsrganArgs("in.png", "out.png", { scale: 4, modelName: "realesrgan-x4plus" });
  assert.deepEqual(esrArgs, ["-i", "in.png", "-o", "out.png", "-s", "4", "-n", "realesrgan-x4plus"]);

  const ffArgs = buildFfmpegUpscaleArgs("in.png", "out.png", { targetWidth: 1920, targetHeight: 1080 });
  assert.ok(ffArgs.includes("-vf"));
  assert.ok(ffArgs.some((a) => a.includes("lanczos") && a.includes("unsharp")));

  const skipped = await upscaleStillIfSmall("hd.png", "out.png", { width: 1920, height: 1080 });
  assert.equal(skipped.upscaled, false);
  assert.equal(skipped.outputPath, "hd.png");
});

test("wave15b: packagingRescue generates 3 angles, flags <65% velocity at T+5h, and applies safe title swap", async () => {
  const {
    generateTitleVariants,
    evaluateVelocityForRescue,
    applyYoutubeTitleSwap,
    runPackagingRescueJob,
  } = await import("../src/analytics/packagingRescue.ts");

  const variants = generateTitleVariants("Starfield Expansion Slip", "Starfield");
  assert.equal(variants.length, 3);
  assert.deepEqual(
    variants.map((v) => v.angle),
    ["curiosity_gap", "urgent_proof", "mythic_scale"],
  );
  assert.ok(variants.every((v) => v.title.length <= 100));

  const nowMs = Date.parse("2026-12-01T18:00:00Z");
  const decision = evaluateVelocityForRescue(
    {
      episodeId: "ep_slow",
      youtubeVideoId: "vidSlow123",
      title: "Starfield Expansion Slip",
      gameTitle: "Starfield",
      views: 15,
      publishedAt: "2026-12-01T12:00:00Z", // 6h old -> 2.5 vph vs target 13+ vph
      lane: "news",
    },
    25,
    0,
    nowMs,
  );
  assert.equal(decision.shouldRescue, true);
  assert.equal(decision.nextVariant?.angle, "curiosity_gap");

  // Too early (2h old) must wait
  const early = evaluateVelocityForRescue(
    {
      episodeId: "ep_new",
      youtubeVideoId: "vidNew123",
      title: "Fresh Drop",
      gameTitle: "GTA VI",
      views: 5,
      publishedAt: "2026-12-01T16:00:00Z",
      lane: "news",
    },
    25,
    0,
    nowMs,
  );
  assert.equal(early.shouldRescue, false);
  assert.equal(early.reason, "too_early_wait_4h");

  let swappedTitle = "";
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    if ((init?.method || "GET") === "GET") {
      return new Response(
        JSON.stringify({
          items: [{ id: "vidSlow123", snippet: { title: "Starfield Expansion Slip", description: "Keep", categoryId: "20" } }],
        }),
        { status: 200 },
      );
    }
    const parsed = JSON.parse(String(init?.body || "{}")) as { snippet?: { title?: string } };
    swappedTitle = parsed.snippet?.title ?? "";
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  const swap = await applyYoutubeTitleSwap("vidSlow123", "New Rescue Title", "tok", mockFetch);
  assert.equal(swap.ok, true);
  assert.equal(swappedTitle, "New Rescue Title");

  const dataDir = await tmpDir();
  const fakeDb = {
    async query() {
      return [
        {
          episode_id: "ep_slow",
          youtube_video_id: "vidSlow123",
          title: "Starfield Expansion Slip",
          game_title: "Starfield",
          views: 12,
          published_at: "2026-12-01T12:00:00Z",
          views_at: "2026-12-01T15:00:00Z",
          lane: "news",
        },
      ];
    },
  };
  const job = await runPackagingRescueJob({
    db: fakeDb as never,
    dataDir,
    apply: true,
    getToken: async () => "tok",
    fetchFn: mockFetch,
    nowMs,
  });
  assert.equal(job.checked, 1);
  assert.equal(job.rescued, 1);
});

test("wave15b: breakingWave spots GTA VI & Witcher tsunamis and routes cross-network triggers", async () => {
  const { scoreBreakingTsunami, saveBreakingWaveReport } = await import("../src/editorial/breakingWave.ts");
  const nowMs = Date.parse("2026-12-01T14:00:00Z");

  const gta = scoreBreakingTsunami(
    {
      id: "s1",
      headline: "Rockstar Officially Releases GTA VI Trailer 3 With Release Date Confirmed",
      source: "Rockstar Newswire",
      publishedAt: "2026-12-01T13:30:00Z",
    },
    nowMs,
  );
  assert.equal(gta.tier, "TSUNAMI");
  assert.equal(gta.triggers.pulseFastTrackShort, true);
  assert.equal(gta.triggers.pulseDeepBreakdownLong, true);
  assert.equal(gta.triggers.leonidaIntelCrossPost, true);

  const witcher = scoreBreakingTsunami(
    {
      id: "s2",
      headline: "CD Projekt Reveals Official Witcher 4 Gameplay Trailer",
      source: "IGN",
      publishedAt: "2026-12-01T13:15:00Z",
    },
    nowMs,
  );
  assert.equal(witcher.tier, "TSUNAMI");
  assert.equal(witcher.triggers.lodgeLoreQueueBoost, "The Witcher");

  const dataDir = await tmpDir();
  const saved = await saveBreakingWaveReport(dataDir, [
    { id: "s1", headline: gta.headline, source: gta.source, publishedAt: "2026-12-01T13:30:00Z" },
  ], nowMs);
  assert.equal(saved.tsunamis.length, 1);
});

test("wave15b: commentFlywheel mines viewer episode requests and matches Shorts to Longs for YPP", async () => {
  const { extractViewerEpisodeRequests, matchShortToRelatedLong } = await import(
    "../src/analytics/commentFlywheel.ts"
  );

  const leads = extractViewerEpisodeRequests([
    { id: "c1", handle: "HighlandGamer", text: "Can you cover the hidden GTA VI map locations next?", likes: 48 },
    { id: "c2", handle: "spammer", text: "Check my channel https://scam.example free crypto", likes: 99 },
    { id: "c3", handle: "short", text: "nice!", likes: 1 },
  ]);
  assert.equal(leads.length, 1);
  assert.equal(leads[0]!.handle, "@HighlandGamer");
  assert.equal(leads[0]!.franchise, "GTA 6");
  assert.equal(leads[0]!.replyCard.handle, "@HighlandGamer");

  const match = matchShortToRelatedLong("GTA 6 Vice City Hidden Weather Physics", [
    { youtubeVideoId: "long_other", title: "Indie Showcase Roundup", durationSeconds: 600, views: 500 },
    { youtubeVideoId: "long_gta", title: "GTA 6 Complete Leonida Map & Physics Breakdown", durationSeconds: 1800, views: 4200 },
  ]);
  assert.equal(match?.video.youtubeVideoId, "long_gta");
});

test("wave16: eleven_v4 uses tighter 1800-char takes to prevent mid-take word dropouts while keeping v3 at 3000", async () => {
  const { takeCharsForModel, LONG_TAKE_CHARS, V4_TAKE_CHARS } = await import(
    "../src/voice/elevenlabsLong.ts"
  );
  assert.equal(takeCharsForModel("eleven_v4"), V4_TAKE_CHARS);
  assert.equal(takeCharsForModel("eleven_v4_turbo"), V4_TAKE_CHARS);
  assert.equal(takeCharsForModel("eleven_v3"), LONG_TAKE_CHARS);
  assert.equal(takeCharsForModel("eleven_multilingual_v2"), LONG_TAKE_CHARS);
});

test("wave17: planMotionSfxCues syncs PressCollage snap+marker, LiveProofBadge pop, camera whoosh and dedupes clashes", async () => {
  const { planMotionSfxCues, MOTION_SFX } = await import("../src/render/motionSfx.ts");
  const cues = planMotionSfxCues({
    fps: 30,
    durationInFrames: 900,
    existingCues: [{ frame: 180, file: "sfx/v3/air-1.mp3", volume: 0.2 }],
    showLiveProofBadge: true,
    pressCollages: [{ start: 3, seconds: 2.5, outlet: "BLOOMBERG", headline: "GTA VI Confirmed" }],
    cameraMoveFrames: [182, 320], // 182 clashes with existing 180 -> skipped; 320 kept!
    statCardFrames: [450],
  });
  assert.ok(cues.some((c) => c.frame === 2 && c.file === MOTION_SFX.glassPop));
  assert.ok(cues.some((c) => c.frame === 90 && c.file === MOTION_SFX.paperSnap));
  assert.ok(cues.some((c) => c.frame === 100 && c.file === MOTION_SFX.markerSweep));
  assert.ok(!cues.some((c) => c.frame === 182), "should skip camera whoosh clashing within 14 frames of existing SFX");
  assert.ok(cues.some((c) => c.frame === 320 && c.file === MOTION_SFX.cameraWhoosh));
  assert.ok(cues.some((c) => c.frame === 450 && c.file === MOTION_SFX.counterShimmer));
});

test("the sponsor pages are off unless switched on by name", () => {
  assert.equal(sponsorPagesOn({}), false);
  assert.equal(sponsorPagesOn({ SPONSOR_PAGES: "true" }), true);
});

test("the server answers neither sponsor page without the switch", () => {
  const s = fsSync.readFileSync(nodePath.join(import.meta.dirname, "..", "src", "server.ts"), "utf8");
  for (const p of ["/sponsors", "/sponsors.json"]) assert.ok(s.includes('sponsorPagesOn() && url.pathname === "' + p + '"'), p);
});
