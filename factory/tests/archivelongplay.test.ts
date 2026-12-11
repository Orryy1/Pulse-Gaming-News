import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import {
  archiveCacheDir,
  archiveCredit,
  archiveSearchUrl,
  findLongplays,
  longplayTitleReason,
  parseLength,
  platformsNamed,
  usableLicence,
  parseSearch,
  pickFiles,
  platformOf,
  rankLongplays,
  windowStarts,
} from "../src/assets/archivelongplay.ts";
import { gameplayCredit, longplayWindows } from "../src/assets/gameplay.ts";
import { longplayCredits } from "../src/pipeline.ts";

test("archive longplay: the right game on its own platform is taken (real World of Longplays titles)", () => {
  const ok: Array<[string, string, number]> = [
    ["Game Boy Advance Longplay [033] The Legend of Zelda:  The Minish Cap", "The Legend of Zelda: The Minish Cap", 2004],
    ["Game_Boy_Advance_Longplay_033_The_Legend_of_Zelda_The_Minish_Cap", "The Legend of Zelda: The Minish Cap", 2004],
    ["SNES Longplay [315] The Legend of Zelda A Link to the Past a", "The Legend of Zelda: A Link to the Past", 1991],
    ["NES Longplay - The Legend Of Zelda (US)", "The Legend of Zelda", 1986],
    ["Game Boy Color Longplay [027] The Legend of Zelda: Oracle of Ages", "The Legend of Zelda: Oracle of Ages", 2001],
    ["Nintendo 3DS Longplay [012] The Legend of Zelda: A Link Between Worlds", "The Legend of Zelda: A Link Between Worlds", 2013],
    ["NES Longplay [224] Final Fantasy 1", "Final Fantasy", 1987],
    ["SNES_Longplay-053-Final_Fantasy_IV", "Final Fantasy IV", 1991],
    ["PSX Longplay [006] Final Fantasy VIII", "Final Fantasy VIII", 1999],
    ["PS3 Longplay [012] Final Fantasy XIII", "Final Fantasy XIII", 2009],
    ["Longplay 0003 Final Fantasy 13 Xbox360", "Final Fantasy XIII", 2009],
  ];
  for (const [title, game, year] of ok) assert.equal(longplayTitleReason(title, game, year), undefined, title);
});

test("archive longplay: other games, later versions and not-plain play are refused", () => {
  const no: Array<[string, string, number, RegExp]> = [
    // The Switch remake and the colour re-release are not the 1993 Game Boy game.
    ["Switch Longplay - The Legend of Zelda: Link's Awakening", "The Legend of Zelda: Link's Awakening", 1993, /later platform/],
    ["Game_Boy_Color_Longplay_003_Legend_of_Zelda_-_Links_Awakening_DX", "The Legend of Zelda: Link's Awakening", 1993, /another version/],
    // The SNES "Final Fantasy II" is Final Fantasy IV.
    ["SNES Longplay [647] Final Fantasy II", "Final Fantasy II", 1988, /later platform/],
    ["PC Longplay - Final Fantasy VI Pixel Remastered", "Final Fantasy VI", 1994, /another version/],
    ["PC Longplay [967] Final Fantasy X HD Remaster", "Final Fantasy X", 2001, /another version/],
    ["GBA Longplay - Classic NES Series: The Legend Of Zelda (US)", "The Legend of Zelda", 1986, /later platform|not this game/],
    ["N64 Longplay The Legend of Zelda: Ocarina of Time Master Quest", "The Legend of Zelda: Ocarina of Time", 1998, /another version/],
    ["Nintendo DS Longplay - The Legend of Zelda: Four Swords - Anniversary Edition (US)", "The Legend of Zelda: Four Swords Adventures", 2004, /another version/],
    // Another entry of the series, a sequel's numbering, a review and a music upload.
    ["Game Boy Color Longplay [026] The Legend of Zelda: Oracle of Seasons", "The Legend of Zelda: Oracle of Ages", 2001, /not this game/],
    ["NES Longplay [100] Zelda II - The Adventure of Link", "The Legend of Zelda", 1986, /not this game/],
    ["Xbox 360 Longplay 070 Final Fantasy XIII-2", "Final Fantasy XIII", 2009, /not this game/],
    ["The Legend of Zelda: The Minish Cap review", "The Legend of Zelda: The Minish Cap", 2004, /not a longplay/],
    ["Minish Cap Longplay soundtrack", "The Legend of Zelda: The Minish Cap", 2004, /another version/],
  ];
  for (const [title, game, year, why] of no) assert.match(longplayTitleReason(title, game, year) ?? "", why, title);
});

