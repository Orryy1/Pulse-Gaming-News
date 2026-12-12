import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { testDb, tmpDir } from "./helpers.ts";
import { runDiskHygiene } from "../src/lib/diskHygiene.ts";
import { rendering } from "../src/handsoff/pulsewatch.ts";
import { computeNorthStarScorecard, formatNorthStarDiscord } from "../src/analytics/northStar.ts";
import { mineVod } from "../src/streamasks/miner.ts";
import { runTrendOutlierRadar, trendLeadsToOutlierCandidates } from "../src/discovery/trendOutliers.ts";
import { buildCompanionQueueItems, runBingeFunnelQueueJob } from "../src/editorial/bingeFunnelJob.ts";
import { runTestedLivePipeJob } from "../src/editorial/testedLiveJob.ts";
import { craftRescueTitle, runPackagingRescueJob } from "../src/packaging/rescueLoop.ts";
import { buildDubPack, evaluateDubCharBudget } from "../src/voice/dubPipeline.ts";
import { createGeminiFallbackLlm } from "../src/editorial/geminiFallback.ts";
import { computeSeriesMomentum, detectFranchise, runSeriesMomentumJob } from "../src/analytics/seriesMomentum.ts";
import { mineCommentDemand, runCommentDemandJob } from "../src/discovery/commentDemand.ts";
import { computeViralReadiness } from "../src/packaging/viralScore.ts";

test("wave3: rendering() ignores continuous live-stream ffmpeg while guarding real renders", () => {
  assert.equal(
    rendering([
      "30432 /opt/homebrew/opt/ffmpeg-full/bin/ffmpeg -i pipe:0 -f segment /Users/MORR/PulseFactory/factory/data/liveclips/buffer/seg_20261130.ts",
      "30445 /opt/homebrew/opt/ffmpeg-full/bin/ffmpeg -f flv rtmps://a.rtmps.youtube.com/live2/xxxx",
      "30458 ffmpeg -i https://euw12.playlist.ttvnw.net/v1/playlist/abc.m3u8 -c copy -f mpegts -",
    ]),
    false,
  );
  assert.equal(rendering(["123 node remotion render"]), true);
  assert.equal(rendering(["456 chrome-headless-shell --headless"]), true);
  assert.equal(rendering(["789 ffmpeg -i raw.mp4 -c:v libx264 final.mp4"]), true);
});

test("wave3: diskHygiene prunes stale tmp, excess backups and old logs safely", async () => {
  const root = await tmpDir();
  const dataDir = path.join(root, "factory", "data");
  const backupsDir = path.join(root, "backups");
  await fs.mkdir(path.join(dataDir, "tmp"), { recursive: true });
  await fs.mkdir(path.join(dataDir, "logs"), { recursive: true });
  await fs.mkdir(backupsDir, { recursive: true });

  const oldTmp = path.join(dataDir, "tmp", "stale-job");
  const freshTmp = path.join(dataDir, "tmp", "fresh-job");
  await fs.writeFile(oldTmp, "stale-bytes");
  await fs.writeFile(freshTmp, "fresh-bytes");
  const oldTime = new Date(Date.now() - 72 * 3_600_000);
  await fs.utimes(oldTmp, oldTime, oldTime);

  for (let i = 0; i < 12; i++) {
    const f = path.join(backupsDir, `pulse-${String(i).padStart(2, "0")}.tar.enc`);
    await fs.writeFile(f, `backup-${i}`);
    const t = new Date(Date.now() - (12 - i) * 86_400_000);
    await fs.utimes(f, t, t);
  }

  const oldLog = path.join(dataDir, "logs", "factory-2026-09-01.log");
  await fs.writeFile(oldLog, "old-log");
  const logOldTime = new Date(Date.now() - 45 * 86_400_000);
  await fs.utimes(oldLog, logOldTime, logOldTime);

  const rep = await runDiskHygiene({
    dataDir,
    backupsDir,
    keepBackups: 10,
    force: true,
  });
  assert.equal(rep.triggered, true);
  assert.equal(rep.details.tmpRemoved, 1);
  assert.equal(rep.details.backupsRemoved, 2);
  assert.equal(rep.details.logsRemoved, 1);
  assert.equal(
    await fs.access(freshTmp).then(() => true, () => false),
    true,
  );
});

