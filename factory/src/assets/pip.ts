// Picture-in-picture groups (LONG_PIP in long videos, owner 5 Dec 2026, on the Half-Life ranking: "When dreamcast is
// mentioned, a dreamcast console, logo and dreamcast game box art should all be shown picture in picture. Things like
// this that keep it engaging."; SHORT_PIP in Shorts, owner 9 Dec 2026, on the Samsung TV Short: "That latest version
// surely should be showing Samsung TVs, Samsung logos and stuff when it's mentioned. We need content aware
// visualisations everywhere"). When the narration names a piece of hardware, a TV or its maker, an engine, a
// storefront or service, or a studio, a small group of up to three pictures pops in on that word, over the moving
// footage: the thing itself, its logo and the box art of a game it is known for (a service: its logo and a TV running
// it). The mention engine places and draws it (kind "hardware", src/render/mentions.ts, components/MentionInsets.tsx);
// this file finds the names and the pictures.
//
// Finding the names, with no frontier call per line:
// - a curated dictionary first (PIP_ENTITIES: consoles, handhelds, VR headsets and peripherals, TVs and electronics
//   makers, PC hardware makers, engines, storefronts, cloud and subscription services, and studios the logo list does
//   not already cover), matched on the voice's words as whole names;
// - then, optionally, the local model (PC Ollama, free) lists other such names in the narration; each is kept only if
//   its Wikipedia article's Wikidata item describes it as hardware, an engine, a storefront or a games company.
//
// The pictures, each with its source and licence, cached between videos under <data>/mentioncache/pip:
// - the hardware photo: the item's own Wikidata image (P18) on Wikimedia Commons, or a Commons file the dictionary
//   names (a TV, or a still from a company's own CC BY video of its service running on a TV), under a free licence
//   that allows commercial use (CC0, CC BY, CC BY-SA, public domain), credited on screen when the licence asks and in
//   the description; a transparent PNG is drawn as a cutout, anything else whole on a clean light card;
// - the logo: the item's own Wikidata logo (P154) on Commons (or its maker's, for a TV: the Samsung wordmark on a
//   Samsung TV), or a Commons logo file the dictionary names, free or public domain (logoAllowed);
// - the box art: the IGDB cover (publisher material) of one of the games the dictionary names for that hardware.
// Never a random web picture: a picture that cannot be found or verified is simply not there.

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFPROBE } from "../lib/bin.ts";
import { errorMessage, log } from "../lib/util.ts";
import { commonsFile, FREE, PRESS } from "./people.ts";
import { findIgdbGame } from "./igdb.ts";
import {
  COMPANIES,
  logoAllowed,
  type MentionAsset,
  type MentionPictureFile,
} from "./mentions.ts";
import { phraseTokens } from "../render/mentions.ts";

const run = promisify(execFile);
const UA = "PulseGamingFactory/1.0 (licensed picture research)";

export type PipClass =
  | "console"
  | "handheld"
  | "vr"
  | "peripheral"
  | "engine"
  | "store"
  | "studio"
  // A TV range ("Samsung TVs"): a photo of one and its maker's logo.
  | "tv"
  // An electronics or PC hardware maker said on its own ("Samsung", "Nvidia"): its logo.
  | "maker"
  // A cloud or subscription service ("Xbox Cloud Gaming", "PlayStation Plus"): its logo and, where a free picture
  // shows it, a TV or phone running it.
  | "service"
  // PC hardware (a graphics card, a gaming PC): a photo and its maker's logo.
  | "pc";

/** One thing a picture-in-picture group can show. */
export interface PipEntity {
  key: string;
  cls: PipClass;
  /** The name printed under the group ("SEGA DREAMCAST"). */
  label: string;
  /** What the narration says for it, as whole names ("Sega Dreamcast", "Dreamcast"). */
  names: string[];
  /** The English Wikipedia article whose Wikidata item files its photo (P18) and logo (P154). */
  article: string;
  /**
   * A Commons file to show as the photo instead of the item's P18 (a TV range has no photo of its own), still checked
   * for a free licence (photoAllowed). A video file needs photoSeek: the still is Commons' own frame at that second.
   */
  photoFile?: string;
  photoSeek?: number;
  /** A Commons file to show as the logo instead of the item's P154, still checked (logoAllowed). */
  logoFile?: string;
  /** The article whose Wikidata item files the logo (P154), when it is not the thing's own (a TV: its maker's). */
  logoArticle?: string;
  /**
   * Games it is known for, with their first release year: the first whose IGDB cover is found is the box art. Only
   * games that came out first on this machine, under a title no other machine's game shares (IGDB's cover is the
   * first release's).
   */
  games?: Array<[string, number]>;
}

/** Names that are also everyday words: never counted where they open a sentence ("Steam rises from the vents"). */
export const EVERYDAY_NAMES: ReadonlySet<string> = new Set(["Steam", "Gearbox", "Respawn", "Intel"]);

/** Which pictures a class shows, in order. */
export const PIP_ROLES: Record<PipClass, Array<"photo" | "logo" | "box">> = {
  console: ["photo", "logo", "box"],
  handheld: ["photo", "logo", "box"],
  vr: ["photo", "logo"],
  peripheral: ["photo", "logo"],
  engine: ["logo"],
  store: ["logo"],
  studio: ["logo"],
  tv: ["photo", "logo"],
  maker: ["logo"],
  service: ["logo", "photo"],
  pc: ["photo", "logo"],
};

const hw = (
  key: string,
  cls: PipClass,
  label: string,
  names: string[],
  article: string,
  games?: Array<[string, number]>,
  files?: Pick<PipEntity, "photoFile" | "photoSeek" | "logoFile" | "logoArticle">,
): PipEntity => ({
  key,
  cls,
  label,
  names,
  article,
  ...(games ? { games } : {}),
  ...(files ?? {}),
});

