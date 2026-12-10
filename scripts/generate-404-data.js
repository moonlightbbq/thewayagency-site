#!/usr/bin/env node
/**
 * 404 Suggestions Data Generator
 * Scans products, landing pages, blog posts and the hand-made pages to build a keyword→URL map
 * that the 404 page uses to suggest relevant content (src/js/not-found.js,
 * "Did you mean" on src/pages/404.html).
 *
 * Usage: node scripts/generate-404-data.js
 * Output: build/404-suggestions.json
 */

const fs = require('fs');
const path = require('path');
// Every URL here is the extensionless page URL Pages serves (TECH-02): /x.html 308s to /x.
const { canonicalHref } = require('./lib/site-urls');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const BUILD = path.join(ROOT, 'build');

const suggestions = [];

// ─── Sentence case (integration round, 2026-12-10) ─────────────────────────
// "Did you mean" titles sit beside the page's sentence-case links, so every
// title is printed in sentence case: the first word, and the first word after
// a colon or question mark, keep their capital; acronyms (RV, HVAC, KY, E&O,
// FEMA) and words with a digit keep theirs, part by part across a hyphen; proper nouns are restored from
// PROPER and from the place names in data/landing-pages.json.
const PROPER_FIXED = [
  'The Way Agency', 'Ohio River Valley', 'Ohio River', 'Kentucky Farm Bureau', 'Mt. Washington', 'Mount Washington',
  'Kentucky', 'Indiana', 'Tennessee', 'Ohio', 'Medicare', 'Medicaid', 'Google', 'I',
];
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function sentenceCaser(properNames) {
  const proper = [...new Set([...PROPER_FIXED, ...properNames])].sort((a, b) => b.length - a.length);
  const res = proper.map((p) => [new RegExp(`(^|[^A-Za-z])${escRe(p)}(?![A-Za-z])`, 'gi'), p]);
  return function sentenceCase(title) {
    const parts = String(title).split(/(\s+)/);
    let start = true;
    let out = parts.map((tok) => {
      if (/^\s+$/.test(tok) || !tok) return tok;
      const first = start;
      start = /[:?!]$/.test(tok);
      // Each part of a hyphenated word on its own: "Step-by-Step" -> "step-by-step", "I-65" keeps 65.
      return tok.split('-').map((part, i) => {
        if (/\d/.test(part) || /^[A-Z&.]{2,}[^A-Za-z]*$/.test(part)) return part;
        if (!(first && i === 0)) return part.toLowerCase();
        // The first word keeps the case of its first letter ('"Bundling"' stays capitalised).
        return part.replace(/^([^A-Za-z]*)([A-Za-z]?)([\s\S]*)$/, (m, lead, letter, rest) => lead + letter + rest.toLowerCase());
      }).join('-');
    }).join('');
    for (const [re, p] of res) out = out.replace(re, (m, pre) => pre + p);
    return out;
  };
}

// Owensboro and Mt. Washington lead every local example (brand rule): a page
// about one of them is place "priority", a page about another of our cities is
// "other", and src/js/not-found.js never ranks an "other" page ahead of a
// matching "priority" one.
const PRIORITY_PLACE = /\b(?:owensboro|daviess|mt\.? washington|mount washington|bullitt)\b/i;

// Page titles are HTML-escaped where generate-blog.js prints them (<title>),
// so a title scraped from a built page is decoded back to text here: the JSON
// carries "Agency's", not "Agency&#39;s". &amp; last, so "&amp;lt;" stays "&lt;".
function decodeHtmlText(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#(\d{1,7});/g, (m, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, n) => (parseInt(n, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : m))
    .replace(/&amp;/g, '&');
}

// Everyday names for a product that its name and slug do not carry, so a
// guessed URL like "/homeowners" or "/car-insurance" finds the product page.
// They go in "aliases", which src/js/not-found.js weighs like the page's slug:
// another name for this page, not a word it merely mentions.
const PRODUCT_ALIASES = {
  home: ['homeowners', 'homeowner', 'house'],
  auto: ['car'],
  'workers-compensation': ['workers comp', 'work comp'],
};

