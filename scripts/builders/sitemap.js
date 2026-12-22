/**
 * Sitemap: every page the build emits that may be indexed, at its served URL
 * (TECH-04; url-hygiene spec 3.7 Step 1).
 *
 * Listed: a built .html outside build/src/, no robots noindex, and a
 * rel=canonical to its own served URL. So a noindexed, canonicalised-elsewhere
 * or removed page drops out with no change here.
 *
 * lastmod: only a true date. A markdown blog post's Article dateModified
 * (generate-blog.js: front matter `modified || date`), a hub's WebPage
 * dateModified (the "Updated <date>" line it shows, AEO-08), and /blog/, which takes
 * the newest listed post's datePublished (a new card is what changes the
 * index). Every other page, the 12 frozen hand-made posts included
 * (scripts/lib/legacy-blog-pages.js: their dateModified equals datePublished
 * only because no real date of their last edit was known, entity-schema D5),
 * takes the date data/lastmod.json records for it, and only while the page's
 * content still hashes to the recorded value (scripts/lib/page-lastmod.js,
 * SEO-13). Otherwise it has none. Google uses lastmod only if it is
 * "consistently and verifiably accurate" (Build and submit a sitemap, updated
 * 2026-07-08), and Bing asks sites never to use the sitemap's generation time,
 * so the build's own clock is never a lastmod.
 * Google and Bing ignore changefreq and priority, so neither is printed.
 *
 * The output depends only on the built pages: two builds of one commit give
 * byte-identical files (no build time, no file mtime, code-unit sort order).
 */
const fs = require('fs');
const path = require('path');
const { SITE_ORIGIN, routeOfFile } = require('../lib/site-urls');
const { LEGACY_BLOG_PAGES } = require('../lib/legacy-blog-pages');
const { loadManifest, recordedLastmod, recordIsStale } = require('../lib/page-lastmod');

const W3C_DATE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

/**
 * Indexable pages held out of the sitemap until the owner decides (url-hygiene
 * D4, TRUST-09): whether /about/careers/apply stays indexable, and which job
 * postings are open. They were never listed; this keeps them so. When the
 * owner rules, noindex or remove the page (it then drops out by itself) or
 * delete its line here. Owner 2026-12-08: the P&C producer posting is open
 * (recruiting revamp), so /about/careers/pc-insurance-agent is listed.
 */
const HELD_FOR_OWNER = new Set([
  '/about/careers/apply',
  '/about/careers/employee-benefits-leader',
  '/about/careers/intern',
]);

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function listHtml(BUILD) {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => byCodeUnit(a.name, b.name))) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (path.relative(BUILD, full) !== 'src') walk(full); }
      else if (e.name.endsWith('.html')) out.push(full);
    }
  })(BUILD);
  return out;
}

/** robots, canonical and the Article dates a page states. */
function pageFacts(html) {
  const robots = /<meta\s+name="robots"\s+content="([^"]*)"/i.exec(html);
  const canonical = /<link\s+rel="canonical"\s+href="([^"]*)"/i.exec(html);
  let dateModified = null;
  let datePublished = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    for (const n of [].concat(data && data['@graph'] ? data['@graph'] : data)) {
      if (n && ['Article', 'BlogPosting'].includes(n['@type']) && W3C_DATE.test(String(n.dateModified || ''))) {
        dateModified = String(n.dateModified);
        datePublished = W3C_DATE.test(String(n.datePublished || '')) ? String(n.datePublished) : null;
      } else if (n && n['@type'] === 'WebPage' && !dateModified && W3C_DATE.test(String(n.dateModified || ''))) {
        // A hub's WebPage dateModified: the "Updated" date it shows (AEO-08). Never a datePublished.
        dateModified = String(n.dateModified);
      }
    }
  }
  return { noindex: Boolean(robots && /\bnoindex\b/i.test(robots[1])), canonical: canonical ? canonical[1] : null, dateModified, datePublished };
}

