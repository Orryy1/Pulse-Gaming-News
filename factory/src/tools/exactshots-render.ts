// Renders the exact-shots proof's recut (src/tools/exactshots-proof.ts after.json) in a sandbox: its own empty database
// and data folder (never the live one), the episode's own voice, script and media copied in, the factory's own render
// step, cut to the first --seconds. No writer, voice or footage call is made: the step finds every gathered asset and
// the stored plan already there, and every model call is refused. Stops once the render is on disk.
// Usage: node --import tsx src/tools/exactshots-render.ts --row=<episode row json> --assets=<after.json> --data=<sandbox data dir>
//          [--seconds=180] [--env=<factory .env>]
// The episode's folder must already be at <data>/episodes/<id> (with the proof's exact/ clips copied in).
// Run it inside the PC's turn-taking, as every render: orch.cmd run --class heavy --project pulse --priority 20 --est <min> -- ...
// A data folder that already holds a database this tool did not make is refused, so a live folder is never touched.
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (n: string) =>
  args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const rowFile = flag("row");
const assetsFile = flag("assets");
const data = flag("data");
const seconds = Number(flag("seconds") ?? 180);
if (!rowFile || !assetsFile || !data) {
  console.error(
    "usage: exactshots-render.ts --row=<row.json> --assets=<after.json> --data=<dir> [--seconds=180] [--env=<.env>]",
  );
  process.exit(2);
}
if (flag("env")) process.loadEnvFile(flag("env")!);
{
  const { existsSync, writeFileSync, mkdirSync } = await import("node:fs");
  const marker = path.join(path.resolve(data), ".exactshots-sandbox");
  if (existsSync(path.join(path.resolve(data), "db")) && !existsSync(marker)) {
    console.error(`refusing: ${data} holds a database this tool did not make`);
    process.exit(2);
  }
  mkdirSync(path.resolve(data), { recursive: true });
  writeFileSync(marker, new Date().toISOString());
}
Object.assign(process.env, {
  DATA_DIR: path.resolve(data),
  DATABASE_URL: "",
  DRY_RUN: "true",
  PORT: "0",
  AUTO_PUBLISH: "false",
  // Nothing paid and nothing new: every model and fetch path off for the sandbox.
  ANTHROPIC_API_KEY: "",
  OPENAI_API_KEY: "",
  CODEX_PAUSE_UNTIL: "2099-01-01T00:00:00Z",
  // On, so a re-planned video keeps its pins; nothing is gathered, the episode already holds its exact shots.
  LONG_EXACT_SHOTS: "true",
  VOD_REMOTE: "",
  GAMELIB_REMOTE: "",
  // Everything stays on this PC: no Mac renderer for stills, no remote libraries, no GPU helpers beyond the render.
  MAC_STILLS: "false",
  FILL_FRAME: "false",
  UPSCALE_STILLS: "false",
  LONG_RENDER_IGNORE_SHORT_WINDOWS: "true",
});
const row = JSON.parse(await fs.readFile(rowFile, "utf8"));
const after = JSON.parse(await fs.readFile(assetsFile, "utf8")).ep.assets_json;

const { loadConfig } = await import("../config.ts");
const { openDb, migrate } = await import("../db.ts");
const { createServices } = await import("../services.ts");
const { advance } = await import("../pipeline.ts");
const { LONG_FPS } = await import("../render/longplan.ts");

const cfg = loadConfig();
const db = await openDb("", cfg.dataDir);
await migrate(db);
await db.query("DELETE FROM episodes WHERE id = $1", [row.id]);
await db.query(
  `INSERT INTO episodes (id, story_hash, status, story_json, script_json, factcheck_json, assets_json, lane, priority, created_at, updated_at, attempts)
   VALUES ($1, $2, 'voiced', $3, $4, $5, $6, $7, $8, now(), now(), 0)`,
  [
    row.id,
    `${row.story_hash}-exactshots`,
    JSON.stringify(row.story_json),
    JSON.stringify(row.script_json),
    JSON.stringify(row.factcheck_json),
    JSON.stringify(after),
    row.lane,
    row.priority ?? 0,
  ],
);
const s = createServices(db, cfg);
s.notify = async (m: { content?: string }) => {
  console.log("DISCORD:", (m.content ?? "").slice(0, 200));
  return true;
};
const STOP = "exactshots: render done";
const renderLong = s.renderLong;
s.renderLong = async (input) => {
  if (args.includes("--dry")) {
    const shots = (input.props as { plan?: { shots?: unknown[] } }).plan?.shots?.length;
    console.log("dry: render reached", { shots, clips: input.props.clipFiles.length, images: input.props.imageFiles.length });
    throw new Error(STOP);
  }
  await renderLong({
    ...input,
    frameRange: [0, Math.round(seconds * LONG_FPS) - 1],
  });
  throw new Error(STOP);
};
const [ep] = await db.query<any>(`SELECT * FROM episodes WHERE id = $1`, [
  row.id,
]);
try {
  await advance(s, ep);
} catch (err) {
  if (!String((err as Error)?.message).includes(STOP))
    console.log(
      "step error:",
      String((err as Error)?.message ?? err).slice(0, 400),
    );
}
const [now] = await db.query<any>(
  `SELECT status, last_error, assets_json->'longPlan'->'shots' AS shots FROM episodes WHERE id = $1`,
  [row.id],
);
const [kept] = await db.query<any>(`SELECT assets_json->'exactShots' AS ex, jsonb_array_length(assets_json->'clips') AS clips FROM episodes WHERE id = $1`, [row.id]);
console.log("exact shots kept:", Boolean(kept?.ex), "pins", kept?.ex?.pins?.length ?? 0, "clips", kept?.clips);
console.log("status", now?.status, (now?.last_error ?? "").slice(0, 300));
const raw = path.join(cfg.dataDir, "episodes", row.id, "render_raw.mp4");
console.log(
  "render",
  (await fs.stat(raw).catch(() => undefined)) ? raw : "missing",
);
await db.close();
