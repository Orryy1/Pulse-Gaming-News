// Renders the thumbnail-wall channel banner (src/render/BrandConcepts.tsx WallBanner) from Pulse's own published
// thumbnails. The banner job (/admin/youtube-banner) uploads brand/final/youtube-banner-2560x1440.png.
//
//   node --import tsx src/tools/wall-banner.ts <videoId> [<videoId> ...] [--out <file.png> | --final]
//
// Only the channel's own videos belong on it: their maxres thumbnails are fetched from YouTube's image host. Run it
// through the orchestrator (a Remotion still): orch.cmd run --class heavy --project pulse --est 3 -- node ...
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { renderStill, selectComposition } from "@remotion/renderer";
import { getBundle, serveDir } from "../render/render.ts";
import { WALL_BANNER } from "../render/BrandConcepts.tsx";

const here = path.dirname(fileURLToPath(import.meta.url));

/** The video ids among the arguments (pure): YouTube's 11-character ids, each once, flags and their values left out. */
export function wallIds(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out") {
      i++;
      continue;
    }
    const a = args[i]!;
    if (/^[A-Za-z0-9_-]{11}$/.test(a) && !out.includes(a)) out.push(a);
  }
  return out;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const ids = wallIds(args);
  const outAt = args.indexOf("--out");
  // A preview by default; --final writes the file the banner job uploads, so a trial run never stages the live banner.
  const out =
    outAt >= 0 && args[outAt + 1]
      ? path.resolve(args[outAt + 1]!)
      : args.includes("--final")
        ? path.join(here, "..", "..", "brand", "final", "youtube-banner-2560x1440.png")
        : path.join(os.tmpdir(), "pulse-wall-banner-preview.png");
  if (ids.length < 4)
    throw new Error("give at least 4 of the channel's own video ids");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "pulse-wall-"));
  try {
    const files: string[] = [];
    for (const id of ids) {
      let res: Response;
      try {
        res = await fetch(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, { signal: AbortSignal.timeout(15_000) });
      } catch (err) {
        console.warn(`skipped ${id}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      if (!res.ok) {
        console.warn(`skipped ${id}: no maxres thumbnail (${res.status})`);
        continue;
      }
      const file = `${id}.jpg`;
      await fs.writeFile(
        path.join(dir, file),
        Buffer.from(await res.arrayBuffer()),
      );
      files.push(file);
    }
    if (files.length < 4)
      throw new Error(`only ${files.length} thumbnails could be fetched`);
    const served = await serveDir(dir);
    try {
      const serveUrl = await getBundle();
      const inputProps = { ...WALL_BANNER, tiles: files.map((f) => `${served.url}/${f}`) };
      // REMOTION_BROWSER_EXECUTABLE, as the factory's own renders take it (config.ts browserExecutable).
      const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || undefined;
      const composition = await selectComposition({
        serveUrl,
        id: "WallBanner",
        inputProps,
        browserExecutable,
      });
      await fs.mkdir(path.dirname(out), { recursive: true });
      await renderStill({
        composition,
        serveUrl,
        output: out,
        inputProps,
        browserExecutable,
        imageFormat: "png",
        chromiumOptions: {
          gl:
            (process.env.REMOTION_GL as "angle" | "swangle" | undefined) ??
            "swangle",
        },
      });
      console.log("wrote", out);
    } finally {
      await served.close();
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