test("wave3: mineVod gracefully skips missing VOD files without crashing", async () => {
  const dir = await tmpDir();
  const res = await mineVod(
    {
      vodId: "v999",
      file: path.join(dir, "does-not-exist.mp4"),
      game: "GTA 6",
      recordedOn: "2026-11-30",
      duration: 3600,
      transcript: [],
      chat: [],
      spikes: [],
    } as unknown as Parameters<typeof mineVod>[0],
    [],
    {
      dataDir: dir,
      minCue: 1,
      minConfidence: 0.6,
      toLane: false,
      gameplayRoot: dir,
      spoilerGuard: false,
    },
  );
  assert.deepEqual(res.moments, []);
});

test("wave3: northStar reads real YouTube Analytics YPP watch hours from data/levers/ypp.json", async () => {
  const db = await testDb();
  const dataDir = await tmpDir();
  await fs.mkdir(path.join(dataDir, "levers"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "levers", "ypp.json"),
    JSON.stringify({
      latest: {
        measuredAt: "2026-11-29T12:00:00Z",
        from: "2025-11-28",
        to: "2026-11-27",
        longHours: 79.3,
        liveHours: 12.5,
        recentHours: 77.8,
        notPublicHours: 0,
        shortsHours: 394.3,
        leavingHours: 0,
        subscribers: 54,
        recentSubs: 17,
        method: "content type",
        deadline: "2027-01-31",
        daysLeft: 63,
        publicHours: 91.8,
        perDay: 2.8,
        projectedHours: 268,
        neededPerDay: 62,
        tierNeededPerDay: 46,
      },
      line: "92h",
      history: [],
    }),
  );

  const card = await computeNorthStarScorecard(db, {
    dataDir,
    now: new Date("2026-11-30T17:00:00Z"),
  });
  assert.equal(card.kpis.watchHours365d, 91.8);
  assert.equal(card.kpis.watchHours28d, 77.8);
  assert.equal(card.kpis.subscribers, 54);
  assert.equal(card.kpis.shortsHours365d, 394.3);
  const msg = formatNorthStarDiscord(card);
  assert.match(msg, /91\.8h qualified/);
  assert.match(msg, /54 subs/);
});

test("wave3: trendOutliers converts live trend feed leads into >=5x breakout radar alerts", async () => {
  const dataDir = await tmpDir();
  const now = new Date("2026-11-30T17:00:00Z");
  await fs.mkdir(path.join(dataDir, "trendfeed"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "trendfeed", "leads.json"),
    JSON.stringify({
      leads: [
        { videoId: "vidA0000001", title: "Regular patch notes", channel: "IGN", channelId: "ch1", views: 12000, firstSeen: now.getTime() - 20 * 3600_000 },
        { videoId: "vidA0000002", title: "Normal game trailer", channel: "IGN", channelId: "ch1", views: 10000, firstSeen: now.getTime() - 18 * 3600_000 },
        { videoId: "vidA0000003", title: "Weekly roundup", channel: "IGN", channelId: "ch1", views: 11000, firstSeen: now.getTime() - 15 * 3600_000 },
        { videoId: "vidB0000004", title: "GTA 6 Secret Map Cut Exposed — Rockstar Lied About Vice City", channel: "IGN", channelId: "ch1", views: 420000, uploadedAt: now.getTime() - 4 * 3600_000, firstSeen: now.getTime() - 4 * 3600_000 },
      ],
    }),
  );

  const candidates = trendLeadsToOutlierCandidates(
    JSON.parse(await fs.readFile(path.join(dataDir, "trendfeed", "leads.json"), "utf8")).leads,
    now,
  );
  assert.equal(candidates.length, 4);

  const alerts: string[] = [];
  const res = await runTrendOutlierRadar({
    dataDir,
    now,
    minAlertScore: 70,
    notify: async (txt) => {
      alerts.push(txt);
    },
  });
  assert.ok(res.snapshot.leads.length >= 1);
  assert.equal(res.snapshot.leads[0]!.videoId, "vidB0000004");
  assert.equal(alerts.length, 1);

  // Second run must deduplicate already-alerted videoId
  const second = await runTrendOutlierRadar({
    dataDir,
    now,
    minAlertScore: 70,
    notify: async (txt) => {
      alerts.push(txt);
    },
  });
  assert.equal(second.alerted.length, 0);
  assert.equal(alerts.length, 1);
});

