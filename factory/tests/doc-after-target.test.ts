import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { maybeSelect } from "../src/pipeline.ts";
import type { Services } from "../src/pipeline.ts";
import { getEpisode } from "../src/episodes.ts";
import { isUrgentLong } from "../src/longlane.ts";
import { lacksNarrator } from "../src/narratorwait.ts";
import { goodScript, testDb, testConfig, tmpDir } from "./helpers.ts";

// 24-25 Nov 2026: the documentary failed in the afternoon; with the day's Shorts already made, the selector stopped at
// the Shorts allowance and never reached the documentary lane, so its 19:00 slot passed empty.
test("the day's Shorts allowance used up still lets a due documentary be picked", async () => {
  const db = await testDb();
  const data = await tmpDir();
  const runFile = path.join(data, "run.json");
  await fs.writeFile(
    runFile,
    JSON.stringify([
      {
        kind: "doc",
        date: "2026-11-21",
        slot: "17:00",
        make_hours_before: 16,
        title: "The Story of a Game",
        franchise: "Grand Theft Auto V",
        wiki: "Grand Theft Auto V",
        angle: "How it was made",
      },
    ]),
  );
  // Today's one allowed Short is already made (created now, so it counts on today's date).
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane)
     VALUES ('ep_short_today', 'h_short_today', 'published', '{"headline":"A Short","items":[]}', 'news')`,
  );
  const cfg = testConfig(data, {
    dailyTarget: 1,
    longformEnabled: true,
    docEnabled: true,
    docBreakoutPicker: false,
    docWeeks: [],
    surplusDocDays: [],
    shortRunFile: runFile,
  });
  const s = {
    db,
    cfg,
    now: () => new Date("2026-11-21T02:00:00Z"),
    notify: async () => true,
    discover: async () => [],
  } as unknown as Services;
  const id = await maybeSelect(s);
  assert.ok(id, "a documentary was picked past the Shorts allowance");
  const ep = (await getEpisode(db, id!))!;
  assert.equal(ep.lane, "longform");
  assert.equal((ep.factcheck_json as { doc?: unknown } | null)?.doc, true);
  await db.close();
});

// Review of the fix: a documentary that fails on the day it was picked must be replaceable that same day (its key was
// the day and franchise, which collided with the failed row, so the replacement was refused).
test("a documentary that failed today is replaced the same day, and a live one is never doubled", async () => {
  const { maybeSelectDocumentary } = await import("../src/pipeline.ts");
  const db = await testDb();
  const data = await tmpDir();
  const runFile = path.join(data, "run.json");
  await fs.writeFile(
    runFile,
    JSON.stringify([
      {
        kind: "doc",
        date: "2026-11-21",
        slot: "17:00",
        make_hours_before: 16,
        title: "The Story of a Game",
        franchise: "Grand Theft Auto V",
        wiki: "Grand Theft Auto V",
        angle: "How it was made",
      },
    ]),
  );
  const cfg = testConfig(data, {
    longformEnabled: true,
    docEnabled: true,
    docBreakoutPicker: false,
    docWeeks: [],
    surplusDocDays: [],
    shortRunFile: runFile,
  });
  const s = {
    db,
    cfg,
    now: () => new Date("2026-11-21T02:00:00Z"),
    notify: async () => true,
  } as unknown as Services;
  const first = await maybeSelectDocumentary(s);
  assert.ok(first);
  assert.equal(await maybeSelectDocumentary(s), undefined, "a live documentary holds its slot");
  await db.query(`UPDATE episodes SET status = 'failed' WHERE id = $1`, [first]);
  const second = await maybeSelectDocumentary(s);
  assert.ok(second, "the failed one is replaced the same day");
  assert.notEqual(second, first);
  assert.equal(await maybeSelectDocumentary(s), undefined, "the replacement is not doubled");
  await db.query(`UPDATE episodes SET status = 'failed' WHERE id = $1`, [second]);
  assert.ok(await maybeSelectDocumentary(s), "and a second failure is replaced too");
  await db.close();
});

// 2 Dec 2026: two documentaries written in one day, neither with a narrator.
test("a written long video waits for a narrator with its tries unspent, and no other documentary is begun", async () => {
  const { advance, maybeSelectDocumentary } = await import("../src/pipeline.ts");
  const db = await testDb();
  const data = await tmpDir();
  const notes: string[] = [];
  // A Wednesday in week one; the slot passes during the test.
  let clock = new Date("2026-12-02T08:00:00Z");
  const cfg = testConfig(data, {
    longformEnabled: true,
    docEnabled: true,
    docBreakoutPicker: false,
    docDays: ["wed"],
    docWeeks: [1, 2, 3, 4, 5],
    docSlot: "19:00",
    surplusDocDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  });
  const s = {
    db,
    cfg,
    now: () => clock,
    notify: async (n: { content: string }) => (notes.push(n.content), true),
    llm: { structured: async () => assert.fail("no topic is asked for while one waits") },
    synthesise: async () => {
      throw new Error("no narrator available (elevenlabs: ElevenLabs has 9521 characters left this month; local: local voice server is not running at http://10.77.0.1:8766)");
    },
  } as unknown as Services;
  const script = JSON.stringify(goodScript());
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, factcheck_json, lane, slot_at)
     VALUES ('ep_doc', 'h_doc', 'scripted', '{"headline":"The Fall and Return","items":[]}', $1, '{"doc":true}', 'longform', '2026-12-02T09:00:00Z')`,
    [script],
  );
  for (let i = 0; i < 4; i++) {
    const ep = (await getEpisode(db, "ep_doc"))!;
    assert.equal(await advance(s, ep), false);
    clock = new Date(clock.getTime() + 31 * 60_000);
  }
  const ep = (await getEpisode(db, "ep_doc"))!;
  if (!/no narrator/.test(ep.last_error ?? "")) assert.fail("stopped elsewhere: " + ep.last_error);
  assert.equal(ep.status, "scripted");
  assert.equal(ep.attempts, 0);
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-12-02T09:00:00.000Z", "its slot stays its own");
  assert.equal(isUrgentLong(ep, clock), false);
  assert.equal(isUrgentLong({ ...ep, last_error: null }, clock), true);
  assert.equal(notes.filter((n) => n.includes("waits for a narrator")).length, 1);
  assert.equal(await maybeSelectDocumentary(s), undefined);
  // Four days on it gives up as before.
  clock = new Date("2027-01-01T08:00:00Z");
  await advance(s, (await getEpisode(db, "ep_doc"))!);
  assert.equal((await getEpisode(db, "ep_doc"))!.attempts, 1);
  await db.close();
});

test("only a true lack of a voice waits: a fault after the voice was bought does not", () => {
  const yes = [
    "no narrator available (elevenlabs: ElevenLabs has 8879 characters left this month; local: local voice server is not running at http://10.77.0.1:8766)",
    "no narrator available (local: local voice server did not become ready within 3 minutes; elevenlabs: ElevenLabs balance unknown (check the API key))",
  ];
  const no = [
    "no narrator available (elevenlabs: ffmpeg exited 1; local: local voice server is not running at http://10.77.0.1:8766)",
    "no narrator available (elevenlabs: ElevenLabs HTTP 401: invalid; local: local voice server is not running at http://10.77.0.1:8766)",
    "no narrator available (elevenlabs: ElevenLabs has 10 characters left this month; local: local voice HTTP 500: boom)",
    "no narrator available ()",
    "QA failed: no narrator available",
  ];
  for (const m of yes) assert.equal(lacksNarrator(m), true, m);
  for (const m of no) assert.equal(lacksNarrator(m), false, m);
});
