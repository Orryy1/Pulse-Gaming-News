// The production lookups behind LONG_FOOTAGE_PRECHECK (src/assets/footagecheck.ts), apart from Steam (the pipeline's
// own steamAppForEntry, so the precheck refuses the same "another release" pages the gather does). None of them makes
// a YouTube request: the stores' product data (cached, polite), the scene indexes' local copies and the YouTube
// library on disk (the PC's mirror too while its job runs), the owner's recordings, and archive.org's search and
// metadata (cached a week).

import fsp from "node:fs/promises";
import path from "node:path";
import type { Config } from "../config.ts";
import { indexNamesFor, loadSceneIndex, sceneIndexDir } from "../sceneindex/schema.ts";
import { isWholeCached, wholeSettings } from "../lib/ytwhole.ts";
import { writableDir } from "../voddir.ts";
import { libraryFiles, inboxFiles, vodFiles, recordingsOf } from "./library.ts";
import { FINDERS, sharedClient, storeOrder, type StoreId } from "./storetrailers.ts";
import { franchisePublisher } from "./officialTrailer.ts";
import { archiveCacheDir, findLongplays } from "./archivelongplay.ts";
import { findSteamApp, type SteamApp } from "./steam.ts";
import type { SupplyDeps, SupplyEntry } from "./footagecheck.ts";

/** The precheck's lookups: the supply probes, and a Steam lookup that throws when Steam refuses (not "no page"). */
export type FootageProbes = Omit<SupplyDeps, "steam" | "defaultCapSeconds"> & {
  findGame?: (term: string) => Promise<SteamApp | undefined>;
};

/** An owner's short recording (NVIDIA clip, inbox cut) counts as this many seconds; a whole stream as more. */
const OWN_CLIP_SECONDS = 60;
const OWN_VOD_SECONDS = 600;
/** The store gather downloads at most this many trailers per store and in all (storeTrailersFor). */
const STORE_PER_STORE = 3;
const STORE_MAX = 4;

let archiveDirMemo: { key: string; dir: string; until?: number } | undefined;
/** How long the DATA_DIR fallback is kept before the drive is asked again (the other drive checks keep theirs as long). */
export const ARCHIVE_DRIVE_RECHECK_MS = 10 * 60_000;

/**
 * Where archive.org longplay windows and answers are kept. The external drive, once found writable, is remembered; the
 * DATA_DIR fallback only for ARCHIVE_DRIVE_RECHECK_MS, so a drive that was asleep or unmounted is asked again (final
 * review, 11 Dec), and the fallback is kept small (archiveCacheCapBytes).
 */
export function archiveDir(
  cfg: Pick<Config, "archiveLongplayDir" | "dataDir">,
  canWrite: (dir: string) => boolean = writableDir,
  now: number = Date.now(),
): string {
  const yt = wholeSettings().dir;
  const key = `${cfg.archiveLongplayDir}|${cfg.dataDir}|${yt}`;
  if (archiveDirMemo?.key === key && (archiveDirMemo.until === undefined || now < archiveDirMemo.until)) return archiveDirMemo.dir;
  // The drive check is a child process that can block for seconds on a sleeping volume: a fallback is kept 10 minutes
  // (with no drive set there is nothing to ask, so it is kept).
  const dir = archiveCacheDir({ dir: cfg.archiveLongplayDir, dataDir: cfg.dataDir, ytWholeDir: yt, canWrite });
  archiveDirMemo = isArchiveFallback(cfg, dir) && yt ? { key, dir, until: now + ARCHIVE_DRIVE_RECHECK_MS } : { key, dir };
  return dir;
}

/** The DATA_DIR fallback's own cap: the main disk is not the place for a big cache. */
export const ARCHIVE_FALLBACK_MAX_GB = 2;

/** True when `dir` is the DATA_DIR fallback, not a set ARCHIVE_LONGPLAY_DIR or the external drive (pure). */
export function isArchiveFallback(cfg: Pick<Config, "archiveLongplayDir" | "dataDir">, dir: string): boolean {
  return !cfg.archiveLongplayDir && path.resolve(dir) === path.resolve(cfg.dataDir, "archivelongplay");
}

/** The cache's size cap in bytes: ARCHIVE_LONGPLAY_MAX_GB, at most ARCHIVE_FALLBACK_MAX_GB on the fallback (pure). */
export function archiveCacheCapBytes(
  cfg: Pick<Config, "archiveLongplayDir" | "dataDir" | "archiveLongplayMaxGb">,
  dir: string,
): number {
  const gb = isArchiveFallback(cfg, dir) ? Math.min(cfg.archiveLongplayMaxGb, ARCHIVE_FALLBACK_MAX_GB) : cfg.archiveLongplayMaxGb;
  return gb * 1024 ** 3;
}

/** Seconds of whole local copies of a game's playthroughs and game movies: an unreleased proxy, or a library copy. */
export async function localSceneSeconds(dataDir: string, game: string): Promise<number> {
  let seconds = 0;
  for (const name of indexNamesFor(dataDir, game)) {
    const index = await loadSceneIndex(dataDir, name).catch(() => undefined);
    if (!index) continue;
    const proxy = index.proxy && !index.proxy.released ? path.join(sceneIndexDir(dataDir, name), index.proxy.file || "proxy.mp4") : "";
    const local = (proxy && (await fsp.stat(proxy).catch(() => undefined))?.size) || isWholeCached(index.source.videoId);
    if (local) seconds += Number(index.source.duration) || 0;
  }
  return seconds;
}

export function footageProbes(cfg: Config): FootageProbes {
  return {
    findGame: (term) => findSteamApp(term, { retrySeconds: cfg.steamLookupRetry, strict: true }),
    store: cfg.storeTrailers
      ? async (e: SupplyEntry) => {
          const http = sharedClient(path.join(cfg.dataDir, "storetrailers"));
          let n = 0;
          for (const store of storeOrder(franchisePublisher(e.game_title), cfg.storeTrailersStores as StoreId[])) {
            if (n >= STORE_MAX) break;
            const p = await FINDERS[store](http, {
              game: e.game_title,
              year: e.year,
              asked: e.steam_search_term,
              editions: cfg.steamEditions,
            }).catch(() => undefined);
            n += Math.min(STORE_PER_STORE, p?.videos.length ?? 0);
          }
          return Math.min(STORE_MAX, n);
        }
      : undefined,
    scene: (game) => localSceneSeconds(cfg.dataDir, game),
    own: async (game) => {
      if (!cfg.footage) return 0;
      const clips = [
        ...recordingsOf(cfg.footageLibrary ? await libraryFiles(cfg.footageLibrary) : [], game, game),
        ...recordingsOf(cfg.gameplayRoot ? await inboxFiles(cfg.gameplayRoot) : [], game, game),
      ].length;
      const vods = cfg.streamAsks.vodDir ? (await vodFiles(cfg.streamAsks.vodDir, game).catch(() => [])).length : 0;
      return clips * OWN_CLIP_SECONDS + vods * OWN_VOD_SECONDS;
    },
    archive:
      cfg.archiveLongplays && cfg.footage
        ? async (e: SupplyEntry) =>
            (
              await findLongplays(
                e.game_title,
                e.year,
                e.platforms,
                { cacheDir: archiveDir(cfg), strict: true, licensedOnly: cfg.archiveLongplayLicensedOnly },
                1,
              )
            )[0]?.seconds ?? 0
        : undefined,
  };
}
