import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  estimateGateCost,
  gateDecision,
  gateShots,
  gateStats,
  heldNotice,
  releaseGateStep,
  scoreShots,
  shotLine,
  worstShots,
  type GateShot,
  type ScoredShot, shortMismatches, weakShareOf } from "../src/qa/releaseGate.ts";
import { MAX_RECUTS, clipKey, nextSameHour, recutAssets, recutWithout, wrongFiles } from "../src/qa/recut.ts";
import { plateArt } from "../src/render/plateart.ts";
import { coveredMoments } from "../src/assets/fill.ts";
import { reconClip } from "../src/render/fillerplan.ts";
import { pictureKey } from "../src/render/stillcap.ts";
import { createEpisode, getEpisode, transition } from "../src/episodes.ts";
import { clusterItems } from "../src/discovery/cluster.ts";
import type { Llm } from "../src/editorial/llm.ts";
import { item, testConfig, testDb, tmpDir } from "./helpers.ts";

const words = (text: string, from: number, step = 0.5) =>
  text
    .split(" ")
    .map((t, i) => ({
      text: t,
      start: from + i * step,
      end: from + (i + 1) * step,
    }));

test("every shot with narration gets its middle frame, its exact words and its chapter; silent shots are skipped", () => {
  const plan = {
    fps: 30,
    shots: [
      { start: 0, end: 150 }, // 0-5 s: the breather, nobody speaks
      { start: 150, end: 300 }, // 5-10 s
      { start: 300, end: 450 }, // 10-15 s
      { start: 450, end: 600 }, // 15-20 s: tail, nothing said
    ],
  };
  const spoken = [
    ...words("Rockstar North moved to Edinburgh", 5),
    ...words("in two thousand and two", 10),
  ];
  const windows = [
    { entry: 0, segment: 0, moment: 0, start: 5, end: 9, at: 5 },
    { entry: 1, segment: 1, moment: 0, start: 9, end: 14, at: 9 },
  ];
  const shots = gateShots(plan as never, spoken, windows, [
    { game: "Grand Theft Auto III", year: 2001 },
    { game: "Grand Theft Auto: Vice City", year: 2002 },
  ]);
  assert.deepEqual(
    shots.map((s) => [s.index, s.frame, s.chapter]),
    [
      [1, 225, "Grand Theft Auto III (2001)"],
      [2, 375, "Grand Theft Auto: Vice City (2002)"],
    ],
  );
  assert.equal(shots[0]!.words, "Rockstar North moved to Edinburgh");
  assert.equal(shots[1]!.words, "in two thousand and two");
  assert.equal(shots[0]!.seconds, 5);
  assert.match(
    shotLine(1, shots[0]!),
    /^Frame 1: 0:05 to 0:10, chapter "Grand Theft Auto III \(2001\)"\. Narration: "Rockstar North/,
  );
});

test("a long edit reads ordered transcript and scene windows once, retaining boundary words", () => {
  let wordReads = 0;
  let windowReads = 0;
  const shots = Array.from({length: 180}, (_, i) => ({start: i * 30, end: i * 30 + 30}));
  const transcript = shots.map((_, i) => ({
    text: "line" + i,
    start: i + 0.5,
    get end() {wordReads++; return i + 1.1;},
  }));
  const windows = shots.map((_, i) => ({
    entry: i % 2, segment: i, moment: i, at: i, start: i,
    get end() {windowReads++; return i + 1;},
  }));
  const chapters = [{game: "A"}, {game: "B"}];
  const reviewed = gateShots({fps: 30, shots}, transcript, windows, chapters);
  assert.equal(reviewed.length, 180);
  assert.equal(reviewed[137]!.words, "line136 line137");
  assert.equal(reviewed[137]!.chapter, "B");
  assert.equal(reviewed[179]!.moment, 179);
  assert.ok(wordReads < 180 * 12 && windowReads < 180 * 12, JSON.stringify({wordReads, windowReads}));
  const unordered = gateShots(
    {fps:30, shots:[shots[179]!, shots[1]!, shots[4]!]},
    [transcript[179]!, transcript[1]!, transcript[0]!, transcript[4]!],
    [windows[4]!, windows[179]!, windows[1]!], chapters,
  );
  assert.deepEqual(unordered.map(s => [s.words, s.chapter]), [
    ["line179", "B"], ["line1 line0", "B"], ["line4", "A"],
  ]);
});

test("the stats weigh scores by screen time and leave unscored shots out", () => {
  const s = gateStats([
    { seconds: 10, score: 3 },
    { seconds: 10, score: 0 },
    { seconds: 20, score: 2 },
    { seconds: 5 }, // not scored
  ]);
  assert.equal(s.shots, 3);
  assert.equal(s.seconds, 40);
  assert.equal(s.mean, (10 * 3 + 20 * 2) / 40);
  assert.equal(s.zeroShare, 0.25);
  assert.equal(s.threeShare, 0.25);
  assert.deepEqual(gateStats([]), {
    shots: 0,
    seconds: 0,
    mean: 0,
    zeroShare: 0,
    threeShare: 0,
  });
});

