'use strict';
/**
 * True sitemap lastmod dates for pages that state no date of their own
 * (SEO-13; TECH-04 Step 2).
 *
 * A blog post dates itself (Article dateModified) and /blog/ takes its newest
 * post's date (scripts/builders/sitemap.js). Every other page used to get no
 * lastmod, because the only date the build had was its own clock, and Google
 * and Bing ignore a lastmod that is not "consistently and verifiably accurate"
 * (a build-time stamp changes on every deploy whether the page did or not).
 *
 * data/lastmod.json records, per route, the date the page's content last changed
 * and a hash of that content. The build hashes each built page the same way and
 * prints the recorded date only while the hash still matches. When a page's
 * content changes and the file is not refreshed, the page simply has no lastmod
 * until it is: a stale record never produces a wrong date, and the build never
 * stamps its own time. Refresh the file with scripts/lastmod-manifest.js after a
 * content change (it sets the date you give it on the pages whose hash moved).
 *
 * What counts as content: the page <title> plus the visible text of <main>
 * (tags, scripts, styles and comments removed, entities decoded, whitespace
 * collapsed). Markup, class, link-form and head changes do not move the hash; a
 * word that a visitor reads does. The Google rating badge is left out: its
 * review count changes with each weekly sync, which is not an edit to the page.
 *
 * The first dates (2026-12-09) came from the site's own history: every
 * first-parent commit of main from 2026-03-27 to 909f295 was built, and each
 * page's date is the commit date (UTC) of the last commit that changed its text
 * by this definition.
 *
 * Dependency-free: validate-build.js loads it on Node 18 without npm ci.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MANIFEST_PATH = path.join(__dirname, '..', '..', 'data', 'lastmod.json');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HASH = /^[0-9a-f]{16}$/;
// The repo's first commit: no page of this site has content older than this.
const FIRST_DAY = '2026-03-27';

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', middot: '·',
  copy: '©', reg: '®', trade: '™', rarr: '→', larr: '←', bull: '•',
  times: '×', deg: '°', frac12: '½', check: '✓', star: '☆', starf: '★',
};
function decodeEntities(s) {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
  });
}

/** The words a visitor reads on the page: <title> + the text of <main>. */
function contentText(html) {
  const src = String(html);
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(src) || [null, ''])[1];
  const start = src.search(/<main[\s>]/i);
  const end = src.lastIndexOf('</main>');
  let body = start >= 0 && end > start ? src.slice(start, end) : src;
  body = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    // The Google rating badge (scripts/lib/review-badge.js): synced weekly, not an edit.
    .replace(/<div class="review-badge\b[^"]*"[^>]*>[\s\S]*?<\/div>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(`${title} \n ${body}`).replace(/[\s ]+/g, ' ').trim();
}

/** 16 hex characters of the sha256 of contentText. */
function contentHash(html) {
  return crypto.createHash('sha256').update(contentText(html), 'utf8').digest('hex').slice(0, 16);
}

function loadManifest(file = MANIFEST_PATH) {
  if (!fs.existsSync(file)) return { pages: {} };
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  return m && typeof m === 'object' && m.pages && typeof m.pages === 'object' ? m : { pages: {} };
}

/** The recorded date for a built page, or null when there is none or the content moved since. */
function recordedLastmod(manifest, route, html) {
  const rec = manifest && manifest.pages ? manifest.pages[route] : null;
  if (!rec || !DAY.test(String(rec.lastmod || '')) || !HASH.test(String(rec.hash || ''))) return null;
  return rec.hash === contentHash(html) ? rec.lastmod : null;
}

/** Problems with the manifest file itself ([] = fine). today: 'YYYY-MM-DD'. */
function manifestProblems(manifest, today) {
  const problems = [];
  if (!manifest || typeof manifest.pages !== 'object' || manifest.pages === null) return ['data/lastmod.json: no "pages" object'];
  for (const [route, rec] of Object.entries(manifest.pages)) {
    if (!route.startsWith('/') || route.startsWith('//') || /\.html$/.test(route)) problems.push(`${route}: not a served route`);
    if (!rec || typeof rec !== 'object') { problems.push(`${route}: not an object`); continue; }
    if (!DAY.test(String(rec.lastmod || ''))) problems.push(`${route}: lastmod "${rec.lastmod}" is not YYYY-MM-DD`);
    else if (rec.lastmod < FIRST_DAY) problems.push(`${route}: lastmod ${rec.lastmod} is before the site's first commit (${FIRST_DAY})`);
    else if (today && rec.lastmod > today) problems.push(`${route}: lastmod ${rec.lastmod} is in the future`);
    if (!HASH.test(String(rec.hash || ''))) problems.push(`${route}: hash is not 16 hex characters`);
    const extra = Object.keys(rec).filter((k) => k !== 'lastmod' && k !== 'hash');
    if (extra.length) problems.push(`${route}: unexpected keys ${extra.join(', ')}`);
  }
  return problems;
}

/**
 * The manifest after a content change. pages: [{ route, html }] for every
 * sitemap page whose date the manifest supplies. A page whose hash still
 * matches keeps its date; a new or changed page gets `date`; routes no longer
 * listed are dropped. Returns { manifest, changed: [route] }.
 */
function refreshManifest(manifest, pages, date) {
  const old = (manifest && manifest.pages) || {};
  const next = {};
  const changed = [];
  for (const { route, html } of [...pages].sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0))) {
    const hash = contentHash(html);
    if (old[route] && old[route].hash === hash && DAY.test(String(old[route].lastmod || ''))) next[route] = { lastmod: old[route].lastmod, hash };
    else {
      if (!DAY.test(String(date || ''))) throw new Error(`refreshManifest: ${route} changed; pass the date of the change as YYYY-MM-DD`);
      next[route] = { lastmod: date, hash };
      changed.push(route);
    }
  }
  const out = { ...manifest, pages: next };
  return { manifest: out, changed };
}

module.exports = {
  MANIFEST_PATH,
  FIRST_DAY,
  contentText,
  contentHash,
  decodeEntities,
  loadManifest,
  recordedLastmod,
  manifestProblems,
  refreshManifest,
};
