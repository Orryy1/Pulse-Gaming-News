// CALLBACK_SHORTS' factory side (src/callbackstep.ts): the GTA VI place a ready callback holds under GAME_DAY_CAP, the
// episode it becomes in its slot, and the pure ffmpeg plans (the voice split, the cut, one review shot a picture run).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { parseGameDayCap } from "../src/gamecap.ts";
import { gameCapCounts, type Services } from "../src/pipeline.ts";
import { createEpisode } from "../src/episodes.ts";
import {
  beatEnds,
  callbackHoldsPlace,
  callbackSlotDue,
  clipFile,
  cutArgs,
  localHhmm,
  reviewShots,
  selectCallback,
  afterDrops,
  barsCrop,
  darkRuns,
  dropSpansArgs,
  flashRuns,
  lowAfterBars,
  lumaFrames,
  spentChains,
  spliceArgs,
  verticalArgs,
} from "../src/callbackstep.ts";
import { testConfig, testDb, tmpDir } from "./helpers.ts";

const caps = parseGameDayCap(
  "GTA VI|GTA 6|Grand Theft Auto VI|Grand Theft Auto 6=1",
);
const src = (outlet: string, url: string) => ({ outlet, url });
const library = {
  chains: [
    {
      id: "scooter-brothers",
      detail: "Scooter Bros",
      kind: "joke",
      angle: "an 18-year-old running joke Rockstar keeps",
      status: "ready",
      links: [
        {
          game: "Grand Theft Auto IV",
          year: 2008,
          fact: "A player yelled scooter brothers at a stranger.",
          status: "verified",
          sources: [
            src("GamesRadar+", "https://www.gamesradar.com/scooter"),
            src("YouTube", "https://www.youtube.com/watch?v=GxKj_CmtHRI"),
          ],
          clip: {
            kind: "youtube",
            id: "GxKj_CmtHRI",
            start: 0,
            end: 8,
            credit: "@AutumnTheCuzzy",
          },
        },
        {
          game: "Grand Theft Auto VI",
          year: 2026,
          fact: "The Scooter Bros app brings your car.",
          status: "verified",
          sources: [
            src("GTA.guide", "https://gta.guide/gta-6/guides/scooter-bros"),
          ],
          clip: { kind: "vod", vod: "v1", start: 10, end: 20 },
        },
      ],
    },
  ],
};

async function setup(over: Record<string, unknown> = {}) {
  const dir = await tmpDir();
  const file = path.join(dir, "callbacks.json");
  await fs.writeFile(file, JSON.stringify(library));
  const cfg = testConfig(dir, {
    gameDayCap: caps,
    timezone: "Europe/London",
    whyEnabled: true,
    whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    whySlots: ["12:00", "18:30"],
    callbackShorts: true,
    callbackSlot: "12:00",
    callbackDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    callbackFile: file,
    ...over,
  });
  const db = await testDb();
  return { dir, cfg, db };
}

async function makeClipsReady(dataDir: string) {
  for (const pin of library.chains[0]!.links.map((l) => ({
    ...l.clip,
    checked: true,
  }))) {
    const f = clipFile(dataDir, pin as never);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, Buffer.alloc(60_000));
  }
}

