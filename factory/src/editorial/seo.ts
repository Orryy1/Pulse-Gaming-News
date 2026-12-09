// SEO and packaging: deterministic title formulas, keyword stacking, a tag
// table, hashtags and a pinned comment, applied on top of what the writer
// produced. Everything here is pure and tested; nothing calls a model.

import { RUNNING_QUESTION } from "./voice.ts";
import { writtenOpinionLead } from "./phrasing.ts";
import type { Script } from "./schema.ts";
import { tagChars } from "../youtube/upload.ts";
import { docQuestion } from "../youtube/pinned.ts";

export const TITLE_MAX = 60; // phones truncate around here; YouTube allows 100

/**
 * TITLE_KEEP_WHOLE (27 Nov 2026, on unless "false"): "GTA VI File #3: GTA 6 radio now keeps playing when you're on foot"
 * went live as "GTA VI File : GTA 6 Radio Now Keeps Playing When You're on". The hashtag strip took the part number
 * and the 60-character cut took the last word. With it on, a part number ("#3") stays, a numbered series title gets
 * its prefix's length on top of the budget, a cut never ends on a dangling small word, and the word after "?" or "!"
 * is capitalised ("Police Cars? The Honest Answer").
 */
export function titleKeepWhole(): boolean {
  return (process.env.TITLE_KEEP_WHOLE ?? "").trim().toLowerCase() !== "false";
}

