import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { computeWeeklyPace } from "../src/editorial/quotaPacer.ts";
import { createLocalFirstRouter } from "../src/editorial/localFirstRouter.ts";
import { createLocalLlm } from "../src/editorial/localLlm.ts";
import { ProviderCircuitBreaker, QuotaGovernor } from "../src/editorial/governor.ts";
import {
  cosineSimilarity,
  deduplicateBySemantics,
  embedTexts,
} from "../src/lib/localEmbeddings.ts";
import { cleanGameLabel, craftRescueTitle } from "../src/packaging/rescueLoop.ts";
import { buildDubPack } from "../src/voice/dubPipeline.ts";
import { tmpDir } from "./helpers.ts";

const OutSchema = z.object({ ok: z.boolean(), source: z.string() });

test("wave4: WeeklyQuotaPacer computes surplus, on_pace, and hot weekly curves accurately", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  // Reset in 84h -> exactly 50% of the 168h week elapsed; cap 80% -> target 40%
  const resetAt = new Date(now.getTime() + 84 * 3_600_000).toISOString();

  const surplus = computeWeeklyPace({
    reading: { weekly: 20, resets_at: resetAt },
    capPercent: 80,
    now,
  });
  assert.equal(surplus.elapsedWeekPercent, 50);
  assert.equal(surplus.claudeTargetPercent, 40);
  assert.equal(surplus.mode, "surplus");

  const onPace = computeWeeklyPace({
    reading: { weekly: 42, resets_at: resetAt },
    capPercent: 80,
    now,
  });
  assert.equal(onPace.mode, "on_pace");

  const hot = computeWeeklyPace({
    reading: { weekly: 58, resets_at: resetAt },
    capPercent: 80,
    now,
  });
  assert.equal(hot.mode, "hot");

  const codexTripped = computeWeeklyPace({
    reading: { weekly: 20, resets_at: resetAt },
    capPercent: 80,
    codexCircuitOpen: true,
    now,
  });
  assert.equal(codexTripped.mode, "hot");
});

