'use strict';
/**
 * Page context for analytics (lead-measurement 3.3.1, Appendix A, CONV-09).
 *
 * pageContextFor(path) names what a page is ABOUT: page_type, page_line and
 * page_market. The build writes the result into each page's head
 * (shared-templates.js renderHead_GTM) before the GTM snippet, so the Google
 * tag reads it on gtm.init and every GA4 event carries it.
 *
 * Markets (owner decision D5) describe the page's subject, never an office:
 *   owensboro     = Daviess County, KY
 *   mt-washington = Bullitt County, KY
 *   ky-other      = any other Kentucky page
 *   in, tn, oh    = Indiana, Tennessee, Ohio pages (the agency serves all four
 *                   states; SAGE's LEAD_MARKETS has no 'oh' yet, so SAGE files
 *                   an Ohio market as 'none' until it adds it)
 *   none          = everything else
 *
 * Pure and dependency-free apart from the site's own data files.
 */
const path = require('path');

const MARKETS = Object.freeze(['owensboro', 'mt-washington', 'ky-other', 'in', 'tn', 'oh', 'none']);
const LINES = Object.freeze(['personal', 'commercial', 'life', 'health', 'general']);
const PAGE_TYPES = Object.freeze(['homepage', 'line_hub', 'product', 'geo_hub', 'industry', 'carrier', 'carriers_index',
  'blog_index', 'blog_post', 'quote_form', 'contact', 'about', 'careers', 'legal', 'giveaway', 'portal', 'other']);

const COUNTY_MARKET = { 'KY|Daviess County': 'owensboro', 'KY|Bullitt County': 'mt-washington' }; // D5
const STATE_MARKET = { KY: 'ky-other', IN: 'in', TN: 'tn', OH: 'oh' };

function marketFor(state, county) {
  const s = String(state || '').toUpperCase();
  return COUNTY_MARKET[s + '|' + county] || STATE_MARKET[s] || 'none';
}

const DATA = path.join(__dirname, '..', '..', 'data');
const load = (name) => { try { return require(path.join(DATA, name)); } catch (e) { return {}; } };

let _idx = null;
function index() {
  if (_idx) return _idx;
  const landing = load('landing-pages.json');
  const products = load('products.json');
  const carriers = load('carriers.json');
  const idx = { geo: new Map(), industries: new Set(), products: new Map(), carriers: new Map(), cityTokens: [] };
  for (const c of landing.cities || []) {
    idx.geo.set(c.slug, marketFor(c.state, c.county));
    // 'mt-washington-ky' -> the token 'mt-washington'; 'fort-wayne-in' -> 'fort-wayne'.
    const base = String(c.slug).replace(/-[a-z]{2}$/, '');
    idx.cityTokens.push({ token: base, market: marketFor(c.state, c.county) });
  }
  for (const c of landing.counties || []) idx.geo.set(c.slug, marketFor(c.state, c.county_name));
  for (const i of landing.industries || []) idx.industries.add(i.slug);
  for (const line of ['personal', 'commercial', 'life', 'health']) {
    for (const p of products[line] || []) idx.products.set(line + '/' + p.slug, line);
  }
  // A carrier on both lists is written for both: no single line.
  for (const line of ['personal', 'commercial']) {
    for (const c of carriers[line] || []) idx.carriers.set(c.slug, idx.carriers.has(c.slug) && idx.carriers.get(c.slug) !== line ? 'general' : line);
  }
  _idx = idx;
  return idx;
}

// '/Insurance/Owensboro-KY.html?x=1#y' -> '/insurance/owensboro-ky'; '/' stays '/'.
function normalisePath(raw) {
  let p = String(raw == null ? '' : raw).trim();
  p = p.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '').replace(/[?#].*$/, '').toLowerCase();
  if (!p.startsWith('/')) p = '/' + p;
  p = p.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
}

const PRIORITY = ['owensboro', 'mt-washington'];
const ALIASES = [
  { token: 'daviess', market: 'owensboro' },
  { token: 'bullitt', market: 'mt-washington' },
  { token: 'mount-washington', market: 'mt-washington' },
];

/** The market a blog slug is about: priority markets win, then the first named place, else 'none'. */
function marketFromSlug(slug) {
  const hay = '-' + String(slug || '').toLowerCase() + '-';
  const found = [];
  for (const { token, market } of [...index().cityTokens, ...ALIASES]) {
    if (hay.includes('-' + token + '-')) found.push(market);
  }
  for (const m of PRIORITY) if (found.includes(m)) return m;
  return found[0] || 'none';
}

const LEGAL = new Set(['/privacy', '/terms', '/disclosures', '/privacy-notice', '/ai-disclosure', '/information-security']);
const GIVEAWAY = new Set(['/forrest-frank-2026', '/snowball-2026', '/boogi-bliss-advent-2026']);

const ctx = (page_type, page_line = 'general', page_market = 'none') => ({ page_type, page_line, page_market });

/**
 * @param {string} rawPath a URL path or full URL (.html, index.html, trailing slash, query and case are normalised)
 * @param {{post?: {slug?: string, category?: string, market?: string}}} [opts] a blog post's front matter
 * @returns {{page_type: string, page_line: string, page_market: string}} always inside the enums
 */
function pageContextFor(rawPath, { post } = {}) {
  const p = normalisePath(rawPath);
  const idx = index();
  if (p === '/') return ctx('homepage');
  if (/^\/(portal|partner)(\/|$)/.test(p) || p === '/login') return ctx('portal');
  if (p === '/intake') return ctx('quote_form');
  if (p === '/contact') return ctx('contact');
  if (LEGAL.has(p)) return ctx('legal');
  if (GIVEAWAY.has(p)) return ctx('giveaway');

  let m = /^\/(personal|commercial|life|health)(?:\/([a-z0-9-]+))?$/.exec(p);
  if (m) {
    if (!m[2]) return ctx('line_hub', m[1]);
    return idx.products.has(m[1] + '/' + m[2]) ? ctx('product', m[1]) : ctx('other');
  }
  m = /^\/insurance\/([a-z0-9-]+)$/.exec(p);
  if (m) return idx.geo.has(m[1]) ? ctx('geo_hub', 'general', idx.geo.get(m[1])) : ctx('other');
  m = /^\/industries(?:\/([a-z0-9-]+))?$/.exec(p);
  if (m) return !m[1] || idx.industries.has(m[1]) ? ctx('industry', 'commercial') : ctx('other');
  if (p === '/carriers') return ctx('carriers_index');
  m = /^\/carriers\/([a-z0-9-]+)$/.exec(p);
  if (m) return idx.carriers.has(m[1]) ? ctx('carrier', idx.carriers.get(m[1])) : ctx('other');
  if (p === '/blog') return ctx('blog_index');
  m = /^\/blog\/([a-z0-9-]+)$/.exec(p);
  if (m) {
    const fm = post || {};
    const cat = String(fm.category || '').toLowerCase();
    const line = ['personal', 'commercial', 'life', 'health'].includes(cat) ? cat : 'general';
    const market = MARKETS.includes(fm.market) ? fm.market : marketFromSlug(fm.slug || m[1]);
    return ctx('blog_post', line, market);
  }
  if (p === '/about/careers' || p.startsWith('/about/careers/')) return ctx('careers');
  if (p === '/about' || p.startsWith('/about/')) return ctx('about');
  return ctx('other');
}

module.exports = { pageContextFor, marketFor, marketFromSlug, normalisePath, MARKETS, LINES, PAGE_TYPES };
