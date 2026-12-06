import { test } from "node:test";
import assert from "node:assert/strict";
import { elevenLabsLongRoom } from "../src/voice/index.ts";

const now = Date.parse("2026-12-05T12:00:00Z");
const reset = Date.parse("2027-01-04T12:00:00Z");

test("a long job only spends what is left beyond the Shorts' days until the reset", () => {
  // 355,545 left, 30 days at 8,000 a day kept (240,000) plus a 10,000 reserve: about 105,000 spendable, 87,500 chars of job.
  const base = { left: 355_545, reserve: 10_000, shortsDailyChars: 8_000, resetAt: reset, now };
  assert.deepEqual(elevenLabsLongRoom({ ...base, jobChars: 25_000 }), { ok: true, kept: 240_000, days: 30 });
  assert.equal(elevenLabsLongRoom({ ...base, jobChars: 90_000 }).ok, false);
  // Nearer the reset less is kept, so more goes to long videos.
  assert.equal(elevenLabsLongRoom({ ...base, left: 60_000, jobChars: 25_000, now: reset - 2 * 86_400_000 }).ok, true);
});

test("an unknown reset date keeps a full month for the Shorts", () => {
  const r = elevenLabsLongRoom({ left: 200_000, jobChars: 10_000, reserve: 10_000, shortsDailyChars: 8_000, now });
  assert.equal(r.days, 31);
  assert.equal(r.ok, false);
});

test("off (0 a day) keeps nothing beyond the reserve", () => {
  assert.equal(elevenLabsLongRoom({ left: 50_000, jobChars: 30_000, reserve: 10_000, shortsDailyChars: 0, resetAt: reset, now }).ok, true);
});

import { lacksNarrator } from "../src/narratorwait.ts";
test("a long video refused for the Shorts' sake waits for a narrator when the local voice is down too", () => {
  const msg =
    "no narrator available (elevenlabs: ElevenLabs keeps 240000 characters for the Shorts until its reset (355545 left), so a long video waits for the local voice; local: local voice server is not running at http://127.0.0.1:8765)";
  assert.equal(lacksNarrator(msg), true);
});
