import { test } from "node:test";
import assert from "node:assert/strict";
import { garbledTitle, polishTitle } from "../src/editorial/seo.ts";

// 9 Dec 2026: all five went out on the channel.
test("broken template titles are caught", () => {
  assert.ok(garbledTitle("1 Half-Life: Blue Shift Games Ranked Worst to Best", "Half-Life: Blue Shift").length);
  assert.ok(garbledTitle("Monster Hunter Ranked by the Hunt Today Worst to Best", "Monster Hunter").length);
  assert.ok(garbledTitle("Metal Gear Ranked by Stealth Worst to Best", "Metal Gear").length);
  assert.ok(garbledTitle("Grand Theft Auto VI: Rockstar's Union Vote During GTA 6", "Grand Theft Auto VI").length);
  assert.ok(garbledTitle("God of War: Why God of War Gave Kratos a Son", "God of War").length);
});

test("sound titles pass", () => {
  for (const [t, g] of <Array<[string, string]>>[
    ["Every Resident Evil Game Ranked Worst to Best", "Resident Evil"],
    ["Monster Hunter Ranked: Why Wilds Lands Below a 3DS Game", "Monster Hunter"],
    ["Why Rockstar Staff Rejected a Union During GTA 6", "Grand Theft Auto VI"],
    ["9 Call of Duty Campaigns Ranked Worst to Best", "Call of Duty"],
    ["GTA 6 Passes 39 Million PS5 Players", "Grand Theft Auto VI"],
  ]) assert.deepEqual(garbledTitle(t, g), [], t);
});

const base = (o: Record<string, unknown>) => ({
  story_type: "other", game_title: "Monster Hunter", steam_search_term: "", headline: "Monster Hunter Ranked by the Hunt Today",
  hook: "h", beats: [], pulse_take: { narration: "t" }, loop_line: "l", say_as: {}, sources: [],
  youtube: { title: "Monster Hunter Ranked: Why Wilds Lands Below a 3DS Game", description: "d", tags: [] },
  ...o,
}) as any;

test("a long ranking keeps its writer's title; one entry never becomes '1 ... Games Ranked'", () => {
  const entries = Array.from({ length: 9 }, (_, i) => ({ rank: i + 1, game_title: `MH${i}` }));
  assert.equal(polishTitle(base({ runtime: "long", entries })), "Monster Hunter Ranked: Why Wilds Lands Below a 3DS Game");
  const one = polishTitle(base({ game_title: "Half-Life: Blue Shift", headline: "Half-Life: Blue Shift: number 9 of 9", entries: [{ rank: 9 }], youtube: { title: "Half-Life: Blue Shift Deserves Last Place. Do You Agree?", description: "d", tags: [] } }));
  assert.doesNotMatch(one, /^1 /);
  assert.deepEqual(garbledTitle(one, "Half-Life: Blue Shift"), []);
});

test("titles that name a series twice for a reason, or start with 'one', are fine", () => {
  for (const [t, g] of <Array<[string, string]>>[
    ["Halo 2 Is Better Than Halo 3", "Halo"],
    ["Resident Evil 9 Brings Back Resident Evil 2 Leon", "Resident Evil"],
    ["Call of Duty Is Bringing Back Call of Duty 4 Maps", "Call of Duty"],
    ["One Piece Odyssey Joins Game Pass Today", "One Piece Odyssey"],
    ["1 Year Later, GTA 6 Still Has the Best Map in Games", "Grand Theft Auto VI"],
    ["Grand Theft Auto VI Trailer 3: What GTA Fans Spotted", "Grand Theft Auto VI"],
    ["Ranked Mode Returns: Rocket League Ranked Rewards", "Rocket League"],
  ]) assert.deepEqual(garbledTitle(t, g), [], t);
});

const news = (game: string, headline: string, title: string) =>
  base({ game_title: game, headline, youtube: { title, description: "d", tags: [] }, entries: undefined });

test("news titles keep their game name; a rebuild never names the game twice", () => {
  assert.match(polishTitle(news("Ghost of Yotei", "Ghost of Yotei Gets a Free PS5 Pro Upgrade", "Free PS5 Pro Upgrade Arrives")), /Ghost of Yotei/i);
  assert.match(polishTitle(news("Starfield", "Starfield Is Coming to PS5 This Spring", "Coming to PS5 This Spring")), /Starfield/i);
  const gta = polishTitle(news("Grand Theft Auto VI", "Rockstar's Union Vote During GTA 6", "Why Rockstar Staff Rejected a Union During GTA 6"));
  assert.deepEqual(garbledTitle(gta, "Grand Theft Auto VI"), [], gta);
  const gow = polishTitle(news("God of War", "God of War: Why God of War Gave Kratos a Son", "Why God of War gave Kratos a son"));
  assert.deepEqual(garbledTitle(gow, "God of War"), [], gow);
});

test("a long documentary keeps its writer's title as written", () => {
  const doc = base({ runtime: "long", game_title: "Grand Theft Auto", headline: "Vice City's gamble", entries: [{ rank: 1 }, { rank: 2 }], youtube: { title: "The Studio That Bet Everything on Vice City", description: "d", tags: [] } });
  assert.equal(polishTitle(doc), "The Studio That Bet Everything on Vice City");
});

test("franchise subtitles pass; a fallback never leaves a dangling question mark", () => {
  for (const [t, g] of <Array<[string, string]>>[
    ["Doom: The Dark Ages Is the Best Doom Since 2016", "Doom"],
    ["Halo: Reach Is Still Better Than Halo Infinite", "Halo"],
  ]) assert.deepEqual(garbledTitle(t, g), [], t);
  const t = polishTitle(news("Halo", "Halo 2 vs Halo 3 SHOCKING", "Halo 2 vs Halo 3 Is INSANE?!? #halo"));
  assert.doesNotMatch(t, /\s\?$|Is \?/, t);
});
