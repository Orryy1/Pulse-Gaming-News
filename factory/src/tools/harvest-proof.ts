// Live proof for LONG_HARVEST (src/assets/clipscore.ts Harvest): re-gathers a stored long video's Steam footage into a
// scratch folder, harvest only (no line matching, no model call, nothing written to the episode), on top of the clips
// it already has (their stretches are never cut again), and writes the new clips as JSON for moving-proof.ts --clips.
// Usage: node --import tsx src/tools/harvest-proof.ts <episode.json> --out <scratch dir> [--factor 1.3] [--clip 8]
//   [--entries 0,2,4] [--relaxed]
import fs from "node:fs/promises";
import path from "node:path";
import { selectClips } from "../assets/clipscore.ts";
import { longHarvest } from "../pipeline.ts";

function arg(name: string, dflt?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

const file = process.argv[2]!;
const out = arg("out")!;
const factor = Number(arg("factor", "1.3"));
const clipSeconds = Number(arg("clip", "8"));
const only = arg("entries")?.split(",").map(Number);
const { ep } = JSON.parse(await fs.readFile(file, "utf8"));
const s = ep.script_json;
const a = ep.assets_json;
const entries = [...(s.entries ?? [])].sort(
  (x: any, y: any) => y.rank - x.rank,
);
const made: any[] = [];
for (const [e, entry] of entries.entries()) {
  if (only && !only.includes(e)) continue;
  const mine = (a.clips ?? []).filter((c: any) => c.beatIndex === e);
  const appId = mine
    .map((c: any) => String(c.provenance ?? "").match(/\(app (\d+)\)/)?.[1])
    .find(Boolean);
  if (!appId) {
    console.log(
      `entry ${e} ${entry.game_title}: no Steam app among its clips, skipped`,
    );
    continue;
  }
  const res = await fetch(
    `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=us&l=english`,
  );
  const details = ((await res.json()) as any)[appId]?.data ?? {};
  const app = {
    appId: Number(appId),
    name: details.name ?? entry.game_title,
    details,
  };
  const h = longHarvest(
    { longHarvestFactor: factor, longHarvestClipSeconds: clipSeconds },
    s.beats[e]?.narration ?? "",
  )!;
  const have = mine.reduce(
    (n: number, c: any) => n + (c.durationSeconds ?? 0),
    0,
  );
  const dir = path.join(out, `entry_${e}`);
  await fs.mkdir(dir, { recursive: true });
  const t0 = Date.now();
  const got = await selectClips({
    app,
    episodeDir: dir,
    targets: [
      {
        key: `beat:${e}`,
        text: entry.game_title,
        want: "gameplay",
        energy: "medium",
        keywords: [entry.game_title],
      },
    ],
    maxClips: 0,
    textCheck: true,
    edgeText: false,
    harvest: {
      ...h,
      seconds: Math.max(0, h.seconds - have),
      only: true,
      round: 9,
      relaxed: process.argv.includes("--relaxed"),
      avoid: mine.flatMap((c: any) =>
        c.sourceUrl && c.startSeconds !== undefined
          ? [
              {
                url: c.sourceUrl,
                start: c.startSeconds,
                end: c.startSeconds + (c.durationSeconds ?? 0),
              },
            ]
          : [],
      ),
    },
  }).catch((err) => {
    console.log(`entry ${e}: ${String(err)}`);
    return [];
  });
  const secs = got.reduce((n, c) => n + (c.durationSeconds ?? 0), 0);
  console.log(
    `entry ${e} ${entry.game_title}: had ${mine.length} clips ${have.toFixed(0)} s, wants ${h.seconds} s; harvested ${got.length} cuts ${secs.toFixed(0)} s from ${(details.movies ?? []).length} trailers in ${Math.round((Date.now() - t0) / 1000)} s (median cut ${
      got.length
        ? got
            .map((c) => c.durationSeconds ?? 0)
            .sort((x, y) => x - y)
            [Math.floor(got.length / 2)]!.toFixed(1)
        : 0
    } s)`,
  );
  for (const c of got)
    made.push({ ...c, file: path.join(`entry_${e}`, c.file), beatIndex: e });
}
await fs.writeFile(
  path.join(out, "harvest.json"),
  JSON.stringify(made, null, 1),
);
console.log(
  `${made.length} cuts, ${made.reduce((n, c) => n + (c.durationSeconds ?? 0), 0).toFixed(0)} s written to ${path.join(out, "harvest.json")}`,
);