test("the gate holds under the mean, over the zero share, or when nothing was scored", () => {
  const limits = { minMean: 2, maxZero: 0.03 };
  assert.deepEqual(
    gateDecision(
      { shots: 100, seconds: 600, mean: 2.4, zeroShare: 0.02, threeShare: 0.5 },
      limits,
    ),
    { pass: true, reasons: [] },
  );
  const low = gateDecision(
    { shots: 100, seconds: 600, mean: 1.9, zeroShare: 0.0, threeShare: 0.3 },
    limits,
  );
  assert.equal(low.pass, false);
  assert.match(low.reasons[0]!, /mean shot score 1.90 of 3 \(needs 2.0\)/);
  const wrong = gateDecision(
    { shots: 100, seconds: 600, mean: 2.5, zeroShare: 0.05, threeShare: 0.6 },
    limits,
  );
  assert.equal(wrong.pass, false);
  assert.match(
    wrong.reasons[0]!,
    /5% of screen time shows the wrong thing \(allowed 3%\)/,
  );
  assert.equal(
    gateDecision(
      { shots: 0, seconds: 0, mean: 0, zeroShare: 0, threeShare: 0 },
      limits,
    ).pass,
    false,
  );
  // Exactly on the line passes.
  assert.equal(
    gateDecision(
      { shots: 10, seconds: 60, mean: 2, zeroShare: 0.03, threeShare: 0 },
      limits,
    ).pass,
    true,
  );
});

const shot = (
  index: number,
  score: number | undefined,
  seconds = 5,
  start = index * 5,
): ScoredShot => ({
  index,
  start,
  end: start + seconds,
  seconds,
  frame: 0,
  words: `words ${index}`,
  chapter: "",
  score,
  reason: `reason ${index}`,
});

test("the worst list is lowest score first, longest first among equals, ten at most, never an unscored shot", () => {
  const shots = [
    shot(0, 3),
    shot(1, 0, 4),
    shot(2, 1),
    shot(3, 0, 9),
    shot(4, undefined),
    shot(5, 2),
    shot(6, 1, 8),
  ];
  assert.deepEqual(
    worstShots(shots).map((s) => s.index),
    [3, 1, 6, 2, 5, 0],
  );
  assert.deepEqual(
    worstShots(shots, 2).map((s) => s.index),
    [3, 1],
  );
  const many = Array.from({ length: 30 }, (_, i) => shot(i, 1));
  assert.equal(worstShots(many).length, 10);
});

test("the cost estimate grows with the shots and stays at cents for a documentary", () => {
  const c = estimateGateCost(400);
  assert.equal(c.calls, 50);
  assert.ok(c.usd > 0.1 && c.usd < 1, `got $${c.usd}`);
  assert.ok(estimateGateCost(800).usd > c.usd);
  assert.deepEqual(estimateGateCost(0), {
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    usd: 0,
  });
});

test("scoring runs in batches of eight, maps frame numbers back, clamps scores and survives a failed batch", async () => {
  const dir = await tmpDir();
  const shots: GateShot[] = Array.from({ length: 11 }, (_, i) => ({
    index: i,
    start: i * 5,
    end: i * 5 + 5,
    seconds: 5,
    frame: i * 150 + 75,
    words: `line ${i}`,
    chapter: "GTA (2001)",
  }));
  const calls: number[] = [];
  const llm = {
    structured: async ({ content }: { content: unknown[] }) => {
      const images = content.filter((c: any) => c.type === "image").length;
      calls.push(images);
      if (images === 3) throw new Error("model down");
      if (images === 4) return { frames: [{ frame: 4, score: 2, reason: "second ask" }] };
      return {
        frames: [
          { frame: 1, score: 3, reason: "shows it" },
          { frame: 2, score: 7, reason: "over" }, // clamped to 3
          { frame: 3, score: -1, reason: "under" }, // clamped to 0
          { frame: 4, score: 1.6, reason: "rounds to 2" },
          // frames 5-8 not answered
        ],
      };
    },
  } as unknown as Llm;
  const scored = await scoreShots(shots, {
    llm,
    headline: "h",
    game: "GTA",
    frame: async (s) => {
      const f = path.join(dir, `s${s.index}.jpg`);
      await fs.writeFile(f, "jpeg");
      return f;
    },
  });
  // The seven without a score are asked about again in halves: the four answer one, the three fail twice in a row.
  assert.deepEqual(calls, [8, 3, 4, 3, 3]);
  assert.deepEqual(
    scored.slice(0, 5).map((s) => s.score),
    [3, 3, 0, 2, undefined],
  );
  assert.equal(scored[4]!.reason, "not scored");
  // Its place is in the second ask, not the first.
  assert.equal(scored[7]!.score, 2);
  assert.equal(scored[7]!.reason, "second ask");
  assert.equal(scored.filter((s) => s.score === undefined).length, 6);
});

test("duplicate frame answers cannot erase a safety flag or a wrong-game finding", async () => {
  const file = path.join(await tmpDir(), "picture.jpg");
  await fs.writeFile(file, "fixture");
  const llm = { structured: async () => ({frames: [
    {frame:1, score:0, reason:"unsafe image", unsafe:true},
    {frame:1, score:3, reason:"duplicate"},
    {frame:2, score:3, reason:"another game", wrongGame:true},
    {frame:2, score:3, reason:"duplicate"},
    {frame:3, score:0, reason:"empty"},
    {frame:3, score:3, reason:"duplicate"},
    {frame:4, score:NaN, reason:"unsafe even with an invalid score", unsafe:true},
    {frame:4, score:3, reason:"duplicate"},
  ]}) } as unknown as Llm;
  const scored = await scoreShots([shot(0,0,3,0), shot(1,0,3,3), shot(2,0,3,6), shot(3,0,3,9)], {
    frame:async () => file, llm, headline:"game", game:"A",
  });
  assert.equal(scored[0]!.unsafe,true);
  assert.equal(scored[0]!.reason,"unsafe image");
  assert.equal(scored[1]!.wrongGame,true);
  assert.equal(scored[3]!.unsafe,true);
  assert.deepEqual(scored.map(s => s.score), [0, 0, 0, 0]);
  assert.equal(shortMismatches(scored).length,4);
});

