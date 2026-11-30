import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { testDb, tmpDir } from "./helpers.ts";
import { buildPlan } from "../src/render/plan.ts";
import {
  LOOP_SEAM_TAIL_FRAMES,
  scoreLoopSeam,
} from "../src/render/loopSeam.ts";
import type { Segment } from "../src/render/timeline.ts";
import {
  evaluateTitleFirstGate,
  runTitleFirstGate,
  scorePackagingConcept,
} from "../src/packaging/titleFirst.ts";
import { scanViralOutliers } from "../src/discovery/outliers.ts";
import { buildNativeCutSpec } from "../src/social/nativeCuts.ts";
import {
  buildEndScreenBridge,
  planCliffhangerShorts,
} from "../src/editorial/bingeFunnel.ts";
import {
  evaluateWarRoom,
  matchesWarRoomTopic,
  parseWarRoomEnv,
} from "../src/warroom.ts";
import {
  checkDubEligibility,
  fitsTimingBudget,
  prepareDubPackage,
} from "../src/voice/multilang.ts";
import { buildTestedLiveBrief } from "../src/editorial/testedLive.ts";
import { computeNorthStarScorecard } from "../src/analytics/northStar.ts";

test("loopSeam: scores seamless loop bridges high, penalises CTA clichés, trims tail & overlays take on gameplay", () => {
  const good = scoreLoopSeam(
    "Sony walked away from Crash Bandicoot after 6 million sales.",
    "Which explains the real reason",
  );
  assert.equal(good.seamless, true);
  assert.ok(good.score >= 85, `expected >=85 got ${good.score}`);

  const bad = scoreLoopSeam(
    "GTA 6 needs 210 GB on PS5.",
    "Let me know in the comments and like and subscribe for more.",
  );
  assert.equal(bad.seamless, false);
  assert.ok(bad.score < 40);

  const segments: Segment[] = [
    { kind: "hook", text: "Sony lost Crash", start: 0, end: 3 },
    { kind: "beat", text: "Six million copies sold fast", start: 3, end: 11 },
    { kind: "take", text: "Universal owned the rights all along", start: 11, end: 16 },
    { kind: "loop", text: "Which explains why", start: 16, end: 19 },
  ];
  const words = segments.flatMap((s) => {
    const ws = s.text.split(" ");
    const step = (s.end - s.start) / ws.length;
    return ws.map((text, i) => ({ text, start: s.start + i * step, end: s.start + (i + 1) * step }));
  });
  const plan = buildPlan({
    segments,
    words,
    durationSeconds: 20,
    images: [{ kind: "hero", aspect: 16 / 9 }],
    clips: [
      { durationSeconds: 9, motion: 0.9 },
      { durationSeconds: 9, motion: 0.8 },
    ],
    storyType: "why",
    isRumour: false,
    attribution: "Official",
    variant: 0,
    retentionBoost: true,
    loopSeam: true,
  });

  assert.equal(plan.tailFrames, LOOP_SEAM_TAIL_FRAMES);
  const takeShots = plan.shots.filter((s) => segments[s.segment]?.kind === "take");
  assert.ok(takeShots.length > 0);
  assert.ok(
    takeShots.some((s) => s.media.type === "clip" && s.framed === false),
    "take shot should overlay full-bleed moving gameplay when clip exists",
  );
});

test("titleFirst: enforces curiosity gap, mobile thumb budget, zero echo, and kills weak press-wire pitches", async () => {
  const strong = scorePackagingConcept({
    title: "Why Sony Lost Crash Bandicoot After 6 Million Sales",
    thumbText: "HUGE MISTAKE",
    visualHook: "Crash Bandicoot standing in front of red torn PlayStation contract",
    angle: "curiosity",
  });
  assert.equal(strong.pass, true);
  assert.ok(strong.score >= 8.0, `got ${strong.score}`);

  const leaky = scorePackagingConcept({
    title: "Announced: Sony Lost Crash Bandicoot Because Universal Owned IP",
    thumbText: "Sony Lost Crash Bandicoot Universal Owned IP",
    visualHook: "logo",
    angle: "conflict",
  });
  assert.equal(leaky.pass, false);
  assert.ok(leaky.problems.length >= 3);

  const killed = evaluateTitleFirstGate([leaky.concept], 7.5);
  assert.equal(killed.pass, false);
  assert.match(killed.killReason ?? "", /needs 7\.5/);

  const llm = {
    async structured<S extends z.ZodType>() {
      return { concepts: [leaky.concept, strong.concept] } as z.infer<S>;
    },
  };
  const live = await runTitleFirstGate({
    llm,
    topic: "Sony and Crash Bandicoot",
    game: "Crash Bandicoot",
    factsSummary: "Sold 6 million copies on PS1 before moving multiplatform.",
    format: "short",
  });
  assert.equal(live.pass, true);
  assert.equal(live.winner?.concept.thumbText, "HUGE MISTAKE");
});

