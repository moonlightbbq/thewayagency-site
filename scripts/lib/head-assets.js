'use strict';
/**
 * The <head> assets every built page shares, applied in ONE place
 * (scripts/builders/seo.js injectVersion runs it on every page the build writes):
 *
 * 1. Font (SEO-11). Montserrat is self-hosted: one variable woff2 per subset
 *    (latin, latin-ext; weights 300-700, the range the CSS uses), fetched once
 *    from Google Fonts (v31) and committed with its SIL OFL licence in
 *    src/css/fonts/. The cross-origin fonts.googleapis.com stylesheet and its two
 *    preconnects sat on the critical path of every page (851 ms on mobile in the
 *    2026-12-08 Lighthouse runs). Now the @font-face rules are inline (no extra
 *    request), the latin file is preloaded, and font-display is swap. The files
 *    live under /src/css/, which _headers caches as immutable, so a new font
 *    version must get a new file name (the "v31" in it).
 *    A page that also loads a display font from Google (the giveaway pages) keeps
 *    that link without Montserrat in it.
 *
 * 2. Icons (DES-09). The favicon and touch icons are the logo MARK alone (the
 *    three shapes), not the stacked logo squeezed into a square: an SVG favicon,
 *    a 32 px PNG, a 180 px apple-touch icon and 192/512 px manifest icons, all on
 *    navy. /favicon.ico (16/32/48) is the same mark for clients that ask for it.
 *
 * 3. Share image (SEO-05, DES-09). A page whose og:image is still the square
 *    logo (logo-social.jpg) gets the 1200x630 card of its section instead, with
 *    width, height, type and alt, and the same card for twitter:image. A page
 *    that names its own image (a giveaway, a blog post with a featured image)
 *    keeps it. logo-social.jpg stays the Organization logo in JSON-LD.
 *
 * It rewrites built HTML, so hand-made pages, the frozen legacy blog pages
 * (scripts/lib/legacy-blog-pages.js: their source bytes are pinned) and any page
 * written later all get the same head without editing each source file.
 * tests/head-assets.test.js and validate-build.js (section 15) hold it.
 *
 * Dependency-free: validate-build.js loads it on Node 18 without npm ci.
 */
const { SITE_ORIGIN, pagePath } = require('./site-urls');

// ─── 1. Font ─────────────────────────────────────
const FONT_DIR = '/src/css/fonts';
const FONT_FILES = Object.freeze({
  latin: `${FONT_DIR}/montserrat-v31-latin.woff2`,
  latinExt: `${FONT_DIR}/montserrat-v31-latin-ext.woff2`,
});
// Google Fonts' own unicode-range for each subset (css2, Montserrat v31).
const LATIN_EXT_RANGE = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF';
const LATIN_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const fontFace = (file, range) => `@font-face{font-family:'Montserrat';font-style:normal;font-weight:300 700;font-display:swap;src:url(${file}) format('woff2');unicode-range:${range}}`;
const FONT_HEAD = `<link rel="preload" href="${FONT_FILES.latin}" as="font" type="font/woff2" crossorigin>\n  `
  + `<style>${fontFace(FONT_FILES.latinExt, LATIN_EXT_RANGE)}${fontFace(FONT_FILES.latin, LATIN_RANGE)}</style>`;

const GOOGLE_CSS_LINK = /<link\b[^>]*\bhref="https:\/\/fonts\.googleapis\.com\/css2?\?([^"]*)"[^>]*>/gi;
const GOOGLE_PRECONNECT = /[ \t]*<link\b[^>]*\brel="(?:preconnect|dns-prefetch)"[^>]*\bhref="https:\/\/fonts\.(?:googleapis|gstatic)\.com\/?"[^>]*>[ \t]*\r?\n?/gi;

/** Replace Google-hosted Montserrat with the self-hosted font; keep any other Google family. */
function selfHostFonts(html) {
  let have = html.includes(FONT_HEAD);
  let out = html.replace(GOOGLE_CSS_LINK, (tag, query) => {
    const params = query.split(/&(?:amp;)?/);
    const isMontserrat = (p) => /^family=Montserrat(?::|$)/.test(p);
    if (!params.some(isMontserrat)) return tag;
    const own = have ? '' : FONT_HEAD;
    have = true;
    if (!params.some((p) => p.startsWith('family=') && !isMontserrat(p))) return own;
    const rest = `<link href="https://fonts.googleapis.com/css2?${params.filter((p) => !isMontserrat(p)).join('&')}" rel="stylesheet">`;
    return own ? `${own}\n  ${rest}` : rest;
  });
  // The preconnects only help a Google stylesheet; drop them when none is left.
  if (!/https:\/\/fonts\.googleapis\.com\/css2?\?/.test(out)) out = out.replace(GOOGLE_PRECONNECT, '');
  return out;
}