test("fractional frame IDs and invalid scores get a bounded second look at the exact original image", async () => {
  const dir = await tmpDir();
  let extractions = 0;
  let calls = 0;
  const llm = { structured: async () => ++calls === 1 ? {frames: [
    {frame:1.4, score:3, reason:"bad frame id"},
    {frame:2, score:NaN, reason:"bad score"},
  ]} : {frames: [
    {frame:1, score:1, reason:"corrected"},
    {frame:2, score:0, reason:"corrected"},
  ]} } as unknown as Llm;
  const scored = await scoreShots([shot(0,0,3,0), shot(1,0,3,3)], {
    frame:async s => {
      extractions++;
      const file = path.join(dir, s.index + ".jpg");
      await fs.writeFile(file,"original " + extractions);
      return file;
    },
    llm, headline:"game", game:"A",
  });
  assert.deepEqual(scored.map(s => s.score), [1,0]);
  assert.equal(extractions,2);
  assert.equal(calls,2);
});

test("the held card lists the worst shots with their words and reasons, the links and no em dash", () => {
  const msg = heldNotice(
    "The Making of Vice City",
    { shots: 300, seconds: 1800, mean: 1.6, zeroShare: 0.07, threeShare: 0.3 },
    ["mean shot score 1.60 of 3 (needs 2.0)"],
    [shot(3, 0, 9, 754), shot(1, 0, 4, 60)],
    { usd: 0.31 },
    {
      approve: "https://x/approve",
      reject: "https://x/reject",
      preview: "https://x/watch",
    },
  );
  const text = `${msg.content}\n${msg.embeds?.[0]?.description}`;
  assert.match(text, /Held because: mean shot score 1.60 of 3/);
  assert.match(text, /1\. 12:34 to 12:43 · score 0 · "words 3" · reason 3/);
  assert.match(text, /2\. 1:00 to 1:04/);
  assert.match(text, /https:\/\/x\/approve/);
  assert.match(text, /\$0\.31/);
  assert.equal(msg.ping, true);
  assert.doesNotMatch(text, /—/);
});

test("one failed call is asked again at the end; a model that is down is not", async () => {
  const dir = await tmpDir();
  const run = async (n: number, fails: (call: number) => boolean) => {
    const calls: number[] = [];
    const llm = {
      structured: async ({ content }: { content: Array<{ type: string }> }) => {
        const images = content.filter((c) => c.type === "image").length;
        calls.push(images);
        if (fails(calls.length)) throw new Error("fetch failed (ECONNRESET)");
        return { frames: Array.from({ length: images }, (_, i) => ({ frame: i + 1, score: 3, reason: "shows it" })) };
      },
    } as unknown as Llm;
    const scored = await scoreShots(
      Array.from({ length: n }, (_, i) => shot(i, 0, 3, i * 3)),
      {
        llm,
        headline: "h",
        game: "GTA",
        frame: async (s) => {
          const f = path.join(dir, `r${s.index}.jpg`);
          await fs.writeFile(f, "jpeg");
          return f;
        },
      },
    );
    return { calls, unscored: scored.filter((s) => s.score === undefined).length };
  };
  // 2 Dec 2026: 17 shots, the first call timed out, the other two answered.
  assert.deepEqual(await run(17, (c) => c === 1), { calls: [8, 8, 1, 4, 4], unscored: 0 });
  // Down from the second call on: the second ask stops after two failures in a row.
  assert.deepEqual(await run(24, (c) => c > 1), { calls: [8, 8, 8, 4, 4], unscored: 16 });
  // A Short of one batch, its only call lost.
  assert.deepEqual(await run(7, (c) => c === 1), { calls: [7, 4, 3], unscored: 0 });
  // A Short whose model is down: two more half-size calls, then it stops.
  assert.deepEqual(await run(7, () => true), { calls: [7, 4, 3], unscored: 7 });
  // Fail, answer, fail, fail: the counter resets on the answer, then two in a row stop it.
  assert.deepEqual(await run(24, (c) => c === 2 || c === 3 || c === 4 || c >= 6), {
    calls: [8, 8, 8, 4, 4, 4, 4],
    unscored: 12,
  });
  // 4 Dec 2026: two lost calls, then the first call of the second ask timed out too. It goes back in the queue
  // and the rest carry on, so every shot ends up scored.
  assert.deepEqual(await run(40, (c) => c === 2 || c === 3 || c === 6), {
    calls: [8, 8, 8, 8, 8, 4, 4, 4, 4, 4],
    unscored: 0,
  });
  // A long video with three lost calls of thirteen.
  assert.deepEqual((await run(100, (c) => c <= 3)).unscored, 0);
  // Nothing answered: not asked again. Too much unanswered: the same.
  assert.deepEqual(await run(17, () => true), { calls: [8, 8, 1], unscored: 17 });
  assert.deepEqual(await run(40, (c) => c <= 3), { calls: [8, 8, 8, 8, 8], unscored: 24 });
});

