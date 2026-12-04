// 4 Dec 2026: the Cyberpunk 2077 documentary, read in full before its voice, needed seven lines corrected, not rewritten.
import test from "node:test";
import assert from "node:assert/strict";
import { scriptEdit } from "../src/adminretry.ts";

const ep = (over: object = {}) => ({
  status: "failed",
  lane: "longform",
  assets_json: null,
  last_error: "no narrator available (local: socket hang up)",
  youtube_video_id: null,
  script_json: {
    beats: [
      { narration: "So did Night City earn forgiveness? Here's the case against. Here's the case for. My verdict follows." },
      { narration: "Which leaves a puzzle for later. Why did sales jump in 2022?" },
    ],
    youtube: { description: "It covers the Netflix hit Edgerunners, Phantom Liberty and update 2.0." },
  },
  ...over,
});

test("a reworded line lands where it was, sentence for sentence, and nothing else moves", () => {
  const out = scriptEdit(ep(), [
    { find: "Here's the case against.", replace: "The case against: it launched broken on old consoles." },
    { find: "Here's the case for.", replace: "The case for: years of free patches rebuilt it." },
    { find: "the Netflix hit Edgerunners, Phantom Liberty", replace: "Phantom Liberty" },
  ]);
  assert.ok(out.ok);
  const s = out.script as ReturnType<typeof ep>["script_json"];
  assert.match(s.beats[0]!.narration, /^So did Night City earn forgiveness\? The case against: .+ The case for: .+ My verdict follows\.$/);
  assert.equal(s.beats[1]!.narration, ep().script_json.beats[1]!.narration);
  assert.equal(s.youtube.description, "It covers Phantom Liberty and update 2.0.");
});

test("an edit that would shift the pictures, empty a line, miss or match twice is refused", () => {
  const no = (edits: Array<{ find: string; replace: string }>, re: RegExp, e = ep()) => {
    const out = scriptEdit(e, edits);
    assert.equal(out.ok, false);
    assert.match((out as { why: string }).why, re);
  };
  no([{ find: "Which leaves a puzzle for later. ", replace: "" }], /sentence count/);
  no([{ find: "Which leaves a puzzle for later. Why did sales jump in 2022?", replace: "" }], /emptied/);
  no([{ find: "no such line anywhere", replace: "x" }], /0 times/);
  no([{ find: "Here's the case", replace: "x" }], /2 times/);
  no([{ find: "short", replace: "x" }], /8 characters/);
  no([], /8 characters/);
  no("abcdefghij" as never, /a list/);
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ status: "scripted" }));
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ status: "rejected" }));
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ last_error: "fact-check blocked" }));
  // One edit writes another's find: the second would land twice.
  no([{ find: "Here's the case for.", replace: "Phantom Liberty and update 2.0." }, { find: "Phantom Liberty and update 2.0", replace: "z" }], /2 times/);
  // On screen with the line, so it stays spoken.
  const shown = ep();
  (shown.script_json as Record<string, unknown>).entries = [{ moments: [{ emphasis: "puzzle", graphic: { primary: "" } }] }];
  no([{ find: "Which leaves a puzzle for later.", replace: "That comes later." }], /on screen/, shown);
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ assets_json: { audio: "a.mp3" } }));
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ youtube_video_id: "abc" }));
  no([{ find: "Here's the case for.", replace: "y." }], /waiting to be voiced/, ep({ status: "voiced" }));
  no([{ find: "Here's the case for.", replace: "y." }], /long video/, ep({ lane: "why" }));
});
