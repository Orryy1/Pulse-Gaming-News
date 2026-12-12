import assert from "node:assert/strict";
import test from "node:test";
import * as gameplay from "../src/gameplay.ts";
import type { GameplayReview } from "../src/gameplay.ts";
import type { Episode } from "../src/episodes.ts";
import { videoMetadata } from "../src/pipeline.ts";

const review: GameplayReview = {
  keep: true,
  score: 8,
  reason: "The last frame shows the landing.",
  game_title: "Grand Theft Auto VI",
  real_test: true,
  experiment_number: 0,
  question: "Can a bike cross the gap",
  result_line: "JUST MADE IT",
  result: "The back wheel clipped the edge.",
  start_seconds: 1,
  end_seconds: 26,
  youtube_title: "GTA 6: Can a bike cross the gap?",
  description: "Watch the back wheel.",
  hashtags: ["#GTA6"],
  radio_audible: false,
  spoiler: false,
  strong_language: false,
  captions_ok: true,
};

const credit = "Gameplay: Guest on Twitch";
const direct = {
  hook: "Can a bike cross the gap?",
  setup: "",
  payoff_line: "The back wheel clipped the edge.",
  loop_line: "So next time,",
  segments: [{ start: 1, end: 26 }],
  seconds: 25,
  payoff_at: 21,
  focus_start: 0.5,
  focus_payoff: 0.5,
};

for (const voiced of [false, true]) {
  test("guest credit survives description trimming without a claim of ownership, voiced=" + voiced, () => {
    for (const pack of [undefined, { siteBase: "https://example.test" }]) {
      for (const description of [review.description, "Bike 🚲 ".repeat(800)]) {
        const script = gameplay.gameplayScript({ ...review, description }, "gp_x", [], false, credit);
        if (voiced) script.gameplay!.direct = direct;
        const ep = {
          id: "ep_x",
          lane: "gameplay",
          script_json: script,
          story_json: { sources: [], items: [], headline: review.question },
          assets_json: {},
        } as unknown as Episode;
        const meta = videoMetadata(ep, "private", false, undefined, false, new Date(0), pack);
        assert.equal(meta.description.split(credit).length, 2);
        assert.doesNotMatch(meta.description, /recorded by Pulse|our own|Xbox Series X/i);
        assert.ok(Buffer.byteLength(meta.description, "utf8") <= 4900);
        assert.equal(meta.containsSyntheticMedia, voiced);
        assert.equal(meta.description.includes("AI-generated synthetic voice"), voiced);
        assert.equal(meta.description.includes("No AI voice"), !voiced);
        assert.equal(meta.description.includes("https://example.test/sources/x"), Boolean(pack));
        assert.equal(meta.privacyStatus, "private");
        assert.equal(meta.publishAt, undefined);
      }
    }
  });
}

test("article fields require a real test of the exact game, a question and an answer", () => {
  const g = gameplay.gameplayScript(review, "gp_x", []).gameplay!;
  for (const title of ["GTA 6", "GTA VI", "Grand Theft Auto VI"])
    assert.deepEqual(gameplay.articleFields(g, title), { question: g.question, result: g.result });
  for (const title of ["GTA V vs GTA 6", "GTA 6 trailer", "Grand Theft Auto VI concept", "GTA VI mod in GTA V"])
    assert.deepEqual(gameplay.articleFields(g, title), {});
  for (const invalid of [{ credit }, { real_test: false }, { question: "?" }, { result: "  " }])
    assert.deepEqual(gameplay.articleFields({ ...g, ...invalid }, "GTA 6"), {});
});

test("unattended gameplay review matches the current recording, facts and safety flags", () => {
  const ref = { id: "gp_x", dir: "test", review, reviewedBy: "codex" as const };
  const script = gameplay.gameplayScript(review, ref.id, []);
  const current = gameplay.currentGameplayReview;
  assert.ok(current(ref, script));
  assert.ok(current({ ...ref, review: { ...review, question: script.gameplay!.question } }, script));
  assert.equal(current(undefined, script), false);
  assert.equal(current({ ...ref, rehearsal: true }, script), false);
  assert.equal(current({ ...ref, reviewedBy: undefined }, script), false);
  assert.equal(current(ref, { ...script, game_title: "Another game" }), false);
  for (const change of [
    { inbox_id: "gp_y" }, { question: "Can a car cross?" }, { result: "No." },
    { result_line: "MISSED" }, { real_test: false }, { radio: true },
  ])
    assert.equal(current(ref, { ...script, gameplay: { ...script.gameplay!, ...change } }), false);
  for (const change of [
    { keep: false }, { spoiler: true }, { strong_language: true }, { radio_audible: true },
    { score: Infinity }, { score: 11 }, { start_seconds: NaN }, { end_seconds: 1 },
  ])
    assert.equal(current({ ...ref, review: { ...review, ...change } }, script), false);
});

test("malformed review scores and missing safety decisions cannot qualify a clip", () => {
  for (const score of [11, Infinity, NaN, 0])
    assert.equal(gameplay.worthPosting({ ...review, score }, 0), false);
  const incomplete = { ...review, spoiler: undefined } as unknown as GameplayReview;
  assert.equal(gameplay.worthPosting(incomplete, 7), false);
});

test("a guest clip cannot claim a Pulse test in the description, card or spoken lines", () => {
  const ref = { id: "gp_x", dir: "test", review, reviewedBy: "codex" as const };
  const script = gameplay.gameplayScript(review, ref.id, [], false, credit);
  const current = gameplay.currentGameplayReview;
  assert.equal(current(ref, script), true);
  for (const line of ["We tested the landing.", "I’ve captured this.", "Our own gameplay.", "We tried twice."]) {
    assert.equal(current(ref, { ...script, youtube: { ...script.youtube, description: line } }), false);
    assert.equal(current(ref, { ...script, gameplay: { ...script.gameplay!, direct: { ...direct, setup: line } } }), false);
    const changed = { ...review, result_line: line };
    assert.equal(current({ ...ref, review: changed }, gameplay.gameplayScript(changed, ref.id, [], false, credit)), false);
  }
  const own = { ...review, description: "We tested the landing." };
  assert.equal(current({ ...ref, review: own }, gameplay.gameplayScript(own, ref.id, [])), true);
});