/** A rendered documentary with a two-shot plan and narration over both. */
async function documentary(dir: string, scoresPerShot: number[]) {
  const db = await testDb();
  const cfg = testConfig(dir);
  const cluster = clusterItems([
    item("The making of Vice City", "Rockstar", "official"),
  ])[0]!;
  await createEpisode(db, "doc1", cluster, { lane: "longform", priority: 20 });
  const spoken = [
    ...words("Rockstar North moved to Edinburgh", 0),
    ...words("and Vice City followed in two thousand and two", 5),
  ];
  const script = {
    headline: "The making of Vice City",
    game_title: "Grand Theft Auto: Vice City",
    evergreen_format: "documentary",
    youtube: { title: "The Making of Vice City" },
    entries: [
      {
        rank: 1,
        game_title: "Grand Theft Auto: Vice City",
        year: 2002,
        moments: [{ show: "a" }, { show: "b" }],
      },
    ],
  };
  await transition(db, "doc1", "selected", "rendered", {
    script_json: script,
    assets_json: {
      video: "short.mp4",
      words: spoken,
      durationSeconds: 10,
      longPlan: {
        version: 1,
        fps: 30,
        totalFrames: 480,
        tailFrames: 180,
        shots: [
          {
            start: 0,
            end: 150,
            segment: 0,
            media: { type: "image", index: 0 },
            move: "pushIn",
          },
          {
            start: 150,
            end: 300,
            segment: 0,
            media: { type: "image", index: 1 },
            move: "pushIn",
          },
        ],
      },
    },
    qa_json: { checked_at: "2026-10-30T10:00:00.000Z" },
  });
  await fs.writeFile(path.join(dir, "short.mp4"), "mp4");
  const notices: any[] = [];
  const llmCalls: number[] = [];
  const s = {
    db,
    cfg,
    llm: {
      structured: async () => {
        llmCalls.push(1);
        return {
          frames: scoresPerShot.map((score, i) => ({
            frame: i + 1,
            score,
            reason: `shot ${i}`,
          })),
        };
      },
    } as unknown as Llm,
    notify: async (m: any) => void notices.push(m),
    now: () => new Date("2026-10-30T12:00:00Z"),
    episodeDir: () => dir,
    scan: async () => ({ frames: 2, empty: 0, share: 0, at: [] }),
    frame: async (_v: string, _t: number, dest: string) => {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, "jpeg");
      return dest;
    },
  };
  const segments = [
    {
      kind: "beat",
      text: "Rockstar North moved to Edinburgh. And Vice City followed in two thousand and two.",
      start: 0,
      end: 10,
      visual: {
        kind: "chapter",
        primary: "Vice City",
        secondary: "",
        items: [],
      },
    },
  ] as never;
  const ctx = {
    segments,
    chapters: [{ game: "Grand Theft Auto: Vice City", year: 2002 }],
    links: { approve: "a", reject: "r", preview: "p" },
  };
  return { db, s, ctx, notices, llmCalls };
}

test("a documentary above the gate carries on, its scores kept in qa_json and an event", async () => {
  const { db, s, ctx, notices, llmCalls } = await documentary(
    await tmpDir(),
    [3, 2],
  );
  const ep = (await getEpisode(db, "doc1"))!;
  assert.equal(await releaseGateStep(s, ep, ctx), false);
  const after = (await getEpisode(db, "doc1"))!;
  assert.equal(after.status, "rendered");
  const release = after.qa_json!.release as any;
  assert.equal(release.pass, true);
  assert.equal(release.stats.shots, 2);
  assert.equal(release.stats.mean, 2.5);
  assert.equal(release.for, "2026-10-30T10:00:00.000Z");
  assert.deepEqual(
    release.shots.map((x: any) => x.score),
    [3, 2],
  );
  const events = await db.query<{ kind: string }>(
    `SELECT kind FROM events WHERE episode_id = 'doc1' ORDER BY id`,
  );
  assert.deepEqual(
    events.map((e) => e.kind),
    ["release_gate"],
  );
  assert.equal(notices.length, 1);
  assert.equal(notices[0].level, "info");
  assert.match(notices[0].content, /passed the release gate/);
  // A retry for the same render reuses the stored scores: no second model call.
  assert.equal(
    await releaseGateStep(s, (await getEpisode(db, "doc1"))!, ctx),
    false,
  );
  assert.equal(llmCalls.length, 1);
  await db.close();
});

test("a documentary below the gate is held for the owner with the worst shots, never published on its own", async () => {
  const { db, s, ctx, notices } = await documentary(await tmpDir(), [0, 2]);
  const ep = (await getEpisode(db, "doc1"))!;
  assert.equal(await releaseGateStep(s, ep, ctx), true);
  const after = (await getEpisode(db, "doc1"))!;
  assert.equal(after.status, "awaiting_approval");
  assert.equal(after.approval_mode, "manual");
  assert.equal(after.next_attempt_at, null);
  assert.equal((after.qa_json!.release as any).pass, false);
  const events = await db.query<{ kind: string }>(
    `SELECT kind FROM events WHERE episode_id = 'doc1' ORDER BY id`,
  );
  assert.deepEqual(
    events.map((e) => e.kind),
    ["release_gate", "release_gate_held"],
  );
  const held = notices.find((n) => n.ping);
  assert.ok(held, "the owner is pinged");
  assert.match(
    held.embeds[0].description,
    /50% of screen time shows the wrong thing/,
  );
  assert.match(
    held.embeds[0].description,
    /1\. 0:00 to 0:05 · score 0 · "Rockstar North moved to Edinburgh" · shot 0/,
  );
  await db.close();
});

test("a gate that cannot run lets the documentary carry on and says so", async () => {
  const { db, s, ctx, notices } = await documentary(await tmpDir(), []);
  (s.llm as any).structured = async () => {
    throw new Error("model down");
  };
  const ep = (await getEpisode(db, "doc1"))!;
  assert.equal(await releaseGateStep(s, ep, ctx), false);
  assert.equal((await getEpisode(db, "doc1"))!.status, "rendered");
  assert.match(notices[0].content, /could not check/);
  const events = await db.query<{ detail: any }>(
    `SELECT detail FROM events WHERE episode_id = 'doc1'`,
  );
  assert.match(String(events[0]!.detail.skipped), /could not be scored/);
  await db.close();
});

