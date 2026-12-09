import { test } from "node:test";
import assert from "node:assert/strict";
import { plainCardFixes, type LongDraft } from "../src/longrepair.ts";

// 5 Dec 2026: ep_20261204_2e4efaa6 was lost with this blocker alone left after the writer's mend.
const CARD =
  'Fact-check: "[rank] Shadow of the Colossus Beautiful Restraint (score 10, rows: 2005; PS4)" - 2005 is the original PS2 game\'s release year. The PS4 remake being ranked was released in 2018, as the narration correctly states. Change the card to 2018.';
const LINE = 'Fact-check: "Bluepoint told PlayStation it revised the controls" - No Bluepoint interview was supplied.';

const draft: LongDraft = {
  intro: { narration: "Ten remakes, ranked." },
  entries: [
    { game_title: "Resident Evil 4", year: 2023, narration: "Leon is back. The village is louder. The parry is new.", moments: [] },
    {
      game_title: "Shadow of the Colossus",
      year: 2005,
      narration: "The 2018 remake keeps Wander heavy. Bluepoint told PlayStation it revised the controls. The colossi still feel huge.",
      moments: [],
    },
  ],
  outro: { narration: "That's the list." },
  youtube: { title: "Remakes ranked", description: "Every remake." },
};

test("a rank card's wrong year is fixed plainly; a spoken line goes on to the writer untouched", () => {
  const r = plainCardFixes(draft, [CARD, LINE]);
  assert.equal(r.draft.entries[1]!.year, 2018);
  assert.equal(r.draft.entries[0]!.year, 2023);
  assert.deepEqual(r.repairs.map((x) => x.kind), ["card_year"]);
  assert.deepEqual(r.rest, [LINE]);
  assert.equal(r.draft.entries[1]!.narration, draft.entries[1]!.narration, "no spoken line changed");
});

test("only spoken-line blockers: nothing is changed or cut, all go to the writer", () => {
  const r = plainCardFixes(draft, [LINE]);
  assert.equal(r.draft, draft);
  assert.deepEqual(r.repairs, []);
  assert.deepEqual(r.rest, [LINE]);
});
