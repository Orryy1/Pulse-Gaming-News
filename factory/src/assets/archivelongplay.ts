// Longplays from the Internet Archive (11 Dec 2026): moving footage of older games that does not depend on YouTube.
// Three long videos died at the render in two days on the empty slate after hours of narration (Cyberpunk, Final
// Fantasy and "12 Top-Down Zelda Games, Ranked"): the Mac fetches YouTube only through the small signed-in lane, and
// Nintendo's and older handheld games have no Steam footage, so nine of twelve Zelda entries had stills only. The
// World of Longplays series (and others like it) keeps complete, unedited playthroughs of thousands of games on
// archive.org, plain gameplay of the original release with no commentary.
//
// - Found with archive.org's advanced search (title words + "longplay", movies only) and matched strictly: the title
//   must say "longplay" and name exactly this game once its platform, numbering, part and region labels are set aside
//   (canonicalGame, so "VI" is "6"); remakes, remasters, HD and pixel versions, hacks, homebrew, demos, mods, master
//   quests and randomisers are refused, and so is a version on a platform that came out after the game (a Game Boy
//   Advance port of a 1991 Super Nintendo game, the Switch remake of Link's Awakening), so the footage is the game the
//   line is about. Reviews, music and trailers never say "longplay" and never match.
// - The item's own mp4 (archive.org's metadata API) is read over HTTP: ffmpeg cuts only the windows it needs (-ss
//   before the input, so the server is asked for those byte ranges), spread through the playthrough past its opening
//   menus. Windows are kept in a cache (ARCHIVE_LONGPLAY_DIR; the Mac's external drive next to the YouTube library
//   when it can be written, else DATA_DIR/archivelongplay), least recently used out first past ARCHIVE_LONGPLAY_MAX_GB.
// - The windows then go through the same clip route as licensed gameplay (src/assets/gameplay.ts clipsFrom): the line
//   match, the facecam, gore and edge-text screen, the crop or drop for burned-in text, the jump trim and the sound
//   check. Credited on screen "GAMEPLAY: <UPLOADER> / ARCHIVE.ORG" and in the provenance with the item's address.
// - Polite: an honest user agent, one request at a time with a gap, every search and metadata answer cached on disk
//   for a week, and a 429 or 503 stops asking for an hour. Settings: ARCHIVE_LONGPLAYS (default on),
//   ARCHIVE_LONGPLAY_DIR, ARCHIVE_LONGPLAY_MAX_GB (20).
//
// The YouTube-free stock search (src/assets/stock.ts) also reads archive.org and deliberately refuses "longplay": that
// filter stays. This is a separate source of game footage, asked only for a game's own chapter.

import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { canonicalGame } from "../sceneindex/gamenames.ts";
import { errorMessage, log } from "../lib/util.ts";
import { runCapped } from "../lib/child.ts";
import { FFPROBE } from "../lib/bin.ts";

/** The honest name every request carries. */
export const ARCHIVE_USER_AGENT = "PulseGamingNewsBot/1.0 (longplay footage lookup; archive.org advancedsearch and metadata)";
/** Gap between two requests to archive.org. */
export const ARCHIVE_GAP_MS = 1000;
/** Search and metadata answers are kept this long. */
export const ARCHIVE_CACHE_DAYS = 7;
/** After a 429 or 503 nothing is asked for this long. */
export const ARCHIVE_BACKOFF_MS = 60 * 60_000;

// ---------------------------------------------------------------------------------------------------------
// Matching (pure).