test("the gate fails a film on the empty slate, without footage or with placeholder graphics, whatever its shots scored", () => {
  const stats = { shots: 300, seconds: 1500, mean: 2.5, zeroShare: 0, threeShare: 0.4 };
  const limits = { minMean: 2, maxZero: 0.03, maxSlate: 0.08, minFootage: 0.1 };
  const good = { planSlate: 0, frameSlate: 0.01, footage: 0.16, footagePlenty: true, placeholders: 0 };
  assert.equal(gateDecision(stats, limits, [], good).pass, true);
  assert.match(gateDecision(stats, limits, [], { ...good, planSlate: 0.57 }).reasons[0]!, /empty slate/);
  assert.match(gateDecision(stats, limits, [], { ...good, frameSlate: 0.4 }).reasons[0]!, /empty slate/);
  assert.match(gateDecision(stats, limits, [], { ...good, footage: 0.05 }).reasons[0]!, /game footage/);
  assert.equal(
    gateDecision(stats, limits, [], { ...good, footage: 0.05, footagePlenty: false }).pass,
    true,
    "a game with nothing to find is not held for it",
  );
  assert.match(gateDecision(stats, limits, [], { ...good, placeholders: 7 }).reasons[0]!, /placeholder/);
});

test("unattended review retries unavailable evidence before any release", async () => {
  const { db, s, ctx, notices } = await documentary(await tmpDir(), []);
  s.cfg.unattendedEditorial = true;
  const ep = (await getEpisode(db, "doc1"))!;
  await assert.rejects(releaseGateStep(s, ep, ctx), /incomplete shot coverage/);
  assert.equal((await getEpisode(db, "doc1"))!.status, "rendered");
  assert.equal(notices.length, 0);
  await db.close();
});

test("a partial cached pass cannot cover another shot, even with the same render timestamp", async () => {
  const {db,s,ctx,llmCalls} = await documentary(await tmpDir(), [3,3]);
  try {
    s.cfg.unattendedEditorial = true;
    assert.equal(await releaseGateStep(s, (await getEpisode(db,"doc1"))!, ctx), false);
    const ep = (await getEpisode(db,"doc1"))!;
    assert.equal(await releaseGateStep(s, ep, ctx), false);
    assert.equal(llmCalls.length,1,"identical evidence is reusable");
    const cached = ep.qa_json!.release as {shots: ScoredShot[]};
    cached.shots.pop();
    s.llm = {structured: async () => ({frames:[]})} as unknown as Llm;
    await assert.rejects(releaseGateStep(s,ep,ctx), /incomplete shot coverage/);
    assert.equal((await getEpisode(db,"doc1"))!.status, "rendered");
  } finally {
    await db.close();
  }
});

test("unattended review cuts a film again without its wrong clips, twice at most, and keeps a failed one private", async () => {
  const { db, s, ctx, notices } = await documentary(await tmpDir(), [0, 1]);
  s.cfg.unattendedEditorial = true;
  const ep = (await getEpisode(db, "doc1"))!;
  const assets = ep.assets_json!;
  assets.longPlan!.shots[0]!.media = { type: "clip", index: 0 };
  assets.longPlan!.shots[1]!.media = { type: "clip", index: 1 };
  assets.longPlanVisualInputs = { version: 1, strict: true, files: ["wrong.mp4", "generic.mp4"] };
  assert.equal(await releaseGateStep(s, ep, ctx), true);
  const recut = (await getEpisode(db, "doc1"))!;
  assert.equal(recut.status, "voiced");
  // A generic clip stays: without it the line falls to the empty slate, which scores 0.
  assert.deepEqual(recut.assets_json!.releaseRepair, { excludedFiles: ["wrong.mp4"], recuts: 1 });
  assert.equal("filled" in recut.assets_json!, false);
  assert.equal(recut.assets_json!.longPlan, undefined);
  const again = async (repair: typeof assets.releaseRepair, files: string[]) => {
    await transition(db, ep.id, "voiced", "rendered", {
      assets_json: { ...assets, longPlanVisualInputs: { version: 1, strict: true, files }, releaseRepair: repair },
    });
    assert.equal(await releaseGateStep(s, (await getEpisode(db, ep.id))!, ctx), true);
    return (await getEpisode(db, ep.id))!;
  };
  const second = await again(recut.assets_json!.releaseRepair, ["second.mp4", "generic.mp4"]);
  assert.equal(second.status, "voiced");
  assert.deepEqual(second.assets_json!.releaseRepair, { excludedFiles: ["wrong.mp4", "second.mp4"], recuts: 2 });
  assert.equal((await again(second.assets_json!.releaseRepair, ["third.mp4", "generic.mp4"])).status, "rejected");
  // A recut made before they were counted was one.
  await db.query("UPDATE episodes SET status = 'voiced' WHERE id = 'doc1'");
  assert.equal((await again({ excludedFiles: ["old.mp4"] }, ["third.mp4", "generic.mp4"])).status, "voiced");
  assert.equal(notices.length, 0);
  await db.close();
});

