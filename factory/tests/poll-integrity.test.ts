import { test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "../src/db.ts";
import { pollOptions } from "../src/routines.ts";
import { pollBlock, readPoll, recordPollResult } from "../src/social/poll.ts";
import { pollWinnerOf } from "../src/editorial/longrescue.ts";

const at = "2026-11-10T12:00:00.000Z";
const now = new Date("2026-11-12T12:00:00Z");
const options = [{ name: "Halo", percent: 60 }, { name: "Portal", percent: 40 }];

test("reject incomplete polls, coercion, repeated choices and impossible totals", () => {
  for (const percent of [null, true, false, [], "", " ", "0x3c", {}, "60%"]) {
    assert.throws(() => pollOptions(JSON.stringify({ options: [{ name: "Halo", percent }, options[1]] })));
  }
  for (const bad of [
    [options[0], { name: " hALo ", percent: 40 }],
    [{ name: "Half Life", percent: 40 }, { name: "Half  Life", percent: 60 }],
    [options[0], { name: "Portal", percent: 23 }],
    [options[0], { name: "Portal", percent: 60 }],
    [options[0], { name: "Portal\n", percent: 40 }],
    [...options, null],
  ]) assert.throws(() => pollOptions(JSON.stringify({ options: bad })));
});

test("keep legitimate numeric text and whole-percent rounding from Studio", () => {
  const rounded = [
    { name: "A", percent: "33" },
    { name: "B", percent: 33 },
    { name: "C", percent: 33 },
  ];
  assert.deepEqual(pollOptions(JSON.stringify({ options: rounded })).map((o) => o.percent), [33, 33, 33]);
});

test("a tie never turns into a winner by input order", () => {
  const tied = { at, options: options.map((o) => ({ ...o, percent: 50 })) };
  assert.equal(pollWinnerOf(tied, now), undefined);
  assert.equal(pollBlock(tied, now), "");
});

test("topic selector and demand notes agree on the timestamp and freshness boundary", () => {
  for (const bad of ["tomorrow", "2026-11-13T00:00:00Z", "2026-10-29T11:59:59Z", "2026-11-11", "2026-10-31T25:00:00Z"]) {
    assert.equal(pollWinnerOf({ at: bad, options }, now), undefined);
    assert.equal(pollBlock({ at: bad, options }, now), "");
  }
  const fresh = { at: "2026-10-29T12:00:00Z", options };
  assert.deepEqual(pollWinnerOf(fresh, now), options[0]);
  assert.match(pollBlock(fresh, now), /Halo 60%/);
});

test("malformed stored data cannot steer topics or replace an earlier result", async () => {
  let writes = 0;
  const invalid = { at, options: [options[0]!, options[0]!] };
  const db = { query: async (sql: string) => {
    if (sql.includes("INSERT")) writes++;
    return [{ value: JSON.stringify(invalid) }];
  }} as unknown as Db;
  assert.equal(await readPoll(db), undefined);
  await assert.rejects(recordPollResult(db, invalid));
  assert.equal(writes, 0);
});
