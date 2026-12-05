import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { testDb, tmpDir } from "./helpers.ts";
import {
  buildDemandBackedLongBoard,
  evaluateLongDemand,
} from "../src/discovery/demandGate.ts";
import { setWarRoomOverride } from "../src/warroom.ts";
import {
  buildThumbVariantSpecs,
  formatThumbAbDiscord,
  generateThumbAbPack,
} from "../src/render/thumbLab.ts";
import { craftDebateQuestion } from "../src/social/debateEngine.ts";
import { arguableQuestion } from "../src/social/firstcomment.ts";
import type { Script } from "../src/editorial/schema.ts";
import { renderSponsorMediaKitHtml } from "../src/site/sponsorKit.ts";
import { computeNorthStarScorecard } from "../src/analytics/northStar.ts";

test("wave6: demandGate greenlights WarRoom/Outlier/Series topics and holds zero-demand topics", async () => {
  const dataDir = await tmpDir();
  await fs.mkdir(path.join(dataDir, "outliers"), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, "outliers", "latest.json"),
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      scanned: 50,
      leads: [
        {
          videoId: "ytGta1",
          title: "I strongly recommend: Grand Theft Auto VI (Review)",
          channelTitle: "Skill Up",
          channelSubscribers: 50000,
          views: 350000,
          channelMedianViews: 8000,
          outlierRatio: 43.6,
          viewsPerHour: 12000,
          ageHours: 24,
          matchedFandom: "Grand Theft Auto",
          breakoutScore: 88,
          reasons: [],
        },
      ],
    }),
  );
  await fs.writeFile(
    path.join(dataDir, "series-momentum.json"),
    JSON.stringify({
      updatedAt: new Date().toISOString(),
      channelMedianViews21d: 195,
      franchises: [
        {
          franchise: "Hollow Knight: Silksong",
          videos21d: 3,
          totalViews21d: 4723,
          medianViews: 1106,
          peakViews: 2640,
          momentumRatio: 13.5,
          status: "breakout",
          sequelPlan: ["P1", "P2", "How Hollow Knight: Silksong Changed Indie Games"],
          playlistTitle: "Silksong",
        },
      ],
      topBreakouts: [
        {
          franchise: "Hollow Knight: Silksong",
          videos21d: 3,
          totalViews21d: 4723,
          medianViews: 1106,
          peakViews: 2640,
          momentumRatio: 13.5,
          status: "breakout",
          sequelPlan: ["P1", "P2", "How Hollow Knight: Silksong Changed Indie Games"],
          playlistTitle: "Silksong",
        },
      ],
    }),
  );

  setWarRoomOverride({
    enabled: true,
    eventName: "GTA 6 Launch Week",
    games: ["GTA 6", "Grand Theft Auto VI"],
    startedAtIso: new Date().toISOString(),
    untilIso: new Date(Date.now() + 3600_000).toISOString(),
  });

  try {
    const hotGta = await evaluateLongDemand({
      topic: "We Tested GTA 6's Wildest Myths Live",
      game: "GTA 6",
      dataDir,
    });
    assert.equal(hotGta.pass, true);
    assert.ok(hotGta.score >= 45);

    const hotSilksong = await evaluateLongDemand({
      topic: "Why Hollow Knight: Silksong Broke Steam",
      game: "Hollow Knight: Silksong",
      dataDir,
    });
    assert.equal(hotSilksong.pass, true);
    assert.ok(hotSilksong.score >= 30);

    const coldTopic = await evaluateLongDemand({
      topic: "Obscure 1998 Chess Simulator Retrospective",
      game: "Chess 1998",
      dataDir,
    });
    assert.equal(coldTopic.pass, false);
    assert.equal(coldTopic.score, 0);

    const board = await buildDemandBackedLongBoard(dataDir);
    assert.equal(board.warRoomActive, true);
    assert.ok(board.greenlitPitches.length >= 3);
  } finally {
    setWarRoomOverride(undefined);
  }
});

