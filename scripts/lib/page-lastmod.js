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
 * What counts as content: the page <title> plus the visible text from the end
 * of the site navigation (<nav id="nav">) to the end of <main>, so the hero
 * (H1, intro, breadcrumbs), which most templates put just before <main>, counts
 * too; a page without that nav counts from <main>. Tags, scripts, styles and
 * comments are removed, entities decoded, whitespace collapsed. Markup, class, link-form and head changes do not move the hash; a
 * word that a visitor reads does. NOT_CONTENT lists the blocks inside <main>
 * that are left out because they change without anyone editing the page: the
 * Google rating and review cards (the weekly review sync) and the generated
 * link blocks (a "Guides" list gains a link when a blog post publishes), and the
 * hub team block, whose licence filter reads today's date (hub-proof.js
 * renderHubTeam: a licence that expires drops out with no commit), and the
 * proof strip's Google rating item (scripts/lib/proof.js: its count follows the
 * weekly review sync, and it drops out when that sync is older than
 * RATING_MAX_AGE_DAYS). Each is
 * removed whole, nested elements included. Leaving a block out can only keep an
 * older date; it never makes a date newer than the page's last real edit.
 *
 * Keeping it current is good practice, never a gate. SAGE, Hive and admin
 * edits push page text straight to main, so a stale record must not turn the
 * build or CI red: when a page's hash no longer matches, the build omits that
 * page's lastmod and prints a warning (scripts/builders/sitemap.js; no date is
 * honest, a stale one is not), and validate-build check 16 warns. To record the
 * day a change shipped, refresh the file after a build:
 *   node scripts/build.js && node scripts/lastmod-manifest.js --date <the day it ships> --write
 * In the sandbox (which runs on a copy), write stdout to a temp file outside the
 * worktree and move it over afterwards; never redirect straight onto
 * data/lastmod.json, which the shell would empty before the build reads it:
 *   site-sandbox-run.sh <wt> sh -c 'node scripts/build.js >/dev/null 2>&1 && node scripts/lastmod-manifest.js --date YYYY-MM-DD' > "$tmp/lastmod.json" && mv "$tmp/lastmod.json" <wt>/data/lastmod.json
 *
 * The first dates (2026-12-09) came from the site's own history: every
 * first-parent commit of main from 2026-03-27 to 909f295 was built, and each
 * page's date is the commit date (UTC) of the last commit that changed its text
 * by this definition (e.g. /about/locations: 2026-11-15, when its hero went from
 * "Three States" to "Four States"; /life/ and /health/: 2026-05-16, as their
 * 2026-10-03 change only added the generated Guides block).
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

/**
 * Blocks inside <main> that are not the page's own words. Each entry is a tag
 * and a class token; the element carrying that class is removed with
 * everything inside it.
 */
const NOT_CONTENT = [
  // Google rating badge (scripts/lib/review-badge.js): review count synced weekly.
  { tag: 'div', cls: 'review-badge' },
  // Hub rating line (scripts/builders/hub-proof.js): same weekly sync.
  { tag: 'p', cls: 'hub-rating' },
  // Review cards: generated pages fill them from data/testimonials.json, which
  // the weekly review sync appends to.
  { tag: 'div', cls: 'testimonial-card' },
  // Generated navigation (scripts/builders/internal-links.js): "Guides" lists
  // only the posts published in this build, so a blog publish changes it.
  { tag: 'section', cls: 'link-block' },
  // Hub team (scripts/builders/hub-proof.js renderHubTeam): its licence filter
  // compares each licence's expiry with today's date, so the block can change
  // with no commit.
  { tag: 'section', cls: 'hub-team' },
  // Proof strip rating item (scripts/lib/proof.js renderProofStrip): "4.9 on
  // Google · N reviews" follows the weekly sync, and googleRating() turns it off
  // once the sync is older than RATING_MAX_AGE_DAYS. The rest of the strip
  // (licence, independent agency, call/text) comes from committed data and counts.
  { tag: 'li', cls: 'proof-strip__item--rating' },
];

/** The value of attribute `name` in an opening tag's attribute text, or null. */
function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
}
const hasClass = (attrs, cls) => (attr(attrs, 'class') || '').split(/\s+/).includes(cls);

/** Index just past the </tag> that closes an element whose opening tag ends at `from` (nesting counted), or -1. */
function elementEnd(src, tag, from) {
  const edge = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  edge.lastIndex = from;
  let depth = 1;
  let t;
  while ((t = edge.exec(src))) {
    depth += t[1] ? -1 : 1;
    if (depth === 0) return edge.lastIndex;
  }
  return -1;
}

/** body with every <tag class="... cls ..."> element removed whole (nesting counted). */
function stripBlocks(body, tag, cls) {
  const open = new RegExp(`<${tag}\\b([^>]*)>`, 'gi');
  let out = '';
  let pos = 0;
  let m;
  while ((m = open.exec(body))) {
    if (!hasClass(m[1], cls)) continue;
    const end = elementEnd(body, tag, open.lastIndex);
    if (end < 0) break; // never closed: leave the rest as it is
    out += `${body.slice(pos, m.index)} `;
    pos = end;
    open.lastIndex = end;
  }
  return out + body.slice(pos);
}

/** The page's own part: from the end of the site nav (else from <main>) to </main>. */
function contentRegion(src) {
  const end = src.lastIndexOf('</main>');
  let start = -1;
  const nav = /<nav\b([^>]*)>/gi;
  let m;
  while ((m = nav.exec(src))) {
    if (attr(m[1], 'id') !== 'nav') continue;
    const e = elementEnd(src, 'nav', nav.lastIndex);
    if (e >= 0 && e < end) start = e;
    break;
  }
  if (start < 0) start = src.search(/<main[\s>]/i);
  return start >= 0 && end > start ? src.slice(start, end) : src;
}

/** The words a visitor reads on the page: <title> + the hero and <main> (contentRegion). */
function contentText(html) {
  const src = String(html);
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(src) || [null, ''])[1];
  let body = contentRegion(src);
  body = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  for (const { tag, cls } of NOT_CONTENT) body = stripBlocks(body, tag, cls);
  body = body.replace(/<[^>]+>/g, ' ');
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

/** True when the manifest records `route` but the page's words changed since (its lastmod is then omitted). */
function recordIsStale(manifest, route, html) {
  const rec = manifest && manifest.pages ? manifest.pages[route] : null;
  return Boolean(rec) && recordedLastmod(manifest, route, html) === null;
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
  NOT_CONTENT,
  stripBlocks,
  contentRegion,
  contentText,
  contentHash,
  decodeEntities,
  loadManifest,
  recordedLastmod,
  recordIsStale,
  manifestProblems,
  refreshManifest,
};
