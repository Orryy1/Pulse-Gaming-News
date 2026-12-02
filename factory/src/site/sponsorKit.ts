// Live Auto-Updating Public Sponsor Media Kit (GET /sponsors).
// Renders a sleek, dark-mode, agency-ready HTML media kit directly from Pulse Gaming's
// live production telemetry (North-Star scorecard, Series Momentum breakouts, Global
// Multi-Language Dubs, and Live Stream Archives) — zero secrets exposed.

import type { NorthStarScorecard } from "../analytics/northStar.ts";
import type { SeriesMomentumSnapshot } from "../analytics/seriesMomentum.ts";
import type { DubQueueSnapshot } from "../voice/dubJob.ts";

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface SponsorKitInput {
  channelName?: string;
  contactEmail?: string;
  youtubeUrl?: string;
  twitchUrl?: string;
  northStar: NorthStarScorecard;
  series: SeriesMomentumSnapshot;
  dubs: DubQueueSnapshot;
}

/** Pure HTML generator for Pulse Gaming's live Sponsor Media Kit (/sponsors). */
export function renderSponsorMediaKitHtml(input: SponsorKitInput): string {
  const name = input.channelName || "Pulse Gaming";
  const email = (
    input.contactEmail ||
    process.env.SPONSOR_CONTACT_EMAIL ||
    "partnerships@pulse.orryy.com"
  ).trim();
  const yt = input.youtubeUrl || "https://www.youtube.com/@PulseGaming";
  const twitch = input.twitchUrl || "https://www.twitch.tv/tinotv";
  const k = input.northStar.kpis;
  const topFranchises = input.series.franchises.slice(0, 6);

  const franchiseBadges = topFranchises.length
    ? topFranchises
        .map(
          (f) =>
            `<span class="badge">${esc(f.franchise)} · ${f.momentumRatio}x</span>`,
        )
        .join("")
    : `<span class="badge">GTA 6</span><span class="badge">Hollow Knight: Silksong</span><span class="badge">PlayStation &amp; Steam</span>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta property="og:title" content="${esc(name)} &amp; Orr Media Network — Live Sponsor Media Kit" />
  <meta property="og:description" content="Real-time multi-channel gaming, bedtime lore &amp; music audience telemetry across YouTube, Shorts, TikTok, Reels &amp; 24/7 Twitch Live." />
  <meta property="og:type" content="website" />
  <title>${esc(name)} — Live Sponsor Media Kit</title>
  <style>
    :root { --bg:#090b10; --card:#121622; --accent:#ff3b5c; --accent2:#38bdf8; --text:#f3f4f6; --muted:#9ca3af; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:Inter,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); line-height:1.55; }
    .wrap { max-width:960px; margin:0 auto; padding:48px 24px 80px; }
    .eyebrow { color:var(--accent); font-weight:700; letter-spacing:.12em; text-transform:uppercase; font-size:12px; }
    h1 { font-size:clamp(32px,5vw,52px); margin:10px 0 14px; line-height:1.08; }
    .sub { color:var(--muted); font-size:18px; max-width:680px; margin:0 0 32px; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:16px; margin:28px 0 40px; }
    .card { background:var(--card); border:1px solid rgba(255,255,255,.08); border-radius:14px; padding:20px; }
    .stat { font-size:32px; font-weight:800; color:#fff; margin:4px 0; }
    .label { font-size:13px; color:var(--muted); text-transform:uppercase; letter-spacing:.06em; }
    h2 { font-size:22px; margin:40px 0 14px; border-left:4px solid var(--accent); padding-left:12px; }
    .badges { display:flex; flex-wrap:wrap; gap:10px; margin:16px 0; }
    .badge { background:rgba(56,189,248,.12); color:#bae6fd; border:1px solid rgba(56,189,248,.35); padding:6px 12px; border-radius:999px; font-size:13px; font-weight:600; }
    .pkgs { display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:18px; }
    .pkg h3 { margin:0 0 8px; color:#fff; font-size:18px; }
    .pkg p { margin:0; color:var(--muted); font-size:14px; }
    .cta { margin-top:44px; background:linear-gradient(135deg,rgba(255,59,92,.18),rgba(56,189,248,.14)); border:1px solid rgba(255,255,255,.14); border-radius:16px; padding:28px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:16px; }
    .btn { display:inline-block; background:var(--accent); color:#fff; text-decoration:none; font-weight:700; padding:12px 22px; border-radius:10px; }
    .foot { margin-top:28px; color:var(--muted); font-size:12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="eyebrow">Live Auto-Updated Media Kit · ${esc(input.northStar.generatedAt.slice(0, 10))}</div>
    <h1>${esc(name)}</h1>
    <p class="sub">High-velocity gaming news, deep-dive documentaries, and live-tested myth-busting across YouTube Long-Form, Shorts, TikTok, Instagram Reels &amp; Twitch Live — powered by real gameplay proof and global multi-language dubbing (EN / ES / PT-BR / DE / FR).</p>

    <div class="grid">
      <div class="card"><div class="label">Weekly Output</div><div class="stat">${k.longPublished7d} Longs · ${k.shortsPublished7d} Shorts</div><div class="label">Consistent multi-format cadence</div></div>
      <div class="card"><div class="label">Watch Hours (365d)</div><div class="stat">${Math.round((k.watchHours365d + (k.shortsHours365d ?? 0)) * 10) / 10}h</div><div class="label">${k.watchHours365d}h Long/Live · ${k.shortsHours365d ?? 0}h Shorts</div></div>
      <div class="card"><div class="label">Public Live Archives</div><div class="stat">${k.publicLiveArchives}</div><div class="label">Live GTA 6 &amp; Tentpole Streams</div></div>
      <div class="card"><div class="label">Global Languages</div><div class="stat">5</div><div class="label">EN · ES · PT-BR · DE · FR (${input.dubs.eligibleCount} active dubs)</div></div>
    </div>

    <h2>Core Franchises &amp; Breakout Momentum</h2>
    <div class="badges">${franchiseBadges}</div>

    <h2>Partnership Formats</h2>
    <div class="pkgs">
      <div class="card pkg">
        <h3>1. Dedicated "Tested Live" Integration</h3>
        <p>Live gameplay myth-test on Twitch &amp; YouTube Live + dedicated Long-Form breakdown + 3 companion Shorts with pinned link &amp; custom CTA.</p>
      </div>
      <div class="card pkg">
        <h3>2. Long-Form 60s Host-Read Mid-Roll</h3>
        <p>Integrated inside our 12–22 minute documentary &amp; ranking deep dives with custom description block, pinned link, and multi-language reach.</p>
      </div>
      <div class="card pkg">
        <h3>3. Multi-Platform Launch Week Blitz</h3>
        <p>Coordinated coverage across YouTube Shorts, TikTok, Instagram Reels, and Live Stream overlays during major game launches &amp; hardware drops.</p>
      </div>
    </div>

    <h2>Orr Media Network — Multi-Channel Bundles</h2>
    <div class="pkgs">
      <div class="card pkg">
        <h3>Pulse Gaming (Daytime News &amp; Live)</h3>
        <p>Breaking news Shorts, 15–45m documentaries, 24/7 launch-week live coverage, and global ES/PT-BR/DE/FR localised metadata.</p>
      </div>
      <div class="card pkg">
        <h3>The Lodge Between Quests (Bedtime Lore)</h3>
        <p>2-hour calm gaming lore documentaries (<a href="https://www.youtube.com/@LodgeBetweenQuests" style="color:#bae6fd">@LodgeBetweenQuests</a>) with ultra-long 35–60 min average session duration.</p>
      </div>
      <div class="card pkg">
        <h3>Orryy Music &amp; Sleepy Empire</h3>
        <p>High-frequency Scottish Bounce &amp; club music premieres (<a href="https://orryy.com" style="color:#bae6fd">orryy.com</a>) plus multi-niche long-form sleep documentaries.</p>
      </div>
    </div>

    <h2>Brand Safety &amp; Production Standards</h2>
    <div class="badges">
      <span class="badge">100% Verified Sources &amp; Real Gameplay Proof</span>
      <span class="badge">Multi-Pass Automated Visual &amp; Audio QA</span>
      <span class="badge">OLED Cinema Grade · Apple Smart Crop</span>
      <span class="badge">5-Language Global Discovery (EN/ES/PT-BR/DE/FR)</span>
    </div>

    <div class="cta">
      <div>
        <div class="label">Brand &amp; Agency Enquiries</div>
        <div style="font-size:20px;font-weight:700;margin-top:4px;">${esc(email)}</div>
        <div style="font-size:13px;color:var(--muted);margin-top:4px;">
          <a href="${esc(yt)}" style="color:#bae6fd">YouTube</a> · <a href="${esc(twitch)}" style="color:#bae6fd">Twitch Live</a>
        </div>
      </div>
      <a class="btn" href="mailto:${esc(email)}?subject=${encodeURIComponent(`${name} Sponsorship Enquiry`)}">Book a Campaign</a>
    </div>
    <div class="foot">Metrics synced automatically from live Pulse Gaming production telemetry.</div>
  </div>
</body>
</html>`;
}

/** The sponsor pages answer only with SPONSOR_PAGES=true: off since 2 Dec 2026. */
export const sponsorPagesOn = (env: NodeJS.ProcessEnv = process.env): boolean => env.SPONSOR_PAGES === "true";
