// LONG_TOPUP_STEAM: a long video's chapter still short of pictures gets its game's official Steam screenshots as well as
// IGDB's. A chapter gathered while Steam refused or could not find the game holds IGDB art only, and a retry keeps
// those assets, so it stopped on the empty slate again (the Half-Life 2 ranking, 4 Dec 2026).

import path from "node:path";
import type { VisualAsset } from "./steam.ts";

/** The most screenshots one chapter's top-up adds. */
export const TOPUP_STEAM_SCREENS = 8;

export const isSteamAsset = (a: { provenance?: string }): boolean => !!a.provenance?.startsWith("Steam store asset");

/**
 * The Steam screenshots and hero art to add to one chapter, fetched into <chapter>/topup, their files relative to the
 * episode. None when the chapter already holds Steam screenshots, the game has no Steam page that fits, or Steam fails.
 */
export async function steamTopUp<App>(o: {
  dir: string;
  entry: number;
  /** The chapter's pictures so far. */
  held: ReadonlyArray<{ file: string; provenance?: string; kind?: string }>;
  /** Files and addresses an earlier release check barred. */
  barred?: { files?: readonly string[]; sources?: readonly string[] };
  findApp: () => Promise<App | undefined>;
  fetchArt: (app: App, dir: string, maxScreens: number) => Promise<VisualAsset[]>;
}): Promise<VisualAsset[]> {
  if (o.held.some((a) => isSteamAsset(a) && a.kind === "screenshot")) return [];
  try {
    const app = await o.findApp();
    if (!app) return [];
    const base = `entry_${o.entry}/topup`;
    const got = await o.fetchArt(app, path.join(o.dir, base), TOPUP_STEAM_SCREENS);
    const files = new Set([...o.held.map((a) => a.file), ...(o.barred?.files ?? [])].map((f) => f.replace(/\\/g, "/")));
    const sources = new Set(o.barred?.sources ?? []);
    return got
      .filter((a) => a.kind === "screenshot" || a.kind === "hero")
      .map((a) => ({ ...a, file: path.join(base, a.file) }))
      .filter((a) => !files.has(a.file.replace(/\\/g, "/")) && !(a.sourceUrl && sources.has(a.sourceUrl)));
  } catch {
    return [];
  }
}
