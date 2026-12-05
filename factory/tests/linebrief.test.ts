// The per-line visual brief (5 Dec 2026, the Half-Life ranking): every narrated line names the game its picture
// shows and what to show; a line about another game shows that game; a generic line shows no random game; and the
// writer is sent back when a sentence says "that one" for a game.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gamesNamed,
  lineBriefs,
  lineGames,
  splitByLineGame,
  spokenNames,
  unnamedGameProblems,
} from "../src/editorial/linebrief.ts";
import { docShotTargets } from "../src/pipeline.ts";
import { NAME_OTHER_GAMES_RULE } from "../src/editorial/longform.ts";

const HL = [
  "Half-Life: Blue Shift",
  "Half-Life: Opposing Force",
  "Half-Life",
  "Half-Life 2",
  "Half-Life 2: Episode Two",
  "Portal",
];

test("a longer title wins where names overlap, and a two-word subtitle counts as the game's name", () => {
  assert.deepEqual(
    gamesNamed("Half-Life 2: Episode Two ends on a cliffhanger.", HL),
    ["Half-Life 2: Episode Two"],
  );
  assert.deepEqual(
    gamesNamed("The Half-Life that started it all misses the top three.", HL),
    ["Half-Life"],
  );
  assert.deepEqual(gamesNamed("In Blue Shift, you're that guard.", HL), [
    "Half-Life: Blue Shift",
  ]);
  assert.deepEqual(gamesNamed("Episode Two beat Portal on story.", HL), [
    "Half-Life 2: Episode Two",
    "Portal",
  ]);
  assert.deepEqual(gamesNamed("Every placement follows one rule.", HL), []);
  // A one-word subtitle is as often the character: never read as the game.
  assert.ok(!spokenNames("Half-Life: Alyx").includes("alyx"));
});

test("an entry's line shows the game it is about", () => {
  const own = "Half-Life: Blue Shift";
  assert.deepEqual(
    lineGames(
      own,
      "It was made by Gearbox, the studio behind Opposing Force.",
      { show: "freight yard" },
      HL,
    ),
    ["Half-Life: Opposing Force"],
  );
  assert.deepEqual(
    lineGames(
      own,
      "In Half-Life's opening tram ride, a guard bangs on a door.",
      { show: "tram" },
      HL,
    ),
    ["Half-Life"],
  );
  assert.deepEqual(
    lineGames(
      own,
      "So Blue Shift sits last.",
      { show: "Barney fighting headcrabs" },
      HL,
    ),
    [own],
  );
  // The shot note names the other game when the line does not.
  assert.deepEqual(
    lineGames(
      own,
      "So why does it land one spot higher?",
      { show: "Opposing Force's Shock Roach firing" },
      HL,
    ),
    ["Half-Life: Opposing Force"],
  );
  // The writer's own call, even for a game outside the ranking.
  assert.deepEqual(
    lineGames(
      own,
      "It plays like a lesser Doom.",
      { show: "Doom E1M1", other_game: "Doom" },
      HL,
    ),
    ["Doom"],
  );
  // A versus graphic: both games, the entry's own first (the items come older first).
  assert.deepEqual(
    lineGames(
      own,
      "It beats it on story.",
      { show: "x", graphic: { kind: "versus", items: ["Half-Life", own] } },
      HL,
    ),
    [own, "Half-Life"],
  );
  // Both named: the line is still about the entry, its own game leads.
  assert.deepEqual(lineGames(own, "Half-Life's guard finally gets his own story in Blue Shift.", { show: "x" }, HL), [own, "Half-Life"]);
  // The series name in the shot note is the series, not another game.
  assert.deepEqual(lineGames(own, "So Blue Shift sits last.", { show: "Barney in Half-Life's Black Mesa", keywords: ["Half-Life"] }, HL), [own]);
});

test("a one-word title that is also a common word counts only when written as a name", () => {
  const T = ["Journey", "Inside", "Control", "Sable"];
  assert.deepEqual(gamesNamed("You journey across the desert, inside a quiet world.", T), []);
  assert.deepEqual(gamesNamed("Like Journey, Sable lets you wander.", T), ["Journey", "Sable"]);
});