/**
 * The curated dictionary. Names are whole spoken names only; a bare family word that is also a brand or an everyday
 * word ("Xbox", "PlayStation", "Switch", "Saturn", "Genesis", "Unity", "Source") is left out on purpose: it would put
 * the wrong machine on screen. A longer name said at the same word wins (namesSomethingElse in mentionsOnWords).
 */
export const PIP_ENTITIES: PipEntity[] = [
  // Nintendo
  hw(
    "nes",
    "console",
    "Nintendo Entertainment System",
    ["Nintendo Entertainment System", "NES"],
    "Nintendo Entertainment System",
    [
      ["Super Mario Bros. 3", 1988],
      ["Metroid", 1986],
    ],
  ),
  hw(
    "snes",
    "console",
    "Super Nintendo",
    [
      "Super Nintendo Entertainment System",
      "Super Nintendo",
      "SNES",
      "Super NES",
    ],
    "Super Nintendo Entertainment System",
    [
      ["Super Metroid", 1994],
      ["Super Mario World", 1990],
    ],
  ),
  hw("n64", "console", "Nintendo 64", ["Nintendo 64", "N64"], "Nintendo 64", [
    ["Super Mario 64", 1996],
    ["GoldenEye 007", 1997],
  ]),
  hw(
    "gamecube",
    "console",
    "Nintendo GameCube",
    ["Nintendo GameCube", "GameCube"],
    "GameCube",
    [
      ["Metroid Prime", 2002],
      ["Super Smash Bros. Melee", 2001],
    ],
  ),
  hw("wii", "console", "Nintendo Wii", ["Nintendo Wii", "Wii"], "Wii", [
    ["Super Mario Galaxy", 2007],
    ["Wii Sports", 2006],
  ]),
  hw("wiiu", "console", "Wii U", ["Wii U"], "Wii U", [
    ["Splatoon", 2015],
    ["Super Mario 3D World", 2013],
  ]),
  hw(
    "switch",
    "console",
    "Nintendo Switch",
    ["Nintendo Switch"],
    "Nintendo Switch",
    [
      ["The Legend of Zelda: Breath of the Wild", 2017],
      ["Super Mario Odyssey", 2017],
    ],
  ),
  hw(
    "switch2",
    "console",
    "Nintendo Switch 2",
    ["Nintendo Switch 2", "Switch 2"],
    "Nintendo Switch 2",
    [
      ["Mario Kart World", 2025],
      ["Donkey Kong Bananza", 2025],
    ],
  ),
  hw(
    "gameboy",
    "handheld",
    "Game Boy",
    ["Nintendo Game Boy", "Game Boy"],
    "Game Boy",
    [
      ["Super Mario Land", 1989],
      ["The Legend of Zelda: Link's Awakening", 1993],
    ],
  ),
  hw(
    "gbc",
    "handheld",
    "Game Boy Color",
    ["Game Boy Color"],
    "Game Boy Color",
    [
      ["Pokémon Gold and Silver", 1999],
      ["The Legend of Zelda: Oracle of Ages", 2001],
    ],
  ),
  hw(
    "gba",
    "handheld",
    "Game Boy Advance",
    ["Game Boy Advance", "GBA"],
    "Game Boy Advance",
    [
      ["Metroid Fusion", 2002],
      ["The Legend of Zelda: The Minish Cap", 2004],
    ],
  ),
  hw("ds", "handheld", "Nintendo DS", ["Nintendo DS"], "Nintendo DS", [
    ["New Super Mario Bros.", 2006],
    ["Mario Kart DS", 2005],
  ]),
  hw(
    "3ds",
    "handheld",
    "Nintendo 3DS",
    ["Nintendo 3DS", "3DS"],
    "Nintendo 3DS",
    [
      ["The Legend of Zelda: A Link Between Worlds", 2013],
      ["Fire Emblem: Awakening", 2012],
    ],
  ),
  // Sony
  hw(
    "ps1",
    "console",
    "PlayStation",
    ["original PlayStation", "PlayStation 1", "PS1", "PSOne", "PSone"],
    "PlayStation (console)",
    [
      ["Metal Gear Solid", 1998],
      ["Crash Bandicoot", 1996],
    ],
  ),
  hw(
    "ps2",
    "console",
    "PlayStation 2",
    ["PlayStation 2", "PS2"],
    "PlayStation 2",
    [
      ["Shadow of the Colossus", 2005],
      ["Ico", 2001],
    ],
  ),
  hw(
    "ps3",
    "console",
    "PlayStation 3",
    ["PlayStation 3", "PS3"],
    "PlayStation 3",
    [
      ["Uncharted 2: Among Thieves", 2009],
      ["The Last of Us", 2013],
    ],
  ),
  hw(
    "ps4",
    "console",
    "PlayStation 4",
    ["PlayStation 4", "PS4"],
    "PlayStation 4",
    [
      ["Bloodborne", 2015],
      ["Marvel's Spider-Man", 2018],
    ],
  ),
  hw(
    "ps5",
    "console",
    "PlayStation 5",
    ["PlayStation 5", "PS5"],
    "PlayStation 5",
    [
      ["Astro Bot", 2024],
      ["Returnal", 2021],
    ],
  ),
  hw(
    "psp",
    "handheld",
    "PlayStation Portable",
    ["PlayStation Portable", "PSP"],
    "PlayStation Portable",
    [
      ["God of War: Chains of Olympus", 2008],
      ["Crisis Core: Final Fantasy VII", 2007],
    ],
  ),
  hw(
    "vita",
    "handheld",
    "PlayStation Vita",
    ["PlayStation Vita", "PS Vita"],
    "PlayStation Vita",
    [
      ["Gravity Rush", 2012],
      ["Tearaway", 2013],
    ],
  ),
  hw(
    "psvr",
    "vr",
    "PlayStation VR",
    ["PlayStation VR", "PSVR", "PS VR"],
    "PlayStation VR",
  ),
  hw(
    "psvr2",
    "vr",
    "PlayStation VR2",
    ["PlayStation VR2", "PS VR2", "PSVR2"],
    "PlayStation VR2",
  ),
  // Microsoft
  hw("xbox", "console", "Xbox", ["original Xbox"], "Xbox (console)", [
    ["Halo: Combat Evolved", 2001],
    ["Fable", 2004],
  ]),
  hw("x360", "console", "Xbox 360", ["Xbox 360"], "Xbox 360", [
    ["Gears of War", 2006],
    ["Halo 3", 2007],
  ]),
  hw("xone", "console", "Xbox One", ["Xbox One"], "Xbox One", [
    ["Forza Horizon 3", 2016],
    ["Halo 5: Guardians", 2015],
  ]),
  hw(
    "xseries",
    "console",
    "Xbox Series X|S",
    ["Xbox Series X", "Xbox Series S", "Series X"],
    "Xbox Series X and Series S",
    [
      ["Starfield", 2023],
      ["Forza Motorsport", 2023],
    ],
  ),
  hw("kinect", "peripheral", "Kinect", ["Kinect"], "Kinect"),
  // Sega and others
  hw(
    "mastersystem",
    "console",
    "Sega Master System",
    ["Sega Master System", "Master System"],
    "Master System",
    [
      ["Alex Kidd in Miracle World", 1986],
      ["Phantasy Star", 1987],
    ],
  ),
  hw(
    "megadrive",
    "console",
    "Sega Mega Drive",
    ["Sega Mega Drive", "Mega Drive", "Sega Genesis"],
    "Sega Genesis",
    // Mega Drive originals only: "Sonic the Hedgehog" (1991) is also the 8-bit Game Gear and Master System game.
    [
      ["Streets of Rage 2", 1992],
      ["Gunstar Heroes", 1993],
    ],
  ),
  hw("saturn", "console", "Sega Saturn", ["Sega Saturn"], "Sega Saturn", [
    ["Panzer Dragoon Saga", 1998],
    ["Nights into Dreams", 1996],
  ]),
  hw(
    "dreamcast",
    "console",
    "Sega Dreamcast",
    ["Sega Dreamcast", "Dreamcast"],
    "Dreamcast",
    [
      ["Shenmue", 1999],
      ["Jet Set Radio", 2000],
      ["Sonic Adventure", 1998],
    ],
  ),
  hw(
    "gamegear",
    "handheld",
    "Sega Game Gear",
    ["Sega Game Gear", "Game Gear"],
    "Game Gear",
  ),
  hw("atari2600", "console", "Atari 2600", ["Atari 2600"], "Atari 2600", [
    ["Pitfall!", 1982],
  ]),
  hw("neogeo", "console", "Neo Geo", ["Neo Geo"], "Neo Geo (system)", [
    ["Metal Slug", 1996],
    ["The King of Fighters '98", 1998],
  ]),
  hw(
    "turbografx",
    "console",
    "TurboGrafx-16",
    ["TurboGrafx-16", "TurboGrafx", "PC Engine"],
    "TurboGrafx-16",
  ),
  // PC hardware and VR
  hw("steamdeck", "handheld", "Steam Deck", ["Steam Deck"], "Steam Deck"),
  hw("psportal", "handheld", "PlayStation Portal", ["PlayStation Portal", "PS Portal"], "PlayStation Portal", undefined, {
    photoFile: "PlayStation Portal.jpg",
  }),
  hw("rogally", "handheld", "ROG Ally", ["ROG Ally", "Asus ROG Ally", "ROG Xbox Ally"], "ROG Ally"),
  hw("valveindex", "vr", "Valve Index", ["Valve Index"], "Valve Index"),
  hw("vive", "vr", "HTC Vive", ["HTC Vive"], "HTC Vive"),
  hw("rift", "vr", "Oculus Rift", ["Oculus Rift"], "Oculus Rift"),
  hw("quest", "vr", "Meta Quest", ["Meta Quest", "Oculus Quest"], "Meta Quest"),
  // Engines
  hw("goldsrc", "engine", "GoldSrc", ["GoldSrc", "GoldSource"], "GoldSrc"),
  hw(
    "source",
    "engine",
    "Source engine",
    ["Source engine", "Source Engine"],
    "Source (game engine)",
  ),
  hw("source2", "engine", "Source 2", ["Source 2"], "Source 2"),
  hw("havok", "engine", "Havok", ["Havok"], "Havok (software)"),
  hw("unreal", "engine", "Unreal Engine", ["Unreal Engine"], "Unreal Engine"),
  hw(
    "unity",
    "engine",
    "Unity",
    ["Unity engine", "Unity game engine"],
    "Unity (game engine)",
  ),
  hw("idtech", "engine", "id Tech", ["id Tech"], "Id Tech"),
  hw(
    "frostbite",
    "engine",
    "Frostbite",
    ["Frostbite engine"],
    "Frostbite (game engine)",
  ),
  hw(
    "cryengine",
    "engine",
    "CryEngine",
    ["CryEngine", "CRYENGINE"],
    "CryEngine",
  ),
  hw("reengine", "engine", "RE Engine", ["RE Engine"], "RE Engine"),
  // Storefronts and services
  hw("steam", "store", "Steam", ["Steam"], "Steam (service)"),
  hw("gog", "store", "GOG", ["GOG.com", "GOG"], "GOG.com"),
  hw(
    "epicstore",
    "store",
    "Epic Games Store",
    ["Epic Games Store"],
    "Epic Games Store",
  ),
  hw(
    "gamepass",
    "store",
    "Game Pass",
    ["Xbox Game Pass", "Game Pass"],
    "Xbox Game Pass",
  ),
  // Cloud and subscription services: the logo, then a TV or phone running it where a free picture shows one (the
  // Xbox still is Xbox México's own CC BY 3.0 tutorial on Commons: a Samsung TV playing through the cloud).
  hw("xcloud", "service", "Xbox Cloud Gaming", ["Xbox Cloud Gaming", "xCloud"], "Xbox Cloud Gaming", undefined, {
    logoFile: "Xbox Cloud Gaming logo.png",
    photoFile: "Tutorial- ¿Cómo jugar Xbox Game Pass sin una consola en una TV Samsung-.webm",
    photoSeek: 10,
  }),

  hw("geforcenow", "service", "GeForce Now", ["GeForce Now", "GeForce NOW"], "GeForce Now", undefined, {
    logoFile: "GeForce Now logo (2022).svg",
  }),
  hw("luna", "service", "Amazon Luna", ["Amazon Luna"], "Amazon Luna"),
  hw("ubisoftplus", "service", "Ubisoft+", ["Ubisoft+", "Ubisoft Plus"], "Ubisoft+"),
  hw("eaplay", "service", "EA Play", ["EA Play"], "EA Play"),
  // TVs and the makers behind them: a TV range shows a photo of one and its maker's logo; the maker alone, its logo.
  hw(
    "samsungtv",
    "tv",
    "Samsung Smart TV",
    ["Samsung Smart TVs", "Samsung Smart TV", "Samsung smart TVs", "Samsung smart TV", "Samsung TVs", "Samsung TV"],
    "Samsung Electronics",
    undefined,
    { photoFile: "Samsung QLED TV 8K - 75 inches - 2018-11-02.jpg", logoArticle: "Samsung Electronics" },
  ),
  hw(
    "lgtv",
    "tv",
    "LG TV",
    ["LG OLED TVs", "LG OLED TV", "LG Smart TVs", "LG smart TVs", "LG TVs", "LG TV", "LG OLED"],
    "LG Electronics",
    undefined,
    { photoFile: "LG OLED TV.jpg", logoArticle: "LG Electronics" },
  ),
  hw("samsung", "maker", "Samsung", ["Samsung Electronics", "Samsung"], "Samsung Electronics"),
  hw("lg", "maker", "LG", ["LG Electronics", "LG"], "LG Electronics"),
  hw("nvidia", "maker", "Nvidia", ["Nvidia", "NVIDIA"], "Nvidia"),
  hw("amd", "maker", "AMD", ["AMD"], "AMD"),
  hw("intel", "maker", "Intel", ["Intel"], "Intel"),
  hw("asus", "maker", "Asus", ["Asus", "ASUS"], "Asus"),
  hw("logitech", "maker", "Logitech", ["Logitech"], "Logitech"),
  hw("razer", "maker", "Razer", ["Razer Inc.", "Razer"], "Razer Inc."),
  // Studios and publishers the logo list (src/assets/mentions.ts COMPANIES) does not already carry
  hw(
    "gearbox",
    "studio",
    "Gearbox Software",
    ["Gearbox Software", "Gearbox"],
    "Gearbox Software",
  ),
  hw(
    "sierra",
    "studio",
    "Sierra",
    ["Sierra On-Line", "Sierra Entertainment", "Sierra Studios"],
    "Sierra Entertainment",
  ),
  hw(
    "respawn",
    "studio",
    "Respawn Entertainment",
    ["Respawn Entertainment", "Respawn"],
    "Respawn Entertainment",
  ),
  hw(
    "turtlerock",
    "studio",
    "Turtle Rock Studios",
    ["Turtle Rock Studios", "Turtle Rock"],
    "Turtle Rock Studios",
  ),
  hw(
    "obsidian",
    "studio",
    "Obsidian Entertainment",
    ["Obsidian Entertainment"],
    "Obsidian Entertainment",
  ),
  hw(
    "mojang",
    "studio",
    "Mojang Studios",
    ["Mojang Studios", "Mojang"],
    "Mojang Studios",
  ),
  hw(
    "guerrilla",
    "studio",
    "Guerrilla Games",
    ["Guerrilla Games"],
    "Guerrilla Games",
  ),
  hw(
    "santamonica",
    "studio",
    "Santa Monica Studio",
    ["Santa Monica Studio"],
    "Santa Monica Studio",
  ),
  hw(
    "suckerpunch",
    "studio",
    "Sucker Punch",
    ["Sucker Punch Productions", "Sucker Punch"],
    "Sucker Punch Productions",
  ),
  hw(
    "kojima",
    "studio",
    "Kojima Productions",
    ["Kojima Productions"],
    "Kojima Productions",
  ),
  hw(
    "infinityward",
    "studio",
    "Infinity Ward",
    ["Infinity Ward"],
    "Infinity Ward",
  ),
  hw("treyarch", "studio", "Treyarch", ["Treyarch"], "Treyarch"),
  hw("atlus", "studio", "Atlus", ["Atlus"], "Atlus"),
  hw(
    "platinum",
    "studio",
    "PlatinumGames",
    ["PlatinumGames", "Platinum Games"],
    "PlatinumGames",
  ),
];

