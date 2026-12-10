// Mention insets (owner, 18 Nov 2026, after the people insets: "many more things like that across every format"): when
// the narration names a thing, a small picture of that exact thing pops up on the word that names it. One engine for
// six kinds, each behind its own setting (all off until switched on):
//
//   game       MENTION_GAMES       another game's official Steam capsule, with its title; two games in one breath (or a
//                                  comparison with the video's own game) stand side by side
//   logo       MENTION_LOGOS       a studio's or publisher's own logo, as Wikidata files it on Commons, on its name only
//   character  MENTION_CHARACTERS  a fictional character's official art from the publisher's site, filed under their name
//   realplace  MENTION_REALPLACES  a real place named alongside its game version: a free Commons photo beside the game frame
//   platform   MENTION_PLATFORMS   a row of Pulse-drawn text marks (PS5, Xbox Series X|S, PC, Switch 2) when platforms are listed
//   receipt    MENTION_RECEIPTS    "Bloomberg reported": a chip with the outlet and the date, from the story's own sources
//   outlet     MENTION_OUTLETS     a news outlet or magazine the story cites ("Edge's preview"): its own logo or masthead,
//                                  as Wikidata files it on Commons, on its name (default on, 20 Nov 2026)
//   inworld    MENTION_INWORLD     an in-game brand, shop, radio station or place ("Scooter Bros"): its real in-game logo,
//                                  sign or a frame showing it, from our own frames, official art or a game wiki (default on)
//   hardware   LONG_PIP/SHORT_PIP  a picture-in-picture group on a console, handheld, VR headset, TV or its maker, PC
//                                  hardware maker, engine, storefront, service or studio ("Dreamcast": the console, its logo
//                                  and a Dreamcast game's box art; "Samsung TVs": a Samsung TV and the Samsung logo),
//                                  src/assets/pip.ts; on screen at least 2 s; in a long video it stands in for its line's
//                                  weak card; in a Short it sits at the top, larger, on the side no face is under, and a
//                                  strong card is cut short for it (src/render/cleanframe.ts settleMentions)
//
// Rules for every kind (owner and the top-creator study, 18 Nov 2026): on screen at least 1.2 s, never two new insets at
// once, about five a Short (MENTION_MAX_PER_SHORT), never over the captions, the hook or another overlay; an inset stands
// in for the card its beat would have drawn, it never adds a layer (src/render/cleanframe.ts); it plays no sound. A
// picture that cannot be found or verified means no inset.
//
// Pure and browser-safe (the Remotion bundle loads it): matching names to the voice's words, the per-video cap, the
// one-at-a-time schedule and where each inset sits. The pictures are found by src/assets/mentions.ts; drawn by
// components/MentionInsets.tsx.

export type MentionKind =
  | "game"
  | "logo"
  | "character"
  | "realplace"
  | "platform"
  | "receipt"
  | "outlet"
  | "inworld"
  | "hardware";

/** One picture in an inset, as the render gets it. */
export interface MentionPicture {
  src: string;
  /** The name under it ("Red Dead Redemption 2", "Miami"). */
  label: string;
  /** A second line ("REAL", "IN THE GAME"). */
  sub?: string;
  /** "Photo: Jane Doe, CC BY-SA 4.0"; absent when nothing needs crediting on screen. */
  credit?: string;
  /** Width over height of the picture as it will show. */
  aspect?: number;
  /** A logo or sign on a light card (shown whole), not a photo or frame cut to fill. */
  logo?: boolean;
  /** A picture-in-picture group's part: the hardware photo, its logo or a game's box art. */
  role?: "photo" | "logo" | "box";
  /** A photo with a transparent background, drawn as a cutout instead of on a card. */
  cutout?: boolean;
}

/** A mention as the render gets it: what to draw and when its name is first said. */
export interface MentionInset {
  kind: MentionKind;
  /** The thing's key (one inset per thing per Short). */
  key: string;
  /** Seconds into the video of the first spoken word of the name. */
  at: number;
  pictures: MentionPicture[];
  /** A receipt's outlet ("BLOOMBERG"). */
  label?: string;
  /** A receipt's verb and date ("REPORTED · 30 OCT 2026"). */
  sub?: string;
  /** A receipt's carrier ("via Push Square"). */
  note?: string;
  /** The platform row's marks, in the order said. */
  platforms?: string[];
}