test("every sentence gets a brief; generic intro lines name no game", () => {
  const briefs = lineBriefs({
    hook: "Six games ranked. Every placement follows one rule. The Half-Life that started it all misses the top three.",
    beats: [
      {
        narration:
          "Number 6 is Blue Shift. In Half-Life's opening tram ride, a guard bangs on a door.",
      },
    ],
    entries: [
      {
        rank: 6,
        game_title: "Half-Life: Blue Shift",
        moments: [
          { show: "Barney at the locked door", keywords: ["Barney"] },
          {
            show: "Gordon's tram passing the guard",
            keywords: ["tram"],
            subject: "moment",
          },
        ],
      },
      { rank: 1, game_title: "Half-Life", moments: [] },
    ],
    pulse_take: { narration: "Play something good this week." },
  });
  assert.equal(briefs.length, 6);
  const [a, b, c, d, e, f] = briefs;
  assert.equal(a!.kind, "generic");
  assert.equal(a!.game, undefined);
  assert.equal(b!.kind, "generic");
  assert.equal(c!.game, "Half-Life");
  assert.equal(d!.game, "Half-Life: Blue Shift");
  assert.equal(d!.show, "Barney at the locked door");
  assert.equal(e!.game, "Half-Life");
  assert.equal(e!.kind, "moment");
  assert.equal(e!.show, "Gordon's tram passing the guard");
  assert.deepEqual(e!.keywords.slice(0, 2), ["Half-Life", "tram"]);
  assert.equal(f!.kind, "generic");
  assert.equal(f!.segment, 2);
});

test("a sentence that says 'that one' for a game without naming it goes back to the writer", () => {
  const p = unnamedGameProblems(
    "Terraria is huge. That one is a 2011 sandbox. Its sequel? Terraria 2 is not out. Hopoo built this one for friends.",
    ["Terraria"],
  );
  assert.equal(p.length, 2);
  assert.match(p[0]!, /That one/);
  assert.match(p[1]!, /Its sequel/);
  // "this one" inside a sentence is as often a boss or a level: never flagged.
  assert.deepEqual(unnamedGameProblems("This one took me an hour. Of everything here, this one has the best ending.", ["Terraria"]), []);
  assert.deepEqual(
    unnamedGameProblems("That one, Terraria, sold 70 million.", ["Terraria"]),
    [],
  );
  assert.match(NAME_OTHER_GAMES_RULE, /name that game by its title/);
});

test("the cutscene gather's targets carry the game each line is about", () => {
  const entry = {
    rank: 9,
    game_title: "Half-Life: Blue Shift",
    moments: [
      {
        show: "Barney at the door",
        keywords: ["Barney"],
        graphic: { kind: "none", primary: "", secondary: "", items: [] },
        emphasis: "",
      },
      {
        show: "Gordon's tram",
        keywords: ["tram"],
        graphic: { kind: "none", primary: "", secondary: "", items: [] },
        emphasis: "",
      },
    ],
  } as never;
  const sentences = [
    "Barney waits.",
    "In Half-Life's opening tram ride, a guard bangs on a door.",
  ];
  const plain = docShotTargets(entry, sentences, 0);
  assert.equal(plain[0]!.game, undefined);
  const named = docShotTargets(entry, sentences, 0, HL);
  assert.equal(named[0]!.game, "Half-Life: Blue Shift");
  assert.equal(named[1]!.game, "Half-Life");
  assert.equal(named[1]!.key, "beat:0#m1");
});

test("LONG_LINE_GAMES: a chapter's lines about another game are asked of that game, its title first", () => {
  const t = (key: string, game: string | undefined, keywords: string[]) => ({ key, game, keywords });
  const { own, others } = splitByLineGame(
    [t("m0", "Half-Life: Blue Shift", ["Half-Life: Blue Shift", "Barney"]), t("m1", "Half-Life", ["Half-Life: Blue Shift", "tram"]), t("m2", undefined, ["x"])],
    "Half-Life: Blue Shift",
  );
  assert.deepEqual(own.map((x) => x.key), ["m0", "m2"]);
  assert.deepEqual([...others.keys()], ["Half-Life"]);
  assert.deepEqual(others.get("Half-Life")![0]!.keywords, ["Half-Life", "tram"]);
});