/** Platforms as longplay titles name them, with the year each came out (undefined: a computer, any year). */
export const PLATFORMS: Array<{ re: RegExp; name: string; year?: number }> = [
  { re: /\bswitch\s*2\b/i, name: "Switch 2", year: 2025 },
  { re: /\b(nintendo\s+)?switch\b/i, name: "Switch", year: 2017 },
  { re: /\bwii\s*u\b/i, name: "Wii U", year: 2012 },
  { re: /\b(nintendo\s+)?wii\b/i, name: "Wii", year: 2006 },
  { re: /\b(nintendo\s+)?3ds\b/i, name: "3DS", year: 2011 },
  { re: /\b(nintendo\s+)?dsi?\b|\bnds\b/i, name: "DS", year: 2004 },
  { re: /\bgame\s*boy\s*advance\b|\bgba\b/i, name: "Game Boy Advance", year: 2001 },
  { re: /\bgame\s*boy\s*colou?r\b|\bgbc\b/i, name: "Game Boy Color", year: 1998 },
  { re: /\bgame\s*boy\b|\bgb\b/i, name: "Game Boy", year: 1989 },
  { re: /\bgame\s*cube\b|\bgcn?\b/i, name: "GameCube", year: 2001 },
  { re: /\bn64\b|\bnintendo[\s-]*64\b|\b64\s*dd\b/i, name: "Nintendo 64", year: 1996 },
  // Before the NES: "Super NES" is the Super Nintendo (final review, 11 Dec).
  { re: /\bsnes\b|\bsuper\s+(nintendo|famicom|nes)\b|\bsfc\b/i, name: "Super Nintendo", year: 1990 },
  { re: /\bfds\b|\bfamicom\s+disk\b/i, name: "Famicom Disk System", year: 1986 },
  { re: /\bnes\b|\bfamicom\b|\bnintendo\s+entertainment\s+system\b/i, name: "NES", year: 1983 },
  { re: /\bvirtual\s*boy\b/i, name: "Virtual Boy", year: 1995 },
  { re: /\bps5\b|\bplaystation\s*5\b/i, name: "PlayStation 5", year: 2020 },
  { re: /\bps4\b|\bplaystation\s*4\b/i, name: "PlayStation 4", year: 2013 },
  { re: /\bps3\b|\bplaystation\s*3\b/i, name: "PlayStation 3", year: 2006 },
  { re: /\bps2\b|\bplaystation\s*2\b/i, name: "PlayStation 2", year: 2000 },
  { re: /\bpsp\b|\bplaystation\s*portable\b/i, name: "PSP", year: 2004 },
  { re: /\b(ps\s*vita|vita)\b/i, name: "PS Vita", year: 2011 },
  { re: /\bpsx\b|\bps1\b|\bpsone\b|\bplaystation\b/i, name: "PlayStation", year: 1994 },
  { re: /\bxbox\s*series\b/i, name: "Xbox Series", year: 2020 },
  { re: /\bxbox\s*one\b/i, name: "Xbox One", year: 2013 },
  { re: /\bxbox\s*360\b|\bx360\b/i, name: "Xbox 360", year: 2005 },
  { re: /\bxbox\b/i, name: "Xbox", year: 2001 },
  { re: /\bdreamcast\b/i, name: "Dreamcast", year: 1998 },
  { re: /\bsaturn\b/i, name: "Saturn", year: 1994 },
  { re: /\b(mega[\s-]*drive|genesis)\b/i, name: "Mega Drive", year: 1988 },
  { re: /\bmaster\s*system\b|\bsms\b/i, name: "Master System", year: 1985 },
  { re: /\bgame\s*gear\b/i, name: "Game Gear", year: 1990 },
  { re: /\bwonder\s*swan\b/i, name: "WonderSwan", year: 1999 },
  { re: /\bturbografx|pc\s*engine\b/i, name: "PC Engine", year: 1987 },
  { re: /\bneo[\s-]*geo\b/i, name: "Neo Geo", year: 1990 },
  { re: /\bsega[\s-]*cd\b|\bmega[\s-]*cd\b/i, name: "Sega CD", year: 1991 },
  { re: /\b32x\b/i, name: "32X", year: 1994 },
  { re: /\b3do\b/i, name: "3DO", year: 1993 },
  { re: /\bandroid\b|\bios\b|\biphone\b|\bipad\b|\bmobile\b/i, name: "Mobile", year: 2008 },
  { re: /\bn-?gage\b/i, name: "N-Gage", year: 2003 },
  { re: /\batari\s*2600\b|\bvcs\b/i, name: "Atari 2600", year: 1977 },
  { re: /\batari\s*7800\b/i, name: "Atari 7800", year: 1986 },
  { re: /\b(atari\s*)?lynx\b/i, name: "Lynx", year: 1989 },
  { re: /\b(atari\s*)?jaguar\b/i, name: "Jaguar", year: 1993 },
  { re: /\bc64\b|\bcommodore\s*64\b/i, name: "Commodore 64", year: 1982 },
  { re: /\bzx\s*spectrum\b/i, name: "ZX Spectrum", year: 1982 },
  { re: /\bamstrad\b|\bcpc\b/i, name: "Amstrad CPC", year: 1984 },
  { re: /\bapple\s*(ii|2)(\s*gs|e|c)?\b/i, name: "Apple II", year: 1977 },
  { re: /\batari\s*ste?\b/i, name: "Atari ST" },
  { re: /\barcade\b|\bmame\b/i, name: "Arcade" },
  { re: /\bamiga\b/i, name: "Amiga" },
  { re: /\bmsx\b/i, name: "MSX" },
  { re: /\bdos\b|\bpc\b|\bwindows\b|\bsteam\b/i, name: "PC" },
];

