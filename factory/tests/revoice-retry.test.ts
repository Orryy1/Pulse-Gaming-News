import { test } from "node:test";
import assert from "node:assert/strict";
import { rejectedRevoice, revoiceRetry } from "../src/adminretry.ts";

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

// 11 Dec 2026: the Ace Combat ranking, rejected by hand after it went on with words cut off.
test("a rejected long video, voiced and never uploaded, is voiced again from its script (revoice=1)", () => {
  const rejected = { status: "rejected", lane: "longform", script_json: { headline: "x" }, youtube_video_id: null };
  assert.deepEqual(rejectedRevoice(rejected), { ok: true });
  assert.equal(rejectedRevoice({ ...rejected, lane: "news" }).ok, false);
  assert.equal(rejectedRevoice({ ...rejected, youtube_video_id: "abc" }).ok, false);
  assert.equal(rejectedRevoice({ ...rejected, status: "failed" }).ok, false);
  assert.equal(rejectedRevoice({ ...rejected, script_json: null }).ok, false);
});

test("a long video that failed after every mend of its narration is voiced again", () => {
  const last_error = 'narration check failed after every mend, to be voiced again: 1:26 "21 missions." came out as "(nothing)"';
  assert.equal(revoiceRetry({ ...base, last_error }), true);
});
