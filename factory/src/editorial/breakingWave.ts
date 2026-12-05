// Wave 15b: Zero-Latency Breaking-Wave Tsunami Detector.
// Spots mega-franchise announcements (GTA VI, Witcher 4, Elder Scrolls, PlayStation/Xbox/Nintendo drops,
// viral controversies) within minutes and routes fast-track Short + Long + leonida-intel + Lodge lore triggers.

import fs from "node:fs/promises";
import path from "node:path";

export type TsunamiTier = "TSUNAMI" | "HIGH" | "NORMAL";

export interface BreakingStoryInput {
  id: string;
  headline: string;
  source: string;
  publishedAt: string;
  url?: string;
}

export interface BreakingWavePlan {
  id: string;
  headline: string;
  source: string;
  score: number;
  tier: TsunamiTier;
  matchedFranchises: string[];
  triggers: {
    pulseFastTrackShort: boolean;
    pulseDeepBreakdownLong: boolean;
    leonidaIntelCrossPost: boolean;
    lodgeLoreQueueBoost: string | null;
  };
  detectedAt: string;
}

const FRANCHISE_WEIGHTS: Array<{ name: string; pattern: RegExp; weight: number; lodgeUniverse?: string; leonida?: boolean }> = [
  { name: "GTA VI", pattern: /\b(gta\s*(vi|6)|grand theft auto\s*(vi|6)|rockstar games?|leonida|vice city)\b/i, weight: 46, leonida: true },
  { name: "The Witcher", pattern: /\b(witcher\s*4|the witcher|cd projekt|polaris)\b/i, weight: 36, lodgeUniverse: "The Witcher" },
  { name: "Elder Scrolls", pattern: /\b(elder scrolls\s*(vi|6)?|skyrim|tamriel|bethesda)\b/i, weight: 36, lodgeUniverse: "The Elder Scrolls" },
  { name: "Elden Ring", pattern: /\b(elden ring|fromsoftware|nightreign|shadow of the erdtree)\b/i, weight: 34, lodgeUniverse: "Elden Ring" },
  { name: "Fallout", pattern: /\b(fallout\s*(5|new vegas|season\s*\d)?|vault-tec)\b/i, weight: 32, lodgeUniverse: "Fallout" },
  { name: "Cyberpunk", pattern: /\b(cyberpunk\s*(2077|2|orion))\b/i, weight: 30, lodgeUniverse: "Cyberpunk 2077" },
  { name: "Half-Life", pattern: /\b(half-life\s*3|valve)\b/i, weight: 38 },
  { name: "Console Showcase", pattern: /\b(playstation showcase|state of play|xbox games showcase|nintendo direct|switch 2|ps6)\b/i, weight: 34 },
  { name: "Red Dead", pattern: /\b(red dead redemption\s*3?|rdr\s*2)\b/i, weight: 32, lodgeUniverse: "Red Dead Redemption" },
];

const BREAKING_SIGNAL_PATTERN =
  /\b(trailer\s*\d?|official(ly)?|reveal(ed)?|announc(ed|es)|release date|delay(ed)?|leaked?|gameplay|shadow\s*drop|surprise|confirmed|breaks?\s+record)\b/i;

const AUTHORITATIVE_SOURCE_PATTERN =
  /\b(rockstar|playstation|xbox|nintendo|bloomberg|ign|eurogamer|steam|valve|pc gamer|digital foundry|kotaku)\b/i;

/** Score a gaming story for breakout search-tsunami potential (0..100). */
export function scoreBreakingTsunami(story: BreakingStoryInput, nowMs = Date.now()): BreakingWavePlan {
  let score = 0;
  const matchedFranchises: string[] = [];
  let leonida = false;
  let lodgeUniverse: string | null = null;

  for (const fw of FRANCHISE_WEIGHTS) {
    if (fw.pattern.test(story.headline)) {
      score += fw.weight;
      matchedFranchises.push(fw.name);
      if (fw.leonida) leonida = true;
      if (fw.lodgeUniverse && !lodgeUniverse) lodgeUniverse = fw.lodgeUniverse;
    }
  }

  if (BREAKING_SIGNAL_PATTERN.test(story.headline)) score += 26;
  if (AUTHORITATIVE_SOURCE_PATTERN.test(story.source) || AUTHORITATIVE_SOURCE_PATTERN.test(story.headline)) {
    score += 14;
  }

  // Freshness boost: < 2 hours old gets full wave momentum bonus
  const pubMs = Date.parse(story.publishedAt);
  if (Number.isFinite(pubMs)) {
    const ageHours = Math.max(0, (nowMs - pubMs) / 3_600_000);
    if (ageHours <= 2) score += 18;
    else if (ageHours <= 6) score += 10;
    else if (ageHours > 36) score = Math.max(0, score - 25);
  }

  score = Math.min(100, Math.max(0, Math.round(score)));
  const tier: TsunamiTier = score >= 75 ? "TSUNAMI" : score >= 52 ? "HIGH" : "NORMAL";

  return {
    id: story.id,
    headline: story.headline,
    source: story.source,
    score,
    tier,
    matchedFranchises,
    triggers: {
      pulseFastTrackShort: tier === "TSUNAMI" || tier === "HIGH",
      pulseDeepBreakdownLong: tier === "TSUNAMI",
      leonidaIntelCrossPost: leonida && score >= 60,
      lodgeLoreQueueBoost: lodgeUniverse && score >= 58 ? lodgeUniverse : null,
    },
    detectedAt: new Date(nowMs).toISOString(),
  };
}

/** Rank a batch of stories and persist the latest actionable breaking-wave queue to dataDir. */
export async function saveBreakingWaveReport(
  dataDir: string,
  stories: BreakingStoryInput[],
  nowMs = Date.now(),
): Promise<{ reportPath: string; tsunamis: BreakingWavePlan[]; all: BreakingWavePlan[] }> {
  const ranked = stories
    .map((s) => scoreBreakingTsunami(s, nowMs))
    .sort((a, b) => b.score - a.score);
  const tsunamis = ranked.filter((p) => p.tier === "TSUNAMI" || p.tier === "HIGH");
  const reportPath = path.join(dataDir, "breaking-wave-latest.json");
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(
    reportPath,
    JSON.stringify(
      {
        generatedAt: new Date(nowMs).toISOString(),
        tsunamiCount: tsunamis.length,
        tsunamis: tsunamis.slice(0, 12),
      },
      null,
      2,
    ),
    "utf8",
  );
  return { reportPath, tsunamis, all: ranked };
}
