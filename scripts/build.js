#!/usr/bin/env node
/**
 * The Way Agency  -  Static Site Build Script
 *
 * Generates product pages from data/products.json,
 * copies all files to build/, and generates sitemap.xml.
 *
 * Usage: node scripts/build.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const BUILD = path.join(ROOT, 'build');
const DATA = path.join(ROOT, 'data');

function loadJson(filepath) {
  try {
    return JSON.parse(fs.readFileSync(filepath, 'utf8'));
  } catch (e) {
    console.error('Failed to parse ' + path.basename(filepath) + ':', e.message);
    process.exit(1);
  }
}

// ─── Modules ────────────────────────────────────
const { createVersionInfo, createInjectVersion } = require('./builders/seo');
const assets = require('./builders/assets');
const { copyBlogPages, runBlogGenerator } = require('./builders/blog-helpers');
const { hubConfig, generateHubPage, generateProductPage, generateCityPage, generateCountyPage, generateIndustryPage, generateCarrierPage, generateCarriersIndex, generateIndustriesIndex } = require('./builders/pages');
const { generateSitemap } = require('./builders/sitemap');
const { createSchemaInjector } = require('./builders/schema-generator');

// ─── Version / Build Info ───────────────────────
const { gitInfo, buildDate, buildVersion } = createVersionInfo(ROOT);
console.log(`\nBuild version: ${buildVersion} (branch: ${gitInfo.branch})`);

// ─── Load Data ──────────────────────────────────
const products = loadJson(path.join(DATA, 'products.json'));
const locations = loadJson(path.join(DATA, 'locations.json'));
const team = loadJson(path.join(DATA, 'team.json'));
const knowledgeBase = loadJson(path.join(DATA, 'knowledge-base.json'));
const carriers = loadJson(path.join(DATA, 'carriers.json'));
const testimonials = loadJson(path.join(DATA, 'testimonials.json'));
// Testimonial ids kept off the pages (product pages skip them; update-reviews.js never re-imports them).
const testimonialsBlocklist = fs.existsSync(path.join(DATA, 'testimonials-blocklist.json'))
  ? loadJson(path.join(DATA, 'testimonials-blocklist.json'))
  : { blocked: [] };
const seoData = loadJson(path.join(DATA, 'seo.json'));
const landingData = loadJson(path.join(DATA, 'landing-pages.json'));
// Guides, related industries and nearby hubs (LOCAL-01, BLOG-03, TECH-01, MKT-04).
const internalLinks = loadJson(path.join(DATA, 'internal-links.json'));
// Hero photos by route (VIS-02): empty until photography is decided; a page with no
// entry prints no photo slot. How to add one: scripts/lib/hero-photo.js.
const heroPhotosData = loadJson(path.join(DATA, 'hero-photos.json'));
{
  const problems = require('./lib/hero-photo').heroPhotosProblems(heroPhotosData, ROOT);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
}
// Kentucky facts with primary sources (COPY-13, BEN-14, AEO-08; scripts/lib/ky-facts.js).
const kyFacts = loadJson(path.join(DATA, 'ky-facts.json'));
const agency = locations.agency;
const office = locations.offices[0];

// Load rich content files (optional  -  graceful fallback if not yet created)
let richContent = {};
for (const file of ['content-personal.json', 'content-commercial.json', 'content-life.json', 'content-health.json']) {
  const fp = path.join(DATA, file);
  if (fs.existsSync(fp)) {
    Object.assign(richContent, JSON.parse(fs.readFileSync(fp, 'utf8')));
  }
}

// ─── Shared Templates ───────────────────────────
const { renderNav, renderFooter: _renderFooter, renderScripts, renderHead_GTM, renderBody_GTM } = require('./shared-templates');
const { buildEnv } = require('./lib/build-env');
const { googleRating } = require('./lib/review-badge');
// The Google rating, or null when it is missing, has no listing URL or is more
// than 30 days old: then no badge renders anywhere (TRUST-14).
const _reviews = googleRating(agency);
function renderFooter() {
  return _renderFooter(office, _reviews);
}

// ─── Version Injection ──────────────────────────
// Pages load base/components/leadgen.css as ordinary render-blocking links. They are
// same-origin, versioned (?v=) and immutable-cached (_headers). The old hand-kept
// critical.css plus media="print" swap restyled sections after first paint (PERF-03).
const injectVersion = createInjectVersion({ buildVersion, gitInfo, buildDate, reviews: _reviews, licensedStates: require('./lib/licensed-states').licensedStates(), office, testimonials, testimonialsBlocklist, renderHead_GTM, renderBody_GTM, env: buildEnv(), heroPhotos: heroPhotosData.photos });

// ─── Schema Markup ──────────────────────────────
// Owner-verified entity facts (base locality, sameAs, founding date): data/entity.json.
const entity = loadJson(path.join(DATA, 'entity.json'));
const injectSchema = createSchemaInjector({ agency, office, entity });

// ─── Shared Context ─────────────────────────────
const ctx = { products, office, agency, team, knowledgeBase, carriers, testimonials, testimonialsBlocklist, reviews: _reviews, richContent, landingData, internalLinks, seoData, kyFacts, renderNav, renderFooter, renderScripts };

// ─── Data guard: Kentucky facts ─────────────────
// data/ky-facts.json and the hubs' answer_first (scripts/lib/ky-facts.js
// validate). It runs here, before any page is written, because Cloudflare
// Pages runs this file and SAGE's data pushes skip CI. An ERROR (a missing or
// non-primary source, a rule labelled with the wrong scope, Medicare/Medicaid
// wording, a life or health page, a reviewer without a sign-off record, a
// future date) refuses the build, so the last good deploy stays live. A
// WARNING (an unused fact or rule, answer length, style) is printed and the
// build goes on: tests/ky-facts.test.js fails CI on it instead.
{
  const { validate: validateKyFacts, validationContext } = require('./lib/ky-facts');
  const { errors: kyErrors, warnings: kyWarnings } = validateKyFacts(kyFacts, validationContext({ products, landingData, team }));
  if (kyWarnings.length) {
    console.warn(`\n⚠ Kentucky facts: ${kyWarnings.length} warning(s) (the build goes on; CI fails on them):`);
    kyWarnings.slice(0, 50).forEach((p) => console.warn('  - ' + p));
    if (kyWarnings.length > 50) console.warn(`  ... and ${kyWarnings.length - 50} more`);
  }
  if (kyErrors.length) {
    console.error('\n✗ Kentucky facts guard failed:');
    kyErrors.slice(0, 50).forEach((p) => console.error('  - ' + p));
    if (kyErrors.length > 50) console.error(`  ... and ${kyErrors.length - 50} more`);
    throw new Error(`Kentucky facts guard failed (${kyErrors.length} issue(s)).`);
  }
  console.log(`  ✓ Kentucky facts: ${Object.keys(kyFacts.facts || {}).length} sourced facts on ${Object.keys(kyFacts.pages || {}).length} product pages, hub answers valid`);
}

// ─── Build ──────────────────────────────────────
console.log('🔨 Building The Way Agency site...\n');

// 1. Ensure build directory + version.json
assets.ensureDir(BUILD);
assets.writeVersionJson(BUILD, {
  version: buildVersion,
  commit: gitInfo.commit,
  branch: gitInfo.branch,
  builtAt: buildDate,
  env: buildEnv().preview ? 'preview' : 'production',
});

// 2. Copy static assets
assets.copyCss(SRC, BUILD, true);
assets.copyJs(SRC, BUILD, true);
assets.copyAssets(SRC, BUILD);

// 3. Copy hand-crafted pages
const rootPages = assets.copyRootPages(SRC, BUILD, injectVersion);
const subPages = assets.copySubPages(SRC, BUILD, injectVersion);

// 4. Line hub pages are generated after the blog (step 5d), so their Guides
//    blocks link only posts this build rendered.

// 5. Copy hand-crafted subdirectory pages (about, etc.) - already done in step 3

// 5b. Copy blog posts + run blog generator
copyBlogPages(SRC, BUILD, injectVersion);
runBlogGenerator(ROOT);

// 5c. Post-process blog files generated by generate-blog.js (injectVersion)
{
  const blogBuildDir = path.join(BUILD, 'blog');
  if (fs.existsSync(blogBuildDir)) {
    let versioned = 0;
    for (const file of fs.readdirSync(blogBuildDir)) {
      if (!file.endsWith('.html')) continue;
      const filePath = path.join(blogBuildDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      // Only process files that don't yet have version-busted CSS (avoids re-processing hand-crafted posts)
      if (!content.includes('?v=')) {
        fs.writeFileSync(filePath, injectVersion(content));
        versioned++;
      }
    }
    if (versioned > 0) console.log(`  ✓ Injected version params into ${versioned} generated blog posts`);
  }
}

// 5d. The posts this build rendered: Guides blocks link only these (a post that
//     is held, future-dated or retired is never linked from a money page).
ctx.publishedBlog = new Set(fs.existsSync(path.join(BUILD, 'blog'))
  ? fs.readdirSync(path.join(BUILD, 'blog')).filter(f => f.endsWith('.html') && f !== 'index.html').map(f => f.slice(0, -'.html'.length))
  : []);

// 5e. Generate line hub pages
for (const [lineKey] of Object.entries(hubConfig)) {
  // line key === slug now that life/health are separate top-level keys
  const lineSlug = lineKey;
  assets.ensureDir(path.join(BUILD, lineSlug));
  const hubHtml = generateHubPage(lineKey, ctx);
  fs.writeFileSync(path.join(BUILD, lineSlug, 'index.html'), injectVersion(hubHtml));
  console.log(`  ✓ ${lineSlug}/index.html (generated from products.json)`);
}

// 6. Generate product pages
const lineMap = {
  personal:   { name: 'Personal Insurance',   slug: 'personal' },
  commercial: { name: 'Commercial Insurance', slug: 'commercial' },
  life:       { name: 'Life Insurance',       slug: 'life' },
  health:     { name: 'Health Insurance',     slug: 'health' },
};

let generatedCount = 0;
for (const [lineKey, lineInfo] of Object.entries(lineMap)) {
  const lineProducts = products[lineKey] || [];
  assets.ensureDir(path.join(BUILD, lineInfo.slug));

  for (const product of lineProducts) {
    let html = generateProductPage(product, lineInfo.name, lineInfo.slug, lineKey, ctx);
    html = injectSchema(injectVersion(html), 'product', { product, lineName: lineInfo.name, lineSlug: lineInfo.slug });
    const filename = `${product.slug}.html`;
    fs.writeFileSync(path.join(BUILD, lineInfo.slug, filename), html);
    generatedCount++;
  }
}
console.log(`  ✓ Generated ${generatedCount} product pages from JSON`);
// Flyer redirects (Y-76): every source and target page exists, or the build stops.
{
  const { assertFlyerPages, FLYER_REDIRECTS } = require('./lib/flyer-redirects');
  assertFlyerPages(BUILD);
  console.log(`  ✓ Flyer redirects: ${FLYER_REDIRECTS.length} source and target pages built`);
}

// 6b. Generate geo-targeted city landing pages
assets.ensureDir(path.join(BUILD, 'insurance'));
let geoCount = 0;
for (const city of landingData.cities) {
  let pageHtml = generateCityPage(city, ctx);
  pageHtml = injectSchema(injectVersion(pageHtml), 'city', { city });
  fs.writeFileSync(path.join(BUILD, 'insurance', `${city.slug}.html`), pageHtml);
  geoCount++;
}
console.log(`  ✓ Generated ${geoCount} geo-targeted city pages`);

// 6b-bis. Generate county-level hub pages
let countyCount = 0;
for (const county of (landingData.counties || [])) {
  let countyHtml = generateCountyPage(county, ctx);
  countyHtml = injectSchema(injectVersion(countyHtml), 'county', { county });
  fs.writeFileSync(path.join(BUILD, 'insurance', `${county.slug}.html`), countyHtml);
  countyCount++;
}
if (countyCount > 0) console.log(`  ✓ Generated ${countyCount} county hub pages`);

// 6c. Generate industry landing pages
assets.ensureDir(path.join(BUILD, 'industries'));
let indCount = 0;
for (const ind of landingData.industries) {
  let indHtml = generateIndustryPage(ind, ctx);
  indHtml = injectSchema(injectVersion(indHtml), 'industry', ind);
  fs.writeFileSync(path.join(BUILD, 'industries', `${ind.slug}.html`), indHtml);
  indCount++;
}
console.log(`  ✓ Generated ${indCount} industry landing pages`);
// Industries index (TECH-01): the parent in every industry page's breadcrumb.
fs.writeFileSync(path.join(BUILD, 'industries', 'index.html'), injectVersion(generateIndustriesIndex(landingData.industries, ctx)));
console.log('  ✓ industries/index.html');

// 6d. Generate carrier pages
assets.ensureDir(path.join(BUILD, 'carriers'));
let carrierCount = 0;
const seenCarrierSlugs = new Set();
for (const line of ['personal', 'commercial']) {
  for (const carrier of (carriers[line] || [])) {
    if (!carrier.description || seenCarrierSlugs.has(carrier.slug)) continue;
    seenCarrierSlugs.add(carrier.slug);
    let html = generateCarrierPage(carrier, line, ctx);
    html = injectSchema(injectVersion(html), 'carrier', carrier);
    fs.writeFileSync(path.join(BUILD, 'carriers', `${carrier.slug}.html`), html);
    carrierCount++;
  }
}
// Carriers index
const carriersIndexHtml = generateCarriersIndex(carriers, ctx);
fs.writeFileSync(path.join(BUILD, 'carriers', 'index.html'), injectVersion(carriersIndexHtml));
console.log(`  ✓ Generated ${carrierCount} carrier pages + index`);

// 6e. Inject the homepage's agency node: the one fully described #organization
// node on the site (scripts/lib/entity.js agencyNode, from data/entity.json).
// The FAQPage and WebSite blocks are hand-crafted in src/pages/index.html.
{
  const homePath = path.join(BUILD, 'index.html');
  if (fs.existsSync(homePath)) {
    let homeHtml = fs.readFileSync(homePath, 'utf8');
    homeHtml = injectSchema(homeHtml, 'homepage');
    fs.writeFileSync(homePath, homeHtml);
    console.log('  ✓ Homepage schema (agency node from data/entity.json)');
  }
}

// 7. Copy root files
assets.copyRootFiles(ROOT, BUILD);

// 8. Copy portal pages
const portalPages = assets.copyPortalPages(SRC, BUILD, injectVersion);

// 8-bis. "Mt. Washington" never wraps between "Mt." and "Washington": a
//     no-break space in the body text of every built page (scripts/lib/no-break-place-names.js).
{
  const { noBreakPlaceNames } = require('./lib/no-break-place-names');
  let nbspFiles = 0;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full); continue; }
      if (!e.name.endsWith('.html')) continue;
      const before = fs.readFileSync(full, 'utf8');
      const after = noBreakPlaceNames(before);
      if (after !== before) { fs.writeFileSync(full, after); nbspFiles++; }
    }
  })(BUILD);
  console.log(`  ✓ No-break "Mt.&nbsp;Washington" in ${nbspFiles} built pages`);
}

// 8a. Strict CSP on the PII pages (security lap 2026-11, L7a-06): fill each
//     page's inline-script hashes into build/_headers from the BUILT HTML, then
//     fail the build if any built PII page runs an inline script, inline
//     handler or javascript: URL its policy does not allow. It runs here, not
//     only in validate-build.js, because Cloudflare Pages runs this file and
//     SAGE's publish pushes skip CI: a failure keeps the last good deploy live.
{
  const { fillPiiCsp, piiCspProblems, readBuiltFrom } = require('./lib/pii-csp');
  const headersPath = path.join(BUILD, '_headers');
  const readBuilt = readBuiltFrom(BUILD);
  const { headers, filled } = fillPiiCsp(fs.readFileSync(headersPath, 'utf8'), readBuilt);
  fs.writeFileSync(headersPath, headers);
  const cspProblems = piiCspProblems(headers, readBuilt);
  if (cspProblems.length) {
    console.error('\n✗ PII page CSP guard failed:');
    cspProblems.forEach((p) => console.error('  - ' + p));
    throw new Error(`PII page CSP guard failed (${cspProblems.length} issue(s)).`);
  }
  console.log(`  ✓ PII CSP: ${filled.map((f) => `${f.route} ${f.hashes.length} hash${f.hashes.length === 1 ? '' : 'es'}`).join(', ')}`);
}

// 8b. Generate llms.txt and llms-full.txt for LLM grounding
require('./builders/llms').generate(BUILD, { agency: locations.agency, office, landingData, entity });

// 9. Generate sitemap from the built pages (indexable, self-canonical; true dates only)
const sitemapUrls = generateSitemap(BUILD);

// 10. Generate 404 suggestions data
try {
  require('./generate-404-data');
} catch (e) {
  console.log('  ! 404 suggestions: ' + e.message);
}

// 11. Guard: disclosure pages must stay free of em dashes & broken anchors
const { checkLegalPages } = require('./check-legal-pages');
const legalProblems = checkLegalPages(BUILD);
if (legalProblems.length) {
  console.error('\n✗ Legal page guard failed:');
  legalProblems.forEach((p) => console.error('  - ' + p));
  throw new Error(`Legal page guard failed (${legalProblems.length} issue(s)).`);
}
console.log('  ✓ Legal pages clean (em dashes / anchors)');

// 11a. Guard: the agency's JSON-LD (scripts/lib/entity-schema-guard.js). No
//      per-city LocalBusiness, no PO box as a street, no geo/hours/priceRange,
//      no self-serving ratings, no undocumented foundingDate, no owner
//      placeholder, one #organization entity. It runs here, not only in
//      validate-build.js, because Cloudflare Pages runs this file and SAGE's
//      publish pushes skip CI: a failure keeps the last good deploy live.
{
  const { entitySchemaProblems, guardOptions } = require('./lib/entity-schema-guard');
  const opts = guardOptions(entity);
  const entityProblems = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.html')) entityProblems.push(...entitySchemaProblems(fs.readFileSync(full, 'utf8'), path.relative(BUILD, full).split(path.sep).join('/'), opts));
    }
  })(BUILD);
  if (entityProblems.length) {
    console.error('\n✗ Entity schema guard failed:');
    entityProblems.slice(0, 50).forEach((p) => console.error('  - ' + p));
    if (entityProblems.length > 50) console.error(`  ... and ${entityProblems.length - 50} more`);
    throw new Error(`Entity schema guard failed (${entityProblems.length} issue(s)).`);
  }
  console.log('  ✓ Entity schema: one #organization entity, no invented locations, no review markup');
}
// 11a2. Guard: no built blog page runs script it was not built with (sage-server
//       BL-54, AIA-089): no "javascript:", no event-handler or srcdoc attribute,
//       no script URL, and inside a post only the generator's elements and
//       attributes and no comment (scripts/lib/blog-html-guard.js). AI-written
//       posts arrive as SAGE publish commits, which skip CI, so the guard runs
//       here, where Cloudflare Pages builds: a failure keeps the last good
//       deploy live.
{
  const { blogHtmlProblems } = require('./lib/blog-html-guard');
  const blogDir = path.join(BUILD, 'blog');
  const blogProblems = [];
  const blogPages = fs.existsSync(blogDir) ? fs.readdirSync(blogDir).filter((n) => n.endsWith('.html')) : [];
  for (const name of blogPages) blogProblems.push(...blogHtmlProblems(fs.readFileSync(path.join(blogDir, name), 'utf8'), `blog/${name}`, { listing: name === 'index.html' }));
  if (blogProblems.length) {
    console.error('\n✗ Blog HTML guard failed:');
    blogProblems.slice(0, 50).forEach((p) => console.error('  - ' + p));
    if (blogProblems.length > 50) console.error(`  ... and ${blogProblems.length - 50} more`);
    throw new Error(`Blog HTML guard failed (${blogProblems.length} issue(s)).`);
  }
  console.log(`  ✓ Blog HTML: ${blogPages.length} blog pages carry no javascript:, no event-handler attribute and no script URL; their posts hold only the generator's elements and attributes`);
}
// 11a3. Guard: every @thewayagency.com address a built file names is a real agency
//       mailbox (scripts/lib/agency-email-guard.js, sage-server Y-83: the claims
//       page named claims@, which does not exist). Runs over every built text file.
{
  const { agencyEmailProblemsInTree } = require('./lib/agency-email-guard');
  const { problems: emailProblems, files: emailFiles } = agencyEmailProblemsInTree(BUILD);
  if (emailProblems.length) {
    console.error('\n✗ Agency email guard failed:');
    emailProblems.slice(0, 50).forEach((p) => console.error('  - ' + p));
    throw new Error(`Agency email guard failed (${emailProblems.length} issue(s)).`);
  }
  console.log(`  ✓ Agency email: ${emailFiles} built text files name only agency mailboxes`);
}
// 11a4. Guard: every list of US states a built file prints agrees with
//       data/entity.json licensed_states, both ways: no state it does not
//       license, no list of its states that leaves one out, none out of order,
//       and the Accident and Health pages' areaServed names only the health
//       states (Y-74 PR-B). A list
//       that is right for another reason passes only by an explicit rule in
//       scripts/lib/licensed-states-guard.js ALLOW.
{
  const { licensedStateProblemsInTree } = require('./lib/licensed-states-guard');
  const { licensedStates, healthLicensedStates } = require('./lib/licensed-states');
  const { problems: stateProblems, files: stateFiles, usedRules, usedCountRules } = licensedStateProblemsInTree(BUILD, licensedStates(), undefined, { health: healthLicensedStates() });
  if (stateProblems.length) {
    console.error('\n✗ Licensed-states guard failed:');
    stateProblems.slice(0, 50).forEach((p) => console.error('  - ' + p));
    if (stateProblems.length > 50) console.error(`  ... and ${stateProblems.length - 50} more`);
    throw new Error(`Licensed-states guard failed (${stateProblems.length} issue(s)).`);
  }
  console.log(`  ✓ Licensed states: ${stateFiles} built text files agree with data/entity.json, lists and counts (${usedRules.length} list and ${usedCountRules.length} count exception rules used)`);
}
// 11a5. Guard: every Google rating and review count a built page shows equals
//       the data the footer badge reads (googleRating), or none shows when that
//       is null. Read from visible text, so a figure typed into one element and
//       its label into the next ("5.0" / "Google Rating") is caught (DES-02, BEN-03).
{
  const { ratingTextProblems } = require('./lib/review-badge');
  const ratingProblems = [];
  let ratingFiles = 0;
  const walkHtml = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walkHtml(p); continue; }
      if (!/\.html?$/i.test(e.name)) continue;
      ratingFiles++;
      ratingProblems.push(...ratingTextProblems(fs.readFileSync(p, 'utf8'), path.relative(BUILD, p).split(path.sep).join('/'), _reviews));
    }
  };
  walkHtml(BUILD);
  if (ratingProblems.length) {
    console.error('\n✗ Google rating text guard failed:');
    ratingProblems.slice(0, 50).forEach((p) => console.error('  - ' + p));
    throw new Error(`Google rating text guard failed (${ratingProblems.length} issue(s)).`);
  }
  console.log(`  ✓ Google rating text: ${ratingFiles} built pages show only the data's rating and review count`);
}
// The Google rating badge renders only from a fresh sync with a listing URL (TRUST-14).
if (_reviews) console.log(`  ✓ Review badge: "${_reviews.rating} on Google", ${_reviews.count} reviews, synced ${_reviews.syncedAt.slice(0, 10)}`);
else console.warn('  ⚠ Review badge hidden: the Google rating is missing, has no listing URL (agency.google_maps_url) or was last synced more than 30 days ago');

// 11b. Guard: the out-of-area decline must stay warm, silent about commercial,
//      and gated on a state we actually collect before paging a producer.
//
// BOTH halves of the guard run here, and that is the point. checkIntakeGate() is
// the static half — it reads this repo's own markup. checkDeclineCopy() is the
// CROSS-REPO half: it fetches GET /api/intake/rules from SAGE and fails the build
// if the words we decline people with have started pitching commercial, or if this
// form offers a product tile SAGE cannot classify (the exact dwelling_fire /
// special_event drift that ticket c2cc96ea was filed for).
//
// The second half used to run only when check-intake-gate.js was executed as main
// — which no build, no workflow and no npm script ever did. So the guarantee that
// the two repos agree was enforced by precisely nothing. It is enforced here now.
//
// Network-optional by design: checkDeclineCopy() warns and returns no problems when
// SAGE is unreachable, so a deploy is never blocked by a blip. The server enforces
// the rules regardless; this is the tripwire that tells us the two sides drifted.
// 11c. Guard: every hero photo in data/hero-photos.json reached its page (VIS-02).
//      A key no built page has ("/personal/auto/" for /personal/auto, a typo)
//      would otherwise build clean and never show.
{
  const unplaced = injectVersion.heroPhotosUnplaced();
  if (unplaced.length) {
    console.error('\n✗ Hero photo guard failed: data/hero-photos.json maps route(s) no built page has (use the page\'s canonical route exactly):');
    unplaced.forEach((r) => console.error('  - ' + r));
    process.exit(1);
  }
}

(async () => {
  const { checkIntakeGate, checkDeclineCopy } = require('./check-intake-gate');
  const gateProblems = checkIntakeGate().concat(await checkDeclineCopy());
  if (gateProblems.length) {
    console.error('\n✗ Intake out-of-area gate guard failed:');
    gateProblems.forEach((p) => console.error('  - ' + p));
    throw new Error(`Intake gate guard failed (${gateProblems.length} issue(s)).`);
  }
  console.log('  ✓ Intake out-of-area decline intact (markup + live SAGE rules)');

  // 12. Snapshot compliance pages by version into legal-archive/
  require('./snapshot-legal-pages').snapshotLegalPages({ buildDir: BUILD });

  console.log(`\n✅ Build complete! ${generatedCount + rootPages.length + subPages.length + portalPages.length} pages in build/`);
  console.log(`   Total files: ${sitemapUrls.length} indexable URLs`);
})().catch((err) => {
  console.error('\n✗ Build failed: ' + err.message);
  process.exit(1);
});
