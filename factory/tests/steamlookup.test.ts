// STEAM_LOOKUP_RETRY: a refused Steam request is not "not on Steam" (Half-Life ranking, 4 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { findSteamApp } from "../src/assets/steam.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const HL2 = { items: [{ type: "app", id: 220, name: "Half-Life 2" }] };

/** Answers each call from the list in turn: a number is that refusal, "down" a network fault. */
function steam(answers: unknown[]) {
  const urls: string[] = [];
  return {
    urls,
    fetch: async (url: string) => {
      urls.push(url);
      const a = answers.shift();
      if (a === "down") throw new Error("socket hang up");
      return typeof a === "number" ? json({}, a) : json(a);
    },
  };
}
const details = (id: number) => ({ [id]: { data: { name: id === 380 ? "Half-Life 2: Episode One" : "Half-Life 2", movies: [{}] } } });
// Each test has its own clock, hours apart, so one test's cool-off never reaches the next.
let hour = 0;
const clock = () => {
  const at = ++hour * 3_600_000;
  return () => at;
};

test("without the setting a refusal is one try and no game, as before", async () => {
  const s = steam([403]);
  assert.equal(await findSteamApp("Half-Life 2", { fetch: s.fetch }), undefined);
  assert.equal(s.urls.length, 1);
});

test("a refused search and a refused page are asked again", async () => {
  const s = steam([403, HL2, 429, details(220)]);
  const slept: number[] = [];
  const app = await findSteamApp("Half-Life 2", {
    retrySeconds: [20, 60], fetch: s.fetch, sleep: async (ms) => void slept.push(ms), now: clock(),
  });
  assert.equal(app?.appId, 220);
  assert.equal(app?.details.movies.length, 1);
  assert.deepEqual(slept, [20_000, 20_000]);
});

test("a network fault is asked again", async () => {
  const s = steam(["down", HL2, details(220)]);
  const app = await findSteamApp("Half-Life 2", { retrySeconds: [1], fetch: s.fetch, sleep: async () => {}, now: clock() });
  assert.equal(app?.appId, 220);
});

test("after a lookup refused through every wait, the next asks only once", async () => {
  const now = clock();
  const slept: number[] = [];
  const o = { retrySeconds: [1, 2], sleep: async (ms: number) => void slept.push(ms), now };
  const first = steam([403, 403, 403]);
  assert.equal(await findSteamApp("Half-Life 2", { ...o, fetch: first.fetch }), undefined);
  assert.equal(first.urls.length, 3);
  const second = steam([403]);
  assert.equal(await findSteamApp("Half-Life 2", { ...o, fetch: second.fetch }), undefined);
  assert.equal(second.urls.length, 1);
  assert.equal(slept.length, 2);
});

test("a page Steam's search no longer lists is asked for by its id", async () => {
  const only = { items: [{ type: "app", id: 323150, name: "Half-Life 2: Episode One Soundtrack" }] };
  const s = steam([only, details(380)]);
  const app = await findSteamApp("Half-Life 2: Episode One", { retrySeconds: [1], fetch: s.fetch, now: clock() });
  assert.equal(app?.appId, 380);
  assert.match(s.urls[1]!, /appids=380&/);
  const off = steam([only]);
  assert.equal(await findSteamApp("Half-Life 2: Episode One", { fetch: off.fetch }), undefined);
});

test("waiting stops once the process has waited five minutes in a quarter of an hour", async () => {
  const now = clock();
  const slept: number[] = [];
  const o = { retrySeconds: [100], sleep: async (ms: number) => void slept.push(ms), now };
  // Each lookup is refused once and then answers, so the cool-off never starts.
  for (let i = 0; i < 4; i++) await findSteamApp("Half-Life 2", { ...o, fetch: steam([429, HL2, details(220)]).fetch });
  assert.equal(slept.length, 3);
});

test("a page asked for by id that names another game is refused", async () => {
  const s = steam([{ items: [] }, { 380: { data: { name: "Half-Life 2" } } }]);
  assert.equal(await findSteamApp("Half-Life 2: Episode One", { retrySeconds: [1], fetch: s.fetch, now: clock() }), undefined);
});

// LONG_FOOTAGE_PRECHECK (review, 11 Dec 2026): the precheck's strict lookup tells "Steam refused" from "no page".
test("strict: a refused search or page throws; a real 'no such game' is still no game", async () => {
  await assert.rejects(findSteamApp("Half-Life 2", { fetch: steam([429]).fetch, strict: true, now: clock() }), /HTTP 429/);
  await assert.rejects(findSteamApp("Half-Life 2", { fetch: steam([HL2, 503]).fetch, strict: true, now: clock() }), /HTTP 503/);
  await assert.rejects(findSteamApp("Half-Life 2", { fetch: steam(["down"]).fetch, strict: true, now: clock() }), /hang up/);
  assert.equal(await findSteamApp("No Such Game", { fetch: steam([{ items: [] }]).fetch, strict: true, now: clock() }), undefined);
  // Without strict the same refusal is "no page", as before.
  assert.equal(await findSteamApp("Half-Life 2", { fetch: steam([429]).fetch, now: clock() }), undefined);
});
