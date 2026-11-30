import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { testDb, tmpDir } from "./helpers.ts";
import {
  isCodexUsageLimit,
  ProviderCircuitBreaker,
  QuotaGovernor,
  QuotaShedError,
  siteBudgetTier,
} from "../src/editorial/governor.ts";
import { createCodexLlm } from "../src/editorial/codex.ts";
import { createLocalLlm, stripThinking } from "../src/editorial/localLlm.ts";
import { usageCost } from "../src/editorial/llm.ts";
import { repairPlanShots, runPreRenderGate } from "../src/qa/preRenderGate.ts";
import type { LongPlan } from "../src/render/longplan.ts";
import { buildPlan } from "../src/render/plan.ts";
import {
  applyRetentionBoost,
  auditShortRetention,
} from "../src/render/retentionBoost.ts";
import type { Segment } from "../src/render/timeline.ts";
import { evaluateExperimentConcurrency } from "../src/experiments/guard.ts";
import { JobScheduler } from "../src/scheduler.ts";
import {
  checkZeroViewCircuit,
  evaluateTikTokGuard,
  evaluateZeroViewGuard,
} from "../src/social/roiGuard.ts";
import { logEvent } from "../src/episodes.ts";

const AnswerSchema = z.object({ ok: z.boolean(), label: z.string() });

test("governor: classifies core, standard and experimental sites accurately", () => {
  assert.equal(siteBudgetTier("editorial.news"), "core");
  assert.equal(siteBudgetTier("doc.chapter"), "core");
  assert.equal(siteBudgetTier("factcheck"), "core");
  assert.equal(siteBudgetTier("pipeline"), "core");
  assert.equal(siteBudgetTier("room.critic"), "experimental");
  assert.equal(siteBudgetTier("desk.rewrite"), "experimental");
  assert.equal(siteBudgetTier("clarity.judge"), "experimental");
  assert.equal(siteBudgetTier("releasegate"), "standard");
});

test("governor: Codex circuit breaker prevents retry storms and routes to local emergency fallback", async () => {
  let codexCalls = 0;
  let claudeCalls = 0;
  let emergencyCalls = 0;

  const claudeStub = {
    async structured() {
      claudeCalls++;
      throw new Error("credit balance exhausted: usage limit reached");
    },
  };
  const emergencyStub = {
    async structured<S extends z.ZodType>() {
      emergencyCalls++;
      return { ok: true, label: "local-rescue" } as z.infer<S>;
    },
  };

  const breaker = new ProviderCircuitBreaker("codex", { baseHoldMs: 60_000 });
  const llm = createCodexLlm(claudeStub, {
    enabled: true,
    sites: ["releasegate"],
    vision: true,
    codexBreaker: breaker,
    emergencyFallback: emergencyStub,
    run: async () => {
      codexCalls++;
      throw new Error(
        "codex runner exit 1: RuntimeError: codex exec failed (exit 1): ERROR: You've hit your usage limit. Visit https://chatgpt.com/settings/usage",
      );
    },
  });

  // First call: tries Codex (trips breaker), tries Claude (trips claudeOut), falls back to emergency!
  const first = await llm.structured({
    system: "test",
    content: "score frame",
    schema: AnswerSchema,
    site: "releasegate",
  });
  assert.deepEqual(first, { ok: true, label: "local-rescue" });
  assert.equal(codexCalls, 1);
  assert.equal(claudeCalls, 1);
  assert.equal(emergencyCalls, 1);
  assert.equal(breaker.isOpen(), true);

  // Second call: Codex breaker is OPEN and Claude is out -> ZERO spawns of Codex or Claude!
  const second = await llm.structured({
    system: "test",
    content: "score frame 2",
    schema: AnswerSchema,
    site: "releasegate",
  });
  assert.deepEqual(second, { ok: true, label: "local-rescue" });
  assert.equal(codexCalls, 1, "must not spawn Codex again while circuit is open");
  assert.equal(claudeCalls, 1, "must not call Claude again while held");
  assert.equal(emergencyCalls, 2);
});

