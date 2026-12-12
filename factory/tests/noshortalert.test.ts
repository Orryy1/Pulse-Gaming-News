// The no-Short alert (src/noshortalert.ts): 7 Dec 2026 it fired four times in 38 minutes as the factory restarted, and
// quoted a long-form episode's raw API error body as if a Short were broken.
import test from "node:test";
import assert from "node:assert/strict";
import { testDb } from "./helpers.ts";
import { claimNoShortCheck, noShortAlert, plainError } from "../src/noshortalert.ts";
import type { Db } from "../src/db.ts";

const API_LIMIT =
  '400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."},"request_id":"req_011Cho9TokzXqdfDdQUYcvCQ"}';

async function add(
  db: Db,
  id: string,
  o: {
    lane: string;
    status: string;
    created: string;
    updated?: string;
    publishAt?: string;
    error?: string;
    headline?: string;
  },
) {
  await db.query(
    `INSERT INTO episodes (id, story_hash, story_json, script_json, status, lane, last_error, created_at, updated_at, publish_at)
     VALUES ($1, $1, '{}', $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      o.headline ? JSON.stringify({ headline: o.headline }) : null,
      o.status,
      o.lane,
      o.error ?? null,
      o.created,
      o.updated ?? o.created,
      o.publishAt ?? null,
    ],
  );
}

test("plainError: an API body gives its message, in one line, never the JSON", () => {
  assert.equal(
    plainError(API_LIMIT),
    "API error 400: You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.",
  );
  assert.equal(
    plainError("fetch failed (ECONNRESET)"),
    "fetch failed (ECONNRESET)",
  );
  assert.equal(plainError(null), "");
  assert.ok(plainError("x".repeat(500)).length <= 200);
  assert.doesNotMatch(plainError(API_LIMIT), /type|request_id|\{/);
});

test("no-Short alert: once a day after the window, whatever the restarts", async () => {
  const db = await testDb();
  const at = (t: string) => new Date(`2026-12-07T${t}:00Z`);
  assert.equal(
    await claimNoShortCheck(db, 22, at("21:55")),
    undefined,
    "not before the window closes",
  );
  assert.equal(await claimNoShortCheck(db, 22, at("22:00")), "2026-12-07");
  // A restart at 22:17, 22:29 and 22:38 (the crash loop of 7 Dec): already claimed today.
  for (const t of ["22:17", "22:29", "22:38", "23:55"])
    assert.equal(await claimNoShortCheck(db, 22, at(t)), undefined, t);
  assert.equal(
    await claimNoShortCheck(db, 22, new Date("2026-12-08T22:05:00Z")),
    "2026-12-08",
    "the next day it runs again",
  );
  // Two processes racing for one day: only one wins.
  const both = await Promise.all([
    claimNoShortCheck(db, 22, new Date("2026-12-09T22:00:00Z")),
    claimNoShortCheck(db, 22, new Date("2026-12-09T22:00:00Z")),
  ]);
  assert.deepEqual(both.filter(Boolean), ["2026-12-09"]);
  await db.close();
});

test("no-Short alert: names the newest Short and how the window's Shorts ended, never a long video", async () => {
  const db = await testDb();
  const now = new Date("2026-12-07T22:17:00Z");
  // A long video published in the window is not a Short.
  await add(db, "ep_long_pub", {
    lane: "longform",
    status: "published",
    created: "2026-12-07T08:00:00Z",
    publishAt: "2026-12-07T18:00:00Z",
  });
  // A Short published three days ago whose row was touched today did not go out today.
  await add(db, "ep_old", {
    lane: "news",
    status: "published",
    created: "2026-12-04T10:00:00Z",
    publishAt: "2026-12-04T16:00:00Z",
    updated: "2026-12-07T20:00:00Z",
  });
  await add(db, "ep_a", {
    lane: "news",
    status: "failed",
    created: "2026-12-07T01:00:00Z",
    error: "fetch failed (ECONNRESET)",
    headline: "First",
  });
  await add(db, "ep_b", {
    lane: "evergreen",
    status: "failed",
    created: "2026-12-07T05:00:00Z",
    error: "fetch failed (ECONNRESET)",
  });
  await add(db, "ep_c", {
    lane: "news",
    status: "rejected",
    created: "2026-12-07T09:00:00Z",
    error: "too thin",
  });
  await add(db, "ep_d", {
    lane: "news_breaking",
    status: "selected",
    created: "2026-12-07T21:30:00Z",
    error: API_LIMIT,
    headline: "Big reveal",
  });
  // The newest episode of all is a long video waiting on the same limit: it is not the Short named.
  await add(db, "ep_long", {
    lane: "longform",
    status: "selected",
    created: "2026-12-07T22:06:00Z",
    error: API_LIMIT,
  });
  const note = await noShortAlert(db, now);
  assert.ok(note);
  assert.equal(note.title, "No Short published in the last 26 hours");
  assert.match(
    note.detail,
    /Newest Short: "Big reveal" \(news_breaking, ep_d\), still in progress \(selected\), retrying after: API error 400: You have reached your specified API usage limits/,
  );
  assert.match(
    note.detail,
    /Shorts started in the last 26 hours: 4 \(1 in progress, 1 rejected, 2 failed\)\./,
  );
  assert.match(
    note.detail,
    /Most common stop \(2x\): fetch failed \(ECONNRESET\)/,
  );
  assert.doesNotMatch(note.detail, /ep_long|"type":"error"/);
  // A Short that went out (or is scheduled to) in the window: no alert.
  await add(db, "ep_out", {
    lane: "cutdown",
    status: "published",
    created: "2026-12-07T12:00:00Z",
    publishAt: "2026-12-07T23:30:00Z",
  });
  assert.equal(await noShortAlert(db, now), undefined);
  await db.close();
});

test("no-Short alert: with no Short started in the window it says so and names the last one", async () => {
  const db = await testDb();
  await add(db, "ep_x", {
    lane: "news",
    status: "failed",
    created: "2026-12-01T10:00:00Z",
    error: "QA failed: frame 3",
  });
  const note = await noShortAlert(db, new Date("2026-12-07T22:00:00Z"));
  assert.ok(note);
  assert.match(
    note.detail,
    /Newest Short: ep_x \(news\), failed: QA failed: frame 3\./,
  );
  assert.match(note.detail, /No Short was started in the last 26 hours\./);
  const empty = await testDb();
  assert.match(
    (await noShortAlert(empty, new Date("2026-12-07T22:00:00Z")))!.detail,
    /No Shorts yet\./,
  );
  await db.close();
  await empty.close();
});

test("no-Short alert: a Short without a go-live time counts by its upload, not a later row update", async () => {
  const db = await testDb();
  const now = new Date("2026-12-07T22:00:00Z");
  // Uploaded on 5 Dec with no publish_at (a breaking Short), its row touched today: it is not today's Short.
  await add(db, "ep_old", {
    lane: "cutdown",
    status: "published",
    created: "2026-12-05T10:00:00Z",
    updated: "2026-12-07T20:00:00Z",
  });
  await db.query(
    `INSERT INTO events (episode_id, kind, detail, created_at) VALUES ($1, 'uploaded', '{}', $2)`,
    ["ep_old", "2026-12-05T11:00:00Z"],
  );
  assert.ok(await noShortAlert(db, now), "an old upload does not hide a day without Shorts");
  // One uploaded this evening with no publish_at: no alert.
  await add(db, "ep_new", {
    lane: "cutdown",
    status: "published",
    created: "2026-12-07T18:00:00Z",
  });
  await db.query(
    `INSERT INTO events (episode_id, kind, detail, created_at) VALUES ($1, 'uploaded', '{}', $2)`,
    ["ep_new", "2026-12-07T19:00:00Z"],
  );
  assert.equal(await noShortAlert(db, now), undefined);
  await db.close();
});
