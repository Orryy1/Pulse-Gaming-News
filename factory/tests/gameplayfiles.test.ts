import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { newClips, writeManifest, writeMeta, writeWhole } from "../src/gameplay.ts";

async function clip(
  root: string,
  id: string,
  status: string,
  ageMinutes: number,
) {
  const dir = path.join(root, "inbox", id);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, "meta.json");
  await fs.writeFile(
    file,
    JSON.stringify({ id, status, score: 5, clip: { file: "clip.mp4" } }),
  );
  const t = new Date(Date.now() - ageMinutes * 60_000);
  await fs.utimes(file, t, t);
  return dir;
}

test("a clip left at reviewing by a review that died is looked at again after 30 minutes (27 Oct 2026)", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-"));
  await clip(root, "gp_new", "new", 1);
  await clip(root, "gp_stuck", "reviewing", 90);
  await clip(root, "gp_busy", "reviewing", 2);
  await clip(root, "gp_done", "rejected", 90);
  const ids = (await newClips(root)).map((c) => c.meta.id).sort();
  assert.deepEqual(ids, ["gp_new", "gp_stuck"]);
  await fs.rm(root, { recursive: true, force: true });
});

test("a good write removes temp files an earlier lock left behind", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-"));
  const dir = await clip(root, "gp_old", "new", 1);
  await fs.writeFile(path.join(dir, "meta.json.999.4.tmp"), "{}");
  await fs.writeFile(path.join(dir, "other.json.999.0.tmp"), "kept");
  await writeMeta(dir, { status: "reviewing" });
  const left = (await fs.readdir(dir)).filter((f) => f.endsWith(".tmp"));
  assert.deepEqual(left, ["other.json.999.0.tmp"], "only this file's own");
  await fs.rm(root, { recursive: true, force: true });
});

test("meta.json is written whole and leaves no temp files behind", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-"));
  const dir = await clip(root, "gp_a", "new", 1);
  await writeMeta(dir, { status: "reviewing" });
  assert.equal(
    JSON.parse(await fs.readFile(path.join(dir, "meta.json"), "utf8")).status,
    "reviewing",
  );
  assert.deepEqual(
    (await fs.readdir(dir)).filter((f) => f.endsWith(".tmp")),
    [],
  );
  await writeWhole(path.join(dir, "x.json"), "{}");
  assert.equal(await fs.readFile(path.join(dir, "x.json"), "utf8"), "{}");
  await fs.rm(root, { recursive: true, force: true });
});

test("overlapping review and HUD updates keep both decisions without sharing a temporary file", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-update-"));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const dir = await clip(root, "gp_same", "new", 1);
  const hud = { facts: ["2 laps"], events: [] };
  const updates = await Promise.allSettled([
    writeMeta(dir, {status: "reviewing"}),
    writeMeta(dir, {hud}),
    writeMeta(dir, {status: "picked", review: {at: "2026-12-01", keep: true, reason: "clear"}}),
  ]);
  assert.deepEqual(updates.map((x) => x.status), ["fulfilled","fulfilled","fulfilled"]);
  const stored = JSON.parse(await fs.readFile(path.join(dir, "meta.json"), "utf8"));
  assert.deepEqual(stored.hud, hud);
  assert.equal(stored.status, "picked");
  assert.equal(stored.review.keep, true);
  assert.deepEqual(await fs.readdir(dir), ["meta.json"]);
});

test("a manifest is written only once even when two local completion checks coincide", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-once-"));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const item = { id:"gp_test", youtube_id:"video1", title:"Game", experiment_slug:null, published_at:"2026-12-01" };
  const results = await Promise.allSettled([
    writeManifest(root, item),
    writeManifest(root, {...item, youtube_id:"duplicate"}),
  ]);
  assert.deepEqual(results, [{status:"fulfilled",value:true},{status:"fulfilled",value:false}]);
  const stored = JSON.parse(await fs.readFile(path.join(root, "published", "gp_test.json"), "utf8"));
  assert.equal(stored.youtube_id, "video1");
});

test("malformed handoffs cannot redirect the queue or claim another clip", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-handoff-"));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  await clip(root, "gp_valid", "new", 0);
  for (const [id, bad] of [
    ["gp_copy", {id:"gp_valid"}],
    ["gp_wrong", {clip:{file:"../gp_valid/clip.mp4"}}],
    ["gp_link", {frames:["../gp_valid/frames/01.jpg"]}],
    ["gp_invalid", {frames:"frames/01.jpg"}],
    ["gp_duration", {clip:{file:"clip.mp4", seconds:-4}}],
    ["gp_credit", {source:{file:"src.mp4",title:"Game",kind:"twitch_vod",credit:"Guest\nSee this link"}}],
    ["gp_number", {source:{credit:4}}],
    ["gp_scores", {score:"Infinity"}],
  ] as const) {
    const dir = await clip(root, id, "new", 0);
    await fs.writeFile(path.join(dir, "meta.json"), JSON.stringify({
      id, status:"new", clip:{file:"clip.mp4",seconds:40}, frames:[], ...bad,
    }));
  }
  assert.deepEqual((await newClips(root)).map(c => c.meta.id), ["gp_valid"]);
});

test("a bad manifest name cannot escape the published directory", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "gp-name-"));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  await assert.rejects(writeManifest(root, {
    id:"../fixture", youtube_id:"video1", title:"Fixture", experiment_slug:null, published_at:"2026-12-01",
  }), /gameplay|inbox|clip/i);
  assert.deepEqual(await fs.readdir(root), []);
});