test("outliers: detects >=5x channel-median gaming breakouts, scores fandom/conflict, deduplicates topics", () => {
  const now = new Date("2026-11-30T16:00:00Z");
  const leads = scanViralOutliers(
    [
      {
        videoId: "v1",
        title: "Why Elden Ring's Hidden Update Secretly Broke Boss Scaling",
        channelId: "ch1",
        channelTitle: "SmallSouls",
        channelSubscribers: 18_000,
        channelMedianViews: 4_000,
        views: 92_000,
        publishedAt: "2026-11-29T16:00:00Z",
      },
      {
        // Duplicate topic on another channel (lower views -> deduped)
        videoId: "v2",
        title: "Elden Ring Hidden Update Broke Boss Scaling Explained",
        channelId: "ch2",
        channelTitle: "SoulsLab",
        channelSubscribers: 12_000,
        channelMedianViews: 3_000,
        views: 30_000,
        publishedAt: "2026-11-29T18:00:00Z",
      },
      {
        // Huge mega channel (>150k subs) -> excluded
        videoId: "v3",
        title: "IGN GTA 6 Trailer Reaction",
        channelId: "ign",
        channelTitle: "IGN",
        channelSubscribers: 18_000_000,
        channelMedianViews: 100_000,
        views: 1_200_000,
        publishedAt: "2026-11-30T10:00:00Z",
      },
      {
        // Below 5x ratio -> excluded
        videoId: "v4",
        title: "Cozy Indie Farming Patch Notes",
        channelId: "ch4",
        channelTitle: "CozyGamer",
        channelSubscribers: 25_000,
        channelMedianViews: 20_000,
        views: 45_000,
        publishedAt: "2026-11-30T12:00:00Z",
      },
    ],
    now,
    { excludeTitles: ["Already Covered Dark Souls Shutdown"] },
  );

  assert.equal(leads.length, 1);
  assert.equal(leads[0]!.videoId, "v1");
  assert.equal(leads[0]!.outlierRatio, 23);
  assert.equal(leads[0]!.matchedFandom, "FromSoftware / Soulsborne");
  assert.ok(leads[0]!.breakoutScore >= 85);
});

test("nativeCuts: builds TikTok debate/share hooks, IG Trial Reels for non-fandoms, and YouTube funnel links", () => {
  const nonFandomScript = {
    headline: "New Indie Extraction Shooter Cuts Price by 40%",
    hook: "This extraction shooter just slashed its price in half overnight.",
    loop_line: "Which is why players are coming back",
    game_title: "Iron Extraction",
    is_rumour: false,
    youtube: { title: "New Indie Extraction Shooter Cuts Price by 40%" },
  };
  const ig = buildNativeCutSpec({
    platform: "instagram",
    script: nonFandomScript,
    youtubeShortId: "ytShort1",
    tags: ["#gamingnews"],
  });
  assert.equal(ig.useTrialReel, true, "non-fandom should test via Instagram Trial Reel");
  assert.match(ig.caption, /^How did this happen\?/);
  assert.equal(ig.maxDurationSeconds, 35);

  const tt = buildNativeCutSpec({
    platform: "tiktok",
    script: {
      ...nonFandomScript,
      game_title: "Grand Theft Auto VI",
      headline: "GTA 6 Needs 210 GB on PS5",
      youtube: { title: "GTA 6 Needs 210 GB on PS5" },
    },
    youtubeShortId: "ytShort2",
    tags: ["#gta6", "#gamingnews"],
  });
  assert.equal(tt.strongFandom, true);
  assert.match(tt.caption, /\?/, "TikTok caption must carry a debate question for comments/shares");
});

