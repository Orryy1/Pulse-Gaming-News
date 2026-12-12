// The whole service: an HTTP server for approvals, previews, OAuth and health,
// plus the in-process scheduler that ticks the pipeline.

import { firstCommentCheckTick } from "./social/commentcheck.ts";
import { communityTick } from "./youtube/viewers.ts";
import { metaRepliesTick, type MetaPlatform } from "./social/metacomments.ts";
import * as metaApi from "./social/platforms.ts";
import { socialProblems } from "./social/scoreboard.ts";
import { evaluateExperimentConcurrency } from "./experiments/guard.ts";
import {
  computeNorthStarScorecard,
  formatNorthStarDiscord,
} from "./analytics/northStar.ts";
import { currentWarRoomPolicy, setWarRoomOverride } from "./warroom.ts";
import { JobScheduler } from "./scheduler.ts";
import { readOutlierSnapshot } from "./discovery/outlierJob.ts";
import { runTrendOutlierRadar } from "./discovery/trendOutliers.ts";
import { readDubQueue, runDubQueueJob } from "./voice/dubJob.ts";
import {
  readBingeFunnelQueue,
  runBingeFunnelQueueJob,
} from "./editorial/bingeFunnelJob.ts";
import {
  readTestedLiveQueue,
  runTestedLivePipeJob,
} from "./editorial/testedLiveJob.ts";
import {
  readPackagingRescueReport,
  runPackagingRescueJob,
} from "./packaging/rescueLoop.ts";
import {
  readSeriesMomentum,
  runSeriesMomentumJob,
} from "./analytics/seriesMomentum.ts";
import {
  readCommentDemand,
  runCommentDemandJob,
} from "./discovery/commentDemand.ts";
import {
  buildDemandBackedLongBoard,
  evaluateLongDemand,
} from "./discovery/demandGate.ts";
import { renderSponsorMediaKitHtml, sponsorPagesOn } from "./site/sponsorKit.ts";
import { runDiskHygiene } from "./lib/diskHygiene.ts";
import {
  readAutoLocalizeLedger,
  runAutoLocalizeJob,
} from "./youtube/autoLocalize.ts";
import {
  readMegaCompilations,
  runMegaCompilationJob,
} from "./analytics/megaCompilation.ts";
import {
  readWinningPatterns,
  runWinningPatternsJob,
} from "./analytics/winningPatterns.ts";
import {
  readLiveArchiveYppPlan,
  runLiveArchiveYppJob,
} from "./youtube/liveArchiveOptimizer.ts";
import { runWeeklyMegaCompilationJob } from "./analytics/megaCompilationJob.ts";
import { runPackagingRescueJob as runVelocityPackagingRescueJob } from "./analytics/packagingRescue.ts";

