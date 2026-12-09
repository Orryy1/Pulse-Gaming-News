import { test } from "node:test";
import assert from "node:assert/strict";
import { testDb, tmpDir } from "./helpers.ts";
import { runPackagingRescueJob } from "../src/analytics/packagingRescue.ts";

// 4-5 Dec 2026: the 4-hourly job failed every run with "column vm.youtube_video_id does not exist".
test("packaging rescue reads the real columns, uses public view captures at their own age, skips twins", async () => {
  const db = await testDb();
  const dir = await tmpDir();
  const pub = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, lane, youtube_video_id, publish_at) VALUES
      ('ep_a','h_a','published','{"headline":"A","items":[]}','{"youtube":{"title":"Why A"},"game_title":"Halo"}','why','vidAAAAAAAA',$1),
      ('ep_b','h_b','published','{"headline":"B","items":[]}','{"youtube":{"title":"Why B"},"game_title":"Halo"}','why','vidBBBBBBBB',$1),
      ('ep_t','h_t','published','{"headline":"T","items":[]}','{"youtube":{"title":"T"}}','twin','vidTTTTTTTT',$1),
      ('ep_f','h_f','failed','{"headline":"F","items":[]}','{"youtube":{"title":"F"}}','news','vidFFFFFFFF',$1)`,
    [pub(20)],
  );
  // Both 20 hours old, both doing 100 views an hour at their 3h capture; newer ctr/curve rows carry 0.
  for (const id of ["ep_a", "ep_b"])
    await db.query(
      `INSERT INTO video_metrics (episode_id, label, captured_at, views, likes, comments, raw) VALUES
        ($1,'1h',$2,100,0,0,'{}'), ($1,'3h',$3,300,0,0,'{}'), ($1,'ctr',$4,0,0,0,'{}'), ($1,'curve_2d',$4,0,0,0,'{}'), ($1,'retention',$4,5000,0,0,'{}')`,
      [id, pub(19), pub(17), pub(0.1)],
    );
  const r = await runPackagingRescueJob({ db, dataDir: dir, apply: false });
  assert.equal(r.checked, 2, "published Pulse videos only, no twin, no failed");
  assert.equal(r.dryRunSuggestions, 0, "a healthy pair is not read as stalled by a stale capture or a ctr row");
  // A video at a third of the other pace, captured at 3h, is suggested; a dry run does not use up its variants.
  await db.query(`UPDATE video_metrics SET views = 100 WHERE episode_id = 'ep_b' AND label = '3h'`);
  await db.query(`UPDATE video_metrics SET views = 30 WHERE episode_id = 'ep_b' AND label = '1h'`);
  const r2 = await runPackagingRescueJob({ db, dataDir: dir, apply: false });
  const r3 = await runPackagingRescueJob({ db, dataDir: dir, apply: false });
  assert.equal(r2.dryRunSuggestions, 1);
  assert.equal(r3.dryRunSuggestions, 1, "still suggested: dry runs are not attempts");
  await db.close();
});

import { countProducing, producingHolders } from "../src/episodes.ts";
test("the seat holders listed are exactly what countProducing counts", async () => {
  const db = await testDb();
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, next_attempt_at) VALUES
      ('s1','h1','voiced','{}','why',NULL), ('s2','h2','rendered','{}','news',NULL),
      ('s3','h3','voiced','{}','why', now() + interval '3 hours'), ('s4','h4','scripted','{}','longform',NULL),
      ('s5','h5','failed','{}','news',NULL)`,
  );
  const h = await producingHolders(db);
  assert.deepEqual(h.map((x) => x.id).sort(), ["s1", "s2"]);
  assert.equal(h.length, await countProducing(db));
  await db.close();
});
