import type { StoryCluster } from "./cluster.ts";

/**
 * The weekly recap Short's brief, built on the press alone (pure). Trend leads (TREND_FEED,
 * src/discovery/trendfeed.ts) ride along in a cluster's items and sources, but they are not sources:
 * on 4 Dec 2026 a lead's YouTube upload reached the brief and the writer credited it to GameSpot and
 * Kinda Funny Games, so the recap failed its fact check twice and the 20:00 slot went empty.
 */
export interface RecapRow {
  headline: string;
  has_official: boolean;
  cluster_json: StoryCluster;
  first_seen: string;
}

/** The press items of a stored cluster (leads dropped). */
export function pressItems(c: StoryCluster | undefined): StoryCluster["items"] {
  return (c?.items ?? []).filter((i) => i.sourceKind !== "lead");
}

/** A story counts for the recap only when the press alone corroborates it: official, or two outlets. */
export function recapEligible(r: RecapRow): boolean {
  if (r.cluster_json?.rumourSignals) return false;
  const press = pressItems(r.cluster_json);
  if (press.some((i) => i.sourceKind === "official")) return true;
  return new Set(press.map((i) => i.source)).size >= 2;
}

/** One brief line: press outlets only, a press summary only. */
export function recapBriefLine(r: RecapRow): string {
  const press = pressItems(r.cluster_json);
  const outlets = [...new Set(press.map((i) => i.source))];
  const official = press.some((i) => i.sourceKind === "official");
  const lead = press.find((i) => i.sourceKind === "official") ?? press[0];
  return `- ${r.headline} | reported by ${outlets.slice(0, 3).join(", ") || "outlets"}${official ? " (official)" : ""} | first seen ${new Date(r.first_seen).toISOString().slice(0, 10)} | ${(lead?.summary ?? "").slice(0, 220)}`;
}