test("wave4: LocalFirstRouter routes mechanical sites to 4090, keeps creative on Claude, respects GPU guard & hot overflow", async () => {
  let cloudCalls = 0;
  let precisionCalls = 0;
  let fastCalls = 0;
  let gpuGuarded = false;
  let weeklyPct = 35; // on_pace at 50% week

  const now = Date.now();
  const resetAt = new Date(now + 84 * 3_600_000).toISOString();

  const cloudStub = {
    async structured<S extends z.ZodType>() {
      cloudCalls++;
      return { ok: true, source: "cloud" } as z.infer<S>;
    },
  };
  const precisionStub = {
    async structured<S extends z.ZodType>() {
      precisionCalls++;
      return { ok: true, source: "4090-precision" } as z.infer<S>;
    },
  };
  const fastStub = {
    async structured<S extends z.ZodType>() {
      fastCalls++;
      return { ok: true, source: "4090-fast" } as z.infer<S>;
    },
  };

  const gov = new QuotaGovernor();
  const router = createLocalFirstRouter(cloudStub, {
    enabled: true,
    guardUrl: "http://10.77.0.1:8793/vision-guard",
    governor: gov,
    capPercent: 80,
    week: async () => ({ weekly: weeklyPct, resets_at: resetAt }),
    precisionLlm: precisionStub,
    fastLlm: fastStub,
    fetchFn: (async () =>
      new Response(JSON.stringify({ guard: gpuGuarded, stale: false }), {
        status: 200,
      })) as typeof fetch,
  });

  // 1. Creative script -> ALWAYS stays on Claude/cloud
  const creative = await router.llm.structured({
    system: "write",
    content: "script",
    schema: OutSchema,
    site: "doc.chapter",
  });
  assert.equal(creative.source, "cloud");
  assert.equal(cloudCalls, 1);

  // 2. Permanent mechanical site -> routes directly to 4090 precision (qwen3.6:27b)
  const shots = await router.llm.structured({
    system: "map shots",
    content: "beats",
    schema: OutSchema,
    site: "dub.translate",
  });
  assert.equal(shots.source, "4090-precision");
  assert.equal(precisionCalls, 1);

  // 3. Fast bulk vision site with image -> routes to 4090 fast (qwen3-vl:8b)
  const sm = await router.llm.structured({
    system: "match",
    content: [
      { type: "text", text: "frame" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AA==" } },
    ],
    schema: OutSchema,
    site: "scenematch",
  });
  assert.equal(sm.source, "4090-fast");
  assert.equal(fastCalls, 1);

  // 4. Elastic site when on_pace -> stays on Codex/Claude so weekly allowance is used!
  const rgOnPace = await router.llm.structured({
    system: "check",
    content: "verify",
    schema: OutSchema,
    site: "gameplay",
  });
  assert.equal(rgOnPace.source, "cloud");

  // What to make, what is shown for a line and the fact checks never go to the 9B, hot or not (3 Dec 2026).
  const was = precisionCalls;
  for (const site of ["selection", "longform.topic", "longform.shots", "doc.shots", "quote.short", "factcheck.ranking", "vision", "releasegate"])
    await router.llm.structured({ system: "s", content: "c", schema: OutSchema, site });
  assert.equal(precisionCalls, was);

  // 5. Same elastic site when Codex circuit trips ("hot") -> auto-offloads to 4090!
  gov.codex.trip("usage limit");
  const rgHot = await router.llm.structured({
    system: "check",
    content: "verify",
    schema: OutSchema,
    site: "gameplay",
  });
  assert.equal(rgHot.source, "4090-precision");

  // 6. GPU guard active (gaming on 4090) -> yields cleanly back to cloud!
  gpuGuarded = true;
  const routerGuarded = createLocalFirstRouter(cloudStub, {
    enabled: true,
    guardUrl: "http://10.77.0.1:8793/vision-guard",
    precisionLlm: precisionStub,
    fastLlm: fastStub,
    fetchFn: (async () =>
      new Response(JSON.stringify({ guard: true, stale: false }), { status: 200 })) as typeof fetch,
  });
  const yielded = await routerGuarded.llm.structured({
    system: "map",
    content: "beats",
    schema: OutSchema,
    site: "dub.translate",
  });
  assert.equal(yielded.source, "cloud");
  assert.equal(routerGuarded.snapshot().gpuGuardYields, 1);

  // 7. Local failure -> silent fallback to cloud (zero episode failure)
  const routerFallback = createLocalFirstRouter(cloudStub, {
    enabled: true,
    precisionLlm: {
      async structured() {
        throw new Error("ECONNREFUSED");
      },
    },
    fastLlm: fastStub,
  });
  const rescued = await routerFallback.llm.structured({
    system: "map",
    content: "beats",
    schema: OutSchema,
    site: "dub.translate",
  });
  assert.equal(rescued.source, "cloud");
  assert.equal(routerFallback.snapshot().localFirstFallbacks, 1);

  // 8. Two timeouts in a row rest the local calls: the third goes straight to the cloud.
  let tries = 0;
  const routerBusy = createLocalFirstRouter(cloudStub, {
    enabled: true,
    precisionLlm: {
      async structured() {
        tries++;
        throw new Error("This operation was aborted");
      },
    },
    fastLlm: fastStub,
  });
  for (let i = 0; i < 4; i++)
    await routerBusy.llm.structured({ system: "s", content: "c", schema: OutSchema, site: "dub.translate" });
  assert.equal(tries, 2);
  assert.ok(new ProviderCircuitBreaker("codex"));
});

test("wave4: localEmbeddings computes semantic dedupe via Ollama and falls back lexically offline", async () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-6);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);

  const vecs = await embedTexts(["a", "b"], {
    fetchFn: (async () =>
      new Response(JSON.stringify({ embeddings: [[1, 0], [0.99, 0.05]] }), {
        status: 200,
      })) as typeof fetch,
  });
  assert.equal(vecs.length, 2);

  const sem = await deduplicateBySemantics(
    [
      { id: 1, text: "GTA 6 Vice City map size leaked" },
      { id: 2, text: "Nintendo Switch 2 battery life test" },
    ],
    ["Grand Theft Auto VI map dimensions revealed"],
    {
      threshold: 0.9,
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            embeddings: [
              [1, 0, 0], // existing
              [0.98, 0.1, 0], // semantic dup of existing
              [0, 1, 0], // distinct
            ],
          }),
          { status: 200 },
        )) as typeof fetch,
    },
  );
  assert.equal(sem.mode, "embeddings");
  assert.equal(sem.kept.length, 1);
  assert.equal(sem.kept[0]!.id, 2);
  assert.equal(sem.dropped.length, 1);

  // Offline lexical fallback
  const lex = await deduplicateBySemantics(
    [
      { id: 1, text: "GTA 6 map size test live" },
      { id: 2, text: "Elden Ring boss secret" },
    ],
    ["GTA 6 map size test"],
    {
      fetchFn: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    },
  );
  assert.equal(lex.mode, "lexical_fallback");
  assert.equal(lex.kept.length, 1);
  assert.equal(lex.kept[0]!.id, 2);
});