test("unattended, the gate's limits are shares of screen time: a film like the best ever made goes out", async () => {
  assert.equal(weakShareOf([{ seconds: 3 }, { seconds: 1, score: 1 }, { seconds: 1, score: 2 }]), 0.5);
  assert.equal(weakShareOf([]), 0);
  // Forty shots of a quarter of a second, so each is 2.5% of the film.
  const run = async (given: number[], unsafe?: number, wrongGame?: number) => {
    const { db, s, ctx } = await documentary(await tmpDir(), []);
    s.cfg.unattendedEditorial = true;
    const ep = (await getEpisode(db, "doc1"))!;
    const assets = { ...ep.assets_json!, words: Array.from({ length: 40 }, (_, n) => ({ text: "word" + n, start: n * 0.25, end: n * 0.25 + 0.24 })) };
    assets.longPlan = { ...assets.longPlan!, shots: given.map((_, n) => ({ ...assets.longPlan!.shots[0]!, start: n * 7.5, end: (n + 1) * 7.5, media: { type: "plate" as const, index: 0 } })) };
    await db.query("UPDATE episodes SET assets_json = $1 WHERE id = 'doc1'", [JSON.stringify(assets)]);
    let at = 0;
    s.llm = {
      structured: async (o: { content: Array<{ type: string }> }) => ({
        frames: o.content.filter((c) => c.type === "image").map((_, n) => {
          const shot = at++;
          return { frame: n + 1, score: given[shot], reason: "r",
            ...(unsafe === shot ? { unsafe: true } : {}),
            ...(wrongGame === shot ? { wrongGame: true } : {}) };
        }),
      }),
    } as unknown as typeof s.llm;
    const held = await releaseGateStep(s, (await getEpisode(db, "doc1"))!, ctx);
    const [row] = await db.query<{ detail: { pass: boolean; reasons: string[] } }>("SELECT detail FROM events WHERE kind = 'release_gate' ORDER BY id DESC LIMIT 1");
    await db.close();
    return { held, reasons: row!.detail.reasons };
  };
  const film = (zero: number, weak: number) => Array.from({ length: 40 }, (_, n) => (n < zero ? 0 : n < zero + weak ? 1 : 3));
  assert.deepEqual(await run(film(1, 4)), { held: false, reasons: [] });
  const wrong = await run(film(2, 0));
  assert.equal(wrong.held, true);
  assert.match(wrong.reasons.join(), /5% of screen time shows the wrong thing \(allowed 3%\)/);
  const weak = await run(film(0, 5));
  assert.equal(weak.held, true);
  assert.match(weak.reasons.join(), /13% of screen time shows only a generic visual/);
  // One picture unsafe for advertisers is too many, whatever the shares.
  const unsafe = await run(film(1, 0), 20);
  assert.equal(unsafe.held, true);
  assert.match(unsafe.reasons.join(), /1 shots may be unsafe for advertisers \(0:05\)/);
  const otherGame = await run(film(0, 0), undefined, 20);
  assert.equal(otherGame.held, true);
  assert.match(otherGame.reasons.join(), /different game \(0:05\)/);
});

