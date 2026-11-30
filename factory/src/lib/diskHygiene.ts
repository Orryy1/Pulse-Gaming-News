// Automated safe disk hygiene for the Mac factory.
// Prevents background indexing (scene index, vod index) from stalling when free space
// dips below minFreeGb (40 GB) by pruning strictly safe, non-destructive artifacts:
//  - stale temporary files under data/tmp older than 48h
//  - old encrypted backup archives beyond the newest N (default 10)
//  - rotated factory logs older than 30 days
// Never touches live DB, .env, active episodes, liveclips buffer, or public/music/es.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "./util.ts";

export interface DiskHygieneReport {
  checkedAt: string;
  freeGbBefore: number | null;
  freeGbAfter: number | null;
  thresholdGb: number;
  triggered: boolean;
  bytesReclaimed: number;
  removedCount: number;
  details: {
    tmpRemoved: number;
    backupsRemoved: number;
    logsRemoved: number;
  };
}

async function freeGbOf(dir: string): Promise<number | null> {
  try {
    const st = await fs.statfs(dir);
    const bytes = Number(st.bavail) * Number(st.bsize);
    return Math.round((bytes / 1e9) * 10) / 10;
  } catch {
    return null;
  }
}

async function entryBytes(p: string): Promise<number> {
  try {
    const st = await fs.lstat(p);
    if (!st.isDirectory()) return st.size;
    const items = await fs.readdir(p);
    let total = 0;
    for (const item of items) {
      total += await entryBytes(path.join(p, item));
    }
    return total;
  } catch {
    return 0;
  }
}

/**
 * Runs a bounded, safe disk hygiene pass when free space falls below triggerGb.
 * Set `force: true` to run regardless of free disk (useful for tests or manual sweeps).
 */
export async function runDiskHygiene(opts: {
  dataDir: string;
  backupsDir?: string;
  triggerBelowGb?: number;
  keepBackups?: number;
  tmpMaxAgeHours?: number;
  logMaxAgeDays?: number;
  force?: boolean;
  now?: Date;
}): Promise<DiskHygieneReport> {
  const now = opts.now ?? new Date();
  const thresholdGb = opts.triggerBelowGb ?? 50;
  const keepBackups = Math.max(5, opts.keepBackups ?? 10);
  const tmpMaxAgeMs = (opts.tmpMaxAgeHours ?? 48) * 3_600_000;
  const logMaxAgeMs = (opts.logMaxAgeDays ?? 30) * 86_400_000;
  const freeGbBefore = await freeGbOf(opts.dataDir);
  const triggered =
    Boolean(opts.force) || (freeGbBefore !== null && freeGbBefore < thresholdGb);

  const report: DiskHygieneReport = {
    checkedAt: now.toISOString(),
    freeGbBefore,
    freeGbAfter: freeGbBefore,
    thresholdGb,
    triggered,
    bytesReclaimed: 0,
    removedCount: 0,
    details: { tmpRemoved: 0, backupsRemoved: 0, logsRemoved: 0 },
  };
  if (!triggered) return report;

  // 1. Prune stale entries in data/tmp older than tmpMaxAgeHours
  const tmpRoot = path.join(opts.dataDir, "tmp");
  const tmpEntries = await fs.readdir(tmpRoot).catch(() => [] as string[]);
  for (const name of tmpEntries) {
    const full = path.join(tmpRoot, name);
    const st = await fs.stat(full).catch(() => null);
    if (!st || now.getTime() - st.mtimeMs < tmpMaxAgeMs) continue;
    const sz = await entryBytes(full);
    await fs.rm(full, { recursive: true, force: true }).catch(() => undefined);
    report.bytesReclaimed += sz;
    report.removedCount++;
    report.details.tmpRemoved++;
  }

  // 2. Keep newest `keepBackups` encrypted archives in backupsDir
  const backupsDir =
    opts.backupsDir ?? path.resolve(opts.dataDir, "..", "..", "backups");
  const backupNames = (await fs.readdir(backupsDir).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".tar.enc"));
  if (backupNames.length > keepBackups) {
    const withTime = await Promise.all(
      backupNames.map(async (name) => {
        const full = path.join(backupsDir, name);
        const st = await fs.stat(full).catch(() => null);
        return { name, full, mtimeMs: st?.mtimeMs ?? 0, size: st?.size ?? 0 };
      }),
    );
    withTime.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const old of withTime.slice(keepBackups)) {
      await fs.rm(old.full, { force: true }).catch(() => undefined);
      report.bytesReclaimed += old.size;
      report.removedCount++;
      report.details.backupsRemoved++;
    }
  }

  // 3. Prune rotated factory-YYYY-MM-DD.log files older than logMaxAgeDays
  const logsDir = path.join(opts.dataDir, "logs");
  const logNames = await fs.readdir(logsDir).catch(() => [] as string[]);
  for (const name of logNames) {
    if (!/^factory-\d{4}-\d{2}-\d{2}\.log$/.test(name)) continue;
    const full = path.join(logsDir, name);
    const st = await fs.stat(full).catch(() => null);
    if (!st || now.getTime() - st.mtimeMs < logMaxAgeMs) continue;
    await fs.rm(full, { force: true }).catch(() => undefined);
    report.bytesReclaimed += st.size;
    report.removedCount++;
    report.details.logsRemoved++;
  }

  report.freeGbAfter = await freeGbOf(opts.dataDir);
  if (report.removedCount > 0) {
    log("info", "disk hygiene reclaimed space", {
      removedCount: report.removedCount,
      reclaimedMb: Math.round((report.bytesReclaimed / 1e6) * 10) / 10,
      freeGbBefore: report.freeGbBefore,
      freeGbAfter: report.freeGbAfter,
      details: report.details,
    });
  }
  return report;
}
