// Live proof for LONG_FOOTAGE_PRECHECK (src/assets/footagecheck.ts) and ARCHIVE_LONGPLAYS (src/assets/archivelongplay.ts).
// Projection: the three long videos that died on an empty slate (10-11 Dec 2026), measured with the footage this machine
// can reach now (no YouTube request, nothing written to the database).
//   node --env-file=.env --import tsx src/tools/footagecheck-proof.ts [--set zelda|ff|cyberpunk|all] [--no-archive]
// Clip: one game's archive.org longplay cut and put through the gameplay clip checks (harvest only, no model call).
//   node --env-file=.env --import tsx src/tools/footagecheck-proof.ts --clip "The Legend of Zelda: The Minish Cap"
//     --year 2004 --platforms "Game Boy Advance" --out <scratch dir> [--windows 2] [--window-seconds 120] [--seconds 60]
import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../config.ts";
import { findSteamApp } from "../assets/steam.ts";
import { footageProbes, archiveDir } from "../assets/footageprobes.ts";
import { archiveClips } from "../assets/gameplay.ts";
import { screenFrames } from "../assets/localvision.ts";
import { intermediateVideoArgs } from "../lib/videoenc.ts";
import { FFMPEG, FFPROBE } from "../lib/bin.ts";
import { runCapped as run } from "../lib/child.ts";
import { projectionLines } from "../assets/footagecheck.ts";
import {
  DOC_PRECHECK_CHAPTERS,
  DOC_PRECHECK_CHAPTER_SECONDS,
  footagePrecheckApplies,
  longFootageProjection,
  scriptSupplyEntries,
} from "../pipeline.ts";
import { isSeriesName } from "../sceneindex/gamenames.ts";
import type { SupplyEntry } from "../assets/footagecheck.ts";
import type { Script } from "../editorial/schema.ts";

function arg(name: string, dflt?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
}

const e = (game_title: string, year: number, platforms: string, steam = game_title): SupplyEntry => ({
  game_title,
  year,
  platforms,
  steam_search_term: steam,
});

/** ep_20261210_1449428c, "12 Top-Down Zelda Games, Ranked" (32% empty slate, 11 Dec 06:22), in its entry order. */
const ZELDA = [
  e("The Legend of Zelda: Tri Force Heroes", 2015, "Nintendo 3DS"),
  e("The Legend of Zelda: Spirit Tracks", 2009, "Nintendo DS"),
  e("The Legend of Zelda", 1986, "NES"),
  e("The Legend of Zelda: Phantom Hourglass", 2007, "Nintendo DS"),
  e("The Legend of Zelda: Four Swords Adventures", 2004, "GameCube"),
  e("The Legend of Zelda: The Minish Cap", 2004, "Game Boy Advance"),
  e("The Legend of Zelda: Oracle of Ages", 2001, "Game Boy Color"),
  e("The Legend of Zelda: Oracle of Seasons", 2001, "Game Boy Color"),
  e("The Legend of Zelda: Echoes of Wisdom", 2024, "Nintendo Switch"),
  e("The Legend of Zelda: Link's Awakening", 1993, "Game Boy"),
  e("The Legend of Zelda: A Link Between Worlds", 2013, "Nintendo 3DS"),
  e("The Legend of Zelda: A Link to the Past", 1991, "SNES"),
];

/** ep_20261210_bdc08427, the mainline Final Fantasy ranking (23% empty slate, 10 Dec 08:11). */
const FF = [
  e("Final Fantasy", 1987, "NES", "FINAL FANTASY"),
  e("Final Fantasy II", 1988, "NES", "FINAL FANTASY II"),
  e("Final Fantasy III", 1990, "NES", "FINAL FANTASY III"),
  e("Final Fantasy IV", 1991, "SNES", "FINAL FANTASY IV"),
  e("Final Fantasy V", 1992, "SNES", "FINAL FANTASY V"),
  e("Final Fantasy VI", 1994, "SNES", "FINAL FANTASY VI"),
  e("Final Fantasy VII", 1997, "PlayStation", "FINAL FANTASY VII"),
  e("Final Fantasy VIII", 1999, "PlayStation", "FINAL FANTASY VIII"),
  e("Final Fantasy IX", 2000, "PlayStation", "FINAL FANTASY IX"),
  e("Final Fantasy X", 2001, "PlayStation 2", "FINAL FANTASY X"),
  e("Final Fantasy XII", 2006, "PlayStation 2", "FINAL FANTASY XII"),
  e("Final Fantasy XIII", 2009, "PlayStation 3", "FINAL FANTASY XIII"),
  e("Final Fantasy XV", 2016, "PlayStation 4", "FINAL FANTASY XV"),
];

/** ep_20261208_d52b58d1, the Cyberpunk 2077 documentary (27% empty slate, 10 Dec 02:30), as it is measured at its pick. */
const CYBERPUNK = Array.from({ length: DOC_PRECHECK_CHAPTERS }, () => ({
  game_title: "Cyberpunk 2077",
  steam_search_term: "Cyberpunk 2077",
  seconds: DOC_PRECHECK_CHAPTER_SECONDS,
}));