test("wave4: cleanGameLabel strips long brief notes from game_title for crisp rescue titles", () => {
  assert.equal(
    cleanGameLabel("Metal Gear; nine original Kojima-directed campaigns; target 225 spoken words"),
    "Metal Gear",
  );
  const res = craftRescueTitle(
    "Metal Gear Ranked: Ground Zeroes Beats Snake Eater",
    "Metal Gear; nine original Kojima-directed campaigns; target 225 spoken words",
  );
  assert.ok(!res.title.includes(";"));
  assert.ok(res.title.includes("Metal Gear"));
});

test("wave4b: buildDubPack synthesises ES/PT-BR dubs on local GPU VoxCPM 2 at $0 ElevenLabs chars", async () => {
  const dir = await tmpDir();
  let calledUrl = "";
  const pack = await buildDubPack({
    dataDir: dir,
    episodeId: "ep_local_dub",
    youtubeVideoId: "ytDub999",
    language: "es",
    cues: [
      {
        index: 0,
        startSec: 0,
        endSec: 6,
        translatedText: "Rockstar escondio una isla secreta en Vice City.",
      },
    ],
    remainingElevenLabsChars: 0, // Zero ElevenLabs balance -> local GPU still succeeds at $0!
    localTtsUrl: "http://10.77.0.1:8766",
    localVoiceId: "OJ8Q3U8s4XUozYoCc8n7",
    synthesise: true,
    fetchFn: (async (url) => {
      calledUrl = String(url);
      return new Response(
        JSON.stringify({
          audio_base64: Buffer.from("FAKE_VOXCPM_MP3_STREAM_BYTES").toString("base64"),
        }),
        { status: 200 },
      );
    }) as typeof fetch,
  });
  assert.equal(pack.status, "synthesised");
  assert.equal(pack.provider, "local_gpu_voxcpm");
  assert.match(calledUrl, /10\.77\.0\.1:8766\/v1\/text-to-speech\/OJ8Q3U8s4XUozYoCc8n7\/with-timestamps/);
});

test("wave5: northStar reports public live stream archives from data/relay/archives.json", async () => {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const { testDb } = await import("./helpers.ts");
  const { computeNorthStarScorecard, formatNorthStarDiscord } = await import(
    "../src/analytics/northStar.ts"
  );
  const db = await testDb();
  const dataDir = await tmpDir();
  await fs.mkdir(path.join(dataDir, "relay"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "relay", "archives.json"),
    JSON.stringify([
      {
        videoId: "live1",
        url: "https://youtu.be/live1",
        title: "GTA 6 Day 1",
        part: 1,
        day: 1,
        game: "GTA 6",
        date: "2026-11-30",
        twitchStreamIds: ["1"],
        startedAt: "2026-11-30T14:00:00Z",
        eraseSong: "pending",
      },
      {
        videoId: "live2",
        url: "https://youtu.be/live2",
        title: "GTA 6 Day 2",
        part: 1,
        day: 2,
        game: "GTA 6",
        date: "2026-11-30",
        twitchStreamIds: ["2"],
        startedAt: "2026-11-30T16:00:00Z",
        eraseSong: "done",
      },
    ]),
  );
  const card = await computeNorthStarScorecard(db, { dataDir });
  assert.equal(card.kpis.publicLiveArchives, 2);
  assert.equal(card.kpis.pendingEraseSongArchives, 1);
  assert.match(formatNorthStarDiscord(card), /2 live replays banking YPP hours/);
});

test("wave4: createLocalLlm honors LOCAL_FALLBACK_SITES=* so longform.plan never stalls on quota outage", async () => {
  const prev = process.env.LOCAL_FALLBACK_SITES;
  try {
    process.env.LOCAL_FALLBACK_SITES = "*";
    const llm = createLocalLlm({
      textModel: "qwen3.5:9b",
      fetchFn: (async () =>
        new Response(
          JSON.stringify({ message: { content: JSON.stringify({ ok: true, source: "local-4090" }) } }),
          { status: 200 },
        )) as typeof fetch,
    });
    const out = await llm.structured({
      system: "plan",
      content: "The Witcher",
      schema: OutSchema,
      site: "longform.plan",
    });
    assert.equal(out.ok, true);
    assert.equal(out.source, "local-4090");
  } finally {
    if (prev === undefined) delete process.env.LOCAL_FALLBACK_SITES;
    else process.env.LOCAL_FALLBACK_SITES = prev;
  }
});