// ─── 2. Icons ────────────────────────────────────
const ICON_DIR = '/src/assets/images/icons';
const ICONS = Object.freeze({
  svg: `${ICON_DIR}/icon.svg`,
  png32: `${ICON_DIR}/icon-32.png`,
  appleTouch: `${ICON_DIR}/apple-touch-icon.png`,
  png192: `${ICON_DIR}/icon-192.png`,
  png512: `${ICON_DIR}/icon-512.png`,
  manifest: '/site.webmanifest',
});
const ICON_HEAD = [
  `<link rel="icon" href="${ICONS.svg}" type="image/svg+xml">`,
  `<link rel="icon" href="${ICONS.png32}" type="image/png" sizes="32x32">`,
  `<link rel="apple-touch-icon" href="${ICONS.appleTouch}">`,
  `<link rel="manifest" href="${ICONS.manifest}">`,
].join('\n  ');
const ICON_LINK = /[ \t]*<link\b[^>]*\brel="(?:shortcut icon|icon|apple-touch-icon|apple-touch-icon-precomposed|manifest)"[^>]*>[ \t]*\r?\n?/gi;

/** Every page carries exactly ICON_HEAD, where its first icon link was (or after the viewport meta). */
function setIcons(html) {
  const at = html.search(ICON_LINK);
  let out = html.replace(ICON_LINK, '');
  if (at >= 0) return `${out.slice(0, at)}  ${ICON_HEAD}\n${out.slice(at)}`;
  const vp = /<meta\s+name="viewport"[^>]*>/i.exec(out);
  if (vp) return out.slice(0, vp.index + vp[0].length) + `\n  ${ICON_HEAD}` + out.slice(vp.index + vp[0].length);
  if (out.includes('</head>')) return out.replace('</head>', `  ${ICON_HEAD}\n</head>`);
  return out;
}

