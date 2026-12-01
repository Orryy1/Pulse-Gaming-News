// Autonomous Weekly Mega-Compilation Assembly Scheduler.
// Checks MegaCompilationSnapshot (built every 12h), finds the highest-impact franchise
// whose local published episode MP4s are on disk and not yet compiled this week, and
// renders a broadcast-mastered 1080p -14 LUFS compilation MP4 + metadata bundle into
// data/compilations/ automatically with a clean Discord summary.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import { readMegaCompilations } from "./megaCompilation.ts";
import {
  compilationSlug,
  renderMegaCompilation,
  type CompilationRenderResult,
} from "./megaCompilationRender.ts";

export interface WeeklyCompilationLedger {
  updatedAt: string;
  rendered: Record<string, CompilationRenderResult>;
}

async function readLedger(dataDir: string): Promise<WeeklyCompilationLedger> {
  const file = path.join(dataDir, "compilations", "ledger.json");
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as WeeklyCompilationLedger;
  } catch {
    return { updatedAt: new Date(0).toISOString(), rendered: {} };
  }
}

async function writeLedger(dataDir: string, ledger: WeeklyCompilationLedger): Promise<void> {
  const file = path.join(dataDir, "compilations", "ledger.json");
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(ledger, null, 2), "utf8");
}

export async function runWeeklyMegaCompilationJob(opts: {
  dataDir: string;
  episodeDir: (episodeId: string) => string;
  enabled?: boolean;
  notify?: (content: string) => Promise<void>;
  runFfmpeg?: (bin: string, args: string[]) => Promise<void>;
}): Promise<{ rendered: CompilationRenderResult | null; reason: string }> {
  if (opts.enabled === false) {
    return { rendered: null, reason: "disabled" };
  }
  const snap = await readMegaCompilations(opts.dataDir);
  if (!snap.candidates.length) {
    return { rendered: null, reason: "no_blueprints" };
  }
  const ledger = await readLedger(opts.dataDir);
  const weekPrefix = new Date().toISOString().slice(0, 7); // YYYY-MM dedupe per franchise/month

  for (const bp of snap.candidates) {
    const key = `${bp.franchise.toLowerCase()}::${weekPrefix}`;
    if (ledger.rendered[key]) continue;

    const resolveVideoPath = async (episodeId: string): Promise<string | null> => {
      const dir = opts.episodeDir(episodeId);
      for (const name of ["video.mp4", "final.mp4", "out.mp4"]) {
        const p = path.join(dir, name);
        try {
          const st = await fs.stat(p);
          if (st.size > 10_000) return p;
        } catch {
          // continue
        }
      }
      return null;
    };

    let available = 0;
    for (const ch of bp.chapters) {
      if (await resolveVideoPath(ch.episodeId)) available++;
    }
    if (available < 3) continue;

    const result = await renderMegaCompilation({
      blueprint: bp,
      resolveVideoPath,
      outDir: path.join(opts.dataDir, "compilations"),
      runFfmpeg: opts.runFfmpeg,
    });
    ledger.rendered[key] = result;
    ledger.updatedAt = new Date().toISOString();
    await writeLedger(opts.dataDir, ledger);

    log("info", "weekly YPP mega-compilation assembled", {
      franchise: result.franchise,
      slug: result.slug,
      chaptersUsed: result.chaptersUsed,
      estimatedMinutes: result.estimatedMinutes,
    });
    if (opts.notify) {
      await opts.notify(
        `🎬 **Weekly YPP Mega-Compilation Ready:** ${bp.suggestedTitle} (${result.chaptersUsed} chapters, ~${result.estimatedMinutes} min, est. ${bp.estimatedYppHoursPer1kViews} YPP hrs / 1k views) -> \`${result.slug}\``,
      );
    }
    return { rendered: result, reason: "rendered" };
  }
  return { rendered: null, reason: "all_candidates_compiled_or_insufficient_local_files" };
}
