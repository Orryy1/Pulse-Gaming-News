// Auto-Pipe from live HUD moments (data/liveclips + data/streamasks/tested.json) into
// ready-to-produce "Tested Live" myth-busting briefs. Turns Martin's own Twitch/YouTube
// live gameplay (e.g., GTA 6 Vice City stream HUD detections) into a signature series
// no faceless AI news channel can replicate.

import fs from "node:fs/promises";
import path from "node:path";
import { log } from "../lib/util.ts";
import {
  buildTestedLiveBrief,
  type HudMeasurement,
  type TestedLiveBrief,
} from "./testedLive.ts";

export interface TestedLiveQueueSnapshot {
  updatedAt: string;
  count: number;
  briefs: TestedLiveBrief[];
}

interface StoredTestedAsk {
  id: string;
  question: string;
  claim?: string;
  game: string;
  verdict?: {
    result?: string;
    confidence?: number;
    vodId?: string;
    at?: number;
    reason?: string;
  };
}

interface StoredLiveState {
  streams?: Record<
    string,
    {
      startedAt?: string;
      vod?: string;
      taken?: Array<[number, number]>;
    }
  >;
}

export const testedLiveQueuePath = (dataDir: string) =>
  path.join(dataDir, "tested-live-queue.json");

export async function readTestedLiveQueue(
  dataDir: string,
): Promise<TestedLiveQueueSnapshot> {
  try {
    return JSON.parse(
      await fs.readFile(testedLiveQueuePath(dataDir), "utf8"),
    ) as TestedLiveQueueSnapshot;
  } catch {
    return { updatedAt: "", count: 0, briefs: [] };
  }
}

/**
 * Scans verified stream-ask verdicts (data/streamasks/tested.json) and live stream HUD clips
 * (data/liveclips/state.json) to emit ready-to-produce "Tested Live" myth-busting briefs.
 */
export async function runTestedLivePipeJob(opts: {
  dataDir: string;
  now?: Date;
}): Promise<TestedLiveQueueSnapshot> {
  const now = opts.now ?? new Date();
  const briefs: TestedLiveBrief[] = [];

  // 1. Verified stream-ask verdicts (proved or disproved on Martin's own streams)
  const testedPath = path.join(opts.dataDir, "streamasks", "tested.json");
  let testedAsks: StoredTestedAsk[] = [];
  try {
    const raw = JSON.parse(await fs.readFile(testedPath, "utf8")) as unknown;
    testedAsks = Array.isArray(raw)
      ? (raw as StoredTestedAsk[])
      : Array.isArray((raw as { items?: unknown }).items)
        ? (raw as { items: StoredTestedAsk[] }).items
        : [];
  } catch {
    testedAsks = [];
  }

  for (const ask of testedAsks.slice(-20)) {
    const v = ask.verdict;
    if (!v || (v.result !== "proved" && v.result !== "disproved")) continue;
    const atSec = Math.max(0, Number(v.at ?? 0));
    const conf = Math.min(1, Math.max(0.7, Number(v.confidence ?? 0.85)));
    const measurements: HudMeasurement[] = [
      {
        vodSeconds: atSec,
        metric: "Live verdict",
        value: v.result === "proved" ? "CONFIRMED" : "BUSTED",
        confidence: conf,
      },
      {
        vodSeconds: atSec + 15,
        metric: "Observed proof",
        value: (v.reason ?? "Verified live on stream").slice(0, 80),
        confidence: conf,
      },
    ];
    const brief = buildTestedLiveBrief({
      game: ask.game || "GTA 6",
      question: ask.question || ask.claim || "Can this myth happen live?",
      vodId: v.vodId || ask.id,
      clipStartSeconds: Math.max(0, atSec - 10),
      clipEndSeconds: atSec + 25,
      verdict: v.result === "proved" ? "CONFIRMED" : "BUSTED",
      measurements,
    });
    if (brief.valid) {
      briefs.push(brief);
    }
  }

  // 2. Active/recent live stream HUD clip windows from liveclips/state.json
  const liveStatePath = path.join(opts.dataDir, "liveclips", "state.json");
  try {
    const state = JSON.parse(
      await fs.readFile(liveStatePath, "utf8"),
    ) as StoredLiveState;
    for (const [streamId, info] of Object.entries(state.streams ?? {})) {
      const taken = info.taken ?? [];
      if (taken.length < 1) continue;
      const firstStart = Math.max(0, taken[0]![0]);
      const lastEnd = Math.max(firstStart + 25, taken[taken.length - 1]![1]);
      const measurements: HudMeasurement[] = taken.slice(0, 6).map(([startSec], i) => ({
        vodSeconds: startSec,
        metric: `Live HUD peak #${i + 1}`,
        value: `${Math.round(startSec)}s`,
        confidence: 0.88,
      }));
      const brief = buildTestedLiveBrief({
        game: "GTA 6",
        question: `What really happens during GTA 6 live HUD stress test (${taken.length} moments)?`,
        vodId: info.vod || `twitch_${streamId}`,
        clipStartSeconds: firstStart,
        clipEndSeconds: Math.min(firstStart + 180, lastEnd),
        verdict: "CONFIRMED",
        measurements,
      });
      if (brief.valid) {
        briefs.push(brief);
      }
    }
  } catch {
    /* no live state yet */
  }

  // Deduplicate by VOD + openingHook
  const seen = new Set<string>();
  const unique = briefs.filter((b) => {
    const key = `${b.clipSpan.vodId}|${b.openingHook}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const snapshot: TestedLiveQueueSnapshot = {
    updatedAt: now.toISOString(),
    count: unique.length,
    briefs: unique.slice(0, 20),
  };

  await fs.mkdir(opts.dataDir, { recursive: true });
  const out = testedLiveQueuePath(opts.dataDir);
  await fs.writeFile(`${out}.tmp`, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(`${out}.tmp`, out);

  log("info", "tested live queue refreshed", { count: snapshot.count });
  return snapshot;
}
