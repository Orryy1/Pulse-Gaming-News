// LONG_TOPUP_STEAM: a long video's chapter still short of pictures gets its game's official Steam screenshots as well as
// IGDB's. A chapter gathered while Steam refused or could not find the game holds IGDB art only, and a retry keeps
// those assets, so it stopped on the empty slate again (the Half-Life 2 ranking, 4 Dec 2026).

import path from "node:path";
import { pictureKey } from "../render/stillcap.ts";
import type { VisualAsset } from "./steam.ts";

/** The most screenshots one chapter's top-up adds. */
export const TOPUP_STEAM_SCREENS = 8;

export const isSteamAsset = (a: { provenance?: string }): boolean =>
  !!a.provenance?.startsWith("Steam store asset");

/**
 * The Steam screenshots and hero art to add to one chapter, fetched into <chapter>/topup, their files relative to the
 * episode. Only for a chapter holding no Steam picture at all (its lookup failed at gather): one that holds some had
 * its screenshots judged then, and the dropped ones stay dropped. Screened as the gather screens them: none with text,
 * no screenshots in a campaign video, and none at all when the screen or Steam fails.
 */
export async function steamTopUp<App>(o: {
  dir: string;
  entry: number;
  /** The chapter's pictures so far. */
  held: ReadonlyArray<{
    file: string;
    provenance?: string;
    kind?: string;
    sourceUrl?: string;
  }>;
  campaign?: boolean;
  /** The indexes of the pictures that carry text (src/assets/stillscore.ts). */
  withText: (files: string[]) => Promise<ReadonlySet<number>>;
  /** Files and addresses an earlier release check barred. */
  barred?: { files?: readonly string[]; sources?: readonly string[] };
  findApp: () => Promise<App | undefined>;
  fetchArt: (
    app: App,
    dir: string,
    maxScreens: number,
  ) => Promise<VisualAsset[]>;
}): Promise<VisualAsset[]> {
  if (o.held.some(isSteamAsset)) return [];
  try {
    const app = await o.findApp();
    if (!app) return [];
    const base = `entry_${o.entry}/topup`;
    const got = await o.fetchArt(
      app,
      path.join(o.dir, base),
      TOPUP_STEAM_SCREENS,
    );
    const norm = (f: string) => f.split("\\").join("/");
    const files = new Set((o.barred?.files ?? []).map(norm));
    const pictures = new Set([
      ...o.held.map((a) => pictureKey(a)),
      ...(o.barred?.sources ?? []).map((sourceUrl) =>
        pictureKey({ sourceUrl }),
      ),
    ]);
    const fresh = got
      .filter(
        (a) => a.kind === "hero" || (a.kind === "screenshot" && !o.campaign),
      )
      .map((a) => ({ ...a, file: path.join(base, a.file) }))
      .filter((a) => !files.has(norm(a.file)) && !pictures.has(pictureKey(a)));
    if (!fresh.length) return [];
    const text = await o.withText(fresh.map((a) => path.join(o.dir, a.file)));
    return fresh.filter((_, i) => !text.has(i));
  } catch {
    return [];
  }
}
