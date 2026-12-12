import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { tmpDir } from "./helpers.ts";
import { evaluateTitleFirstGate, scorePackagingConcept } from "../src/packaging/titleFirst.ts";
import { craftRescueTitle } from "../src/packaging/rescueLoop.ts";
import { generateTitleVariants, runPackagingRescueJob } from "../src/analytics/packagingRescue.ts";

const concept = {
  title: "Why the Update Needs 80 GB",
  thumbText: "CHECK STORAGE",
  visualHook: "A full drive next to the game icon",
  angle: "curiosity" as const,
};

test("packaging recognises currency and percentages, never a word prefix or a disclosed answer", () => {
  for (const stake of ["$25", "£70", "€18.50", "35%", "1.5%"])
    assert.ok(scorePackagingConcept({ ...concept, title: "Can This Update Save " + stake + "?" })
      .strengths.some(s => s.includes("concrete stakes")), stake);
  assert.ok(!scorePackagingConcept({ ...concept, title: "Canyon Update Includes 80 GB" })
    .strengths.some(s => s.includes("curiosity loop")));
  for (const title of ["Here's why: the update needs 80 GB", "Here’s why: the update needs 80 GB"])
    assert.equal(scorePackagingConcept({ ...concept, title }).pass, false);
  for (const change of [{ title: " " }, { thumbText: " " }])
    assert.equal(scorePackagingConcept({ ...concept, ...change }).pass, false);
});

test("the gate selects the strongest eligible concept even if a rejected one scores higher", () => {
  const rejected = { ...concept, title: "Why It Failed Because of 80 GB" };
  const eligible = { ...concept, title: "Why Did the Update Grow?", visualHook: "Box" };
  assert.ok(scorePackagingConcept(rejected).score > scorePackagingConcept(eligible).score);
  assert.equal(evaluateTitleFirstGate([rejected, eligible]).winner?.concept, eligible);
});

test("rescue arrangements preserve the topic, qualifiers and question without inventing a test or outrage", () => {
  const title = "Starfield Expansion Slip";
  const variants = generateTitleVariants(title, "Starfield");
  assert.equal(new Set(variants.map(v => v.title)).size, 3);
  const rumours = generateTitleVariants("Rumour: Will Starfield Move to May?", "Starfield");
  assert.ok(rumours.length);
  for (const v of rumours) {
    assert.match(v.title, /Rumour/);
    assert.match(v.title, /Will Starfield Move to May\?/);
  }
  const rescue = craftRescueTitle("Official Reveal: Cyberpunk Update", "Cyberpunk 2077");
  assert.match(rescue.title, /Cyberpunk Update/);
  assert.match(rescue.title, /Official Reveal/);
  for (const t of [...variants.map(v => v.title), ...rumours.map(v => v.title), rescue.title, rescue.thumbnailText])
    assert.doesNotMatch(t, /nobody|tested|real reason|changes? everything|furious|lied|hidden truth|secret/i);
  assert.deepEqual(generateTitleVariants(" ", "Halo"), []);
  assert.deepEqual(generateTitleVariants("A".repeat(101), "Halo"), []);
});

const nowMs = Date.parse("2026-12-01T18:00:00Z");
const source = {
  episode_id: "ep_x", youtube_video_id: "vid_x", title: "Starfield Expansion Slip",
  game_title: "Starfield", views: 3, published_at: "2026-12-01T12:00:00Z",
  views_at: "2026-12-01T15:00:00Z", lane: "news",
};

async function harness(override: Record<string, unknown> = {}) {
  const dataDir = await tmpDir();
  let title = source.title;
  let videoId = source.youtube_video_id;
  const counts = { tokens: 0, reads: 0, writes: 0 };
  const getToken = async () => { counts.tokens++; return "local-test-token"; };
  const fetchFn: typeof fetch = async (_, init) => {
    if (init?.method === "PUT") {
      counts.writes++;
      const resource = JSON.parse(String(init.body));
      assert.equal(resource.id, source.youtube_video_id);
      assert.equal(resource.snippet.description, "Credit");
      title = resource.snippet.title;
      return Response.json({});
    }
    counts.reads++;
    return Response.json({ items: [{ id: videoId, snippet: { title, description: "Credit", categoryId: "20" } }] });
  };
  const db = { query: async () => [{ ...source, ...override }] } as never;
  return {
    counts, dataDir,
    edit: (next: string) => { title = next; },
    relink: (next: string) => { videoId = next; },
    run: (hours = 0, apply = true) =>
      runPackagingRescueJob({ db, dataDir, apply, getToken, fetchFn, nowMs: nowMs + hours * 3_600_000 }),
  };
}

test("a missing, invalid or out-of-window capture does not request credentials or a swap", async () => {
  for (const invalid of [
    { views: null }, { views: -1 }, { views_at: null }, { views_at: "invalid" },
    { views_at: "2026-12-01T10:00:00Z" }, { views_at: "2026-12-01T20:00:00Z" },
  ]) {
    const h = await harness(invalid);
    assert.equal((await h.run()).rescued, 0);
    assert.deepEqual(h.counts, { tokens: 0, reads: 0, writes: 0 });
  }
});

test("a changed human title or a different returned video prevents automatic replacement", async () => {
  for (const relink of [true, false]) {
    const h = await harness();
    if (relink) h.relink("another-video");
    else h.edit("A title set by the editor");
    assert.equal((await h.run()).rescued, 0);
    assert.equal(h.counts.writes, 0);
  }
});

test("a second automated title requires a fresh capture after the last swap", async () => {
  const h = await harness();
  assert.equal((await h.run()).rescued, 1);
  assert.equal((await h.run(13)).rescued, 0);
  assert.equal(h.counts.writes, 1);
});

test("a damaged ledger cannot reset an editor's history or trigger an external action", async () => {
  const h = await harness();
  const file = path.join(h.dataDir, "packaging-rescue-ledger.json");
  await fs.writeFile(file, "{broken");
  await assert.rejects(h.run());
  assert.equal(await fs.readFile(file, "utf8"), "{broken");
  assert.equal(h.counts.tokens, 0);
});