// Products
let products;
try {
  products = JSON.parse(fs.readFileSync(path.join(DATA, 'products.json'), 'utf8'));
} catch (e) {
  throw new Error('Failed to parse products.json: ' + e.message);
}
for (const [line, prods] of Object.entries(products)) {
  for (const p of prods) {
    // Name, slug and id only. The first word of each common exclusion used to be
    // added too ("intentional", "wear", "the"), which matched unrelated missing
    // URLs to these pages on the 404 page (src/js/not-found.js, UX-13).
    const keywords = [p.name.toLowerCase(), p.slug.replace(/-/g, ' '), p.id];
    const entry = { url: canonicalHref(p.url), title: p.name, keywords: [...new Set(keywords)] };
    if (PRODUCT_ALIASES[p.id]) entry.aliases = PRODUCT_ALIASES[p.id];
    suggestions.push(entry);
  }
}

// Landing pages (cities, then county hubs)
// A keyword with several words matches only when the missing URL has all of
// them (src/js/not-found.js), so "washington county" (Johnson City, TN) does
// not answer "/mount-washington". The bare county name ("bullitt") is added too,
// unless it is also a word of one of our city names ("washington", "franklin"):
// then only the full "... county" phrase points at that city.
const landingData = JSON.parse(fs.readFileSync(path.join(DATA, 'landing-pages.json'), 'utf8'));
const PLACE_NAMES = [
  ...(landingData.cities || []).map((c) => c.city),
  ...(landingData.cities || []).map((c) => c.county).filter(Boolean),
  ...(landingData.counties || []).map((c) => c.county_name).filter(Boolean),
];
const sentenceCase = sentenceCaser(PLACE_NAMES);
const OTHER_PLACE = new RegExp(`\\b(?:${PLACE_NAMES.filter((n) => !PRIORITY_PLACE.test(n)).map((n) => escRe(n)).join('|')})\\b`, 'i');
function placeOf(text) {
  if (PRIORITY_PLACE.test(text)) return 'priority';
  if (OTHER_PLACE.test(text)) return 'other';
  return undefined;
}
const cityWords = new Set();
for (const city of (landingData.cities || [])) {
  for (const w of city.city.toLowerCase().split(/[^a-z0-9]+/)) if (w) cityWords.add(w);
}
function countyKeywords(countyName) {
  const full = String(countyName || '').toLowerCase().trim();
  if (!full) return [];
  const bare = full.replace(/\s+county$/, '').trim();
  const ambiguous = bare.split(/[^a-z0-9]+/).some(w => cityWords.has(w));
  return bare && bare !== full && !ambiguous ? [full, bare] : [full];
}
for (const city of (landingData.cities || [])) {
  suggestions.push({
    url: `/insurance/${city.slug}`,
    title: `Insurance in ${city.city}, ${city.state}`,
    keywords: [...new Set([city.city.toLowerCase(), city.slug.replace(/-/g, ' '), ...countyKeywords(city.county)])],
    place: placeOf(city.city) || 'other',
  });
}
for (const county of (landingData.counties || [])) {
  const parent = (landingData.cities || []).find(c => c.slug === county.parent_city_slug);
  suggestions.push({
    url: `/insurance/${county.slug}`,
    title: `Insurance in ${county.county_name}, ${county.state}`,
    keywords: [...new Set([...countyKeywords(county.county_name), county.slug.replace(/-/g, ' '), ...(parent ? [parent.city.toLowerCase()] : [])])],
    place: placeOf(`${county.county_name} ${parent ? parent.city : ''}`) || 'other',
  });
}

// Industries
for (const ind of (landingData.industries || [])) {
  suggestions.push({
    url: `/industries/${ind.slug}`,
    title: `Insurance for ${ind.name}`,
    keywords: [ind.name.toLowerCase(), ind.slug.replace(/-/g, ' ')]
  });
}