test("a film the gate rejected is cut again with its script and voice, its wrong media out and its bare lines open", () => {
  const igdb = "https://images.igdb.com/igdb/image/upload/t_1080p/abc.jpg";
  const ep = {
    status: "rejected",
    lane: "longform",
    youtube_video_id: null,
    script_json: {
      headline: "x",
      entries: [
        { rank: 1, moments: [{ show: "" }, { show: "" }, { show: "" }, { show: "" }, { show: "", filler: { family: "kinetic", data: {} } }] },
        { rank: 3, moments: [] },
        { rank: 2, moments: [
          { show: "", filler: { family: "recon", data: { clip: 0 } } },
          { show: "", filler: { family: "recon", data: { clip: 1 } } },
          { show: "", filler: { family: "kinetic", data: { backdrop: 1, words: "w" } } },
          { show: "", filler: { family: "scene", data: { picture: 0 } } },
        ] },
      ],
    },
    last_error: "11% of screen time shows the wrong thing (allowed 0%), 10 shots",
    qa_json: {
      release: {
        pass: false,
        reasons: ["11% of screen time shows the wrong thing (allowed 0%)", "10 shots"],
        shots: [{ index: 0, score: 0 }, { index: 1, score: 1 }, { index: 2, score: 0 }, { index: 3, score: 0 }, { index: 4, score: 0 }, { index: 5, score: 0, seconds: 2 }, { index: 6, score: 3, seconds: 5 }],
      },
    },
    assets_json: {
      audio: "voice.mp3",
      filled: { before: 1, after: 1 },
      graphicsPrepass: { checked: 1, muted: 0, at: "" },
      graphicsPasses: 1,
      preRenderChecked: "k",
      annotations: [],
      textDetails: [],
      quietMoments: ["9:9"],
      longPlan: {
        version: 1, fps: 30, totalFrames: 1, tailFrames: 0,
        shots: [
          { type: "clip", index: 0 }, { type: "clip", index: 1 }, { type: "image", index: 0 }, { type: "plate", index: 0 },
          { type: "filler", index: 4, entry: 2 }, { type: "clip", index: 2 }, { type: "clip", index: 2 },
        ].map((media, n) => ({ start: n, end: n + 1, segment: 0, move: "pushIn", media })),
      },
      longPlanVisualInputs: { version: 1, strict: true, files: ["bad.sound.mp4", "ok.mp4", "both.mp4"] },
      images: [{ file: "bad.jpg", kind: "screenshot", sourceUrl: igdb }, { file: "fine.jpg", kind: "screenshot" }],
      clips: [{ file: "bad.mp4", beatIndex: 1, moment: 3 }, { file: "ok.mp4", beatIndex: 1, moment: 4 }, { file: "both.mp4" }, { file: "back.mp4", beatIndex: 1 }],
      releaseRepair: { excludedFiles: ["back.mp4"], recuts: 2 },
    },
  } as unknown as Parameters<typeof recutAssets>[0];
  const before = JSON.stringify(ep);
  const { assets: next, script } = recutAssets(ep)!;
  // A clip that also serves another line well stays; an earlier recut's clip stays out, and the recuts start again.
  assert.deepEqual(next.releaseRepair, { excludedFiles: ["back.mp4", "bad.mp4", "bad.jpg"], excludedSources: [igdb], recuts: 1 });
  assert.ok(1 < MAX_RECUTS, "it still has a recut left");
  assert.deepEqual(next.images!.map((x) => x.file), ["fine.jpg"]);
  // The wrong clip is out though the render played its copy with sound.
  assert.deepEqual(next.clips!.map((c) => c.file), ["ok.mp4", "both.mp4"]);
  // Reconstructions are told by file before the list is renumbered; one whose clip is out goes.
  const made = (script as unknown as { headline: string; entries: Array<{ rank: number; moments: Array<{ filler?: { family: string; data: object } }> }> });
  assert.equal(made.headline, "x");
  assert.deepEqual(made.entries[2]!.moments.map((m) => m.filler?.data), [undefined, { clip: 1, file: "ok.mp4" }, { backdrop: 0, words: "w" }, {}], "pictures are renumbered, or gone with theirs");
  // Chapters count from the lowest rank: 2:4 is the winner's fifth line, whose filler scored 0.
  assert.equal(made.entries[0]!.moments[4]!.filler, undefined);
  assert.equal(coveredMoments(2, made.entries[0]!.moments as never, [], []).has(4), false, "its line is searched for too");
  const moments = Array.from({ length: 5 }, () => ({ show: "" }));
  assert.equal(coveredMoments(1, moments, next.images as never, next.clips as never).has(3), false, "its line is searched for again");
  assert.equal(coveredMoments(1, moments, next.images as never, next.clips as never).has(4), true);
  for (const key of ["longPlan", "filled", "graphicsPrepass", "annotations", "textDetails", "preRenderChecked"]) assert.equal(key in next, false, key);
  assert.deepEqual(next.quietMoments, ["9:9"]);
  assert.equal(JSON.stringify(ep), before, "the row's own assets are not touched");
  const release = ep.qa_json!.release as object;
  for (const no of [
    { status: "failed" }, { lane: "news" }, { youtube_video_id: "v" }, { script_json: null }, { qa_json: null },
    { assets_json: { ...ep.assets_json, audio: undefined } },
    { last_error: null }, // the owner's own Reject
    { last_error: "not eligible for unattended release" },
    { qa_json: { release: { ...release, pass: true } } },
  ])
    assert.equal(recutAssets({ ...ep, ...no } as typeof ep), undefined, JSON.stringify(no).slice(0, 80));
  assert.deepEqual(wrongFiles([{ index: 0, score: 0 }, { index: 1 }], ep.assets_json!), ["bad.mp4"]);
  assert.equal(pictureKey({ sourceUrl: igdb }), "igdb:abc");
  // One good line keeps a file; an unsafe picture has none.
  const twice = (wrong: number, good: number, unsafe?: boolean) =>
    wrongFiles([{ index: 5, score: 0, seconds: wrong, ...(unsafe ? { unsafe } : {}) }, { index: 6, score: 3, seconds: good }], ep.assets_json!);
  assert.deepEqual([twice(4, 7), twice(7, 4), twice(4, 7, true)], [[], ["both.mp4"], ["both.mp4"]]);
  assert.deepEqual(["a/x.mp4", "a/x.sound.mp4", "a/x.sfx.mp4"].map(clipKey), ["a/x", "a/x", "a/x"]);
  assert.notEqual(clipKey("a/x.mp4"), clipKey("a/x_2.mp4"));
  // A second recut keeps the first's exclusions, and a stock clip is not fetched again.
  const stock = { ...ep.assets_json!, clips: [{ file: "s.mp4", stock: true, sourceUrl: "https://stock/s" }] } as never;
  const again = recutWithout(stock, {} as never, { files: ["s.mp4"], fillers: [] }, { excludedFiles: ["old.mp4"], excludedSources: ["u"], recuts: 1 }, 2);
  assert.deepEqual(again.assets.releaseRepair, { excludedFiles: ["old.mp4", "s.mp4"], excludedSources: ["u", "https://stock/s"], recuts: 2 });
});

test("a recut takes the same local hour on a free day with time to make it", () => {
  const at = (slot: string, now: string, taken: string[] = []) =>
    nextSameHour(new Date(slot), new Date(now), taken.map((x) => new Date(x)), "Europe/London").toISOString();
  assert.equal(at("2026-12-03T17:00:00Z", "2026-12-03T06:00:00Z"), "2026-12-03T17:00:00.000Z");
  assert.equal(at("2026-12-03T17:00:00Z", "2026-12-03T06:00:00Z", ["2026-12-03T17:00:00Z", "2026-12-04T17:00:00Z"]), "2026-12-05T17:00:00.000Z");
  assert.equal(at("2026-12-03T17:00:00Z", "2026-12-03T10:00:00Z"), "2026-12-04T17:00:00.000Z");
  // 17:00 in summer time is 16:00 UTC; after the clocks go back it is 17:00.
  assert.equal(at("2026-10-24T16:00:00Z", "2026-10-25T06:00:00Z"), "2026-10-25T17:00:00.000Z");
});