test("archive longplay: the writer's platforms decide the version (review, 11 Dec)", () => {
  const ok: Array<[string, string, number, string]> = [
    ["Game Boy Advance Longplay [033] The Legend of Zelda:  The Minish Cap", "The Legend of Zelda: The Minish Cap", 2004, "Game Boy Advance"],
    ["NES Longplay [224] Final Fantasy 1", "Final Fantasy", 1987, "NES, Famicom"],
    ["PSX Longplay [006] Final Fantasy VIII", "Final Fantasy VIII", 1999, "PlayStation, PC"],
  ];
  for (const [title, game, year, platforms] of ok)
    assert.equal(longplayTitleReason(title, game, year, platforms), undefined, title);
  const no: Array<[string, string, number, string, RegExp]> = [
    // The US "Final Fantasy III" on the SNES is Final Fantasy VI.
    ["SNES Longplay [123] Final Fantasy III", "Final Fantasy III", 1990, "NES", /another platform/],
    ["PC Longplay [500] Final Fantasy VI", "Final Fantasy VI", 1994, "SNES", /another platform/],
    // A remake's entry never takes the original's play.
    ["Game Boy Longplay [090] The Legend of Zelda: Link's Awakening", "The Legend of Zelda: Link's Awakening", 2019, "Nintendo Switch", /another platform/],
    ["Android Longplay - Final Fantasy", "Final Fantasy", 1987, "NES", /later platform|another platform/],
  ];
  for (const [title, game, year, platforms, why] of no)
    assert.match(longplayTitleReason(title, game, year, platforms) ?? "", why, title);
  // A later year in the title is a later release, platform or none.
  assert.match(longplayTitleReason("Longplay - The Legend of Zelda: Link's Awakening (2019)", "The Legend of Zelda: Link's Awakening", 1993) ?? "", /later release \(2019\)/);
  assert.deepEqual([...platformsNamed("SNES, Wii Virtual Console")], ["Super Nintendo", "Wii"]);
  assert.deepEqual([...platformsNamed("Nintendo Entertainment System")], ["NES"]);
  assert.deepEqual([...platformsNamed("")], []);
});

test("archive longplay: only licences a commercial channel may use count as licensed", () => {
  assert.equal(usableLicence("http://creativecommons.org/licenses/by/4.0/"), true);
  assert.equal(usableLicence("https://creativecommons.org/licenses/by-sa/3.0/"), true);
  assert.equal(usableLicence("http://creativecommons.org/publicdomain/zero/1.0/"), true);
  assert.equal(usableLicence("http://creativecommons.org/licenses/by-nc/3.0/"), false);
  assert.equal(usableLicence("http://creativecommons.org/licenses/by-nd/4.0/"), false);
  assert.equal(usableLicence(""), false);
});