test("bingeFunnel: plans 3 sharpest cliffhanger Shorts and builds verbal end-screen continuity bridge", () => {
  const cuts = planCliffhangerShorts({
    parentEpisodeId: "ep_long_1",
    parentVideoId: "ytLong999",
    parentTitle: "Why Valve Never Made Half-Life 3",
    chapters: [
      {
        index: 0,
        title: "The Cancelled 2013 Build",
        game: "Half-Life 3",
        startSeconds: 30,
        endSeconds: 120,
        text: "Valve cancelled a playable Half-Life 3 prototype in 2013 after 2 years of secret development. Why did they walk away?",
      },
      {
        index: 1,
        title: "Source 2 Engine Bottleneck",
        game: "Half-Life 3",
        startSeconds: 120,
        endSeconds: 210,
        text: "Source 2 broke half the physics scripts and cost millions in delays.",
      },
      {
        index: 2,
        title: "Credits",
        game: "Half-Life 3",
        startSeconds: 210,
        endSeconds: 220, // too short (<18s)
        text: "Thanks for watching.",
      },
    ],
    maxShorts: 3,
  });

  assert.equal(cuts.length, 2);
  assert.equal(cuts[0]!.parentVideoId, "ytLong999");
  assert.ok(cuts[0]!.durationSeconds >= 18 && cuts[0]!.durationSeconds <= 28);
  assert.match(cuts[0]!.cliffhangerCta, /linked below/i);

  const bridge = buildEndScreenBridge({
    currentGame: "Half-Life 3",
    nextDoc: { videoId: "ytNext42", title: "How Portal Changed Puzzle Games Forever", game: "Portal" },
  });
  assert.ok(bridge);
  assert.equal(bridge!.targetVideoId, "ytNext42");
  assert.match(bridge!.spokenLine, /click the video on screen right now/i);
});

test("warRoom: activates tentpole priority policy and auto-expires cleanly after untilIso", () => {
  const now = new Date("2026-12-10T20:00:00Z");
  const cfg = parseWarRoomEnv({
    WAR_ROOM: "true",
    WAR_ROOM_EVENT: "The Game Awards 2026",
    WAR_ROOM_GAMES: "GTA VI;Half-Life 3;Elden Ring",
    WAR_ROOM_START: "2026-12-10T19:30:00Z",
    WAR_ROOM_UNTIL: "2026-12-11T06:00:00Z",
  });
  const active = evaluateWarRoom(cfg, now);
  assert.equal(active.active, true);
  assert.equal(active.breakingPerDay, 6);
  assert.equal(active.minUploadGapMinutes, 20);
  assert.equal(active.pauseExperiments, true);
  assert.equal(active.synthesisSlotAt, "2026-12-10T23:30:00.000Z");
  assert.equal(matchesWarRoomTopic(active, "Half-Life 3 trailer shock reveal"), true);
  assert.equal(matchesWarRoomTopic(active, "Cozy Farming Sim patch"), false);

  // Auto-expires once untilIso passes
  const after = evaluateWarRoom(cfg, new Date("2026-12-11T06:01:00Z"));
  assert.equal(after.active, false);
  assert.equal(after.expired, true);
});

test("multilang: gates dubbing by breakout threshold, checks timing lock and writes manifest", async () => {
  assert.equal(checkDubEligibility({ runtime: "short", views: 1200 }).eligible, false);
  const ok = checkDubEligibility({
    runtime: "short",
    views: 12_000,
    avgViewedPercent: 82,
    alreadyDubbed: ["es"],
  });
  assert.equal(ok.eligible, true);
  assert.deepEqual(ok.missingLanguages, ["pt-BR", "de", "fr"]);
  assert.equal(fitsTimingBudget(100, 108, "es"), true);
  assert.equal(fitsTimingBudget(100, 180, "es"), false);

  const dir = await tmpDir();
  const dub = await prepareDubPackage({
    llm: {
      async structured<S extends z.ZodType>() {
        return {
          title: "Por que a Sony perdeu Crash Bandicoot",
          description: "Resumo completo. Narrado com voz de IA.",
          narration: "A Sony vendeu seis milhões de cópias de Crash Bandicoot mas perdeu os direitos.",
        } as z.infer<S>;
      },
    },
    episodeDir: dir,
    language: "pt-BR",
    title: "Why Sony Lost Crash Bandicoot",
    description: "Full story. Narrated with an AI voice.",
    narration: "Sony sold six million copies of Crash Bandicoot yet lost the rights forever.",
    durationSeconds: 6,
  });
  assert.equal(dub.withinDurationBudget, true);
  const manifest = JSON.parse(
    await fs.readFile(path.join(dir, "dubs", "pt-BR", "manifest.json"), "utf8"),
  );
  assert.equal(manifest.language, "pt-BR");
  await fs.rm(dir, { recursive: true, force: true });
});