test("wave3: bingeFunnelJob schedules 6h/24h/48h companion Shorts and writes due briefs", async () => {
  const db = await testDb();
  const dataDir = await tmpDir();
  const now = new Date("2026-11-30T17:00:00Z");
  const pubAt = new Date(now.getTime() - 12 * 3600_000); // 12h ago -> 6h Short is due, 24h & 48h scheduled

  await db.query(
    `INSERT INTO episodes (id, story_hash, story_json, lane, status, youtube_video_id, publish_at, created_at, script_json)
     VALUES ($1, $1, '{}'::jsonb, 'documentary', 'published', 'ytLong12345', $2, $2, $3::jsonb)`,
    ["ep_long_1", pubAt, JSON.stringify({ youtube: { title: "How GTA 6 Broke Open Worlds" } })],
  );
  const epDir = path.join(dataDir, "episodes", "ep_long_1");
  await fs.mkdir(epDir, { recursive: true });
  await fs.writeFile(
    path.join(epDir, "binge_funnel.json"),
    JSON.stringify({
      cliffhangers: [
        {
          parentEpisodeId: "ep_long_1",
          parentVideoId: "ytLong12345",
          parentTitle: "How GTA 6 Broke Open Worlds",
          chapterIndex: 0,
          chapterTitle: "The $2 Billion Gamble",
          startSeconds: 45,
          endSeconds: 70,
          durationSeconds: 25,
          hookText: "Rockstar spent $2 billion on one mechanic nobody saw coming.",
          cliffhangerCta: "Watch full breakdown",
          punchScore: 92,
        },
        {
          parentEpisodeId: "ep_long_1",
          parentVideoId: "ytLong12345",
          parentTitle: "How GTA 6 Broke Open Worlds",
          chapterIndex: 1,
          chapterTitle: "The Cut Feature",
          startSeconds: 180,
          endSeconds: 205,
          durationSeconds: 25,
          hookText: "They deleted half the map two years before launch.",
          cliffhangerCta: "Watch full breakdown",
          punchScore: 86,
        },
      ],
    }),
  );

  const items = buildCompanionQueueItems({
    parentEpisodeId: "ep_long_1",
    parentYoutubeId: "ytLong12345",
    parentTitle: "How GTA 6 Broke Open Worlds",
    publishedAtIso: pubAt.toISOString(),
    cliffhangers: JSON.parse(await fs.readFile(path.join(epDir, "binge_funnel.json"), "utf8")).cliffhangers,
    now,
  });
  assert.equal(items[0]!.status, "due");
  assert.equal(items[1]!.status, "scheduled");

  const snap = await runBingeFunnelQueueJob({ db, dataDir, now });
  assert.equal(snap.totalItems, 2);
  assert.equal(snap.dueCount, 1);
  const briefExists = await fs
    .access(path.join(dataDir, "binge-funnel-briefs", "ep_long_1_short_1.json"))
    .then(() => true, () => false);
  assert.equal(briefExists, true);
});