test("archive longplay: platforms, lengths, search and files are read", () => {
  assert.deepEqual(platformOf("Game Boy Advance Longplay [033] Zelda"), { name: "Game Boy Advance", year: 2001 });
  assert.deepEqual(platformOf("SNES Longplay [315] Zelda"), { name: "Super Nintendo", year: 1990 });
  assert.equal(platformOf("PC Longplay [108] Final Fantasy VIII")?.name, "PC");
  assert.equal(parseLength("26493.41"), 26493.41);
  assert.equal(parseLength("1:02:03"), 3723);
  assert.equal(parseLength(""), 0);
  const url = new URL(archiveSearchUrl("The Legend of Zelda: The Minish Cap"));
  assert.equal(url.searchParams.get("q"), "title:(longplay) AND mediatype:(movies) AND title:(legend AND zelda AND minish AND cap)");
  // Numbers are left to the matcher: "VI" and "6" are both written.
  assert.match(new URL(archiveSearchUrl("Final Fantasy VI")).searchParams.get("q")!, /title:\(final AND fantasy\)$/);
  assert.deepEqual(
    parseSearch({
      response: {
        docs: [
          { identifier: "Game_Boy_Advance_Longplay_033_The_Legend_of_Zelda_The_Minish_Cap", title: "GBA Longplay [033] Minish Cap", creator: "Tsunao", collection: ["worldoflongplays"] },
          { identifier: "bad id/../x", title: "x" },
        ],
      },
    }),
    [{ identifier: "Game_Boy_Advance_Longplay_033_The_Legend_of_Zelda_The_Minish_Cap", title: "GBA Longplay [033] Minish Cap", creator: "Tsunao", collection: ["worldoflongplays"] }],
  );
  const files = pickFiles({
    files: [
      { name: "a.gif", format: "Animated GIF" },
      { name: "GBALongplay033.mkv", format: "Matroska", source: "original", length: "26493.41" },
      { name: "GBALongplay033.mp4", format: "h.264", source: "derivative", length: "26493.41", size: "2605852176", height: "360" },
      { name: "x.thumbs/GBALongplay033_000001.jpg", format: "Thumbnail" },
    ],
  });
  assert.deepEqual(files, [{ name: "GBALongplay033.mp4", seconds: 26493.41, height: 360, bytes: 2605852176 }]);
  assert.equal(archiveCredit("Tsunao"), "GAMEPLAY: TSUNAO / ARCHIVE.ORG");
  assert.equal(gameplayCredit({ kind: "archive", channelTitle: "Tsunao" }), "GAMEPLAY: TSUNAO / ARCHIVE.ORG");
});

test("archive longplay: the writer's platform first, then World of Longplays, then the longest", () => {
  const ranked = rankLongplays(
    [
      { title: "PSX Longplay Final Fantasy IV (US)", collection: ["gamevideos"], seconds: 9000 },
      { title: "SNES Longplay Final Fantasy IV", collection: ["worldoflongplays"], seconds: 8000 },
      { title: "PC Longplay Final Fantasy IV", collection: ["worldoflongplays"], seconds: 9500 },
    ],
    "Super Nintendo",
  );
  assert.deepEqual(ranked.map((r) => r.title.split(" ")[0]), ["SNES", "PC", "PSX"]);
});

test("archive longplay: windows are spread past the opening and before the credits, across a split playthrough", () => {
  const w = windowStarts(10_000, 4, 150);
  assert.equal(w.length, 4);
  assert.ok(w[0]! >= 600 && w.at(-1)! + 150 <= 9200, JSON.stringify(w));
  assert.ok(w.every((x, i) => i === 0 || x > w[i - 1]!));
  // A later round cuts other stretches.
  const r1 = windowStarts(10_000, 4, 150, 1);
  assert.ok(r1.every((x) => w.every((y) => Math.abs(x - y) >= 150)), JSON.stringify(r1));
  // Round 2 is not round 0 again (the moving gate's second round, review 11 Dec), nor round 1.
  const r2 = windowStarts(10_000, 4, 150, 2);
  assert.ok(r2.every((x) => [...w, ...r1].every((y) => Math.abs(x - y) >= 150)), JSON.stringify(r2));
  const split = longplayWindows(
    [
      { name: "part1.mp4", seconds: 3000 },
      { name: "part2.mp4", seconds: 3000 },
    ],
    4,
    150,
  );
  assert.equal(split.length, 4);
  assert.deepEqual([...new Set(split.map((x) => x.file))], ["part1.mp4", "part2.mp4"]);
  assert.ok(split.every((x) => x.from >= 0 && x.from + 150 <= 3000));
});