test("testedLive: requires confident HUD measurements + VOD span and builds structured myth brief", () => {
  const rejected = buildTestedLiveBrief({
    game: "Grand Theft Auto VI",
    question: "Can you outrun a 5-star helicopter on a bicycle?",
    vodId: "vod_123",
    clipStartSeconds: 100,
    clipEndSeconds: 140,
    verdict: "BUSTED",
    measurements: [{ metric: "Wanted stars", value: "5", confidence: 0.35, vodSeconds: 112 }],
  });
  assert.equal(rejected.valid, false);

  const valid = buildTestedLiveBrief({
    game: "Grand Theft Auto VI",
    question: "Can you survive 5 stars on foot for 10 minutes?",
    askedBy: "@vicegamer",
    vodId: "vod_999",
    clipStartSeconds: 420,
    clipEndSeconds: 480,
    verdict: "BUSTED",
    measurements: [
      { metric: "Wanted stars", value: "5 stars", confidence: 0.94, vodSeconds: 425 },
      { metric: "Survival time", value: "3m 42s", confidence: 0.98, vodSeconds: 478 },
    ],
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.thumbText, "MYTH BUSTED");
  assert.equal(valid.verifiedMetrics.length, 2);
  assert.match(valid.openingHook, /@vicegamer asked:/);
});

test("northStar: computes real 5-KPI YPP trajectory scorecard from Postgres/PGlite", async () => {
  const db = await testDb();
  const now = new Date("2026-11-30T16:00:00Z");
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, created_at, publish_at, youtube_video_id)
     VALUES
       ('l1', 'h_l1', 'published', '{}'::jsonb, 'longform', $1, $1, 'yt_l1'),
       ('l2', 'h_l2', 'published', '{}'::jsonb, 'longform', $1, $1, 'yt_l2'),
       ('s1', 'h_s1', 'published', '{}'::jsonb, 'news', $1, $1, 'yt_s1'),
       ('s2', 'h_s2', 'published', '{}'::jsonb, 'why', $1, $1, 'yt_s2'),
       ('f1', 'h_f1', 'failed', '{}'::jsonb, 'news', $1, NULL, NULL)`,
    [now],
  );
  await db.query(
    `INSERT INTO video_metrics (episode_id, label, views, likes, comments, raw, captured_at)
     VALUES
       ('l1', '72h', 12000, 500, 80, '{"averageViewDuration":480,"averageViewPercentage":52}'::jsonb, $1),
       ('s1', '72h', 800, 40, 5, '{"averageViewDuration":28,"averageViewPercentage":108}'::jsonb, $1),
       ('s2', '72h', 600, 30, 4, '{"averageViewDuration":25,"averageViewPercentage":96}'::jsonb, $1)`,
    [now],
  );

  const card = await computeNorthStarScorecard(db, {
    now,
    yppDeadline: "2027-01-31",
    knownWatchHours365d: 1800,
  });
  assert.equal(card.kpis.longPublished7d, 2);
  assert.equal(card.kpis.shortsPublished7d, 2);
  assert.equal(card.kpis.failed7d, 1);
  assert.equal(card.kpis.failureRatePercent, 20);
  assert.equal(card.kpis.shortsMedianViews7d, 700);
  assert.equal(card.kpis.shortsOver100AvdShare, 0.5);
  assert.ok(card.kpis.watchHours28d > 1500);
  assert.ok(card.kpis.projectedWatchHoursByDeadline > 4000);
  await db.close();
});