const tokensOf = (s: string) => ` ${phraseTokens(s).join(" ")} `;

/**
 * The dictionary entries the narration names (pure), in the order first said: a name counts only as a whole run of
 * words, written with its capital ("Steam", never "steam"). The spoken text is the voice's words joined.
 */
export function pipEntitiesSaid(
  spoken: string,
  entities: PipEntity[] = PIP_ENTITIES,
): PipEntity[] {
  const hits: Array<{ e: PipEntity; at: number }> = [];
  for (const e of entities) {
    let at = -1;
    for (const n of e.names) {
      const re = new RegExp(
        `(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
        "u",
      );
      const m = spoken.match(re);
      if (m?.index !== undefined && (at < 0 || m.index < at)) at = m.index;
    }
    if (at >= 0) hits.push({ e, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.e);
}

/** Whether a name is already one the dictionary or the logo list answers for (pure). */
export function knownName(
  name: string,
  entities: PipEntity[] = PIP_ENTITIES,
): boolean {
  const t = tokensOf(name);
  if (t.trim() === "") return true;
  const all = [
    ...entities.flatMap((e) => e.names),
    ...COMPANIES.flatMap((c) => c.names),
  ];
  return all.some((n) => tokensOf(n) === t);
}

/** What a Wikidata description says the thing is, as a class, or undefined (pure). */
export function classOfDescription(desc: string): PipClass | undefined {
  const d = desc.toLowerCase();
  if (/handheld (game )?console|handheld video game/.test(d)) return "handheld";
  if (/(video game|home|game) console|console by/.test(d)) return "console";
  if (/virtual reality headset|vr headset|head-mounted display/.test(d))
    return "vr";
  if (
    /game controller|video game peripheral|motion (sensing|controller)/.test(d)
  )
    return "peripheral";
  if (/game engine|physics engine/.test(d)) return "engine";
  if (/cloud gaming|game[- ]streaming|cloud game/.test(d)) return "service";
  if (/digital distribution|storefront|game store|subscription service/.test(d))
    return "store";
  if (/graphics (card|processing unit)|video card|\bgpu\b|gaming (pc|laptop|computer)/.test(d)) return "pc";
  if (/(smart )?television (set|range|line|series)|line of (smart )?televisions|smart tv/.test(d)) return "tv";
  if (
    /(consumer )?electronics (company|corporation|manufacturer|maker)|semiconductor (company|manufacturer)|computer hardware (company|manufacturer)|peripherals? (company|manufacturer|maker)|multinational (technology|electronics) (company|corporation)/.test(
      d,
    )
  )
    return "maker";
  if (
    /video game (developer|publisher|company|studio)|game developer|games developer/.test(
      d,
    )
  )
    return "studio";
  return undefined;
}

/**
 * The names the local model proposes, reduced to the ones worth looking up (pure): said in the narration as a whole
 * name with its capital, not already known, not a sentence, at most `max`.
 */
export function localCandidates(
  names: string[],
  spoken: string,
  max = 6,
): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const n = raw.replace(/\s+/g, " ").trim();
    if (!n || n.length > 40 || n.split(" ").length > 4 || !/^[A-Z0-9]/.test(n))
      continue;
    if (knownName(n) || out.some((o) => tokensOf(o) === tokensOf(n))) continue;
    const re = new RegExp(
      `(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
      "u",
    );
    if (!re.test(spoken)) continue;
    out.push(n);
    if (out.length >= max) break;
  }
  return out;
}

// ---- Credits ------------------------------------------------------------------------------------------------------

/**
 * The description's credit line for the picture-in-picture groups (pure): the Commons photos by author and licence,
 * then the logos and the box art by source. Empty when no group was found.
 */
export function pipCreditLine(
  items: Array<Pick<MentionAsset, "kind" | "pictures" | "label">>,
  /** The description's tail is never cut, so the line is kept short: credits past this go into "and N more". */
  maxBytes = 700,
): string {
  const groups = items.filter(
    (i) => i.kind === "hardware" && i.pictures.length,
  );
  if (!groups.length) return "";
  const photos: string[] = [];
  let logos = false;
  let boxes = false;
  for (const g of groups)
    for (const p of g.pictures) {
      // A CC BY or CC BY-SA picture (a photo or a logo) is credited by author, licence and its Commons page; a public
      // domain or CC0 one only by source.
      if (needsCredit(p.license ?? "") && (p.role === "photo" || p.role === "logo"))
        photos.push(
          `${g.label ?? p.label} ${p.role === "logo" ? "logo" : "photo"} by ${p.author ?? "unknown author"} (${p.license ?? "free licence"}, Wikimedia Commons${p.pageUrl ? ` ${p.pageUrl}` : ""})`,
        );
      else if (p.role === "logo" || p.role === "photo") logos = true;
      else if (p.role === "box") boxes = true;
    }
  const tail = [
    ...(logos ? ["other photos and logos via Wikimedia Commons (public domain or CC0)"] : []),
    ...(boxes ? ["box art via IGDB (publisher material)"] : []),
  ];
  const head = "Picture-in-picture credits: ";
  const kept: string[] = [];
  for (const [n, c] of photos.entries()) {
    const more = photos.length - n - 1;
    const trial = `${head}${[...kept, c, ...(more ? [`and ${more} more on Wikimedia Commons`] : []), ...tail].join("; ")}.`;
    if (Buffer.byteLength(trial, "utf8") > maxBytes && kept.length) {
      kept.push(`and ${photos.length - n} more on Wikimedia Commons`);
      break;
    }
    kept.push(c);
  }
  return `${head}${[...kept, ...tail].join("; ")}.`;
}

// ---- Finding the pictures (network) -----------------------------------------------------------------------------

type Fetch = typeof fetch;

export interface PipDeps {
  fetchFn?: Fetch;
  /** Where found pictures are kept between videos (<data>/mentioncache). */
  cacheDir?: string;
  /** TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET for IGDB box art. */
  igdb?: { clientId: string; secret: string };
  /** The local model (PC Ollama): other hardware, engine, storefront and studio names in the narration. */
  localNames?: (spoken: string) => Promise<string[]>;
  /** Milliseconds between Wikimedia calls (their API refuses bursts). */
  pauseMs?: number;
  /** An item's English description and article title, for the local model's names (tests swap it). */
  lookup?: (
    name: string,
  ) => Promise<{ title: string; qid: string; description: string } | undefined>;
}

/** How long a cached group is trusted before Wikidata and IGDB are asked again. */
const CACHE_DAYS = 30;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string, fetchFn: Fetch): Promise<any> {
  const res = await fetchFn(url, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

async function save(
  url: string,
  dest: string,
  fetchFn: Fetch,
  minBytes: number,
): Promise<boolean> {
  try {
    const res = await fetchFn(url, {
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes) return false;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, buf);
    return true;
  } catch {
    return false;
  }
}

/** Width, height and whether the picture carries transparency (a cutout), or undefined. */
async function probe(
  file: string,
): Promise<{ w: number; h: number; alpha: boolean } | undefined> {
  try {
    const p = await run(FFPROBE, [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,pix_fmt",
      "-of",
      "csv=p=0",
      file,
    ]);
    const [w, h, fmt] = p.stdout.trim().split(",");
    if (!Number(w) || !Number(h)) return undefined;
    return {
      w: Number(w),
      h: Number(h),
      // Only formats with an alpha channel; a palette PNG (pal8) may or may not be transparent, so it gets the card.
      alpha: /^(rgba|bgra|argb|abgr|ya8|ya16|yuva|gbrap)/.test(fmt ?? ""),
    };
  } catch {
    return undefined;
  }
}

/** The Wikidata item behind an English Wikipedia article, with its English description and its first P18/P154 files. */
async function itemOf(
  article: string,
  fetchFn: Fetch,
): Promise<
  | {
      qid: string;
      title: string;
      description: string;
      photo?: string;
      logo?: string;
    }
  | undefined
> {
  const pp = new URLSearchParams({
    action: "query",
    prop: "pageprops",
    titles: article,
    redirects: "1",
    format: "json",
  });
  const answer = await getJson(`https://en.wikipedia.org/w/api.php?${pp}`, fetchFn);
  // A redirect to a section of another article ("PlayStation Plus" is a part of "PlayStation Network") names the
  // whole article's item, whose logo is another thing's: never used.
  if ((answer?.query?.redirects ?? []).some((r: any) => r?.tofragment)) return undefined;
  const page = (Object.values(answer?.query?.pages ?? {}) as any[])[0];
  const qid = page?.pageprops?.wikibase_item as string | undefined;
  if (!qid || page?.pageprops?.disambiguation !== undefined) return undefined;
  const e = (
    await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims|descriptions&languages=en&format=json`,
      fetchFn,
    )
  )?.entities?.[qid];
  const first = (prop: string): string | undefined => {
    const claims: any[] = e?.claims?.[prop] ?? [];
    const current = claims
      .filter((c) => !c?.qualifiers?.P582)
      .sort(
        (a, b) =>
          Number(b?.rank === "preferred") - Number(a?.rank === "preferred"),
      );
    return (current[0] ?? claims[0])?.mainsnak?.datavalue?.value as
      | string
      | undefined;
  };
  return {
    qid,
    title: String(page?.title ?? article),
    description: String(e?.descriptions?.en?.value ?? ""),
    photo: first("P18"),
    logo: first("P154"),
  };
}

/** Whether a Commons file may be shown as the hardware photo, and why not (pure). */
export function photoAllowed(m: {
  title: string;
  license: string;
  usageTerms?: string;
  artist?: string;
  credit?: string;
  width: number;
  height: number;
}): { ok: true } | { ok: false; why: string } {
  const lic = `${m.license} ${m.usageTerms ?? ""}`;
  if (!FREE.test(m.license.trim()))
    return { ok: false, why: `licence not clearly free (${m.license})` };
  if (/\bnc\b|noncommercial|\bnd\b|noderiv|fair use|non-free/i.test(lic))
    return { ok: false, why: `licence not free (${m.license})` };
  if (PRESS.test(`${m.artist ?? ""} ${m.credit ?? ""}`))
    return { ok: false, why: "a press agency photo" };
  if (/logo|map|screenshot|screen shot|diagram|\.svg$/i.test(m.title))
    return { ok: false, why: "not a photo of the thing" };
  if (Math.min(m.width, m.height) < 300) return { ok: false, why: "too small" };
  return { ok: true };
}

/** "Evan-Amos" from a Commons artist line, short enough for the strip (pure). */
export function shortAuthor(artist: string): string {
  let a = artist.replace(/\s+/g, " ").trim() || "Unknown author";
  if (a.length > 28) a = a.split(/\s+from\s+|\s*[,(|]\s*/)[0]!.trim() || a;
  return a.slice(0, 34);
}

/**
 * Commons' own still of a video file at a second (pure): its thumbnail address with the seek in the file part
 * ("960px-seek=10-Name.webm.jpg"), on the upload host, without the tracking query. Empty when the address is not a
 * Commons thumbnail.
 */
export function seekStill(thumbUrl: string, seconds: number): string {
  const clean = thumbUrl.split("?")[0]!.replace(/^https:\/\/thumb\.wikimedia\.org\//, "https://upload.wikimedia.org/");
  const m = clean.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+\/)(\d+px-)(?:seek=[\d.]+-)?([^/]+\.jpg)$/);
  if (!m) return "";
  return `${m[1]}960px-seek=${Math.max(0, Math.round(seconds))}-${m[3]}`;
}

/** Whether a licence asks for the author on screen (pure): CC BY and CC BY-SA do, CC0 and public domain do not. */
export const needsCredit = (license: string): boolean =>
  /cc[ -]by/i.test(license);

interface CachedGroup {
  at: string;
  key: string;
  label: string;
  /** Pictures with their file in the cache folder (no episode path). */
  pictures: MentionPictureFile[];
  refused?: string[];
}

/** Finds (or reads from the cache) one entity's pictures, files in `cache`, never throws. */
async function groupFor(
  e: PipEntity,
  cache: string,
  deps: PipDeps,
): Promise<CachedGroup | undefined> {
  const fetchFn = deps.fetchFn ?? fetch;
  const pause = deps.pauseMs ?? 400;
  const metaFile = path.join(cache, `${e.key}.json`);
  try {
    const meta = JSON.parse(await fs.readFile(metaFile, "utf8")) as CachedGroup;
    // Trusted while fresh and while every picture it names is still on disk (a clean-up may have taken them).
    const there = await Promise.all(meta.pictures.map((p) => fs.stat(path.join(cache, p.file)).then(() => true, () => false)));
    if (Date.now() - Date.parse(meta.at) < CACHE_DAYS * 86_400_000 && there.every(Boolean)) return meta;
    // Stale or missing a picture: forget it whole, so its old credits never describe a newly fetched picture.
    await fs.rm(metaFile, { force: true });
  } catch {
    // not cached yet
  }
  const roles = PIP_ROLES[e.cls];
  const refused: string[] = [];
  // A failure that may pass (a timeout, a refused download, IGDB down or not set up) is never cached: only a group
  // whose every answer was definite is kept, so the next video asks again.
  let passing = false;
  const pictures: MentionPictureFile[] = [];
  let item: Awaited<ReturnType<typeof itemOf>>;
  let logoItem: Awaited<ReturnType<typeof itemOf>>;
  try {
    item = await itemOf(e.article, fetchFn);
    // A TV's logo is its maker's (the Samsung wordmark on a Samsung TV).
    logoItem = e.logoArticle && e.logoArticle !== e.article ? await itemOf(e.logoArticle, fetchFn) : item;
  } catch (err) {
    // A refused or failed lookup is not cached: the next video asks again.
    log("info", "picture-in-picture: lookup failed", {
      key: e.key,
      error: errorMessage(err),
    });
    return undefined;
  }
  if (!item) return undefined;
  await fs.mkdir(cache, { recursive: true });
  // The dictionary's own Commons file wins over the item's P18 (a TV range has none; a service's is its logo).
  const photoName = e.photoFile ?? item.photo;
  const fromItem = !e.photoFile;
  if (roles.includes("photo") && photoName) {
    await sleep(pause);
    const meta = await commonsFile(photoName, fetchFn, 900).catch(
      () => undefined,
    );
    if (!meta) passing = true;
    const ok = meta
      ? photoAllowed(meta)
      : ({ ok: false, why: "no file facts" } as const);
    const video = /\.(webm|ogv|ogg|mp4)$/i.test(photoName);
    // A video file is shown as Commons' own still at the dictionary's second (never the whole video).
    const url = meta ? (video ? seekStill(meta.url, e.photoSeek ?? 0) : meta.url) : "";
    if (meta && ok.ok && (!video || url)) {
      const ext = !video && /\.png$/i.test(meta.url.split("?")[0]!) ? ".png" : ".jpg";
      const file = `${e.key}_photo${ext}`;
      if (await save(url, path.join(cache, file), fetchFn, 4000)) {
        const pr = await probe(path.join(cache, file));
        if (pr && Math.min(pr.w, pr.h) >= 200) {
          const author = shortAuthor(meta.artist);
          pictures.push({
            file,
            label: e.label,
            role: "photo",
            aspect: pr.w / pr.h,
            ...(pr.alpha ? { cutout: true } : {}),
            ...(needsCredit(meta.license)
              ? { credit: `${video ? "Video still" : "Photo"}: ${author}, ${meta.license}` }
              : {}),
            author,
            provenance: fromItem
              ? `${e.label}'s own Wikidata photo (${item.qid}, P18): Wikimedia Commons ${meta.title} by ${meta.artist}, ${meta.license}`
              : `${video ? `Still at ${e.photoSeek ?? 0} s of` : "Photo of"} ${e.label} on Wikimedia Commons: ${meta.title} by ${meta.artist}, ${meta.license}`,
            sourceUrl: url,
            license: meta.license,
            pageUrl: meta.pageUrl,
          });
        } else refused.push("photo: could not read the picture");
      } else {
        refused.push("photo: download failed");
        passing = true;
      }
    } else refused.push(`photo: ${ok.ok ? "?" : ok.why}`);
  }
  const logoName = e.logoFile ?? logoItem?.logo;
  if (roles.includes("logo") && e.logoArticle && !e.logoFile && !logoItem) passing = true;
  if (roles.includes("logo") && logoName) {
    await sleep(pause);
    const meta = await commonsFile(logoName, fetchFn, 600).catch(
      () => undefined,
    );
    if (!meta) passing = true;
    const ok = meta
      ? logoAllowed(meta)
      : ({ ok: false, why: "no file facts" } as const);
    if (meta && ok.ok) {
      const file = `${e.key}_logo.png`;
      if (await save(meta.url, path.join(cache, file), fetchFn, 500))
        pictures.push({
          file,
          label: e.label,
          role: "logo",
          logo: true,
          aspect:
            meta.thumbWidth && meta.thumbHeight
              ? meta.thumbWidth / meta.thumbHeight
              : undefined,
          author: shortAuthor(meta.artist),
          provenance: e.logoFile
            ? `${e.label}'s logo on Wikimedia Commons: ${meta.title}, ${meta.license}`
            : `${e.logoArticle ? `${e.label}'s maker's` : `${e.label}'s`} logo as Wikidata files it (${logoItem?.qid}, P154): Wikimedia Commons ${meta.title}, ${meta.license}`,
          sourceUrl: meta.url,
          license: meta.license,
          pageUrl: meta.pageUrl,
        });
      else {
        refused.push("logo: download failed");
        passing = true;
      }
    } else refused.push(`logo: ${ok.ok ? "?" : ok.why}`);
  }
  if (roles.includes("box") && e.games?.length && !(deps.igdb?.clientId && deps.igdb.secret)) passing = true;
  if (
    roles.includes("box") &&
    e.games?.length &&
    deps.igdb?.clientId &&
    deps.igdb.secret
  ) {
    for (const [title, year] of e.games) {
      const g = await findIgdbGame(deps.igdb, title, year, fetchFn).catch(
        () => {
          passing = true;
          return undefined;
        },
      );
      if (!g?.cover) continue;
      const url = `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${g.cover}.jpg`;
      const file = `${e.key}_box.jpg`;
      if (!(await save(url, path.join(cache, file), fetchFn, 4000))) {
        passing = true;
        continue;
      }
      const pr = await probe(path.join(cache, file));
      pictures.push({
        file,
        label: g.name,
        role: "box",
        aspect: pr ? pr.w / pr.h : 0.75,
        provenance: `IGDB cover for "${g.name}"${g.year ? ` (${g.year})` : ""}, publisher material via igdb.com`,
        sourceUrl: url,
      });
      break;
    }
    // IGDB answers an error with an empty list, so "no cover" may pass: never cached.
    if (!pictures.some((p) => p.role === "box")) {
      refused.push("box: no IGDB cover found");
      passing = true;
    }
  }
  // In the order the class shows them (a service: its logo, then a TV running it).
  pictures.sort((a, b) => roles.indexOf(a.role ?? "photo") - roles.indexOf(b.role ?? "photo"));
  const group: CachedGroup = {
    at: new Date().toISOString(),
    key: e.key,
    label: e.label,
    pictures,
    ...(refused.length ? { refused } : {}),
  };
  if (!passing) {
    // Written whole or not at all (a half-written file would read as no cache, never as a wrong one).
    const tmp = `${metaFile}.${process.pid}.tmp`;
    await fs
      .writeFile(tmp, JSON.stringify(group, null, 1))
      .then(() => fs.rename(tmp, metaFile))
      .catch(() => fs.rm(tmp, { force: true }).catch(() => undefined));
  }
  return group;
}