test("a ready callback holds the day's GTA VI place until its slot passes, and never counts itself", async () => {
  const { dir, cfg, db } = await setup();
  const at = (iso: string) =>
    ({ db, cfg, now: () => new Date(iso) }) as unknown as Services;
  // No clips on disk yet: nothing held, the news keeps its place.
  assert.equal(
    (await gameCapCounts(at("2026-12-05T08:00:00Z"))).get("GTA VI"),
    0,
  );
  await makeClipsReady(dir);
  assert.equal(await callbackHoldsPlace(at("2026-12-05T08:00:00Z")), true);
  assert.equal(
    (await gameCapCounts(at("2026-12-05T08:00:00Z"))).get("GTA VI"),
    1,
  );
  // The callback asking for itself leaves its own place out.
  assert.equal(
    (
      await gameCapCounts(at("2026-12-05T08:00:00Z"), { callbackPlace: false })
    ).get("GTA VI"),
    0,
  );
  // Its slot long past: the place is free again.
  assert.equal(
    (await gameCapCounts(at("2026-12-05T15:30:00Z"))).get("GTA VI"),
    0,
  );
  // Made: it counts once as a Short, and holds nothing more.
  await createEpisode(
    db,
    "cb1",
    {
      hash: "callback:scooter-brothers",
      headline: "GTA 6's Scooter Bros goes back to GTA IV in 2008",
      items: [],
      sources: [],
      hasOfficial: false,
      corroborated: true,
      rumourSignals: false,
      newestAt: "2026-12-05T10:00:00Z",
      score: 0,
      gameHint: "Grand Theft Auto VI",
    },
    { lane: "news", priority: 50, slotAt: new Date("2026-12-05T12:00:00Z") },
  );
  await db.query(
    `UPDATE episodes SET created_at = '2026-12-05T10:00:00Z' WHERE id = 'cb1'`,
  );
  assert.equal(
    (await gameCapCounts(at("2026-12-05T10:30:00Z"))).get("GTA VI"),
    1,
  );
});

test("a chain is spent once standing or after two failed tries, and its retry takes a new hash", async () => {
  const s1 = spentChains([{ hash: "callback:a", status: "rejected" }]);
  assert.equal(s1.spent.has("a"), false);
  assert.equal(s1.tries.get("a"), 1);
  assert.equal(spentChains([{ hash: "callback:a", status: "rejected" }, { hash: "callback:a:2", status: "failed" }]).spent.has("a"), true);
  assert.equal(spentChains([{ hash: "callback:a", status: "uploaded" }]).spent.has("a"), true);
  const { dir, cfg, db } = await setup();
  await makeClipsReady(dir);
  const s = {
    db,
    cfg,
    now: () => new Date("2026-12-05T10:00:00Z"),
    fetchArticle: async (url: string) => ({ title: "t", text: "x", url }),
  } as unknown as Services;
  const first = await selectCallback(s, new Date("2026-12-05T12:00:00Z"));
  await db.query(`UPDATE episodes SET status = 'rejected' WHERE id = $1`, [first]);
  const second = await selectCallback(s, new Date("2026-12-06T12:00:00Z"));
  const [row] = await db.query<{ story_hash: string }>(`SELECT story_hash FROM episodes WHERE id = $1`, [second]);
  assert.equal(row!.story_hash, "callback:scooter-brothers:2");
  await db.query(`UPDATE episodes SET status = 'failed' WHERE id = $1`, [second]);
  assert.equal(await selectCallback(s, new Date("2026-12-07T12:00:00Z")), undefined);
});

test("a planned launch-run Why in the callback's slot goes first: the callback holds no place that day", async () => {
  const { dir, cfg, db } = await setup();
  await makeClipsReady(dir);
  const runFile = path.join(dir, "run.json");
  await fs.writeFile(
    runFile,
    JSON.stringify([
      { kind: "why", date: "2026-12-05", slot: "12:00", title: "Planned", question: "q", angle: "a", arc: "r", game: "Hades", sources: [{ url: "https://example.com/a", source: "Example" }] },
    ]),
  );
  const s = { db, cfg: { ...cfg, shortRunFile: runFile }, now: () => new Date("2026-12-05T08:00:00Z") } as unknown as Services;
  assert.equal(await callbackHoldsPlace(s), false);
});

test("off, on another day or with its slot not a Why slot, the callback holds nothing", async () => {
  for (const over of [
    { callbackShorts: false },
    { callbackDays: ["mon"] },
    { callbackSlot: "09:00" },
  ]) {
    const { dir, cfg, db } = await setup(over);
    await makeClipsReady(dir);
    const s = {
      db,
      cfg,
      now: () => new Date("2026-12-05T08:00:00Z"),
    } as unknown as Services; // a Saturday
    assert.equal(await callbackHoldsPlace(s), false, JSON.stringify(over));
  }
});

