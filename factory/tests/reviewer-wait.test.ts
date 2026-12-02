import assert from "node:assert/strict";
import { test } from "node:test";
import { getEpisode } from "../src/episodes.ts";
import type { Services } from "../src/pipeline.ts";
import { lacksReviewer, reviewerRetryAt } from "../src/reviewerwait.ts";
import { goodScript, testDb, testConfig, tmpDir } from "./helpers.ts";

// The message is the one in the Mac's log of 30 Nov 2026.
const CIRCUIT = "codex circuit open until 2026-11-30T22:11:58.533Z (codex runner exit 1: RuntimeError: usage limit)";

test("only an absent writer counts as waiting", () => {
  assert.equal(lacksReviewer("selected", CIRCUIT), true);
  assert.equal(lacksReviewer("scripted", CIRCUIT), true);
  // The render step and uploads keep their three tries, as does any other fault.
  assert.equal(lacksReviewer("voiced", CIRCUIT), false);
  assert.equal(lacksReviewer("voiced", "Incomplete ChatGPT shot review"), false);
  assert.equal(lacksReviewer("uploading", CIRCUIT), false);
  assert.equal(lacksReviewer("selected", "fetch failed (ECONNRESET)"), false);
});

test("the next try follows the circuit, within five and thirty minutes", () => {
  const at = (iso: string) => reviewerRetryAt(CIRCUIT, new Date(iso)).toISOString();
  assert.equal(at("2026-11-30T20:00:00.000Z"), "2026-11-30T20:30:00.000Z");
  assert.equal(at("2026-11-30T22:00:00.000Z"), "2026-11-30T22:12:58.533Z");
  assert.equal(at("2026-11-30T22:11:00.000Z"), "2026-11-30T22:16:00.000Z");
});

async function run(reviewerWaitHours: number, tries: number, slotAt: string | null = null, lane = "news") {
  const { advance } = await import("../src/pipeline.ts");
  const db = await testDb();
  let clock = new Date("2026-11-30T20:00:00Z");
  const s = {
    db,
    cfg: testConfig(await tmpDir(), { reviewerWaitHours }),
    now: () => clock,
    notify: async () => true,
    // The step's first outside call fails the way it did on 30 Nov.
    synthesise: async () => {
      throw new Error(CIRCUIT);
    },
  } as unknown as Services;
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, lane, slot_at)
     VALUES ('ep_w', 'h_w', 'scripted', '{"headline":"A Short","items":[]}', $1, $3, $2)`,
    [JSON.stringify(goodScript()), slotAt, lane],
  );
  for (let i = 0; i < tries; i++) {
    await advance(s, (await getEpisode(db, "ep_w"))!);
    clock = new Date(clock.getTime() + 31 * 60_000);
  }
  const ep = (await getEpisode(db, "ep_w"))!;
  await db.close();
  return ep;
}

test("a Short with no writer keeps its tries while it waits", async () => {
  const ep = await run(8, 6);
  assert.equal(ep.last_error, CIRCUIT);
  assert.equal(ep.status, "scripted");
  assert.equal(ep.attempts, 0);
});

test("past the wait it fails after its three tries, as before", async () => {
  assert.equal((await run(1, 8)).status, "failed");
});

test("with the setting off the tries are spent at once", async () => {
  assert.equal((await run(0, 3)).status, "failed");
});

test("close to its slot a Short stops waiting, so the slot can be refilled", async () => {
  assert.equal((await run(8, 3, "2026-11-30T21:00:00Z")).status, "failed");
  assert.equal((await run(8, 3, "2026-12-01T09:00:00Z")).attempts, 0);
});

test("breaking news is never held back", async () => {
  assert.equal((await run(8, 3, null, "news_breaking")).status, "failed");
});

test("the hourly watch does not call a waiting Short stuck", async () => {
  const { stuckFaults } = await import("../src/handsoff/pulsewatch.ts");
  const ep = (hoursOld: number, last_error: string | null) =>
    ({ id: "ep_w", status: "selected", lane: "news", last_error, created_at: new Date(Date.parse("2026-11-30T20:00:00Z") - hoursOld * 3_600_000).toISOString() }) as never;
  const count = (e: never) => stuckFaults([e], {}, new Date("2026-11-30T20:00:00Z")).faults.length;
  assert.equal(count(ep(5, CIRCUIT)), 0);
  assert.equal(count(ep(5, null)), 1);
  assert.equal(count(ep(9, CIRCUIT)), 1);
});