/** The platform a longplay's title names first (pure): "SNES Longplay [315] ..." is the Super Nintendo. */
export function platformOf(title: string): { name: string; year?: number } | undefined {
  let best: { at: number; name: string; year?: number } | undefined;
  for (const p of PLATFORMS) {
    const m = p.re.exec(title.replace(/_/g, " "));
    if (m && (!best || m.index < best.at)) best = { at: m.index, name: p.name, year: p.year };
  }
  return best && { name: best.name, ...(best.year ? { year: best.year } : {}) };
}

/** The platforms a writer named for an entry ("SNES, Wii Virtual Console"), as the table's names (pure). */
export function platformsNamed(platforms = ""): Set<string> {
  return new Set(
    platforms
      .split(/[,;/&|]|\band\b|\bor\b/i)
      .map((p) => platformOf(p)?.name)
      .filter((p): p is string => !!p),
  );
}

/** Another version than the game the line is about, or not plain play: refused unless the game's own title says it. */
const NOT_THIS_VERSION =
  /\b(remaster(ed)?|remake|enhanced|hd|4k texture|texture pack|pixel|reforged|definitive|anniversary|deluxe|dx|3d|master quest|second quest|2nd quest|hack|romhack|rom hack|homebrew|mod|modded|randomi[sz]er|demo|beta|prototype|proto|tas|tool[- ]assisted|speedrun|any%|100%|translation|ft|bootleg|unlicen[sc]ed|review|soundtrack|ost|music|trailer|commentary)\b/i;

