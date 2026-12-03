// The Studio routines' work check asks a page again when the PC-to-Mac link drops (2 Dec 2026, queue item 86).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchRetry, PAGE_BUDGET_MS } from "../src/handsoff/studiogate.ts";

function rig() {
  let now = 0;
  const slept: number[] = [];
  return {
    slept,
    pass: (ms: number) => (now += ms),
    o: { clock: () => now, sleep: async (ms: number) => void (slept.push(ms), (now += ms)) },
  };
}

test("a dropped link is tried again and the answer comes back", async () => {
  const r = rig();
  let n = 0;
  const out = await fetchRetry(async () => {
    if (++n < 3) throw new TypeError("fetch failed");
    return "page";
  }, r.o);
  assert.equal(out, "page");
  assert.deepEqual(r.slept, [5_000, 15_000]);
});

test("a link that stays down fails with its own error inside the budget", async () => {
  const r = rig();
  let n = 0;
  await assert.rejects(
    fetchRetry(async () => {
      n++;
      throw new TypeError("fetch failed");
    }, r.o),
    /fetch failed/,
  );
  assert.equal(n, 4);
  assert.ok(r.o.clock() <= PAGE_BUDGET_MS);
});

test("slow failures never run past the budget, and each try is given only what is left", async () => {
  const r = rig();
  const given: number[] = [];
  await assert.rejects(
    fetchRetry(async (ms) => {
      given.push(ms);
      r.pass(40_000);
      throw new TypeError("fetch failed");
    }, r.o),
  );
  assert.deepEqual(given, [90_000, 45_000]);
  assert.ok(r.o.clock() <= PAGE_BUDGET_MS);
});

test("an answer with an error status, or a timed-out try, is not asked again", async () => {
  let n = 0;
  assert.equal((await fetchRetry(async () => (n++, { ok: false, status: 500 }), rig().o)).status, 500);
  await assert.rejects(
    fetchRetry(async () => {
      n++;
      throw new DOMException("timed out", "TimeoutError");
    }, rig().o),
  );
  assert.equal(n, 2);
});
