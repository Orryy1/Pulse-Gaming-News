import test from "node:test";
import assert from "node:assert/strict";
import { steamTopUp, TOPUP_STEAM_SCREENS } from "../src/assets/steamtopup.ts";
import type { VisualAsset } from "../src/assets/steam.ts";

const art = (kind: string, n: number): VisualAsset =>
  ({ kind, file: `assets/${kind}_${n}.jpg`, sourceUrl: `https://cdn.steamstatic.com/${kind}_${n}.jpg`, provenance: 'Steam store asset for "X" (app 1)' }) as VisualAsset;
const fetched = [art("hero", 0), art("capsule", 1), art("logo", 2), art("screenshot", 3), art("screenshot", 4)];
const unix = (f: string) => f.replace(/\\/g, "/");

test("adds screenshots and hero art only, under the chapter's topup folder", async () => {
  let asked = 0;
  const got = await steamTopUp({
    dir: "/ep",
    withText: async () => new Set<number>(),
    entry: 2,
    held: [{ file: "entry_2/assets/igdb-a.jpg", provenance: "IGDB", kind: "screenshot" }],
    findApp: async () => 1,
    fetchArt: async (_a, dir, max) => {
      asked = max;
      assert.equal(unix(dir).endsWith("/ep/entry_2/topup"), true);
      return fetched;
    },
  });
  assert.equal(asked, TOPUP_STEAM_SCREENS);
  assert.deepEqual(got.map((a) => unix(a.file)), [
    "entry_2/topup/assets/hero_0.jpg",
    "entry_2/topup/assets/screenshot_3.jpg",
    "entry_2/topup/assets/screenshot_4.jpg",
  ]);
});

test("a chapter that already holds Steam screenshots, or has no Steam page, gets nothing", async () => {
  const held = [{ file: "entry_0/assets/screenshot_1.jpg", provenance: 'Steam store asset for "X"', kind: "screenshot" }];
  const never = async () => {
    throw new Error("must not be asked");
  };
  assert.deepEqual(await steamTopUp({ dir: "/ep", withText: async () => new Set<number>(), entry: 0, held, findApp: never, fetchArt: never }), []);
  assert.deepEqual(await steamTopUp({ dir: "/ep", withText: async () => new Set<number>(), entry: 0, held: [], findApp: async () => undefined, fetchArt: never }), []);
  assert.deepEqual(await steamTopUp({ dir: "/ep", withText: async () => new Set<number>(), entry: 0, held: [], findApp: never, fetchArt: never }), []);
});

test("barred files and addresses stay out", async () => {
  const got = await steamTopUp({
    dir: "/ep",
    withText: async () => new Set<number>(),
    entry: 1,
    held: [],
    barred: { files: ["entry_1/topup/assets/screenshot_3.jpg"], sources: ["https://cdn.steamstatic.com/hero_0.jpg"] },
    findApp: async () => 1,
    fetchArt: async () => fetched,
  });
  assert.deepEqual(got.map((a) => unix(a.file)), ["entry_1/topup/assets/screenshot_4.jpg"]);
});

test("campaign videos get no screenshots, text pictures are dropped, a failed screen adds nothing", async () => {
  const base = { dir: "/ep", entry: 0, held: [], findApp: async () => 1, fetchArt: async () => fetched };
  const none = async () => new Set<number>();
  assert.deepEqual((await steamTopUp({ ...base, campaign: true, withText: none })).map((a) => a.kind), ["hero"]);
  assert.deepEqual((await steamTopUp({ ...base, withText: async () => new Set([0, 1]) })).map((a) => unix(a.file)), [
    "entry_0/topup/assets/screenshot_4.jpg",
  ]);
  const broken = async () => {
    throw new Error("no judge");
  };
  assert.deepEqual(await steamTopUp({ ...base, withText: broken }), []);
});

test("a chapter holding any Steam picture is left alone, and a held address is not added twice", async () => {
  const none = async () => new Set<number>();
  const base = { dir: "/ep", entry: 0, findApp: async () => 1, fetchArt: async () => fetched, withText: none };
  assert.deepEqual(await steamTopUp({ ...base, held: [{ file: "a.jpg", kind: "hero", provenance: 'Steam store asset for "X"' }] }), []);
  const got = await steamTopUp({ ...base, held: [{ file: "b.jpg", sourceUrl: "https://cdn.steamstatic.com/hero_0.jpg" }] });
  assert.deepEqual(got.map((a) => a.kind), ["screenshot", "screenshot"]);
});
