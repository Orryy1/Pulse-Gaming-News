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
  itemYearOf,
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

    ["NES Longplay [224] Final Fantasy 1", "Final Fantasy", 1987],
    ["SNES_Longplay-053-Final_Fantasy_IV", "Final Fantasy IV", 1991],
    ["PSX Longplay [006] Final Fantasy VIII", "Final Fantasy VIII", 1999],
    ["Xbox Longplay [004] Ninja Gaiden", "Ninja Gaiden", 2004],
    ["Longplay 0003 Final Fantasy XII PS2", "Final Fantasy XII", 2006],
    ["PSX Longplay [123] Resident Evil 2", "Resident Evil 2", 1998],
    // A year that is the game's own name says nothing about the release.
    ["PS2 Longplay FIFA Football 2003", "FIFA Football 2003", 2002],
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
    ["PS2 Longplay 070 Final Fantasy X-2", "Final Fantasy X", 2001, /not this game/],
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
    ["Game Boy Longplay [090] The Legend of Zelda: Link's Awakening", "The Legend of Zelda: Link's Awakening", 2019, "Nintendo Switch", /released in 2019/],
    ["Game Boy Advance Longplay - Final Fantasy Adventure", "Final Fantasy Adventure", 2003, "Game Boy", /another platform/],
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

test("archive longplay: a newer game's name on an older game is refused (review, 11 Dec)", () => {
  // Longplays are only for games before 2008: the 2023 Resident Evil 4 and the 2013 Tomb Raider share older names.
  assert.match(longplayTitleReason("PS4 Longplay Resident Evil 4", "Resident Evil 4", 2023, "PlayStation 5, PC") ?? "", /released in 2023/);
  assert.match(longplayTitleReason("PC Longplay Tomb Raider (1996)", "Tomb Raider", 2013, "PC") ?? "", /released in 2013/);
  assert.match(longplayTitleReason("PSX Longplay [123] Resident Evil 2", "Resident Evil 2", 2019, "PS4") ?? "", /released in 2019/);
  assert.match(longplayTitleReason("PSX Longplay [123] Resident Evil 2", "Resident Evil 2") ?? "", /no release year/);
  // The 1998 Resident Evil 2 never takes the 2019 remake's play, on a later platform or a yearless one.
  assert.match(longplayTitleReason("PS4 Longplay Resident Evil 2 (2019)", "Resident Evil 2", 1998) ?? "", /later platform/);
  assert.match(longplayTitleReason("PC Longplay Resident Evil 2 (2019)", "Resident Evil 2", 1998) ?? "", /later release \(2019\)/);
  // A 2005 Resident Evil 4 never takes a PS4 longplay of the same name.
  assert.match(longplayTitleReason("PS4 Longplay Resident Evil 4", "Resident Evil 4", 2005) ?? "", /later platform/);
  // A year in the title before the entry's is an older game of the name; a platform far older than the game too.
  assert.match(longplayTitleReason("Arcade Longplay [300] Ninja Gaiden (1988)", "Ninja Gaiden", 2004) ?? "", /earlier release \(1988\)/);
  assert.match(longplayTitleReason("NES Longplay [050] Ninja Gaiden", "Ninja Gaiden", 2004) ?? "", /too old/);
  assert.equal(longplayTitleReason("NES Longplay [050] Ninja Gaiden", "Ninja Gaiden", 1988), undefined);
  // A yearless platform (PC, arcade, Amiga, MSX) needs its year, from the title or the item's own date.
  assert.match(longplayTitleReason("PC Longplay [108] Tomb Raider", "Tomb Raider", 1996) ?? "", /no year to tell/);
  assert.equal(longplayTitleReason("PC Longplay [108] Tomb Raider (1996)", "Tomb Raider", 1996), undefined);
  assert.equal(longplayTitleReason("PC Longplay [108] Tomb Raider", "Tomb Raider", 1996, undefined, 1997), undefined);
  assert.match(longplayTitleReason("PC Longplay [108] Tomb Raider", "Tomb Raider", 1996, undefined, 2013) ?? "", /no year to tell/);
  // A late game on an old platform is still its own release (the NES launched in 1983).
  assert.equal(longplayTitleReason("NES Longplay [500] Kirby's Adventure", "Kirby's Adventure", 1993, "NES"), undefined);
  assert.equal(longplayTitleReason("PSX Longplay [700] Final Fantasy XI", "Final Fantasy XI", 2006), undefined);
  // A catalogue number is never read as a year.
  assert.match(longplayTitleReason("PC Longplay [1996] Tomb Raider", "Tomb Raider", 1996) ?? "", /no year to tell/);
  assert.equal(longplayTitleReason("Arcade Longplay [2001] Ninja Gaiden (1988)", "Ninja Gaiden", 1988), undefined);
  assert.equal(itemYearOf({ date: "2011-04-02" }), 2011);
  assert.equal(itemYearOf({ year: ["1999"] }), 1999);
  assert.equal(itemYearOf({}), undefined);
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
  assert.deepEqual(await findLongplays("Spirit Tracks", 2006, "", { cacheDir: dir, fetchJson: down }), []);
  await assert.rejects(findLongplays("Spirit Tracks", 2006, "", { cacheDir: dir, fetchJson: down, strict: true }), /down/);
  // A newer game is never asked about: no request at all.
  let newer = 0;
  assert.deepEqual(await findLongplays("Spirit Tracks", 2009, "", { cacheDir: dir, fetchJson: async () => (newer++, {}), strict: true }), []);
  assert.equal(newer, 0);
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

test("archive longplay: one call's cuts stop when its time is spent (review, 11 Dec)", async () => {
  const { archiveClips, archiveCutTimeout } = await import("../src/assets/gameplay.ts");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "archive-lp-"));
  const fetchJson = async (url: string) =>
    url.includes("advancedsearch")
      ? { response: { docs: [{ identifier: "GBA_Minish", title: "Game Boy Advance Longplay [033] The Legend of Zelda: The Minish Cap", creator: "Tsunao" }] } }
      : {
          metadata: { title: "Game Boy Advance Longplay [033] The Legend of Zelda: The Minish Cap", creator: "Tsunao" },
          files: [{ name: "GBALongplay033.mp4", format: "h.264", length: "26493.41" }],
        };
  const got = await archiveClips({
    game: "The Legend of Zelda: The Minish Cap",
    franchise: "The Legend of Zelda",
    year: 2004,
    platforms: "Game Boy Advance",
    episodeDir: dir,
    targets: [],
    harvest: { only: true } as never,
    maxClips: 4,
    archive: { cacheDir: dir, fetchJson },
    // An ffmpeg that would be called for a cut: none may start on a spent budget.
    ffmpeg: process.execPath,
    encode: [],
    budgetMs: 1,
    windows: 3,
    windowSeconds: 60,
  });
  assert.deepEqual(got, []);
  // A cut that started would have made its window folder in the cache.
  await assert.rejects(fs.stat(path.join(dir, "windows")), "no cut was begun");
  assert.equal(archiveCutTimeout(400_000, 150), 400_000);
  assert.equal(archiveCutTimeout(299_000, 150), undefined, "a 150 s window is never started on less than 300 s");
  assert.equal(archiveCutTimeout(59_000, 10), undefined);
});