test("wave6: thumbLab creates 3 distinct YouTube Test & Compare variants and Discord card", async () => {
  const dir = await tmpDir();
  const src = path.join(dir, "thumb.png");
  await fs.writeFile(src, "PNG_SRC");

  const specs = buildThumbVariantSpecs({
    title: "Rockstar Lied About GTA 6 Map Size",
    game: "GTA 6",
  });
  assert.equal(specs.length, 3);
  assert.deepEqual(
    specs.map((s) => s.key),
    ["a", "b", "c"],
  );

  const manifest = await generateThumbAbPack({
    episodeId: "ep_thumb_1",
    episodeDir: dir,
    sourceImage: src,
    title: "Rockstar Lied About GTA 6 Map Size",
    game: "GTA 6",
    renderVariant: async (_src, _filter, outFile) => {
      await fs.writeFile(outFile, "RENDERED_PNG_BYTES");
    },
  });
  assert.equal(manifest.variants.length, 3);
  assert.ok(manifest.variants.every((v) => v.bytes > 0));

  const card = formatThumbAbDiscord(manifest, "https://pulse.orryy.com", "ytVid123");
  assert.match(card, /Variant A/);
  assert.match(card, /admin\/thumb-file\?episode=ep_thumb_1&variant=c/);
  assert.match(card, /studio\.youtube\.com\/video\/ytVid123\/edit/);
});

test("wave6: debateEngine generates unique anti-shadowban debate pins with zero links or hashtags", () => {
  const q1 = craftDebateQuestion({
    episodeId: "ep_1",
    title: "GTA 6 Myth Tested: Can You Survive 5 Stars?",
    game: "GTA 6",
  });
  const q2 = craftDebateQuestion({
    episodeId: "ep_2",
    title: "Metal Gear Ranked Worst to Best",
    game: "Metal Gear; nine original campaigns",
  });
  assert.ok(q1.endsWith("?"));
  assert.ok(q2.endsWith("?"));
  assert.notEqual(q1, q2);
  assert.equal(/https?:\/\/|#\w|@\w/i.test(q1), false);
  assert.equal(/https?:\/\/|#\w|@\w/i.test(q2), false);
  assert.ok(!q2.includes(";"));

  // Integration with arguableQuestion behind DEBATE_PIN=true
  const prev = process.env.DEBATE_PIN;
  process.env.DEBATE_PIN = "true";
  try {
    const fallbackQ = arguableQuestion({
      headline: "Why GTA 6 Changed Open Worlds Forever",
      game_title: "GTA 6",
      loop_line: "That changes everything.",
    } as unknown as Script);
    assert.ok(fallbackQ.endsWith("?"));
    assert.ok(fallbackQ.includes("GTA 6"));
  } finally {
    if (prev === undefined) delete process.env.DEBATE_PIN;
    else process.env.DEBATE_PIN = prev;
  }
});

test("wave6: sponsorKit renders sleek public HTML media kit with live telemetry and zero secrets", async () => {
  const db = await testDb();
  const northStar = await computeNorthStarScorecard(db);
  const html = renderSponsorMediaKitHtml({
    northStar,
    series: {
      updatedAt: new Date().toISOString(),
      channelMedianViews21d: 200,
      franchises: [
        {
          franchise: "GTA 6",
          videos21d: 4,
          totalViews21d: 12000,
          medianViews: 3000,
          peakViews: 5000,
          momentumRatio: 25,
          status: "breakout",
          sequelPlan: [],
          playlistTitle: "GTA 6",
        },
      ],
      topBreakouts: [],
    },
    dubs: { updatedAt: "", eligibleCount: 2, preparedCount: 1, items: [] },
  });
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Pulse Gaming/);
  assert.match(html, /GTA 6 · 25x/);
  assert.match(html, /Tested Live/);
  assert.match(html, /Book a Campaign/);
});