/** The local model's names that Wikidata describes as hardware, an engine, a storefront or a studio, as entities. */
async function localEntities(
  spoken: string,
  deps: PipDeps,
): Promise<PipEntity[]> {
  if (!deps.localNames) return [];
  const names = localCandidates(
    await deps.localNames(spoken).catch(() => []),
    spoken,
  );
  const fetchFn = deps.fetchFn ?? fetch;
  const lookup =
    deps.lookup ??
    (async (name: string) => {
      const it = await itemOf(name, fetchFn).catch(() => undefined);
      return it
        ? { title: it.title, qid: it.qid, description: it.description }
        : undefined;
    });
  const out: PipEntity[] = [];
  for (const n of names) {
    await sleep(deps.pauseMs ?? 400);
    const it = await lookup(n);
    const cls = it ? classOfDescription(it.description) : undefined;
    if (!it || !cls) continue;
    out.push({
      key: `wd_${it.qid.toLowerCase()}`,
      cls,
      label: it.title.replace(/\s*\([^)]*\)\s*$/, ""),
      names: [n],
      article: it.title,
    });
  }
  return out;
}

/**
 * Every picture-in-picture group a long video can use (network, never throws): the dictionary's names said in the
 * narration, then the local model's, each with what was found. Pictures are copied into the episode's assets.
 */
