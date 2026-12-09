/**
 * tools/generate-pulse-brand-suite.mjs
 *
 * Top 0.1% Creator Broadcast Visual Suite Generator for PULSE GAMING.
 * Renders all 19 native-resolution PNG assets into branding/ using Playwright + Chromium
 * with precision vector SVG geometry, obsidian carbon micro-grids, molten amber (#FF6B1A)
 * volumetric lighting, strict 6-colour palette compliance, and British English (RUMOURS).
 *
 * Usage: node tools/generate-pulse-brand-suite.mjs
 *
 * Not the live identity (brand review, 9 Dec 2026): the channel's banner, profile picture, thumbnails and the
 * pulsegmg.com site come from the factory (C:/PulseFactory/factory, brand/BRAND.md: Anton and Inter, ink #0B0B0E,
 * the ring-and-heartbeat mark). Nothing live reads these files; keep the factory as the one source of the look.
 */

import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BRANDING_DIR = path.join(ROOT, "branding");

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const searchPaths = [
    ROOT,
    "C:/Claude/gta-vi",
    "C:/Claude/sme-tools/fm-tender-toolkit",
    "C:/Claude/orryy-os",
  ];
  for (const mod of ["playwright", "playwright-core"]) {
    try {
      return require(require.resolve(mod, { paths: searchPaths }));
    } catch {}
  }
  throw new Error("Playwright not found in local workspaces.");
}
const { chromium } = loadPlaywright();

const COLORS = {
  amber: "#FF6B1A",
  amberHot: "#FFB887",
  bg: "#0D0D0F",
  surface: "#141418",
  border: "#24242A",
  text: "#F0F0F0",
  red: "#FF2D2D",
  green: "#22C55E",
  muted: "#6B7280",
};

const BASE_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Space+Grotesk:wght@600;700&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: ${COLORS.bg};
    color: ${COLORS.text};
    font-family: 'Inter', 'Segoe UI', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: ${COLORS.bg};
  }
  .carbon-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px),
      linear-gradient(0deg, rgba(255,255,255,0.028) 1px, transparent 1px),
      radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 48px 48px, 48px 48px, 12px 12px;
    pointer-events: none;
  }
  .vignette {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at 50% 50%, transparent 32%, rgba(5,5,7,0.78) 100%);
    pointer-events: none;
  }
  .grain {
    position: absolute;
    inset: 0;
    opacity: 0.055;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
    mix-blend-mode: overlay;
    pointer-events: none;
  }
  .embers {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .ember {
    position: absolute;
    border-radius: 50%;
    background: ${COLORS.amber};
    box-shadow: 0 0 12px ${COLORS.amber}, 0 0 24px rgba(255,107,26,0.6);
  }
`;

function emberField(seed = 1, count = 26) {
  let out = '<div class="embers">';
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < count; i++) {
    const left = (8 + rand() * 84).toFixed(1);
    const top = (10 + rand() * 80).toFixed(1);
    const size = (2 + rand() * 4.2).toFixed(1);
    const opacity = (0.18 + rand() * 0.65).toFixed(2);
    out += `<span class="ember" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;opacity:${opacity}"></span>`;
  }
  out += "</div>";
  return out;
}

/**
 * Iconic single-peak luminous EKG signal SVG (strictly ONE sharp dramatic peak).
 */