test("archive longplay: found, matched and its answers kept on disk (no network)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "archive-lp-"));
  const asked: string[] = [];
  const fetchJson = async (url: string) => {
    asked.push(url);
    if (url.includes("advancedsearch"))
      return {
        response: {
          docs: [
            { identifier: "GBA_Minish", title: "Game Boy Advance Longplay [033] The Legend of Zelda: The Minish Cap", creator: "Tsunao", collection: ["worldoflongplays"] },
            { identifier: "Minish_Review", title: "The Minish Cap review", creator: "someone" },
            { identifier: "DS_FourSwords", title: "Nintendo DS Longplay - The Legend of Zelda: Four Swords - Anniversary Edition (US)" },
          ],
        },
      };
    if (url.endsWith("/GBA_Minish"))
      return {
        metadata: { title: "Game Boy Advance Longplay [033] The Legend of Zelda:  The Minish Cap", creator: "Tsunao" },
        files: [{ name: "GBALongplay033.mp4", format: "h.264", length: "26493.41" }],
      };
    throw new Error(`unexpected ${url}`);
  };
  const o = { cacheDir: dir, fetchJson };
  const got = await findLongplays("The Legend of Zelda: The Minish Cap", 2004, "Game Boy Advance", o);
  assert.equal(got.length, 1);
  assert.equal(got[0]!.identifier, "GBA_Minish");
  assert.equal(got[0]!.creator, "Tsunao");
  assert.equal(Math.round(got[0]!.seconds), 26493);
  const n = asked.length;
  await findLongplays("The Legend of Zelda: The Minish Cap", 2004, "Game Boy Advance", o);
  assert.equal(asked.length, n, "the second look is answered from the disk");
  // A search that fails gives none and never throws, unless asked to be strict (the precheck tells outage from none).
  const down = async () => {
    throw new Error("down");
  };
  assert.deepEqual(await findLongplays("Spirit Tracks", 2009, "", { cacheDir: dir, fetchJson: down }), []);
  await assert.rejects(findLongplays("Spirit Tracks", 2009, "", { cacheDir: dir, fetchJson: down, strict: true }), /down/);
  // An error body is not kept: the next look asks again.
  let errorAsked = 0;
  const flaky = async () => (errorAsked++, { error: "busy" });
  await assert.rejects(findLongplays("Phantom Hourglass", 2007, "", { cacheDir: dir, fetchJson: flaky, strict: true }), /no answer/);
  await assert.rejects(findLongplays("Phantom Hourglass", 2007, "", { cacheDir: dir, fetchJson: flaky, strict: true }), /no answer/);
  assert.equal(errorAsked, 2);
  // Licensed only: an item without a usable licence is left out.
  assert.deepEqual(await findLongplays("The Legend of Zelda: The Minish Cap", 2004, "Game Boy Advance", { ...o, licensedOnly: true }), []);
  await fs.rm(dir, { recursive: true, force: true });
});

test("archive longplay: the cache sits beside the YouTube library when the drive can be written", () => {
  assert.equal(
    archiveCacheDir({ dataDir: "/d", ytWholeDir: "/Volumes/Storage/pulse-ytlibrary", canWrite: () => true }),
    path.join("/Volumes/Storage", "pulse-archivelongplay"),
  );
  assert.equal(archiveCacheDir({ dataDir: "/d", ytWholeDir: "/Volumes/Storage/pulse-ytlibrary", canWrite: () => false }), path.join("/d", "archivelongplay"));
  assert.equal(archiveCacheDir({ dir: "/x/y", dataDir: "/d" }), path.resolve("/x/y"));
});

test("archive longplay: the description credits each item once, with its page", () => {
  const credits = longplayCredits([
    { provenance: 'Longplay "Game Boy Advance Longplay [033] Minish Cap" by Tsunao on the Internet Archive (https://archive.org/details/GBA_Minish/GBALongplay033.mp4#t=1200s), 8s at 3.0s of the downloaded section, muted' },
    { provenance: 'Longplay "Game Boy Advance Longplay [033] Minish Cap" by Tsunao on the Internet Archive (https://archive.org/details/GBA_Minish/GBALongplay033.mp4#t=4800s), 6s at 1.0s of the downloaded section, with game sound' },
    { provenance: 'Gameplay "x" by y, Creative Commons Attribution licence (CC BY) (https://youtu.be/x), 4s' },
  ]);
  assert.deepEqual([...credits], [["https://archive.org/details/GBA_Minish", "Tsunao"]]);
});