export async function findPip(
  input: { dir: string; spoken: string },
  deps: PipDeps = {},
): Promise<MentionAsset[]> {
  const out: MentionAsset[] = [];
  const cache = path.join(
    deps.cacheDir ?? path.join(input.dir, "pipcache"),
    "pip",
  );
  let entities = pipEntitiesSaid(input.spoken).slice(0, 20);
  try {
    entities = [...entities, ...(await localEntities(input.spoken, deps))];
  } catch (err) {
    log("info", "picture-in-picture: local names skipped", {
      error: errorMessage(err),
    });
  }
  for (const e of entities) {
    try {
      const g = await groupFor(e, cache, deps);
      if (!g?.pictures.length) continue;
      // The hardware itself carries the group: a console with no photo shows its logo and box art, never a box alone.
      if (
        PIP_ROLES[e.cls].includes("photo") &&
        !g.pictures.some((p) => p.role !== "box")
      )
        continue;
      await fs.mkdir(path.join(input.dir, "assets"), { recursive: true });
      const pictures: MentionPictureFile[] = [];
      for (const p of g.pictures) {
        // Forward slashes on every machine: the render serves the episode folder by URL.
        const file = path.posix.join("assets", `pip_${p.file}`);
        await fs.copyFile(path.join(cache, p.file), path.join(input.dir, file));
        pictures.push({ ...p, file });
      }
      const strictStart = e.names.filter((n) => EVERYDAY_NAMES.has(n));
      out.push({
        kind: "hardware",
        key: `hardware:${e.key}`,
        aliases: e.names,
        label: e.label,
        pictures,
        ...(strictStart.length ? { strictStart } : {}),
        ...(e.cls === "engine" ? { versioned: true } : {}),
      });
    } catch (err) {
      log("warn", "picture-in-picture: an entity failed", {
        key: e.key,
        error: errorMessage(err),
      });
    }
  }
  return out;
}