/** Module-level quota-aware scheduler populated by main() for /admin/jobs telemetry. */
let frontierScheduler: JobScheduler | undefined;
import {
  TIKTOK_SAFE_MAX_PER_DAY,
  TIKTOK_SAFE_MIN_GAP_MINUTES,
} from "./social/roiGuard.ts";
import { COVER_FILE, SOCIAL_FILE } from "./social/cover.ts";
import { pollPlan, recordPollResult } from "./social/poll.ts";
import fs from "node:fs";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { creditLine } from "./voice/credits.ts";
import { fileURLToPath } from "node:url";
import {
  applyMetaLogin,
  loadConfig,
  redactedConfig,
  type Config,
} from "./config.ts";
import { runDoctor, formatDoctor, gatherForecasts } from "./doctor.ts";
import { forecastAlert } from "./forecast.ts";
import { storedRefreshToken } from "./youtube/oauth.ts";
import { openDb, migrate, withLease, type Db } from "./db.ts";
import { backupDue, makeBackup, markBackup } from "./backup.ts";
import { homedir } from "node:os";
import { defaultTunnelConfig } from "./platform.ts";
import { createServices, oauthConfig } from "./services.ts";
import {
  discoverTick,
  tick,
  tickLong,
  episodeDir,
  clearSelectionPause,
  affiliateTags,
  approvalLinks,
  quotaHeadroom,
  prepareRemake,
  segmentInputs,
  type Services,
} from "./pipeline.ts";
import { retentionStudy } from "./retentionlearn.ts";
import { replyPointers } from "./commentreply.ts";
import {
  QUOTA,
  publishHeld,
  quotaAdd,
  quotaCall,
  quotaUsed,
  setPublishHold,
} from "./lanes.ts";
import { quietAlert } from "./outputwatch.ts";
import {
  productsFor,
  shopPageHtml,
  affiliateBlock,
  refreshShopLines,
} from "./editorial/affiliate.ts";
import type { Script } from "./editorial/schema.ts";
import {
  buildPosters,
  crosspostTick,
  isPublicOnYouTube,
} from "./social/crosspost.ts";
import { engageTick } from "./social/engage.ts";
import {
  activeRenders,
  renderEngage,
  sweepRenderTemp,
} from "./render/render.ts";
import { LONG_LEASE, longBusyForDeploy, longStuckMinutes, watchLongLane } from "./longlane.ts";
import {
  handleSite,
  startGameWarmer,
  startSiteIndexNow,
} from "./web/routes.ts";
import { applyPublicHeaders } from "./web/public-headers.ts";
import {
  releaseTransientSkips,
  replyToChannelComments,
  replyToComments,
} from "./youtube/replies.ts";
import { collectRequests } from "./social/requests.ts";
import {
  findPlaylistId,
  listChannelSections,
  putPlaylistSection,
  setChannelBanner,
  setChannelText,
} from "./youtube/branding.ts";
import { channelPage, SERIES_BANNER_FILE } from "./channelpage.ts";
import { getEpisode, listEpisodes, logEvent, transition, takenSlots } from "./episodes.ts";
import { REVOICE_CLEARED_COLUMNS, REWRITE_CLEARED_COLUMNS, rejectedRevoice, rewriteRetry, revoiceRetry, scriptEdit } from "./adminretry.ts";
import { nextSameHour, recutAssets } from "./qa/recut.ts";
import { clearDocCheckpoint } from "./editorial/doccheckpoint.ts";
import { outputAudit } from "./outputaudit.ts";
import { verifyToken, signToken, safeEqual } from "./lib/crypto.ts";
import {
  consentUrl,
  exchangeCode,
  saveRefreshToken,
  clearTokenCache,
  channelOf,
  accessToken,
} from "./youtube/oauth.ts";
import { errorMessage, log } from "./lib/util.ts";
import { vaultHousekeeping } from "./factvault/nightly.ts";
import { challengeHousekeeping } from "./challengestep.ts";
import {
  challengeSeriesTitle,
  editRegistry,
  endByHand,
  readRegistry,
  startByHand,
  type ChallengeOutcome,
} from "./challenge.ts";
import { dayKey as localDay } from "./lanes.ts";
import {
  lanRequestAllowed,
  longRenderMinutes,
  macReservationsDoc,
  publishPcSchedule,
} from "./pcschedule.ts";
import { creditAlertBackup, creditAlertDue } from "./voice/creditalert.ts";
import { activeUploads } from "./youtube/upload.ts";
import {
  allowRoutineLan,
  handleRoutine,
  lanRoutineRequest,
  routineAllowed,
  startBraveFront,
} from "./routines.ts";
import { filesForMacRoutine, macSettings } from "./macworker.ts";
import { macGameplayTick } from "./macgameplay.ts";
import { liveClipsTick } from "./liveclips/job.ts";
import { streamWeeklyTick } from "./streamweekly/job.ts";
import { hudVodTick } from "./hudreader/job.ts";
import { startLeverJobs } from "./levers/job.ts";
import { launchGames, sceneIndexTick } from "./sceneindex/job.ts";
import { asksDir, streamAsksTick, vodMinerTick } from "./streamasks/job.ts";
import { semanticIndexTick } from "./semantic/job.ts";
import { searchHarvestTick } from "./searchq/job.ts";
import { searchDir, searchKey } from "./searchq/store.ts";
import { asksKey } from "./streamasks/page.ts";
import { gameFetchPass } from "./sceneindex/gamefetch.ts";
import { archiveTick } from "./sceneindex/archive.ts";
import { releaseRadar, type RadarGame } from "./discovery/weekly.ts";
import { currentStories } from "./bigstories.ts";
import { readLaunches as sceneLaunches } from "./discovery/launches.ts";
import { readCalendar as sceneCalendar } from "./calendar.ts";
import { alert, postDiscord } from "./approval/discord.ts";
import { claimNoShortCheck, noShortAlert } from "./noshortalert.ts";
import { sendDueNotices } from "./notices.ts";
import { maybeReload } from "./reload.ts";
import { primeTimeNow } from "./experiments.ts";
import { sendMissReport } from "./bigstories.ts";
import { creditForecastAlert } from "./claudecredit.ts";
import {
  dailySummary,
  digestDue,
  markDigestSent,
  summaryDue,
  weeklyDigest,
} from "./analytics.ts";
import { seriesBackfill } from "./seriesplaylists.ts";
import {
  analyticsLoopDue,
  liveLoopSources,
  markAnalyticsLoopSent,
  runAnalyticsLoop,
} from "./analyticsloop.ts";
import {
  growthReport,
  growthReportMessages,
  growthReportDue,
  markGrowthReportSent,
} from "./growthreport.ts";
import {
  markSubsLearnRun,
  restoreSubsLearn,
  runSubsLearn,
  subsLearnDue,
} from "./subslearn/learn.ts";
import { graphicsDigest } from "./gfxauditstep.ts";
import {
  readUnknown,
  unknownDigestLine,
  unknownFile,
} from "./voice/pronounce.ts";
import {
  alertDigestDue,
  markAlertDigestSent,
  writeAlertDigest,
} from "./alertdigest.ts";

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0b0b0e;color:#f5f5f2;padding:24px 16px}
main{max-width:640px;margin:0 auto}h1{font-size:22px}a{color:#ff6b1a}
button{font:inherit;font-weight:700;padding:14px 22px;border:0;border-radius:10px;cursor:pointer;margin:6px 8px 6px 0}
.ok{background:#22c55e;color:#06140a}.no{background:#ff3b3b;color:#1a0505}video{width:100%;max-width:360px;border-radius:12px;background:#000}
table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #222;padding:6px 4px;font-size:14px;vertical-align:top}
</style></head><body><main>${body}</main></body></html>`;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

async function readForm(req: http.IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 10_000) break;
    chunks.push(c as Buffer);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function streamFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  file: string,
  type: string,
): void {
  const stat = fs.statSync(file);
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Number(range[2]) : stat.size - 1;
    res.writeHead(206, {
      "content-type": type,
      "content-range": `bytes ${start}-${end}/${stat.size}`,
      "accept-ranges": "bytes",
      "content-length": end - start + 1,
    });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "content-type": type,
      "content-length": stat.size,
      "accept-ranges": "bytes",
    });
    fs.createReadStream(file).pipe(res);
  }
}

export function createApp(
  db: Db,
  cfg: Config,
  services: Services,
  state: { lastTick?: string; lastError?: string; lastLongTick?: string },
) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    applyPublicHeaders(res);
    const url = new URL(req.url ?? "/", "http://local");
    const send = (code: number, html: string) =>
      res
        .writeHead(code, { "content-type": "text/html; charset=utf-8" })
        .end(html);
    const isAdmin = () =>
      Boolean(cfg.adminToken) &&
      safeEqual(
        String(req.headers["x-admin-key"] ?? url.searchParams.get("key") ?? ""),
        cfg.adminToken,
      );

    if (url.pathname === "/orch/reservations.json") {
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(macReservationsDoc(cfg, new Date()), null, 1));
      return;
    }

    // STREAM_ASKS: the owner's private list of things to test on stream, at an unguessable, unlinked, noindex address.
    if (
      cfg.streamAsks.enabled &&
      req.method === "GET" &&
      (url.pathname === `/asks/${asksKey(cfg.appSecret)}` ||
        url.pathname === `/asks/${asksKey(cfg.appSecret)}.md`)
    ) {
      const md = url.pathname.endsWith(".md");
      const file = path.join(
        asksDir(cfg.dataDir),
        md ? "asks.md" : "asks.html",
      );
      const body = fs.existsSync(file)
        ? fs.readFileSync(file, "utf8")
        : md
          ? "No list yet."
          : "<p>No list yet.</p>";
      res
        .writeHead(200, {
          "content-type": md
            ? "text/markdown; charset=utf-8"
            : "text/html; charset=utf-8",
          "x-robots-tag": "noindex, nofollow",
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        })
        .end(body);
      return;
    }

    // SEARCH_SHORTS: the ranked queries, what answers each and why the rest are left out (src/searchq).
    if (
      cfg.searchShorts.enabled &&
      req.method === "GET" &&
      url.pathname === `/search/${searchKey(cfg.appSecret)}`
    ) {
      const file = path.join(searchDir(cfg.dataDir), "queries.html");
      res
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "x-robots-tag": "noindex, nofollow",
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
        })
        .end(
          fs.existsSync(file)
            ? fs.readFileSync(file, "utf8")
            : "<p>No harvest yet.</p>",
        );
      return;
    }

    // The PC's heartbeat guard (C:/Claude/orchestrator/empire_heartbeat_guard.py) reads these two through pulsegmg.com
    // and restarts the factory when both fail twice. They did not exist, so it restarted a healthy factory every 10
    // minutes (9 Dec 2026, 25 restarts logged from 10:46). Answering at all means the server is up; /health has detail.
    if (url.pathname === "/api/health/zero-stop" || url.pathname === "/api/health/sla") {
      res
        .writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" })
        .end(JSON.stringify({ ok: true, up: true, at: new Date().toISOString() }));
      return;
    }
    if (url.pathname === "/health") {
      const [counts] = await db.query<Record<string, string>>(
        `SELECT count(*) FILTER (WHERE status = 'published' AND updated_at > now() - interval '24 hours') AS published_24h,
                count(*) FILTER (WHERE status = 'published' AND lane = 'news_breaking' AND updated_at > now() - interval '24 hours') AS breaking_24h,
                count(*) FILTER (WHERE status NOT IN ('published','failed','rejected')) AS in_flight,
                count(*) FILTER (WHERE status IN ('selected','scripted','voiced','rendered')) AS producing,
                count(*) FILTER (WHERE status IN ('uploading') AND publish_at > now()) AS scheduled FROM episodes`,
      );
      const [sight] = await db.query<Record<string, string>>(
        `SELECT count(*) AS stories_seen_24h, max(last_seen) AS last_discovery FROM cluster_sightings WHERE last_seen > now() - interval '24 hours'`,
      );
      const [met] = await db.query<Record<string, string>>(
        `SELECT count(*) AS metrics_captured_7d FROM video_metrics WHERE captured_at > now() - interval '7 days'`,
      );
      // DEPLOY_WAIT_LONG: a long video being built counts as busy for deploys (src/longlane.ts longBusyForDeploy).
      let long = { busy: false, minutes: 0 };
      try {
        const [lease] = await db.query<{ expires_at: string | Date }>(
          `SELECT expires_at FROM leases WHERE name = $1`,
          [LONG_LEASE],
        );
        long = longBusyForDeploy({
          expiresAt: lease?.expires_at,
          now: new Date(),
          maxMinutes: lease
            ? longStuckMinutes({
                maxMinutes: cfg.deployWaitLongMaxMinutes,
                blenderOn: cfg.blender.on,
                blenderWaitMinutes: cfg.blender.waitMinutes,
                renderMinutes: longRenderMinutes(),
              })
            : cfg.deployWaitLongMaxMinutes,
          enabled: cfg.deployWaitLong,
        });
      } catch {
        /* health still answers */
      }
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          ok: true,
          ...counts,
          ...sight,
          ...met,
          uploads_active: activeUploads(),
          long_running: long.busy,
          long_minutes: long.minutes,
          lastTick: state.lastTick,
          lastLongTick: state.lastLongTick,
          lastError: state.lastError,
        }),
      );
      return;
    }

    // The Studio browser routines' pages (this PC only; refused requests fall through to "Not found").
    if (
      await handleRoutine(req, res, url, {
        db,
        cfg,
        pollCandidates: () => services.discoverEvergreen(),
        macFiles: (files) => filesForMacRoutine(macSettings(cfg), files),
      })
    )
      return;

    // The public website (home, news, game hubs, videos, sitemaps).
    if (
      await handleSite(req, res, url, {
        db,
        cfg,
        tags: (id) => affiliateTags(cfg, id),
      })
    )
      return;

    // Mac mini setup: the one-line installer (no secrets in it: the PC's public key only), and the Mac's
    // "ready" call, which records its username and home-network address so the PC can reach it.
    if (url.pathname === "/mac-setup.sh" && req.method === "GET") {
      const script = path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "..",
        "mac",
        "setup.sh",
      );
      const key = path.join(cfg.dataDir, "admin", "pulse_mac.pub");
      if (!fs.existsSync(script) || !fs.existsSync(key))
        return send(404, page("Not found", "<h1>Not found</h1>"));
      const codeFile = path.join(cfg.dataDir, "admin", "mac_code");
      const body = fs
        .readFileSync(script, "utf8")
        // bash on the Mac refuses a carriage return ("set: invalid option", 29 Oct 2026).
        .replace(/\r\n/g, "\n")
        .replace("__PUBKEY__", fs.readFileSync(key, "utf8").trim())
        .replace(
          "__CODE__",
          fs.existsSync(codeFile)
            ? fs.readFileSync(codeFile, "utf8").trim()
            : "",
        );
      res
        .writeHead(200, { "content-type": "text/plain; charset=utf-8" })
        .end(body);
      return;
    }
    if (url.pathname === "/mac-hello" && req.method === "GET") {
      // Armed only while the Mac move is on: the setup script carries a one-time code (data/admin/mac_code),
      // without which the page is a 404 like every other hidden route (audit, 24 Oct 2026).
      const codeFile = path.join(cfg.dataDir, "admin", "mac_code");
      const expected = fs.existsSync(codeFile)
        ? fs.readFileSync(codeFile, "utf8").trim()
        : "";
      const given = url.searchParams.get("code") ?? "";
      if (
        !expected ||
        !given ||
        given.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))
      )
        return send(404, page("Not found", "<h1>Not found</h1>"));
      const user = url.searchParams.get("user") ?? "";
      const ip = url.searchParams.get("ip") ?? "";
      if (
        !/^[a-z_][a-z0-9_.-]{0,31}$/i.test(user) ||
        !/^(192\.168|10)\.\d{1,3}\.\d{1,3}(\.\d{1,3})?$/.test(ip)
      )
        return send(400, page("Bad request", "<h1>Bad request</h1>"));
      fs.mkdirSync(path.join(cfg.dataDir, "admin"), { recursive: true });
      const macFile = path.join(cfg.dataDir, "admin", "mac.json");
      const seen = fs.existsSync(macFile);
      fs.writeFileSync(
        macFile,
        JSON.stringify({ user, ip, at: new Date().toISOString() }),
      );
      await services.notify({
        content: `🖥️ The Mac mini reported in (user ${user}, ${ip}). Setting it up now; nothing for you to do.`,
      });
      // The first report-in starts the safe half of the move by itself (tools, code, speech check,
      // vision model; nothing secret, as this page is public). Settings, credentials, data and the
      // switch-over stay with the deliberate "cutover" step (mac/migrate.sh).
      const bash =
        process.env.GIT_BASH || "C:\\Program Files\\Git\\bin\\bash.exe";
      if (!seen && process.platform === "win32" && fs.existsSync(bash)) {
        const out = fs.openSync(
          path.join(cfg.dataDir, "logs", "mac-migrate.log"),
          "a",
        );
        const child = spawn(
          bash,
          [
            "-c",
            `export PATH=/usr/bin:$PATH; mac/migrate.sh hello '${user}' '${ip}' && mac/migrate.sh prepare`,
          ],
          {
            cwd: process.cwd(),
            stdio: ["ignore", out, out],
            env: { ...process.env, CHERE_INVOKING: "1" },
          },
        );
        child.on(
          "exit",
          (code) =>
            void services.notify({
              content:
                code === 0
                  ? "✅ The Mac mini is prepared: tools, code, speech check and vision model are in and its checks pass. Next is the switch-over, which Claude runs."
                  : `⚠️ Preparing the Mac mini stopped part-way (exit ${code}). Claude will look at data/logs/mac-migrate.log; nothing for you to do.`,
            }),
        );
      }
      res.writeHead(200, { "content-type": "text/plain" }).end("ok");
      return;
    }
    // One-tap TikTok: the draft's caption with Copy and Open TikTok buttons (a signed link from Discord).
    const tt = url.pathname.match(/^\/tiktok\/([\w-]+)$/);
    if (tt && req.method === "GET") {
      const id = tt[1]!;
      if (
        !verifyToken(
          `tiktok:${id}`,
          url.searchParams.get("t") ?? "",
          cfg.appSecret,
        )
      )
        return send(
          403,
          page("Link expired", "<h1>This link has expired.</h1>"),
        );
      const [row] = await db.query<{ caption: string }>(
        `SELECT detail->>'caption' AS caption FROM events WHERE episode_id = $1 AND kind = 'tiktok_caption' ORDER BY id DESC LIMIT 1`,
        [id],
      );
      const episode = await getEpisode(db, id);
      if (!row?.caption || !episode)
        return send(
          404,
          page("Not found", "<h1>No TikTok caption for this video.</h1>"),
        );
      const esc = (t: string) =>
        t.replace(
          /[&<>"']/g,
          (c) =>
            ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;",
            })[c]!,
        );
      return send(
        200,
        page(
          "Post to TikTok",
          `<h1>📲 ${esc(episode.script_json?.youtube?.title ?? "TikTok draft")}</h1>
<ol><li>Tap <b>Copy caption &amp; open TikTok</b></li><li>Tap the draft in your TikTok inbox</li><li>Paste the caption, turn on <b>AI-generated content</b>, Post</li></ol>
<p><button class="ok" id="go" style="font-size:20px;width:100%;padding:18px">Copy caption &amp; open TikTok</button></p>
<textarea id="c" readonly style="width:100%;height:9em;font:inherit;background:#16161b;color:#f5f5f2;border:1px solid #333;border-radius:10px;padding:10px">${esc(row.caption)}</textarea>
<p style="text-align:center"><a href="#" id="copy" style="color:#ff6b1a">Copy only</a></p>
<script>
const copy=async()=>{const t=document.getElementById("c");try{await navigator.clipboard.writeText(t.value)}catch{t.select();document.execCommand("copy")}};
document.getElementById("go").onclick=async()=>{await copy();document.getElementById("go").textContent="Copied ✓ Opening TikTok…";location.href="https://www.tiktok.com/"};
document.getElementById("copy").onclick=async(e)=>{e.preventDefault();await copy();e.target.textContent="Copied ✓"};
</script>`,
        ),
      );
    }
    // The challenge series by hand (admin key, src/challenge.ts): ?start=no cars[&game=...] opens one as the stream
    // title's tag would, ?end=<slug>&outcome=made|failed closes it; no parameters lists them. The tag in the Twitch
    // title is the usual way; this is for a stream whose title was set without it.
    if (url.pathname === "/admin/challenge" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const now = new Date();
      const start = url.searchParams.get("start")?.trim();
      const end = url.searchParams.get("end")?.trim();
      let note = "";
      if (start) {
        const r = editRegistry(cfg.dataDir, (reg) =>
          startByHand(
            reg,
            start,
            url.searchParams.get("game") || "Grand Theft Auto VI",
            now,
            localDay(now, cfg.timezone),
          ),
        );
        note = r.challenge
          ? `started: ${challengeSeriesTitle(r.challenge.rule, r.challenge.game)}`
          : "not a rule";
      } else if (end) {
        const o = url.searchParams.get("outcome");
        const outcome: ChallengeOutcome =
          o === "made" ? "made it" : o === "failed" ? "failed" : "unknown";
        const r = editRegistry(cfg.dataDir, (reg) =>
          endByHand(reg, end, outcome, now),
        );
        note = r.challenge
          ? `ended: ${r.challenge.rule} (${outcome})`
          : "no such challenge";
      }
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(
          JSON.stringify(
            { note, on: cfg.challenge.enabled, ...readRegistry(cfg.dataDir) },
            null,
            2,
          ),
        );
      return;
    }
    // The publishing hold (admin key): ?set=on stops every upload, cross-post, reply and post until ?set=off.
    if (url.pathname === "/admin/hold" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const set = url.searchParams.get("set");
      if (set === "on" || set === "off") {
        await setPublishHold(db, set === "on");
        log("warn", "publishing hold changed", { hold: set });
      }
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ hold: (await publishHeld(db)) ? "on" : "off" }));
      return;
    }
    // Comment decisions (admin key): what the reply pass judged, said or skipped, newest first.
    if (url.pathname === "/admin/comments" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const rows = await db.query(
        `SELECT created_at, video_id, comment, decision, reason, reply_text FROM comment_replies ORDER BY created_at DESC LIMIT 50`,
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(rows));
      return;
    }
    const ep = url.pathname.match(
      /^\/episodes\/([\w-]+)\/(approve|reject|video\.mp4|social\.mp4|cover\.jpg)$/,
    );
    if (ep) {
      const [, id, action] = ep as unknown as [string, string, string];
      const kind = action === "approve" || action === "reject" ? action : "preview";
      const token = url.searchParams.get("t") ?? "";
      if (!verifyToken(`${kind}:${id}`, token, cfg.appSecret))
        return send(
          403,
          page("Link expired", "<h1>This link has expired or is invalid.</h1>"),
        );
      const episode = await getEpisode(db, id);
      if (!episode)
        return send(404, page("Not found", "<h1>Episode not found.</h1>"));

      if (kind === "preview") {
        // The Short, or (SHORT_FULL_COVER, src/social/cover.ts) its social copy or cover still, which the platforms fetch.
        const name = action === "video.mp4" ? "short.mp4" : action === "social.mp4" ? SOCIAL_FILE : COVER_FILE;
        const file = path.join(episodeDir(cfg, id), name);
        if (!fs.existsSync(file))
          return send(404, page("Not found", "<h1>No video yet.</h1>"));
        return streamFile(req, res, file, action === "cover.jpg" ? "image/jpeg" : "video/mp4");
      }
      // GET shows a confirmation page (link unfurlers must never trigger an action); POST acts.
      // GAMEPLAY_ONE_TAP: a gameplay card's link carries now=1 and the page posts itself as it opens, which a person's
      // browser does and an unfurler, running no script, does not. A browser with no script still gets the button.
      if (
        req.method !== "POST" &&
        cfg.gameplayOneTap &&
        url.searchParams.get("now") === "1" &&
        episode.lane === "gameplay"
      )
        return send(
          200,
          page(
            kind === "approve" ? "Approving" : "Rejecting",
            `<h1>${kind === "approve" ? "Approving" : "Rejecting"}: ${esc(episode.script_json?.youtube.title ?? episode.story_json.headline)}</h1>
<form method="post" id="tap"><input type="hidden" name="t" value="${esc(token)}">
<button class="${kind === "approve" ? "ok" : "no"}" type="submit">${kind === "approve" ? "Approve and publish" : "Reject this episode"}</button></form>
<script>document.getElementById("tap").submit();</script>`,
          ),
        );
      if (req.method !== "POST") {
        const preview = `/episodes/${id}/video.mp4?t=${signToken(`preview:${id}`, cfg.appSecret, 3600)}`;
        return send(
          200,
          page(
            "Review episode",
            `<h1>${esc(episode.script_json?.youtube.title ?? episode.story_json.headline)}</h1>
<p>Status: <b>${episode.status}</b></p><video src="${preview}" controls playsinline></video>
<form method="post"><input type="hidden" name="t" value="${esc(token)}">
<button class="${kind === "approve" ? "ok" : "no"}" type="submit">${kind === "approve" ? "Approve and publish" : "Reject this episode"}</button></form>`,
          ),
        );
      }
      const form = await readForm(req);
      if (!verifyToken(`${kind}:${id}`, form.get("t") ?? "", cfg.appSecret))
        return send(403, page("Link expired", "<h1>Invalid form token.</h1>"));
      const from = episode.status;
      const allowed =
        kind === "approve"
          ? ["awaiting_approval", "rendered"]
          : [
              "awaiting_approval",
              "rendered",
              "approved",
              "selected",
              "scripted",
              "voiced",
            ];
      if (!allowed.includes(from))
        return send(
          409,
          page(
            "Too late",
            `<h1>Episode is already <b>${from}</b>; nothing changed.</h1>`,
          ),
        );
      const ok = await transition(
        db,
        id,
        from,
        kind === "approve" ? "approved" : "rejected",
        { approved_by: kind === "approve" ? "human" : null },
      );
      await logEvent(db, id, kind === "approve" ? "approved" : "rejected", {
        by: "human",
      });
      if (ok && kind === "approve") void runTick(services, state); // publish without waiting for the next tick
      return send(
        200,
        page(
          "Done",
          `<h1>${ok ? (kind === "approve" ? "Approved. Publishing now." : "Rejected.") : "Nothing changed (state moved on)."}</h1>`,
        ),
      );
    }

    // Admin: set the YouTube channel banner from brand/final (the redesign).
    if (url.pathname === "/admin/youtube-banner" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      try {
        const file = path.join(
          path.dirname(fileURLToPath(import.meta.url)),
          "..",
          "brand",
          "final",
          "youtube-banner-2560x1440.png",
        );
        const token = await accessToken(db, oauthConfig(cfg));
        // An optional new channel description sits in data/admin/channel_description.txt (written on this PC).
        const descFile = path.join(
          cfg.dataDir,
          "admin",
          "channel_description.txt",
        );
        const description = fs.existsSync(descFile)
          ? fs.readFileSync(descFile, "utf8").trim()
          : undefined;
        const done = await setChannelBanner(token, file, description);
        if (description) fs.rmSync(descFile, { force: true });
        await logEvent(db, null, "youtube_banner", done);
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, ...done }));
      } catch (err) {
        res
          .writeHead(500, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    // Admin: this week's poll options, and recording the last poll's result (from data/admin/poll_result.json).
    if (url.pathname === "/admin/poll-plan" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const plan = await pollPlan(
        db,
        cfg,
        await services.discoverEvergreen().catch(() => []),
        new Date(),
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(plan));
      return;
    }
    if (url.pathname === "/admin/poll-result" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const file = path.join(cfg.dataDir, "admin", "poll_result.json");
      if (!fs.existsSync(file))
        return send(404, page("No result", "<h1>No result</h1>"));
      try {
        const raw = JSON.parse(fs.readFileSync(file, "utf8")) as {
          options?: Array<{ name?: unknown; percent?: unknown }>;
        };
        const options = (raw.options ?? [])
          .map((o) => ({
            name: String(o.name ?? "").slice(0, 40),
            percent: Math.max(0, Math.min(100, Number(o.percent) || 0)),
          }))
          .filter((o) => o.name)
          .slice(0, 5);
        if (!options.length) throw new Error("no options in poll_result.json");
        await recordPollResult(db, { at: new Date().toISOString(), options });
        fs.rmSync(file, { force: true });
        await logEvent(db, null, "poll_result", { options });
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, options }));
      } catch (err) {
        res
          .writeHead(400, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    // Admin: one-off YouTube work on a video the factory did not make itself (a sandbox upload), using
    // the factory's own fully-scoped login. The request carries no paths or text: the job is a file
    // written on this PC (data/admin/job.json: { videoId, srt?, comment? }), so nothing outside can steer it.
    if (url.pathname === "/admin/run-job" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const jobFile = path.join(cfg.dataDir, "admin", "job.json");
      if (!fs.existsSync(jobFile))
        return send(404, page("No job", "<h1>No job</h1>"));
      const job = JSON.parse(fs.readFileSync(jobFile, "utf8")) as {
        videoId: string;
        srt?: string;
        comment?: string;
        privacy?: "private" | "unlisted";
        spent?: number;
        fixAffiliate?: boolean;
      };
      const out: Record<string, unknown> = { videoId: job.videoId };
      const yt = services.youtube();
      try {
        if (!/^[\w-]{11}$/.test(job.videoId)) throw new Error("bad video id");
        if (job.srt) {
          const srt = path.resolve(cfg.dataDir, job.srt);
          if (
            !srt.startsWith(path.resolve(cfg.dataDir)) ||
            !srt.endsWith(".srt")
          )
            throw new Error("srt must be an .srt inside the data folder");
          const have = await yt.listCaptions(job.videoId);
          out.captions = have.length
            ? `already has ${have.length}`
            : await yt.insertCaption(job.videoId, srt, "en", "English");
          if (!have.length) await quotaAdd(db, new Date(), QUOTA.captions);
        }
        if (job.comment) {
          out.comment = await yt.insertComment(
            job.videoId,
            job.comment.slice(0, 1000),
          );
          await quotaAdd(db, new Date(), QUOTA.comment);
        }
        // Rebuilds a live long video's shop links after a fix to what gets linked (its translations too).
        if (job.fixAffiliate) {
          const [row] = await db.query<{
            id: string;
            lane: string;
            script_json: Script;
          }>(
            `SELECT id, lane, script_json FROM episodes WHERE youtube_video_id = $1`,
            [job.videoId],
          );
          if (!row?.script_json) throw new Error("no episode for that video");
          const tags = affiliateTags(cfg, row.id);
          const free = row.lane === "free";
          const block = affiliateBlock(row.script_json, tags, { free });
          const keep = productsFor(row.script_json, free);
          out.descriptionsChanged = await yt.rewriteDescriptions(
            job.videoId,
            (d) => refreshShopLines(d, block, keep),
          );
          if (out.descriptionsChanged)
            await quotaAdd(db, new Date(), QUOTA.localize);
        }
        // Hiding a video (never making one public: that stays the owner's call).
        if (job.privacy === "private" || job.privacy === "unlisted") {
          await yt.setPrivacy(job.videoId, job.privacy);
          await quotaAdd(db, new Date(), QUOTA.comment);
          out.privacy = (await yt.status(job.videoId))?.privacyStatus;
        }
        // Units spent outside the factory today (a manual upload), so its own uploads keep their headroom.
        if (
          typeof job.spent === "number" &&
          job.spent > 0 &&
          job.spent <= 5000
        ) {
          await quotaAdd(db, new Date(), Math.round(job.spent));
          out.spent = Math.round(job.spent);
        }
        out.quotaUsedToday = await quotaUsed(db, new Date());
        fs.rmSync(jobFile, { force: true });
        await logEvent(db, null, "admin_job", out);
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, ...out }));
      } catch (err) {
        res
          .writeHead(500, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    // Admin: published videos with their scripts, QA scores and captured numbers, for performance reviews.
    // The channel diagnosis: every upload with its YouTube numbers, where the views came from for the
    // biggest 40, and what the factory knows about each (lane, script, voice, rubric). Read-only.
    // Also at /routine/channel-report for this PC's browser routines (routineAllowed: loopback only, never the tunnel).
    if (
      (url.pathname === "/admin/channel-report" ||
        (url.pathname === "/routine/channel-report" && routineAllowed(req))) &&
      req.method === "GET"
    ) {
      if (url.pathname.startsWith("/admin/") && !isAdmin())
        return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const days = Math.min(
        365,
        Math.max(7, Number(url.searchParams.get("days") ?? 120)),
      );
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - days * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const yt = services.youtube();
      const [uploads, report] = await Promise.all([
        yt.allUploads(),
        yt.channelReport(start, end),
      ]);
      const traffic: Record<string, Record<string, number>> = {};
      for (const r of report.slice(0, 40)) {
        const id = String(r.video);
        traffic[id] = await yt.trafficSources(id, start, end).catch(() => ({}));
      }
      const episodes = await db.query(
        `SELECT e.id, e.lane, e.status, e.youtube_video_id, coalesce(e.publish_at, e.updated_at) AS live_at, e.script_json,
                e.story_json->'corroborated' AS corroborated, e.assets_json->'durationSeconds' AS duration,
                e.assets_json->'voice'->>'name' AS narrator, (e.assets_json->'desk') IS NOT NULL AS desk,
                e.assets_json->'plan'->'shots'->0->'media'->>'type' AS opening, e.qa_json->'rubric'->'metrics' AS rubric
           FROM episodes e WHERE e.youtube_video_id IS NOT NULL`,
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(
          JSON.stringify({ start, end, uploads, report, traffic, episodes }),
        );
      return;
    }
    // Admin: the weekly analytics loop by hand (src/analyticsloop.ts), whatever ANALYTICS_LOOP says. It writes
    // data/reports/analytics/latest.md, the dated copy and latest.json; the feedback settings still decide whether
    // anything it found is applied.
    if (url.pathname === "/admin/analytics-loop" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      try {
        const out = await withLease(db, "analytics-loop", 30 * 60, async () =>
          runAnalyticsLoop(
            db,
            cfg,
            liveLoopSources(cfg, services.youtube()),
            new Date(),
            await retentionStudy(db, cfg, new Date(), segmentInputs),
          ),
        );
        if (!out) {
          res
            .writeHead(409, { "content-type": "application/json" })
            .end(JSON.stringify({ ok: false, error: "already running" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            ok: true,
            files: out.files,
            platforms: Object.fromEntries(
              Object.entries(out.json.platforms).map(([k, v]) => [
                k,
                {
                  read: v.read,
                  posts: v.posts,
                  views: v.views,
                  source: v.source,
                },
              ]),
            ),
            changes: out.json.changes,
          }),
        );
      } catch (err) {
        res
          .writeHead(500, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    // Every note the factory's own checks wrote about its videos (the feedback the Discord posts carry):
    // the visual check's verdict, problems and notes, the quality rubric, narration faults, dropped media
    // and failed steps. Read-only, for reviewing what keeps coming up.
    // Read-only: the factory's own event records of chosen kinds (19 Nov 2026: the script desk and payoff gate write
    // only events, and the embedded database cannot be read while the factory runs). kinds=desk,payoff_gate&hours=24
    if (url.pathname === "/admin/events" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const kinds = (url.searchParams.get("kinds") ?? "")
        .split(",")
        .map((k) => k.trim())
        .filter((k) => /^[a-z_]{1,40}$/.test(k))
        .slice(0, 12);
      const hours = Math.min(24 * 30, Math.max(1, Number(url.searchParams.get("hours") ?? 24) || 24));
      if (!kinds.length) {
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: "kinds is required" }));
        return;
      }
      const rows = await db.query(
        `SELECT v.episode_id, v.kind, v.created_at, v.detail, e.status, e.youtube_video_id, e.story_json->>'headline' AS headline
           FROM events v LEFT JOIN episodes e ON e.id = v.episode_id
          WHERE v.kind = ANY($1) AND v.created_at > now() - make_interval(hours => $2)
          ORDER BY v.id`,
        [kinds, hours],
      );
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(rows));
      return;
    }
    // Live frontier health telemetry: LLM budget governor & circuit breakers, experiment concurrency guard, ROI ceilings.
    if (url.pathname === "/admin/frontier" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          ok: true,
          governor: services.governor?.snapshot() ?? null,
          localFirst: services.localRouterSnapshot?.() ?? null,
          warRoom: currentWarRoomPolicy(),
          experiments: evaluateExperimentConcurrency(process.env, {
            maxPerScope: Number(process.env.MAX_CONCURRENT_EXPERIMENTS || 2),
          }),
          roi: {
            enabled: process.env.ROI_GUARD !== "false",
            tiktokSafeMaxPerDay: TIKTOK_SAFE_MAX_PER_DAY,
            tiktokSafeMinGapMinutes: TIKTOK_SAFE_MIN_GAP_MINUTES,
          },
          flags: {
            preRenderGate: process.env.PRE_RENDER_GATE === "true",
            retentionBoost: process.env.RETENTION_BOOST === "true",
            loopSeam: process.env.LOOP_SEAM === "true",
            localLlmFallback: process.env.LOCAL_LLM_FALLBACK !== "false",
            demandGateLong: process.env.DEMAND_GATE_LONG === "true",
            thumbAbLab: process.env.THUMB_AB_LAB === "true",
            debatePin: process.env.DEBATE_PIN === "true",
          },
        }),
      );
      return;
    }
    // 5-KPI YPP North Star Command Scorecard (watch hours, long cadence, Shorts AVD, failure rate).
    if (url.pathname === "/admin/north-star" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const known = Number(url.searchParams.get("watchHours365d") ?? "");
      const card = await computeNorthStarScorecard(db, {
        dataDir: cfg.dataDir,
        knownWatchHours365d: Number.isFinite(known) && known > 0 ? known : undefined,
      });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(card));
      return;
    }
    // Toggle tentpole Event War Room mode live without restarting (auto-expires after hours).
    if (url.pathname === "/admin/war-room" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const enabled = url.searchParams.get("enabled") === "true";
      if (!enabled) {
        setWarRoomOverride({ enabled: false, eventName: "", games: [] });
      } else {
        const eventName = (url.searchParams.get("event") ?? "Gaming Tentpole").trim();
        const games = (url.searchParams.get("games") ?? "")
          .split(/[;|,]/)
          .map((g) => g.trim())
          .filter(Boolean);
        const hours = Math.max(1, Math.min(48, Number(url.searchParams.get("hours") ?? 8) || 8));
        const now = new Date();
        setWarRoomOverride({
          enabled: true,
          eventName,
          games,
          startedAtIso: now.toISOString(),
          untilIso: new Date(now.getTime() + hours * 3_600_000).toISOString(),
        });
      }
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, warRoom: currentWarRoomPolicy() }),
      );
      return;
    }
    if (url.pathname === "/admin/jobs" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, jobs: frontierScheduler?.snapshot() ?? [] }),
      );
      return;
    }
    if (url.pathname === "/admin/outliers" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readOutlierSnapshot(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/dub-queue" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readDubQueue(cfg.dataDir)) }),
      );
      return;
    }
    // Public auto-updating Sponsor Media Kit (no secrets exposed — live public channel stats only).
    // Off (owner, 2 Dec 2026): it named the owner's other channels and network on Pulse's public address.
    if (sponsorPagesOn() && url.pathname === "/sponsors" && req.method === "GET") {
      const [northStar, series, dubs] = await Promise.all([
        computeNorthStarScorecard(db, { dataDir: cfg.dataDir }),
        readSeriesMomentum(cfg.dataDir),
        readDubQueue(cfg.dataDir),
      ]);
      res
        .writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=300",
        })
        .end(renderSponsorMediaKitHtml({ northStar, series, dubs }));
      return;
    }
    if (sponsorPagesOn() && url.pathname === "/sponsors.json" && req.method === "GET") {
      const [northStar, series, dubs, compilations] = await Promise.all([
        computeNorthStarScorecard(db, { dataDir: cfg.dataDir }),
        readSeriesMomentum(cfg.dataDir),
        readDubQueue(cfg.dataDir),
        readMegaCompilations(cfg.dataDir),
      ]);
      res
        .writeHead(200, {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=300",
        })
        .end(
          JSON.stringify({
            network: "Orr Media Network",
            updatedAt: northStar.generatedAt,
            channels: [
              { name: "Pulse Gaming", niche: "Gaming News, Docs & 24/7 Live", languages: ["en", "es", "pt-BR", "de", "fr"] },
              { name: "The Lodge Between Quests", handle: "@LodgeBetweenQuests", niche: "2-Hour Bedtime Gaming Lore" },
              { name: "Orryy", url: "https://orryy.com", niche: "Scottish Bounce & Club Music" },
              { name: "Sleepy Empire & Sounds of Scotland", niche: "Long-Form Sleep & Ambient" },
            ],
            pulseGaming: {
              longPublished7d: northStar.kpis.longPublished7d,
              shortsPublished7d: northStar.kpis.shortsPublished7d,
              watchHours365d: northStar.kpis.watchHours365d,
              shortsHours365d: northStar.kpis.shortsHours365d,
              publicLiveArchives: northStar.kpis.publicLiveArchives,
              activeDubs: dubs.eligibleCount,
              topFranchises: series.franchises.slice(0, 6).map((f) => ({ franchise: f.franchise, momentumRatio: f.momentumRatio })),
              megaCompilationBlueprints: compilations.candidates.length,
            },
          }),
        );
      return;
    }
    if (url.pathname === "/admin/demand-gate" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const topic = url.searchParams.get("topic")?.trim();
      if (topic) {
        const verdict = await evaluateLongDemand({
          topic,
          game: url.searchParams.get("game")?.trim() || undefined,
          dataDir: cfg.dataDir,
        });
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({ ok: true, verdict }),
        );
        return;
      }
      const board = await buildDemandBackedLongBoard(cfg.dataDir);
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...board }),
      );
      return;
    }
    if (url.pathname === "/admin/thumb-file" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = String(url.searchParams.get("episode") ?? "").trim();
      const variant = String(url.searchParams.get("variant") ?? "").trim().toLowerCase();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(ep) || !/^(a|b|c)$/.test(variant)) {
        res.writeHead(400).end("Invalid episode or variant");
        return;
      }
      const pngPath = path.join(cfg.dataDir, "episodes", ep, "thumbs_ab", `variant_${variant}.png`);
      if (!fs.existsSync(pngPath)) {
        res.writeHead(404).end("Thumbnail variant not found");
        return;
      }
      res.writeHead(200, {
        "content-type": "image/png",
        "content-disposition": `inline; filename="${ep}_variant_${variant}.png"`,
      });
      fs.createReadStream(pngPath).pipe(res);
      return;
    }
    if (url.pathname === "/admin/dub-file" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = String(url.searchParams.get("episode") ?? "").trim();
      const lang = String(url.searchParams.get("lang") ?? "").trim();
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(ep) || !/^(es|pt-BR|de|fr)$/.test(lang)) {
        res.writeHead(400).end("Invalid episode or lang");
        return;
      }
      const mp3Path = path.join(cfg.dataDir, "dubs", ep, lang, `dub_${lang}.mp3`);
      if (!fs.existsSync(mp3Path)) {
        res.writeHead(404).end("Dub MP3 not found");
        return;
      }
      res.writeHead(200, {
        "content-type": "audio/mpeg",
        "content-disposition": `attachment; filename="${ep}_${lang}.mp3"`,
      });
      fs.createReadStream(mp3Path).pipe(res);
      return;
    }
    if (url.pathname === "/admin/binge-funnel" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readBingeFunnelQueue(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/tested-live" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readTestedLiveQueue(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/packaging-rescue" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readPackagingRescueReport(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/series" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readSeriesMomentum(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/comment-demand" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readCommentDemand(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/auto-localize" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readAutoLocalizeLedger(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/mega-compilations" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readMegaCompilations(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/winning-patterns" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readWinningPatterns(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/live-archives-ypp" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ ok: true, ...(await readLiveArchiveYppPlan(cfg.dataDir)) }),
      );
      return;
    }
    if (url.pathname === "/admin/qa-notes" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const days = Math.min(
        90,
        Math.max(1, Number(url.searchParams.get("days") ?? 21)),
      );
      const rows = await db.query(
        `SELECT e.id, e.lane, e.status, e.youtube_video_id, e.created_at, e.script_json->'youtube'->>'title' AS title,
                e.qa_json->'vision' AS vision, e.qa_json->'rubric' AS rubric, e.qa_json->'technical' AS technical, e.last_error,
                (SELECT json_agg(json_build_object('kind', v.kind, 'at', v.created_at, 'detail', v.detail) ORDER BY v.id)
                   FROM events v WHERE v.episode_id = e.id
                    AND v.kind IN ('narration_check','media_dropped','style_warnings','factcheck','rubric','rejected','stale_review','crosspost_failed','media_floor','pauses_tightened','captions_failed','comment_failed','localize_failed','approved')) AS events
           FROM episodes e
          WHERE e.created_at > now() - make_interval(days => $1)
          ORDER BY e.created_at DESC`,
        [days],
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(rows));
      return;
    }
    // Repair: finish an upload that was cut off (the video sits at "Processing will begin shortly") by
    // resuming its session, which sends only the bytes YouTube is missing. Reports the video's status.
    if (url.pathname === "/admin/resume-upload" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      if (!ep) return send(404, page("Not found", "<h1>No such episode</h1>"));
      const yt = services.youtube();
      const out: Record<string, unknown> = {
        id: ep.id,
        video: ep.youtube_video_id,
        session: Boolean(ep.upload_session_uri),
      };
      if (ep.youtube_video_id)
        out.before = await yt
          .status(ep.youtube_video_id)
          .catch((e) => String(e));
      if (ep.upload_session_uri) {
        const file = path.join(cfg.dataDir, "episodes", ep.id, "short.mp4");
        out.result = await yt
          .uploadToSession(ep.upload_session_uri, file)
          .then((videoId) => ({ ok: true, videoId }))
          .catch((e) => ({ ok: false, error: errorMessage(e) }));
        if (ep.youtube_video_id)
          out.after = await yt
            .status(ep.youtube_video_id)
            .catch((e) => String(e));
      }
      await logEvent(db, ep.id, "upload_resumed", out).catch(() => undefined);
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(out));
      return;
    }
    // Repair: YouTube has the whole file but its processing never started (stuck at "Processing will
    // begin shortly" for a day). The broken entry is set private (reversible; it plays for nobody) and the
    // same finished video is queued for a fresh upload, which the stub check will not adopt.
    // The remake (src/pipeline.ts prepareRemake): a long video keeps its narration and is made again.
    if (url.pathname === "/admin/remake" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      try {
        const out = await prepareRemake(
          services,
          url.searchParams.get("id") ?? "",
        );
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, ...out }));
      } catch (err) {
        res
          .writeHead(400, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    // Retry: a voiced episode that failed on a fault since fixed (15 Nov 2026: four Shorts lost to a render
    // bundle missing music beds) goes back to "voiced" with fresh attempts, keeping its script and voice.
    // One episode's written script, to be read before it is voiced or brought back (4 Dec 2026).
    if (url.pathname === "/admin/script" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      if (!ep) return send(404, page("Not found", "<h1>No such episode</h1>"));
      const { id, lane, status, slot_at, attempts, last_error, script_json } = ep;
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ id, lane, status, slot_at, attempts, last_error, script_json }));
      return;
    }
    // A long video's written script corrected line by line before it is voiced (src/adminretry.ts scriptEdit).
    if (url.pathname === "/admin/edit" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const bad = (code: number, error: string) =>
        res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error }));
      const raw = await new Promise<string | undefined>((resolve) => {
        let b = "";
        req.on("data", (c) => {
          b += c;
          if (b.length > 200_000) req.destroy();
        });
        req.on("end", () => resolve(b));
        req.on("close", () => resolve(b.length > 200_000 ? undefined : b));
      });
      if (raw === undefined) return void bad(413, "the edits are over 200,000 characters");
      let edits: unknown;
      try {
        edits = (JSON.parse(raw) as { edits?: unknown }).edits;
      } catch {
        return void bad(400, "the body is not valid JSON");
      }
      // Read after the body, and written only if nothing has moved since (the voice step writes script_json too).
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      if (!ep) return send(404, page("Not found", "<h1>No such episode</h1>"));
      const out = scriptEdit(ep, edits);
      if (!out.ok) return void bad(400, out.why);
      const done = await db.query(
        `UPDATE episodes SET script_json = $2, updated_at = now()
          WHERE id = $1 AND status = 'failed' AND script_json = $3::jsonb AND (assets_json->>'audio') IS NULL AND youtube_video_id IS NULL
          RETURNING id`,
        [ep.id, JSON.stringify(out.script), JSON.stringify(ep.script_json)],
      );
      if (!done.length) return void bad(409, "the episode changed while it was being edited; read it again");
      await logEvent(db, ep.id, "edited", { edits }).catch(() => undefined);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, edits: (edits as unknown[]).length }));
      return;
    }
    if (url.pathname === "/admin/retry" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      // rewrite=1: a failed episode that never reached the voice (stopped at writing, e.g. a spoiler or fact-check
      // door after a fix to the writer) is written again from its stored story (20 Nov 2026: the weekly explainer).
      // A rejected one too, voiced or not, unless it reached YouTube: its voice and assets go with the script
      // (25 Nov 2026: the Cyberpunk 2077 documentary, rejected for disputed lines, src/adminretry.ts).
      if (["rewrite", "recut", "revoice"].filter((k) => url.searchParams.get(k) === "1").length > 1) {
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: "one of rewrite, recut or revoice" }));
        return;
      }
      if (ep && url.searchParams.get("revoice") === "1" && ep.status !== "rejected" && !revoiceRetry(ep)) {
        res.writeHead(400, { "content-type": "application/json" }).end(
          JSON.stringify({ ok: false, error: "revoice=1 is for a rejected long video, or a failed one waiting to be voiced from its script" }),
        );
        return;
      }
      // revoice=1: a rejected long video whose narration came out wrong is voiced again from its script; its voice and
      // all made from it go (src/adminretry.ts rejectedRevoice). A failed one that never kept a voice needs no flag (below).
      if (ep && url.searchParams.get("revoice") === "1" && ep.status === "rejected") {
        const refuse = (code: number, error: string) =>
          res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error }));
        const can = rejectedRevoice(ep);
        if (!can.ok) return refuse(400, can.why);
        // A step may still be at work on it (rejecting mid-render is allowed): nothing logged for 45 minutes means nothing is.
        const [last] = await db.query<{ at: string | null }>(`SELECT max(created_at) AS at FROM events WHERE episode_id = $1`, [ep.id]);
        if (last?.at && Date.now() - new Date(last.at).getTime() < 45 * 60_000)
          return refuse(409, "something was logged on it in the last 45 minutes (the reject click counts too); try again once it has been quiet that long");
        // A slot still ahead may have gone to another video since it was rejected: never take it back. A passed one is LONG_RESLOT's.
        if (ep.slot_at && new Date(ep.slot_at).getTime() > Date.now()) {
          const [holder] = await db.query<{ id: string }>(
            `SELECT id FROM episodes WHERE slot_at = $1 AND id <> $2 AND status NOT IN ('failed','rejected') LIMIT 1`,
            [ep.slot_at, ep.id],
          );
          if (holder) return refuse(409, `its slot now belongs to ${holder.id}`);
        }
        // The 'retried' event starts its narration checks and narrator wait afresh (src/narratorwait.ts), so it comes first.
        await logEvent(db, ep.id, "retried", { after: ep.last_error ?? "", revoice: true, from: "rejected", cleared: [...REVOICE_CLEARED_COLUMNS] });
        const [moved] = await db.query<{ id: string }>(
          `UPDATE episodes SET status = 'scripted', attempts = 0, next_attempt_at = NULL, last_error = NULL, ${REVOICE_CLEARED_COLUMNS.map((c) => `${c} = NULL`).join(", ")}, updated_at = now()
            WHERE id = $1 AND status = 'rejected' AND youtube_video_id IS NULL RETURNING id`,
          [ep.id],
        );
        if (!moved) return refuse(409, "it is no longer rejected");
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, id: ep.id, revoice: true, from: "rejected", slot_at: ep.slot_at }));
        return;
      }
      const rewrite = ep && url.searchParams.get("rewrite") === "1" ? rewriteRetry(ep) : undefined;
      if (ep && rewrite && !rewrite.ok && ep.status === "rejected") {
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: rewrite.why }));
        return;
      }
      if (ep && rewrite?.ok) {
        const fail = (error: string) =>
          res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error }));
        if (rewrite.clearAssets) {
          // A writer may still be at work on an episode rejected mid-script (rejecting from "selected" is allowed): its
          // late "scripted" would land on the revived episode. Nothing logged for 45 minutes means nothing is running.
          const [last] = await db.query<{ at: string | null }>(
            `SELECT max(created_at) AS at FROM events WHERE episode_id = $1`,
            [ep.id],
          );
          if (last?.at && Date.now() - new Date(last.at).getTime() < 45 * 60_000)
            return fail("something was logged on it in the last 45 minutes (the reject click counts too); try again once it has been quiet that long");
          // Its slot was given up when it was rejected: never take it back from the episode that holds it now.
          if (ep.slot_at) {
            const [holder] = await db.query<{ id: string }>(
              `SELECT id FROM episodes WHERE slot_at = $1 AND id <> $2 AND status NOT IN ('failed','rejected') LIMIT 1`,
              [ep.slot_at, ep.id],
            );
            if (holder) return fail(`its slot now belongs to ${holder.id}`);
          }
        }
        const cleared = rewrite.clearAssets ? REWRITE_CLEARED_COLUMNS : (["script_json"] as const);
        // Only from the status just read, so a second click or a step moving it meanwhile changes nothing.
        const [moved] = await db.query<{ id: string }>(
          `UPDATE episodes SET status = 'selected', attempts = 0, next_attempt_at = NULL, last_error = NULL, ${cleared.map((c) => `${c} = NULL`).join(", ")} WHERE id = $1 AND status = $2 RETURNING id`,
          [ep.id, ep.status],
        );
        if (!moved) return fail(`it is no longer "${ep.status}"`);
        // A documentary's chapter checkpoint would bring the old chapters back: it goes too.
        clearDocCheckpoint(cfg.dataDir, ep.id);
        await logEvent(db, ep.id, "retried", {
          after: ep.last_error ?? "",
          rewrite: true,
          from: ep.status,
          ...(rewrite.clearAssets ? { cleared: [...cleared] } : {}),
        }).catch(() => undefined);
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, id: ep.id, rewrite: true, from: ep.status, slot_at: ep.slot_at }));
        return;
      }
      // recut=1: a long video the release gate rejected is cut again, its script and voice kept (src/adminretry.ts).
      if (ep && url.searchParams.get("recut") === "1") {
        const recut = recutAssets(ep);
        const refuse = (error: string) =>
          res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error }));
        if (!recut) return refuse("only a long video the release gate rejected, voiced and never uploaded, is cut again");
        // Its slot was given up when it was rejected: the same hour on the next free day, never another video's.
        // slot=<ISO time> names one instead: the hour may be planned for a lane that has not made its video yet.
        const asked = url.searchParams.get("slot");
        const named = asked ? new Date(asked) : undefined;
        if (named && !(named.getTime() > Date.now())) return refuse("slot must be a time still ahead");
        const slot =
          named ?? (ep.slot_at ? nextSameHour(new Date(ep.slot_at), new Date(), await takenSlots(db), cfg.timezone) : undefined);
        if (!fs.existsSync(path.join(episodeDir(cfg, ep.id), String(ep.assets_json?.audio)))) return refuse("its narration is no longer on disk");
        const [moved] = await db.query<{ id: string }>(
          `UPDATE episodes SET status = 'voiced', attempts = 0, next_attempt_at = NULL, last_error = NULL, qa_json = NULL, assets_json = $2, script_json = $4,
                  slot_at = COALESCE($3, slot_at), approved_by = NULL, approval_mode = NULL, approval_requested_at = NULL, upload_session_uri = NULL,
                  publish_at = NULL, youtube_status = NULL, updated_at = now()
            WHERE id = $1 AND status = 'rejected'
              AND NOT EXISTS (SELECT 1 FROM episodes o WHERE o.slot_at = $3 AND o.id <> $1 AND o.status NOT IN ('failed','rejected'))
            RETURNING id`,
          [ep.id, JSON.stringify(recut.assets), slot ?? null, JSON.stringify(recut.script)],
        );
        if (!moved) return refuse("it is no longer rejected, or another video holds that slot");
        await logEvent(db, ep.id, "retried", { after: ep.last_error ?? "", recut: true, slot_at: slot ?? null }).catch(() => undefined);
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, id: ep.id, recut: true, slot_at: slot ?? ep.slot_at, excluded: recut.assets.releaseRepair?.excludedFiles.length }));
        return;
      }
      // A written long video that failed only for want of a narrator is voiced from its script (src/adminretry.ts).
      if (ep && revoiceRetry(ep)) {
        const refuse = (error: string) =>
          res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error }));
        // A slot still ahead may have gone to another long video since this one failed: never take it back. A passed
        // slot is LONG_RESLOT's, and nothing else can be given it.
        if (ep.slot_at && new Date(ep.slot_at).getTime() > Date.now()) {
          const [holder] = await db.query<{ id: string }>(
            `SELECT id FROM episodes WHERE slot_at = $1 AND id <> $2 AND status NOT IN ('failed','rejected') LIMIT 1`,
            [ep.slot_at, ep.id],
          );
          if (holder) return refuse(`its slot now belongs to ${holder.id}`);
        }
        // The 'retried' event restarts its narrator wait (src/narratorwait.ts waitingSince), so it is written first and
        // must land. last_error stays, and no new long video is begun while this one waits (longUnfinished).
        await logEvent(db, ep.id, "retried", { after: ep.last_error ?? "", revoice: true });
        const [moved] = await db.query<{ id: string }>(
          `UPDATE episodes SET status = 'scripted', attempts = 0, next_attempt_at = NULL, updated_at = now() WHERE id = $1 AND status = 'failed' RETURNING id`,
          [ep.id],
        );
        if (!moved) return refuse("it is no longer failed");
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: true, id: ep.id, revoice: true, slot_at: ep.slot_at }));
        return;
      }
      if (!ep || ep.status !== "failed" || !ep.assets_json?.audio) {
        res.writeHead(400, { "content-type": "application/json" }).end(
          JSON.stringify({
            ok: false,
            error:
              "only a failed episode that was already voiced, or a written long video that only lacked a narrator, can be retried",
          }),
        );
        return;
      }
      // The footage gate's one richer gathering starts afresh (new footage may have arrived since), and the plan is redone.
      const assets = { ...ep.assets_json } as Record<string, unknown>;
      delete assets.rich;
      delete assets.plan;
      // fresh=1: all gathered media goes too and is gathered again (15 Nov 2026: the Bully Short's media was another
      // game's, so swapping single clips could never fix it).
      if (url.searchParams.get("fresh") === "1") {
        delete assets.images;
        delete assets.clips;
        // The stored Steam match names the game the gather searches for; a wrong one ("Bully Beatdown") would be
        // found again, so it is looked up afresh from the script's game.
        delete assets.steam;
      }
      await db.query(
        `UPDATE episodes SET status = 'voiced', attempts = 0, next_attempt_at = NULL, last_error = NULL, assets_json = $2 WHERE id = $1`,
        [ep.id, JSON.stringify(assets)],
      );
      await logEvent(db, ep.id, "retried", {
        after: ep.last_error ?? "",
      }).catch(() => undefined);
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ ok: true, id: ep.id }));
      return;
    }
    // A corrected title (15 Nov 2026: "Bully: Why It 2's canceled plans..." went out from a title-rewrite bug): the
    // stored script's title changes, and a video already on YouTube is retitled there (snippet only, privacy untouched;
    // refused when the live title is not the one we uploaded, so a hand edit is never overwritten).
    if (url.pathname === "/admin/retitle" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      const title = (url.searchParams.get("title") ?? "").trim();
      if (!ep?.script_json?.youtube || !title || title.length > 100) {
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: "needs an episode with a script and a title of 1-100 characters" }));
        return;
      }
      const was = ep.script_json.youtube.title;
      let youtube = "not uploaded";
      if (ep.youtube_video_id) {
        // The upload step may restyle the title (Title Case), so the live title can differ from the stored one;
        // expected= names the live title outright.
        const expected = (url.searchParams.get("expected") ?? "").trim() || was;
        await services.youtube().retitle(ep.youtube_video_id, expected, title);
        youtube = "retitled";
      }
      const script = { ...ep.script_json, youtube: { ...ep.script_json.youtube, title } };
      await db.query(`UPDATE episodes SET script_json = $2 WHERE id = $1`, [ep.id, JSON.stringify(script)]);
      await logEvent(db, ep.id, "retitled", { from: was, to: title, youtube }).catch(() => undefined);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, from: was, to: title, youtube }));
      return;
    }
    // Rewrites a comment the channel already posted (a broken template pin, 18 Nov): find= must match the live
    // comment's text, so only the comment meant is touched.
    if (url.pathname === "/admin/edit-comment" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const video = (url.searchParams.get("video") ?? "").trim();
      const find = (url.searchParams.get("find") ?? "").trim();
      const text = (url.searchParams.get("text") ?? "").trim();
      const json = (code: number, body: unknown) =>
        res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
      if (!video || find.length < 8 || !text || text.length > 1000 || /—/.test(text))
        return json(400, { ok: false, error: "needs video, find (8+ characters) and text (1-1000, no em dash)" });
      const yt = services.youtube();
      const hits = (await yt.listComments(video)).filter((c) => c.text.includes(find));
      if (hits.length !== 1)
        return json(409, { ok: false, error: `expected one comment containing that text, found ${hits.length}` });
      await yt.updateComment(hits[0]!.id, text);
      log("info", "comment edited", { video, from: hits[0]!.text.slice(0, 200), to: text.slice(0, 200) });
      return json(200, { ok: true, from: hits[0]!.text, to: text });
    }
    // A correction (19 Nov 2026: three Shorts had a wrong fact): post=1 adds a new comment from the channel;
    // find=&replace= changes those words in the video's description (every language), exactly one match required.
    if (url.pathname === "/admin/correct" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const video = (url.searchParams.get("video") ?? "").trim();
      const text = (url.searchParams.get("text") ?? "").trim();
      const find = url.searchParams.get("find") ?? "";
      const replace = url.searchParams.get("replace") ?? "";
      const json = (code: number, body: unknown) =>
        res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
      if (!/^[\w-]{11}$/.test(video) || /—/.test(text + replace))
        return json(400, { ok: false, error: "needs an 11-character video id, and no em dash" });
      const yt = services.youtube();
      const out: Record<string, unknown> = { ok: true };
      if (find) {
        if (find.length < 6 || replace.length > 500) return json(400, { ok: false, error: "find needs 6+ characters" });
        let bad = "";
        const changed = await yt.rewriteDescriptions(video, (d, lang) => {
          const n = d.split(find).length - 1;
          if (n === 0) return d;
          if (n > 1) bad = `${lang}: ${n} matches`;
          return n === 1 ? d.replace(find, replace) : d;
        });
        if (bad) return json(409, { ok: false, error: bad, changed });
        out.descriptions = changed;
      }
      if (url.searchParams.get("post") === "1") {
        if (!text || text.length > 1000) return json(400, { ok: false, error: "text 1-1000 characters" });
        out.comment = await yt.insertComment(video, text);
      }
      log("info", "correction", { video, ...out });
      return json(200, out);
    }
    if (url.pathname === "/admin/reupload" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const ep = await getEpisode(db, url.searchParams.get("id") ?? "");
      if (!ep?.youtube_video_id)
        return send(404, page("Not found", "<h1>No uploaded episode</h1>"));
      const yt = services.youtube();
      const st = await yt.status(ep.youtube_video_id).catch(() => undefined);
      if (
        st &&
        (st.processingStatus === "succeeded" || (st.partsProcessed ?? 0) > 0)
      )
        return send(
          409,
          page(
            "Processing",
            "<h1>That video is processing normally; nothing to repair.</h1>",
          ),
        );
      await yt
        .setPrivacy(ep.youtube_video_id, "private")
        .catch(() => undefined);
      await db.query(
        `UPDATE episodes SET status = 'uploading', youtube_video_id = NULL, upload_session_uri = NULL, attempts = 1, next_attempt_at = NULL, publish_at = NULL WHERE id = $1`,
        [ep.id],
      );
      await logEvent(db, ep.id, "reupload", {
        stuck: ep.youtube_video_id,
        status: st,
      });
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ ok: true, stuck: ep.youtube_video_id }));
      return;
    }
    // The latest daily community post (question, caption, picture on disk), for the YouTube Community tab.
    if (url.pathname === "/admin/engage-latest" && req.method === "GET") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const [row] = await db.query<{
        id: number;
        created_at: string;
        detail: any;
      }>(
        `SELECT id, created_at, detail FROM events WHERE kind = 'engage_post' AND detail ? 'question' AND NOT detail ? 'skipped' ORDER BY id DESC LIMIT 1`,
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(row ?? null));
      return;
    }
    if (
      (url.pathname === "/admin/export" ||
        (url.pathname === "/routine/export" && routineAllowed(req))) &&
      req.method === "GET"
    ) {
      if (url.pathname.startsWith("/admin/") && !isAdmin())
        return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const days = Math.min(
        120,
        Math.max(1, Number(url.searchParams.get("days") ?? 30)),
      );
      const rows = await db.query(
        `SELECT e.id, e.lane, e.youtube_video_id, coalesce(e.publish_at, e.updated_at) AS live_at, e.script_json,
                e.assets_json->'durationSeconds' AS duration, e.assets_json->'voice' AS voice, e.qa_json->'rubric' AS rubric,
                (SELECT json_agg(json_build_object('label', m.label, 'views', m.views, 'likes', m.likes, 'comments', m.comments, 'raw', m.raw))
                   FROM video_metrics m WHERE m.episode_id = e.id) AS metrics
           FROM episodes e
          WHERE e.status = 'published' AND e.youtube_video_id IS NOT NULL AND coalesce(e.publish_at, e.updated_at) > now() - make_interval(days => $1)
          ORDER BY live_at DESC`,
        [days],
      );
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(rows));
      return;
    }
    // The one-off series playlist backfill (src/seriesplaylists.ts, src/tools/series-playlists.ts): files public
    // videos in their playlists, skipping what is already there. A dry run unless apply=1. Never changes a video.
    if (url.pathname === "/admin/series-playlists" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      const report = await seriesBackfill({
        db,
        cfg,
        now: () => new Date(),
        yt: services.youtube(),
        apply: url.searchParams.get("apply") === "1",
        max: Number(url.searchParams.get("max") ?? 40),
      });
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(report));
      return;
    }
    // The series channel page (src/channelpage.ts, src/tools/channel-page.ts): banner, description, featured Short,
    // the two new series playlists and the shelf order. Reads only unless apply=1 and SERIES_CHANNEL_PAGE is on.
    if (url.pathname === "/admin/channel-page" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      try {
        const token = await accessToken(db, oauthConfig(cfg));
        const banner = path.join(
          path.dirname(fileURLToPath(import.meta.url)),
          "..",
          "brand",
          "final",
          SERIES_BANNER_FILE,
        );
        const yt = services.youtube() as unknown as {
          findOrCreatePlaylist: (
            t: string,
            d: string,
          ) => Promise<{ id: string; created: boolean }>;
        };
        const report = await channelPage({
          cfg,
          now: new Date(),
          apply: url.searchParams.get("apply") === "1",
          bannerFile: fs.existsSync(banner) ? banner : null,
          held: await publishHeld(db),
          yt: {
            findOrCreatePlaylist: (t, d) => yt.findOrCreatePlaylist(t, d),
            findPlaylist: (t) => findPlaylistId(token, t),
            listSections: () => listChannelSections(token),
            putSection: (op) => putPlaylistSection(token, op),
            setText: async (o) => {
              await setChannelText(token, o);
            },
            setBanner: async (file) => {
              await setChannelBanner(token, file);
            },
          },
        });
        if (report.applied.length)
          await logEvent(db, null, "channel_page", {
            applied: report.applied,
            errors: report.errors,
          });
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify(report));
      } catch (err) {
        res
          .writeHead(500, { "content-type": "application/json" })
          .end(JSON.stringify({ ok: false, error: errorMessage(err) }));
      }
      return;
    }
    if (url.pathname === "/unpause" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      await clearSelectionPause(db);
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ ok: true, unpaused: true }));
      return;
    }
    // One click on this PC: no key needed when the request comes from the PC itself, not through the tunnel.
    const fromThisPc =
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(
        req.headers.host ?? "",
      ) &&
      !req.headers["cf-connecting-ip"] &&
      !req.headers["cf-ray"];
    // Bluesky: a form on this PC only. The handle and app password go straight from the owner's browser
    // to the login file (owner-only, outside the repo); they are never logged or shown again.
    if (
      (url.pathname === "/connect" &&
        url.searchParams.get("account") === "bluesky") ||
      url.pathname === "/connect/bluesky"
    ) {
      if (!fromThisPc)
        return send(
          403,
          page(
            "Forbidden",
            "<h1>Open http://localhost:8080/connect?account=bluesky on the PC running the factory.</h1>",
          ),
        );
      if (req.method === "POST") {
        const raw = await new Promise<string>((resolve) => {
          let b = "";
          req.on("data", (c) => (b = (b + c).slice(0, 4000)));
          req.on("end", () => resolve(b));
        });
        const form = new URLSearchParams(raw);
        const identifier = (form.get("handle") ?? "").trim().replace(/^@/, "");
        const appPassword = (form.get("password") ?? "").trim();
        const { checkBluesky } = await import("./social/platforms.ts");
        if (
          !identifier ||
          !appPassword ||
          !(await checkBluesky({ identifier, appPassword }))
        )
          return send(
            200,
            page(
              "Bluesky",
              `<h1>Bluesky did not accept that handle and app password.</h1><p>Nothing was saved. <a href="/connect?account=bluesky" style="font-size:22px">Try again</a></p>`,
            ),
          );
        fs.mkdirSync(path.dirname(cfg.blueskyLoginPath), { recursive: true });
        fs.writeFileSync(
          cfg.blueskyLoginPath,
          JSON.stringify({ identifier, appPassword }),
          { mode: 0o600 },
        );
        log("info", "bluesky connected", { handle: identifier });
        return send(
          200,
          page(
            "Bluesky connected",
            `<h1>Bluesky is connected as @${esc(identifier)}.</h1><p>New Shorts will follow to Bluesky about 20 minutes after YouTube. You can close this tab.</p>`,
          ),
        );
      }
      return send(
        200,
        page(
          "Connect Bluesky",
          `<h1>Connect Bluesky</h1>
<p>Use an <b>app password</b> (Bluesky: Settings, Privacy and security, App passwords, Add), never your account password.</p>
<form method="post" action="/connect/bluesky" style="font-size:20px">
<p><label>Handle<br><input name="handle" placeholder="pulsegmg.bsky.social" style="font-size:20px;width:22em" autocomplete="off"></label></p>
<p><label>App password<br><input name="password" type="password" placeholder="xxxx-xxxx-xxxx-xxxx" style="font-size:20px;width:22em" autocomplete="off"></label></p>
<p><button type="submit" style="font-size:22px">Connect</button></p></form>`,
        ),
      );
    }
    // Facebook and Instagram: Meta's sign-in for the Pulse app with posting, numbers and comments, then a
    // never-expiring page token saved beside the other logins (src/social/metaConnect.ts). It replaces the .env
    // tokens at once, without a restart.
    if (
      url.pathname === "/connect" &&
      url.searchParams.get("account") === "meta"
    ) {
      if (!fromThisPc && !isAdmin())
        return send(
          403,
          page(
            "Forbidden",
            "<h1>Open http://localhost:8080/connect?account=meta on the PC running the factory.</h1>",
          ),
        );
      if (!cfg.facebookAppId || !cfg.facebookAppSecret)
        return send(
          500,
          page(
            "Missing app",
            "<h1>FACEBOOK_APP_ID and FACEBOOK_APP_SECRET are not set.</h1>",
          ),
        );
      const { metaAuthorizeUrl } = await import("./social/metaConnect.ts");
      const nonce = crypto.randomBytes(12).toString("hex");
      const state = `${nonce}.${signToken(`meta:${nonce}`, cfg.appSecret, 3600)}`;
      res.writeHead(302, { location: metaAuthorizeUrl(cfg, state) }).end();
      return;
    }
    if (url.pathname === "/oauth/meta") {
      const [nonce, ...rest] = (url.searchParams.get("state") ?? "").split(".");
      if (
        !nonce ||
        !verifyToken(`meta:${nonce}`, rest.join("."), cfg.appSecret)
      )
        return send(
          403,
          page(
            "Bad state",
            "<h1>Sign-in check failed. Start again from /connect?account=meta.</h1>",
          ),
        );
      const code = url.searchParams.get("code");
      if (!code)
        return send(
          400,
          page(
            "No code",
            `<h1>Facebook returned: ${esc(url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "no code")}</h1><p>Nothing was changed.</p>`,
          ),
        );
      try {
        const m = await import("./social/metaConnect.ts");
        const login = await m.finishMetaLogin(cfg, code);
        m.saveMetaLogin(cfg.metaLoginPath, login);
        applyMetaLogin(cfg, login);
        log("info", "meta connected", {
          page: login.pageId,
          instagram: Boolean(login.instagramAccountId),
          granted: login.granted,
          declined: login.declined,
        });
        return send(
          200,
          page("Facebook and Instagram connected", m.metaResultHtml(login)),
        );
      } catch (err) {
        return send(
          200,
          page(
            "Facebook",
            `<h1>Facebook sign-in did not finish.</h1><p>${esc(errorMessage(err))}</p><p>Nothing was changed. <a href="/connect?account=meta" style="font-size:22px">Try again</a></p>`,
          ),
        );
      }
    }
    // Threads: Meta's sign-in for the Threads profile, then a 60-day token the factory renews itself.
    if (
      url.pathname === "/connect" &&
      url.searchParams.get("account") === "threads"
    ) {
      if (!fromThisPc && !isAdmin())
        return send(
          403,
          page(
            "Forbidden",
            "<h1>Open http://localhost:8080/connect?account=threads on the PC running the factory.</h1>",
          ),
        );
      // The Threads app's ID and secret come through a form on this PC (saved owner-only beside the other
      // logins), so the owner never edits a settings file or pastes a secret into a chat.
      if (req.method === "POST") {
        const raw = await new Promise<string>((resolve) => {
          let b = "";
          req.on("data", (c) => (b = (b + c).slice(0, 4000)));
          req.on("end", () => resolve(b));
        });
        const form = new URLSearchParams(raw);
        const id = (form.get("app_id") ?? "").trim();
        const secret = (form.get("app_secret") ?? "").trim();
        if (!/^\d{6,30}$/.test(id) || secret.length < 16)
          return send(
            200,
            page(
              "Threads",
              `<h1>That doesn't look like a Threads app ID and secret.</h1><p>Nothing was saved. <a href="/connect?account=threads" style="font-size:22px">Try again</a></p>`,
            ),
          );
        fs.mkdirSync(path.dirname(threadsAppFile(cfg)), { recursive: true });
        fs.writeFileSync(threadsAppFile(cfg), JSON.stringify({ id, secret }), {
          mode: 0o600,
        });
        res.writeHead(302, { location: "/connect?account=threads" }).end();
        return;
      }
      const app = threadsApp(cfg);
      if (!app)
        return send(
          200,
          page(
            "Connect Threads",
            `<h1>Connect Threads, step 1 of 2</h1>
<p>Paste the <b>Threads app ID</b> and <b>Threads app secret</b> from developers.facebook.com (your app, Use cases, Access the Threads API, Settings).</p>
<form method="post" action="/connect?account=threads" style="font-size:20px">
<p><label>Threads app ID<br><input name="app_id" style="font-size:20px;width:22em" autocomplete="off"></label></p>
<p><label>Threads app secret<br><input name="app_secret" type="password" style="font-size:20px;width:22em" autocomplete="off"></label></p>
<p><button type="submit" style="font-size:22px">Save and continue</button></p></form>`,
          ),
        );
      const nonce = crypto.randomBytes(12).toString("hex");
      const state = `${nonce}.${signToken(`threads:${nonce}`, cfg.appSecret, 3600)}`;
      const redirect = `${(cfg.siteUrl || cfg.publicUrl).replace(/\/$/, "")}/oauth/threads`;
      const q = new URLSearchParams({
        client_id: app.id,
        redirect_uri: redirect,
        scope:
          "threads_basic,threads_content_publish,threads_manage_insights,threads_read_replies",
        response_type: "code",
        state,
      });
      res
        .writeHead(302, {
          location: `https://threads.net/oauth/authorize?${q}`,
        })
        .end();
      return;
    }
    if (url.pathname === "/oauth/threads") {
      const [nonce, ...rest] = (url.searchParams.get("state") ?? "").split(".");
      if (
        !nonce ||
        !verifyToken(`threads:${nonce}`, rest.join("."), cfg.appSecret)
      )
        return send(
          403,
          page(
            "Bad state",
            "<h1>Sign-in check failed. Start again from /connect?account=threads.</h1>",
          ),
        );
      const code = url.searchParams.get("code");
      if (!code)
        return send(
          400,
          page(
            "No code",
            `<h1>Threads returned: ${esc(url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "no code")}</h1>`,
          ),
        );
      try {
        const redirect = `${(cfg.siteUrl || cfg.publicUrl).replace(/\/$/, "")}/oauth/threads`;
        const shortRes = await fetch(
          "https://graph.threads.net/oauth/access_token",
          {
            method: "POST",
            body: new URLSearchParams({
              client_id: threadsApp(cfg)?.id ?? "",
              client_secret: threadsApp(cfg)?.secret ?? "",
              grant_type: "authorization_code",
              redirect_uri: redirect,
              code,
            }),
          },
        );
        // The user id is read from the text: it is past 2^53, so JSON.parse would round its last digits.
        const shortText = await shortRes.text();
        const short = JSON.parse(shortText) as any;
        const userId =
          shortText.match(/"user_id"\s*:\s*"?(\d+)/)?.[1] ??
          String(short?.user_id);
        if (!short?.access_token)
          throw new Error(JSON.stringify(short?.error ?? short).slice(0, 300));
        const long = await fetch(
          `https://graph.threads.net/access_token?grant_type=th_exchange_token&client_secret=${encodeURIComponent(threadsApp(cfg)?.secret ?? "")}&access_token=${encodeURIComponent(short.access_token)}`,
        ).then((r) => r.json() as Promise<any>);
        if (!long?.access_token)
          throw new Error(JSON.stringify(long?.error ?? long).slice(0, 300));
        fs.mkdirSync(path.dirname(cfg.threadsLoginPath), { recursive: true });
        fs.writeFileSync(
          cfg.threadsLoginPath,
          JSON.stringify({
            userId,
            token: long.access_token,
            refreshedAt: new Date().toISOString(),
          }),
          { mode: 0o600 },
        );
        log("info", "threads connected", { user: userId });
        return send(
          200,
          page(
            "Threads connected",
            "<h1>Threads is connected.</h1><p>New Shorts will follow to Threads about 45 minutes after YouTube. You can close this tab.</p>",
          ),
        );
      } catch (err) {
        return send(
          200,
          page(
            "Threads",
            `<h1>Threads sign-in did not finish.</h1><p>${esc(errorMessage(err))}</p><p>Nothing was saved.</p>`,
          ),
        );
      }
    }
    if (url.pathname === "/connect" || url.pathname === "/oauth/start") {
      if (!isAdmin() && !(url.pathname === "/connect" && fromThisPc))
        return send(
          403,
          page(
            "Forbidden",
            "<h1>Open http://localhost:8080/connect on the PC running the factory.</h1>",
          ),
        );
      if (!cfg.googleClientId)
        return send(
          500,
          page(
            "Missing client",
            "<h1>Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.</h1>",
          ),
        );
      // A second account (the twin channel) rides in the nonce, so the callback knows which login it is.
      const account = (url.searchParams.get("account") ?? "")
        .replace(/[^a-z]/g, "")
        .slice(0, 2);
      const nonce = `${crypto.randomBytes(12).toString("hex")}${account ? `-${account}` : ""}`;
      const state = `${nonce}.${signToken(`oauth:${nonce}`, cfg.appSecret, 4 * 3600)}`;
      res
        .writeHead(302, { location: consentUrl(oauthConfig(cfg), state) })
        .end();
      return;
    }
    // Community post images: public so Facebook and Instagram can fetch them.
    const engageImg = url.pathname.match(
      /^\/engage\/(\d{4}-\d{2}-\d{2})\/(post_\d+\.jpg)$/,
    );
    if (engageImg && req.method === "GET") {
      const file = path.join(
        cfg.dataDir,
        "engage",
        engageImg[1]!,
        engageImg[2]!,
      );
      if (!fs.existsSync(file))
        return send(404, page("Not found", "<h1>Not found</h1>"));
      res.writeHead(200, {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=86400",
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
    // Every photo and clip in a video, with its author, licence and source.
    const credits = url.pathname.match(/^\/credits\/([\w-]{4,64})$/);
    if (credits && req.method === "GET") {
      const ep = await getEpisode(db, credits[1]!);
      if (!ep?.assets_json)
        return send(
          404,
          page("Not found", "<h1>No credits for that video.</h1>"),
        );
      const rows = [
        ...(ep.assets_json.images ?? []),
        ...(ep.assets_json.clips ?? []),
      ]
        .map((m) => m.provenance)
        .filter((p, i, a): p is string => Boolean(p) && a.indexOf(p) === i)
        .map(
          (p) =>
            `<li>${esc(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" rel="nofollow noopener">$1</a>')}</li>`,
        )
        .join("");
      return send(
        200,
        page(
          `Credits: ${esc(ep.script_json?.headline ?? ep.id)}`,
          `<h1>Credits: ${esc(ep.script_json?.headline ?? ep.id)}</h1><ul>${rows}</ul><p><a href="/news">Pulse Gaming News</a></p>`,
        ),
      );
    }
    // A video's shop page: public, read-only, each product in the viewer's own Amazon store.
    const shop = url.pathname.match(/^\/shop\/([\w-]{4,64})$/);
    if (shop && req.method === "GET") {
      const ep = await getEpisode(db, shop[1]!);
      if (!ep?.script_json)
        return send(404, page("Not found", "<h1>No shop for that video.</h1>"));
      const products = productsFor(ep.script_json, ep.lane === "free");
      const country = String(req.headers["cf-ipcountry"] ?? "");
      await logEvent(db, ep.id, "shop_view", { country }).catch(
        () => undefined,
      );
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, max-age=300",
      });
      res.end(
        page(
          `Shop: ${esc(ep.script_json.headline)}`,
          shopPageHtml({
            title: ep.script_json.headline,
            products,
            tags: affiliateTags(cfg, ep.id),
            country,
          }),
        ),
      );
      return;
    }
    if (url.pathname === "/oauth/callback") {
      const [nonce, ...rest] = (url.searchParams.get("state") ?? "").split(".");
      if (
        !nonce ||
        !verifyToken(`oauth:${nonce}`, rest.join("."), cfg.appSecret)
      )
        return send(
          403,
          page("Bad state", "<h1>OAuth state check failed. Start again.</h1>"),
        );
      const code = url.searchParams.get("code");
      if (!code)
        return send(
          400,
          page(
            "No code",
            `<h1>Google returned: ${esc(url.searchParams.get("error") ?? "no code")}</h1>`,
          ),
        );
      try {
        // A one-off network drop must not waste the owner's clicks: the code stays valid for a few minutes.
        let exchanged: Awaited<ReturnType<typeof exchangeCode>> | undefined;
        for (let attempt = 1; !exchanged; attempt++) {
          try {
            exchanged = await exchangeCode(oauthConfig(cfg), code);
          } catch (err) {
            if (
              attempt >= 4 ||
              !/fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket/i.test(
                `${errorMessage(err)} ${(err as any)?.cause?.code ?? ""}`,
              )
            )
              throw err;
            log("warn", "oauth exchange retry", {
              attempt,
              error: errorMessage(err),
            });
            await new Promise((r) => setTimeout(r, attempt * 2000));
          }
        }
        const { refreshToken, scope } = exchanged;
        const account = nonce.includes("-") ? nonce.split("-")[1]! : "";
        const expectedChannel = account
          ? account === cfg.twinLanguage
            ? cfg.twinChannelId
            : ""
          : cfg.youtubeChannelId;
        const connectAgain = account
          ? `/connect?account=${account}`
          : "/connect";
        if (account && !expectedChannel)
          return send(
            200,
            page(
              "Unknown account",
              `<h1>No channel is set up for "${esc(account)}".</h1><p>Set TWIN_LANGUAGE and TWIN_YOUTUBE_CHANNEL_ID first. Nothing was changed.</p>`,
            ),
          );
        // Brand accounts on Google's chooser often carry old names: check the channel itself before saving.
        // The check must succeed and match; a lookup that fails keeps the working login (audit, 24 Oct 2026).
        if (expectedChannel) {
          const ch = await channelOf(refreshToken, oauthConfig(cfg)).catch(
            () => undefined,
          );
          if (!ch)
            return send(
              200,
              page(
                "Could not check the channel",
                `<h1>Google did not say which channel that was.</h1><p>Nothing was changed; the existing login stays. <a href="${connectAgain}" style="font-size:22px">Try again</a></p>`,
              ),
            );
          if (ch.id !== expectedChannel)
            return send(
              200,
              page(
                "Wrong channel",
                `<h1>That was the wrong account.</h1><p>You picked <b>${esc(ch.title)}</b>, which is not ${account ? "the twin channel" : "Pulse Gaming News"}. Nothing was changed.</p><p><a href="${connectAgain}" style="font-size:22px">Try again and pick a different account</a></p>`,
              ),
            );
        }
        await saveRefreshToken(db, oauthConfig(cfg), refreshToken, account);
        clearTokenCache();
        if (account) {
          await logEvent(db, null, "youtube_connected", { scope, account });
          await services.notify({
            content: `✅ The ${account.toUpperCase()} twin channel is connected: translated Shorts start with the next one that goes public.`,
          });
          return send(
            200,
            page(
              "Connected",
              `<h1>✅ Twin channel connected.</h1><p>Translated Shorts will start with the next one that goes public. You can close this tab.</p>`,
            ),
          );
        }
        await clearSelectionPause(db); // the usual cause of a pause is a dead YouTube token
        await logEvent(db, null, "youtube_connected", { scope });
        const missing = ["youtube.force-ssl", "yt-analytics.readonly"].filter(
          (x) => !scope.includes(x),
        );
        await services.notify({
          content: missing.length
            ? `⚠️ YouTube reconnected but Google left out: ${missing.join(", ")}. Run the connect again and tick every box.`
            : "✅ YouTube fully connected: captions, pinned comments, analytics and thumbnails are on.",
        });
        return send(
          200,
          page(
            "Connected",
            missing.length
              ? `<h1>Almost: one box was left unticked.</h1><p>Google did not grant ${esc(missing.join(", "))}. <a href="/connect">Try again</a> and tick every box on the Google screen.</p>`
              : `<h1>✅ YouTube connected.</h1><p>Captions, pinned comments, analytics and thumbnails are now on. You can close this tab.</p>`,
          ),
        );
      } catch (err) {
        log("error", "oauth callback failed", { error: errorMessage(err) });
        return send(
          500,
          page(
            "Failed",
            `<h1>Token exchange failed</h1><p>${esc(errorMessage(err))}</p><p><a href="/connect" style="font-size:22px">Try again</a></p>`,
          ),
        );
      }
    }

    if (url.pathname === "/episodes") {
      // The factory's own status needs the admin key; visitors go to the website.
      if (!isAdmin()) {
        res.writeHead(302, { location: "/" }).end();
        return;
      }
      const rows = await listEpisodes(db, 30);
      const tr = rows
        .map(
          (e) =>
            `<tr><td>${e.created_at ? new Date(e.created_at).toISOString().slice(0, 16).replace("T", " ") : ""}</td><td><b>${e.status}</b></td><td>${esc(e.script_json?.youtube.title ?? e.story_json.headline)}${
              e.youtube_video_id
                ? ` · <a href="https://youtube.com/shorts/${e.youtube_video_id}">YouTube</a>`
                : ""
            }${e.last_error ? `<br><small>${esc(e.last_error.slice(0, 200))}</small>` : ""}</td></tr>`,
        )
        .join("");
      return send(
        200,
        page(
          "Pulse Factory",
          `<h1>Episodes</h1><p>Last run: ${state.lastTick ?? "starting up (first run begins about 15 seconds after start, then every few minutes)"}</p>${
            state.lastError
              ? `<p style="color:#ff6b6b">Last run failed: ${esc(state.lastError)}</p>`
              : ""
          }${rows.length ? `<table>${tr}</table>` : "<p>No episodes yet. The first one appears once a story is picked; a Short takes about 5-10 minutes to make.</p>"}`,
        ),
      );
    }

    if (url.pathname === "/tick" && req.method === "POST") {
      if (!isAdmin()) return send(403, page("Forbidden", "<h1>Forbidden</h1>"));
      void runTick(services, state);
      return send(202, page("Tick", "<h1>Tick started.</h1>"));
    }

    send(404, page("Not found", "<h1>Not found</h1>"));
  };
}