// ─── 3. Share card ───────────────────────────────
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/src/assets/images/logo-social.jpg`;
const SHARE_DIR = '/src/assets/images/share';
// One 1200x630 card per page family: the TWA logo, the brand colours, the section
// name (the text each card shows is `label`, broken as `lines` when it has more
// than one). `alt` is a plain sentence naming the agency and the section, the
// way a person would describe the card. Rendered from
// docs/share-cards/cards.html; see docs/share-cards/README.md.
const SHARE_CARDS = Object.freeze({
  // The home card breaks the slogan where the site H1 does.
  home: { file: 'home.png', label: 'The Way Insurance Gets Done', lines: ['The Way Insurance', 'Gets Done'], alt: 'The Way Agency: The Way Insurance Gets Done' },
  personal: { file: 'personal.png', label: 'Personal insurance', alt: 'The Way Agency: personal insurance' },
  commercial: { file: 'commercial.png', label: 'Commercial insurance', alt: 'The Way Agency: commercial insurance' },
  life: { file: 'life.png', label: 'Life insurance', alt: 'The Way Agency: life insurance' },
  // A section label, not copy: plain and generic until the health review (PR #63).
  health: { file: 'health.png', label: 'Health insurance', alt: 'The Way Agency: health insurance' },
  local: { file: 'local.png', label: 'Where we serve', alt: 'The Way Agency: where we serve' },
  industries: { file: 'industries.png', label: 'Business insurance by industry', alt: 'The Way Agency: business insurance by industry' },
  blog: { file: 'blog.png', label: 'Insurance blog', alt: 'The Way Agency: insurance blog' },
  about: { file: 'about.png', label: 'About us and contact', alt: 'The Way Agency: about us and contact' },
});
const SHARE_WIDTH = 1200;
const SHARE_HEIGHT = 630;

/** The page family whose card a route shares; every other page shares the home card. */
function shareFamily(route) {
  const r = String(route || '/');
  const m = /^\/(personal|commercial|life|health|industries|blog|about)(?:\/|$)/.exec(r);
  if (m) return m[1];
  if (r.startsWith('/insurance/')) return 'local';
  if (r === '/contact') return 'about';
  return 'home';
}

function shareCard(route) {
  const family = shareFamily(route);
  const card = SHARE_CARDS[family];
  return {
    family,
    url: `${SITE_ORIGIN}${SHARE_DIR}/${card.file}`,
    width: SHARE_WIDTH,
    height: SHARE_HEIGHT,
    type: 'image/png',
    alt: card.alt,
  };
}

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const OG_IMAGE_TAGS = /[ \t]*<meta\s+property="og:image(?::(?:url|secure_url|width|height|type|alt))?"\s+content="[^"]*"\s*\/?>[ \t]*\r?\n?/gi;
const TW_IMAGE_TAGS = /[ \t]*<meta\s+name="twitter:image(?::alt)?"\s+content="[^"]*"\s*\/?>[ \t]*\r?\n?/gi;

/** Swap the default square logo for the page family's card (og:image + twitter:image). */
function setShareImage(html, route) {
  const og = /<meta\s+property="og:image"\s+content="([^"]*)"/i.exec(html);
  if (!og || og[1] !== DEFAULT_OG_IMAGE) return html;
  const card = shareCard(route);
  const ogBlock = [
    `<meta property="og:image" content="${card.url}">`,
    `<meta property="og:image:width" content="${card.width}">`,
    `<meta property="og:image:height" content="${card.height}">`,
    `<meta property="og:image:type" content="${card.type}">`,
    `<meta property="og:image:alt" content="${escAttr(card.alt)}">`,
  ].join('\n  ');
  const twBlock = `<meta name="twitter:image" content="${card.url}">\n  <meta name="twitter:image:alt" content="${escAttr(card.alt)}">`;
  let out = html;
  const ogAt = out.search(OG_IMAGE_TAGS);
  out = out.replace(OG_IMAGE_TAGS, '');
  out = `${out.slice(0, ogAt)}  ${ogBlock}\n${out.slice(ogAt)}`;
  const twAt = out.search(TW_IMAGE_TAGS);
  if (twAt >= 0) {
    out = out.replace(TW_IMAGE_TAGS, '');
    out = `${out.slice(0, twAt)}  ${twBlock}\n${out.slice(twAt)}`;
  }
  return out;
}

/** The route a built page is served at: its canonical, else its output path. */
function routeOf(html, outputPath) {
  const c = /<link\s+rel="canonical"\s+href="([^"]+)"/i.exec(html);
  if (c && c[1].startsWith(SITE_ORIGIN)) return pagePath(c[1].slice(SITE_ORIGIN.length) || '/');
  if (outputPath) return pagePath(outputPath);
  return null;
}

/** All three, for one page. Idempotent. */
function applyHeadAssets(html, outputPath) {
  if (!/<head[\s>]/i.test(html)) return html;
  let out = selfHostFonts(html);
  out = setIcons(out);
  out = setShareImage(out, routeOf(out, outputPath) || '/');
  return out;
}

/** What a built page's head gets wrong against the rules above ([] = fine). */
function headAssetProblems(html, rel) {
  const problems = [];
  if (/fonts\.googleapis\.com\/css2?\?[^"]*family=Montserrat/.test(html)) problems.push(`${rel}: loads Montserrat from Google Fonts (self-hosted in ${FONT_DIR})`);
  if (!html.includes(FONT_HEAD)) problems.push(`${rel}: has no self-hosted Montserrat block (preload + @font-face)`);
  if (!html.includes(ICON_HEAD)) problems.push(`${rel}: icon links are not the mark set`);
  if (/\/src\/assets\/images\/(favicon|apple-touch-icon)\.png/.test(html)) problems.push(`${rel}: still links the old stacked-logo icon`);
  const og = /<meta\s+property="og:image"\s+content="([^"]*)"/i.exec(html);
  if (og && og[1] === DEFAULT_OG_IMAGE) problems.push(`${rel}: og:image is still the square logo`);
  if (og && og[1].startsWith(`${SITE_ORIGIN}${SHARE_DIR}/`)) {
    for (const p of ['og:image:width', 'og:image:height', 'og:image:alt']) {
      if (!new RegExp(`<meta\\s+property="${p}"\\s+content="[^"]+"`).test(html)) problems.push(`${rel}: share card without ${p}`);
    }
    const tw = /<meta\s+name="twitter:image"\s+content="([^"]*)"/i.exec(html);
    if (tw && tw[1] !== og[1]) problems.push(`${rel}: twitter:image differs from og:image`);
  }
  return problems;
}

module.exports = {
  FONT_DIR,
  FONT_FILES,
  FONT_HEAD,
  ICONS,
  ICON_HEAD,
  DEFAULT_OG_IMAGE,
  SHARE_DIR,
  SHARE_CARDS,
  SHARE_WIDTH,
  SHARE_HEIGHT,
  shareFamily,
  shareCard,
  selfHostFonts,
  setIcons,
  setShareImage,
  routeOf,
  applyHeadAssets,
  headAssetProblems,
};