test("the callback's slot is its local time on its days", async () => {
  const { cfg } = await setup();
  assert.equal(
    localHhmm(new Date("2026-12-05T12:00:00Z"), "Europe/London"),
    "12:00",
  );
  assert.equal(callbackSlotDue(cfg, new Date("2026-12-05T12:00:00Z")), true);
  assert.equal(callbackSlotDue(cfg, new Date("2026-12-05T18:30:00Z")), false);
});

test("in its slot the next ready chain becomes a Why episode with the chain on its story and outlets as sources", async () => {
  const { dir, cfg, db } = await setup();
  await makeClipsReady(dir);
  const read: string[] = [];
  const s = {
    db,
    cfg,
    now: () => new Date("2026-12-05T10:00:00Z"),
    fetchArticle: async (url: string) => {
      read.push(url);
      return { title: `page ${url}`, text: "text", url };
    },
  } as unknown as Services;
  const id = await selectCallback(s, new Date("2026-12-05T12:00:00Z"));
  assert.ok(id);
  const [row] = await db.query<{
    story_hash: string;
    story_json: Record<string, any>;
    lane: string;
  }>(`SELECT story_hash, story_json, lane FROM episodes WHERE id = $1`, [id]);
  assert.equal(row!.story_hash, "callback:scooter-brothers");
  assert.equal(row!.lane, "news");
  assert.equal(row!.story_json.gameHint, "Grand Theft Auto VI");
  assert.match(row!.story_json.why.question, /Scooter Bros/);
  assert.deepEqual(
    row!.story_json.callback.links.map((l: { game: string }) => l.game),
    ["Grand Theft Auto IV", "Grand Theft Auto VI"],
  );
  // A clip's YouTube page is a picture, never a source.
  assert.ok(read.every((u) => !/youtube/.test(u)));
  assert.deepEqual(row!.story_json.sources.sort(), [
    "GTA.guide",
    "GamesRadar+",
  ]);
  // Made once: the same chain is never selected again.
  assert.equal(
    await selectCallback(s, new Date("2026-12-06T12:00:00Z")),
    undefined,
  );
});

