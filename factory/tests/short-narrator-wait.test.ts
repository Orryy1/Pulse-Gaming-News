import assert from "node:assert/strict";
import { test } from "node:test";
import { getEpisode } from "../src/episodes.ts";
import type { Services } from "../src/pipeline.ts";
import { shortNarratorWaitHours } from "../src/narratorwait.ts";
import { goodScript, testDb, testConfig, tmpDir } from "./helpers.ts";

// The message is the one in the Mac's log of 3 Dec 2026.
const NO_VOICE =
  "no narrator available (elevenlabs: ElevenLabs has 1015 characters left this month; local: local voice server is not running at http://10.77.0.1:8766)";

async function run(hours: number, tries: number, lane = "news", slotAt: string | null = null, message = NO_VOICE) {
  const { advance } = await import("../src/pipeline.ts");
  const db = await testDb();
  let clock = new Date("2026-12-03T20:00:00Z");
  const s = {
    db,
    cfg: testConfig(await tmpDir(), { shortNarratorWaitHours: hours, shortMediaBeforeVoice: false }),
    now: () => clock,
    notify: async () => true,
    synthesise: async () => {
      throw new Error(message);
    },
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, lane, slot_at)
     VALUES ('ep_v', 'h_v', 'scripted', '{"headline":"A Short","items":[]}', $1, $2, $3)`,
    [JSON.stringify(goodScript()), lane, slotAt],
  );
  for (let i = 0; i < tries; i++) {
    await advance(s, (await getEpisode(db, "ep_v"))!);
    clock = new Date(clock.getTime() + 16 * 60_000);
  }
  const ep = (await getEpisode(db, "ep_v"))!;
  await db.close();
  return ep;
}

test("a Short with no narrator keeps its tries while it waits, whatever its slot", async () => {
  const ep = await run(24, 8, "news", "2026-12-03T21:00:00Z");
  assert.equal(ep.status, "scripted");
  assert.equal(ep.attempts, 0);
  assert.equal(ep.last_error, NO_VOICE);
});

test("past the wait it fails after its three tries, as before", async () => {
  assert.equal((await run(1, 9)).status, "failed");
});

test("with the setting off the tries are spent at once", async () => {
  assert.equal((await run(0, 3)).status, "failed");
});

test("any other narration fault is not waited for", async () => {
  const ep = await run(24, 3, "news", null, "no narrator available (elevenlabs: ElevenLabs HTTP 401: bad key)");
  assert.equal(ep.status, "failed");
});

test("breaking news waits three hours at most", async () => {
  assert.equal(shortNarratorWaitHours("news_breaking", 24), 3);
  assert.equal(shortNarratorWaitHours("news_breaking", 0), 0);
  assert.equal(shortNarratorWaitHours("evergreen", 24), 24);
  assert.equal((await run(24, 8, "news_breaking")).attempts, 0);
  assert.equal((await run(24, 18, "news_breaking")).status, "failed");
});

test("the hourly watch does not call a waiting Short stuck", async () => {
  const { stuckFaults } = await import("../src/handsoff/pulsewatch.ts");
  const count = (hoursOld: number) =>
    stuckFaults(
      [{ id: "ep_v", status: "scripted", lane: "news", last_error: NO_VOICE, created_at: new Date(Date.parse("2026-12-03T20:00:00Z") - hoursOld * 3_600_000).toISOString() }] as never,
      {},
      new Date("2026-12-03T20:00:00Z"),
    ).faults.length;
  assert.equal(count(5), 0);
  assert.equal(count(9), 1);
});
