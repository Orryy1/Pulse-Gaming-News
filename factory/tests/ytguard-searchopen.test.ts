// Whether a background search could be answered now (10 Dec 2026): the scene index job asks before a turn that must
// search, so no turn is spent (and no game filed "no-source") while the Data API's background share is used up and
// the anonymous lane is retired.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpDir } from "./helpers.ts";
import * as guard from "../src/lib/ytguard.ts";

const NOW = Date.parse("2026-12-10T18:00:00Z");

async function envWith(
  api: { used: number; background: number },
  extra: NodeJS.ProcessEnv = {},
): Promise<NodeJS.ProcessEnv> {
  const dataDir = await tmpDir();
  fs.mkdirSync(path.join(dataDir, "ytguard"), { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, "ytguard", "state.json"),
    JSON.stringify({ api: { day: guard.pacificDay(NOW), ...api } }),
  );
  // No NODE_TEST_CONTEXT in this env: the guard is active for the check.
  return {
    DATA_DIR: dataDir,
    YT_ANON_LANE: "off",
    YT_API_SEARCHES_PER_DAY: "30",
    YOUTUBE_API_KEY: "k",
    ...extra,
  };
}

test("apiSearchLeft is takeApiSearch's rule without taking", () => {
  const s = guard.guardSettings({ YT_API_SEARCHES_PER_DAY: "30" });
  const root = {
    api: { day: guard.pacificDay(NOW), used: 20, background: 15 },
  } as Parameters<typeof guard.apiSearchLeft>[0];
  assert.equal(
    guard.apiSearchLeft(root, NOW, "background", s),
    false,
    "background's half is used",
  );
  assert.equal(guard.apiSearchLeft(root, NOW, "short", s), true);
  assert.equal(root.api!.used, 20, "nothing taken");
  const spent = {
    api: { day: guard.pacificDay(NOW), used: 30, background: 15 },
  } as typeof root;
  assert.equal(guard.apiSearchLeft(spent, NOW, "short", s), false);
  const yesterday = {
    api: { day: "2026-12-09", used: 30, background: 15 },
  } as typeof root;
  assert.equal(
    guard.apiSearchLeft(yesterday, NOW, "background", s),
    true,
    "a new Pacific day starts afresh",
  );
});

test("backgroundSignedOpen: decideSigned's answer on a copy; the spacing alone counts as open", async () => {
  const dataDir = await tmpDir();
  fs.mkdirSync(path.join(dataDir, "ytguard"), { recursive: true });
  const file = path.join(dataDir, "ytguard", "state.json");
  const env = { DATA_DIR: dataDir, YT_SIGNED_DAILY: "30" };
  const hour = 3_600_000;
  // Four library calls in the last day: the light index's share (30 x 0.3 x 0.5) is used; a movie may still go.
  const aux = [NOW - 20 * hour, NOW - 15 * hour, NOW - 10 * hour, NOW - 5 * hour];
  const lane = { calls: [], backgroundCalls: [], nextAt: 0, dayCalls: aux, dayBackground: aux, dayAux: aux, auxCalls: [] };
  fs.writeFileSync(file, JSON.stringify({ signed: lane }));
  const before = fs.readFileSync(file, "utf8");
  assert.equal(guard.backgroundSignedOpen("library", env, NOW), false);
  assert.equal(guard.backgroundSignedOpen("movie", env, NOW), true);
  assert.equal(fs.readFileSync(file, "utf8"), before, "nothing written");
  // Only the gap after the last call: open (the turn's call waits at most a few minutes' hold).
  fs.writeFileSync(file, JSON.stringify({ signed: { ...lane, dayCalls: [], dayBackground: [], dayAux: [], nextAt: NOW + 120_000 } }));
  assert.equal(guard.backgroundSignedOpen("library", env, NOW), true);
});

test("backgroundSearchOpen: closed when the background share is used and the anonymous lane is retired", async () => {
  assert.equal(
    guard.backgroundSearchOpen(
      await envWith({ used: 30, background: 15 }),
      NOW,
    ),
    false,
  );
  assert.equal(
    guard.backgroundSearchOpen(await envWith({ used: 12, background: 6 }), NOW),
    true,
  );
  assert.equal(
    guard.backgroundSearchOpen(
      await envWith({ used: 12, background: 6 }, { YOUTUBE_API_KEY: "" }),
      NOW,
    ),
    false,
    "no key: the API cannot answer",
  );
  assert.equal(
    guard.backgroundSearchOpen(
      await envWith({ used: 30, background: 15 }, { YT_ANON_LANE: "on" }),
      NOW,
    ),
    true,
    "an open anonymous lane can search",
  );
  assert.equal(
    guard.backgroundSearchOpen(
      { ...(await envWith({ used: 30, background: 15 })), YT_GUARD: "false" },
      NOW,
    ),
    true,
    "no guard, no hold",
  );
});