let running = false;
/** The long lane as the watchdog sees it (src/longlane.ts): when this process started, what it last reported. */
const laneState = {
  startedAt: new Date().toISOString(),
  lastLongTick: undefined as string | undefined,
  stallReported: undefined as string | undefined,
  longTicking: false,
  rendering: false,
  uploading: false,
};
async function runTick(
  services: Services,
  state: { lastTick?: string; lastError?: string; lastLongTick?: string },
): Promise<void> {
  if (running) return;
  running = true;
  try {
    const r = await tick(services);
    state.lastTick = new Date().toISOString();
    state.lastError = undefined;
    if (r.ran && services.cfg.healthcheckPingUrl)
      await fetch(services.cfg.healthcheckPingUrl).catch(() => undefined);
    // The long lane's watchdog: a long tick not completed for LONG_TICK_STALL_MINUTES while no render or
    // upload is running is reported and its lease released, so the next pass can run. Never kills a render.
    laneState.lastLongTick = state.lastLongTick;
    laneState.longTicking = runningLong;
    laneState.rendering = activeRenders() > 0;
    laneState.uploading = activeUploads() > 0;
    await watchLongLane({
      db: services.db,
      now: new Date(),
      // Never under a healthy build's length (planning, the 3D clip wait, the render): the 3D wait is not a render.
      stallMinutes: longStuckMinutes({
        maxMinutes: services.cfg.longTickStallMinutes,
        blenderOn: services.cfg.blender.on,
        blenderWaitMinutes: services.cfg.blender.waitMinutes,
        renderMinutes: longRenderMinutes(),
      }),
      state: laneState,
      notify: (m) => services.notify(m),
      reset: () => {
        runningLong = false;
      },
    }).catch((err) =>
      log("warn", "long lane watchdog failed", { error: errorMessage(err) }),
    );
  } catch (err) {
    state.lastError = errorMessage(err);
    log("error", "tick crashed", { error: state.lastError });
  } finally {
    running = false;
  }
}