test("governor: sheds experimental sites at 75% weekly quota while protecting core sites", async () => {
  const gov = new QuotaGovernor({
    shedExperimentalAt: 75,
    shedStandardAt: 92,
    week: async () => ({ weekly: 82 }),
  });

  const expVerdict = await gov.allowSite("room.write");
  assert.equal(expVerdict.allow, false);
  assert.equal(expVerdict.tier, "experimental");

  const coreVerdict = await gov.allowSite("editorial.news");
  assert.equal(coreVerdict.allow, true);
  assert.equal(coreVerdict.tier, "core");

  const llm = createCodexLlm(
    {
      async structured<S extends z.ZodType>() {
        return { ok: true, label: "core-ok" } as z.infer<S>;
      },
    },
    { enabled: true, sites: [], governor: gov },
  );

  await assert.rejects(
    () =>
      llm.structured({
        system: "room",
        content: "draft",
        schema: AnswerSchema,
        site: "room.write",
      }),
    (err: unknown) => err instanceof QuotaShedError,
  );

  const coreOut = await llm.structured({
    system: "news",
    content: "draft",
    schema: AnswerSchema,
    site: "editorial.news",
  });
  assert.equal(coreOut.label, "core-ok");
  assert.equal(gov.snapshot().shedCounts["room.write"], 2);
});

test("governor: recognises Codex rate limit phrasing", () => {
  assert.equal(isCodexUsageLimit(new Error("rate_limit_reached, 100% of the week")), true);
  assert.equal(isCodexUsageLimit(new Error("ERROR: You’ve hit your usage limit")), true);
  assert.equal(isCodexUsageLimit(new Error("socket hang up")), false);
});