/** A placed inset: its kept frames. */
export interface MentionSlot {
  key: string;
  from: number;
  /** Exclusive. */
  to: number;
  m: MentionInset;
  /** SHORT_PIP: the side of the Short a group sits on, clear of faces (src/assets/pipfaces.ts); right when absent. */
  anchor?: "left" | "right";
  /**
   * LOGO_ON_WORD: a company's mark that may ride beside the hook's headline or a word moment as a small chip in the top
   * corner (src/render/companion.ts) when one of them holds its word, instead of being left out (mentionSlots `ride`).
   */
  rides?: boolean;
  /** LOGO_ON_WORD: drawn as that chip (cleanframe.ts settleMentions sets it; the card and the headline stay). */
  companion?: boolean;
}

export type MentionLayout = "short" | "long";

/** Frames an inset holds after its word: 2.8 s in a Short, 4 s in a long video (a small graphic, read at a glance). */
export const MENTION_HOLD: Record<MentionLayout, number> = {
  short: 84,
  long: 120,
};
/** Never shorter than this on screen (1.2 s), or it is not shown at all. */
export const MENTION_MIN_FRAMES = 36;
/** A picture-in-picture group is up at least 2 s (three pictures read at a glance, owner 5 Dec 2026). */
export const PIP_MIN_FRAMES = 60;
/** Most insets a Short shows when MENTION_MAX_PER_SHORT is not set. */
export const MENTION_MAX_DEFAULT = 5;
/** A long video's allowance: one inset a minute on top of the Short's cap, and the same thing again after 4 minutes. */
export const LONG_PER_MINUTE = 1;
export const LONG_REPEAT_SECONDS = 240;
/** Two games said this close together share one inset, side by side. */
export const PAIR_SECONDS = 3;

/**
 * Which kinds win when the cap bites (the top-creator study, 18 Nov 2026: in Shorts the picture pays most when it is
 * the noun, so receipts and compared games first; a logo or the platform row last).
 */
export const KIND_RANK: Record<MentionKind, number> = {
  // The hardware the line names, as itself (owner, 5 Dec 2026: "a dreamcast console, logo and dreamcast game box art").
  hardware: 6.5,
  // The outlet the line credits, as its own masthead: the noun of a "says Edge" line (owner, 20 Nov 2026).
  outlet: 7,
  receipt: 6,
  // The in-game thing the line is about ("Scooter Bros"), as itself.
  inworld: 5.2,
  game: 5,
  realplace: 4,
  character: 3,
  logo: 2,
  platform: 1,
};

/** Kinds that give way to a card in their beat instead of replacing it: a logo or the platform row never displaces a fact. */
export const YIELDS_TO_CARD: ReadonlySet<MentionKind> = new Set<MentionKind>([
  "logo",
  "platform",
]);

// ---- Words ---------------------------------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
};
const ROMAN: Record<string, string> = {
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  x: "10",
  xi: "11",
  xii: "12",
  xiii: "13",
  xiv: "14",
  xv: "15",
  xvi: "16",
};

/** One word as the matcher compares it: lower case, accents and possessives off, numbers as digits ("six", "VI", "6"). */
export function mentionToken(w: string): string {
  const t = w
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9’']+$/, "")
    .replace(/[’']s$/, "")
    .replace(/[^a-z0-9]/g, "");
  return NUMBER_WORDS[t] ?? ROMAN[t] ?? t;
}

/** A phrase's tokens ("The" dropped: "The Witcher 3" and "Witcher three" are the same game). */
export function phraseTokens(phrase: string): string[] {
  return phrase
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s\-–—:/]+/)
    .map(mentionToken)
    .filter((t) => t && t !== "the");
}

type Word = { text: string; start: number; end?: number };

