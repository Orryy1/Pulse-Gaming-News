/*
  Blog Templates - Broadcast Gaming Intelligence Wire
  Strict 6-colour Pulse Gaming brand palette (#0D0D0F, #FF6B1A, #F0F0F0, #FF2D2D, #22C55E, #6B7280).
  British English throughout (RUMOURS). Zero external CSS/JS frameworks.
*/

const brand = require('../brand');
const { normaliseAffiliateLinks } = require('../lib/affiliate-targeting');

const ACCENT = brand.PRIMARY || '#FF6B1A';
const BG = brand.SECONDARY || '#0D0D0F';
const TEXT = brand.TEXT || '#F0F0F0';
const RED = '#FF2D2D';
const GREEN = '#22C55E';
const MUTED = '#6B7280';

const PULSE_SVG_MARK = `<svg class="pulse-mark" viewBox="0 0 64 36" fill="none" aria-hidden="true">
  <defs>
    <filter id="pulse-glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.2" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <path d="M2 20H18L23 13L27 25L33 4L39 30L43 18L47 20H62" stroke="${ACCENT}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#pulse-glow)"/>
</svg>`;

const CARD_EKG_LINE = `<svg class="ekg-rule" viewBox="0 0 280 20" fill="none" preserveAspectRatio="none" aria-hidden="true">
  <path d="M0 12H226L232 8L237 15L243 2L249 18L254 12H280" stroke="${ACCENT}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function classifyBadge(rawFlair) {
  const f = String(rawFlair || '').toLowerCase();
  if (/breaking/.test(f)) return { label: 'BREAKING', key: 'breaking', cls: 'badge-red' };
  if (/leak/.test(f)) return { label: 'LEAK', key: 'leaks', cls: 'badge-red' };
  if (/confirm|verif/.test(f)) return { label: 'CONFIRMED', key: 'confirmed', cls: 'badge-green' };
  if (/rumour|rumor/.test(f)) return { label: 'RUMOUR', key: 'rumours', cls: 'badge-amber' };
  return { label: 'NEWS', key: 'news', cls: 'badge-grey' };
}

function formatDateGB(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();
  } catch {
    return '';
  }
}

function extractYoutubeId(url) {
  const match = String(url || '').match(/(?:v=|shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : '';
}

function sharedCss() {
  return `
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:${BG};
  --surface:#141418;
  --surface-2:#1A1A20;
  --border:#24242A;
  --accent:${ACCENT};
  --text:${TEXT};
  --red:${RED};
  --green:${GREEN};
  --muted:${MUTED};
}
html{scroll-behavior:smooth;-webkit-font-smoothing:antialiased}
body{
  background-color:var(--bg);
  background-image:
    linear-gradient(90deg,rgba(255,255,255,0.025) 1px,transparent 1px),
    linear-gradient(0deg,rgba(255,255,255,0.025) 1px,transparent 1px),
    radial-gradient(60rem 30rem at 50% -10%,rgba(255,107,26,0.11),transparent 65%);
  background-size:48px 48px,48px 48px,100% 100%;
  color:var(--text);
  font-family:'Inter','Segoe UI',system-ui,-apple-system,sans-serif;
  line-height:1.65;
  min-height:100vh;
}
a{color:inherit;text-decoration:none}
.wire-bar{
  background:#09090B;
  border-bottom:1px solid var(--border);
  font-size:11px;
  letter-spacing:0.12em;
  text-transform:uppercase;
}
.wire-inner{
  max-width:1220px;
  margin:0 auto;
  padding:8px 20px;
  display:flex;
  align-items:center;
  gap:14px;
  overflow:hidden;
  white-space:nowrap;
}
.wire-tag{
  display:inline-flex;
  align-items:center;
  gap:7px;
  color:var(--accent);
  font-weight:800;
  flex:none;
}
.wire-dot{
  width:7px;
  height:7px;
  border-radius:50%;
  background:var(--accent);
  box-shadow:0 0 10px var(--accent);
}
.wire-items{
  color:#C7C7CE;
  overflow:hidden;
  text-overflow:ellipsis;
}
.wire-items span{margin-right:18px}
.site-header{
  position:sticky;
  top:0;
  z-index:40;
  background:rgba(13,13,15,0.92);
  backdrop-filter:blur(16px);
  border-bottom:1px solid var(--border);
}
.header-inner{
  max-width:1220px;
  margin:0 auto;
  padding:14px 20px;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:18px;
  flex-wrap:wrap;
}
.brand-lockup{
  display:inline-flex;
  align-items:center;
  gap:12px;
}
.pulse-mark{width:46px;height:26px;flex:none}
.brand-name{
  display:block;
  font-size:18px;
  font-weight:900;
  letter-spacing:0.08em;
  text-transform:uppercase;
  line-height:1.05;
  color:var(--text);
}
.brand-tag{
  display:block;
  font-size:10px;
  font-weight:600;
  letter-spacing:0.18em;
  text-transform:uppercase;
  color:var(--muted);
  margin-top:3px;
}
.nav-tabs{
  display:flex;
  align-items:center;
  gap:4px;
  flex-wrap:wrap;
}
.nav-tab{
  background:transparent;
  border:0;
  border-bottom:2px solid transparent;
  color:#A1A1AA;
  font-family:inherit;
  font-size:12px;
  font-weight:700;
  letter-spacing:0.12em;
  text-transform:uppercase;
  padding:10px 12px;
  cursor:pointer;
  transition:color 140ms ease,border-color 140ms ease;
}
.nav-tab:hover,.nav-tab.active{color:var(--text);border-bottom-color:var(--accent)}
.btn-amber{
  display:inline-flex;
  align-items:center;
  gap:8px;
  background:var(--accent);
  color:#0D0D0F;
  font-size:12px;
  font-weight:800;
  letter-spacing:0.1em;
  text-transform:uppercase;
  padding:10px 16px;
  border-radius:6px;
  box-shadow:0 0 24px rgba(255,107,26,0.28);
  transition:filter 140ms ease,transform 140ms ease;
}
.btn-amber:hover{filter:brightness(1.08);transform:translateY(-1px)}
.badge{
  display:inline-flex;
  align-items:center;
  font-size:10px;
  font-weight:800;
  letter-spacing:0.14em;
  text-transform:uppercase;
  padding:4px 8px;
  border-radius:4px;
  line-height:1;
}
.badge-red{background:var(--red);color:#F0F0F0}
.badge-green{background:var(--green);color:#0D0D0F}
.badge-amber{background:var(--accent);color:#0D0D0F}
.badge-grey{background:#2A2A32;color:#D4D4D8}
.shell{max-width:1220px;margin:0 auto;padding:28px 20px 64px}
.site-footer{
  margin-top:56px;
  border-top:1px solid var(--border);
  padding:28px 20px;
  text-align:center;
  font-size:12px;
  letter-spacing:0.08em;
  text-transform:uppercase;
  color:var(--muted);
}
`;
}

/**
 * Full HTML page for an individual blog post (Broadcast Article Briefing).
 * @param {object} data - { title, slug, description, html, publishedAt, seoKeywords, story }
 */
function postTemplate(data) {
  const { title, slug, description, html, publishedAt, seoKeywords, story, storyImageSlug } = data;
  const ogImage = storyImageSlug
    ? `/blog/images/${storyImageSlug}.png`
    : ((story && story.article_image) || '');
  const youtubeUrl = (story && story.youtube_url) || '';
  const affiliateLinks = normaliseAffiliateLinks(story).slice(0, 4);
  const channelName = brand.CHANNEL_NAME || 'PULSE GAMING';
  const tagline = brand.TAGLINE || 'Verified leaks. Every day.';
  const baseUrl = process.env.RAILWAY_PUBLIC_URL || 'http://localhost:3001';
  const flair = (story && (story.classification || story.flair)) || '';
  const badge = classifyBadge(flair);
  const vidId = extractYoutubeId(youtubeUrl);

  const youtubeEmbed = vidId
    ? `<div class="short-stage">
        <div class="short-head"><span class="badge ${badge.cls}">${badge.label}</span><span class="meta-text">60-SECOND BRIEFING</span></div>
        <div class="yt-embed"><iframe width="315" height="560" src="https://www.youtube.com/embed/${vidId}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>
      </div>`
    : '';

  const heroArt = ogImage
    ? `<div class="briefing-hero-media"><img src="${escAttr(ogImage)}" alt="${escAttr(title)}" loading="eager" /></div>`
    : '';

  const affiliateCta = affiliateLinks.length
    ? `<div class="affiliate-stack">${affiliateLinks
        .map((link) => `<a href="${escapeHtml(link.url)}" class="btn-amber" target="_blank" rel="noopener noreferrer sponsored">${escapeHtml(link.label)} &rarr;</a>`)
        .join('')}</div>`
    : '';

  const jsonLdObj = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${baseUrl}/blog/${slug}.html`,
    },
    headline: title,
    description: description,
    datePublished: publishedAt,
    dateModified: publishedAt,
    author: { '@type': 'Organization', name: channelName, url: baseUrl },
    publisher: {
      '@type': 'Organization',
      name: channelName,
      url: baseUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${baseUrl}/branding/logo.png`,
      },
    },
  };

  if (ogImage) jsonLdObj.image = { '@type': 'ImageObject', url: ogImage };
  if (flair) jsonLdObj.articleSection = flair;
  if (seoKeywords) jsonLdObj.keywords = seoKeywords;
  if (vidId) {
    jsonLdObj.video = {
      '@type': 'VideoObject',
      name: title,
      description: description,
      thumbnailUrl: `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`,
      embedUrl: `https://www.youtube.com/embed/${vidId}`,
      uploadDate: publishedAt,
    };
  }

  const jsonLd = JSON.stringify(jsonLdObj);

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)} | ${escHtml(channelName)}</title>
<meta name="description" content="${escAttr(description)}">
<link rel="alternate" type="application/rss+xml" title="${escAttr(channelName)} RSS Feed" href="${escAttr(baseUrl)}/blog/rss.xml">
<meta property="og:title" content="${escAttr(title)}">
<meta property="og:description" content="${escAttr(description)}">
${ogImage ? `<meta property="og:image" content="${escAttr(ogImage)}">` : ''}
<meta property="og:type" content="article">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escAttr(title)}">
<meta name="twitter:description" content="${escAttr(description)}">
${ogImage ? `<meta name="twitter:image" content="${escAttr(ogImage)}">` : ''}
<script type="application/ld+json">${jsonLd}</script>
<style>
${sharedCss()}
.briefing-wrap{max-width:860px;margin:0 auto;padding:28px 20px 64px}
.back-link{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted);margin-bottom:22px}
.back-link:hover{color:var(--accent)}
.briefing-card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:32px}
.meta-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.meta-text{font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted)}
h1{font-size:clamp(26px,4vw,38px);font-weight:900;line-height:1.15;letter-spacing:-0.015em;text-transform:uppercase;color:var(--text);margin-bottom:18px}
.confidence-box{display:flex;align-items:center;gap:12px;background:#101014;border:1px solid var(--border);border-left:3px solid var(--green);border-radius:8px;padding:12px 16px;margin:20px 0 26px}
.confidence-dot{width:10px;height:10px;border-radius:50%;background:var(--green);box-shadow:0 0 10px rgba(34,197,94,0.55);flex:none}
.confidence-label{font-size:11px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted)}
.confidence-val{font-size:12px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:var(--green)}
.briefing-hero-media{margin:0 0 24px;border-radius:10px;overflow:hidden;border:1px solid var(--border);background:#0A0A0C}
.briefing-hero-media img{width:100%;max-height:440px;object-fit:cover;display:block}
article{font-size:16px;line-height:1.82;color:#D8D8DE}
article p{margin-bottom:18px}
article h2{font-size:20px;font-weight:800;letter-spacing:0.02em;text-transform:uppercase;color:var(--accent);margin:30px 0 12px}
article a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.short-stage{margin:26px 0;padding:18px;background:#0F0F13;border:1px solid var(--border);border-radius:10px;text-align:center}
.short-head{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:14px}
.yt-embed iframe{max-width:100%;border-radius:8px;border:1px solid var(--border)}
.affiliate-stack{display:flex;flex-wrap:wrap;gap:10px;margin-top:26px;padding-top:22px;border-top:1px solid var(--border)}
@media (max-width:640px){.briefing-card{padding:20px}}
</style>
<!-- AdSense slot -->
</head>
<body>
<header class="site-header">
  <div class="header-inner">
    <a href="/blog/" class="brand-lockup">
      ${PULSE_SVG_MARK}
      <span>
        <span class="brand-name">${escHtml(channelName)}</span>
        <span class="brand-tag">${escHtml(tagline)}</span>
      </span>
    </a>
    <a href="https://www.youtube.com/@PulseGMG" target="_blank" rel="noopener noreferrer" class="btn-amber">WATCH @PULSEGMG</a>
  </div>
</header>
<main class="briefing-wrap">
  <a href="/blog/" class="back-link">&larr; Back to ${escHtml(channelName)} Wire</a>
  <div class="briefing-card">
    <div class="meta-row">
      <span class="badge ${badge.cls}">${badge.label}</span>
      <span class="meta-text">PUBLISHED ${formatDateGB(publishedAt)}</span>
    </div>
    <h1>${escHtml(title)}</h1>
    <div class="confidence-box">
      <span class="confidence-dot" aria-hidden="true"></span>
      <div>
        <div class="confidence-label">SOURCE VERIFICATION · PULSE INTEL DESK</div>
        <div class="confidence-val">${badge.label === 'CONFIRMED' ? 'OFFICIALLY CONFIRMED' : badge.label === 'RUMOUR' ? 'UNCONFIRMED · CREDIBLE SOURCES' : 'CORROBORATED INDUSTRY FILING'}</div>
      </div>
    </div>
    ${heroArt}
    ${youtubeEmbed}
    <article>${html}</article>
    ${affiliateCta}
  </div>
</main>
<footer class="site-footer">&copy; ${new Date().getFullYear()} ${escHtml(channelName)} · VERIFIED LEAKS. EVERY DAY.</footer>
</body>
</html>`;
}

/**
 * Paginated Broadcast Newsroom Index Page.
 * @param {Array} posts - array of { title, slug, description, publishedAt, story }
 * @param {number} page - current page (1-based)
 * @param {number} totalPages
 */
function indexTemplate(posts, page, totalPages) {
  const channelName = brand.CHANNEL_NAME || 'PULSE GAMING';
  const tagline = brand.TAGLINE || 'Verified leaks. Every day.';
  const list = Array.isArray(posts) ? posts : [];
  const heroPost = list[0] || null;
  const feedPosts = list.slice(1, 5);
  const briefingPosts = list.slice(0, 4);
  const restPosts = list.slice(5);

  const tickerText = list.slice(0, 4).map((p) => `<span>&bull; ${escHtml(p.title)}</span>`).join('') || '<span>VERIFIED GAMING LEAKS, RUMOURS &amp; BREAKING INTEL UPDATED DAILY</span>';

  const heroHtml = heroPost
    ? (() => {
        const b = classifyBadge(heroPost.story && (heroPost.story.classification || heroPost.story.flair));
        const img = (heroPost.story && heroPost.story.article_image) || '/branding/thumbnail_bg.png';
        return `<article class="hero-story" data-cat="${b.key}">
          <a href="/blog/${heroPost.slug}.html" class="hero-media">
            <img src="${escAttr(img)}" alt="${escAttr(heroPost.title)}" loading="eager" />
            <div class="hero-media-shade"></div>
          </a>
          <div class="hero-body">
            <div class="meta-row">
              <span class="badge ${b.cls}">${b.label}</span>
              <span class="meta-text">${formatDateGB(heroPost.publishedAt)}</span>
            </div>
            <h2><a href="/blog/${heroPost.slug}.html">${escHtml(heroPost.title)}</a></h2>
            <p>${escHtml(heroPost.description)}</p>
            <a href="/blog/${heroPost.slug}.html" class="read-link">READ FULL BRIEFING &rarr;</a>
          </div>
        </article>`;
      })()
    : '<div class="empty-wire">No briefings published yet.</div>';

  const feedHtml = feedPosts
    .map((p) => {
      const b = classifyBadge(p.story && (p.story.classification || p.story.flair));
      return `<article class="feed-item" data-cat="${b.key}">
        <div class="meta-row">
          <span class="badge ${b.cls}">${b.label}</span>
          <span class="meta-text">${formatDateGB(p.publishedAt)}</span>
        </div>
        <h3><a href="/blog/${p.slug}.html">${escHtml(p.title)}</a></h3>
      </article>`;
    })
    .join('\n');

  const briefingsHtml = briefingPosts
    .map((p) => {
      const img = (p.story && p.story.article_image) || '/branding/shorts_thumbnail_bg.png';
      return `<a href="/blog/${p.slug}.html" class="brief-tile" data-cat="shorts">
        <div class="brief-thumb">
          <img src="${escAttr(img)}" alt="" loading="lazy" />
          <span class="play-badge" aria-hidden="true">&#9654;</span>
        </div>
        <div class="brief-title">${escHtml(p.title)}</div>
        ${CARD_EKG_LINE}
      </a>`;
    })
    .join('\n');

  const archiveHtml = restPosts.length
    ? `<section class="archive-section">
        <div class="section-label">MORE ON THE WIRE</div>
        <div class="archive-grid">
          ${restPosts
            .map((p) => {
              const b = classifyBadge(p.story && (p.story.classification || p.story.flair));
              const img = (p.story && p.story.article_image) || '';
              return `<article class="archive-card" data-cat="${b.key}">
                ${img ? `<a href="/blog/${p.slug}.html" class="archive-img"><img src="${escAttr(img)}" alt="" loading="lazy" /></a>` : ''}
                <div class="archive-body">
                  <div class="meta-row"><span class="badge ${b.cls}">${b.label}</span><span class="meta-text">${formatDateGB(p.publishedAt)}</span></div>
                  <h3><a href="/blog/${p.slug}.html">${escHtml(p.title)}</a></h3>
                  <p>${escHtml(p.description)}</p>
                </div>
              </article>`;
            })
            .join('\n')}
        </div>
      </section>`
    : '';

  let pagination = '';
  if (totalPages > 1) {
    const links = [];
    if (page > 1) links.push(`<a class="page-btn" href="/blog/${page === 2 ? 'index' : 'page-' + (page - 1)}.html">&larr; Newer</a>`);
    links.push(`<span class="page-info">PAGE ${page} OF ${totalPages}</span>`);
    if (page < totalPages) links.push(`<a class="page-btn" href="/blog/page-${page + 1}.html">Older &rarr;</a>`);
    pagination = `<div class="pagination">${links.join('')}</div>`;
  }

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(channelName)} | Verified Leaks. Every Day.</title>
<meta name="description" content="${escAttr(tagline)}">
<link rel="alternate" type="application/rss+xml" title="${escAttr(channelName)} RSS Feed" href="/blog/rss.xml">
<meta property="og:title" content="${escHtml(channelName)} | Gaming Intelligence Wire">
<meta property="og:description" content="${escAttr(tagline)}">
<meta property="og:image" content="/branding/og_image.png">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="/branding/og_image.png">
<style>
${sharedCss()}
.newsroom-grid{
  display:grid;
  grid-template-columns:minmax(0,1.65fr) minmax(0,0.95fr);
  gap:20px;
  align-items:stretch;
}
.hero-story{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:12px;
  overflow:hidden;
  display:flex;
  flex-direction:column;
}
.hero-media{position:relative;display:block;aspect-ratio:16/9;background:#0A0A0D;overflow:hidden}
.hero-media img{width:100%;height:100%;object-fit:cover;display:block;transition:transform 320ms ease}
.hero-story:hover .hero-media img{transform:scale(1.03)}
.hero-media-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(13,13,15,0.08) 0%,rgba(20,20,24,0.94) 100%)}
.hero-body{padding:24px 26px 26px;display:flex;flex-direction:column;gap:12px;flex:1}
.meta-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.meta-text{font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:var(--muted)}
.hero-body h2{font-size:clamp(22px,2.5vw,30px);font-weight:900;line-height:1.15;letter-spacing:-0.015em;text-transform:uppercase}
.hero-body h2 a:hover{color:var(--accent)}
.hero-body p{color:#B4B4BC;font-size:14.5px;line-height:1.65}
.read-link{margin-top:auto;font-size:12px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:var(--accent)}
.read-link:hover{text-decoration:underline}

.intel-feed{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:12px;
  display:flex;
  flex-direction:column;
}
.feed-head{
  padding:16px 20px;
  border-bottom:1px solid var(--border);
  display:flex;
  align-items:center;
  gap:9px;
  font-size:12px;
  font-weight:800;
  letter-spacing:0.16em;
  text-transform:uppercase;
}
.feed-item{padding:18px 20px;border-bottom:1px solid var(--border)}
.feed-item:last-child{border-bottom:0}
.feed-item h3{margin-top:8px;font-size:14.5px;font-weight:800;line-height:1.38;text-transform:uppercase}
.feed-item h3 a:hover{color:var(--accent)}

.section-label{
  margin:34px 0 14px;
  font-size:12px;
  font-weight:800;
  letter-spacing:0.18em;
  text-transform:uppercase;
  color:#C7C7CE;
}
.briefings-grid{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:16px;
}
.brief-tile{
  position:relative;
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:10px;
  overflow:hidden;
  display:flex;
  flex-direction:column;
  transition:border-color 160ms ease,transform 160ms ease;
}
.brief-tile:hover{border-color:rgba(255,107,26,0.6);transform:translateY(-2px)}
.brief-thumb{position:relative;aspect-ratio:16/10;background:#09090B;overflow:hidden}
.brief-thumb img{width:100%;height:100%;object-fit:cover;opacity:0.84;display:block}
.play-badge{
  position:absolute;
  top:10px;
  left:10px;
  width:28px;
  height:28px;
  border-radius:50%;
  background:var(--accent);
  color:#0D0D0F;
  display:grid;
  place-items:center;
  font-size:11px;
  padding-left:2px;
  box-shadow:0 0 18px rgba(255,107,26,0.55);
}
.brief-title{
  padding:12px 14px 10px;
  font-size:12.5px;
  font-weight:800;
  letter-spacing:0.04em;
  text-transform:uppercase;
  line-height:1.35;
  color:var(--text);
}
.ekg-rule{width:100%;height:16px;display:block;margin-top:auto}

.archive-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.archive-card{background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
.archive-img{display:block;aspect-ratio:16/9;overflow:hidden;background:#0A0A0D}
.archive-img img{width:100%;height:100%;object-fit:cover;display:block}
.archive-body{padding:16px;display:flex;flex-direction:column;gap:8px}
.archive-body h3{font-size:15px;font-weight:800;line-height:1.35;text-transform:uppercase}
.archive-body h3 a:hover{color:var(--accent)}
.archive-body p{font-size:13.5px;color:#A1A1AA}

.pagination{display:flex;justify-content:center;align-items:center;gap:14px;margin-top:36px}
.page-btn{padding:9px 15px;background:var(--surface);border:1px solid var(--border);border-radius:6px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--text)}
.page-btn:hover{border-color:var(--accent);color:var(--accent)}
.page-info{font-size:11px;font-weight:700;letter-spacing:0.14em;color:var(--muted)}
.is-hidden{display:none !important}
@media (max-width:960px){
  .newsroom-grid{grid-template-columns:1fr}
  .briefings-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .archive-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:600px){
  .briefings-grid,.archive-grid{grid-template-columns:1fr}
}
</style>
<!-- AdSense slot -->
</head>
<body>
<div class="wire-bar">
  <div class="wire-inner">
    <span class="wire-tag"><span class="wire-dot"></span>LIVE WIRE</span>
    <div class="wire-items">${tickerText}</div>
  </div>
</div>
<header class="site-header">
  <div class="header-inner">
    <a href="/blog/" class="brand-lockup">
      ${PULSE_SVG_MARK}
      <span>
        <span class="brand-name">${escHtml(channelName)}</span>
        <span class="brand-tag">${escHtml(tagline)}</span>
      </span>
    </a>
    <nav class="nav-tabs" aria-label="Wire filters">
      <button class="nav-tab active" data-filter="all" type="button">Wire</button>
      <button class="nav-tab" data-filter="breaking" type="button">Breaking</button>
      <button class="nav-tab" data-filter="leaks" type="button">Leaks</button>
      <button class="nav-tab" data-filter="rumours" type="button">Rumours</button>
      <button class="nav-tab" data-filter="confirmed" type="button">Confirmed</button>
      <button class="nav-tab" data-filter="shorts" type="button">Shorts</button>
    </nav>
    <a href="https://www.youtube.com/@PulseGMG" target="_blank" rel="noopener noreferrer" class="btn-amber">WATCH @PULSEGMG</a>
  </div>
</header>
<main class="shell">
  <section class="newsroom-grid">
    ${heroHtml}
    <aside class="intel-feed" aria-label="Live Intel Feed">
      <div class="feed-head"><span class="wire-dot"></span>LIVE INTEL FEED</div>
      ${feedHtml || '<div class="feed-item"><span class="meta-text">Standing by for next verified drop.</span></div>'}
    </aside>
  </section>

  <section aria-label="Daily 60-Second Briefings">
    <div class="section-label">DAILY 60-SECOND BRIEFINGS</div>
    <div class="briefings-grid">
      ${briefingsHtml}
    </div>
  </section>

  ${archiveHtml}
  ${pagination}
</main>
<footer class="site-footer">&copy; ${new Date().getFullYear()} ${escHtml(channelName)} · VERIFIED LEAKS. EVERY DAY.</footer>
<script>
(function(){
  var tabs = document.querySelectorAll('.nav-tab');
  var items = document.querySelectorAll('[data-cat]');
  tabs.forEach(function(tab){
    tab.addEventListener('click', function(){
      tabs.forEach(function(t){ t.classList.remove('active'); });
      tab.classList.add('active');
      var f = tab.getAttribute('data-filter');
      items.forEach(function(el){
        var c = el.getAttribute('data-cat');
        el.classList.toggle('is-hidden', f !== 'all' && c !== f);
      });
    });
  });
})();
</script>
</body>
</html>`;
}

/**
 * Standard XML sitemap.
 * @param {Array} posts - array of { slug, publishedAt }
 * @param {string} baseUrl
 */
function sitemapTemplate(posts, baseUrl) {
  const urls = posts.map(p =>
    `  <url>\n    <loc>${escXml(baseUrl)}/blog/${p.slug}.html</loc>\n    <lastmod>${p.publishedAt.slice(0, 10)}</lastmod>\n  </url>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escXml(baseUrl)}/blog/</loc>
    <lastmod>${new Date().toISOString().slice(0, 10)}</lastmod>
  </url>
${urls}
</urlset>`;
}

/**
 * RSS 2.0 feed.
 * @param {Array} posts - array of { title, slug, description, publishedAt }
 * @param {string} baseUrl
 * @param {string} channelName
 */
function rssTemplate(posts, baseUrl, channelName) {
  const items = posts.map(p => {
    const articleHtml = p.html || p.description || '';
    return `    <item>
      <title>${escXml(p.title)}</title>
      <link>${escXml(baseUrl)}/blog/${p.slug}.html</link>
      <description>${escXml(p.description)}</description>
      <content:encoded><![CDATA[${articleHtml}]]></content:encoded>
      <pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate>
      <guid isPermaLink="true">${escXml(baseUrl)}/blog/${p.slug}.html</guid>${p.storyImageSlug ? `
      <enclosure url="${escXml(baseUrl)}/blog/images/${p.storyImageSlug}.png" type="image/png"/>` : ''}
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escXml(channelName)}</title>
    <link>${escXml(baseUrl)}/blog/</link>
    <description>Gaming news, leaks and rumours from ${escXml(channelName)}</description>
    <language>en-gb</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${escXml(baseUrl)}/blog/rss.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>`;
}

// --- Utility helpers ---

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escAttr(str) {
  return escHtml(str);
}

function escXml(str) {
  return escHtml(str).replace(/'/g, '&apos;');
}

module.exports = {
  postTemplate,
  indexTemplate,
  sitemapTemplate,
  rssTemplate,
};
