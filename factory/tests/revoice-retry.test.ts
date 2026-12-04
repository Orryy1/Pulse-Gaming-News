import { test } from "node:test";
import assert from "node:assert/strict";
import { revoiceRetry } from "../src/adminretry.ts";

const lacked =
  "no narrator available (elevenlabs: ElevenLabs has 8879 characters left this month; local: local voice server is not running at http://10.77.0.1:8766)";
const base = { status: "failed", lane: "longform", assets_json: {}, script_json: { headline: "x" }, last_error: lacked };

test("a written long video that only lacked a narrator is voiced again", () => {
  assert.equal(revoiceRetry(base), true);
  assert.equal(revoiceRetry({ ...base, assets_json: null }), true);
});

test("anything else is not", () => {
  assert.equal(revoiceRetry({ ...base, lane: "news" }), false);
  assert.equal(revoiceRetry({ ...base, status: "scripted" }), false);
  assert.equal(revoiceRetry({ ...base, script_json: null }), false);
  assert.equal(revoiceRetry({ ...base, assets_json: { audio: "a.mp3" } }), false);
  assert.equal(revoiceRetry({ ...base, last_error: "no narrator available (elevenlabs: 401 Unauthorized)" }), false);
  assert.equal(revoiceRetry({ ...base, last_error: null }), false);
});

// 4 Dec 2026: the Half-Life ranking, garbled three times by the backup voice.
test("so is one whose takes came out wrong", () => {
  const last_error = 'narration check failed, voicing again: 0:00 "Nine games" came out as "I am the only"';
  assert.equal(revoiceRetry({ ...base, last_error }), true);
  assert.equal(revoiceRetry({ ...base, last_error, lane: "why" }), false);
  assert.equal(revoiceRetry({ ...base, last_error: "the script failed: narration check failed" }), false);
});
