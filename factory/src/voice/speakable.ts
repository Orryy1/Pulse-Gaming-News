// Narration says what the screen shows. Prices are written out in words
// before the script is voiced ("$69.99" becomes "sixty-nine dollars
// ninety-nine"), so the voice never guesses the currency, and the captions,
// which come from the same text, read the same. Cards keep the figures.

const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];

function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) {
    const words =
      r < 20
        ? ONES[r]!
        : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ""}`;
    parts.push(words);
  }
  return parts.join(" ");
}

/** Whole numbers in words, American style ("one hundred five"), up to the trillions. */
export function numberWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  n = Math.floor(n);
  if (n === 0) return "zero";
  const scales: Array<[number, string]> = [
    [1e12, "trillion"],
    [1e9, "billion"],
    [1e6, "million"],
    [1e3, "thousand"],
  ];
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of scales) {
    if (rest >= size) {
      parts.push(`${under1000(Math.floor(rest / size))} ${name}`);
      rest %= size;
    }
  }
  if (rest) parts.push(under1000(rest));
  return parts.join(" ");
}

const NAMES: Record<string, [string, string, string]> = {
  // symbol: [singular, plural, minor unit plural]
  $: ["dollar", "dollars", "cents"],
  "£": ["pound", "pounds", "pence"],
  "€": ["euro", "euros", "cents"],
  "¥": ["yen", "yen", ""],
};

const SCALE_WORDS: Record<string, string> = {
  k: "thousand",
  m: "million",
  mn: "million",
  million: "million",
  b: "billion",
  bn: "billion",
  billion: "billion",
};

function moneyWords(
  symbol: string,
  whole: string,
  minor: string | undefined,
  scale: string | undefined,
): string {
  const [one, many] = NAMES[symbol] ?? ["", "", ""];
  const n = Number(whole.replace(/,/g, ""));
  const s = scale ? SCALE_WORDS[scale.toLowerCase()] : undefined;
  if (s) {
    // "$1.5 billion" reads "one point five billion dollars".
    const decimal = minor
      ? ` point ${minor
          .replace(/0+$/, "")
          .split("")
          .map((d) => ONES[Number(d)])
          .join(" ")}`
      : "";
    return `${numberWords(n)}${decimal} ${s} ${many}`
      .replace(/\s+/g, " ")
      .trim();
  }
  const unit = n === 1 ? one : many; // "one dollar nineteen", not "one dollars nineteen"
  const cents =
    minor && Number(minor) > 0
      ? ` ${numberWords(Number(minor.padEnd(2, "0")))}`
      : "";
  return `${numberWords(n)} ${unit}${cents}`;
}

/** Writes prices out in words: "$69.99" "£59.99" "€79.99" "69,99€" "$1.5bn" "$70". */
const ROMAN_VALUE: Record<string, number> = { I: 1, V: 5, X: 10 };

/** "XIV" as 14, or undefined when it is not a well-formed numeral from 2 to 39. */
export function romanValue(t: string): number | undefined {
  if (!/^(X{0,3})(IX|IV|V?I{0,3})$/.test(t) || t.length < 1) return undefined;
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const v = ROMAN_VALUE[t[i]!]!;
    const next = ROMAN_VALUE[t[i + 1] ?? ""] ?? 0;
    n += v < next ? -v : v;
  }
  return n >= 2 && n <= 39 ? n : undefined;
}

/** Franchises often written with a one-word name before the colon ("Halo: Reach"). */
const ONE_WORD_SERIES =
  /^(Halo|Doom|Destiny|Diablo|Fallout|Borderlands|Battlefield|Bioshock|Starcraft|Warcraft|Overwatch|Titanfall|Wolfenstein|Prey|Dishonored|Hitman|Persona|Tekken|Bayonetta|Crysis|Metroid|Kirby|Pikmin|Splatoon|Sonic|Spyro|Crash|Quake|Fable|Forza|Gears|Mafia|Watch Dogs|Xenoblade)$/i;

/**
 * People say "Call of Duty Ghosts", not "Call of Duty… Ghosts": the colon in a
 * game title gets no pause. A colon counts as part of a title when the words
 * before it are a run of capitalised words (small joiners like "of" and "the"
 * allowed) at least two long, or a known one-word series, and a capital
 * follows. "Here's the thing: Ghosts" and "Our pick: Halo" keep their pause.
 */
export function smoothTitleColons(text: string): string {
  return text.replace(
    /((?:\b[A-Z0-9][\w'’.&-]*)(?:\s+(?:of|the|and|&|[A-Z0-9][\w'’.&-]*))*):\s+(?=[A-Z0-9])/g,
    (m: string, left: string) => {
      const words = left.split(/\s+/);
      // Keep only the capitalised run that ends at the colon.
      const run: string[] = [];
      for (let k = words.length - 1; k >= 0; k--) {
        const w = words[k]!;
        if (/^[A-Z0-9]/.test(w) || /^(of|the|and|&)$/.test(w)) run.unshift(w);
        else break;
      }
      const capitals = run.filter((w) => /^[A-Z0-9]/.test(w)).length;
      return capitals >= 2 || ONE_WORD_SERIES.test(run.join(" "))
        ? `${left} `
        : m;
    },
  );
}

/**
 * Game titles the way people say them: "Modern Warfare III" is "Modern Warfare
 * 3", "Call of Duty: WWII" is "World War Two", "Final Fantasy XIV" is "14". A
 * lone V or X stays a letter ("Mega Man X") unless the series numbers it
 * (Grand Theft Auto V, The Elder Scrolls V, Final Fantasy X).
 */
export function speakTitles(text: string): string {
  return (
    smoothTitleColons(text)
      // "Series X|S" came out as "Series XXS": the console is said "Series X and S" (captions show X|S).
      .replace(/\bSeries X\s?[|/]\s?S\b/g, "Series X and S")
      // Names the voice stresses wrongly when written as titles: in lower case the last word tails off the
      // name as people say it ("Phantom Blade ZERO" measured flat against "Blade"; "zero" falls four
      // semitones, 25 Oct 2026). Captions are capitals, so the screen is unchanged.
      .replace(/\bPhantom Blade Zero\b/g, "Phantom Blade zero")
      .replace(/\bWWII\b/g, "World War Two")
      .replace(/\bWWI\b/g, "World War One")
      .replace(
        // A lone V or X is a numeral only after a series that numbers its games ("Metal Gear Solid V" came
        // out as "Vai", 25 Oct 2026); "Mega Man X" and "Xbox Series X" keep their letters.
        /\b(Grand Theft Auto|GTA|Elder Scrolls|Final Fantasy|Civilization|Civ|Rocky|Halo|Gears of War|Metal Gear Solid|Resident Evil|Dragon Quest|Kingdom Hearts|Street Fighter|Tekken|Far Cry|Fallout|Diablo|Persona|Battlefield|Dark Souls|Borderlands|Hitman) (V|X)\b/g,
        (_m, series: string, n: string) => `${series} ${romanValue(n)}`,
      )
      // A possessive or a hyphen after the numeral still counts ("GTA VI's trailer" came out as "viy's",
      // 25 Oct 2026); a letter after it does not ("VIP", "XIV-ish" stays a word only when it is one).
      .replace(
        /(?<![A-Za-z'’-])([IVX]{2,6})(?=['’]s\b|-|(?![A-Za-z'’]))/g,
        (m: string, t: string) => {
          const n = romanValue(t);
          return n === undefined ? m : String(n);
        },
      )
  );
}

/**
 * Years the way people say them, so the voice never improvises: 2016 is
 * "twenty sixteen", 2007 "two thousand seven", 1997 "nineteen ninety-seven".
 * Only plain four-digit years from 1950 to 2099 (not prices, counts or ids).
 */
export function speakYears(text: string): string {
  return text.replace(
    /(?<![\d$£€.,:/-])\b(19[5-9]\d|20\d\d)\b(?![\d%,.]\d|\s?(?:percent|%))/g,
    (_m, y: string) => {
      const n = Number(y);
      if (n >= 2000 && n <= 2009)
        return n === 2000
          ? "two thousand"
          : `two thousand ${numberWords(n - 2000)}`;
      const hi = Math.floor(n / 100);
      const lo = n % 100;
      return `${numberWords(hi)} ${lo < 10 ? `oh ${numberWords(lo)}` : numberWords(lo)}`;
    },
  );
}

const digitWords = (d: string) =>
  d
    .split("")
    .map((c) => ONES[Number(c)])
    .join(" ");

/**
 * Counts and decimals in words, which the voice otherwise misreads: "32,619" is "thirty-two thousand six
 * hundred nineteen", "4.5" is "four point five", "47.5%" is "forty-seven point five percent". Only numbers
 * with a separator or a decimal point: a bare number is usually a name ("Xbox 360", "RTX 4090"), and
 * prices and years are already words by now. Captions turn these back into figures (timeline.ts
 * displayWords).
 */
export function speakNumbers(text: string): string {
  return text
    .replace(
      /(?<![\w$£€¥.,#:/-])(\d{1,3}(?:,\d{3})+|\d+)\.(\d+)(\s?%)?(?![\w/]|[.,]\d)/g,
      (_m, whole: string, frac: string, pct: string | undefined) =>
        `${numberWords(Number(whole.replace(/,/g, "")))} point ${digitWords(frac)}${pct ? " percent" : ""}`,
    )
    .replace(
      /(?<![\w$£€¥.,#:/-])(\d{1,3}(?:,\d{3})+)(\s?%)?(?![\w/]|[.,]\d)/g,
      (_m, whole: string, pct: string | undefined) =>
        `${numberWords(Number(whole.replace(/,/g, "")))}${pct ? " percent" : ""}`,
    );
}

/** A count as people say it: "almost 350,000" for 346,258, "over 230,000" for 233,409, "over 8,000" for 8,049. */
export function roundCount(n: number): string {
  const fmt = (r: number) =>
    r >= 1_000_000
      ? `${Number((r / 1_000_000).toFixed(2))} million`
      : r.toLocaleString("en-US");
  const at = (sig: number) => {
    const step = 10 ** (Math.floor(Math.log10(n)) - sig + 1);
    return Math.round(n / step) * step;
  };
  // One significant figure when it is within 3% ("almost 10,000" for 9,799), else two.
  const one = at(1);
  const r = Math.abs(n - one) / n <= 0.03 ? one : at(2);
  return r === n ? fmt(n) : `${n < r ? "almost" : "over"} ${fmt(r)}`;
}

// "to" only closes a range ("from 1,200 to 1,500" keeps both); "grew to 346,258" is still rounded.
const QUALIFIED =
  /(?:\b(?:about|around|almost|nearly|over|than|roughly|under|some|approximately|of exactly|exactly)|\d\s+to)\s*$/i;
// A number that names something is never rounded ("number 500,001" is not "number over 500,000").
const NAMED =
  /(?:\b(?:number|no\.|rank|ranked|patch|version|issue|episode|id)|#)\s*$/i;

/**
 * Exact counts rounded for the ear ("from 346,258 reviews" is "from almost 350,000 reviews"): only
 * comma-grouped whole numbers, never money, percentages or decimals, and a number that already has a
 * qualifier ("more than 346,258") is left as written.
 */
export function roundCounts(text: string): string {
  return text.replace(
    /(?<![\w$£€¥.,#:/-])(\d{1,3}(?:,\d{3})+)(?![\d%]|[.,]\d|\s?(?:percent|%|€))/g,
    (m: string, num: string, offset: number, all: string) =>
      QUALIFIED.test(all.slice(Math.max(0, offset - 20), offset)) ||
      NAMED.test(all.slice(Math.max(0, offset - 12), offset))
        ? m
        : roundCount(Number(num.replace(/,/g, ""))),
  );
}

/** Units the voice spells out (it said "134 gee bye" for 134GB, 24 Oct 2026); captions turn them back. */
export const UNIT_WORDS: Record<string, [string, string]> = {
  TB: ["terabyte", "terabytes"],
  GB: ["gigabyte", "gigabytes"],
  MB: ["megabyte", "megabytes"],
  KB: ["kilobyte", "kilobytes"],
  GHz: ["gigahertz", "gigahertz"],
  MHz: ["megahertz", "megahertz"],
  Hz: ["hertz", "hertz"],
};

/** How people shorten them after the first time, and before a noun ("a 210 gig download"). */
const SHORT_UNIT: Record<string, [string, string]> = {
  GB: ["gig", "gigs"],
  MB: ["meg", "megs"],
};
const BEFORE_NOUN =
  /^\s+(?:[a-z]+-)?(download|install|installation|update|patch|file|game|drive|card|version|client|folder|map|expansion|dlc|ssd|preload|pre-load)\b/i;

/**
 * "134GB" and "134 GB" as "134 gigabytes" the first time, then "134 gigs" (saying "gigabytes" every time
 * sounded robotic, owner 28 Oct 2026); before a noun "a 210 gig download"; "1GB" as "1 gigabyte".
 */
export function speakUnits(text: string, ctx?: SpeakContext): string {
  const seen = ctx?.units ?? new Set<string>();
  return text.replace(
    /(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s?(TB|GB|MB|KB|GHz|MHz|Hz)\b/g,
    (m: string, n: string, unit: string, offset: number, all: string) => {
      const [one, many] = UNIT_WORDS[unit]!;
      const single = Number(n.replace(/,/g, "")) === 1;
      const short = SHORT_UNIT[unit];
      const noun = BEFORE_NOUN.test(all.slice(offset + m.length));
      const again = seen.has(unit);
      seen.add(unit);
      if (short && (noun || again))
        return `${n} ${noun || single ? short[0] : short[1]}`;
      return `${n} ${single ? one : many}`;
    },
  );
}

/**
 * What one script has said so far, shared by its segments in spoken order (hook, beats, desk question,
 * take, loop): a unit said in the hook is "gigs" by the take. Every place that speaks a Short's segments
 * passes one fresh context in that order, so the voice and the timings get the same words.
 */
export interface SpeakContext {
  units: Set<string>;
  /**
   * One episode's own spoken forms (script_json.say_as), learned by the narration check's letter watch
   * (src/voice/pronounce.ts): "RE4" said "Resident Evil 4" because the Short is about Resident Evil 4.
   */
  sayAs?: Record<string, string>;
}
export const speakContext = (sayAs?: Record<string, string>): SpeakContext => ({
  units: new Set(),
  ...(sayAs && Object.keys(sayAs).length ? { sayAs } : {}),
});

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** An episode's own spoken forms, whole words only and case as written. */
export function applySayAs(
  text: string,
  sayAs?: Record<string, string>,
): string {
  if (!sayAs) return text;
  // Longest first, so "RE4" is not half-replaced by an entry for "RE".
  for (const [from, to] of Object.entries(sayAs).sort(
    (a, b) => b[0].length - a[0].length,
  ))
    if (from.trim() && to.trim())
      text = text.replace(
        new RegExp(`(?<![\\w])${escapeRe(from)}(?![\\w])`, "g"),
        to,
      );
  return text;
}

/**
 * Said as letters, and rightly (the pronunciation audit, 12 Nov 2026: 1,700 narrations and 120 voiced episodes).
 * The voice reads these letter by letter and that is how players say them: "PS5" is "P S five", "GTA 6" is
 * "G T A six". The narration check's letter watch (pronounce.ts) leaves them alone; any other capitals the voice
 * spells out are flagged, fixed where the tables or the script know a spoken form, and logged where not.
 */
export const SAID_AS_LETTERS = new Set(
  // Platforms, hardware and formats.
  (
    "PC PS PSP PSN PSVR NES SNES GBA DS N XB HD SD UHD TV CD DVD USB SSD HDD CPU GPU RTX GTX RX AMD API OS VR AR XR " +
    "VRR HDR DLSS FSR FOV HUD UI UX FPS RPM HDMI LCD LED GPS LT " +
    // Genres and game words.
    "DLC RPG JRPG CRPG ARPG MMO MMORPG RTS NPC PVP PVE QA FAQ AI CGI FMV DRM NFT XP HP " +
    // Companies, studios, outlets and bodies said as letters.
    "GTA EA IGN CJ DMA CDPR WB SIE MS AMD NBA NFL NHL UFC WWE MLB GDC CES BAFTA ESRB VGC IWGB SAG STJV KGB FBI CIA " +
    "MI UN UK US USA EU BBC CNN HBO ABC NBC CBS ESPN DC MC BMG MCM ASC ROG TGG SNK NIS IGDB SEO GOG NPD FIA " +
    // Added 12 Dec 2026 (engine): the voice spelled these out, which is right, but the audit logged them as unknown.
    "THQ DMCA NHK BBFC " +
    // 12 Dec 2026 (Spyro ranking): the PlayStation's fan name, said as letters on purpose.
    "PSX " +
    // Titles and series said as letters.
    "ODST GTAO DMZ MSX VG IOS MIA FF RE MW BO RDR CEO COO CFO CTO VP PR HR NDA MFA DJ PT TD RC FM AM PM ET PT GMT UTC ID BC"
  )
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Gaming abbreviations said as words, not letters (12 Nov 2026: the voice read "GOTY" as G-O-T-Y in the Resident
 * Evil Short), and short forms said as their full names. Letter names that are said as letters (DLC, RPG, NPC,
 * FPS, PS5, GTA) stay as they are (SAID_AS_LETTERS). Decisions follow how players say them out loud: "Final
 * Fantasy 7", not "F F seven"; "Modern Warfare 4", not "M W four"; "Pub-G", not "P U B G".
 */
type Said = string | ((match: string, ...groups: string[]) => string);
/**
 * Studios and publishers whose names hold digits, said the way fans say them (26 Nov 2026: "343 Industries" was read
 * "three hundred forty-three Industries"). They run before the voice sees the digits. Case is ignored ("343
 * INDUSTRIES"); the spoken form is always in the studio's own casing. "343's" is the studio's short form.
 */
const DIGIT_STUDIOS: Array<[RegExp, string]> = [
  [/\b343 Industries\b/gi, "three four three Industries"],
  [/\b343(?=['’]s\b)/g, "three four three"],
  [/\b4A Games\b/gi, "four A Games"],
  [/\b505 Games\b/gi, "five oh five Games"],
  [/\b2K Games\b/gi, "two K Games"],
  [/\b2K(?= (?:Sports|Marin|Boston|Czech|Australia|Vegas)\b)/gi, "two K"],
  [/\b3D Realms\b/gi, "three D Realms"],
  [/\b11 bit studios\b/gi, "eleven bit studios"],
  [/\b1047 Games\b/gi, "ten forty-seven Games"],
];
/** The same studios spoken back to their written names (SAID_BACK), longest first. The narration check uses these too. */
export const STUDIO_SAID_BACK: Array<[string[], string]> = [
  [["three", "four", "three", "industries"], "343 Industries"],
  [["three", "four", "three's"], "343's"],
  [["four", "a", "games"], "4A Games"],
  [["five", "oh", "five", "games"], "505 Games"],
  [["two", "k", "games"], "2K Games"],
  // "two K" only before the studio words it is said with, so a script's own "two K" is left alone.
  ...["Sports", "Marin", "Boston", "Czech", "Australia", "Vegas"].map(
    (s): [string[], string] => [["two", "k", s.toLowerCase()], `2K ${s}`],
  ),
  [["three", "d", "realms"], "3D Realms"],
  [["eleven", "bit", "studios"], "11 bit studios"],
  [["ten", "forty-seven", "games"], "1047 Games"],
];

/**
 * How the voice says toks[i] when it starts a studio name with digits ("343" before "Industries" is "three four
 * three", not a count), or undefined when it does not. For callers that speak one written token at a time.
 */
export function saidInName(toks: string[], i: number): string | undefined {
  for (const k of [2, 1, 0]) {
    if (i + k >= toks.length) continue;
    const joined = toks.slice(i, i + k + 1).join(" ");
    const rest = toks.slice(i + 1, i + k + 1).join(" ").toLowerCase();
    const said = DIGIT_STUDIOS.reduce((t, [re, to]) => t.replace(re, to), joined);
    if (said === joined) continue;
    if (!rest) return said;
    if (said.toLowerCase().endsWith(" " + rest)) return said.slice(0, said.length - rest.length - 1);
  }
  return undefined;
}

/**
 * The words a lone figure is said as when it starts a studio name ("343" as "three four three"), for checks that see
 * a figure on screen and look for it in the spoken words. Possessive endings are dropped.
 */
export function studioFigureSaid(fig: string): string[][] {
  const forms = STUDIO_SAID_BACK.flatMap(([said, written]) => {
    const w = written.split(" ");
    const head = w[0]!.replace(/['’]s$/, "");
    if (head.toLowerCase() !== fig.toLowerCase()) return [];
    return [said.slice(0, said.length - (w.length - 1)).map((x) => x.replace(/['’]s$/, "")).join(" ")];
  });
  return [...new Set(forms)].map((f) => f.split(" "));
}

const SAID_AS_WORDS: Array<[RegExp, Said]> = [
  ...DIGIT_STUDIOS,
  // Ranks before a name are said in full (12 Dec 2026: "Sgt. Byrd" in the Spyro ranking came out "C to B Bird",
  // "Jagd. Bird" and "Saldi" across three takes). "Lt." needs its full stop: "LT" alone is the trigger button.
  // A rank that ends a sentence ("He retired a Capt. The next year...") keeps its full stop, so the sentence still ends.
  [/\bSgt\.?(?=\s+(?!(?:The|He|She|It|They|We|You|I|In|On|At|But|And|So|This|That|After|When|Then)\b)[A-Z])/g, "Sergeant"],
  [/\bCpl\.?(?=\s+(?!(?:The|He|She|It|They|We|You|I|In|On|At|But|And|So|This|That|After|When|Then)\b)[A-Z])/g, "Corporal"],
  [/\bCapt\.?(?=\s+(?!(?:The|He|She|It|They|We|You|I|In|On|At|But|And|So|This|That|After|When|Then)\b)[A-Z])/g, "Captain"],
  [/\bLt\.(?=\s+(?!(?:The|He|She|It|They|We|You|I|In|On|At|But|And|So|This|That|After|When|Then)\b)[A-Z])/g, "Lieutenant"],
  [/\bGOTYs\b/g, "Game of the Year awards"],
  [/\bGOTY\b/g, "Game of the Year"],
  [/\b1UP\b/g, "one-up"],
  [/\bTGA\b/g, "The Game Awards"],
  [/\bAAA\b/g, "triple-A"],
  [
    /\bAA\b(?=\s+(?:game|games|studio|studios|title|titles|budget|release|releases|publisher|publishers))/g,
    "double-A",
  ],
  [/\bGaaS\b/g, "live-service"],
  [/\bMSRP\b/g, "list price"],
  [/\bIRL\b/g, "in real life"],
  [/\bTBA\b/g, "to be announced"],
  [/\bTBD\b/g, "to be decided"],
  [/\bWIP\b/g, "work in progress"],
  [/\bNG\+/g, "New Game Plus"],
  // A time zone after a time is said the way US presenters say it ("7 p.m. Eastern"): the voice read "ET" as "Eastern
  // Time" in one place and "E T" in another (the GTA 6 buyer's guide, 9 Nov 2026).
  [/(?<=(?:\d|\d\s?[AaPp]\.?[Mm]\.?|\bnoon|\bmidnight)\s?)ET\b/g, "Eastern"],
  [/(?<=(?:\d|\d\s?[AaPp]\.?[Mm]\.?|\bnoon|\bmidnight)\s?)PT\b/g, "Pacific"],
  [/(?<=(?:\d|\d\s?[AaPp]\.?[Mm]\.?|\bnoon|\bmidnight)\s?)CT\b/g, "Central"],
  // "GMT" came out "G M T" in one take and "Greenwich Mean Time" in the next (the Xbox pre-load Short, re-voiced
  // 13 Nov 2026): spaced letters pin it to the letters; captions and the check join them back.
  [/\bGMT\b/g, "G M T"],
  [/\bBST\b/g, "B S T"],
  [/\bDDoS\b/g, "D-dos"],
  [/\bMOBA(s?)\b/g, "Moba$1"],
  [/\bPUBG\b/g, "Pub-G"],
  [/\bFIFA\b/g, "Fifa"],
  [/\bLEGO\b/g, "Lego"],
  [/\bSEGA\b/g, "Sega"],
  [/\bNASA\b/g, "Nasa"],
  [/\bDICE\b/g, "Dice"],
  [/\bRAGE\b/g, "Rage"],
  [/\bSIM\b(?=\s+(?:card|cards|swap|swapping|swaps))/g, "sim"],
  [/\bPALGN\b/g, "Pal G N"],
  [/\bRAM\b/g, "ram"],
  [/\bGAAP\b/g, "gap"],
  [/\bPEGI\b/g, "Peggy"],
  [/\bRAAM\b/g, "Raam"],
  [
    /\bCoD\b|\bCOD(?=\s+(?:game|games|fans|players|campaign|campaigns|season|seasons|franchise|series|is|was|has)\b)/g,
    "Call of Duty",
  ],
  [/\bWoW\b/g, "World of Warcraft"],
  [/\bLoL\b/g, "League of Legends"],
  [/\bBotW\b/g, "Breath of the Wild"],
  [/\bTotK\b/g, "Tears of the Kingdom"],
  [/\bRDR\s?2\b/g, "Red Dead 2"],
  // Fan short forms said as the names fans say (the humaniser, 14 Nov 2026): typed as letters, spoken as words.
  [/\bBG\s?3\b/g, "Baldur's Gate 3"],
  [/\bSF\s?6\b/g, "Street Fighter 6"],
  [/\bMK\s?1\b/g, "Mortal Kombat 1"],
  [/\bHL\s?2\b/g, "Half-Life 2"],
  [/\bCP\s?2077\b/g, "Cyberpunk 2077"],
  [/\bMHW\b/g, "Monster Hunter World"],
  [/\bTOTK\b/g, "Tears of the Kingdom"],
  [/\bBOTW\b/g, "Breath of the Wild"],
  [/\bOoT\b/g, "Ocarina of Time"],
  [/\bHZD\b/g, "Horizon Zero Dawn"],
  [/\bGoW\b/g, "God of War"],
  // A series' letters and its number, run together or spaced: the full name, as people say it.
  [/\bFF\s?(\d{1,2}|[IVX]{1,5})\b/g, "Final Fantasy $1"],
  [/\bRE\s?([2-9])\b/g, "Resident Evil $1"],
  [/\bMW\s?([1-4]|I{2,3}|IV)\b/g, "Modern Warfare $1"],
  [/\bBO\s?([1-7]|I{2,3}|IV|VI{0,2})\b/g, "Black Ops $1"],
  [/\bKH\s?(\d)\b/g, "Kingdom Hearts $1"],
  [/\bMGS\s?(\d|[IVX]{1,3})\b/g, "Metal Gear Solid $1"],
  [
    /\bTLOU\s?(\d)?\b/g,
    (_m: string, n?: string) => `The Last of Us${n ? ` Part ${n}` : ""}`,
  ],
  // "GTA6", "GTAV" and "GTA VI" are all "G T A six": the letters stay, the number gets its space.
  [/\bGTA(?=\d)/g, "GTA "],
  [/\bGTA(?=(?:IV|VI|V|III)\b)/g, "GTA "],
  [/\bGTA\+/g, "GTA Plus"],
  [/\b2K(\d{2})\b/g, "2K $1"],
];
export function sayAbbreviations(text: string): string {
  return SAID_AS_WORDS.reduce(
    (t, [re, to]) =>
      typeof to === "string" ? t.replace(re, to) : t.replace(re, to),
    text,
  );
}

/**
 * Symbols, versions, resolutions, frame rates and web addresses as they are said (the pronunciation audit,
 * 12 Nov 2026): "&" is "and", "90%" is "90 percent", "1.0" is "one point oh", "v1.2" is "version one point
 * two", "4K" is "four K", "1080p" is "ten-eighty P", "60fps" is "60 FPS", "mod.io" is "mod dot I O" and a
 * handle "@PulseGMG" is "at PulseGMG". An emoji is never said. Captions turn the figures back (timeline.ts).
 */
export function speakSymbols(text: string): string {
  const DOT_WORD: Record<string, string> = {
    com: "dot com",
    net: "dot net",
    org: "dot org",
    io: "dot I O",
    gg: "dot G G",
    tv: "dot T V",
    co: "dot co",
    uk: "dot U K",
  };
  const RES: Record<string, string> = {
    "480": "four-eighty",
    "720": "seven-twenty",
    "1080": "ten-eighty",
    "1440": "fourteen-forty",
    "2160": "twenty-one sixty",
  };
  return (
    text
      // A line in capitals ("CAN YOU LAND ON THE TARGET?", a challenge card read aloud) is words, not letters: each
      // word in title case, letters players say as letters kept.
      .replace(/\b[A-Z][A-Z'’]*(?:[\s,]+[A-Z][A-Z'’]*){2,}\b/g, (run) =>
        run.replace(/[A-Z][A-Z'’]*/g, (w) =>
          SAID_AS_LETTERS.has(w) || romanValue(w) !== undefined
            ? w
            : w[0] + w.slice(1).toLowerCase(),
        ),
      )
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
      .replace(/(?<![\w])[:;]-?[)(DPp](?![\w])/g, "")
      .replace(
        /\b([A-Za-z0-9][\w-]*)\.(com|net|org|io|gg|tv|co|uk)\b/gi,
        (_m, name: string, tld: string) =>
          `${name} ${DOT_WORD[tld.toLowerCase()]}`,
      )
      .replace(/(?<![\w@])@([A-Za-z_]\w{1,30})/g, "at $1")
      .replace(/(?<=\w)&(?=\w)/g, " and ")
      .replace(/\s&\s/g, " and ")
      .replace(
        /\b[vV](\d+(?:\.\d+)+|\d+)\b/g,
        (_m, v: string) => `version ${versionWords(v)}`,
      )
      .replace(
        /(?<![\w$£€¥.,])(\d+(?:\.\d+){2,})(?![\w.]|\.\d)/g,
        (_m, v: string) => versionWords(v),
      )
      .replace(
        /(?<![\w$£€¥.,])(\d+)\.0(?![\d%]|\.\d|\s?%)/g,
        (_m, n: string) => `${numberWords(Number(n))} point oh`,
      )
      .replace(/(?<![\w.,])(\d{1,3})%(?![\w])/g, "$1 percent")
      .replace(
        /(?<![\w.$£€¥])([48])K\b/g,
        (_m, n: string) => `${n === "4" ? "four" : "eight"} K`,
      )
      .replace(
        /(?<![\w.])(480|720|1080|1440|2160)[pP]\b/g,
        (_m, n: string) => `${RES[n]} P`,
      )
      .replace(/(?<=\d)\s?fps\b/gi, " FPS")
      .replace(/\b(\d{1,3})\s?ms\b/g, "$1 milliseconds")
      .replace(/\bX\s?\/\s?S\b/g, "X and S")
      .replace(/(?<=\b[A-Za-z][\w]*)\+(?=\s|[.,;:!?]|$)/g, " Plus")
      .replace(/\s\+\s/g, " plus ")
      .replace(/(?<![\w#])#(\d{1,3})\b/g, "number $1")
      // A camel-case name with a run of capitals inside is two words to the ear: "GTAGarage" is "GTA Garage",
      // "SteamOS" is "Steam OS", "NielsenIQ" is "Nielsen IQ", "PvP" is "P v P", "DayZ" is "Day Z".
      .replace(/\b([A-Z]{2,})([A-Z][a-z]{2,})\b/g, "$1 $2")
      .replace(/\b([A-Z][a-z]{2,})([A-Z]{2,})\b/g, "$1 $2")
      .replace(/\b(Pv)([PE])\b/g, "P v $2")
      .replace(/\b(Day|Fighter)Z\b/g, "$1 Z")
      .replace(/\bREDstream\b/g, "Red stream")
      .replace(/\bmicroSD\b/g, "micro SD")
      .replace(/\beSports\b/g, "esports")
      .replace(/\s{2,}/g, " ")
  );
}

/** "1.1.1" as "one point one point one"; a ".0" part is "oh". */
function versionWords(v: string): string {
  return v
    .split(".")
    .map((p, i) =>
      i > 0 && p === "0"
        ? "oh"
        : i === 0
          ? numberWords(Number(p))
          : p.length > 1
            ? numberWords(Number(p))
            : ONES[Number(p)]!,
    )
    .join(" point ");
}

/**
 * The spoken form of one token when the tables know it ("GOTY" is "Game of the Year", "FF7" is "Final Fantasy
 * 7"), or undefined when they do not. The narration check's letter watch uses it to fix a token the voice spelled.
 */
export function knownSpokenForm(token: string): string | undefined {
  const said = speakUnits(speakSymbols(sayAbbreviations(token)));
  return said !== token ? said : undefined;
}

/**
 * Spoken forms the screen shows as written: the voice says "triple-A", the captions show "AAA". Only respellings
 * that are not ordinary prose come back; a full name ("Game of the Year", "Final Fantasy 7") is what was said and
 * reads well on screen as it is. Each entry is the spoken words (case ignored, punctuation after the last word
 * kept) and the written form. Used by displayWords in src/render/timeline.ts.
 */
export const SAID_BACK: Array<[string[], string]> = [
  ...STUDIO_SAID_BACK,
  [["triple-a"], "AAA"],
  [["pc", "games", "n"], "PCGamesN"],
  [["pc", "games", "n's"], "PCGamesN's"],
  [["double-a"], "AA"],
  [["pub-g"], "PUBG"],
  [["d-dos"], "DDoS"],
  [["p", "v", "p"], "PvP"],
  [["p", "v", "e"], "PvE"],
  [["four", "k"], "4K"],
  [["eight", "k"], "8K"],
  [["four-eighty", "p"], "480p"],
  [["seven-twenty", "p"], "720p"],
  [["ten-eighty", "p"], "1080p"],
  [["fourteen-forty", "p"], "1440p"],
  [["new", "game", "plus"], "New Game+"],
  [["gta", "plus"], "GTA+"],
  [["peggy"], "PEGI"],
  [["raam"], "RAAM"],
  [["pal", "g", "n"], "PALGN"],
  [["red", "stream"], "REDstream"],
];

export function speakable(text: string, ctx?: SpeakContext): string {
  text = speakSymbols(sayAbbreviations(applySayAs(text, ctx?.sayAs)));
  return speakCadence(
    speakNumbers(
      speakYearsAndMoney(
        roundPrices(roundCounts(speakUnits(speakNames(text), ctx))),
      ),
    ),
  );
}

/**
 * Words the voice says the wrong way, respelt so it can only say them one way; captions and the narration
 * check turn them back (SPOKEN_BACK). "polish" (finishing a game) came out as "Polish" (from Poland) in a
 * GTA documentary, 29 Oct 2026: lower case is always the finish, so only lower case is respelt.
 * Names the voice got wrong in the Vice City documentary (30 Oct 2026): the Dutch "Obbe" (Vermeij) came
 * out "Obi"; the modder "t0st" came out "Tiest". The keys of SPOKEN_BACK are matched without case.
 */
const RESPELL: Array<[RegExp, string]> = [
  [/\bpolish\b/g, "pollish"],
  [/\bObbe\b/g, "Obbuh"],
  [/\bt0st\b/gi, "tohst"],
  // The site is said "PC Games N"; run together, the voice said "PC Game Zen" (Cyberpunk 2077 documentary, 25 Nov 2026).
  [/\bPCGamesN\b/g, "PC Games N"],
];
export const SPOKEN_BACK: Record<string, string> = {
  pollish: "polish",
  obbuh: "Obbe",
  tohst: "t0st",
};
export function respell(text: string): string {
  return RESPELL.reduce((t, [re, to]) => t.replace(re, to), text);
}

// Capitalised words that are letters, not names: left as written so the voice spells them.
const SPELLED = new Set(["MMORPG", "MMORPGS", "UNICEF"]);

/**
 * Written forms the voice reads wrongly (the human-sounding audit, 28 Oct 2026):
 * - "US$265 million" was read "U S two hundred..."; it is "$265 million" to the ear.
 * - "Lapsus$" came out "Lapsus dollars": a dollar sign stuck to the end of a name is not said.
 * - "10v10" and "vs" are "10 versus 10" and "versus".
 * - Store titles in capitals ("TEKKEN 7", "FINAL FANTASY") were shouted (v3 stresses capitals), so a
 *   capitalised word of five letters or more with two vowels is said in title case. Short acronyms,
 *   letter runs ("JRPGS"), roman numerals and the few spelled names above keep their capitals.
 */
export function speakNames(text: string): string {
  return respell(text)
    .replace(/\bUS\s?\$(?=\s?\d)/g, "$")
    .replace(/\b([A-Za-z][A-Za-z0-9]*)\$(?!\s?\d)/g, "$1")
    .replace(/\b(\d{1,2})\s?v\s?(\d{1,2})\b/g, "$1 versus $2")
    .replace(/\bvs\.?(?=\s)/gi, "versus")
    .replace(/\b[A-Z]{5,}\b/g, (w) =>
      SPELLED.has(w) ||
      /^[IVXLCDM]+$/.test(w) ||
      (w.match(/[AEIOUY]/g) ?? []).length < 2
        ? w
        : w[0] + w.slice(1).toLowerCase(),
    );
}

/**
 * Two things the voice phrased oddly on the Modern Warfare Short (Os_yeSFpGh0, 25 Oct 2026): a digit with
 * an apostrophe ("Warfare 4's") got a half-second pause before it, so the number is spelled out and
 * joined ("Warfare four's"); and a capitalised rank before a name ("fellow Marine Nick Eufrazio") was
 * stressed like a title, so a rank that is not a proper name is said in lower case ("fellow marine").
 */
export function speakCadence(text: string): string {
  return text
    .replace(
      /\b(\d{1,2})(['’])s\b/g,
      (_m, n: string, q: string) => `${numberWords(Number(n))}${q}s`,
    )
    .replace(
      /(?<=[a-z,]\s)(Marine|Marines|Soldier|Soldiers|Sailor|Sailors|Airman|Airmen|Veteran|Veterans)\b(?!\s+Corps)/g,
      (m) => m.toLowerCase(),
    );
}

/**
 * Prices said the quick way (the owner's ask, 25 Oct 2026): "$29.99" is "thirty dollars", "$4.99" is
 * "five dollars", "$24.50" is "twenty-four dollars" rounded to "twenty-five". Under $10 a price that
 * does not end in .9x keeps its cents ("$1.19"), where rounding would change the deal. The screen still
 * shows the exact price.
 */
export function roundPrices(text: string): string {
  const round = (whole: string, cents: string): string | undefined => {
    const w = Number(whole.replace(/,/g, ""));
    const c = Number(cents);
    if (c === 0) return String(w);
    if (c >= 90) return String(w + 1);
    if (w >= 10) return String(Math.round(w + c / 100));
    return undefined;
  };
  return text
    .replace(
      /([$£€])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d.,]\d|\s?(?:bn|billion|million|m\b|k\b))/gi,
      (m, sym: string, whole: string, cents: string) => {
        const r = round(whole, cents);
        return r === undefined
          ? m
          : `${sym}${Number(r).toLocaleString("en-US")}`;
      },
    )
    .replace(
      /(?<![\d.,])(\d+),(\d{2})\s?€/g,
      (m, whole: string, cents: string) => {
        const r = round(whole, cents);
        return r === undefined ? m : `${r}€`;
      },
    );
}

/** Figures in words exactly as written, without rounding: for comparing a transcript with a script. */
export function speakExact(text: string): string {
  return speakNumbers(
    speakYearsAndMoney(speakUnits(speakSymbols(sayAbbreviations(text)))),
  );
}

function speakYearsAndMoney(text: string): string {
  return speakYears(speakTitles(text))
    .replace(
      /([$£€¥])\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s?(billion|million|bn|mn|[kmb])\b)?/gi,
      (
        _m,
        sym: string,
        whole: string,
        minor: string | undefined,
        scale: string | undefined,
      ) => moneyWords(sym, whole, minor, scale),
    )
    .replace(/\b(\d+)[.,](\d{2})\s?€/g, (_m, whole: string, minor: string) =>
      moneyWords("€", whole, minor, undefined),
    )
    .replace(/\b(\d+)\s?€/g, (_m, whole: string) =>
      moneyWords("€", whole, undefined, undefined),
    );
}
