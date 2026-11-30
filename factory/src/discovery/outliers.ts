// Live-Velocity Outlier Topic Scanner ("Viral Wave Surfing").
// Detects gaming videos from small/mid channels achieving >= 5x their channel's
// median views within 48-72h — proving active YouTube Browse/Suggested demand
// before Pulse spends compute scripting a Why or Long-form video.

export interface ObservedVideo {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  channelSubscribers: number;
  channelMedianViews: number;
  views: number;
  publishedAt: string; // ISO timestamp
  durationSeconds?: number;
}

export interface OutlierLead {
  videoId: string;
  title: string;
  channelTitle: string;
  channelSubscribers: number;
  views: number;
  channelMedianViews: number;
  /** How many times above the channel's normal median views this video is performing. */
  outlierRatio: number;
  viewsPerHour: number;
  ageHours: number;
  matchedFandom?: string;
  /** Composite 0-100 viral wave score for feeding Why / Long-form topic pickers. */
  breakoutScore: number;
  reasons: string[];
}

export interface OutlierScanPolicy {
  /** Max channel size to qualify as a pure topic-driven outlier (default 150,000 subs). */
  maxSubscribers?: number;
  /** Minimum views/channelMedian ratio (default 5.0x). */
  minOutlierRatio?: number;
  /** Minimum absolute views so tiny 100->500 videos are ignored (default 15,000). */
  minViews?: number;
  /** Maximum video age in hours (default 72h). */
  maxAgeHours?: number;
  /** Already covered topic keywords to skip. */
  excludeTitles?: string[];
}

/** High-identity gaming fandoms proven 2.8x stronger in Pulse's 28-day analytics. */
export const STRONG_FANDOMS: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: "Grand Theft Auto", re: /\b(gta\s*(?:vi|6|v|5|iv|4|san andreas|vice city)?|grand theft auto|rockstar)\b/i },
  { name: "FromSoftware / Soulsborne", re: /\b(elden ring|dark souls|bloodborne|sekiro|fromsoftware|armored core)\b/i },
  { name: "Valve / Half-Life / Portal", re: /\b(half-?life|portal|counter-?strike|cs2|steam deck|valve|left 4 dead|team fortress)\b/i },
  { name: "Resident Evil", re: /\b(resident evil|capcom|silent hill)\b/i },
  { name: "The Legend of Zelda", re: /\b(zelda|ocarina|tears of the kingdom|breath of the wild|nintendo|mario|metroid)\b/i },
  { name: "CDPR / Cyberpunk / Witcher", re: /\b(cyberpunk|witcher|cdpr|cd projekt)\b/i },
  { name: "Hollow Knight / Indie Titans", re: /\b(silksong|hollow knight|balatro|stardew|hades|terraria|minecraft)\b/i },
  { name: "Bethesda / Elder Scrolls / Fallout", re: /\b(skyrim|elder scrolls|fallout|starfield|bethesda)\b/i },
  { name: "Metal Gear / Kojima", re: /\b(metal gear|death stranding|kojima|konami)\b/i },
  { name: "Halo / PlayStation / Xbox", re: /\b(halo|god of war|last of us|bloodborne|playstation|ps5|ps6|xbox|switch 2)\b/i },
];

const CONFLICT_RE = /\b(shutdown|shut down|layoffs?|cancelled|canceled|delay(?:ed)?|controversy|boycott|petition|price|worst|broke|broken|secret|myth|busted|lied|killed|died|saved|ruined|impossible|100%|world record)\b/i;

function tokenOverlap(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    );
  const sa = tok(a);
  const sb = tok(b);
  if (!sa.size || !sb.size) return 0;
  let hits = 0;
  for (const w of sa) if (sb.has(w)) hits++;
  return hits / Math.min(sa.size, sb.size);
}

/**
 * Pure outlier scorer and ranker: filters observed gaming uploads down to proven
 * high-velocity viral waves with strong breakout potential for Pulse Gaming.
 */
export function scanViralOutliers(
  videos: ObservedVideo[],
  now: Date,
  policy: OutlierScanPolicy = {},
): OutlierLead[] {
  const maxSubs = policy.maxSubscribers ?? 150_000;
  const minRatio = policy.minOutlierRatio ?? 5.0;
  const minViews = policy.minViews ?? 15_000;
  const maxAgeHours = policy.maxAgeHours ?? 72;
  const excluded = policy.excludeTitles ?? [];

  const leads: OutlierLead[] = [];

  for (const v of videos) {
    if (v.channelSubscribers > maxSubs) continue;
    if (v.views < minViews) continue;
    const median = Math.max(1, v.channelMedianViews);
    const ratio = v.views / median;
    if (ratio < minRatio) continue;

    const pubMs = Date.parse(v.publishedAt);
    if (!Number.isFinite(pubMs)) continue;
    const ageHours = Math.max(0.25, (now.getTime() - pubMs) / 3_600_000);
    if (ageHours > maxAgeHours) continue;

    if (excluded.some((ex) => tokenOverlap(ex, v.title) >= 0.6)) continue;

    const viewsPerHour = v.views / ageHours;
    const fandom = STRONG_FANDOMS.find((f) => f.re.test(v.title));
    const hasConflict = CONFLICT_RE.test(v.title);

    // Composite 0-100 breakout score:
    //  - Outlier multiplier (0-40): log2(ratio) scaled so 5x~23, 10x~33, 20x+~40
    //  - Velocity (0-30): log10(viewsPerHour) scaled so 500/h~20, 3000/h~30
    //  - Strong fandom bonus (+18)
    //  - Conflict/stakes angle (+12)
    const ratioPts = Math.min(40, Math.round(Math.log2(ratio) * 9.5));
    const velPts = Math.min(30, Math.max(0, Math.round((Math.log10(Math.max(10, viewsPerHour)) - 1.5) * 15)));
    const fandomPts = fandom ? 18 : 0;
    const conflictPts = hasConflict ? 12 : 0;
    const breakoutScore = Math.min(100, ratioPts + velPts + fandomPts + conflictPts);

    const reasons: string[] = [
      `${ratio.toFixed(1)}x channel median (${v.views.toLocaleString("en-GB")} views in ${ageHours.toFixed(1)}h)`,
      `${Math.round(viewsPerHour).toLocaleString("en-GB")} views/hr velocity`,
    ];
    if (fandom) reasons.push(`strong fandom: ${fandom.name}`);
    if (hasConflict) reasons.push("high-conflict/stakes hook");

    leads.push({
      videoId: v.videoId,
      title: v.title,
      channelTitle: v.channelTitle,
      channelSubscribers: v.channelSubscribers,
      views: v.views,
      channelMedianViews: v.channelMedianViews,
      outlierRatio: Math.round(ratio * 10) / 10,
      viewsPerHour: Math.round(viewsPerHour),
      ageHours: Math.round(ageHours * 10) / 10,
      matchedFandom: fandom?.name,
      breakoutScore,
      reasons,
    });
  }

  // Deduplicate near-identical viral topics (keep highest breakoutScore)
  leads.sort((a, b) => b.breakoutScore - a.breakoutScore || b.viewsPerHour - a.viewsPerHour);
  const deduped: OutlierLead[] = [];
  for (const lead of leads) {
    if (deduped.some((kept) => tokenOverlap(kept.title, lead.title) >= 0.6)) continue;
    deduped.push(lead);
  }
  return deduped;
}