/** The voice's words as tokens, "the" and punctuation-only words left out, each keeping its own time. */
function wordTokens(
  words: Word[],
): Array<{ t: string; start: number; i: number; ends: boolean }> {
  const out: Array<{ t: string; start: number; i: number; ends: boolean }> = [];
  words.forEach((w, i) => {
    // An aligned word can carry two ("PS5," or "Xbox/PC"): each part keeps the word's time.
    const parts = w.text.split(/[\s\-–—/]+/);
    parts.forEach((part, j) => {
      const t = mentionToken(part);
      // Whether a sentence ends on this word ("development.").
      const ends = j === parts.length - 1 && /[.!?]["”’)]?$/.test(w.text);
      if (t && t !== "the") out.push({ t, start: w.start, i, ends });
      else if (ends && out.length) out[out.length - 1]!.ends = true;
    });
  });
  return out;
}

/**
 * Every time a phrase is said (seconds of its first word): the run of words that spells it, or the same letters
 * split or joined differently by the aligner ("PS 5" for "PS5", "Veilguard" for "Veil guard"). Pure.
 */
export function phraseTimes(words: Word[], phrase: string): number[] {
  const toks = phraseTokens(phrase);
  if (!toks.length) return [];
  const ws = wordTokens(words);
  const joined = toks.join("");
  const out: number[] = [];
  for (let k = 0; k < ws.length; k++) {
    if (toks.every((t, j) => ws[k + j]?.t === t)) {
      out.push(ws[k]!.start);
      k += toks.length - 1;
      continue;
    }
    let acc = "";
    for (let j = k; j < Math.min(ws.length, k + toks.length + 2); j++) {
      acc += ws[j]!.t;
      if (acc === joined) {
        out.push(ws[k]!.start);
        k = j;
        break;
      }
      if (!joined.startsWith(acc)) break;
    }
  }
  return out;
}

/** The first time any of the aliases is said, or undefined. */
export function firstSaid(
  words: Word[],
  aliases: string[],
): number | undefined {
  const t = aliases.flatMap((a) => phraseTimes(words, a));
  return t.length ? Math.min(...t) : undefined;
}

// ---- Attribution (receipts) ------------------------------------------------------------------------------------

/** Words that make a name an attribution: "Bloomberg reported", "according to Bloomberg", "per IGN". */
const ATTRIB_AFTER = new Set([
  "report",
  "reports",
  "reported",
  "reporting",
  "confirm",
  "confirms",
  "confirmed",
  "says",
  "said",
  "told",
  "tells",
  "announce",
  "announces",
  "announced",
  "reveal",
  "reveals",
  "revealed",
  "claims",
  "claimed",
  "writes",
  "wrote",
  "notes",
  "noted",
  "adds",
  "added",
  "found",
  "learned",
  "understands",
  "sources",
  "insider",
  "journalist",
  "reporter",
  "spotted",
  "leaked",
  "leaker",
  "datamined",
  "dataminer",
  "posted",
  "shared",
  "listed",
]);
const ATTRIB_BEFORE = new Set([
  "according",
  "per",
  "via",
  "told",
  "telling",
  "from",
]);

/** The receipt's verb as the chip prints it, from the words around the name. */
export function receiptVerb(
  around: string[],
): "REPORTED" | "CONFIRMED" | "ANNOUNCED" | "SAID" {
  if (around.some((w) => /^confirm/.test(w))) return "CONFIRMED";
  if (around.some((w) => /^announc|^reveal/.test(w))) return "ANNOUNCED";
  if (
    around.some((w) =>
      /^(says|said|told|tells|writes|wrote|notes|noted|adds|added)$/.test(w),
    )
  )
    return "SAID";
  return "REPORTED";
}

/**
 * Every time an outlet is said as the source of a fact (seconds), with the verb: an attribution word within the next
 * five words ("Bloomberg's Jason Schreier reports") or the two before ("according to Bloomberg"). A bare mention of the
 * outlet is not a receipt. Pure.
 */
export function attributedTimes(
  words: Word[],
  aliases: string[],
): Array<{ at: number; verb: ReturnType<typeof receiptVerb> }> {
  const ws = wordTokens(words);
  const out: Array<{ at: number; verb: ReturnType<typeof receiptVerb> }> = [];
  for (const a of aliases) {
    const toks = phraseTokens(a);
    if (!toks.length) continue;
    for (let k = 0; k + toks.length <= ws.length; k++) {
      if (!toks.every((t, j) => ws[k + j]!.t === t)) continue;
      // Inside the name's own sentence only: "Bloomberg is a newspaper. Rockstar confirmed" is no receipt for Bloomberg.
      const after: string[] = [];
      if (!ws[k + toks.length - 1]!.ends)
        for (
          let j = k + toks.length;
          j < Math.min(ws.length, k + toks.length + 5);
          j++
        ) {
          after.push(ws[j]!.t);
          if (ws[j]!.ends) break;
        }
      const before: string[] = [];
      for (let j = k - 1; j >= Math.max(0, k - 3) && !ws[j]!.ends; j--)
        before.unshift(ws[j]!.t);
      // "according to Bloomberg": "to" sits between; the matcher sees "according", "to".
      if (
        after.some((w) => ATTRIB_AFTER.has(w)) ||
        before.some((w) => ATTRIB_BEFORE.has(w))
      )
        out.push({
          at: ws[k]!.start,
          verb: receiptVerb([...before, ...after]),
        });
    }
  }
  return out.sort((x, y) => x.at - y.at);
}

// ---- Platforms --------------------------------------------------------------------------------------------------

/** The platform marks we draw, with the words that name each. Names only: no console makers' logos. */
export const PLATFORMS: Array<{ mark: string; aliases: string[] }> = [
  { mark: "PS5", aliases: ["PS5", "PlayStation 5", "P S 5"] },
  { mark: "PS4", aliases: ["PS4", "PlayStation 4", "P S 4"] },
  {
    mark: "XBOX SERIES X|S",
    aliases: ["Xbox Series X", "Xbox Series S", "Xbox Series", "Series X"],
  },
  { mark: "XBOX ONE", aliases: ["Xbox One"] },
  { mark: "PS3", aliases: ["PS3", "PlayStation 3", "P S 3"] },
  { mark: "XBOX 360", aliases: ["Xbox 360"] },
  { mark: "SWITCH 2", aliases: ["Switch 2", "Nintendo Switch 2"] },
  { mark: "SWITCH", aliases: ["Nintendo Switch"] },
  // "Steam" and "Windows" are left out: a store or an operating system named in passing is not a platform list.
  { mark: "PC", aliases: ["PC"] },
  { mark: "STEAM DECK", aliases: ["Steam Deck"] },
  // A bare console family last: "PS5 and Xbox" lists two platforms (a longer name at the same word wins).
  { mark: "XBOX", aliases: ["Xbox"] },
  { mark: "PLAYSTATION", aliases: ["PlayStation"] },
  { mark: "MAC", aliases: ["Mac", "macOS"] },
];

/**
 * Where the narration lists platforms (pure): two or more different platforms, each named within four seconds of the
 * other ("on PS5, Xbox Series X and PC"). Each run is one row of marks, appearing on the first platform's word.
 */
export function platformRuns(
  words: Word[],
): Array<{ at: number; platforms: string[] }> {
  const hits: Array<{ at: number; mark: string; n: number }> = [];
  for (const p of PLATFORMS) {
    // The longer name wins where they overlap ("Steam Deck" is not "Steam"; "PlayStation 3" is not "PlayStation").
    for (const a of p.aliases)
      for (const at of phraseTimes(words, a))
        hits.push({ at, mark: p.mark, n: phraseTokens(a).join("").length });
  }
  hits.sort((a, b) => a.at - b.at || b.n - a.n);
  const clean: typeof hits = [];
  for (const h of hits) {
    const same = clean.find((c) => Math.abs(c.at - h.at) < 0.01);
    if (same) continue;
    // "Steam" inside "Steam Deck", "Switch" inside "Switch 2": the shorter mark at the same word is a duplicate.
    clean.push(h);
  }
  const runs: Array<{ at: number; platforms: string[]; last: number }> = [];
  for (const h of clean) {
    const r = runs[runs.length - 1];
    if (r && h.at - r.last <= 4) {
      if (!r.platforms.includes(h.mark)) r.platforms.push(h.mark);
      r.last = h.at;
    } else runs.push({ at: h.at, platforms: [h.mark], last: h.at });
  }
  // A bare family beside one of its own consoles says nothing new ("PS5 ... free on PlayStation").
  const family = (p: string, fam: string) =>
    fam === "PLAYSTATION"
      ? /^PS\d/.test(p)
      : fam === "XBOX"
        ? /^XBOX ./.test(p)
        : false;
  for (const r of runs)
    r.platforms = r.platforms.filter(
      (p) =>
        !(p === "PLAYSTATION" || p === "XBOX") ||
        !r.platforms.some((q) => family(q, p)),
    );
  return runs
    .filter((r) => r.platforms.length >= 2)
    .map(({ at, platforms }) => ({ at, platforms: platforms.slice(0, 5) }));
}

// ---- Comparisons -------------------------------------------------------------------------------------------------

/** Words that make a sentence a comparison: then both games show. */
export const COMPARE_WORDS =
  /\b(than|versus|vs\.?|compared|comparison|compare|like|unlike|bigger|smaller|larger|longer|shorter|faster|slower|cheaper|pricier|dwarfs|outsold|outsells|beat|beats|whereas|while)\b/i;

// ---- Real places and their game versions ----------------------------------------------------------------------

/**
 * A game place and the real one it stands for, only where the studio or the series' own material draws the line
 * (Vice City is Rockstar's Miami). The real one is looked up on Wikidata by its item.
 */
export interface PlacePair {
  game: string[];
  real: string[];
  /** Wikidata item of the real place. */
  qid: string;
  /** The games the pair belongs to (a title match): "Vice City" in a Saints Row story is not Miami. */
  series: RegExp;
}

export const PLACE_PAIRS: PlacePair[] = [
  {
    game: ["Vice City"],
    real: ["Miami"],
    qid: "Q8652",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Leonida"],
    real: ["Florida"],
    qid: "Q812",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Grassrivers"],
    real: ["Everglades", "the Everglades"],
    qid: "Q216193",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Leonida Keys"],
    real: ["Florida Keys", "the Keys"],
    qid: "Q1135015",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Los Santos"],
    real: ["Los Angeles", "LA"],
    qid: "Q65",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["San Fierro"],
    real: ["San Francisco"],
    qid: "Q62",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Las Venturas"],
    real: ["Las Vegas"],
    qid: "Q23768",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Liberty City"],
    real: ["New York City", "New York"],
    qid: "Q60",
    series: /grand theft auto|gta/i,
  },
  {
    game: ["Saint Denis"],
    real: ["New Orleans"],
    qid: "Q34404",
    series: /red dead/i,
  },
];

/**
 * Where a real place is named alongside its game version (pure): both said within eight seconds of each other. The
 * inset appears on whichever is said first.
 */
export function placePairAt(
  words: Word[],
  pair: Pick<PlacePair, "game" | "real">,
): number | undefined {
  const g = pair.game.flatMap((a) => phraseTimes(words, a));
  const r = pair.real.flatMap((a) => phraseTimes(words, a));
  let best: number | undefined;
  for (const a of g)
    for (const b of r)
      if (Math.abs(a - b) <= 8) {
        const t = Math.min(a, b);
        if (best === undefined || t < best) best = t;
      }
  return best;
}

// ---- The schedule ---------------------------------------------------------------------------------------------

/** Seconds a viewer needs to read an inset's words (the graphics audit's measure: 0.6 s + 0.3 s a word, 1.2 s floor). */
export function mentionText(m: MentionInset): string {
  if (m.kind === "receipt") return [m.label, m.sub].filter(Boolean).join(" ");
  if (m.kind === "platform") return (m.platforms ?? []).join(" ");
  // A logo is read as a picture; the other pictures by their names. Credits are legal lines, not counted.
  if (m.kind === "logo" || m.kind === "outlet") return m.pictures[0]?.label ?? "";
  // A group is read by its one name strip; the box art carries its own title.
  if (m.kind === "hardware") return m.label ?? m.pictures[0]?.label ?? "";
  return m.pictures.map((p) => p.label).join(" ");
}
export function mentionNeedFrames(m: MentionInset, fps: number): number {
  // Words only: the "·" between a receipt's verb and date is not read.
  const n = mentionText(m)
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return Math.max(
    m.kind === "hardware" ? Math.round((PIP_MIN_FRAMES / 30) * fps) : MENTION_MIN_FRAMES,
    Math.round(Math.max(1.2, 0.6 + 0.3 * n) * fps),
  );
}

/** The cap for a video: the Short's, plus a minute's allowance in a long one. */
export function mentionCap(
  layout: MentionLayout,
  maxPerShort: number,
  seconds: number,
): number {
  const base = Math.max(0, Math.floor(maxPerShort));
  return layout === "short"
    ? base
    : base + Math.floor((seconds / 60) * LONG_PER_MINUTE);
}

/**
 * Two games said within PAIR_SECONDS share one inset (pure): the later one's picture joins the earlier one's, side by
 * side, two at most. Other kinds pass through.
 */
export function pairGames(ms: MentionInset[]): MentionInset[] {
  const sorted = [...ms].sort((a, b) => a.at - b.at);
  const out: MentionInset[] = [];
  for (const m of sorted) {
    const prev = out[out.length - 1];
    // Two games, or two characters ("Jason and Lucia"), said in one breath stand side by side.
    if (
      (m.kind === "game" || m.kind === "character") &&
      prev?.kind === m.kind &&
      prev.pictures.length < 2 &&
      m.at - prev.at <= PAIR_SECONDS &&
      !prev.pictures.some((p) => p.label === m.pictures[0]?.label)
    ) {
      out[out.length - 1] = {
        ...prev,
        key: `${prev.key}+${m.key}`,
        pictures: [...prev.pictures, ...m.pictures].slice(0, 2),
      };
      continue;
    }
    out.push(m);
  }
  return out;
}

/**
 * The insets placed (pure): each on its word, held MENTION_HOLD (or its reading time, if longer); the same thing once
 * (a long video may show it again after LONG_REPEAT_SECONDS); when the cap bites the higher-ranked kinds and then the
 * earlier ones stay; never two at once: an inset that arrives while another is up cuts it short when that one has had
 * its reading time, and is left out otherwise; spans in `taken` (frames something else holds) are never entered;
 * nothing shorter than MENTION_MIN_FRAMES and nothing past the last frames.
 *
 * "Once" counts the times a thing can be shown, not the times it is said (LOGO_ON_WORD, 10 Dec 2026): a Short that
 * names Rockstar in its hook, where the headline holds the frame, and again later showed no Rockstar at all, because
 * only the first saying was ever tried. Now the first saying that fits is the one shown.
 */
export function mentionSlots(
  mentions: MentionInset[],
  o: {
    fps: number;
    totalFrames: number;
    max: number;
    layout: MentionLayout;
    taken?: Array<{ from: number; to: number }>;
    /** What picture-in-picture groups may not enter (default: taken); a long video frees weak sentences for them. */
    takenHardware?: Array<{ from: number; to: number }>;
    /**
     * A Short's cards: a kind that gives way to a card (YIELDS_TO_CARD, a logo) is placed on a saying no card holds, as
     * settleMentions would refuse it there. Absent: no cards known.
     */
    cards?: Array<{ from: number; to: number }>;
    /**
     * LOGO_ON_WORD (a clean Short): the kinds that may ride beside the hook's headline as a chip (RIDE_KINDS) enter
     * `taken` from `from` (the thumbnail frames stay clean; a word said in them rides from there), except in `barred`
     * (the honesty label reaches the chip's corner): there they are placed as any other kind. Absent: no riders.
     */
    ride?: {
      kinds: ReadonlySet<MentionKind>;
      from: number;
      barred?: Array<{ from: number; to: number }>;
    };
  },
): MentionSlot[] {
  const { fps } = o;
  const end = Math.max(0, o.totalFrames - 6);
  const repeat = o.layout === "long" ? LONG_REPEAT_SECONDS : Infinity;
  // A picture must be there to draw: no verified picture, no inset (the platform row and receipts are drawn by us).
  const drawable = mentions.filter(
    (m) =>
      Number.isFinite(m.at) &&
      m.at >= 0 &&
      (m.kind === "platform"
        ? (m.platforms?.length ?? 0) >= 2
        : m.kind === "receipt"
          ? !!m.label?.trim()
          : m.pictures.length > 0 && m.pictures.every((p) => !!p.src)) &&
      (m.kind !== "realplace" || m.pictures.length === 2),
  );
  const hold = MENTION_HOLD[o.layout];
  type P = { m: MentionInset; from: number; to: number; need: number; rides?: boolean };
  const ride = o.ride;
  const placeable: P[] = pairGames(drawable)
    .map((m): P => {
      const word = Math.round(m.at * fps);
      const need = mentionNeedFrames(m, fps);
      // A rider starts on its word, or where the thumbnail frames end when its word is said in them.
      const from = ride?.kinds.has(m.kind) ? Math.max(word, ride.from) : word;
      const p = { m, from, to: Math.min(end, from + Math.max(hold, need)), need };
      const rides =
        !!ride?.kinds.has(m.kind) && !(ride.barred ?? []).some((b) => b.from < p.to && b.to > p.from);
      return rides ? { ...p, rides } : { ...p, from: word, to: Math.min(end, word + Math.max(hold, need)) };
    })
    .filter((p) => p.to - p.from >= MENTION_MIN_FRAMES)
    // Never into a span something else holds (on its word or not at all); a rider passes the hook (the caller leaves
    // it out of what a rider meets), and a kind that gives way to a card never lands in one.
    .map((p) => {
      let to = p.to;
      const held = [
        ...((p.m.kind === "hardware" ? (o.takenHardware ?? o.taken) : p.rides ? [] : o.taken) ?? []),
        // A rider passing the hook will be a chip, which a card ends (cleanframe.ts settleMentions): it never takes a
        // saying a card would cut short. Past the hook an outlet is an inset as ever, and replaces the card it meets.
        ...(YIELDS_TO_CARD.has(p.m.kind) || (p.rides && (o.taken ?? []).some((t) => t.from <= p.from && t.to > p.from))
          ? (o.cards ?? [])
          : []),
      ];
      for (const t of held) {
        if (t.from <= p.from && t.to > p.from) return { ...p, to: p.from };
        if (t.from > p.from && t.from < to) to = t.from;
      }
      return { ...p, to };
    })
    .filter((p) => p.to - p.from >= p.need);
  // The same thing again only after the repeat gap, counted on the sayings that can be shown.
  const lastAt = new Map<string, number>();
  const planned = placeable.filter((p) => {
    // A pair ("a+b") shows unless both of its things were just shown.
    const parts = p.m.key.split("+");
    if (parts.every((k) => lastAt.has(k) && p.m.at - lastAt.get(k)! < repeat))
      return false;
    for (const k of parts) lastAt.set(k, p.m.at);
    return true;
  });
  const rank = (p: P) =>
    KIND_RANK[p.m.kind] +
    (p.m.kind === "game" && p.m.pictures.length > 1 ? 0.5 : 0);
  // Two that would arrive before the first has been read: the stronger kind stays (the earlier on a tie).
  const fit: P[] = [];
  for (const p of [...planned].sort((a, b) => a.from - b.from)) {
    const prev = fit[fit.length - 1];
    if (prev && p.from < prev.to && p.from - prev.from < prev.need) {
      if (rank(p) > rank(prev)) fit[fit.length - 1] = p;
      continue;
    }
    fit.push(p);
  }
  // The cap: the stronger kinds, then the earlier ones; each then holds until the next one arrives.
  const out = [...fit]
    .sort((a, b) => rank(b) - rank(a) || a.from - b.from)
    .slice(0, Math.max(0, o.max))
    .sort((a, b) => a.from - b.from)
    .map((p) => ({ ...p }));
  out.forEach((p, k) => {
    const next = out[k + 1];
    if (next && next.from < p.to) p.to = next.from;
  });
  return out
    .filter((p) => p.to - p.from >= MENTION_MIN_FRAMES)
    .map((p, k) => ({ key: `mention${k}`, from: p.from, to: p.to, m: p.m, ...(p.rides ? { rides: true } : {}) }));
}

/**
 * LOGO_ON_WORD: the kinds that may ride beside the hook's headline or a word moment as a small chip: a company's or an
 * outlet's own mark (a picture read at a glance, no words of its own to compete with the headline).
 */
export const RIDE_KINDS: ReadonlySet<MentionKind> = new Set<MentionKind>(["logo", "outlet"]);

// ---- Picture-in-picture stand-ins (long videos) -------------------------------------------------------------------

/**
 * The sentence graphics a picture-in-picture group may stand in for: none (a kinetic caption at most) or a plain list
 * card. A milestone and any pack-styled card fill the frame as an explainer, so they are never weak.
 */
export const PIP_WEAK_GRAPHICS: ReadonlySet<string> = new Set(["none", "list"]);

/**
 * A long video draws an inset only on a sentence with nothing of its own (Long.tsx), so a group on "a Dreamcast
 * version of Half-Life" would never show over that line's "Original plan" list card. A picture-in-picture group may
 * therefore also use a weak sentence (a graphic in PIP_WEAK_GRAPHICS or a kinetic caption, with no name tag, filler,
 * 3D clip or pop-in picture): mentionSlots places it with those sentences free (takenHardware), and this then decides,
 * from the placed slots only (pure): each group ends with its own sentence when that already gives it its reading
 * time (so the next line keeps its card), and the weak sentences a placed group covers are the ones whose own card is
 * left out. A sentence no group lands on keeps its card.
 */
export function pipStandIns(
  slots: MentionSlot[],
  lines: ReadonlyArray<{ k: number; from: number; to: number; weak: boolean }>,
  fps = 30,
): { slots: MentionSlot[]; blanked: number[] } {
  const blanked = new Set<number>();
  const out = slots.map((sl) => {
    if (sl.m.kind !== "hardware") return sl;
    const own = [...lines].filter((l) => l.from <= sl.from && sl.from < l.to).sort((x, y) => y.from - x.from)[0];
    const need = mentionNeedFrames(sl.m, fps);
    // It ends with the first line that gives it its reading time (its own when it can): a short line after it never
    // costs a third line its card.
    const enough = [...lines]
      .filter((l) => l.to > sl.from && l.to - sl.from >= need)
      .sort((x, y) => x.to - y.to)[0];
    const to = enough ? Math.min(sl.to, Math.max(enough.to, own ? Math.min(own.to, sl.to) : 0)) : sl.to;
    for (const l of lines) if (l.weak && l.from < to && l.to > sl.from) blanked.add(l.k);
    return { ...sl, to };
  });
  return { slots: out, blanked: [...blanked].sort((x, y) => x - y) };
}

// ---- Where each inset sits ---------------------------------------------------------------------------------------

export interface InsetFrame {
  /** The block's right edge and top (px), and its scale against the Short's sizes. */
  right: number;
  top: number;
  scale: number;
}

/**
 * Where the inset block sits. A Short: top right under the brand band, in the hero band's upper part, clear of the
 * headline (gone by then under the one-at-a-time rule), the captions (y 1180+) and the right-hand rail (from y 1000),
 * the people insets' own place (they never show together). A long video: top right under the credit line, larger,
 * clear of the lower-third name tags and the captions along the bottom.
 */
export function insetFrame(layout: MentionLayout): InsetFrame {
  return layout === "short"
    ? { right: 1016, top: 330, scale: 1 }
    : { right: 1824, top: 120, scale: 1.18 };
}

// ---- Picture-in-picture geometry (both layouts) -------------------------------------------------------------------

/** What the group geometry reads of a picture (any picture passes). */
export type PipPart = Partial<MentionPicture>;

/** The height of a picture-in-picture group's row (before the layout's scale). */
export const PIP_ROW = 170;
/** The gap between a group's pictures (px, before scale). */
export const PIP_GAP = 14;
/** The name strip under a group's row (px, before scale): its margin, padding, name and a credit line. */
export const PIP_STRIP = 96;

/** Each part's width in a picture-in-picture group's row, at PIP_ROW high (pure). */
export function pipWidths(pictures: ReadonlyArray<PipPart>): number[] {
  return pictures.map((p) => {
    const a = p.aspect ?? (p.role === "box" ? 0.75 : 1.6);
    if (p.role === "box") return Math.round(PIP_ROW * Math.min(1, Math.max(0.6, a)));
    if (p.role === "logo") return Math.round(Math.min(260, Math.max(150, (PIP_ROW - 36) * Math.min(4, a) + 36)));
    return Math.round(Math.min(320, Math.max(170, PIP_ROW * Math.min(2.4, a) + (p.cutout ? 0 : 20))));
  });
}

/** A group's row width (px, before scale), up to three pictures (pure). */
export function pipRowWidth(pictures: ReadonlyArray<PipPart>): number {
  const pics = pictures.slice(0, 3);
  return pipWidths(pics).reduce((a, b) => a + b, 0) + PIP_GAP * Math.max(0, pics.length - 1);
}

/** A Short's group: its top (under the brand band and source line) and its distance from the frame's side. */
export const SHORT_PIP_TOP = 330;
export const SHORT_PIP_EDGE = 64;
/** A Short's group is drawn larger than a plain inset (read on a phone), up to this, and always inside the frame. */
export const SHORT_PIP_MAX_SCALE = 1.3;

/** How much larger a Short draws a group (pure): up to SHORT_PIP_MAX_SCALE, never wider than the frame allows. */
export function shortPipScale(pictures: ReadonlyArray<PipPart>): number {
  const w = Math.max(1, pipRowWidth(pictures));
  return Math.min(SHORT_PIP_MAX_SCALE, (1080 - 2 * SHORT_PIP_EDGE) / w);
}

/**
 * Where a Short's group sits (px in the 1080 x 1920 frame, pure): at SHORT_PIP_TOP on the given side. Its bottom
 * stays above the lower third and captions (y 900+): three pictures at full scale end near y 680.
 */
export function shortPipRect(
  pictures: ReadonlyArray<PipPart>,
  anchor: "left" | "right" = "right",
): { x: number; y: number; w: number; h: number } {
  const s = shortPipScale(pictures);
  const w = Math.round(pipRowWidth(pictures) * s);
  const h = Math.round((PIP_ROW + PIP_STRIP) * s);
  return { x: anchor === "left" ? SHORT_PIP_EDGE : 1080 - SHORT_PIP_EDGE - w, y: SHORT_PIP_TOP, w, h };
}

/** Whether any box (fractions of the frame) overlaps a rectangle (px in the 1080 x 1920 frame), with a margin (pure). */
export function boxesOverlap(
  boxes: Array<{ x: number; y: number; w: number; h: number }>,
  rect: { x: number; y: number; w: number; h: number },
  marginPx = 24,
): boolean {
  const ax = rect.x - marginPx;
  const ay = rect.y - marginPx;
  const bx = rect.x + rect.w + marginPx;
  const by = rect.y + rect.h + marginPx;
  return boxes.some((f) => {
    const fx = f.x * 1080;
    const fy = f.y * 1920;
    return fx < bx && fx + f.w * 1080 > ax && fy < by && fy + f.h * 1920 > ay;
  });
}

/**
 * The side of a Short a group sits on (pure): right unless a face is under it there, then left; undefined when a
 * face is under both (the group is left out). `faces` are every sampled frame's faces in frame fractions.
 */
export function pipAnchor(
  pictures: ReadonlyArray<PipPart>,
  faces: Array<{ x: number; y: number; w: number; h: number }>,
): "left" | "right" | undefined {
  for (const side of ["right", "left"] as const) if (!boxesOverlap(faces, shortPipRect(pictures, side))) return side;
  return undefined;
}