test("localLlm: parses structured JSON with think-block stripping, enforces allowlist and costs $0", async () => {
  assert.equal(
    stripThinking('<think>reasoning here</think>{"ok":true,"label":"clean"}'),
    '{"ok":true,"label":"clean"}',
  );
  assert.equal(
    usageCost({
      model: "local:qwen3-vl:8b",
      provider: "local",
      in: 100_000,
      out: 50_000,
      cacheRead: 0,
      cacheWrite: 0,
    }),
    0,
  );

  let seenImages = 0;
  const local = createLocalLlm({
    baseUrl: "http://127.0.0.1:11434",
    allowedSites: ["releasegate"],
    fetchFn: (async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      seenImages = body.messages?.[1]?.images?.length ?? 0;
      return new Response(
        JSON.stringify({
          message: {
            content: '<think>checking frame</think>{"ok":true,"label":"verified"}',
          },
          prompt_eval_count: 200,
          eval_count: 20,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });

  const out = await local.structured({
    system: "check frame",
    content: [
      { type: "text", text: "frame 1" },
      {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: "AAAA" },
      },
    ],
    schema: AnswerSchema,
    site: "releasegate",
  });
  assert.deepEqual(out, { ok: true, label: "verified" });
  assert.equal(seenImages, 1);

  await assert.rejects(
    () =>
      local.structured({
        system: "write doc",
        content: "chapter",
        schema: AnswerSchema,
        site: "doc.chapter",
      }),
    /not in allowed local fallback sites/,
  );

  // Automatic stride-downsampling when a local server returns HTTP 400 context-size overflow
  const seenCounts: number[] = [];
  const capLocal = createLocalLlm({
    baseUrl: "http://127.0.0.1:11434",
    allowedSites: ["gameplay"],
    fetchFn: (async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const count = body.messages?.[1]?.images?.length ?? 0;
      seenCounts.push(count);
      if (count > 4) {
        return new Response(
          JSON.stringify({
            error: "request (9949 tokens) exceeds the available context size (8192 tokens), try increasing it",
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ message: { content: '{"ok":true,"label":"downsampled"}' } }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch,
  });
  const eightFrames = [
    { type: "text" as const, text: "review gameplay" },
    ...Array.from({ length: 8 }, (_, i) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: "image/jpeg" as const, data: `IMG${i}` },
    })),
  ];
  const downsampled = await capLocal.structured({
    system: "review gameplay",
    content: eightFrames,
    schema: AnswerSchema,
    site: "gameplay",
  });
  assert.deepEqual(downsampled, { ok: true, label: "downsampled" });
  assert.deepEqual(seenCounts, [8, 4]);
});

test("preRenderGate: scores planned source shots and swaps score 0/1 shots before rendering", async () => {
  const dir = await tmpDir();
  const fakeImg = path.join(dir, "frame.jpg");
  await fs.writeFile(fakeImg, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

  const plan: LongPlan = {
    version: 1,
    fps: 30,
    totalFrames: 360,
    tailFrames: 0,
    shots: [
      { start: 0, end: 180, segment: 0, media: { type: "clip", index: 0, entry: 0 }, move: "pushIn" },
      { start: 180, end: 360, segment: 0, media: { type: "image", index: 0, entry: 0 }, move: "driftDown" },
    ],
  };

  const words = [
    { text: "Half-Life", start: 0.5, end: 1.5 },
    { text: "Portal", start: 7.0, end: 8.5 },
  ];

  const llm = {
    async structured<S extends z.ZodType>() {
      return {
        frames: [
          { frame: 1, score: 3, reason: "exact Half-Life gameplay" },
          { frame: 2, score: 0, reason: "wrong game screenshot" },
        ],
      } as z.infer<S>;
    },
  };

  const res = await runPreRenderGate({
    plan,
    words,
    windows: [{ entry: 0, segment: 0, moment: 0, start: 0, end: 12, at: 0 }],
    chapters: [{ game: "Half-Life 2", year: 2004 }],
    pool: {
      episodeDir: dir,
      clips: [
        { file: "c0.mp4", entry: 0, durationSeconds: 10 },
        { file: "c1.mp4", entry: 0, durationSeconds: 10 },
      ],
      images: [
        { file: "i0.jpg", entry: 0 },
        { file: "i1.jpg", entry: 0 },
      ],
    },
    llm,
    headline: "Ranking Half-Life",
    game: "Half-Life 2",
    extractFrame: async () => fakeImg,
  });

  assert.equal(res.swaps.length, 1);
  assert.equal(res.swaps[0]!.shotIndex, 1);
  assert.deepEqual(res.swaps[0]!.to, { type: "clip", index: 1, entry: 0 });
  assert.deepEqual(res.plan.shots[1]!.media, { type: "clip", index: 1, entry: 0 });
  assert.equal(res.unresolvedBadShots, 0);
  assert.equal(res.readyToRender, true);

  // Direct unit check on repairPlanShots chapter isolation
  const isolated = repairPlanShots(
    plan,
    [{ index: 1, start: 6, end: 12, seconds: 6, frame: 270, words: "Portal", chapter: "", score: 0, reason: "wrong" }],
    {
      clips: [{ file: "c0.mp4", entry: 0 }, { file: "other_chapter.mp4", entry: 1 }],
      images: [{ file: "i0.jpg", entry: 0 }, { file: "i1_same.jpg", entry: 0 }],
    },
  );
  assert.deepEqual(isolated.swaps[0]!.to, { type: "image", index: 1, entry: 0 });
  await fs.rm(dir, { recursive: true, force: true });
});

test("retentionBoost: replaces static take holds (>3s) and reduces still-picture drop-off risk", () => {
  const segments: Segment[] = [
    { kind: "hook", text: "GTA 6 size leaks", start: 0, end: 3.5 },
    { kind: "beat", text: "It could need 210 GB on PS5", start: 3.5, end: 12 },
    { kind: "take", text: "That means deleting two big games just to install it on day one", start: 12, end: 19 },
    { kind: "loop", text: "Which game goes first?", start: 19, end: 22 },
  ];
  const words = segments.flatMap((s) => {
    const ws = s.text.split(" ");
    const step = (s.end - s.start) / ws.length;
    return ws.map((text, i) => ({
      text,
      start: s.start + i * step,
      end: s.start + (i + 1) * step,
    }));
  });
  const clips = [
    { durationSeconds: 8, motion: 0.8 },
    { durationSeconds: 9, motion: 0.7 },
  ];
  const images = [
    { kind: "hero", aspect: 16 / 9 },
    { kind: "screenshot", aspect: 16 / 9 },
  ];

  const basePlan = buildPlan({
    segments,
    words,
    durationSeconds: 23,
    images,
    clips,
    storyType: "news",
    isRumour: false,
    attribution: "Official",
    variant: 0,
  });

  // Simulate a static 7s take shot + long still beat (common pre-boost pattern)
  const heavyStillPlan = {
    ...basePlan,
    shots: [
      { start: 0, end: 105, segment: 0, media: { type: "clip" as const, index: 0 }, move: "pushIn" as const, framed: false, luma: 120 },
      { start: 105, end: 360, segment: 1, media: { type: "image" as const, index: 0 }, move: "driftDown" as const, framed: false, luma: 120 },
      { start: 360, end: 570, segment: 2, media: { type: "image" as const, index: 1 }, move: "driftDown" as const, framed: false, luma: 120 },
      { start: 570, end: 660, segment: 3, media: { type: "image" as const, index: 0 }, move: "driftDown" as const, framed: false, luma: 120 },
    ],
  };

  const before = auditShortRetention(heavyStillPlan, segments);
  assert.equal(before.riskLevel, "high");
  assert.ok(before.takeStillSeconds >= 6.5);

  const boosted = applyRetentionBoost(heavyStillPlan, segments, clips, images);
  assert.ok(boosted.edits >= 2);
  assert.ok(
    boosted.after.stillShare < boosted.before.stillShare,
    `expected stillShare to drop (${boosted.before.stillShare} -> ${boosted.after.stillShare})`,
  );
  assert.ok(
    boosted.after.takeStillSeconds < boosted.before.takeStillSeconds,
    `expected takeStillSeconds to drop (${boosted.before.takeStillSeconds} -> ${boosted.after.takeStillSeconds})`,
  );
});

test("experimentGuard: flags starvation and enforces concurrency cap per scope", () => {
  const crowdedEnv = {
    STORY_PREMISE_GATE_SHARE: "0.5",
    SHORT_PARALLAX_SHARE: "0.5",
    SCRIPT_ROOM: "on",
    SCRIPT_ROOM_SHARE: "0.5",
    SCRIPT_DESK: "check",
    SCRIPT_DESK_SHARE: "0.5",
    FRAME_FOCUS: "check",
    FRAME_FOCUS_SHARE: "0.5",
    SHORT_LAYOUTS: "on",
    SHORT_LAYOUTS_SHARE: "0.5",
    WHY_LENGTH_AB: "true",
    FUNNEL_TEST: "true",
    FUNNEL_SHARE: "0.5",
    WEEKLY_EXPLAINED_TEST: "true",
  };

  const report = evaluateExperimentConcurrency(crowdedEnv, {
    maxPerScope: 2,
    weeklyShorts: 30,
  });
  assert.equal(report.starved, true);
  assert.deepEqual(report.kept, [
    "story_premise_gate",
    "short_parallax",
    "funnel_test",
    "weekly_explained_test",
  ]);
  assert.equal(report.pausedForFocus.length, 5);
});

test("JobScheduler: prevents overlap, sheds experimental jobs under quota pressure, tracks stats", async () => {
  const gov = new QuotaGovernor({ shedExperimentalAt: 75 });
  const sched = new JobScheduler({ governor: gov });

  let expRuns = 0;
  let coreRuns = 0;
  let releaseBlocker!: () => void;
  const blocker = new Promise<void>((r) => (releaseBlocker = r));

  sched.register({
    name: "core-tick",
    intervalMs: 60_000,
    initialDelayMs: 60_000,
    tier: "core",
    run: async () => {
      coreRuns++;
      await blocker;
    },
  });
  sched.register({
    name: "exp-panel",
    intervalMs: 60_000,
    initialDelayMs: 60_000,
    tier: "experimental",
    run: () => {
      expRuns++;
    },
  });

  // Trigger overlap on core-tick
  const firstRun = sched.runNow("core-tick");
  const overlapped = await sched.runNow("core-tick");
  assert.equal(overlapped, false);
  releaseBlocker();
  await firstRun;

  // Trip weekly usage to 85%: experimental job should shed, core stays eligible
  gov.observeWeekly(85);
  const shedResult = await sched.runNow("exp-panel");
  assert.equal(shedResult, false);
  assert.equal(expRuns, 0);

  const snap = sched.snapshot();
  const coreSnap = snap.find((j) => j.name === "core-tick")!;
  const expSnap = snap.find((j) => j.name === "exp-panel")!;
  assert.equal(coreSnap.runs, 1);
  assert.equal(coreSnap.skipsOverlap, 1);
  assert.equal(expSnap.skipsShed, 1);
  assert.equal(coreRuns, 1);

  sched.stopAll();
});

test("roiGuard: enforces TikTok 4/day + 3h spacing and zero-view platform weekly probe circuit", async () => {
  // TikTok anti-throttle checks
  assert.equal(
    evaluateTikTokGuard({ postsLast24h: 4, minutesSinceLastPost: 200 }).allow,
    false,
  );
  assert.equal(
    evaluateTikTokGuard({ postsLast24h: 2, minutesSinceLastPost: 45 }).allow,
    false,
  );
  assert.equal(
    evaluateTikTokGuard({ postsLast24h: 2, minutesSinceLastPost: 190 }).allow,
    true,
  );

  // Zero-view pure logic
  assert.equal(
    evaluateZeroViewGuard({
      platform: "facebook",
      posts28d: 77,
      views28d: 0,
      daysSinceLastPost: 2,
    }).allow,
    false,
  );
  assert.equal(
    evaluateZeroViewGuard({
      platform: "facebook",
      posts28d: 77,
      views28d: 0,
      daysSinceLastPost: 8,
    }).allow,
    true,
  );

  // End-to-end DB check on PGlite
  const db = await testDb();
  try {
    const now = new Date("2026-11-30T15:00:00Z");
    for (let i = 0; i < 22; i++) {
      await db.query(
        `INSERT INTO events (episode_id, kind, detail, created_at) VALUES ($1, 'crosspost', $2::jsonb, $3)`,
        [
          `ep_${i}`,
          JSON.stringify({ platform: "facebook" }),
          new Date(now.getTime() - (i + 1) * 86_400_000),
        ],
      );
    }
    const blocked = await checkZeroViewCircuit(db, "facebook", now);
    assert.equal(blocked.allow, false);
    assert.match(blocked.reason ?? "", /zero-view circuit open/);

    // As soon as real views arrive, circuit automatically recovers
    await db.query(
      `INSERT INTO social_metrics (episode_id, platform, post_id, label, views, captured_at)
       VALUES ('ep_0', 'facebook', 'fb_1', '72h', 120, $1)`,
      [now],
    );
    const recovered = await checkZeroViewCircuit(db, "facebook", now);
    assert.equal(recovered.allow, true);
  } finally {
    await db.close();
  }
});

test("migration 009: frontier performance indexes exist on events, episodes and seen_stories", async () => {
  const db = await testDb();
  try {
    const rows = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const names = new Set(rows.map((r) => r.indexname));
    for (const expected of [
      "events_episode_kind_created_idx",
      "events_kind_created_idx",
      "episodes_slot_at_idx",
      "episodes_publish_at_idx",
      "episodes_lane_status_created_idx",
      "seen_stories_seen_at_idx",
    ]) {
      assert.ok(names.has(expected), `missing index ${expected}`);
    }
    await logEvent(db, "ep_idx", "graphics_prepass", { ok: true });
    const hits = await db.query<{ kind: string }>(
      `SELECT kind FROM events WHERE episode_id = 'ep_idx' AND kind = 'graphics_prepass' ORDER BY created_at DESC LIMIT 1`,
    );
    assert.equal(hits.length, 1);
  } finally {
    await db.close();
  }
});