/** The words a longplay title carries around the game's name: series labels, numbering, parts, regions. */
function coreTitle(title: string): string {
  let t = title.replace(/_/g, " ").replace(/\s+/g, " ");
  // Everything up to and including "longplay" and its catalogue number: "Game Boy Advance Longplay [033] ".
  const lp = /longpl?a?y/i.exec(t);
  if (lp) {
    const before = t.slice(0, lp.index);
    const after = t.slice(lp.index + lp[0].length);
    // A title with the game before "Longplay" ("Zelda Longplay") keeps that part.
    t = platformOf(before) || !before.trim() || /^\W*$/.test(before) ? after : `${before} ${after}`;
  }
  return t
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ")
    .replace(/^\W*#?\s*\d{1,5}\b\W*/, " ")
    .replace(/\b(part|pt|disc|disk|cd)\s*\d+(\s*(of|\/)\s*\d+)?.*$/i, " ")
    .replace(/\s[-:]\s*(us|usa|eu|europe|jp|japan|ww|en|eu-en|pal|ntsc)\s*$/i, " ")
    .replace(/\s+(us|usa|eu|jp|pal|ntsc)\s*$/i, " ")
    .replace(/\s+v\d+\s*$/i, " ")
    .replace(/\s+[a-c]\s*$/i, " ")
    .replace(TRAILING_PLATFORM, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A platform named after the game ("Final Fantasy 13 Xbox360"). */
const TRAILING_PLATFORM = new RegExp(`\\s(?:${PLATFORMS.map((p) => p.re.source).join("|")})\\s*$`, "i");

/**
 * Longplays are for games released before this year: older games, which have no store trailers. A newer game's name
 * is often an older game's too (Resident Evil 4 of 2023 and of 2005, Tomb Raider of 2013 and of 1996).
 */
export const ARCHIVE_BEFORE_YEAR = 2008;
/**
 * A platform launched this many years or more before the game is too old to be its release (review, 11 Dec). Generous on
 * purpose: late games came out long after a launch (Kirby's Adventure on the 1983 NES in 1993, PlayStation games in 2006).
 */
export const PLATFORM_MAX_AGE = 13;

/** The years a text names (1970-2039), as numbers (pure). */
const yearsIn = (s: string): number[] => [...s.matchAll(/\b(19[7-9]\d|20[0-3]\d)\b/g)].map((m) => Number(m[1]));

/**
 * Why a longplay item is not footage of this game, or undefined when it is (pure). Strict on purpose: a wrong game on
 * screen under a line about another is worse than a still.
 */
export function longplayTitleReason(
  title: string,
  game: string,
  year?: number,
  /** The platforms the writer named for the entry: a longplay on another platform is another version. */
  platforms?: string,
  /** The item's own year (its metadata's year or date), which tells a release on a yearless platform (PC) apart. */
  itemYear?: number,
): string | undefined {
  if (!year) return "no release year to tell the version by";
  if (year >= ARCHIVE_BEFORE_YEAR) return `released in ${year}: longplays are only for games before ${ARCHIVE_BEFORE_YEAR}`;
  const t = title.replace(/_/g, " ").replace(/\bno[\s-]+commentary\b/gi, " ");
  if (!/\blongpl?a?y\b/i.test(t) && !/longplay/i.test(title)) return "not a longplay";
  const own = NOT_THIS_VERSION.exec(game);
  const bad = NOT_THIS_VERSION.exec(t.replace(/\(\s*(us|usa|eu|jp|ww|en)\s*\)/gi, " "));
  if (bad && !(own && own[0].toLowerCase() === bad[0].toLowerCase())) return `another version or not plain play ("${bad[0]}")`;
  const core = canonicalGame(coreTitle(title));
  const want = canonicalGame(game);
  if (!core || !want) return "no game named";
  // "Final Fantasy 1" is "Final Fantasy": a series' first game may carry its number.
  const same = core === want || core === `${want} 1` || `${core} 1` === want;
  if (!same) return `names "${coreTitle(title)}", not this game`;
  const p = platformOf(t);
  if (p?.year && p.year > year + 1) return `a later platform's version (${p.name}, ${p.year})`;
  if (p?.year && year - p.year >= PLATFORM_MAX_AGE) return `a platform from ${p.year}, too old for a game of ${year} (${p.name})`;
  // The US "Final Fantasy III" on the Super Nintendo is Final Fantasy VI; a PC port is not the SNES game.
  const wanted = platformsNamed(platforms);
  // Platforms the table does not know are no licence to take any platform's play.
  if (platforms?.trim() && !wanted.size) return `the entry's platforms ("${platforms.trim().slice(0, 40)}") are not ones this check knows`;
  if (p && wanted.size && !wanted.has(p.name)) return `another platform's version (${p.name}, the entry is on ${[...wanted].join(", ")})`;
  // A year in the title other than the game's ("Link's Awakening (2019)", "Tomb Raider (1996)") is another release;
  // a year that is part of the game's own name ("FIFA 2002") says nothing.
  const own2 = new Set(yearsIn(game));
  // A catalogue number after "Longplay" ("PC Longplay [1996]", "Longplay 0003") is not a year.
  const titled = yearsIn(t.replace(/longpl?a?y[\s_-]*(?:\[\s*#?\d{1,4}\s*\]|#?\d{1,4}\b)/gi, "longplay")).filter((y) => !own2.has(y));
  const later = titled.find((y) => y > year + 1);
  if (later) return `a later release (${later})`;
  const earlier = titled.find((y) => y < year - 1);
  if (earlier) return `an earlier release (${earlier})`;
  const near = (y?: number) => y !== undefined && Math.abs(y - year) <= 1;
  const dated = titled.some(near) || near(itemYear);
  // A title that names no platform ("Doom Longplay", "Tomb Raider Longplay") could be any release of the name, and so
  // could one on a platform with no launch year (PC, arcade, Amiga, MSX): its year must be stated (final review, 11 Dec).
  if (!p && !dated) return "no platform and no year to tell which release it is";
  if (p && !p.year && !dated) return `no year to tell which ${p.name} release it is`;

  // Two games may share a name on two platforms (Sonic on the Master System and the Mega Drive): one that is not on the
  // entry's first platform must state its year.
  const primary = [...wanted][0];
  if (p && wanted.size > 1 && p.name !== primary && !dated)
    return `on ${p.name}, not the entry's first platform (${primary}), and no year to tell it is this game`;
  return undefined;
}

export interface ArchiveItem {
  identifier: string;
  title: string;
  creator?: string;
  collection?: string[];
  /** The item's year (its year, else its date's), when it states one. */
  year?: number;
}

/** A licence a commercial channel may use with a credit: public domain, CC0, CC BY or CC BY-SA (never NC or ND). */
export function usableLicence(url = ""): boolean {
  return /creativecommons\.org\/(publicdomain\/(zero|mark)|licenses\/by(-sa)?\/)/i.test(url);
}

/** archive.org's advanced search for a game's longplays: its title words (numbers left to the matcher) and "longplay". */
export function archiveSearchUrl(game: string): string {
  const words = canonicalGame(game)
    .split(" ")
    .filter((w) => w.length > 1 && !/^\d+$/.test(w) && !["the", "of", "and", "a", "an", "no", "to"].includes(w))
    .slice(0, 5);
  const q = `title:(longplay) AND mediatype:(movies)${words.length ? ` AND title:(${words.join(" AND ")})` : ""}`;
  const p = new URLSearchParams({ q, rows: "200", output: "json" });
  for (const f of ["identifier", "title", "creator", "collection", "year", "date"]) p.append("fl[]", f);
  return `https://archive.org/advancedsearch.php?${p.toString()}`;
}

/** The items of a search answer (pure). */
export function parseSearch(json: unknown): ArchiveItem[] {
  const docs = (json as { response?: { docs?: unknown[] } })?.response?.docs;
  if (!Array.isArray(docs)) return [];
  return docs.flatMap((d) => {
    const x = d as Record<string, unknown>;
    const id = String(x.identifier ?? "");
    const title = String(Array.isArray(x.title) ? x.title[0] : (x.title ?? ""));
    if (!/^[\w.-]+$/.test(id) || !title) return [];
    const creator = Array.isArray(x.creator) ? String(x.creator[0] ?? "") : x.creator ? String(x.creator) : undefined;
    const collection = Array.isArray(x.collection) ? x.collection.map(String) : x.collection ? [String(x.collection)] : undefined;
    const year = itemYearOf(x);
    return [
      {
        identifier: id,
        title,
        ...(creator && creator !== "undefined" ? { creator } : {}),
        ...(collection ? { collection } : {}),
        ...(year ? { year } : {}),
      },
    ];
  });
}

/** An item's own year from its "year" or "date" field (pure). */
export function itemYearOf(x: Record<string, unknown>): number | undefined {
  for (const v of [x.year, x.date]) {
    const y = yearsIn(String(Array.isArray(v) ? v[0] : (v ?? "")))[0];
    if (y) return y;
  }
  return undefined;
}

/** Seconds from an archive.org "length" ("26493.41" or "7:21:33"), or 0 (pure). */
export function parseLength(v: unknown): number {
  const s = String(v ?? "").trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/.exec(s);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

export interface LongplayFile {
  name: string;
  seconds: number;
  height?: number;
  bytes?: number;
}

/**
 * The playable mp4 files of an item (pure): h.264 or MPEG4 in an .mp4, with a length, each once (an original mp4 is
 * preferred over its derivative of the same stem). Several files are several parts of the playthrough.
 */
export function pickFiles(json: unknown): LongplayFile[] {
  const files = (json as { files?: unknown[] })?.files;
  if (!Array.isArray(files)) return [];
  const mp4 = files
    .map((f) => f as Record<string, unknown>)
    .filter((f) => /\.mp4$/i.test(String(f.name ?? "")) && /h\.?264|mpeg4/i.test(String(f.format ?? "")) && !/\//.test(String(f.name)))
    .map((f) => ({
      name: String(f.name),
      seconds: parseLength(f.length),
      height: Number(f.height) || undefined,
      bytes: Number(f.size) || undefined,
      original: f.source === "original",
      stem: String(f.name).replace(/(\.ia)?\.mp4$/i, "").toLowerCase(),
    }))
    .filter((f) => f.seconds >= 60);
  const byStem = new Map<string, (typeof mp4)[number]>();
  for (const f of mp4) {
    const had = byStem.get(f.stem);
    if (!had || (f.original && !had.original)) byStem.set(f.stem, f);
  }
  return [...byStem.values()]
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ name, seconds, height, bytes }) => ({ name, seconds, ...(height ? { height } : {}), ...(bytes ? { bytes } : {}) }));
}

export interface Longplay {
  identifier: string;
  title: string;
  creator: string;
  platform?: string;
  /** The item's licence address, when its uploader gave one. */
  licence?: string;
  files: LongplayFile[];
  /** All its files together. */
  seconds: number;
}

/** The page of an item, and the address of one of its files. */
export const itemUrl = (id: string) => `https://archive.org/details/${id}`;
export const fileUrl = (id: string, file: string) =>
  `https://archive.org/download/${id}/${file.split("/").map(encodeURIComponent).join("/")}`;

/**
 * The order to use matched longplays (pure): a platform the writer named for the entry first, then World of Longplays,
 * then a North American or untagged release over another region's, then the longest.
 */
export function rankLongplays<T extends { title: string; collection?: string[]; seconds?: number }>(
  items: T[],
  platforms = "",
): T[] {
  const wanted = platformsNamed(platforms);
  const primary = [...wanted][0];
  // The entry's first platform, then its others, then the rest.
  const named = (t: string) => {
    const p = platformOf(t);
    return p && p.name === primary ? 0 : p && wanted.has(p.name) ? 1 : 2;
  };
  const wol = (c?: string[]) => (c?.includes("worldoflongplays") ? 0 : 1);
  const region = (t: string) => (/\((jp|japan|eu|europe|pal)\)|\b(jp|pal)\b/i.test(t) ? 1 : 0);
  return [...items].sort(
    (a, b) =>
      named(a.title) - named(b.title) ||
      wol(a.collection) - wol(b.collection) ||
      region(a.title) - region(b.title) ||
      (b.seconds ?? 0) - (a.seconds ?? 0),
  );
}

/** The on-screen credit of a longplay (the gameplay credit's own style). */
export function archiveCredit(creator: string): string {
  const who = creator.trim().toUpperCase().slice(0, 40) || "INTERNET ARCHIVE";
  return `GAMEPLAY: ${who} / ARCHIVE.ORG`;
}

/**
 * Where the windows of a playthrough are cut (pure): `n` windows of `seconds`, spread evenly over the part of it past
 * the opening menus and intro (the first 6%) and before the credits (the last 8%), at whole seconds.
 */
export function windowStarts(total: number, n: number, seconds: number, round = 0): number[] {
  const from = Math.max(30, total * 0.06);
  const to = total * 0.92 - seconds;
  if (n <= 0 || to <= from) return total > seconds + 10 ? [Math.max(0, Math.floor((total - seconds) / 2))] : [];
  const step = (to - from) / n;
  // Each later round shifts its windows by its own share of a step (the golden ratio's fractions, never repeating), so
  // it cuts other stretches than the rounds before it.
  const shift = step * ((round * 0.6180339887) % 1);
  return Array.from({ length: n }, (_, k) => Math.floor(from + shift + step * k + step / 2 - seconds / 2)).filter(
    (x) => x >= 0 && x + seconds <= total,
  );
}

// ---------------------------------------------------------------------------------------------------------
// The outside calls: the search and metadata answers, kept on disk.

export interface ArchiveOptions {
  /** Where the answers and the cut windows are kept. */
  cacheDir: string;
  fetchJson?: (url: string) => Promise<unknown>;
  now?: () => number;
  /** A search that fails throws instead of finding none (LONG_FOOTAGE_PRECHECK must tell them apart). */
  strict?: boolean;
  /** ARCHIVE_LONGPLAY_LICENSED_ONLY: only items whose uploader gave a usable licence (usableLicence). */
  licensedOnly?: boolean;
}

let lastCall = 0;
let backoffUntil = 0;

/** archive.org refused us (429, 503): nothing is asked of it for ARCHIVE_BACKOFF_MS. */
export function archiveBackoff(): void {
  backoffUntil = Date.now() + ARCHIVE_BACKOFF_MS;
}

/** One polite GET of a JSON answer: one at a time with a gap, nothing while backing off. */
export async function politeJson(url: string): Promise<unknown> {
  if (Date.now() < backoffUntil) throw new Error("archive.org asked us to slow down; waiting");
  const wait = lastCall + ARCHIVE_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const res = await fetch(url, {
    headers: { "user-agent": ARCHIVE_USER_AGENT, accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 429 || res.status === 503) {
    backoffUntil = Date.now() + ARCHIVE_BACKOFF_MS;
    throw new Error(`archive.org HTTP ${res.status}`);
  }
  if (!res.ok) throw new Error(`archive.org HTTP ${res.status}`);
  return res.json();
}

async function cached(
  o: ArchiveOptions,
  kind: string,
  key: string,
  url: string,
  /** Only an answer of the right shape is kept (an error body is asked again next time). */
  good: (json: unknown) => boolean,
): Promise<unknown> {
  const now = o.now?.() ?? Date.now();
  const file = path.join(o.cacheDir, "meta", kind, `${crypto.createHash("sha1").update(key).digest("hex").slice(0, 20)}.json`);
  try {
    const st = await fsp.stat(file);
    if (now - st.mtimeMs < ARCHIVE_CACHE_DAYS * 86_400_000) return JSON.parse(await fsp.readFile(file, "utf8"));
  } catch {
    // not kept yet
  }
  const json = await (o.fetchJson ?? politeJson)(url);
  if (!good(json)) return json;
  try {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(`${file}.tmp`, JSON.stringify(json));
    await fsp.rename(`${file}.tmp`, file);
  } catch {
    // an answer that cannot be kept is only asked again
  }
  return json;
}

/**
 * The longplays of exactly this game on archive.org, best first, with their mp4 files and lengths. Never throws unless
 * `strict`: a search that fails gives none, said in the log.
 */
export async function findLongplays(
  game: string,
  year: number | undefined,
  platforms: string | undefined,
  o: ArchiveOptions,
  max = 3,
): Promise<Longplay[]> {
  // Not asked at all for a newer game (ARCHIVE_BEFORE_YEAR): its name is too often an older game's too.
  if (!year || year >= ARCHIVE_BEFORE_YEAR) return [];
  try {
    const answer = await cached(o, "search", canonicalGame(game), archiveSearchUrl(game), (j) =>
      Array.isArray((j as { response?: { docs?: unknown } })?.response?.docs),
    );
    if (!Array.isArray((answer as { response?: { docs?: unknown } })?.response?.docs))
      throw new Error("archive.org search gave no answer");
    const items = parseSearch(answer);
    const matched = items.filter((i) => !longplayTitleReason(i.title, game, year, platforms, i.year));
    const out: Longplay[] = [];
    for (const it of rankLongplays(matched, platforms)) {
      if (out.length >= max) break;
      const meta = await cached(o, "metadata", it.identifier, `https://archive.org/metadata/${it.identifier}`, (j) =>
        Array.isArray((j as { files?: unknown })?.files),
      ).catch((err) => {
        if (o.strict) throw err;
        return undefined;
      });
      const files = pickFiles(meta);
      if (!files.length) continue;
      const m = (meta as { metadata?: Record<string, unknown> })?.metadata ?? {};
      const licence = String(Array.isArray(m.licenseurl) ? m.licenseurl[0] : (m.licenseurl ?? "")).trim();
      if (o.licensedOnly && !usableLicence(licence)) continue;
      const creator = String(Array.isArray(m.creator) ? m.creator[0] : (m.creator ?? it.creator ?? "")).trim();
      // The item's own title again, from its metadata: the search's copy can be stale.
      const title = String(Array.isArray(m.title) ? m.title[0] : (m.title ?? it.title));
      if (longplayTitleReason(title, game, year, platforms, itemYearOf(m) ?? it.year)) continue;
      out.push({
        identifier: it.identifier,
        title,
        creator: creator && creator !== "undefined" ? creator : "Internet Archive",
        ...(licence ? { licence } : {}),
        ...(platformOf(title) ? { platform: platformOf(title)!.name } : {}),
        files,
        seconds: files.reduce((n, f) => n + f.seconds, 0),
      });
    }
    log("info", "archive.org longplays", {
      game,
      year,
      found: items.length,
      matched: matched.length,
      kept: out.map((l) => `${l.identifier} (${Math.round(l.seconds / 60)} min)`),
    });
    return out;
  } catch (err) {
    log("warn", "archive.org longplay search failed", { game, error: errorMessage(err) });
    if (o.strict) throw err;
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------
// The cut windows, kept.

/** The cache to write: the external drive beside the YouTube library when it can be written, else the data folder. */
export function archiveCacheDir(o: {
  dir?: string;
  dataDir: string;
  ytWholeDir?: string;
  canWrite?: (dir: string) => boolean;
}): string {
  if (o.dir) return path.resolve(o.dir);
  if (o.ytWholeDir && o.canWrite?.(path.join(path.dirname(o.ytWholeDir), "pulse-archivelongplay")))
    return path.join(path.dirname(o.ytWholeDir), "pulse-archivelongplay");
  return path.join(o.dataDir, "archivelongplay");
}

/** The kept window's file for a stretch of an item's file. */
export function windowFile(cacheDir: string, id: string, file: string, from: number, seconds: number): string {
  const stem = file.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 60);
  return path.join(cacheDir, "windows", id, `${stem}_${Math.round(from)}_${Math.round(seconds)}.mp4`);
}

/**
 * A window of a longplay's file in the cache, cut over HTTP on first use (ffmpeg seeks before the input, so only those
 * bytes are fetched) into an h264 file at most 1280 wide, with its sound. A cut that came out short (the connection
 * dropped) is never kept. Returns the cached file and its real length.
 */
export async function longplayWindow(
  ffmpeg: string,
  cacheDir: string,
  id: string,
  file: string,
  from: number,
  seconds: number,
  encode: string[] = ["-c:v", "libx264", "-crf", "20", "-preset", "veryfast"],
  ffprobe: string = FFPROBE,
  /** The longest the cut may take (the caller's own time budget); default three times its seconds, 3 minutes at least. */
  timeoutMs?: number,
  /** Stops the cut (its ffmpeg is killed) when the caller has given up on it. */
  signal?: AbortSignal,
): Promise<{ file: string; seconds: number }> {
  const dest = windowFile(cacheDir, id, file, from, seconds);
  const length = async (f: string) => {
    const { stdout } = await runCapped(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], {
      timeout: 30_000,
    });
    return Number(String(stdout).trim()) || 0;
  };
  try {
    if ((await fsp.stat(dest)).size > 0) {
      const now = new Date();
      await fsp.utimes(dest, now, now).catch(() => undefined);
      return { file: dest, seconds: (await length(dest).catch(() => 0)) || seconds };
    }
  } catch {
    // cut below
  }
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part.mp4`;
  try {
    await runCapped(
      ffmpeg,
      [
        "-v",
        "error",
        "-y",
        "-user_agent",
        ARCHIVE_USER_AGENT,
        "-ss",
        String(from),
        "-i",
        fileUrl(id, file),
        "-t",
        String(seconds),
        "-vf",
        "scale='min(1280,iw)':-2:flags=bicubic,fps=30",
        ...encode,
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        tmp,
      ],
      { timeout: timeoutMs ?? Math.max(180_000, seconds * 3000), maxBuffer: 8 * 1024 * 1024, ...(signal ? { signal } : {}) },
    ).catch((err) => {
      if (/\b(429|503)\b/.test(errorMessage(err))) archiveBackoff();
      throw err;
    });
    const got = await length(tmp);
    if (got < seconds * 0.9) throw new Error(`archive.org window came out short (${got.toFixed(1)}s of ${seconds}s)`);
    await fsp.rename(tmp, dest);
    return { file: dest, seconds: got };
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => undefined);
  }
}

/** Least recently used windows out until the cache is under its cap (never anything but the cache's own windows). */
export async function pruneArchiveCache(cacheDir: string, maxBytes: number): Promise<number> {
  const root = path.join(cacheDir, "windows");
  const files: Array<{ file: string; bytes: number; at: number }> = [];
  for (const id of await fsp.readdir(root).catch(() => [] as string[]))
    for (const f of await fsp.readdir(path.join(root, id)).catch(() => [] as string[])) {
      if (!/\.mp4$/.test(f)) continue;
      const file = path.join(root, id, f);
      // Never a synchronous look at the external drive (a removable-volume prompt once hung the factory, 20 Nov).
      const st = await fsp.stat(file).catch(() => undefined);
      // A cut left half-written by a process that died is cleared after an hour.
      if (/\.part\.mp4$/.test(f)) {
        if (st && Date.now() - st.mtimeMs > 3_600_000) await fsp.rm(file, { force: true }).catch(() => undefined);
        continue;
      }
      if (st) files.push({ file, bytes: st.size, at: st.mtimeMs });
    }
  let total = files.reduce((n, f) => n + f.bytes, 0);
  let removed = 0;
  for (const f of files.sort((a, b) => a.at - b.at)) {
    if (total <= maxBytes) break;
    await fsp.rm(f.file, { force: true }).catch(() => undefined);
    total -= f.bytes;
    removed++;
  }
  return removed;
}
