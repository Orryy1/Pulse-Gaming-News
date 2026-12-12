// Callback chain proof (CALLBACK_SHORTS, src/callbacks.ts): one chain made through the real factory steps (select,
// script with its fact check, voice, the callback render and its checks) in its own data folder. DRY_RUN and a stubbed
// Discord mean nothing leaves the sandbox; the orchestrator client is pointed at nothing, so wrap the run in orch.cmd. The render is Remotion: run the render step inside the orchestrator.
//   node --import tsx src/tools/callbackproof.ts <sandbox dir> <library file> <chain id> [until: voiced|rendered]
// SHOW_ENV names the .env to load (default C:/PulseFactory/factory/.env). The chain's clips are fetched into the
// sandbox first (fetchPin): the owner's recordings and scene proxies from this machine, YouTube through its guard.
const [SANDBOX, LIBRARY, CHAIN, UNTIL = "rendered"] = process.argv.slice(2);
if (!SANDBOX || !LIBRARY || !CHAIN) {
  console.error(
    "usage: callbackproof.ts <sandbox dir> <library file> <chain id> [voiced|rendered]",
  );
  process.exit(1);
}
process.loadEnvFile(process.env.SHOW_ENV ?? "C:/PulseFactory/factory/.env");
Object.assign(process.env, {
  DATA_DIR: SANDBOX,
  DRY_RUN: "true",
  CODEX_LLM: "false",
  MAC_RENDER_SHORTS: "false",
  EVERGREEN_ENABLED: "false",
  LONGFORM_ENABLED: "false",
  GAMEPLAY_ENABLED: "false",
  ORCH_CLIENT: "file:///C:/nonexistent/no-orchestrator.js",
  PORT: "0",
  CALLBACK_SHORTS: "true",
  CALLBACK_FILE: LIBRARY,
});
const fs = await import("node:fs/promises");
const { loadConfig } = await import("../config.ts");
const { openDb, migrate } = await import("../db.ts");
const { createServices } = await import("../services.ts");
const { advance } = await import("../pipeline.ts");
const { getEpisode } = await import("../episodes.ts");
const { localTime, dayKey, addDays } = await import("../lanes.ts");
const { readCallbacks, fetchPin, clipReady, selectCallback } =
  await import("../callbackstep.ts");
const { linkPins, sayableLinks, pinKey } = await import("../callbacks.ts");

await fs.mkdir(SANDBOX, { recursive: true });
const cfg = loadConfig();
const chain = readCallbacks(LIBRARY).find((c) => c.id === CHAIN);
if (!chain) throw new Error(`no chain ${CHAIN} in ${LIBRARY}`);
const ready = clipReady(cfg.dataDir);
for (const link of sayableLinks(chain))
  for (const pin of linkPins(link))
    if (!ready(pin)) {
      console.log("fetching", pinKey(pin));
      await fetchPin(cfg, pin);
    }
const db = await openDb(cfg.databaseUrl, cfg.dataDir);
await migrate(db);
const s = createServices(db, cfg);
// The clock sits two hours before tomorrow's callback slot, inside its lead time.
const due = localTime(
  addDays(dayKey(new Date(), cfg.timezone), 1),
  cfg.callbackSlot,
  cfg.timezone,
);
const offset = due.getTime() - 2 * 3600_000 - Date.now();
s.now = () => new Date(Date.now() + offset);
s.notify = async (m: { content?: string }) => {
  console.log("DISCORD:", m.content ?? "");
  return true;
};
const [row] = await db.query<{ id: string }>(
  `SELECT id FROM episodes WHERE story_hash = $1`,
  [`callback:${CHAIN}`],
);
const id = row?.id ?? (await selectCallback(s, due));
console.log("episode", id);
if (!id) process.exit(2);
let ep = (await getEpisode(db, id))!;
const stop = UNTIL === "voiced" ? ["voiced", "rendered"] : ["rendered"];
const t0 = Date.now();
for (let i = 0; i < 6; i++) {
  if ([...stop, "failed", "rejected", "published"].includes(ep.status)) break;
  await db.query("UPDATE episodes SET next_attempt_at = NULL WHERE id = $1", [
    ep.id,
  ]);
  ep = (await getEpisode(db, ep.id))!;
  const was = ep.status;
  const moved = await advance(s, ep);
  ep = (await getEpisode(db, ep.id))!;
  console.log(
    `step ${was} -> ${ep.status} moved=${moved} t=${((Date.now() - t0) / 1000).toFixed(0)}s err=${(ep.last_error ?? "").slice(0, 800)}`,
  );
}
console.log("EPISODE", ep.id, ep.status);
await fs.writeFile(
  `${SANDBOX}/script.json`,
  JSON.stringify(
    {
      script: ep.script_json,
      factcheck: ep.factcheck_json,
      qa: ep.qa_json,
      assets: ep.assets_json,
    },
    null,
    1,
  ),
);
await db.close();
if (ep.status === "rendered")
  await fs.copyFile(
    `${cfg.dataDir}/episodes/${ep.id}/short.mp4`,
    `${SANDBOX}/short.mp4`,
  );
process.exit(0);