/** A numbered series prefix ("GTA VI File #3: ", "The Why #12: "), or "" when the title has none. */
export function seriesPrefix(title: string): string {
  return title.match(SERIES_PREFIX)?.[0] ?? "";
}
const BAD_TITLE_WORDS =
  /\b(shocking|insane|you won'?t believe|unbelievable|omg|wtf|must watch|gone wrong|clickbait|exposed|destroyed|rip)\b/i;
const CLICKBAIT_PUNCT = /[!?]{2,}|\.{3,}|\s!$/;
const SERIES_PREFIX = /^(GTA VI File|The Why) #\d{1,3}:\s+/;
/** A hashtag in a title; with TITLE_KEEP_WHOLE a part number ("#3") is not one. */
const TITLE_HASHTAG = /#[\p{L}_][\p{L}\p{N}_]*/gu;
/** Words a cut title must not end on ("... When You're on"). */
const DANGLING_END =
  /\s+(a|an|and|as|at|but|by|for|from|in|into|is|its|of|on|or|than|that|the|their|to|when|with|your|you're|you’re|you|will|be|it|has|have|are|was|can)$/i;

/** Franchise and platform keywords worth stacking when they appear in the story. */
export const KEYWORD_TABLE: Array<[RegExp, string[]]> = [
  [
    /\bgta\s*(vi|6)\b|grand theft auto/i,
    ["GTA 6", "GTA VI", "Grand Theft Auto 6", "Rockstar Games"],
  ],
  [/\bswitch\s*2\b/i, ["Nintendo Switch 2", "Switch 2"]],
  [/\bps5\b|playstation\s*5/i, ["PS5", "PlayStation 5", "PlayStation"]],
  [/\bps5 pro\b/i, ["PS5 Pro"]],
  [/playstation plus|ps plus/i, ["PS Plus", "PlayStation Plus"]],
  [/\bxbox\b/i, ["Xbox", "Xbox Series X"]],
  [/game pass/i, ["Xbox Game Pass", "Game Pass"]],
  [/\bnintendo\b/i, ["Nintendo"]],
  [/zelda/i, ["Zelda", "The Legend of Zelda"]],
  [/\bmario\b/i, ["Mario", "Super Mario"]],
  [/pok[eé]mon/i, ["Pokemon"]],
  [/call of duty|\bcod\b/i, ["Call of Duty", "COD"]],
  [/battlefield/i, ["Battlefield"]],
  [/elden ring|fromsoftware/i, ["Elden Ring", "FromSoftware"]],
  [/\bsteam\b|valve/i, ["Steam", "PC gaming"]],
  [/steam deck/i, ["Steam Deck"]],
  [/fortnite/i, ["Fortnite"]],
  [/minecraft/i, ["Minecraft"]],
  [/roblox/i, ["Roblox"]],
  [/the elder scrolls/i, ["Elder Scrolls", "Elder Scrolls 6"]],
  [/fallout/i, ["Fallout"]],
  [/starfield/i, ["Starfield"]],
  [/bethesda/i, ["Bethesda"]],
  [/witcher/i, ["The Witcher", "Witcher 4"]],
  [/cyberpunk/i, ["Cyberpunk 2077"]],
  [/resident evil/i, ["Resident Evil"]],
  [/monster hunter/i, ["Monster Hunter"]],
  [/street fighter/i, ["Street Fighter"]],
  [/capcom/i, ["Capcom"]],
  [/final fantasy/i, ["Final Fantasy"]],
  [/square enix/i, ["Square Enix"]],
  [/assassin'?s creed/i, ["Assassin's Creed"]],
  [/ubisoft/i, ["Ubisoft"]],
  [/spider-man|insomniac/i, ["Spider-Man", "Insomniac Games"]],
  [/wolverine/i, ["Marvel's Wolverine"]],
  [/silksong|hollow knight/i, ["Hollow Knight Silksong", "Silksong"]],
  [/hades/i, ["Hades"]],
  [/god of war/i, ["God of War"]],
  [/the last of us|naughty dog/i, ["The Last of Us", "Naughty Dog"]],
  [/ghost of/i, ["Ghost of Yotei", "Ghost of Tsushima"]],
  [/\bhalo\b/i, ["Halo"]],
  [/gears of war/i, ["Gears of War"]],
  [/forza/i, ["Forza"]],
  [/epic games|unreal/i, ["Epic Games"]],
  [/\bsony\b/i, ["Sony"]],
  [/\bmicrosoft\b/i, ["Microsoft"]],
  [/\bea\b|electronic arts/i, ["EA"]],
];

const STORY_TERMS: Record<string, string[]> = {
  release_date: ["release date", "launch", "when is it out"],
  delay: ["delayed", "delay", "new release date"],
  price: ["price", "how much", "cost"],
  sales: ["sales", "players", "milestone"],
  reveal: ["reveal", "announced", "new game"],
  trailer: ["trailer", "gameplay", "first look"],
  update: ["update", "patch", "patch notes"],
  rumour: ["rumour", "report", "leak"],
  review_scores: ["reviews", "review score", "metacritic"],
  hardware: ["console", "hardware", "specs"],
  industry: ["games industry", "studio"],
  other: ["gaming news"],
};

const EVERGREEN_TAGS = [
  "gaming news",
  "video game news",
  "gaming news today",
  "game news",
  "shorts",
  "gaming shorts",
  "pulse gaming news",
];

const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "in",
  "nor",
  "of",
  "on",
  "or",
  "the",
  "to",
  "vs",
  "via",
]);

/** Gaming acronyms a writer may give in lower case (19 Nov 2026: "30 fps" became "30 Fps" in a live title). */
const ACRONYMS: Record<string, string> = { fps: "FPS", dlc: "DLC", rpg: "RPG", mmo: "MMO", npc: "NPC", npcs: "NPCs", gpu: "GPU", cpu: "CPU", ssd: "SSD", hdr: "HDR", dlss: "DLSS", vr: "VR" };

/** Title case with the small words left small ("Call of Duty Ranked Worst to Best"), except first and after a colon or dash. */
export function titleCase(s: string): string {
  return s
    .split(" ")
    .map((w, i, all) => {
      const after =
        i > 0 &&
        (titleKeepWhole() ? /[:|\u2013?!-]$/ : /[:|\u2013-]$/).test(all[i - 1]!);
      if (i > 0 && !after && SMALL_WORDS.has(w.toLowerCase()))
        return w.toLowerCase();
      const acro = ACRONYMS[w.toLowerCase().replace(/[^a-z]/g, "")];
      if (acro) return w.replace(/[A-Za-z]+/, acro);
      return w.replace(/^([a-z])/, (m) => m.toUpperCase());
    })
    .join(" ");
}

export function truncateWords(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  let out = cut
    .slice(0, cut.lastIndexOf(" "))
    .replace(/[,:;\-–]$/, "")
    .trim();
  if (titleKeepWhole()) {
    for (let prev = ""; prev !== out; ) {
      prev = out;
      out = out.replace(DANGLING_END, "").replace(/[,:;\-–]$/, "").trim();
    }
    // A clause the cut left one or two words long ("Got a Remaster, Not") goes with its comma.
    const clause = out.replace(/,\s+\S+(\s+\S+)?$/, "").trim();
    if (clause.length >= 20) out = clause;
  }
  return out;
}

/** Keywords the story carries, from the title, headline, game and beats. */
export function storyKeywords(script: Script): string[] {
  const text = [
    script.game_title,
    script.headline,
    script.hook,
    script.youtube.title,
    ...script.beats.map((b) => b.narration),
  ].join(" ");
  const out: string[] = [];
  for (const [re, words] of KEYWORD_TABLE)
    if (re.test(text)) for (const w of words) if (!out.includes(w)) out.push(w);
  return out;
}

/**
 * The title: game name first, the fact second, under 60 characters, no
 * clickbait words or punctuation. The writer's title is kept when it already
 * does that; otherwise a formula for the story type rebuilds it from the
 * headline.
 */
/**
 * A ranking's title follows the search pattern viewers type ("every X game
 * ranked worst to best") and says how many entries it holds when it is not
 * the whole series; other evergreen formats keep the writer's templated title.
 */
/**
 * The franchise a ranking's title is built around, cleaned of what would break "N X Games Ranked": a leading "The",
 * a trailing "games", a count or possessive the writer put in the theme ("Street Fighter's six numbered games").
 */
export function rankingTheme(raw: string): string {
  return raw
    .trim()
    .replace(/^the\s+/i, "")
    .replace(
      /(?:'s|’s)?\s+(?:(?:two|three|four|five|six|seven|eight|nine|ten|\d+)\s+)?(?:(?:main|mainline|numbered|best|core|3d|2d)\s+)*(?:games?|entries|titles|campaigns?)$/i,
      "",
    )
    .trim();
}

export function evergreenTitle(script: Script): string | undefined {
  // GTA_GUIDES (src/gtaguide.ts): the guide's title carries its count and completeness promise; it is ranking-shaped
  // only for the render, so the "Every X Game Ranked" template never applies.
  if (script.gta_guide && script.youtube.title.trim()) return script.youtube.title.trim();
  // Buy, Wait or Skip keeps its series pattern word for word ("Hades at $9.99: buy, wait or skip?"): it is how a
  // viewer knows the series at a glance (src/editorial/verdict.ts verdictTitle).
  if (script.evergreen_format === "buy_wait_skip" && script.youtube.title.trim())
    return script.youtube.title.trim();
  const n = script.entries?.length ?? 0;
  // One entry is not a ranking (a cut-down of a single place, 9 Dec 2026: "1 Half-Life: Blue Shift Games Ranked").
  if (n < 2) return undefined;
  // A long ranking keeps the writer's own title when it is sound: the template turned "Monster Hunter Ranked: Why
  // Wilds Lands Below a 3DS Game" into "Monster Hunter Ranked by the Hunt Today Worst to Best" (9 Dec 2026).
  const own0 = script.youtube.title.trim();
  if (script.runtime === "long" && own0 && !titleProblems(own0, script.game_title).length)
    return truncateWords(titleCase(own0.replace(BAD_TITLE_WORDS, "").replace(CLICKBAIT_PUNCT, "").replace(/\s{2,}/g, " ").trim()), TITLE_MAX);
  const theme = rankingTheme(script.game_title);
  if (script.evergreen_format === "ranking" || !script.evergreen_format) {
    // The writer's own "Ranked" headline keeps its qualifier ("Call of Duty Campaigns Ranked Worst to Best").
    const head = script.headline
      .replace(BAD_TITLE_WORDS, "")
      .replace(CLICKBAIT_PUNCT, "")
      // "Ranked Today" reads as a broken template, and a date dates an evergreen title.
      .replace(/\b(ranked)\s+(?:today|now|right now)\b/i, "$1")
      .replace(/\s{2,}/g, " ")
      .trim()
      // Digits outperform words in titles: "Six Resident Evil Games" is "6 Resident Evil Games".
      .replace(
        /^(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i,
        (w) =>
          String(
            [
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
            ].indexOf(w.toLowerCase()) + 2,
          ),
      );
    if (
      /\branked\b/i.test(head) &&
      !/^ranked\b/i.test(head) &&
      !/\b(games?)\s+games?\b/i.test(head) &&
      head.length <= TITLE_MAX
    ) {
      const full = /worst to best|best to worst/i.test(head)
        ? head
        : `${head} Worst to Best`;
      const made = titleCase(full.length <= TITLE_MAX ? full : head);
      if (!garbledTitle(made, script.game_title).length) return made;
    }
    const lead =
      n >= 8 ? `Every ${theme} Game Ranked` : `${n} ${theme} Games Ranked`;
    const full = `${lead} Worst to Best`;
    return titleCase(full.length <= TITLE_MAX ? full : lead);
  }
  const own = script.youtube.title
    .replace(BAD_TITLE_WORDS, "")
    .replace(CLICKBAIT_PUNCT, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return truncateWords(titleCase(own || script.headline), TITLE_MAX);
}

/** The short line on a ranking's thumbnail: "Every X Game Ranked" or "N X Games Ranked". */
export function thumbTitle(script: Script): string {
  // VERSUS_LONG: the lead design carries no words; the Test & compare designs carry the format's own, never the title's.
  if (script.gta_guide?.versus) return "THEN VS NOW";
  // GTA_GUIDES: the guide's big words on every design, so Test & compare measures the design, not the words.
  if (script.gta_guide?.thumb.big) return script.gta_guide.thumb.big;
  // The writer's own hook words (1-4, never the title restated) win: the strongest long-video
  // thumbnails in the niche study carried a short hook, the weakest a catalogue label.
  const hook = script.youtube?.thumb_text?.trim().replace(/\s+/g, " ");
  if (hook && hook.split(" ").length <= 5 && hook.length <= 32)
    return hook.toUpperCase();
  const n = script.entries?.length ?? 0;
  const theme = rankingTheme(script.game_title) || "Games";
  if (!n || script.evergreen_format === "documentary") return script.headline;
  if (/\branked\b/i.test(script.headline) && script.headline.length <= 48)
    return script.headline;
  return n >= 8 ? `Every ${theme} Game Ranked` : `${n} ${theme} Games Ranked`;
}

export function polishTitle(script: Script): string {
  const evergreen = evergreenTitle(script);
  if (evergreen) return evergreen;
  const game = script.game_title.trim();
  const keep = titleKeepWhole();
  let title = script.youtube.title
    .trim()
    .replace(/\s+/g, " ")
    .replace(keep ? TITLE_HASHTAG : /#\w+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // A numbered series title keeps its prefix and is never rebuilt from the headline, which would drop the part.
  const series = keep ? seriesPrefix(title) : "";
  const budget = series ? Math.min(100, TITLE_MAX + series.length) : TITLE_MAX;
  // "Call of Duty: Modern Warfare 4" may lead as "Modern Warfare 4": no doubled colon, and room for the fact.
  const shortGame = game.includes(":")
    ? (game.split(":").pop() ?? game).trim() || game
    : game;
  const leads = (t: string) =>
    [game, shortGame].some(
      (g) =>
        g &&
        t
          .toLowerCase()
          .startsWith(g.toLowerCase().slice(0, Math.min(g.length, 12))),
    );
  // A headline names its game early but need not open with it ("Nintendo Just Made Switch 2 Games Cost $80",
  // "GTA 6 Slips Again"): the name, a distinctive word of it or its initials (GTA, COD) in the first 45 characters.
  const early = title.slice(0, 45).toLowerCase();
  const words = game
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const initials = words
    .filter((w) => /^[A-Za-z]/.test(w) && !/^[IVX]+$/.test(w))
    .map((w) => w[0])
    .join("")
    .toLowerCase();
  const mentionsEarly =
    leads(title) ||
    words.some(
      (w) =>
        w.length >= 4 &&
        !/^(game|games|edition|remastered|the)$/i.test(w) &&
        early.includes(w.toLowerCase()),
    ) ||
    (initials.length >= 3 && new RegExp(`\\b${initials}\\b`).test(early));
  const gameFirst = !game || mentionsEarly;
  const clean = !BAD_TITLE_WORDS.test(title) && !CLICKBAIT_PUNCT.test(title);
  if (series)
    title = (
      series +
      title
        .slice(series.length)
        .replace(new RegExp(BAD_TITLE_WORDS.source, "gi"), "")
        .replace(/([!?])[!?]+/g, "$1")
        .replace(/\.{3,}/g, "")
        .replace(/\s+!$/, "")
    )
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([?!,.:])/g, "$1")
      .trim();
  else if (!title || !gameFirst || !clean || title.length > TITLE_MAX + 12) {
    const esc = (g: string) => g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const fact = script.headline
      .replace(
        new RegExp(`^(?:${esc(game)}|${esc(shortGame)})['’]?s?\\s*`, "i"),
        "",
      )
      .trim();
    const led = `${shortGame}: ${fact}`;
    // When even the short lead leaves no room, a fact that names the game stands on its own.
    const namesGame =
      shortGame
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length >= 4 && fact.toLowerCase().includes(w)) ||
      /\b[A-Z]{2,}\d*\b/.test(fact);
    title = !game
      ? script.headline
      : led.length <= TITLE_MAX || !namesGame
        ? led
        : fact;
  }
  title = title
    .replace(BAD_TITLE_WORDS, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[!]+$/, "")
    .trim();
  title = titleCase(title);
  const out = truncateWords(title, budget) || truncateWords(script.headline, TITLE_MAX);
  if (series || !garbledTitle(out, game).length) return out;
  const scrub = (x: string) =>
    titleCase(x.replace(new RegExp(BAD_TITLE_WORDS.source, "gi"), "").replace(TITLE_HASHTAG, "").replace(/([!?])[!?]+/g, "$1").replace(/\s{2,}/g, " ").trim());
  const cands = [script.youtube.title ?? "", script.headline ?? ""];
  const ok = (c: string) => !!c && !garbledTitle(c, game).length && !CLICKBAIT_PUNCT.test(c) && !BAD_TITLE_WORDS.test(c);
  for (const cand of cands) {
    const c = truncateWords(titleCase(cand.replace(TITLE_HASHTAG, "").replace(/\s{2,}/g, " ").trim()), TITLE_MAX);
    if (ok(c)) return c;
  }
  for (const cand of cands) {
    const c = truncateWords(scrub(cand).replace(/\s+([?!.,:;])/g, "$1").replace(/\s+\S{1,3}[?!]$/, "").trim(), TITLE_MAX);
    if (ok(c)) return c;
  }
  return out;
}

/**
 * A title that reads as a broken template (9 Dec 2026, all live on the channel): a count of one ("1 Half-Life: Blue Shift
 * Games Ranked"), a filler phrase spliced before "Worst to Best" ("Monster Hunter Ranked by the Hunt Today Worst to
 * Best", "Metal Gear Ranked by Stealth Worst to Best"), the game named twice ("Grand Theft Auto VI: ... During GTA 6",
 * "God of War: Why God of War ..."). Pure; `game` is the script's game title.
 */
export function garbledTitle(title: string, game = ""): string[] {
  const p: string[] = [];
  const t = title.trim();
  if (/^(?:1|one)\s+(?:\S+\s+){0,6}games?\s+ranked\b/i.test(t)) p.push("Title counts one game as a ranking.");
  if (/\branked\s+by\b[^:]*\bworst to best\b/i.test(t) || /\b(?:today|now)\s+worst to best\b/i.test(t))
    p.push("Title splices a phrase into the ranking template.");
  // The game led by name and a colon, then named again after it ("God of War: Why God of War ...", "Grand Theft Auto VI: ...
  // During GTA 6"); a title naming two games of a series ("Halo 2 Is Better Than Halo 3") is fine.
  const g = game.split(/[;(]/)[0]!.trim();
  if (g) {
    const low = t.toLowerCase();
    const full = g.toLowerCase();
    const short = (g.includes(":") ? g.split(":").pop()! : g).trim().toLowerCase();
    const lead = [full, short].find((n) => n && low.startsWith(n + ":"));
    if (lead) {
      const rest = low.slice(lead.length + 1);
      const words = g.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
      const initials = words.filter((w) => /^[A-Za-z]/.test(w) && !/^[IVX]+$/.test(w)).map((w) => w[0]).join("").toLowerCase();
      const num = (g.match(/\b(\d+|[IVX]+)$/) ?? [])[1];
      const arabic = num ? (/^\d+$/.test(num) ? num : String(["I","II","III","IV","V","VI","VII","VIII","IX","X"].indexOf(num.toUpperCase()) + 1)) : "";
      const alias = initials.length >= 3 && (num ? new RegExp("\\b" + initials + "\\s*(?:" + arabic + "|" + num.toLowerCase() + ")\\b").test(rest) : false);
      const glue = (n: string) => n.length >= 3 && new RegExp("\\b(?:why|how|during|in|for|after|before|from|about)\\s+" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(rest);
      if (glue(full) || (short !== full && glue(short)) || alias) p.push("Title names the game twice.");
    }
  }
  return p;
}


/** Problems a title would have on the channel; empty when it is fine. */
export function titleProblems(title: string, game = ""): string[] {
  const p: string[] = [...garbledTitle(title, game)];
  const pre = titleKeepWhole() ? seriesPrefix(title) : "";
  const max = pre ? Math.min(100, TITLE_MAX + pre.length) : TITLE_MAX;
  if (title.length > max)
    p.push(`Title is ${title.length} characters; keep it under ${max}.`);
  if (BAD_TITLE_WORDS.test(title))
    p.push(
      `Title uses a clickbait word (${title.match(BAD_TITLE_WORDS)?.[0]}).`,
    );
  if (CLICKBAIT_PUNCT.test(title)) p.push("Title uses clickbait punctuation.");
  if ((titleKeepWhole() ? /#[\p{L}_]/u : /#/).test(title))
    p.push("No hashtags in the title.");
  if (title === title.toUpperCase() && /[A-Z]{4,}/.test(title))
    p.push("Title is shouting (all caps).");
  return p;
}

/** Up to 500 characters of tags: the game, its franchise and platform terms, the story type and the channel's evergreen terms. */
export function buildTags(script: Script): string[] {
  const out: string[] = [];
  const add = (t: string) => {
    const v = t.trim().replace(/[<>,]/g, "").slice(0, 60);
    if (v && !out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  if (script.game_title) add(script.game_title);
  for (const k of storyKeywords(script)) add(k);
  for (const t of STORY_TERMS[script.story_type] ?? [])
    add(script.game_title ? `${script.game_title} ${t}` : t);
  for (const t of script.youtube.tags) add(t);
  // A long video is not a Short: the Shorts tags would mislabel it.
  for (const t of EVERGREEN_TAGS)
    if (script.runtime !== "long" || !/shorts/.test(t)) add(t);
  // YouTube's 500-character limit counts the quotes it wraps around a tag with a space, so a long list of
  // multi-word tags passed a plain length check and the upload was refused ("invalid video keywords").
  while (tagChars(out) > 490 && out.length > 1) out.pop();
  return out;
}

export { tagChars };

// The short forms fans search, most specific first: "Grand Theft Auto VI" is searched as #GTA6, not #GrandTheftAutoVI.
const SHORT_TAGS: Array<[RegExp, string[]]> = [
  [/grand theft auto (vi|6)\b/i, ["#GTA6", "#GTA"]],
  [/grand theft auto/i, ["#GTA"]],
  [/call of duty/i, ["#CallOfDuty", "#COD"]],
  [/legend of zelda|\bzelda\b/i, ["#Zelda"]],
  [/red dead/i, ["#RedDeadRedemption"]],
  [/pok[eé]mon/i, ["#Pokemon"]],
  [/super mario|\bmario\b/i, ["#Mario"]],
  [/elder scrolls/i, ["#ElderScrolls"]],
  [/final fantasy/i, ["#FinalFantasy"]],
  [/resident evil/i, ["#ResidentEvil"]],
  [/assassin'?s creed/i, ["#AssassinsCreed"]],
  [/battlefield/i, ["#Battlefield"]],
  [/elden ring/i, ["#EldenRing"]],
  [/switch 2/i, ["#NintendoSwitch2"]],
  [/playstation|\bps5\b/i, ["#PS5"]],
  [/xbox/i, ["#Xbox"]],
];
const GENERIC =
  /^#(gaming|gamer|gamers|gamertok|gamingnews|videogames|fyp|foryou|foryoupage|viral|reels|shorts|trending|news)$/i;

/** The story's own hashtags, most specific first (the writer's, else derived from the game), at most n. */
export function topicTags(script: Script, n = 3): string[] {
  const out: string[] = [];
  const add = (t: string) => {
    const tag = `#${t.replace(/^#/, "").replace(/[^A-Za-z0-9]/g, "")}`;
    if (
      tag.length > 2 &&
      tag.length <= 31 &&
      !GENERIC.test(tag) &&
      !out.some((x) => x.toLowerCase() === tag.toLowerCase())
    )
      out.push(tag);
  };
  for (const t of script.hashtags ?? []) add(t);
  const subject = `${script.game_title} ${script.headline}`;
  for (const [re, tags] of SHORT_TAGS) if (re.test(subject)) tags.forEach(add);
  const game = script.game_title.replace(/[^A-Za-z0-9]/g, "");
  if (game && !/^(gamingnews|thisweek|newgames)/i.test(game)) add(game);
  // Still short (30 Oct 2026: a Fallout ranking went to TikTok with only #Fallout): a ranking's or recap's own
  // games, best-placed first, each by its short form when fans search one.
  const entries = [...(script.entries ?? [])].sort((a, b) => a.rank - b.rank);
  for (const e of entries) {
    if (out.length >= n) break;
    const short = SHORT_TAGS.find(([re]) => re.test(e.game_title));
    if (short) short[1].forEach(add);
    add(e.game_title);
  }
  return out.slice(0, n);
}

/** YouTube shows the first three description hashtags above the title: the story's two most specific and the channel's. */
export function hashtags(script: Script): string[] {
  return [...topicTags(script, 2), "#GamingNews"];
}

/** The first two lines of a description: the keyword stack YouTube indexes, written as a sentence. */
export function keywordLead(script: Script): string {
  const n = script.entries?.length ?? 0;
  if (script.cutdown?.guide)
    return `${script.game_title} guide: ${script.pulse_take.on_screen || script.headline}. From "${script.cutdown.guide}", a ${script.game_title} guide from real play by Pulse Gaming News.`;
  if (script.cutdown) {
    const theme = script.cutdown.theme || script.game_title;
    return `${script.game_title} is number ${script.cutdown.rank} of ${script.cutdown.total} in our ${theme} ranking. ${theme} ranked, best ${theme} games, by Pulse Gaming News.`;
  }
  // VERSUS_LONG (src/versus.ts): a versus is found by "GTA 6 vs GTA 5" and its kin.
  if (script.gta_guide?.versus) {
    const old = script.gta_guide.versus.oldShort;
    return `${script.youtube.title.replace(/\.$/, "")}: every system compared, with no story spoilers. GTA 6 vs ${old}, GTA 6 differences, GTA 6 new features, ${old} vs GTA 6, GTA VI, by Pulse Gaming News.`;
  }
  if (script.gta_guide)
    return `${script.youtube.title.replace(/\.$/, "")}: a practical GTA 6 guide with no story spoilers. GTA 6 guide, GTA 6 tips, GTA 6 beginner guide, GTA VI, by Pulse Gaming News.`;
  if (script.recap)
    return `This week in gaming news: ${script.headline.replace(/\.$/, "")}. Gaming news this week, video game news recap, biggest gaming stories, by Pulse Gaming News.`;
  if (script.evergreen_format === "documentary")
    return `The complete history of ${script.game_title}, game by game: ${script.headline.replace(/\.$/, "")}. ${script.game_title} documentary, history of ${script.game_title}, ${script.game_title} explained, by Pulse Gaming News.`;
  if (script.evergreen_format === "release_radar")
    return `New games out this week: ${script.headline.replace(/\.$/, "")}. New game releases, games coming out this week, upcoming games, by Pulse Gaming News.`;
  if (script.evergreen_format === "rarest_achievements")
    return `The rarest achievements in ${script.game_title}: ${script.headline.replace(/\.$/, "")}. ${script.game_title} achievements, hardest achievements, achievement hunting, by Pulse Gaming News.`;
  if (script.evergreen_format === "hardest_achievements")
    return `The hardest achievements in gaming right now: ${script.headline.replace(/\.$/, "")}. Hardest achievements, rarest achievements, achievement hunting, by Pulse Gaming News.`;
  if (script.evergreen_format === "steam_climbers")
    return `The biggest climbers on Steam this week: ${script.headline.replace(/\.$/, "")}. Steam charts, most played games on Steam, trending games, by Pulse Gaming News.`;
  if (script.evergreen_format === "steam_deals")
    return `The best Steam deals right now: ${script.headline.replace(/\.$/, "")}. Steam sale, cheap PC games, best game deals today, by Pulse Gaming News.`;
  if (script.evergreen_format === "buy_wait_skip")
    return `Is ${script.game_title} worth buying at ${script.beats.find((b) => b.visual.kind === "price")?.visual.primary ?? "this price"}? Buy, wait or skip, one straight verdict. ${script.game_title} deal, ${script.game_title} worth it, Steam sale, by Pulse Gaming News.`;
  if (script.evergreen_format === "weekly_recap")
    return `This week in gaming: ${script.headline.replace(/\.$/, "")}. Gaming news recap, biggest gaming news this week, by Pulse Gaming News.`;
  if (script.evergreen_format === "every_game") {
    const short = script.every_game?.short ?? script.game_title;
    return `Every ${short} game in release order, from ${script.every_game?.beats[0]?.year ?? "the first"} to ${script.every_game?.beats.at(-1)?.year ?? "now"}: ${script.headline.replace(/\.$/, "")}. All ${script.game_title} games in order, ${short} timeline, ${short} history, by Pulse Gaming News.`;
  }
  if (n) {
    // A ranking is searched as "every X game ranked"; say so first, then the premise.
    const theme = script.game_title.trim() || "gaming";
    const lead =
      n >= 8 ? `Every ${theme} game ranked` : `${n} ${theme} games ranked`;
    return `${lead} worst to best: ${script.headline.replace(/\.$/, "")}. Best ${theme} games, ${theme} ranking, by Pulse Gaming News.`;
  }
  const kws = storyKeywords(script).slice(0, 4);
  const type = (STORY_TERMS[script.story_type] ?? ["news"])[0]!;
  const subject = script.game_title || kws[0] || "gaming";
  const rest = kws
    .filter((k) => k.toLowerCase() !== subject.toLowerCase())
    .slice(0, 3);
  return `${subject} ${type}: ${script.headline.replace(/\.$/, "")}.${rest.length ? ` ${rest.join(", ")} news, checked by Pulse Gaming News.` : " Checked by Pulse Gaming News."}`;
}

/** A warm pinned comment that asks one direct question tied to the Pulse take. */
export function pinnedComment(script: Script): string {
  if (script.gameplay)
    return `${script.gameplay.question} ${script.gameplay.result} What should we test next? The best ideas get tested in a future Short.`;
  if (script.cutdown?.funnel)
    return script.cutdown.funnel === "link"
      ? script.cutdown.kind && script.cutdown.kind !== "guide"
        ? `${script.cutdown.question.trim()} The full ${script.cutdown.kind}: https://youtu.be/${script.cutdown.parent_video}`
        : `${script.cutdown.question.trim()} The full guide, every step from real play: https://youtu.be/${script.cutdown.parent_video}`
      : script.cutdown.question.trim();
  // GTA_GUIDES: a guide asks for the viewer's own tip, which feeds the stream asks list and the next guide.
  if (script.gta_guide)
    return script.gta_guide.question ?? "What's the one tip you'd give a new GTA 6 player? No story spoilers, please.";
  if (script.cutdown)
    return `${script.cutdown.question.trim()} The full ranking, every pick explained: https://youtu.be/${script.cutdown.parent_video}`;
  const take = script.pulse_take.on_screen
    .replace(/^\s*our read\s*[:,-]?\s*/i, "")
    .replace(/\.$/, "");
  const game = script.game_title || "this";
  const lead = writtenOpinionLead(script.headline);
  if (script.recap)
    return `Which story was the biggest one for you this week? ${lead} ${take}. And the question we ask every week: ${RUNNING_QUESTION.toLowerCase()} Every source is in the description.`;
  if (script.evergreen_format === "documentary")
    return `${docQuestion(game, script.headline || game)} Sources for every chapter are in the description.`;
  if (script.evergreen_format === "release_radar")
    return `Our pick: ${take}. Which one are you picking up this week?`;
  if (script.evergreen_format && /achievements$/.test(script.evergreen_format))
    return `Which of these have you unlocked? Be honest.`;
  if (script.evergreen_format === "steam_climbers")
    return `Which of these are you playing right now?`;
  if (script.evergreen_format === "steam_deals")
    return `Our pick: ${take}. Prices are Steam's at the time we checked and can change. Which one are you grabbing?`;
  if (script.evergreen_format === "buy_wait_skip")
    return `Our verdict: ${take}. Prices are Steam's at the time we checked and can change. Would you buy, wait or skip ${game}?`;
  if (script.evergreen_format === "weekly_recap")
    return `Which story was the biggest one for you this week?`;
  if (script.evergreen_format === "every_game")
    return `Which ${script.every_game?.short ?? game} game was the one for you? One title is enough.`;
  if (script.entries?.length && script.runtime === "long")
    return `Our number one: ${take}. Too high, too low? Name yours below, and tell us which series we should rank next. The most-asked ones go to the top of our list.`;
  // The comment is up from the first second, and a ranking keeps number one for its turn (src/editorial/spoilers.ts).
  if (script.entries?.length)
    return `Which ${game} game would you move up or down the list? Every pick is explained in the video.`;
  const q =
    script.story_type === "explainer"
      ? `Do you buy that answer, or is there a better one?`
      : script.story_type === "delay"
        ? `Does the new date change your plans for ${game}?`
        : script.story_type === "price"
          ? `Is that price fair for ${game}?`
          : script.story_type === "release_date"
            ? `Are you picking up ${game} at launch?`
            : script.story_type === "review_scores"
              ? `Do the scores match what you expected from ${game}?`
              : script.story_type === "rumour"
                ? `Do you buy this one, or wait for the official word?`
                : `What do you make of it?`;
  return `${q} ${lead} ${take}. Sources are in the description.`;
}
