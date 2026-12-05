import type { StoryCluster } from "./cluster.ts";
import { RUMOUR_RE } from "./cluster.ts";

/**
 * Weekly writers' briefs built on the press alone (pure). Trend leads (TREND_FEED,
 * src/discovery/trendfeed.ts) ride along in a cluster's items and sources, but they are not sources:
 * on 4 Dec 2026 a lead's YouTube upload reached the weekly recap's brief and the writer credited it to
 * GameSpot and Kinda Funny Games, so the recap failed its fact check twice and the 20:00 slot went empty.
 */
export interface RecapRow {
  headline: string;
  has_official: boolean;
  cluster_json: StoryCluster;
  first_seen: string;
}

type Kinded = { sourceKind?: string; source?: string; summary?: string; title?: string };

/** The press items of a stored cluster (leads dropped; an item without a kind counts as press). */
export function pressItems<T extends Kinded>(items: readonly T[] | null | undefined): T[] {
  return (items ?? []).filter((i) => i.sourceKind !== "lead");
}

/** The press outlets' names, each once, in order. */
export function pressSources(items: readonly Kinded[] | null | undefined): string[] {
  return [...new Set(pressItems(items).map((i) => i.source ?? "").filter(Boolean))];
}

/** Rumour words in the press alone: a creator's "LEAKED" video title never marks a press story a rumour. */
export function pressRumour(items: readonly Kinded[] | null | undefined): boolean {
  const press = pressItems(items);
  return RUMOUR_RE.test(press.map((i) => `${i.title ?? ""} ${(i.summary ?? "").slice(0, 300)}`).join(" "));
}

/**
 * A stored story's rumour flag: kept as stored unless a trend lead sits in the cluster (clusters stored before
 * 5 Dec 2026 took the flag from every item, the lead's video title included), then read from the press alone.
 */
export function storyRumour(c: { items?: readonly Kinded[] | null; rumourSignals?: boolean } | null | undefined): boolean {
  const items = c?.items ?? [];
  if (!items.some((i) => i.sourceKind === "lead")) return !!c?.rumourSignals;
  return pressRumour(items);
}

/** Official once is official: the stored column keeps it when the post has rolled out of its feed. */
const isOfficial = (r: RecapRow): boolean =>
  r.has_official || pressItems(r.cluster_json?.items).some((i) => i.sourceKind === "official");

/** A story counts for the recap only when the press alone corroborates it: official, or two outlets. */
export function recapEligible(r: RecapRow): boolean {
  const items = r.cluster_json?.items;
  if (!pressItems(items).length || storyRumour(r.cluster_json)) return false;
  return isOfficial(r) || pressSources(items).length >= 2;
}

/** One brief line: press outlets only, a press summary only. */
export function recapBriefLine(r: RecapRow): string {
  const press = pressItems(r.cluster_json?.items);
  const outlets = pressSources(press);
  const lead = press.find((i) => i.sourceKind === "official") ?? press[0];
  return `- ${r.headline} | reported by ${outlets.slice(0, 3).join(", ") || "outlets"}${isOfficial(r) ? " (official)" : ""} | first seen ${new Date(r.first_seen).toISOString().slice(0, 10)} | ${(lead?.summary ?? "").slice(0, 220)}`;
}
