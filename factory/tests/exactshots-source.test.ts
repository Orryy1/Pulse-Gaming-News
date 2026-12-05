// The scene index's source search spends as few of the day's Data API searches as it can (5 Dec 2026): six searches a
// game left 101 games "no-source" once the background share of YT_API_SEARCHES_PER_DAY was gone, Half-Life among them.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chooseSource,
  enoughSearched,
  launchQueries,
} from "../src/sceneindex/build.ts";
import type { CutsceneUpload } from "../src/assets/cutscenes.ts";

const up = (
  videoId: string,
  title: string,
  extra: Partial<CutsceneUpload> = {},
): CutsceneUpload => ({
  videoId,
  title,
  uploader: "Game Cinema",
  duration: 9000,
  height: 1080,
  viewCount: 1000,
  ...extra,
});

const GAME = "Half-Life: Blue Shift";
const MOVIE = up(
  "mmmmmmmmmmm",
  "Half-Life: Blue Shift All Cutscenes Full Movie",
);
const PLAY = up(
  "ppppppppppp",
  "Half-Life: Blue Shift Full Game Walkthrough No Commentary",
);

test("a clean movie ends the search; a playthrough only once no search left asks for a movie", () => {
  const rest = launchQueries(GAME);
  assert.equal(enoughSearched([MOVIE], rest, GAME), true);
  assert.equal(
    enoughSearched([PLAY], rest.slice(1), GAME),
    false,
    "movie searches are still to come",
  );
  assert.equal(enoughSearched([PLAY], rest.slice(3), GAME), true);
  assert.equal(enoughSearched([], rest.slice(3), GAME), false);
});

test("chooseSource stops searching at the first search that finds a clean movie", async () => {
  const asked: string[] = [];
  const chosen = await chooseSource(
    GAME,
    { ytdlp: "yt-dlp", maxHours: 12 },
    { complete: true },
    {
      search: async (q) => {
        asked.push(q);
        return [MOVIE, PLAY];
      },
      details: async (u) => u,
    },
  );
  assert.equal(chosen?.videoId, MOVIE.videoId);
  assert.equal(asked.length, 1);
});

test("with only playthroughs, every movie search is still made, then the search stops", async () => {
  const asked: string[] = [];
  const chosen = await chooseSource(
    GAME,
    { ytdlp: "yt-dlp", maxHours: 12 },
    { complete: true },
    {
      search: async (q) => {
        asked.push(q);
        return /walkthrough|playthrough|longplay/i.test(q) ? [PLAY] : [];
      },
      details: async (u) => u,
    },
  );
  assert.equal(chosen?.videoId, PLAY.videoId);
  assert.equal(asked.length, 4, asked.join(" | "));
});

test("a part of a series never ends the search, and a complete source wants two clean candidates until one proves 1080p", () => {
  const rest = launchQueries(GAME);
  const part = up("qqqqqqqqqqq", "Half-Life: Blue Shift All Cutscenes Full Movie Part 1");
  assert.equal(enoughSearched([part], rest, GAME), false);
  const flat = { ...MOVIE, height: undefined };
  assert.equal(enoughSearched([flat], rest, GAME, { complete: true }), false);
  const other = up("nnnnnnnnnnn", "Half-Life: Blue Shift Game Movie All Cutscenes", { height: undefined });
  assert.equal(enoughSearched([flat, other], rest, GAME, { complete: true }), true);
  assert.equal(enoughSearched([MOVIE], rest, GAME, { complete: true }), true);
});