test("archive longplay: a title with no platform needs the game's year (final review, 11 Dec)", () => {
  // Accepted before: the item's year was a later remake's or a re-upload's, and nothing in the title placed it.
  assert.match(String(longplayTitleReason("Doom Longplay (no commentary)", "Doom", 1993, undefined, 2016)), /no platform and no year/);
  assert.match(String(longplayTitleReason("Tomb Raider Longplay", "Tomb Raider", 1996, undefined, 2013)), /no platform and no year/);
  assert.match(String(longplayTitleReason("Tomb Raider Longplay", "Tomb Raider", 1996, "PlayStation", 2013)), /no platform and no year/);
  // The item's year, or one in the title, within a year of the game's: taken.
  assert.equal(longplayTitleReason("Doom Longplay", "Doom", 1993, undefined, 1994), undefined);
  assert.equal(longplayTitleReason("Tomb Raider Longplay (1996)", "Tomb Raider", 1996, undefined, 2013), undefined);
  // The arcade Pac-Man is not the Atari 2600's.
  assert.equal(platformOf("Longplay - Pac-Man [Atari 2600]")?.name, "Atari 2600");
  assert.match(String(longplayTitleReason("Longplay - Pac-Man [Atari 2600]", "Pac-Man", 1980, "Arcade")), /another platform's version \(Atari 2600/);
});

test("archive longplay: Super NES is the Super Nintendo, PlayStation Portable the PSP (final review, 11 Dec)", () => {
  assert.equal(platformOf("Super NES Longplay [091] Final Fantasy III (US)")?.name, "Super Nintendo");
  assert.match(
    String(longplayTitleReason("Super NES Longplay [091] Final Fantasy III (US)", "Final Fantasy III", 1990, "NES")),
    /another platform's version \(Super Nintendo/,
  );
  assert.equal(longplayTitleReason("NES Longplay [500] Final Fantasy III", "Final Fantasy III", 1990, "NES"), undefined);
  // The writer's platforms map the same way, in the order written.
  assert.deepEqual([...platformsNamed("Super NES, NES")], ["Super Nintendo", "NES"]);
  assert.deepEqual([...platformsNamed("PlayStation Portable")], ["PSP"]);
  assert.equal(platformOf("PlayStation Portable Longplay [010] Lumines")?.name, "PSP");
});

test("archive longplay: older platforms are known, unknown ones refuse, the first platform leads (final review, 11 Dec)", () => {
  for (const [title, name] of [
    ["Atari 7800 Longplay [005] Ninja Golf", "Atari 7800"],
    ["Atari Lynx Longplay [020] Shadow of the Beast", "Lynx"],
    ["Atari Jaguar Longplay [003] Tempest 2000", "Jaguar"],
    ["C64 Longplay [100] Turrican", "Commodore 64"],
    ["ZX Spectrum Longplay [050] Head over Heels", "ZX Spectrum"],
    ["Amstrad CPC Longplay [010] Gryzor", "Amstrad CPC"],
    ["Apple II Longplay [004] Karateka", "Apple II"],
    ["N-Gage Longplay [002] Pathway to Glory", "N-Gage"],
    ["Atari STE Longplay [004] Stardust", "Atari ST"],
  ] as const)
    assert.equal(platformOf(title)?.name, name, title);
  // Platforms the table does not know are no licence to take any platform's play.
  assert.match(String(longplayTitleReason("Mega Drive Longplay [100] Aladdin", "Aladdin", 1993, "Philips CD-i")), /not ones this check knows/);
  // Two games share the name: the entry's first platform is taken, the other needs its year.
  const sonic = "Mega Drive, Master System";
  assert.equal(longplayTitleReason("Mega Drive Longplay [001] Sonic the Hedgehog", "Sonic the Hedgehog", 1991, sonic), undefined);
  assert.match(String(longplayTitleReason("Master System Longplay [012] Sonic the Hedgehog", "Sonic the Hedgehog", 1991, sonic)), /not the entry's first platform/);
  const aladdin = "Mega Drive, SNES";
  assert.equal(longplayTitleReason("Mega Drive Longplay [100] Aladdin", "Aladdin", 1993, aladdin), undefined);
  assert.match(String(longplayTitleReason("SNES Longplay [100] Aladdin", "Aladdin", 1993, aladdin)), /not the entry's first platform \(Mega Drive\)/);
  assert.equal(longplayTitleReason("SNES Longplay [100] Aladdin (1993)", "Aladdin", 1993, aladdin), undefined);
  // And it is ranked first.
  const ranked = rankLongplays([{ title: "SNES Longplay [100] Aladdin" }, { title: "Mega Drive Longplay [100] Aladdin" }], aladdin);
  assert.equal(ranked[0]!.title, "Mega Drive Longplay [100] Aladdin");
});

test("archive longplay: the gate's and the gather's budgets cut windows that fit (final review, 11 Dec)", async () => {
  const { archiveCutTimeout, archiveWindowSeconds, ARCHIVE_CALL_MS, ARCHIVE_CUT_SHARE } = await import("../src/assets/gameplay.ts");
  const { ARCHIVE_GATE_CALL_MS, ARCHIVE_GATHER_CALL_MS } = await import("../src/pipeline.ts");
  // 6 minutes at 0.6 is 216 s of cutting: a 150 s window (300 s) never started; its window is now 60 s.
  assert.equal(archiveCutTimeout(ARCHIVE_GATE_CALL_MS * ARCHIVE_CUT_SHARE, 150), undefined);
  assert.equal(archiveWindowSeconds(ARCHIVE_GATE_CALL_MS), 54);
  // The gate's and the gather's budgets, the smallest calls either makes, and a 15-entry ranking's share of 45 minutes.
  const { ARCHIVE_GATHER_MIN_MS, archiveGatherCallMs } = await import("../src/pipeline.ts");
  const { ARCHIVE_MIN_BUDGET_MS } = await import("../src/pipeline.ts");
  for (const budget of [ARCHIVE_GATE_CALL_MS, ARCHIVE_GATHER_CALL_MS, ARCHIVE_CALL_MS, ARCHIVE_GATHER_MIN_MS, ARCHIVE_MIN_BUDGET_MS, archiveGatherCallMs(45 * 60_000, 15)]) {
    const seconds = archiveWindowSeconds(budget);
    assert.ok(archiveCutTimeout(budget * ARCHIVE_CUT_SHARE, seconds) !== undefined, `${budget} ms cuts a ${seconds} s window`);
    // With 30 s of the cutting time left to the archive.org search and metadata reads.
    assert.ok(archiveCutTimeout(budget * ARCHIVE_CUT_SHARE - 30_000, seconds) !== undefined, `${budget} ms searches, then cuts`);
  }
  assert.equal(archiveWindowSeconds(ARCHIVE_CALL_MS), 150);
});

test("archive longplay: a call its caller gave up on cuts nothing and returns nothing (final review, 11 Dec)", async () => {
  const { archiveClips } = await import("../src/assets/gameplay.ts");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "archive-lp-"));
  const stop = new AbortController();
  const fetchJson = async (url: string) => {
    if (url.includes("advancedsearch"))
      return { response: { docs: [{ identifier: "GBA_Minish", title: "Game Boy Advance Longplay [033] The Legend of Zelda: The Minish Cap", creator: "Tsunao" }] } };
    // The caller's time runs out while the item is read.
    stop.abort();
    return {
      metadata: { title: "Game Boy Advance Longplay [033] The Legend of Zelda: The Minish Cap", creator: "Tsunao" },
      files: [{ name: "GBALongplay033.mp4", format: "h.264", length: "26493.41" }],
    };
  };
  const got = await archiveClips({
    game: "The Legend of Zelda: The Minish Cap",
    franchise: "The Legend of Zelda",
    year: 2004,
    platforms: "Game Boy Advance",
    episodeDir: dir,
    targets: [],
    harvest: { only: true } as never,
    maxClips: 4,
    archive: { cacheDir: dir, fetchJson },
    ffmpeg: process.execPath,
    encode: [],
    budgetMs: 20 * 60_000,
    signal: stop.signal,
  });
  assert.deepEqual(got, []);
  await assert.rejects(fs.stat(path.join(dir, "windows")), "no cut was begun");
});

test("archive longplay: an unwritable drive is asked again, and the fallback is capped at 2 GB (final review, 11 Dec)", async () => {
  const { archiveDir, archiveCacheCapBytes, ARCHIVE_FALLBACK_MAX_GB, ARCHIVE_DRIVE_RECHECK_MS } = await import("../src/assets/footageprobes.ts");
  const before = process.env.YT_WHOLE_DIR;
  const drive = path.resolve("/Volumes/Storage/pulse-ytlibrary-test");
  process.env.YT_WHOLE_DIR = drive;
  try {
    const cfg = { archiveLongplayDir: undefined, dataDir: path.resolve("/d"), archiveLongplayMaxGb: 40 } as never;
    let writable = false;
    let asked = 0;
    const canWrite = () => {
      asked++;
      return writable;
    };
    const t0 = 1_000_000;
    const fallback = archiveDir(cfg, canWrite, t0);
    assert.equal(fallback, path.join(path.resolve("/d"), "archivelongplay"));
    assert.equal(archiveCacheCapBytes(cfg, fallback), ARCHIVE_FALLBACK_MAX_GB * 1024 ** 3);
    // The drive wakes up: within 10 minutes the fallback is kept (the check can block for seconds), then it is asked again.
    writable = true;
    const asked1 = asked;
    assert.equal(archiveDir(cfg, canWrite, t0 + 60_000), fallback);
    assert.equal(asked, asked1, "not asked again within ARCHIVE_DRIVE_RECHECK_MS");
    const onDrive = archiveDir(cfg, canWrite, t0 + ARCHIVE_DRIVE_RECHECK_MS + 1);
    assert.equal(onDrive, path.join(path.dirname(drive), "pulse-archivelongplay"));
    assert.equal(archiveCacheCapBytes(cfg, onDrive), 40 * 1024 ** 3);
    const n = asked;
    archiveDir(cfg, canWrite, t0 + 10 * ARCHIVE_DRIVE_RECHECK_MS);
    assert.equal(asked, n, "a writable drive is not asked again");
    // A set ARCHIVE_LONGPLAY_DIR keeps its own cap, even inside DATA_DIR.
    const set = { archiveLongplayDir: path.resolve("/d/archivelongplay"), dataDir: path.resolve("/d"), archiveLongplayMaxGb: 40 } as never;
    assert.equal(archiveCacheCapBytes(set, path.resolve("/d/archivelongplay")), 40 * 1024 ** 3);
  } finally {
    if (before === undefined) delete process.env.YT_WHOLE_DIR;
    else process.env.YT_WHOLE_DIR = before;
  }
});