test("wave3: testedLivePipe converts liveclips HUD moments & stream asks into briefs", async () => {
  const dataDir = await tmpDir();
  await fs.mkdir(path.join(dataDir, "streamasks"), { recursive: true });
  await fs.mkdir(path.join(dataDir, "liveclips"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "streamasks", "tested.json"),
    JSON.stringify([
      {
        id: "ask_1",
        game: "GTA 6",
        question: "Can you survive 5 stars on foot in Vice City for 5 minutes?",
        verdict: { result: "disproved", confidence: 0.9, vodId: "v12345", at: 420, reason: "SWAT flanked at 2m40s" },
      },
    ]),
  );
  await fs.writeFile(
    path.join(dataDir, "liveclips", "state.json"),
    JSON.stringify({
      sent: [],
      streams: {
        "318525451363": { startedAt: "2026-11-30T16:00:00Z", taken: [[120, 160], [500, 540]] },
      },
    }),
  );

  const snap = await runTestedLivePipeJob({ dataDir });
  assert.equal(snap.count, 2);
  assert.equal(snap.briefs[0]!.verdict, "BUSTED");
});

test("wave3: packagingRescue flags 24h-72h hidden-gem Longs & computes format attribution", async () => {
  const db = await testDb();
  const dataDir = await tmpDir();
  const now = new Date("2026-11-30T17:00:00Z");

  // 3 benchmark Longs + 1 hidden gem at 36h with 52% AVD and 2.8% CTR
  const eps = [
    { id: "l1", title: "GTA 6 Breakdown", game: "GTA 6", ageH: 200, views: 5000, avd: 45, ctr: 6.5 },
    { id: "l2", title: "Elden Ring Lore", game: "Elden Ring", ageH: 240, views: 4000, avd: 48, ctr: 6.0 },
    { id: "l3", title: "Cyberpunk 2077 Retrospective", game: "Cyberpunk", ageH: 36, views: 600, avd: 52, ctr: 2.8 },
  ];
  for (const e of eps) {
    const pub = new Date(now.getTime() - e.ageH * 3600_000);
    await db.query(
      `INSERT INTO episodes (id, story_hash, story_json, lane, status, youtube_video_id, publish_at, created_at, script_json)
       VALUES ($1, $1, '{}'::jsonb, 'documentary', 'published', $2, $3, $3, $4::jsonb)`,
      [e.id, `yt_${e.id}`, pub, JSON.stringify({ game_title: e.game, youtube: { title: e.title } })],
    );
    await db.query(
      `INSERT INTO video_metrics (episode_id, label, views, raw)
       VALUES ($1, '24h', $2, $3::jsonb)`,
      [e.id, e.views, JSON.stringify({ averageViewPercentage: e.avd, ctr: e.ctr })],
    );
  }

  const crafted = craftRescueTitle("Official Reveal: Cyberpunk Update", "Cyberpunk 2077");
  assert.ok(crafted.score >= 60);

  const report = await runPackagingRescueJob({ db, dataDir, now });
  assert.equal(report.candidates.length, 1);
  assert.equal(report.candidates[0]!.episodeId, "l3");
  assert.equal(report.candidates[0]!.diagnosis, "hidden_gem_low_ctr");
  assert.ok(report.attribution.byGame.length >= 3);
});

test("wave3: dubPipeline enforces 50k ElevenLabs English reserve & builds dub packs", async () => {
  const dir = await tmpDir();
  const cues = [
    { index: 0, startSec: 0, endSec: 4, translatedText: "GTA 6 acaba de cambiar las reglas para siempre." },
  ];
  const blocked = evaluateDubCharBudget({ cues, remainingElevenLabsChars: 49_000 });
  assert.equal(blocked.allow, false);

  const allowed = evaluateDubCharBudget({ cues, remainingElevenLabsChars: 278_000 });
  assert.equal(allowed.allow, true);

  const pack = await buildDubPack({
    dataDir: dir,
    episodeId: "ep_viral",
    youtubeVideoId: "ytViral123",
    language: "es",
    cues,
    remainingElevenLabsChars: 278_000,
    elevenLabsApiKey: "fake-key",
    voiceId: "voice_1",
    synthesise: true,
    fetchFn: (async () => new Response(Buffer.from("FAKE_MP3_BYTES"), { status: 200 })) as typeof fetch,
  });
  assert.equal(pack.status, "synthesised");
  assert.ok(pack.audioFile);
});

