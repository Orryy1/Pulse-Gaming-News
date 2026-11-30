// Autonomous Outlier Topic Scanner job: periodically scans observed YouTube gaming
// videos for >=5x channel-median breakouts and persists ranked OutlierLead[] to
// <dataDir>/outliers/latest.json so Why and Long-form pickers can surf viral waves.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import {
  scanViralOutliers,
  type ObservedVideo,
  type OutlierLead,
  type OutlierScanPolicy,
} from "./outliers.ts";

export interface OutlierSnapshot {
  updatedAt: string;
  scanned: number;
  leads: OutlierLead[];
}

export const outliersFile = (dataDir: string): string =>
  path.join(dataDir, "outliers", "latest.json");

/** Reads the most recent persisted outlier scan snapshot, or an empty default. */
export async function readOutlierSnapshot(
  dataDir: string,
): Promise<OutlierSnapshot> {
  try {
    const raw = await fs.readFile(outliersFile(dataDir), "utf8");
    const parsed = JSON.parse(raw) as OutlierSnapshot;
    if (Array.isArray(parsed?.leads)) return parsed;
  } catch {
    // no scan written yet
  }
  return { updatedAt: "", scanned: 0, leads: [] };
}

/**
 * Runs one outlier scan pass over `fetchVideos()`, deduplicating against `excludeTitles`,
 * and atomically writes <dataDir>/outliers/latest.json.
 */
export async function runOutlierScanJob(opts: {
  dataDir: string;
  fetchVideos: () => Promise<ObservedVideo[]>;
  excludeTitles?: () => Promise<string[]>;
  policy?: OutlierScanPolicy;
  now?: Date;
}): Promise<OutlierSnapshot> {
  const now = opts.now ?? new Date();
  const videos = await opts.fetchVideos();
  const excludeTitles = opts.excludeTitles ? await opts.excludeTitles() : [];
  const leads = scanViralOutliers(videos, now, {
    ...opts.policy,
    excludeTitles: [...(opts.policy?.excludeTitles ?? []), ...excludeTitles],
  });
  const snap: OutlierSnapshot = {
    updatedAt: now.toISOString(),
    scanned: videos.length,
    leads,
  };
  const file = outliersFile(opts.dataDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(snap, null, 2), "utf8");
  await fs.rename(tmp, file);
  log("info", "outlier topic scan complete", {
    scanned: videos.length,
    leads: leads.length,
    topScore: leads[0]?.breakoutScore ?? 0,
  });
  return snap;
}