test("a source's black frames are found frame by frame and cut out, picture and sound together", () => {
  const frames = [3.4, 3.4333, 3.4667, 3.5, 3.5333, 3.5667, 9.0].map((t) => ({ t, y: t > 3.45 && t < 3.55 ? 16 : 90 }));
  frames.push({ t: 9.0333, y: 5 });
  assert.deepEqual(darkRuns(frames), [
    [3.467, 3.567],
    [9.033, 9.067],
  ]);
  const a = dropSpansArgs("in.mp4", [[3.467, 3.567]], "out.mp4");
  const vf = a[a.indexOf("-vf") + 1]!;
  // Half a frame either side, so the frame at 3.4667 s is caught though the span was rounded to 3.467.
  assert.match(vf, /between\(t,3\.4503,3\.5503\)/);
  assert.match(a[a.indexOf("-af") + 1]!, /aselect='not\(between/);
});

test("letterbox bars are cut off before the vertical crop; a full frame is left alone", () => {
  const log = "[Parsed_cropdetect_0] x1:0 crop=1920:1072:0:4\n[Parsed_cropdetect_0] crop=1920:800:0:140";
  assert.equal(barsCrop(log, 1920, 1080), "crop=1920:800:0:140");
  assert.equal(barsCrop("crop=1920:1072:0:4", 1920, 1080), "");
  // A dark scene that cropdetect would shrink to nothing is never taken for bars.
  assert.equal(barsCrop("crop=640:200:0:440", 1920, 1080), "");
  assert.equal(barsCrop("", 1920, 1080), "");
  assert.ok(verticalArgs("in.mp4", 0, 5, "out.mp4", true, false, "crop=1920:800:0:140").join(" ").includes("crop=1920:800:0:140,crop="));
});

test("only short flashes are cut; a clip that is mostly dark is refused, and the heard moment moves with the cuts", () => {
  assert.deepEqual(flashRuns([[3.467, 3.567]], 10), { drop: [[3.467, 3.567]], tooDark: false });
  assert.equal(flashRuns([[1, 2]], 10).tooDark, true);
  assert.equal(flashRuns([[0, 0.4], [1, 1.4], [2, 2.4], [3, 3.4], [4, 4.4], [5, 5.4]], 10).tooDark, true);
  assert.equal(afterDrops(5, [[3.467, 3.567]]), 4.9);
  assert.equal(afterDrops(2, [[3.467, 3.567]]), 2);
  assert.equal(afterDrops(3.5, [[3.467, 3.567]]), undefined);
  // Frames read as pairs, a negative first time included.
  const log =
    "[Parsed_metadata_1 @ 0] frame:0 pts:-1 pts_time:-0.021\n[Parsed_metadata_1 @ 0] lavfi.signalstats.YAVG=12\n" +
    "[Parsed_metadata_1 @ 0] frame:1 pts:2 pts_time:0.0123\n[Parsed_metadata_1 @ 0] lavfi.signalstats.YAVG=80\n";
  assert.deepEqual(lumaFrames(log), [
    { t: -0.021, y: 12 },
    { t: 0.0123, y: 80 },
  ]);
  // A letterboxed 720p trailer is low-res once its bars are gone; uneven margins are a dark sky, not bars.
  assert.equal(lowAfterBars("crop=1280:536:0:92", 720), true);
  assert.equal(lowAfterBars("", 1080), false);
  assert.equal(barsCrop("crop=1920:800:0:40", 1920, 1080), "");
});

test("the voice is split at each heard moment with silence in the gap", () => {
  const a = spliceArgs("voice.mp3", [{ at: 9.5, seconds: 2.5 }], "out.wav");
  const f = a[a.indexOf("-filter_complex") + 1]!;
  assert.match(f, /atrim=start=0\.000:end=9\.500/);
  assert.match(f, /anullsrc=r=48000:cl=stereo,atrim=duration=2\.500/);
  assert.match(f, /atrim=start=9\.500,/);
  assert.match(f, /concat=n=3:v=0:a=1/);
});

test("the cut is silent except the heard shots, and one review shot covers a run of the same clip", () => {
  const shots = [
    { link: 1, from: 0, at: 0, seconds: 3 },
    { link: 0, from: 0, at: 3, seconds: 4 },
    { link: 0, from: 3, at: 7, seconds: 2, audible: true },
    { link: 1, from: 3, at: 9, seconds: 5 },
    { link: 1, from: 0, at: 14, seconds: 2 },
  ];
  const a = cutArgs(["a.mp4", "b.mp4"], shots, "cut.mp4");
  const f = a[a.indexOf("-filter_complex") + 1]!;
  assert.equal((f.match(/anullsrc/g) ?? []).length, 4);
  assert.match(f, /\[0:a\]atrim=start=3\.000:duration=2\.000/);
  assert.match(f, /concat=n=5:v=1:a=1/);
  assert.deepEqual(reviewShots(shots), [
    { start: 0, end: 3, link: 1 },
    { start: 3, end: 7, link: 0 },
    { start: 7, end: 9, link: 0 },
    { start: 9, end: 16, link: 1 },
  ]);
});

test("a beat's end is its last word's, and the vertical cut keeps the centre at 1080x1920", () => {
  const words = [
    { text: "a", start: 0, end: 0.5 },
    { text: "b", start: 1, end: 1.6 },
    { text: "c", start: 2, end: 2.4 },
  ];
  const spans = [
    { kind: "hook" as const, start: 0, end: 1 },
    { kind: "beat" as const, start: 1, end: 2 },
    { kind: "beat" as const, start: 2, end: 3 },
  ];
  assert.deepEqual(beatEnds(spans, words), [1.6, 2.4]);
  const v = verticalArgs("in.mp4", 5, 10, "out.mp4", false);
  assert.ok(v.join(" ").includes("scale=1080:1920"));
  assert.ok(v.includes("anullsrc=r=48000:cl=stereo"));
});