function ekgSvg({ width = 420, height = 140, strokeWidth = 7, id = "ekg1", hotCore = true }) {
  return `<svg width="${width}" height="${height}" viewBox="0 0 420 140" fill="none" style="overflow:visible;display:block">
    <defs>
      <linearGradient id="${id}-g" x1="0%" y1="50%" x2="100%" y2="50%">
        <stop offset="0%" stop-color="#FF6B1A" stop-opacity="0"/>
        <stop offset="14%" stop-color="#FF6B1A" stop-opacity="0.9"/>
        <stop offset="50%" stop-color="#FFB887" stop-opacity="1"/>
        <stop offset="86%" stop-color="#FF6B1A" stop-opacity="0.9"/>
        <stop offset="100%" stop-color="#FF6B1A" stop-opacity="0"/>
      </linearGradient>
      <filter id="${id}-f" x="-30%" y="-40%" width="160%" height="180%">
        <feGaussianBlur stdDeviation="10" result="blur1"/>
        <feGaussianBlur stdDeviation="3.5" result="blur2"/>
        <feMerge>
          <feMergeNode in="blur1"/>
          <feMergeNode in="blur2"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </defs>
    <path d="M4 86 H162 L182 86 L210 12 L238 124 L256 86 H416" stroke="url(#${id}-g)" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" filter="url(#${id}-f)"/>
    ${hotCore ? `<path d="M24 86 H162 L182 86 L210 12 L238 124 L256 86 H396" stroke="#FFE1CC" stroke-opacity="0.72" stroke-width="${Math.max(1.8, strokeWidth * 0.28)}" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
  </svg>`;
}

function wrapDoc(bodyHtml, extraCss = "", transparent = false) {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><style>${BASE_CSS}${transparent ? "html,body,.canvas{background:transparent !important}" : ""}${extraCss}</style></head><body>${bodyHtml}</body></html>`;
}

// ---------- ASSET TEMPLATES ----------

function profilePictureHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:center;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,rgba(255,107,26,0.24) 0%,rgba(255,107,26,0.06) 36%,transparent 65%);"></div>
      ${emberField(11, 22)}
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;width:74%;height:74%;border-radius:50%;border:2px solid rgba(255,107,26,0.2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;background:radial-gradient(circle at 50% 45%,rgba(22,20,22,0.72),rgba(13,13,15,0.88));box-shadow:0 36px 90px rgba(0,0,0,0.75),inset 0 1px 0 rgba(255,255,255,0.07);">
        ${ekgSvg({ width: 520, height: 220, strokeWidth: 11, id: "pp" })}
        <div style="text-align:center;margin-top:-12px;">
          <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:66px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;text-shadow:0 6px 28px rgba(0,0,0,0.9),0 0 36px rgba(255,107,26,0.25);">PULSE GAMING</div>
          <div style="margin-top:12px;font-size:17px;font-weight:700;letter-spacing:0.34em;color:#FF6B1A;text-transform:uppercase;">GAMING NEWS, CHECKED</div>
        </div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function discordIconHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:center;">
      <div class="carbon-grid" style="background-size:28px 28px,28px 28px,8px 8px;"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(255,107,26,0.34) 0%,rgba(255,107,26,0.08) 42%,transparent 70%);"></div>
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
        ${ekgSvg({ width: 410, height: 190, strokeWidth: 15, id: "disc" })}
        <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:52px;font-weight:700;letter-spacing:0.22em;color:#F0F0F0;margin-top:-8px;">PULSE</div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function watermarkHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:center;">
      ${ekgSvg({ width: 256, height: 180, strokeWidth: 16, id: "wm", hotCore: true })}
    </div>`,
    "",
    true
  );
}

function youtubeBannerHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:center;">
      <div class="carbon-grid" style="background-size:64px 64px,64px 64px,16px 16px;"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(56% 42% at 50% 50%,rgba(255,107,26,0.22) 0%,rgba(255,107,26,0.06) 45%,transparent 75%),linear-gradient(180deg,rgba(8,8,10,0.85) 0%,transparent 26%,transparent 74%,rgba(8,8,10,0.88) 100%);"></div>
      <div style="position:absolute;top:50%;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent 0%,rgba(255,107,26,0.28) 20%,rgba(255,107,26,0.75) 50%,rgba(255,107,26,0.28) 80%,transparent 100%);"></div>
      ${emberField(21, 38)}
      <div class="vignette"></div>
      <!-- Safe area 1546x423 centered -->
      <div style="position:relative;z-index:2;width:1420px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:24px;padding:8px 20px;border:1px solid rgba(255,107,26,0.34);background:rgba(20,20,24,0.82);border-radius:999px;">
          <span style="width:10px;height:10px;border-radius:50%;background:#FF2D2D;box-shadow:0 0 14px #FF2D2D;"></span>
          <span style="font-size:17px;font-weight:800;letter-spacing:0.28em;color:#F0F0F0;">GAMING NEWS · RANKINGS · DOCUMENTARIES</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:center;gap:28px;width:100%;">
          <span style="font-family:'Space Grotesk','Inter',sans-serif;font-size:132px;font-weight:700;letter-spacing:0.12em;color:#F0F0F0;text-shadow:0 12px 44px rgba(0,0,0,0.9);">PULSE</span>
          <div style="width:270px;margin:-30px -16px 0;">
            ${ekgSvg({ width: 270, height: 170, strokeWidth: 9, id: "ytb" })}
          </div>
          <span style="font-family:'Space Grotesk','Inter',sans-serif;font-size:132px;font-weight:700;letter-spacing:0.12em;color:#F0F0F0;text-shadow:0 12px 44px rgba(0,0,0,0.9);">GAMING</span>
        </div>
        <div style="margin-top:16px;font-size:30px;font-weight:700;letter-spacing:0.42em;color:#FF6B1A;text-transform:uppercase;text-shadow:0 0 28px rgba(255,107,26,0.45);">GAMING NEWS, CHECKED.</div>
        <div style="margin-top:26px;display:flex;gap:14px;">
          <span style="padding:7px 16px;border-radius:4px;background:#FF2D2D;color:#F0F0F0;font-size:15px;font-weight:900;letter-spacing:0.2em;">BREAKING</span>
          <span style="padding:7px 16px;border-radius:4px;background:#FF2D2D;color:#F0F0F0;font-size:15px;font-weight:900;letter-spacing:0.2em;">LEAKS</span>
          <span style="padding:7px 16px;border-radius:4px;background:#FF6B1A;color:#0D0D0F;font-size:15px;font-weight:900;letter-spacing:0.2em;">RUMOURS</span>
          <span style="padding:7px 16px;border-radius:4px;background:#22C55E;color:#0D0D0F;font-size:15px;font-weight:900;letter-spacing:0.2em;">CONFIRMED</span>
        </div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function horizontalBannerHtml(wideLabel = "@PULSEGMG") {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:flex-end;padding:0 96px;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(50% 90% at 68% 50%,rgba(255,107,26,0.22) 0%,rgba(255,107,26,0.05) 48%,transparent 75%);"></div>
      <div style="position:absolute;top:50%;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent 0%,rgba(255,107,26,0.18) 28%,rgba(255,107,26,0.65) 66%,transparent 100%);"></div>
      ${emberField(33, 24)}
      <div class="vignette"></div>
      <!-- Left third kept clean for profile picture overlap -->
      <div style="position:relative;z-index:2;width:66%;display:flex;flex-direction:column;align-items:flex-end;text-align:right;">
        <div style="display:flex;align-items:center;gap:22px;">
          ${ekgSvg({ width: 175, height: 92, strokeWidth: 8, id: "twb" })}
          <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:78px;font-weight:700;letter-spacing:0.12em;color:#F0F0F0;line-height:1;">PULSE GAMING</div>
        </div>
        <div style="margin-top:16px;font-size:22px;font-weight:700;letter-spacing:0.36em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
        <div style="margin-top:18px;display:flex;align-items:center;gap:12px;">
          <span style="padding:5px 12px;border-radius:4px;background:#FF2D2D;color:#F0F0F0;font-size:12px;font-weight:800;letter-spacing:0.16em;">LEAKS</span>
          <span style="padding:5px 12px;border-radius:4px;background:#FF6B1A;color:#0D0D0F;font-size:12px;font-weight:800;letter-spacing:0.16em;">RUMOURS</span>
          <span style="padding:5px 12px;border-radius:4px;background:#22C55E;color:#0D0D0F;font-size:12px;font-weight:800;letter-spacing:0.16em;">CONFIRMED</span>
          <span style="font-size:13px;font-weight:700;letter-spacing:0.2em;color:#6B7280;margin-left:8px;">${wideLabel}</span>
        </div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function thumbnailBgHtml(vertical = false) {
  return wrapDoc(
    `<div class="canvas">
      <div class="carbon-grid" style="background-size:${vertical ? "44px 44px,44px 44px,11px 11px" : "56px 56px,56px 56px,14px 14px"};"></div>
      <div style="position:absolute;inset:0;background:
        radial-gradient(${vertical ? "85% 42% at 50% 62%" : "58% 72% at 76% 58%"}, rgba(255,107,26,0.34) 0%, rgba(255,107,26,0.11) 42%, transparent 72%),
        radial-gradient(${vertical ? "60% 30% at 50% 14%" : "45% 55% at 18% 20%"}, rgba(255,107,26,0.09) 0%, transparent 64%),
        linear-gradient(${vertical ? "180deg" : "90deg"}, rgba(13,13,15,0.92) 0%, rgba(13,13,15,0.55) 45%, rgba(13,13,15,0.18) 100%);"></div>
      <!-- Architectural subtle light beam -->
      <div style="position:absolute;${vertical ? "top:54%;left:-10%;right:-10%;height:2px;" : "top:0;bottom:0;right:24%;width:2px;"}background:linear-gradient(${vertical ? "90deg" : "180deg"},transparent,rgba(255,107,26,0.55),transparent);filter:blur(2px);"></div>
      ${emberField(vertical ? 45 : 44, vertical ? 34 : 30)}
      <div class="vignette"></div>
      <div class="grain"></div>
    </div>`
  );
}

function introOutroCardHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:120px 80px;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(75% 44% at 50% 48%,rgba(255,107,26,0.24) 0%,rgba(255,107,26,0.06) 44%,transparent 72%);"></div>
      <div style="position:absolute;top:110px;left:72px;right:72px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:24px;">
        <span style="display:inline-flex;align-items:center;gap:12px;font-size:20px;font-weight:800;letter-spacing:0.26em;color:#FF6B1A;">
          <span style="width:12px;height:12px;border-radius:50%;background:#FF2D2D;box-shadow:0 0 14px #FF2D2D;"></span>SIGNAL LOCKED
        </span>
        <span style="font-size:18px;font-weight:700;letter-spacing:0.22em;color:#6B7280;">@PULSEGMG</span>
      </div>
      ${emberField(55, 32)}
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center;">
        ${ekgSvg({ width: 760, height: 260, strokeWidth: 10, id: "io" })}
        <div style="margin-top:24px;font-family:'Space Grotesk','Inter',sans-serif;font-size:102px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;line-height:1;text-shadow:0 12px 44px rgba(0,0,0,0.9);">PULSE GAMING</div>
        <div style="margin-top:28px;font-size:28px;font-weight:700;letter-spacing:0.38em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
        <div style="margin-top:52px;display:flex;gap:16px;">
          <span style="padding:10px 22px;border-radius:6px;background:#FF2D2D;color:#F0F0F0;font-size:18px;font-weight:900;letter-spacing:0.2em;">BREAKING</span>
          <span style="padding:10px 22px;border-radius:6px;background:#FF6B1A;color:#0D0D0F;font-size:18px;font-weight:900;letter-spacing:0.2em;">RUMOURS</span>
          <span style="padding:10px 22px;border-radius:6px;background:#22C55E;color:#0D0D0F;font-size:18px;font-weight:900;letter-spacing:0.2em;">CONFIRMED</span>
        </div>
      </div>
      <div style="position:absolute;bottom:120px;left:72px;right:72px;text-align:center;border-top:1px solid rgba(255,255,255,0.08);padding-top:28px;font-size:20px;font-weight:700;letter-spacing:0.28em;color:#6B7280;">SUBSCRIBE FOR DAILY 60-SECOND BRIEFINGS</div>
      <div class="grain"></div>
    </div>`
  );
}

function endScreenHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;flex-direction:column;justify-content:space-between;padding:56px 86px 64px;">
      <div class="carbon-grid" style="background-size:56px 56px,56px 56px,14px 14px;"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(50% 60% at 78% 52%,rgba(255,107,26,0.2) 0%,transparent 65%),radial-gradient(60% 45% at 50% 100%,rgba(255,107,26,0.16) 0%,transparent 70%);"></div>
      ${emberField(66, 28)}
      <div class="vignette"></div>

      <!-- Top broadcast masthead -->
      <div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #24242A;padding-bottom:24px;">
        <div style="display:flex;align-items:center;gap:18px;">
          ${ekgSvg({ width: 112, height: 54, strokeWidth: 7, id: "es1" })}
          <div>
            <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:34px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;line-height:1;">PULSE GAMING</div>
            <div style="margin-top:6px;font-size:13px;font-weight:700;letter-spacing:0.3em;color:#6B7280;">GAMING NEWS, CHECKED.</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;padding:8px 18px;border:1px solid rgba(255,107,26,0.35);background:rgba(20,20,24,0.85);border-radius:6px;">
          <span style="width:9px;height:9px;border-radius:50%;background:#FF6B1A;box-shadow:0 0 12px #FF6B1A;"></span>
          <span style="font-size:14px;font-weight:800;letter-spacing:0.22em;color:#F0F0F0;">END OF BRIEFING</span>
        </div>
      </div>

      <!-- Main YouTube End Screen Layout Zones -->
      <div style="position:relative;z-index:2;display:grid;grid-template-columns:1.25fr 0.75fr;gap:72px;align-items:center;flex:1;padding:24px 0;">
        <div>
          <div style="font-size:15px;font-weight:800;letter-spacing:0.28em;color:#FF6B1A;margin-bottom:16px;">NEXT VERIFIED BRIEFING</div>
          <div style="width:100%;aspect-ratio:16/9;background:rgba(20,20,24,0.72);border:1.5px solid #2A2A32;border-top:3px solid #FF6B1A;border-radius:14px;box-shadow:0 28px 80px rgba(0,0,0,0.65),inset 0 1px 0 rgba(255,255,255,0.06);"></div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;text-align:center;">
          <div style="width:310px;height:310px;border-radius:50%;border:3px solid #FF6B1A;background:rgba(20,20,24,0.75);box-shadow:0 0 60px rgba(255,107,26,0.3),inset 0 0 36px rgba(255,107,26,0.14);"></div>
          <div style="margin-top:28px;font-size:24px;font-weight:900;letter-spacing:0.26em;color:#F0F0F0;">SUBSCRIBE</div>
          <div style="margin-top:8px;font-size:16px;font-weight:700;letter-spacing:0.22em;color:#FF6B1A;">@PULSEGMG</div>
        </div>
      </div>

      <!-- Bottom razor EKG line -->
      <div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:center;">
        <svg width="1748" height="44" viewBox="0 0 1748 44" fill="none">
          <path d="M0 24 H810 L832 24 L864 4 L892 40 L912 24 H1748" stroke="#FF6B1A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function ogImageHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;flex-direction:column;justify-content:space-between;padding:54px 68px;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(56% 70% at 50% 48%,rgba(255,107,26,0.22) 0%,transparent 70%);"></div>
      ${emberField(77, 24)}
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;">
        <span style="display:inline-flex;align-items:center;gap:10px;font-size:14px;font-weight:800;letter-spacing:0.24em;color:#FF6B1A;">
          <span style="width:9px;height:9px;border-radius:50%;background:#FF6B1A;box-shadow:0 0 12px #FF6B1A;"></span>LIVE INTEL WIRE
        </span>
        <span style="font-size:13px;font-weight:700;letter-spacing:0.2em;color:#6B7280;">@PULSEGMG</span>
      </div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center;">
        ${ekgSvg({ width: 420, height: 136, strokeWidth: 9, id: "og" })}
        <div style="margin-top:12px;font-family:'Space Grotesk','Inter',sans-serif;font-size:84px;font-weight:700;letter-spacing:0.12em;color:#F0F0F0;line-height:1;">PULSE GAMING</div>
        <div style="margin-top:16px;font-size:22px;font-weight:700;letter-spacing:0.38em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
      </div>
      <div style="position:relative;z-index:2;display:flex;justify-content:center;gap:12px;">
        <span style="padding:7px 14px;border-radius:4px;background:#FF2D2D;color:#F0F0F0;font-size:13px;font-weight:900;letter-spacing:0.18em;">BREAKING</span>
        <span style="padding:7px 14px;border-radius:4px;background:#FF2D2D;color:#F0F0F0;font-size:13px;font-weight:900;letter-spacing:0.18em;">LEAKS</span>
        <span style="padding:7px 14px;border-radius:4px;background:#FF6B1A;color:#0D0D0F;font-size:13px;font-weight:900;letter-spacing:0.18em;">RUMOURS</span>
        <span style="padding:7px 14px;border-radius:4px;background:#22C55E;color:#0D0D0F;font-size:13px;font-weight:900;letter-spacing:0.18em;">CONFIRMED</span>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function emailHeaderHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:space-between;padding:0 64px;border-bottom:3px solid #FF6B1A;">
      <div class="carbon-grid" style="background-size:36px 36px,36px 36px,9px 9px;"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(46% 120% at 24% 50%,rgba(255,107,26,0.22) 0%,transparent 72%);"></div>
      <div style="position:relative;z-index:2;display:flex;align-items:center;gap:24px;">
        ${ekgSvg({ width: 150, height: 76, strokeWidth: 8, id: "em" })}
        <div>
          <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:52px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;line-height:1;">PULSE GAMING</div>
          <div style="margin-top:10px;font-size:16px;font-weight:700;letter-spacing:0.34em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
        </div>
      </div>
      <div style="position:relative;z-index:2;text-align:right;">
        <div style="padding:8px 16px;border-radius:5px;background:#FF2D2D;color:#F0F0F0;font-size:14px;font-weight:900;letter-spacing:0.2em;display:inline-block;">DAILY WIRE</div>
        <div style="margin-top:10px;font-size:14px;font-weight:700;letter-spacing:0.2em;color:#6B7280;">@PULSEGMG</div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function highlightCoverHtml({ label, color, iconSvg, seed }) {
  return wrapDoc(
    `<div class="canvas" style="display:flex;align-items:center;justify-content:center;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(60% 34% at 50% 50%,${color}2E 0%,transparent 68%);"></div>
      ${emberField(seed, 16)}
      <div class="vignette"></div>
      <!-- Centered strictly inside 500x500 Instagram circular crop zone -->
      <div style="position:relative;z-index:2;width:540px;height:540px;border-radius:50%;border:3px solid ${color}66;background:radial-gradient(circle at 50% 42%,rgba(24,24,28,0.9),rgba(13,13,15,0.96));box-shadow:0 0 80px ${color}33,inset 0 1px 0 rgba(255,255,255,0.08);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;">
        <div style="filter:drop-shadow(0 0 22px ${color}AA);">${iconSvg}</div>
        <div style="font-family:'Space Grotesk','Inter',sans-serif;font-size:46px;font-weight:700;letter-spacing:0.22em;color:#F0F0F0;">${label}</div>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function collabCardHtml() {
  return wrapDoc(
    `<div class="canvas" style="display:flex;flex-direction:column;justify-content:space-between;padding:74px;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(64% 64% at 50% 50%,rgba(255,107,26,0.22) 0%,transparent 70%);"></div>
      ${emberField(88, 26)}
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #24242A;padding-bottom:24px;">
        <span style="padding:7px 14px;border-radius:4px;background:#FF6B1A;color:#0D0D0F;font-size:15px;font-weight:900;letter-spacing:0.22em;">FEATURED COLLABORATION</span>
        <span style="font-size:16px;font-weight:700;letter-spacing:0.22em;color:#6B7280;">@PULSEGMG</span>
      </div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center;">
        ${ekgSvg({ width: 520, height: 180, strokeWidth: 10, id: "col" })}
        <div style="margin-top:20px;font-family:'Space Grotesk','Inter',sans-serif;font-size:74px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;">PULSE GAMING</div>
        <div style="margin-top:16px;font-size:22px;font-weight:700;letter-spacing:0.36em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
      </div>
      <div style="position:relative;z-index:2;border-top:1px solid #24242A;padding-top:24px;display:flex;justify-content:space-between;font-size:16px;font-weight:700;letter-spacing:0.2em;color:#6B7280;">
        <span>BROADCAST INTELLIGENCE</span>
        <span>PRESS &amp; PARTNERSHIPS</span>
      </div>
      <div class="grain"></div>
    </div>`
  );
}

function followUsCardHtml() {
  const rows = [
    ["YOUTUBE", "@PulseGMG"],
    ["TIKTOK", "@pulsegmg"],
    ["INSTAGRAM", "@pulsegmg"],
    ["X / TWITTER", "@PulseGMG"],
  ];
  return wrapDoc(
    `<div class="canvas" style="display:flex;flex-direction:column;justify-content:space-between;padding:120px 84px;">
      <div class="carbon-grid"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(76% 42% at 50% 30%,rgba(255,107,26,0.22) 0%,transparent 70%);"></div>
      ${emberField(99, 28)}
      <div class="vignette"></div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;text-align:center;">
        ${ekgSvg({ width: 520, height: 180, strokeWidth: 9, id: "fol" })}
        <div style="margin-top:22px;font-family:'Space Grotesk','Inter',sans-serif;font-size:84px;font-weight:700;letter-spacing:0.14em;color:#F0F0F0;">PULSE GAMING</div>
        <div style="margin-top:16px;font-size:24px;font-weight:700;letter-spacing:0.36em;color:#FF6B1A;">GAMING NEWS, CHECKED.</div>
      </div>
      <div style="position:relative;z-index:2;display:grid;gap:22px;">
        ${rows
          .map(
            ([plat, handle]) => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:28px 34px;background:rgba(20,20,24,0.86);border:1.5px solid #24242A;border-left:4px solid #FF6B1A;border-radius:12px;">
            <span style="font-size:22px;font-weight:800;letter-spacing:0.24em;color:#6B7280;">${plat}</span>
            <span style="font-family:'Space Grotesk','Inter',sans-serif;font-size:34px;font-weight:700;letter-spacing:0.06em;color:#F0F0F0;">${handle}</span>
          </div>`
          )
          .join("")}
      </div>
      <div style="position:relative;z-index:2;text-align:center;font-size:18px;font-weight:800;letter-spacing:0.3em;color:#6B7280;">3 DAILY BRIEFINGS · ZERO FLUFF</div>
      <div class="grain"></div>
    </div>`
  );
}

const ASSETS = [
  {
    files: ["profile_picture.png", "1. Profile Picture.png"],
    width: 1080,
    height: 1080,
    html: profilePictureHtml(),
  },
  {
    files: ["youtube_banner.png", "2. YouTube Channel Banner.png"],
    width: 2560,
    height: 1440,
    html: youtubeBannerHtml(),
  },
  {
    files: ["twitter_banner.png", "3. Twitter Banner.png"],
    width: 1500,
    height: 500,
    html: horizontalBannerHtml("@PULSEGMG"),
  },
  {
    files: ["facebook_cover.png", "4. Facebook Cover Photo.png"],
    width: 1640,
    height: 624,
    html: horizontalBannerHtml("PULSE GAMING"),
  },
  {
    files: ["watermark.png", "5. YouTube Watermark.png"],
    width: 300,
    height: 300,
    omitBackground: true,
    html: watermarkHtml(),
  },
  {
    files: ["thumbnail_bg.png", "6. YouTube Thumbnail Background Template.png"],
    width: 1920,
    height: 1080,
    html: thumbnailBgHtml(false),
  },
  {
    files: ["discord_icon.png", "7. Discord Server Icon.png"],
    width: 512,
    height: 512,
    html: discordIconHtml(),
  },
  {
    files: ["highlight_leaks.png", "8a. Instagram Story Highlight Covers - Leaks.png"],
    width: 1080,
    height: 1920,
    html: highlightCoverHtml({
      label: "LEAKS",
      color: COLORS.red,
      seed: 101,
      iconSvg: `<svg width="160" height="160" viewBox="0 0 64 64" fill="none"><rect x="14" y="28" width="36" height="26" rx="5" stroke="#FF2D2D" stroke-width="3.8"/><path d="M22 28V20C22 14.5 26.5 10 32 10C37.5 10 42 14.5 42 20V24" stroke="#FF2D2D" stroke-width="3.8" stroke-linecap="round"/><circle cx="32" cy="40" r="3.5" fill="#FF2D2D"/></svg>`,
    }),
  },
  {
    files: ["highlight_confirmed.png", "8b. Instagram Story Highlight Covers - Confirmed.png"],
    width: 1080,
    height: 1920,
    html: highlightCoverHtml({
      label: "CONFIRMED",
      color: COLORS.green,
      seed: 102,
      iconSvg: `<svg width="160" height="160" viewBox="0 0 64 64" fill="none"><path d="M32 8L52 16V31C52 44.5 43.4 53.6 32 57C20.6 53.6 12 44.5 12 31V16L32 8Z" stroke="#22C55E" stroke-width="3.8" stroke-linejoin="round"/><path d="M22 33L29 40L43 25" stroke="#22C55E" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    }),
  },
  {
    files: ["highlight_rumours.png", "8c. Instagram Story Highlight Covers - Rumours.png"],
    width: 1080,
    height: 1920,
    html: highlightCoverHtml({
      label: "RUMOURS",
      color: COLORS.amber,
      seed: 103,
      iconSvg: `<svg width="160" height="160" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="22" stroke="#FF6B1A" stroke-width="3.2" stroke-opacity="0.5"/><circle cx="32" cy="32" r="13" stroke="#FF6B1A" stroke-width="3.5"/><circle cx="32" cy="32" r="4" fill="#FF6B1A"/><path d="M32 32L47 17" stroke="#FF6B1A" stroke-width="3.8" stroke-linecap="round"/></svg>`,
    }),
  },
  {
    files: ["highlight_breaking.png", "8d. Instagram Story Highlight Covers - Breaking.png"],
    width: 1080,
    height: 1920,
    html: highlightCoverHtml({
      label: "BREAKING",
      color: COLORS.red,
      seed: 104,
      iconSvg: `<svg width="160" height="160" viewBox="0 0 64 64" fill="none"><path d="M35 8L15 36H31L28 56L49 27H33L35 8Z" stroke="#FF2D2D" stroke-width="3.8" stroke-linejoin="round"/></svg>`,
    }),
  },
  {
    files: ["highlight_about.png", "8e. Instagram Story Highlight Covers - About.png"],
    width: 1080,
    height: 1920,
    html: highlightCoverHtml({
      label: "ABOUT",
      color: COLORS.amber,
      seed: 105,
      iconSvg: `<svg width="180" height="120" viewBox="0 0 96 64" fill="none"><path d="M4 38H34L40 38L48 8L56 54L62 38H92" stroke="#FF6B1A" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    }),
  },
  {
    files: ["shorts_thumbnail_bg.png", "9. YouTube Shorts Thumbnail Template.png"],
    width: 1080,
    height: 1920,
    html: thumbnailBgHtml(true),
  },
  {
    files: ["intro_outro_card.png", "10. Intro-Outro Card for Videos.png"],
    width: 1080,
    height: 1920,
    html: introOutroCardHtml(),
  },
  {
    files: ["email_header.png", "11. Email-Newsletter Header.png"],
    width: 1200,
    height: 400,
    html: emailHeaderHtml(),
  },
  {
    files: ["og_image.png", "12. Open Graph-Link Preview Image.png"],
    width: 1200,
    height: 630,
    html: ogImageHtml(),
  },
  {
    files: ["13. YouTube End Screen Template (1920x1080).png"],
    width: 1920,
    height: 1080,
    html: endScreenHtml(),
  },
  {
    files: ["15. Collaboration-Feature Card (1080x1080).png"],
    width: 1080,
    height: 1080,
    html: collabCardHtml(),
  },
  {
    files: ["16. Follow Us Social Card (1080x1920).png"],
    width: 1080,
    height: 1920,
    html: followUsCardHtml(),
  },
];

async function main() {
  fs.mkdirSync(BRANDING_DIR, { recursive: true });
  const chromeExe = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find((p) => fs.existsSync(p));
  const browser = await chromium.launch(
    chromeExe ? { headless: true, executablePath: chromeExe } : { headless: true }
  );
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    let written = 0;
    for (const asset of ASSETS) {
      await page.setViewportSize({ width: asset.width, height: asset.height });
      await page.setContent(asset.html, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      const primaryPath = path.join(BRANDING_DIR, asset.files[0]);
      await page.screenshot({
        path: primaryPath,
        type: "png",
        omitBackground: Boolean(asset.omitBackground),
      });
      written++;
      for (const alias of asset.files.slice(1)) {
        fs.copyFileSync(primaryPath, path.join(BRANDING_DIR, alias));
        written++;
      }
      console.log(`[ok] ${asset.files[0]} (${asset.width}x${asset.height})`);
    }
    console.log(`\nGenerated ${ASSETS.length} unique brand masters (${written} files updated in branding/).`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