async function project(): Promise<void> {
  const base = loadConfig();
  const cfg = process.argv.includes("--no-archive") ? { ...base, archiveLongplays: false } : base;
  const s = {
    cfg,
    findGame: (t: string) => findSteamApp(t, { retrySeconds: cfg.steamLookupRetry }),
    footageProbes: () => footageProbes(cfg),
  };
  const which = arg("set", "all")!;
  const sets: Array<[string, SupplyEntry[]]> = [
    ["zelda", ZELDA],
    ["ff", FF],
    ["cyberpunk", CYBERPUNK],
  ];
  console.log(
    `LONG_MOVING_MIN ${cfg.longMovingMin}, LONG_FOOTAGE_PRECHECK_MIN ${cfg.longFootagePrecheckMin ?? "(LONG_MOVING_MIN)"}, LONG_FOOTAGE_BARE_MAX ${cfg.longFootageBareMax}, ARCHIVE_LONGPLAYS ${cfg.archiveLongplays}, archive cache ${archiveDir(cfg)}`,
  );
  for (const [name, entries] of sets) {
    if (which !== "all" && which !== name) continue;
    const t0 = Date.now();
    const p = await longFootageProjection(s, entries);
    console.log(
      `\n== ${name}: ${p.pass ? "PASS (written)" : "SKIP (not written, slot released)"}, projected moving ${(p.share * 100).toFixed(1)}%, ${p.bare}/${p.entries.length} entries with nothing moving, ${((Date.now() - t0) / 1000).toFixed(1)}s`,
    );
    for (const r of p.reasons) console.log(`   reason: ${r}`);
    for (const l of projectionLines(p)) console.log(`   ${l}`);
  }
}

async function clip(game: string): Promise<void> {
  const cfg = loadConfig();
  const out = path.resolve(arg("out", "footagecheck-proof")!);
  await fs.mkdir(out, { recursive: true });
  const t0 = Date.now();
  const clips = await archiveClips({
    game,
    franchise: game,
    year: Number(arg("year")) || undefined,
    platforms: arg("platforms"),
    episodeDir: out,
    targets: [],
    maxClips: 12,
    archive: { cacheDir: archiveDir(cfg) },
    windows: Number(arg("windows", "2")),
    windowSeconds: Number(arg("window-seconds", "120")),
    harvest: { seconds: Number(arg("seconds", "60")), clipSeconds: cfg.longHarvestClipSeconds, only: true },
    encode: intermediateVideoArgs({ crf: 20, preset: "veryfast" }),
    textCheck: true,
  });
  console.log(`${clips.length} clips kept in ${((Date.now() - t0) / 1000).toFixed(0)}s, cache ${archiveDir(cfg)}`);
  for (const c of clips) {
    const file = path.join(out, c.file);
    const { stdout } = await run(FFPROBE, [
      "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "csv=p=0", file,
    ]);
    const frame = file.replace(/\.mp4$/, ".mid.jpg");
    await run(FFMPEG, ["-v", "error", "-y", "-ss", String((c.durationSeconds ?? 2) / 2), "-i", file, "-frames:v", "1", "-vf", "scale=960:-2", frame]);
    const [flags] = await screenFrames([frame]);
    console.log(
      JSON.stringify({
        file: c.file,
        seconds: c.durationSeconds,
        probe: String(stdout).trim().replace(/\s+/g, " "),
        motion: c.motion,
        audio: c.audio,
        credit: c.credit,
        provenance: c.provenance,
        localVision: flags ?? "no answer",
        frame,
      }),
    );
  }
}

/**
 * Calibration: published long videos' written scripts (a JSON list of { id, headline, script_json }, read from a copy
 * of the database) measured as the check before the voice would measure them, and a single-game documentary as its
 * pick would. A check that would have refused videos that went out fine is too strict.
 */
async function published(file: string): Promise<void> {
  const cfg = loadConfig();
  const s = {
    cfg,
    findGame: (t: string) => findSteamApp(t, { retrySeconds: cfg.steamLookupRetry }),
    footageProbes: () => footageProbes(cfg),
  };
  const rows = JSON.parse(await fs.readFile(file, "utf8")) as Array<{ id: string; headline: string; script_json: Script }>;
  for (const r of rows) {
    const script = r.script_json;
    if (!footagePrecheckApplies(script)) {
      console.log(`\n== ${r.id} "${r.headline}": not measured (${script.evergreen_format ?? "no format"}, guide or recap)`);
      continue;
    }
    const doc = script.evergreen_format === "documentary";
    const p = await longFootageProjection(s, scriptSupplyEntries(script), { archive: !doc });
    console.log(
      `\n== ${r.id} "${r.headline}" (${script.evergreen_format}): before the voice ${p.inconclusive ? "INCONCLUSIVE (goes on)" : p.pass ? "PASS" : "SKIP"}, moving ${(p.share * 100).toFixed(1)}%, ${p.bare}/${p.entries.length} bare`,
    );
    for (const l of projectionLines(p)) console.log(`   ${l}`);
    if (doc && script.game_title && !isSeriesName(script.game_title)) {
      const q = await longFootageProjection(
        s,
        Array.from({ length: DOC_PRECHECK_CHAPTERS }, () => ({
          game_title: script.game_title,
          steam_search_term: script.game_title,
          seconds: DOC_PRECHECK_CHAPTER_SECONDS,
        })),
        { archive: false },
      );
      console.log(`   at its pick (${script.game_title}): ${q.inconclusive ? "INCONCLUSIVE" : q.pass ? "PASS" : "SKIP"}, moving ${(q.share * 100).toFixed(1)}%`);
    }
  }
}

const game = arg("clip");
const list = arg("published");
await (game ? clip(game) : list ? published(list) : project());
