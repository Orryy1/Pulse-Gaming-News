// ARCHIVE_LONGPLAYS in the gather before the render: each archive.org call takes at most its share of the gather's
// time, and a call past it is stopped with nothing kept (final review, 11 Dec 2026: 20 minutes a call let two or three
// old games spend GATHER_MAX_MINUTES, and a timed-out call kept cutting and adding clips after the gather moved on).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_GATHER_CALL_MS,
  ARCHIVE_GATHER_MIN_MS,
  archiveEntriesLeft,
  archiveGatherCallMs,
  gatherLongEntryMedia,
  type Services,
} from "../src/pipeline.ts";
import { GatherBudget } from "../src/assets/gatherbudget.ts";
import type { VisualAsset } from "../src/assets/steam.ts";
import { runCapped } from "../src/lib/child.ts";
import { goodScript, testConfig, tmpDir } from "./helpers.ts";

test("archive gather: a call's time is its share of what is left, five minutes at most", () => {
  assert.equal(archiveGatherCallMs(undefined, 3), ARCHIVE_GATHER_CALL_MS);
  assert.equal(archiveGatherCallMs(45 * 60_000, 15), 3 * 60_000);
  assert.equal(archiveGatherCallMs(45 * 60_000, 3), ARCHIVE_GATHER_CALL_MS);
  assert.equal(archiveGatherCallMs(10 * 60_000, 0), ARCHIVE_GATHER_CALL_MS);
  assert.equal(archiveGatherCallMs(0, 2), 0);
});

test("archive gather: the time is shared only among the old games still to come", () => {
  const entries = [{ year: 1993 }, { year: 2015 }, { year: 1998 }, { year: 2020 }, {}];
  assert.equal(archiveEntriesLeft(entries, 0), 2);
  assert.equal(archiveEntriesLeft(entries, 1), 1);
  assert.equal(archiveEntriesLeft(entries, 3), 1, "at least one");
});

test("archive gather: a call's cut is killed when its caller stops it", async () => {
  const stop = new AbortController();
  const started = Date.now();
  setTimeout(() => stop.abort(), 200);
  await assert.rejects(runCapped(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { timeout: 60_000, signal: stop.signal }));
  assert.ok(Date.now() - started < 20_000, "the child was killed, not waited for");
});

type ArchiveOpts = Parameters<NonNullable<Services["archiveClips"]>>[0];

async function gatherWith(
  archive: (o: ArchiveOpts, clock: { now: number }) => Promise<Array<VisualAsset & { credit: string }>>,
  maxMinutes: number,
  entriesLeft: number,
) {
  const dir = await tmpDir();
  const base = goodScript();
  const script = {
    ...base,
    evergreen_format: "ranking" as const,
    runtime: "long" as const,
    beats: [{ ...base.beats[0]!, narration: "You start in a maze. The ghosts chase you. The fruit is worth points." }],
    entries: [
      {
        rank: 1,
        game_title: "Pac-Man",
        steam_search_term: "",
        year: 1980,
        platforms: "Arcade",
        moments: [
          { show: "the maze", keywords: ["maze"] },
          { show: "the ghosts", keywords: ["ghosts"] },
          { show: "the fruit", keywords: ["fruit"] },
        ],
      },
    ],
  } as never;
  const clock = { now: 1_000_000 };
  const budget = new GatherBudget(maxMinutes, undefined, () => clock.now);
  const seen: ArchiveOpts[] = [];
  const s = {
    cfg: testConfig(dir, { footage: true }),
    findGame: async () => undefined,
    fetchArt: async () => [],
    fetchClips: async () => [],
    fetchOfficialMedia: async () => ({ clips: [], stills: [] }),
    judgeFootage: async () => true,
    ownClips: async () => [],
    archiveClips: async (o: ArchiveOpts) => {
      seen.push(o);
      return archive(o, clock);
    },
  } as unknown as Services;
  const clips: Parameters<typeof gatherLongEntryMedia>[6] = [];
  await gatherLongEntryMedia(s, script, (script as { entries: never[] }).entries[0]!, 0, dir, [], clips, budget, entriesLeft);
  return { seen, clips };
}

const clip = (): VisualAsset & { credit: string } => ({
  kind: "clip",
  file: "archive_0.mp4",
  sourceUrl: "https://archive.org/details/x",
  provenance: "archive.org longplay",
  durationSeconds: 4,
  credit: "GAMEPLAY: X",
});

test("archive gather: the call is given its share, and what it finds in time is kept", async () => {
  const { seen, clips } = await gatherWith(async () => [clip()], 45, 15);
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.budgetMs, 3 * 60_000);
  assert.ok(seen[0]!.signal, "the call can be stopped");
  assert.equal(clips.filter((c) => c.credit).length, 1);
});

test("archive gather: a call past its time is stopped, the gather moves on and keeps nothing it brings back", async () => {
  // 10 minutes left across two entries: 5 for this call, which is still matching when its time is up and never answers
  // by itself; the gather must not wait for it.
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let seenSignal: AbortSignal | undefined;
    const run = gatherWith(
      (o) => {
        seenSignal = o.signal;
        return new Promise(() => undefined);
      },
      10,
      2,
    );
    while (!seenSignal) await new Promise((r) => setImmediate(r));
    mock.timers.tick(ARCHIVE_GATHER_CALL_MS);
    const { seen, clips } = await run;
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.budgetMs, ARCHIVE_GATHER_CALL_MS);
    assert.equal(seenSignal.aborted, true);
    assert.equal(clips.filter((c) => c.credit).length, 0);
  } finally {
    mock.timers.reset();
  }
});

test("archive gather: a share too small to cut a window makes no call", async () => {
  const { seen } = await gatherWith(async () => [clip()], (ARCHIVE_GATHER_MIN_MS - 1000) / 60_000, 1);
  assert.equal(seen.length, 0);
});

test("archive gather: clips that come back after the gather's time ran out are not added", async () => {
  const { seen, clips } = await gatherWith(async (_o, clock) => {
    // The gather's budget is spent while the call runs (the gather has moved on to the next entry).
    clock.now += 60 * 60_000;
    return [clip()];
  }, 45, 3);
  assert.equal(seen.length, 1, "the call was made");
  assert.equal(clips.filter((c) => c.credit).length, 0);
});