// Blog posts (scan build/blog/)
const blogDir = path.join(BUILD, 'blog');
if (fs.existsSync(blogDir)) {
  for (const file of fs.readdirSync(blogDir)) {
    if (file.endsWith('.html') && file !== 'index.html') {
      const slug = file.slice(0, -'.html'.length);
      const keywords = slug.split('-').filter(w => w.length > 3);
      const html = fs.readFileSync(path.join(blogDir, file), 'utf8');
      const titleMatch = html.match(/<title>([^|<]+)/);
      const title = titleMatch ? decodeHtmlText(titleMatch[1].trim()) : slug.replace(/-/g, ' ');
      const entry = { url: `/blog/${slug}`, title, keywords };
      const place = placeOf(`${title} ${slug.replace(/-/g, ' ')}`);
      if (place) entry.place = place;
      suggestions.push(entry);
    }
  }
}

// Hub pages
suggestions.push({ url: '/personal/', title: 'Personal Insurance', keywords: ['personal', 'home', 'auto', 'renters'] });
suggestions.push({ url: '/commercial/', title: 'Commercial Insurance', keywords: ['commercial', 'business', 'liability'] });
suggestions.push({ url: '/life/', title: 'Life Insurance', keywords: ['life', 'term life', 'whole life', 'annuity', 'disability', 'final expense'] });
suggestions.push({ url: '/health/', title: 'Health Insurance', keywords: ['health', 'medicare', 'medicaid', 'individual health', 'group health', 'dental', 'vision'] });
suggestions.push({ url: '/carriers/', title: 'Our Carriers', keywords: ['carriers', 'companies', 'providers'] });
suggestions.push({ url: '/about/', title: 'About Us', keywords: ['about', 'agency'] });
suggestions.push({ url: '/blog/', title: 'Insurance Blog', keywords: ['blog', 'articles', 'tips'] });
suggestions.push({ url: '/intake/', title: 'Get a Quote', keywords: ['quote', 'apply', 'start'] });
suggestions.push({ url: '/contact', title: 'Contact Us', keywords: ['contact', 'phone', 'email', 'call'] });

// The About section, careers, client login and the legal pages, so "/claims",
// "/team", "/careers/apply" or "/privacy-policy" find the page itself. Titles
// are the pages' own <title>. Every URL here is a hand-made page in src/pages
// (tests/not-found-page.test.js checks each suggestion URL is a built page).
const SITE_PAGES = [
  { url: '/about/claims', title: 'Claims Advocacy', keywords: ['claims', 'claim', 'accident'] },
  { url: '/about/team', title: 'Our Insurance Team', keywords: ['team', 'staff', 'agents', 'people'] },
  { url: '/about/locations', title: 'Locations We Serve', keywords: ['locations', 'location', 'areas', 'service area', 'office', 'offices'] },
  { url: '/about/careers', title: 'Careers at The Way Agency', keywords: ['careers', 'jobs', 'job', 'hiring', 'employment'] },
  { url: '/about/careers/apply', title: 'Apply to Join Our Team', keywords: ['job application', 'careers apply'] },
  { url: '/about/community', title: 'Community Involvement', keywords: ['community', 'giving', 'sponsor', 'sponsorship'] },
  { url: '/login', title: 'Client Login', keywords: ['login', 'log in', 'portal', 'account'] },
  { url: '/privacy', title: 'Privacy Policy', keywords: ['privacy'] },
  { url: '/privacy-notice', title: 'Privacy Notice', keywords: ['privacy'] },
  { url: '/terms', title: 'Terms and Conditions', keywords: ['terms', 'conditions', 'terms of use', 'terms of service'] },
  { url: '/disclosures', title: 'Disclosure Center', keywords: ['disclosures', 'disclosure', 'licenses', 'license', 'licensing'] },
];
for (const p of SITE_PAGES) suggestions.push(p);

for (const s of suggestions) s.title = sentenceCase(s.title);

// Write output
if (!fs.existsSync(BUILD)) fs.mkdirSync(BUILD, { recursive: true });
fs.writeFileSync(path.join(BUILD, '404-suggestions.json'), JSON.stringify(suggestions, null, 2));
console.log(`  ✓ 404-suggestions.json (${suggestions.length} entries)`);