test("wave3: geminiFallback answers structured JSON and chains to local fallback on error", async () => {
  const Schema = z.object({ ok: z.boolean(), topic: z.string() });
  const gem = createGeminiFallbackLlm({
    apiKey: "test-key",
    fetchFn: (async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true,"topic":"GTA 6"}' }] } }],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 10 },
        }),
        { status: 200 },
      )) as typeof fetch,
  });
  const ans = await gem.structured({
    system: "pick topic",
    content: "gaming news",
    schema: Schema,
    site: "longform.topic",
  });
  assert.deepEqual(ans, { ok: true, topic: "GTA 6" });

  // Chains cleanly when key is empty
  const chained = createGeminiFallbackLlm(
    { apiKey: "" },
    {
      async structured<S extends z.ZodType>() {
        return { ok: true, topic: "local-backup" } as z.infer<S>;
      },
    },
  );
  const ans2 = await chained.structured({
    system: "pick",
    content: "test",
    schema: Schema,
    site: "pipeline",
  });
  assert.deepEqual(ans2, { ok: true, topic: "local-backup" });
});

test("wave3: seriesMomentum, commentDemand & viralScore work end-to-end", async () => {
  assert.equal(detectFranchise("Vice City secret physics in GTA 6"), "GTA 6");

  const mom = computeSeriesMomentum([
    { title: "GTA 6 Secret Physics", views: 4500 },
    { title: "GTA 6 Map Size Test", views: 3800 },
    { title: "Random Indie Patch", views: 300 },
    { title: "Another Small Update", views: 400 },
  ]);
  assert.equal(mom.topBreakouts[0]?.franchise, "GTA 6");
  assert.equal(mom.topBreakouts[0]?.sequelPlan.length, 3);

  const db = await testDb();
  const dataDir = await tmpDir();
  const momSnap = await runSeriesMomentumJob({ db, dataDir });
  assert.equal(Array.isArray(momSnap.franchises), true);

  const mined = mineCommentDemand([
    { text: "Can you test if GTA 6 lets you swim to the prison island?", likes: 42 },
    { text: "Can you test if 5 stars in GTA 6 spawns tanks?", likes: 18 },
    { text: "Why did PlayStation cancel that live service game?", likes: 12 },
    { text: "first!", likes: 1 },
  ]);
  assert.equal(mined.pitches[0]?.franchise, "GTA 6");
  assert.equal(mined.pitches[0]?.intent, "myth_test");
  assert.equal(mined.pitches[0]?.mentions, 2);

  await fs.mkdir(path.join(dataDir, "engage"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "engage", "recent.json"),
    JSON.stringify([{ text: "Please cover Elden Ring Nightreign next!", likes: 9 }]),
  );
  const cdSnap = await runCommentDemandJob({ dataDir });
  assert.equal(cdSnap.pitches.length, 1);

  const high = computeViralReadiness({
    titleFirstScore: 9.2,
    loopOrRetentionScore: 92,
    preRenderMeanScore: 2.7,
    demandRatio: 5.5,
    hasBingeFunnel: true,
  });
  assert.equal(high.grade, "S");
  assert.equal(high.readyToShip, true);

  const low = computeViralReadiness({
    titleFirstScore: 4,
    loopOrRetentionScore: 40,
    preRenderMeanScore: 1.0,
    demandRatio: 0.8,
    hasBingeFunnel: false,
  });
  assert.equal(low.readyToShip, false);
  assert.ok(low.actions.length >= 3);
});