test("a reconstruction plays the clip it was chosen for, whatever the render's list leaves out", () => {
  const recon = (data: object) => ({ family: "recon", style: "scope", data: { tags: [], hud: false, clipSeconds: 4, game: "x", ...data } }) as never as Parameters<typeof reconClip>[0];
  const stored = [{ file: "a.mp4" }, { file: "b.mp4" }, { file: "c.mp4" }];
  const played = [{ file: "b.mp4" }, { file: "c.mp4" }];
  const clip = (f: ReturnType<typeof reconClip>) => (f?.data as { clip: number } | undefined)?.clip;
  assert.equal(clip(reconClip(recon({ clip: 2 }), stored, played)), 1);
  assert.equal(clip(reconClip(recon({ clip: 0, file: "c.mp4" }), stored, played)), 1, "its file, once the list is renumbered");
  assert.equal(reconClip(recon({ clip: 0 }), stored, played), undefined, "its clip is out");
  assert.equal(clip(reconClip(recon({ clip: 2 }), stored, [{ file: "c.sound.mp4" }], clipKey)), 0, "its copy with sound");
  const other = { family: "kinetic", data: { clip: 0 } } as never as Parameters<typeof reconClip>[0];
  assert.equal(reconClip(other, stored, played), other);
});

test("sequence evidence is reserved for observable changes with enough screen time", async () => {
  const { needsSequence } = await import("../src/qa/releaseGate.ts");
  const sample = { start: 1, end: 5, index: 0, seconds: 4, frame: 90, chapter: "GTA V", words: "The counter rises to seventeen." };
  assert.equal(needsSequence(sample), true);
  assert.equal(needsSequence({ ...sample, words: "The helicopter landed." }), true);
  assert.equal(needsSequence({ ...sample, end: 1.3 }), false);
  assert.equal(needsSequence({ ...sample, words: "The helicopter is blue." }), false);
});

test("a Short fails on wrong, unsafe, unscored or opening-weak shots, and on weak ones only over the limit", () => {
  const shot = (start: number, seconds: number, score?: number, unsafe?: boolean) => ({ start, seconds, ...(score === undefined ? {} : { score }), ...(unsafe ? { unsafe } : {}) });
  const good = shot(0, 40, 2);
  // 3 s + 3 s weak of 48: two lines no footage can show. Passes.
  assert.deepEqual(shortMismatches([good, shot(24, 3, 1), shot(40, 3, 1)]), []);
  // 10 of 50 is at the limit, 11 of 51 over it: then every weak shot counts.
  assert.equal(shortMismatches([good, shot(40, 10, 1)]).length, 0);
  assert.equal(shortMismatches([good, shot(40, 5, 1), shot(45, 6, 1)]).length, 2);
  assert.equal(shortMismatches([good, shot(40, 1, 0)]).length, 1);
  assert.equal(shortMismatches([good, shot(40, 1, 3, true)]).length, 1);
  assert.equal(shortMismatches([good, shot(40, 1)]).length, 1);
  assert.equal(shortMismatches([good, shot(40, 1, NaN)]).length, 1);
  assert.equal(shortMismatches([good, shot(40, 1, Infinity)]).length, 1);
  assert.equal(shortMismatches([shot(0, 1, 1), shot(1, 40, 2)]).length, 1);
  // Another game or entry fails at any length; 3.0 s is past the opening.
  assert.equal(shortMismatches([good, { ...shot(40, 1, 1), wrongGame: true }]).length, 1);
  assert.equal(shortMismatches([good, { ...shot(40, 1, 3), wrongGame: true }]).length, 1);
  assert.equal(shortMismatches([good, shot(3, 1, 1)]).length, 0);
  // Only the wrong one is named when the weak ones are within the limit, so a retry keeps their media.
  assert.deepEqual(shortMismatches([good, shot(40, 2, 1), shot(42, 1, 0)]).map((x) => x.start), [42]);
  assert.equal(shortMismatches([good, shot(40, 1, 1)], 0).length, 1);
});

test("the reviewer's wrong-game flag reaches the scored shot and fails a Short", async () => {
  const dir = await tmpDir();
  const file = path.join(dir, "f.jpg");
  await fs.writeFile(file, "x");
  const llm = { structured: async () => ({ frames: [{ frame: 1, score: 1, reason: "GTA V", wrongGame: true }, { frame: 2, score: 2, reason: "ok" }] }) } as unknown as Llm;
  const shot = (index: number): GateShot => ({ index, start: 10 + index, end: 11 + index, seconds: 1, frame: 1, words: "In GTA VI you can", chapter: "" });
  const scored = await scoreShots([shot(0), shot(1)], { llm, frame: async () => file, headline: "h", game: "GTA VI" });
  assert.equal(scored[0]!.wrongGame, true);
  assert.deepEqual(shortMismatches(scored, 1).map((x) => x.index), [0]);
});

test("a line with nothing to show stands on its own chapter's art, a different one each time", () => {
  const im = (o: object) => ({ kind: "screenshot", aspect: 16 / 9, beatIndex: 1, ...o });
  const images = [im({ beatIndex: 0 }), im({ kind: "photo" }), im({ moment: 2 }), im({ kind: "hero" }), im({}), im({ kind: "capsule", aspect: 0.7 }), im({ named: "Judy" }), im({ credit: "someone" }), im({ aspect: 0.6 })];
  // Loose art first, the hero before a screenshot; a picture pinned to a line last.
  assert.deepEqual([0, 1, 2, 3].map((n) => plateArt(images, 1, n)), [3, 4, 2, 3]);
  assert.equal(plateArt(images, undefined, 0), undefined);
  assert.equal(plateArt(images, 5, 0), undefined);
});