const isLegacyPost = (route) => route.startsWith('/blog/') && Object.prototype.hasOwnProperty.call(LEGACY_BLOG_PAGES, route.slice('/blog/'.length) + '.html');

/**
 * opts.manifest: the data/lastmod.json object (default: the repo's file).
 * Each entry says where its lastmod came from: 'page' (the page's own Article
 * date or, for /blog/, its newest post), 'manifest', or null (none).
 */
function sitemapEntries(BUILD, opts = {}) {
  const manifest = opts.manifest || loadManifest();
  const entries = [];
  for (const file of listHtml(BUILD)) {
    const route = routeOfFile(path.relative(BUILD, file));
    if (route === '/404' || HELD_FOR_OWNER.has(route)) continue;
    const html = fs.readFileSync(file, 'utf8');
    const facts = pageFacts(html);
    if (facts.noindex || facts.canonical !== SITE_ORIGIN + route) continue;
    const dated = !isLegacyPost(route);
    const own = dated ? facts.dateModified : null;
    const recorded = own ? null : recordedLastmod(manifest, route, html);
    entries.push({
      route,
      loc: SITE_ORIGIN + route,
      lastmod: own || recorded,
      lastmodSource: own ? 'page' : recorded ? 'manifest' : null,
      // A record whose page's words changed since: the date is omitted, never guessed.
      staleRecord: !own && recordIsStale(manifest, route, html),
      datePublished: dated ? facts.datePublished : null,
    });
  }
  // /blog/ changes when a post is added: its lastmod is the newest listed post's datePublished.
  const newest = entries.map((e) => e.datePublished).filter(Boolean).sort().pop();
  const index = entries.find((e) => e.route === '/blog/');
  if (index && newest) { index.lastmod = newest; index.lastmodSource = 'page'; }
  return entries.sort((a, b) => (a.route === '/' ? -1 : b.route === '/' ? 1 : byCodeUnit(a.route, b.route)));
}

function renderSitemap(entries) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + entries.map((e) => `  <url>\n    <loc>${e.loc}</loc>\n${e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>\n` : ''}  </url>`).join('\n')
    + '\n</urlset>\n';
}

function generateSitemap(BUILD, opts = {}) {
  const entries = sitemapEntries(BUILD, opts);
  fs.writeFileSync(path.join(BUILD, 'sitemap.xml'), renderSitemap(entries));
  const undated = entries.filter((e) => !e.lastmod);
  console.log(`  ✓ sitemap.xml (${entries.length} URLs, ${entries.length - undated.length} with lastmod: ${entries.filter((e) => e.lastmodSource === 'page').length} from the page, ${entries.filter((e) => e.lastmodSource === 'manifest').length} from data/lastmod.json)`);
  // A warning, never a failure: SAGE, Hive and admin edits change page words on
  // main directly, and a page with no lastmod is honest where a stale one is not.
  const stale = entries.filter((e) => e.staleRecord);
  if (stale.length) console.warn(`  ! lastmod omitted for ${stale.length} page(s) whose words changed since data/lastmod.json recorded them (no date rather than a stale one; record the day the change shipped with scripts/lastmod-manifest.js --date YYYY-MM-DD): ${stale.slice(0, 8).map((e) => e.route).join(', ')}${stale.length > 8 ? ', ...' : ''}`);
  const unrecorded = undated.filter((e) => !e.staleRecord);
  if (unrecorded.length) console.log(`  ! ${unrecorded.length} sitemap URL(s) have no lastmod: no date of their own and no record in data/lastmod.json (a new page: record it with scripts/lastmod-manifest.js). First: ${unrecorded.slice(0, 5).map((e) => e.route).join(', ')}`);
  return entries;
}

module.exports = { generateSitemap, sitemapEntries, renderSitemap, pageFacts, HELD_FOR_OWNER, W3C_DATE };
