import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { testDb, tmpDir } from "./helpers.ts";
import {
  readOutlierSnapshot,
  runOutlierScanJob,
} from "../src/discovery/outlierJob.ts";
import { readDubQueue, runDubQueueJob } from "../src/voice/dubJob.ts";
import {
  computeNorthStarScorecard,
  formatNorthStarDiscord,
} from "../src/analytics/northStar.ts";

test("outlierJob: scans, deduplicates against recent episodes, and persists atomic snapshot", async () => {
  const dir = await tmpDir();
  const empty = await readOutlierSnapshot(dir);
  assert.equal(empty.leads.length, 0);

  const now = new Date("2026-11-30T16:30:00Z");
  const snap = await runOutlierScanJob({
    dataDir: dir,
    now,
    fetchVideos: async () => [
      {
        videoId: "out1",
        title: "Why Resident Evil 9 Secretly Cut Its Co-Op Campaign",
        channelId: "ch1",
        channelTitle: "SurvivalHorrorLab",
        channelSubscribers: 22_000,
        channelMedianViews: 3_500,
        views: 78_000,
        publishedAt: "2026-11-29T16:30:00Z",
      },
    ],
    excludeTitles: async () => ["GTA 6 Preload Date"],
  });
  assert.equal(snap.leads.length, 1);
  assert.equal(snap.leads[0]!.matchedFandom, "Resident Evil");

  const reloaded = await readOutlierSnapshot(dir);
  assert.equal(reloaded.leads.length, 1);
  assert.equal(reloaded.leads[0]!.videoId, "out1");
  await fs.rm(dir, { recursive: true, force: true });
});

test("dubJob: detects breakout videos from PGlite video_metrics and writes dub queue", async () => {
  const db = await testDb();
  const dir = await tmpDir();
  const now = new Date("2026-11-30T16:30:00Z");

  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, assets_json, lane, created_at, publish_at, youtube_video_id)
     VALUES
       ('ep_breakout', 'hb1', 'published', '{}'::jsonb,
        '{"headline":"Why Valve Cancelled Half-Life 3","narration":"Valve cancelled Half-Life 3 after years of Source 2 delays.","youtube":{"title":"Why Valve Cancelled Half-Life 3","description":"Full breakdown."}}'::jsonb,
        '{"durationSeconds":420}'::jsonb, 'longform', $1, $1, 'yt_hl3'),
       ('ep_small', 'hb2', 'published', '{}'::jsonb,
        '{"headline":"Small Patch","narration":"Tiny fix."}'::jsonb,
        '{"durationSeconds":25}'::jsonb, 'news', $1, $1, 'yt_small')`,
    [now],
  );
  await db.query(
    `INSERT INTO video_metrics (episode_id, label, views, likes, comments, raw, captured_at)
     VALUES
       ('ep_breakout', '72h', 9500, 400, 60, '{"averageViewPercentage":58,"averageViewDuration":300}'::jsonb, $1),
       ('ep_small', '72h', 120, 5, 0, '{"averageViewPercentage":62,"averageViewDuration":15}'::jsonb, $1)`,
    [now],
  );

  const q = await runDubQueueJob({
    db,
    dataDir: dir,
    episodeDir: (id) => `${dir}/episodes/${id}`,
    prepare: false,
    now,
  });
  assert.equal(q.eligibleCount, 1);
  assert.equal(q.items[0]!.episodeId, "ep_breakout");
  assert.deepEqual(q.items[0]!.missingLanguages, ["es", "pt-BR", "de", "fr"]);

  const reloaded = await readDubQueue(dir);
  assert.equal(reloaded.eligibleCount, 1);

  const card = await computeNorthStarScorecard(db, { now, knownWatchHours365d: 500 });
  const msg = formatNorthStarDiscord(card);
  assert.match(msg, /Pulse North Star Scorecard/);
  assert.match(msg, /Watch Hours/);

  await db.close();
  await fs.rm(dir, { recursive: true, force: true });
});