/** The long-form lane on the same clock, never awaited by the Shorts tick (src/pipeline.ts tickLong). */
let runningLong = false;
async function runLongTick(
  services: Services,
  state: { lastLongTick?: string },
): Promise<void> {
  if (runningLong) return;
  runningLong = true;
  try {
    await tickLong(services);
    state.lastLongTick = new Date().toISOString();
  } catch (err) {
    log("error", "long-form tick crashed", { error: errorMessage(err) });
  } finally {
    runningLong = false;
  }
}

/** Once a day after the publish window, shout if no Short went out in the last 26 hours (src/noshortalert.ts). */
async function deadMansSwitch(db: Db, cfg: Config, now: Date): Promise<void> {
  // Claimed before the alert is built: a failed post costs that day's alert (logged), never a repeat per restart.
  if (!(await claimNoShortCheck(db, cfg.publishWindowEndUtc, now))) return;
  const note = await noShortAlert(db, now);
  if (note) await alert(cfg.discordWebhookUrl, note.title, note.detail);
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  if (!cfg.appSecret) throw new Error("APP_SECRET is required");
  const db = await openDb(cfg.databaseUrl, cfg.dataDir);
  const applied = await migrate(db);
  // One process runs this factory: any lease on the table was left by a process that died mid-tick
  // (a restart during a render) and would otherwise block every tick, Shorts or long-form, until it expired.
  const stale = await db.query<{ name: string }>(
    `DELETE FROM leases RETURNING name`,
  );
  if (stale.length)
    log("warn", "stale leases cleared at boot", {
      names: stale.map((r) => r.name),
    });
  log("info", "starting", {
    ...redactedConfig(cfg),
    migrationsApplied: applied,
  });
  const services = createServices(db, cfg);
  // SUBS_LEARN (src/subslearn): the slots it moved, back into the running config before the first tick.
  const slotsNow = await restoreSubsLearn(db, cfg).catch((err) => {
    log("warn", "subscriber learning restore failed", {
      error: errorMessage(err),
    });
    return undefined;
  });
  if (cfg.subsLearn.enabled && slotsNow)
    log("info", "subscriber learning slots", {
      news: slotsNow.news,
      why: slotsNow.why,
      apply: cfg.subsLearn.apply,
    });
  const state: {
    lastTick?: string;
    lastLongTick?: string;
    lastError?: string;
    doctor?: string;
  } = {};
  const app = createApp(db, cfg, services, state);
  startGameWarmer({ db, cfg, tags: (id) => affiliateTags(cfg, id) });
  startSiteIndexNow({ db, cfg, tags: (id) => affiliateTags(cfg, id) });
  // Brave to the front around each Studio routine's start, so its dialogs render.
  startBraveFront(cfg.timezone);
  http
    .createServer((req, res) => {
      if (
        !lanRequestAllowed(
          req.socket.remoteAddress ?? "",
          new URL(req.url ?? "/", "http://local").pathname,
        )
      ) {
        res.writeHead(404).end("Not found");
        return;
      }
      app(req, res).catch((err) => {
        log("error", "request failed", { error: errorMessage(err) });
        if (!res.headersSent) res.writeHead(500).end("error");
      });
    })
    // Localhost by default: the Cloudflare tunnel connects locally, so nothing else on the network needs in. The Mac
    // sets HOST=0.0.0.0 so the PC's orchestrator can read its reservations; the check above keeps everything else local.
    .listen(cfg.port, process.env.HOST || "127.0.0.1", () =>
      log("info", "listening", { port: cfg.port }),
    );
  // The other machine's Brave routines (ROUTINE_LAN_ALLOW): a second listener, /routine/ only, listed addresses only.
  // Its pictures: copied to the Mac over ssh, or fetched by the PC's puller (ROUTINE_FILES_TO, src/routines.ts).
  if (cfg.routineLanAllow.length) {
    allowRoutineLan(cfg.routineLanPort, cfg.routineLanAllow);
    http
      .createServer((req, res) => {
        const path = new URL(req.url ?? "/", "http://local").pathname;
        if (!path.startsWith("/routine/") || !lanRoutineRequest(req)) {
          res.writeHead(404).end("Not found");
          return;
        }
        app(req, res).catch((err) => {
          log("error", "request failed", { error: errorMessage(err) });
          if (!res.headersSent) res.writeHead(500).end("error");
        });
      })
      .listen(cfg.routineLanPort, "0.0.0.0", () =>
        log("info", "routines listening on the LAN", {
          port: cfg.routineLanPort,
          allow: cfg.routineLanAllow,
        }),
      );
  }
  // The per-game scene index (SCENE_INDEX): one bounded turn at a time, behind the Mac's turn-taker, for games a
  // video asked for and for the launch calendar's releases from their launch day (src/sceneindex/job.ts).
  // GAME_FETCH and SPOILER_GUARD (src/sceneindex/gamefetch.ts): the big releases' footage plans go into the scene
  // index queue (the tick below fetches, one game at a time), the filed games' record is kept, and the spoiler
  // windows the writers and footage pickers read are made. At once on start (the writers need the windows), then
  // every half hour; the release radar is asked at most twice a day.
  if (cfg.gameFetch || cfg.spoilerGuard) {
    let radarAt = 0;
    let radar: RadarGame[] = [];
    const footagePass = () =>
      void gameFetchPass(cfg, {
        launches: sceneLaunches(cfg.launchCalendarFile),
        radar: async () => {
          if (Date.now() - radarAt > 12 * 3_600_000) {
            radar = await releaseRadar(new Date(), 21, 10);
            radarAt = Date.now();
          }
          return radar;
        },
        stories: async () =>
          (await currentStories(db, cfg, new Date())).map((st) => ({
            name: st.name,
            event: st.event,
            size: st.size,
            firstAt: st.firstAt,
            headline: st.headline,
          })),
        videoGames: async () =>
          (
            await db.query<{ game: string | null; at: string | Date }>(
              `SELECT COALESCE(NULLIF(script_json->>'game_title', ''), story_json->>'gameHint') AS game, created_at AS at FROM episodes WHERE created_at > now() - interval '7 days'`,
            )
          ).flatMap((r) =>
            r.game ? [{ game: r.game, at: new Date(r.at).toISOString() }] : [],
          ),
        // SPOILER_EARLY_FREE: the reveal classifier tags the early-free games' scenes (src/sceneindex/reveals.ts).
        reveals: { llm: services.llm },
      });
    footagePass();
    setInterval(footagePass, 30 * 60_000);
  }
  // The game library cache (16 Nov 2026): the Mac pulls each game's index and recent media from the PC's master copy
  // (GAMELIB_REMOTE) and trims its cache to its cap, every six hours, as a low-priority child process.
  if (process.env.GAMELIB_REMOTE?.trim() && process.platform === "darwin") {
    const syncPass = () => {
      const child = spawn("taskpolicy", ["-b", process.execPath, "--import", "tsx", "src/tools/gamelib.ts", "sync"], {
        cwd: process.cwd(),
        env: { ...process.env, DATA_DIR: cfg.dataDir },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      child.stdout?.on("data", (d) => (out += String(d)).length > 4000 && (out = out.slice(-4000)));
      child.stderr?.on("data", (d) => (out += String(d)).length > 4000 && (out = out.slice(-4000)));
      child.on("close", (code) => log(code === 0 ? "info" : "warn", "game library sync finished", { code, tail: out.slice(-600) }));
      child.on("error", (err) => log("warn", "game library sync not started", { error: String(err) }));
    };
    setTimeout(syncPass, 15 * 60_000);
    setInterval(syncPass, 6 * 60 * 60_000);
  }
  if (cfg.sceneIndex) {
    const pass = () =>
      void sceneIndexTick(
        cfg,
        launchGames(
          sceneLaunches(cfg.launchCalendarFile),
          cfg.calendarFile ? sceneCalendar(cfg.calendarFile) : [],
          new Date(),
        ),
      );
    setTimeout(pass, 2 * 60_000);
    setInterval(pass, 10 * 60_000);
  }
  // The curated archive (ARCHIVE_BACKLOG, src/sceneindex/archive.ts): one light index or one upload check a turn,
  // at night, behind the Mac's turn-taker; the full indexes of the top games go through the scene index job above.
  if (cfg.archiveBacklog && cfg.sceneIndex) {
    const archivePass = () =>
      void archiveTick(cfg, {
        coverage: async () =>
          (
            await db.query<{
              game: string | null;
              n: number | string;
              views: number | string | null;
            }>(
              `SELECT COALESCE(NULLIF(e.script_json->>'game_title', ''), e.story_json->>'gameHint') AS game, count(*) AS n, COALESCE(sum(m.v), 0) AS views
                 FROM episodes e LEFT JOIN (SELECT episode_id, max(views) AS v FROM video_metrics GROUP BY episode_id) m ON m.episode_id = e.id
                WHERE e.lane <> 'twin' GROUP BY 1`,
            )
          ).flatMap((r) =>
            r.game
              ? [{ game: r.game, n: Number(r.n), views: Number(r.views ?? 0) }]
              : [],
          ),
      });
    setTimeout(archivePass, 7 * 60_000);
    setInterval(archivePass, 10 * 60_000);
  }
  // The living list of things to test on stream (STREAM_ASKS) and the VOD moment miner (VOD_MINER): src/streamasks.
  if (cfg.streamAsks.enabled) {
    const asksPass = () =>
      void streamAsksTick(cfg, {
        db,
        llm: services.llm,
        // Comments under the big videos: the factory's own login when YOUTUBE_API_KEY is unset or expired.
        youtubeToken: () => accessToken(db, oauthConfig(cfg)),
        onQuota: (kind, n) =>
          kind === "search"
            ? quotaCall(db, new Date(), "search")
            : quotaAdd(db, new Date(), n),
      });
    setTimeout(asksPass, 3 * 60_000);
    setInterval(asksPass, 15 * 60_000);
  }
  // What people search (SEARCH_SHORTS): the suggestions read again every SEARCH_HARVEST_HOURS, ranked into
  // data/search/queries.json for the search lane and queries.html for the owner (src/searchq).
  if (cfg.searchShorts.enabled) {
    const searchPass = () => void searchHarvestTick(cfg, { db });
    setTimeout(searchPass, 4 * 60_000);
    setInterval(searchPass, 20 * 60_000);
  }
  if (cfg.streamAsks.vodMiner) {
    setTimeout(() => void vodMinerTick(cfg), 6 * 60_000);
    setInterval(() => void vodMinerTick(cfg), 10 * 60_000);
  }
  // MATCH_SEMANTIC: every scene index gets its shot vectors, a turn at a time behind renders (src/semantic/job.ts).
  if (cfg.semantic.enabled) {
    setTimeout(() => void semanticIndexTick(cfg), 8 * 60_000);
    setInterval(() => void semanticIndexTick(cfg), 15 * 60_000);
  }
  // The week of streams as one long video (STREAM_WEEKLY): src/streamweekly/job.ts, checked every half hour.
  if (cfg.streamWeekly.enabled) {
    const weeklyPass = () =>
      void streamWeeklyTick(cfg, {
        db,
        llm: services.llm,
        youtubeToken: () => accessToken(db, oauthConfig(cfg)),
      });
    setTimeout(weeklyPass, 8 * 60_000);
    setInterval(weeklyPass, 30 * 60_000);
  }
  // The highlight finder and the TinoTV download on the Mac (MAC_GAMEPLAY).
  if (cfg.macGameplay) {
    void macGameplayTick(cfg);
    setInterval(() => void macGameplayTick(cfg), 5 * 60_000);
  }
  // The GTA HUD and minimap reader over the owner's recordings (HUD_READER): src/hudreader/job.ts.
  if (cfg.hud.enabled) {
    setTimeout(() => void hudVodTick(cfg), 8 * 60_000);
    setInterval(() => void hudVodTick(cfg), 15 * 60_000);
  }
  // The challenge series (CHALLENGE_SERIES, src/challenge.ts): tagged recordings filed, quiet challenges closed and
  // the ranked ideas report written, every three hours.
  if (cfg.challenge.enabled) {
    const challengePass = () =>
      void challengeHousekeeping(
        cfg,
        db,
        (m) => services.notify(m),
        new Date(),
      ).catch((err) =>
        log("warn", "challenge pass failed", { error: errorMessage(err) }),
      );
    setTimeout(challengePass, 9 * 60_000);
    setInterval(challengePass, 3 * 3_600_000);
  }
  // Near-live clips while the owner streams (LIVE_CLIPS): src/liveclips/job.ts.
  if (cfg.liveClips.enabled) {
    setTimeout(() => void liveClipsTick(cfg), 30_000);
    setInterval(() => void liveClipsTick(cfg), 15_000);
  }
  // The platform levers (src/levers): the live watcher (LIVE_AUTOFILL), the weekly Partner Programme count
  // (YPP_TRACKER) and the podcast flag (PODCAST_PLAYLIST). Each is off unless its setting says otherwise.
  startLeverJobs(cfg, {
    db,
    token: () => accessToken(db, oauthConfig(cfg)),
    notify: (text) => services.notify({ content: text }),
  });

  // Boot checks: everything that silently stops an unattended factory, posted to Discord once.
  void (async () => {
    try {
      const checks = await runDoctor(
        cfg,
        await storedRefreshToken(db, oauthConfig(cfg)),
      );
      for (const k of checks)
        log(k.ok ? "info" : k.critical ? "error" : "warn", "doctor", {
          check: k.name,
          detail: k.detail,
        });
      const bad = checks.filter((k) => !k.ok);
      state.doctor = formatDoctor(checks);
      if (bad.length)
        await services.notify({
          content: `🩺 Pulse Factory boot check:\n${formatDoctor(bad)}`,
        });
    } catch (err) {
      log("warn", "doctor failed", { error: errorMessage(err) });
    }
  })();
  // Discovery runs on its own short clock so a breaking story is seen within minutes.
  const discover = () =>
    withLease(db, "discover", 4 * 60, async () => {
      await discoverTick(services);
    }).catch((err) =>
      log("warn", "discovery failed", { error: errorMessage(err) }),
    );
  setTimeout(() => void discover(), 5_000);
  setInterval(() => void discover(), Math.max(1, cfg.discoverMinutes) * 60_000);
  setTimeout(() => void runTick(services, state), 15_000);
  setInterval(() => void runTick(services, state), cfg.tickMinutes * 60_000);
  // Long videos in their own lane, so hours of gathering and rendering never hold a Short back.
  setTimeout(() => void runLongTick(services, state), 45_000);
  setInterval(
    () => void runLongTick(services, state),
    cfg.tickMinutes * 60_000,
  );
  // The PC orchestrator keeps the PC free before each slot; it hears the schedule on its own clock, since a
  // tick can hold for an hour.
  const pcSchedule = () => void publishPcSchedule(db, cfg, services.now());
  setTimeout(pcSchedule, 20_000);
  setInterval(pcSchedule, 2 * 60_000);
  // Every public Short follows to Facebook, Instagram, TikTok and X on its own clock, never inside the production tick.
  const posters = await buildPosters(cfg, (content) =>
    services.notify({ content, ping: true }),
  );
  log("info", "crossposting", { platforms: Object.keys(posters) });
  // One pass at a time: Instagram's processing retries once ran a pass past its 30-minute lease and the
  // next pass posted the same Short to TikTok again (23 Oct 2026). The flag holds for as long as a pass
  // runs; the longer lease covers anything outside this process.
  let crossposting = false;
  const crosspost = async () => {
    if (crossposting) return;
    crossposting = true;
    try {
      await crosspostPass();
    } finally {
      crossposting = false;
    }
  };
  const crosspostPass = () =>
    withLease(db, "crosspost", 120 * 60, () =>
      crosspostTick({
        db,
        cfg,
        posters,
        now: () => new Date(),
        isPublic: async (id) => {
          try {
            return await isPublicOnYouTube(id);
          } catch {
            const st = await services.youtube().status(id);
            await quotaAdd(db, new Date(), QUOTA.poll);
            // Only a public video is shared on; an unlisted one was hidden on purpose.
            return st?.privacyStatus === "public";
          }
        },
        notify: (m) => services.notify(m),
        // TikTok drafts go to their own channel (#tiktok-posts), so the owner finds them at once (28 Oct 2026).
        notifyTiktok: cfg.discordTiktokWebhookUrl
          ? (m) => postDiscord(cfg.discordTiktokWebhookUrl, m)
          : undefined,
        episodeDir: (id) => episodeDir(cfg, id),
        videoUrl: (id) => approvalLinks(cfg, id).preview,
        coverUrl: (id) => approvalLinks(cfg, id).cover,
        socialUrl: (id) => approvalLinks(cfg, id).social,
        // The posting-time test: Facebook, Instagram and TikTok drafts aim for the US evening (src/experiments.ts).
        primeTime: () => primeTimeNow(db, new Date(), cfg.timezone),
      }),
    ).catch((err) =>
      log("warn", "crosspost pass failed", { error: errorMessage(err) }),
    );
  if (Object.keys(posters).length) {
    setTimeout(() => void crosspost(), 60_000);
    setInterval(() => void crosspost(), 5 * 60_000);
  }
  // Every other platform's numbers for the Shorts posted there (src/social/metrics.ts): its own clock and lease,
  // so a long render holding the tick never delays them and they never slow the tick. Read-only.
  if (!cfg.dryRun) {
    const { socialReaders, socialMetricsTick } =
      await import("./social/metrics.ts");
    const readers = socialReaders(cfg);
    const social = () =>
      withLease(db, "social-metrics", 20 * 60, () =>
        socialMetricsTick(db, cfg, readers, new Date()),
      ).catch((err) =>
        log("warn", "social numbers pass failed", {
          error: errorMessage(err),
        }),
      );
    setTimeout(() => void social(), 4 * 60_000);
    setInterval(() => void social(), 15 * 60_000);
  }
  // The renderer leaves a bundle and an assets folder in the system temp folder for every start and render.
  const sweep = () =>
    sweepRenderTemp()
      .then(
        (gb) =>
          gb >= 0.05 &&
          log("info", "render leftovers cleared", {
            gb: Math.round(gb * 10) / 10,
          }),
      )
      .catch((err) =>
        log("warn", "render temp sweep failed", { error: errorMessage(err) }),
      );
  setTimeout(() => void sweep(), 3 * 60_000);
  setInterval(() => void sweep(), 60 * 60_000);
  // The daily community post on Facebook and Instagram, with tomorrow's answers and the comment counts.
  if (cfg.engageEnabled && (cfg.facebookPageToken || cfg.instagramToken)) {
    const p = await import("./social/platforms.ts");
    const engage = () =>
      withLease(db, "engage", 30 * 60, () =>
        engageTick({
          db,
          cfg,
          llm: services.llm,
          now: () => new Date(),
          headlines: async () =>
            (
              await db.query<{ h: string }>(
                `SELECT story_json->>'headline' AS h FROM episodes WHERE lane IN ('news','news_breaking') AND created_at > now() - interval '7 days' ORDER BY created_at DESC LIMIT 25`,
              )
            ).map((r) => r.h),
          candidates: async () =>
            (await services.discoverEvergreen()).map((c) => c.name),
          igdbArt: (title, dir) => services.igdbArt(title, undefined, dir, 4),
          render: (dir, outFile, props) =>
            renderEngage({
              dir,
              outFile,
              props,
              browserExecutable: cfg.browserExecutable || undefined,
            }),
          facebook:
            cfg.facebookPageId && cfg.facebookPageToken
              ? {
                  photo: (url, msg) =>
                    p.postFacebookPhoto(
                      cfg.facebookPageId,
                      cfg.facebookPageToken,
                      url,
                      msg,
                    ),
                  comment: (id, text) =>
                    p.graphComment(id, cfg.facebookPageToken, text, false),
                  comments: (id) =>
                    p.graphCommentCount(id, cfg.facebookPageToken, false),
                }
              : undefined,
          // Answers and comment counts still work on older Instagram posts; new picture posts are off unless
          // ENGAGE_INSTAGRAM is on (engage.ts).
          instagram:
            cfg.instagramAccountId && cfg.instagramToken
              ? {
                  image: (url, caption) =>
                    p.postInstagramImage(
                      cfg.instagramAccountId,
                      cfg.instagramToken,
                      url,
                      caption,
                    ),
                  comment: (id, text) =>
                    p.graphComment(id, cfg.instagramToken, text, true),
                  comments: (id) =>
                    p.graphCommentCount(id, cfg.instagramToken, true),
                }
              : undefined,
          notify: (m) => services.notify(m),
        }),
      ).catch((err) =>
        log("warn", "community post pass failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void engage(), 90_000);
    setInterval(() => void engage(), 10 * 60_000);
  }
  // The community engine (COMMUNITY_ENGINE): every real viewer comment answered once, hearts and pins planned for Studio.
  // It takes the place of the reply passes below, so no comment is ever answered by both.
  if (cfg.communityEngine && !cfg.dryRun) {
    const pass = () =>
      communityTick({
        db,
        youtube: services.youtube,
        llm: services.llm,
        headroom: () => quotaHeadroom(db, cfg, new Date()),
        now: () => new Date(),
        perDay: cfg.communityRepliesPerDay,
        perPass: cfg.communityRepliesPerPass,
        openingGuard: cfg.replyOpeningGuard,
        ruleOfTwo: cfg.ruleOfTwo,
      }).catch((err) =>
        log("warn", "community engine pass failed", {
          error: errorMessage(err),
        }),
      );
    setTimeout(() => void pass(), 120_000);
    setInterval(() => void pass(), 5 * 60_000);
  }
  // COMMENT_REPLY_SHORTS (src/commentreply.ts): once a reply Short is public, one reply under the comment it answers,
  // pointing to it (YouTube links a video reply to a comment only when it is made in its Android app).
  if (cfg.commentReplyShorts && !cfg.dryRun) {
    const point = () =>
      replyPointers({
        db,
        reply: (id, text) => services.youtube().replyToComment(id, text),
        headroom: () => quotaHeadroom(db, cfg, new Date()),
        now: new Date(),
      }).catch((err) =>
        log("warn", "reply Short pointers failed", {
          error: errorMessage(err),
        }),
      );
    setInterval(() => void point(), 10 * 60_000);
  }
  // A new video's fresh comments: the good ones get a reply while the video is young.
  if (cfg.commentReplies && !cfg.communityEngine && !cfg.dryRun) {
    const deps = {
      db,
      youtube: services.youtube,
      llm: services.llm,
      headroom: () => quotaHeadroom(db, cfg, new Date()),
      now: () => new Date(),
      style: cfg.replyStyle,
      followups: cfg.replyFollowups,
    };
    // New videos are watched closely; every other comment on the channel is picked up within 15 minutes.
    const replies = () =>
      replyToComments(deps)
        .then(() => replyToChannelComments(deps))
        .catch((err) =>
          log("warn", "comment reply pass failed", {
            error: errorMessage(err),
          }),
        );
    void releaseTransientSkips(db)
      .then(
        (n) =>
          n &&
          log("info", "held-back comments released for another look", {
            comments: n,
          }),
      )
      .catch(() => undefined);
    setTimeout(() => void replies(), 120_000);
    setInterval(() => void replies(), 5 * 60_000);
  }
  // Comments on our Instagram and Facebook reels get the same judgement as YouTube's (META_COMMENT_REPLIES).
  if (cfg.metaCommentReplies && !cfg.dryRun) {
    const names: Partial<Record<MetaPlatform, string>> = {};
    const tokenOf = (m: MetaPlatform) =>
      m === "instagram" ? cfg.instagramToken : cfg.facebookPageToken;
    const idOf = (m: MetaPlatform) =>
      m === "instagram" ? cfg.instagramAccountId : cfg.facebookPageId;
    const pass = () =>
      metaRepliesTick({
        db,
        llm: services.llm,
        now: () => new Date(),
        list: async (platform, id) => {
          const ig = platform === "instagram";
          // Not sure who we are: answer nothing this pass rather than talk to ourselves.
          names[platform] ||= await metaApi.graphOwnName(
            idOf(platform),
            tokenOf(platform),
            ig,
          );
          return (
            await metaApi.graphListComments(id, tokenOf(platform), ig)
          ).map((c) => ({
            id: c.id,
            text: c.text,
            own: c.author === names[platform] || !c.author,
          }));
        },
        reply: (platform, id, text) =>
          metaApi.graphReply(
            id,
            tokenOf(platform),
            text,
            platform === "instagram",
          ),
      }).catch((err) =>
        log("warn", "meta comment pass failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void pass(), 150_000);
    setInterval(() => void pass(), 5 * 60_000);
  }
  // Whether viewers can actually see the channel's first comments (FIRST_COMMENT_CHECK): no quota unless one is hidden.
  if (cfg.firstCommentCheck && !cfg.dryRun) {
    const check = () =>
      firstCommentCheckTick({
        db,
        now: () => new Date(),
        youtube: services.youtube,
        notify: (m) => services.notify(m),
      }).catch((err) =>
        log("warn", "first comment check failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void check(), 180_000);
    setInterval(() => void check(), 30 * 60_000);
  }
  // Whether YouTube has age-restricted any of Pulse's recent uploads (AGE_ALARM): one batched videos.list call an hour.
  if (cfg.ageAlarm && !cfg.dryRun) {
    const ages = () =>
      withLease(db, "age-alarm", 20 * 60, () =>
        import("./agealarm.ts").then((m) =>
          m.ageAlarmTick({
            db,
            youtube: () => services.youtube(),
            notify: (msg) => services.notify(msg),
            now: () => new Date(),
          }),
        ),
      ).catch((err) =>
        log("warn", "age alarm pass failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void ages(), 6 * 60_000);
    setInterval(() => void ages(), 60 * 60_000);
  }
  // The trend feed (TREND_FEED): the download account's subscriptions read every 3 hours as story leads, signed in,
  // metadata only, within the clips' share of the signed-in budget (src/discovery/trendfeed.ts).
  if (cfg.trendFeed) {
    const trends = () =>
      withLease(db, "trend-feed", 20 * 60, () =>
        import("./discovery/trendfeed.ts").then((m) =>
          m.trendFeedRun({
            dataDir: cfg.dataDir,
            ytdlp: cfg.ytdlpPath,
            cookiesFile: cfg.ytdlpCookiesFile,
            channels: cfg.trendChannels,
          }),
        ),
      ).catch((err) =>
        log("warn", "trend feed pass failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void trends(), 8 * 60_000);
    setInterval(() => void trends(), 3 * 3600_000);
  }
  // Pulse's own uploads, kept for every process so the signed-in download account never touches them
  // (src/lib/ytown.ts). Read from the episodes table only: no YouTube call, no quota.
  if (cfg.ytdlpCookiesFile) {
    const own = () =>
      import("./lib/ytown.ts")
        .then((m) => m.refreshOwnVideos(db))
        .catch((err) =>
          log("warn", "own video list not written", { error: errorMessage(err) }),
        );
    void own();
    setInterval(() => void own(), 30 * 60_000);
  }
  // What viewers ask us to rank next, read from the long videos' comments once a day.
  if (!cfg.dryRun) {
    const requests = () =>
      collectRequests({
        db,
        youtube: services.youtube,
        llm: services.llm,
        now: new Date(),
        fromShorts: cfg.requestsFromShorts,
      }).catch((err) =>
        log("warn", "audience requests failed", { error: errorMessage(err) }),
      );
    setTimeout(() => void requests(), 5 * 60_000);
    setInterval(() => void requests(), 3 * 3600_000);
  }
  // Daily at 04:00 UTC, when nothing is mid-production, exit cleanly so the
  // Windows runner can pull updates and restart.
  // Messages for the owner at a set time (data/admin/notices.json, src/notices.ts).
  setInterval(
    () =>
      void sendDueNotices(cfg, new Date(), (m) => services.notify(m)).catch(
        () => undefined,
      ),
    2 * 60_000,
  );
  // A code reload between slots (src/reload.ts): whoever deploys writes data/admin/reload-requested, and the
  // factory exits with RELOAD_EXIT_CODE the first minute it is idle (no tick or upload running, nothing due,
  // no hold-restart flag, no Pulse job in the PC orchestrator, more than RELOAD_MINUTES_BEFORE_SLOT from a
  // slot); windows/run.ps1 starts it straight back up on the new code.
  const reloadState: { lastWhy?: string } = {};
  setInterval(
    () =>
      // Never inside the first three minutes: the launcher reads an exit that soon after an update as a
      // release that died at boot and rolls the code back.
      process.uptime() < 180
        ? undefined
        : void maybeReload({
            db,
            cfg,
            now: new Date(),
            activity: () => ({
              ticking: running,
              longTicking: runningLong,
              uploadsActive: activeUploads(),
            }),
            notify: (m) => services.notify(m),
            exit: (code) => process.exit(code),
            state: reloadState,
          }).catch((err) =>
            log("warn", "reload check failed", { error: errorMessage(err) }),
          ),
    60_000,
  );
  let lastRestartDay = new Date().toISOString().slice(0, 10);
  setInterval(async () => {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    if (now.getUTCHours() !== 4 || day === lastRestartDay || running) return;
    const [busy] = await db.query<{ n: string }>(
      `SELECT count(*) AS n FROM episodes WHERE status IN ('selected','scripted','voiced')
          OR (status IN ('approved','uploading') AND (next_attempt_at IS NULL OR next_attempt_at <= now() + interval '5 minutes'))`,
    );
    if (Number(busy?.n ?? 0) > 0) return;
    lastRestartDay = day;
    log("info", "daily restart for updates");
    await db.close();
    process.exit(0);
  }, 5 * 60_000);
  // The Pulse Fact Vault (FACT_VAULT): its seed loaded once, then from 04:00 local the nightly integrity run that reads
  // stale and low-confidence facts again at their source (src/factvault/nightly.ts). Nothing at all when it is off.
  setInterval(() => void vaultHousekeeping(db, cfg), 10 * 60_000);
  // 03:00 local: an encrypted restore point (database, settings, credentials) copied to BACKUP_DIR.
  setInterval(() => {
    void (async () => {
      const day = await backupDue(db, cfg.timezone, new Date());
      if (!day) return;
      const file = await makeBackup(db, {
        dataDir: cfg.dataDir,
        outDir: cfg.backupDir,
        secret: cfg.appSecret,
        tiktokTokenPath: cfg.tiktokTokenPath || undefined,
        tunnelConfig: defaultTunnelConfig(process.platform, homedir()),
      });
      await markBackup(db, day, file);
    })().catch((err) => {
      log("error", "backup failed", { error: errorMessage(err) });
      void services.notify({
        content: `⚠️ Last night's backup failed: ${errorMessage(err).slice(0, 200)}. Claude will look at it.`,
      });
    });
  }, 10 * 60_000);
  // ElevenLabs running out: an early warning, once a day while it is low (src/voice/creditalert.ts).
  setInterval(() => {
    void (async () => {
      const text = creditAlertDue(
        await services.creditPlan?.().catch(() => undefined),
        {
          lowCredits: cfg.elevenLabsLowCredits,
          lowDays: cfg.elevenLabsLowDays,
          reserve: cfg.elevenLabsReserve,
          backup: creditAlertBackup(cfg.voiceProvider),
        },
        path.join(cfg.dataDir, "admin", "credit_alert.json"),
        new Date().toISOString().slice(0, 10),
      );
      if (text) await services.notify({ content: text });
    })().catch((err) =>
      log("warn", "credit check failed", { error: errorMessage(err) }),
    );
  }, 30 * 60_000);
  // FORECAST_ENABLED (src/forecast.ts; readers in src/doctor.ts): quotas, logins, disks, Codex, Ollama and backups
  // projected days ahead, every three hours; each dependency is said once a day per level, through the usual alerts.
  if (cfg.forecastEnabled) {
    const forecast = () =>
      void (async () => {
        const now = new Date();
        const forecasts = await gatherForecasts(db, cfg, {
          creditPlan: services.creditPlan,
          refreshToken: await storedRefreshToken(db, oauthConfig(cfg)),
          visionDown: services.visionDown,
          now,
        });
        const [row] = await db.query<{ value: string }>(
          `SELECT value FROM settings WHERE key = 'forecast_sent'`,
        );
        let sent: Record<string, string> = {};
        try {
          sent = row ? (JSON.parse(row.value) as Record<string, string>) : {};
        } catch {
          sent = {};
        }
        const out = forecastAlert(
          forecasts,
          sent,
          now.toISOString().slice(0, 10),
        );
        await db.query(
          `INSERT INTO settings (key, value, updated_at) VALUES ('forecast_sent', $1, now())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          [JSON.stringify(out.sent)],
        );
        if (out.text) await services.notify({ content: out.text });
        log("info", "forecast", {
          levels: forecasts.map((f) => `${f.id}:${f.level}`),
        });
      })().catch((err) =>
        log("warn", "forecast failed", { error: errorMessage(err) }),
      );
    setTimeout(forecast, 10 * 60_000);
    setInterval(forecast, 3 * 3600_000);
  }
  // 21:30 local: the day in one message (what went live, TikTok drafts waiting, background news).
  setInterval(() => {
    void (async () => {
      if (!(await summaryDue(db, cfg, new Date()))) return;
      const plan = await services.creditPlan?.().catch(() => undefined);
      await services.notify(
        await dailySummary(
          db,
          cfg,
          new Date(),
          plan ? creditLine(plan) : undefined,
        ),
      );
      log("info", "daily summary sent");
      // OUTPUT_AUDIT (src/outputaudit.ts): the week's plan against what went public, sent only when a lane is
      // under half its plan or no long video has gone public for LONG_DROUGHT_DAYS; once a day with the summary.
      await outputAudit(db, cfg, new Date())
        .then(async (m) => {
          if (!m) return;
          await services.notify({ ...m, ping: true });
          await logEvent(db, null, "output_audit", { text: m.content ?? "" });
        })
        .catch((err) =>
          log("error", "output audit failed", { error: errorMessage(err) }),
        );
      await sendMissReport(db, cfg, new Date(), (m) =>
        services.notify(m),
      ).catch((err) =>
        log("error", "big story report failed", { error: errorMessage(err) }),
      );
      await creditForecastAlert(cfg, new Date(), db, (m) =>
        services.notify(m),
      ).catch((err) =>
        log("error", "Claude credit forecast failed", {
          error: errorMessage(err),
        }),
      );
    })().catch((err) =>
      log("error", "daily summary failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
  // Monday 09:00 local: the week in numbers, which voices are sticking, quota.
  setInterval(() => {
    void (async () => {
      const key = await digestDue(db, cfg, new Date());
      if (!key) return;
      await markDigestSent(db, key);
      await services.notify(await weeklyDigest(db, cfg, new Date()));
      await computeNorthStarScorecard(db, { dataDir: cfg.dataDir })
        .then((card) =>
          services.notify({ level: "info", content: formatNorthStarDiscord(card) }),
        )
        .catch((err) =>
          log("warn", "north star digest skipped", { error: errorMessage(err) }),
        );
      log("info", "weekly digest sent", { week: key });
    })().catch((err) =>
      log("error", "weekly digest failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
  // Quota-aware Frontier JobScheduler: runs Wave 2 + Wave 3 breakout background jobs cleanly with
  // single-flight protection and automatic shedding whenever weekly LLM quota is tight.
  frontierScheduler = new JobScheduler({ governor: services.governor });
  frontierScheduler.register({
    name: "disk-hygiene",
    tier: "core",
    intervalMs: 6 * 3600_000,
    initialDelayMs: 2 * 60_000,
    run: async () => {
      await runDiskHygiene({
        dataDir: cfg.dataDir,
        triggerBelowGb: 50,
        keepBackups: 10,
      });
    },
  });
  frontierScheduler.register({
    name: "trend-outlier-radar",
    tier: "core",
    intervalMs: 2 * 3600_000,
    initialDelayMs: 3 * 60_000,
    run: async () => {
      await runTrendOutlierRadar({
        db,
        dataDir: cfg.dataDir,
        notify: async (content) => {
          await services.notify({ level: "info", content });
        },
      });
    },
  });
  frontierScheduler.register({
    name: "binge-funnel-queue",
    tier: "core",
    intervalMs: 2 * 3600_000,
    initialDelayMs: 4 * 60_000,
    run: async () => {
      await runBingeFunnelQueueJob({ db, dataDir: cfg.dataDir });
    },
  });
  frontierScheduler.register({
    name: "tested-live-pipe",
    tier: "core",
    intervalMs: 3 * 3600_000,
    initialDelayMs: 5 * 60_000,
    run: async () => {
      await runTestedLivePipeJob({ dataDir: cfg.dataDir });
    },
  });
  frontierScheduler.register({
    name: "packaging-rescue",
    tier: "core",
    intervalMs: 4 * 3600_000,
    initialDelayMs: 6 * 60_000,
    run: async () => {
      await runPackagingRescueJob({
        db,
        dataDir: cfg.dataDir,
        notify: async (content) => {
          await services.notify({ level: "info", content });
        },
      });
    },
  });
  frontierScheduler.register({
    name: "series-and-comment-demand",
    tier: "core",
    intervalMs: 4 * 3600_000,
    initialDelayMs: 7 * 60_000,
    run: async () => {
      await runSeriesMomentumJob({ db, dataDir: cfg.dataDir });
      await runCommentDemandJob({ dataDir: cfg.dataDir });
    },
  });
  frontierScheduler.register({
    name: "multilang-dub-queue",
    tier:
      process.env.LOCAL_FIRST_ROUTING === "true" && Boolean(cfg.localTtsUrl)
        ? "core"
        : "experimental",
    intervalMs: 6 * 3600_000,
    initialDelayMs: 12 * 60_000,
    run: async () => {
      await runDubQueueJob({
        db,
        dataDir: cfg.dataDir,
        episodeDir: (id) => episodeDir(cfg, id),
        llm: services.llm,
        prepare: process.env.MULTILANG_DUB === "true",
        localTtsUrl: cfg.localTtsUrl || undefined,
        localVoiceId: cfg.localVoiceId || undefined,
        publicUrl: cfg.publicUrl || undefined,
        notify: async (content) => {
          await services.notify({ level: "info", content });
        },
      });
    },
  });
  frontierScheduler.register({
    name: "auto-localize-youtube",
    tier: "core",
    intervalMs: 6 * 3600_000,
    initialDelayMs: 9 * 60_000,
    run: async () => {
      await runAutoLocalizeJob({
        db,
        dataDir: cfg.dataDir,
        llm: services.llm,
        apply: process.env.AUTO_LOCALIZE === "true",
        getToken: () => accessToken(db, oauthConfig(cfg)),
      });
    },
  });
  frontierScheduler.register({
    name: "ypp-mega-compilations",
    tier: "core",
    intervalMs: 12 * 3600_000,
    initialDelayMs: 8 * 60_000,
    run: async () => {
      await runMegaCompilationJob({ db, dataDir: cfg.dataDir });
    },
  });
  frontierScheduler.register({
    name: "winning-patterns-dna",
    tier: "core",
    intervalMs: 12 * 3600_000,
    initialDelayMs: 10 * 60_000,
    run: async () => {
      await runWinningPatternsJob({ db, dataDir: cfg.dataDir });
    },
  });
  frontierScheduler.register({
    name: "live-archives-ypp-plan",
    tier: "core",
    intervalMs: 6 * 3600_000,
    initialDelayMs: 11 * 60_000,
    run: async () => {
      await runLiveArchiveYppJob({
        dataDir: cfg.dataDir,
        yt: services.youtube(),
        apply: process.env.AUTO_OPTIMIZE_LIVE_ARCHIVES === "true",
      });
    },
  });
  frontierScheduler.register({
    name: "weekly-mega-compilation-render",
    tier: "core",
    intervalMs: 24 * 3600_000,
    initialDelayMs: 25 * 60_000,
    run: async () => {
      await runWeeklyMegaCompilationJob({
        dataDir: cfg.dataDir,
        episodeDir: (id) => episodeDir(cfg, id),
        enabled: process.env.AUTO_MEGA_COMPILATIONS === "true",
        upload: process.env.AUTO_UPLOAD_MEGA_COMPILATIONS === "true",
        yt: services.youtube(),
        notify: async (content) => {
          await services.notify({ level: "info", content });
        },
      });
    },
  });
  frontierScheduler.register({
    name: "packaging-rescue-4h",
    tier: "core",
    intervalMs: 4 * 3600_000,
    initialDelayMs: 14 * 60_000,
    run: async () => {
      await runVelocityPackagingRescueJob({
        db,
        dataDir: cfg.dataDir,
        apply: process.env.AUTO_PACKAGING_RESCUE === "true",
        getToken: () => accessToken(db, oauthConfig(cfg)),
      });
    },
  });
  // Monday 09:00 local: the weekly cross-platform analytics loop (ANALYTICS_LOOP, src/analyticsloop.ts). A failed run
  // keeps last week's latest.md and says so once; the PC's pull then shows the report as stale.
  setInterval(() => {
    void (async () => {
      const key = await analyticsLoopDue(db, cfg, new Date());
      if (!key) return;
      await markAnalyticsLoopSent(db, key);
      const out = await withLease(db, "analytics-loop", 30 * 60, async () =>
        runAnalyticsLoop(
          db,
          cfg,
          liveLoopSources(cfg, services.youtube()),
          new Date(),
          await retentionStudy(db, cfg, new Date(), segmentInputs),
        ),
      );
      if (out) log("info", "analytics loop report written", { week: key });
    })().catch((err) => {
      log("error", "analytics loop failed", { error: errorMessage(err) });
      void services.notify({
        content: `⚠️ This week's analytics report failed: ${errorMessage(err).slice(0, 200)}. Last week's report stays in place; Claude will look at it.`,
      });
    });
  }, 5 * 60_000);
  // Sunday 09:00 local: subscribers per 1,000 views by format over 7 and 28 days, and at most one slot a week moved
  // towards the formats that win subscribers (SUBS_LEARN, src/subslearn). Read-only on YouTube: one Analytics report a window.
  setInterval(() => {
    void (async () => {
      const key = await subsLearnDue(db, cfg, new Date());
      if (!key) return;
      await markSubsLearnRun(db, key);
      const yt = cfg.dryRun ? undefined : services.youtube();
      const out = await runSubsLearn({
        db,
        cfg,
        now: new Date(),
        report: yt ? (start, end) => yt.channelReport(start, end) : undefined,
        notify: (m) => services.notify(m),
      });
      log("info", "subscriber learning ran", {
        week: key,
        source: out.windows.source,
        decision: out.decision.kind,
        applied: out.applied,
      });
    })().catch((err) =>
      log("error", "subscriber learning failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
  // Sunday 10:00 local: subscribers per 1,000 views by format, and what to back (GROWTH_REPORT).
  setInterval(() => {
    void (async () => {
      const key = await growthReportDue(db, cfg, new Date());
      if (!key) return;
      await markGrowthReportSent(db, key);
      const study = await retentionStudy(db, cfg, new Date(), segmentInputs);
      // GROWTH_REPORT_SPLIT: the whole report over as many messages as it needs, in order; else one, cut at 3,900.
      if (cfg.growthReportSplit)
        for (const m of await growthReportMessages(db, cfg, new Date(), study))
          await services.notify(m);
      else
        await services.notify(await growthReport(db, cfg, new Date(), study));
      log("info", "growth report sent", { week: key });
    })().catch((err) =>
      log("error", "growth report failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
  // The factory watching its own output: a working day with no new Short for hours is said once (src/outputwatch.ts).
  setInterval(() => {
    void quietAlert(db, new Date(), cfg.timezone, {
      slots: [...cfg.newsSlots, ...(cfg.whyEnabled ? cfg.whySlots : [])],
      dailyTarget: cfg.dailyTarget,
    })
      .then((content) => (content ? services.notify({ content }) : undefined))
      .catch((err) =>
        log("warn", "output watch failed", { error: errorMessage(err) }),
      );
  }, 15 * 60_000);
  // Each morning from 09:00 local: what the alerts have been saying (ALERT_DIGEST). The page is written every day; the
  // channel hears about it only when a kind of alert is new or rising.
  setInterval(() => {
    void (async () => {
      const key = await alertDigestDue(db, cfg, new Date());
      if (!key) return;
      await markAlertDigestSent(db, key);
      // The graphics audit's day (GRAPHICS_AUDIT, src/gfxauditstep.ts): one line, when it ran.
      const gfxLine = await graphicsDigest(db, new Date()).catch(
        () => undefined,
      );
      // Abbreviations the voice spelled out that the pronunciation tables do not know yet (src/voice/pronounce.ts).
      const sayLine = unknownDigestLine(
        await readUnknown(unknownFile(cfg.dataDir)),
      );
      const extra = [gfxLine, sayLine].filter((x): x is string => Boolean(x));
      const post = await writeAlertDigest(cfg, new Date(), extra);
      if (post) await services.notify(post);
      // Platforms gone quiet are said once a morning, and only on a morning there are some (SOCIAL_SCOREBOARD).
      if (cfg.socialScoreboard) {
        const problems = await socialProblems(db, new Date());
        if (problems.length)
          await services.notify({
            content:
              `📣 Socials gone quiet:\n${problems.map((x) => `- ${x}`).join("\n")}`.slice(
                0,
                1900,
              ),
          });
      }
      log("info", "alert digest written", { day: key, posted: Boolean(post) });
    })().catch((err) =>
      log("error", "alert digest failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
  // The day it ran is kept in the database: a restart in the hour does not say it again (7 Dec 2026: four in 38 minutes).
  setInterval(() => {
    void deadMansSwitch(db, cfg, new Date()).catch((err) =>
      log("error", "dead man's switch failed", { error: errorMessage(err) }),
    );
  }, 5 * 60_000);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((err) => {
    log("error", "fatal", { error: errorMessage(err) });
    process.exit(1);
  });
}

/** Where the Threads app's ID and secret are kept when entered through the connect page. */
function threadsAppFile(cfg: Config): string {
  return path.join(path.dirname(cfg.threadsLoginPath), "threads_app.json");
}

/** The Threads app's ID and secret: from .env when set, else from the connect page's file. */
function threadsApp(cfg: Config): { id: string; secret: string } | undefined {
  if (cfg.threadsAppId && cfg.threadsAppSecret)
    return { id: cfg.threadsAppId, secret: cfg.threadsAppSecret };
  try {
    const j = JSON.parse(fs.readFileSync(threadsAppFile(cfg), "utf8"));
    return j.id && j.secret
      ? { id: String(j.id), secret: String(j.secret) }
      : undefined;
  } catch {
    return undefined;
  }
}
