/**
 * Sitemap lastmod from data/lastmod.json (SEO-13; scripts/lib/page-lastmod.js):
 * a page that states no date of its own gets the recorded date of its last
 * content change, only while its content still hashes to the recorded value.
 * Never the build time, never a date for a page that changed since. A stale
 * record is a warning, never a failure: SAGE, Hive and admin edits change page
 * words on main directly, and the page then simply has no lastmod.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const L = require('../scripts/lib/page-lastmod');
const { generateSitemap, sitemapEntries } = require('../scripts/builders/sitemap');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const O = 'https://www.thewayagency.com';

/** route -> lastmod (or null) for every <url> of a sitemap. */
const sitemapDates = (xml) => new Map([...xml.matchAll(/<url>\n    <loc>([^<]+)<\/loc>\n(?:    <lastmod>([^<]+)<\/lastmod>\n)?  <\/url>/g)]
  .map((m) => [m[1].slice(O.length), m[2] || null]));

const page = (route, main, { title = 'SYNTHETIC', head = '' } = {}) => `<!doctype html><html><head><title>${title}</title>${head}
<link rel="canonical" href="${O}${route}"></head><body><nav>menu</nav><main>${main}</main><footer><!-- build: 2026-12-09-abc --></footer></body></html>`;

describe('content hash', () => {
  const base = page('/x', '<h1>Auto insurance</h1><p>We compare carriers.</p>');

  test('ignores markup, scripts, comments, head and footer; sees words', () => {
    const same = [
      page('/x', '<h1 class="hero">Auto insurance</h1>\n  <p>We compare <a href="/a">carriers</a>.</p>'.replace('<a href="/a">carriers</a>', 'carriers')),
      page('/x', '<h1>Auto  insurance</h1><script>var t=1</script><!-- note --><p>We compare carriers.</p>'),
      page('/x', '<h1>Auto insurance</h1><p>We compare carriers.</p>', { head: '<link rel="stylesheet" href="/src/css/base.css?v=2">' }),
      page('/x', '<h1>Auto&nbsp;insurance</h1><p>We compare carriers&#46;</p>'),
    ];
    for (const html of same) assert.equal(L.contentHash(html), L.contentHash(base), html);
    assert.notEqual(L.contentHash(page('/x', '<h1>Auto insurance</h1><p>We compare carriers in Owensboro.</p>')), L.contentHash(base));
    assert.notEqual(L.contentHash(page('/x', '<h1>Auto insurance</h1><p>We compare carriers.</p>', { title: 'Other' })), L.contentHash(base));
  });

  test('a link changing from /x.html to /x does not move it; a new link text does', () => {
    const a = page('/x', '<p>See <a href="/personal/home.html">home insurance</a>.</p>');
    assert.equal(L.contentHash(a), L.contentHash(page('/x', '<p>See <a href="/personal/home">home insurance</a>.</p>')));
    assert.notEqual(L.contentHash(a), L.contentHash(page('/x', '<p>See <a href="/personal/home">homeowners insurance</a>.</p>')));
  });

  test('the Google rating badge (weekly review count) is not content', () => {
    const badge = (n) => `<div class="review-badge review-badge--section" style="x"><a class="review-badge__listing" href="https://g.example"><strong>4.9 on Google</strong><span class="review-badge__count">&middot; ${n} reviews</span></a></div>`;
    assert.equal(L.contentHash(page('/x', `<p>Hi</p>${badge(33)}`)), L.contentHash(page('/x', `<p>Hi</p>${badge(34)}`)));
    assert.equal(L.contentHash(page('/x', `<p>Hi</p>${badge(33)}`)), L.contentHash(page('/x', '<p>Hi</p>')));
  });
});

describe('content region: the hero before <main> counts, site chrome does not', () => {
  const site = (hero, main, { nav = '<a href="/personal/">Personal</a>', footer = '<p>Mon-Fri</p>' } = {}) => `<!doctype html><html><head><title>T</title></head><body>
<a class="skip-link" href="#main">Skip to main content</a><nav class="nav" id="nav"><ul><li>${nav}</li></ul><nav class="sub"><a href="/x">X</a></nav></nav>
<section class="hero"><h1>${hero}</h1><nav aria-label="Breadcrumb"><a href="/">Home</a></nav></section><main id="main">${main}</main><footer class="footer">${footer}</footer></body></html>`;

  test('an edit to the hero (H1, intro, breadcrumbs) moves the hash', () => {
    assert.notEqual(L.contentHash(site('Three States', '<p>Body</p>')), L.contentHash(site('Four States', '<p>Body</p>')));
    assert.equal(L.contentText(site('Four States', '<p>Body</p>')), 'T Four States Home Body');
  });

  test('the site nav (nested navs included), the skip link and the footer do not', () => {
    const base = L.contentHash(site('Hero', '<p>Body</p>'));
    assert.equal(L.contentHash(site('Hero', '<p>Body</p>', { nav: '<a href="/life/">Life</a>' })), base);
    assert.equal(L.contentHash(site('Hero', '<p>Body</p>', { footer: '<p>Mon-Sat</p>' })), base);
  });

  test('a page without the site nav counts from <main>', () => {
    const bare = (hero) => `<title>T</title><body><section>${hero}</section><main><p>Body</p></main></body>`;
    assert.equal(L.contentHash(bare('One')), L.contentHash(bare('Two')));
    assert.equal(L.contentText(bare('One')), 'T Body');
  });
});

describe('blocks that are not the page\'s own words', () => {
  const guides = (...posts) => `<section class="link-block" data-links="guides" aria-label="Guides"><h2>Guides</h2><ul class="link-list">${posts.map((p) => `<li><a href="/blog/${p}">${p}</a></li>`).join('')}</ul></section>`;
  const body = (extra) => `<h1>Life insurance</h1><p>Term and whole life.</p>${extra}<p>Call us.</p>`;

  test('a Guides list gaining a post (a blog publish) does not move the hash', () => {
    assert.equal(L.contentHash(page('/life/', body(guides('a')))), L.contentHash(page('/life/', body(guides('a', 'b')))));
    assert.equal(L.contentHash(page('/life/', body(guides('a')))), L.contentHash(page('/life/', body(''))));
    const local = '<section class="link-block local-help" data-links="local-help"><h2>Local help</h2><p>Owensboro</p></section>';
    assert.equal(L.contentHash(page('/life/', body(local))), L.contentHash(page('/life/', body(''))));
  });

  test('review cards and the hub rating line (weekly sync) do not move it', () => {
    const card = (who) => `<div class="testimonial-card"><span class="testimonial-card__quote-mark">&ldquo;</span><div class="testimonial-card__stars"><svg></svg></div><p class="testimonial-card__text">Great help</p><p class="testimonial-card__author">${who}</p></div>`;
    assert.equal(L.contentHash(page('/', body(card('A. Client')))), L.contentHash(page('/', body(card('B. Client') + card('C. Client')))));
    const rating = (n) => `<p class="hub-rating">Rated 4.9 on Google from ${n} reviews · <a href="https://g.example">Read the reviews on Google</a></p>`;
    assert.equal(L.contentHash(page('/insurance/owensboro-ky', body(rating(33)))), L.contentHash(page('/insurance/owensboro-ky', body(rating(34)))));
  });

  test('a block is removed whole, nested elements included, and the words after it still count', () => {
    const badge = (n) => `<div class="review-badge review-badge--section"><div class="inner"><div>${n} reviews</div></div><span>4.9</span></div>`;
    assert.equal(L.contentText(page('/x', `<p>Before</p>${badge(33)}<p>After</p>`)), 'SYNTHETIC Before After');
    assert.notEqual(L.contentHash(page('/x', `${badge(33)}<p>After</p>`)), L.contentHash(page('/x', `${badge(33)}<p>After, edited</p>`)));
  });

  test('only the exact class token on the listed tag; an unclosed block is left in', () => {
    assert.match(L.contentText(page('/x', '<section class="link-blocks"><p>Kept</p></section>')), /Kept/);
    assert.match(L.contentText(page('/x', '<section data-class="link-block"><p>Kept</p></section>')), /Kept/);
    assert.match(L.contentText(page('/x', '<div class="link-block"><p>Kept</p></div>')), /Kept/);
    assert.match(L.contentText(page('/x', '<section class="hero"><p>Kept</p></section>')), /Kept/);
    assert.equal(L.stripBlocks('<p>A</p><section class="link-block"><p>B</p>', 'section', 'link-block'), '<p>A</p><section class="link-block"><p>B</p>');
    assert.deepEqual(L.NOT_CONTENT.map((b) => `${b.tag}.${b.cls}`), ['div.review-badge', 'p.hub-rating', 'div.testimonial-card', 'section.link-block', 'section.hub-team', 'li.proof-strip__item--rating']);
  });

  test('the proof strip rating item (weekly sync, turned off when the sync is stale) does not move the hash', () => {
    // Integration review round 1: the strip under the home, line-index and product heroes
    // printed "4.9 on Google · N reviews" inside <main>, so a new review or a stale sync
    // marked 31 pages stale with no commit to them.
    const proof = require('../scripts/lib/proof');
    const { googleRating, RATING_MAX_AGE_DAYS } = require('../scripts/lib/review-badge');
    const agency = (count, synced) => ({ google_rating: '4.9', google_review_count: String(count), google_reviews_last_updated: synced, google_maps_url: 'https://g.example/listing' });
    const now = new Date('2026-12-10T12:00:00Z');
    const strip = (reviews) => proof.renderProofStrip({ reviews, phone: '(502) 413-5335' });
    const fresh34 = googleRating(agency(34, '2026-12-07'), now);
    const fresh35 = googleRating(agency(35, '2026-12-07'), now);
    const stale = googleRating(agency(35, '2026-12-07'), new Date(now.getTime() + (RATING_MAX_AGE_DAYS + 1) * 864e5));
    assert.ok(fresh34 && fresh35, 'fixture: a fresh sync gives a rating');
    assert.equal(stale, null, 'fixture: a stale sync gives none');
    assert.match(strip(fresh34), /34 reviews/);
    assert.match(strip(fresh34), /proof-strip__item--rating/);
    assert.doesNotMatch(strip(null), /on Google/);
    const home = (block) => page('/', `<h1>The Way Insurance</h1>${block}<p>Call or text us.</p>`);
    assert.equal(L.contentHash(home(strip(fresh34))), L.contentHash(home(strip(fresh35))), 'a new review moved the hash');
    assert.equal(L.contentHash(home(strip(fresh34))), L.contentHash(home(strip(stale))), 'a stale sync moved the hash');
    // The rest of the strip still counts: a changed phone is a real edit.
    assert.notEqual(L.contentHash(home(strip(fresh34))), L.contentHash(home(proof.renderProofStrip({ reviews: fresh34, phone: '(270) 555-0100' }))));
  });

  test('the hub team block (its licence filter reads today\'s date) does not move the hash when a licence expires', () => {
    const { renderHubTeam } = require('../scripts/builders/hub-proof');
    const landingData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'landing-pages.json'), 'utf8'));
    const owensboro = landingData.cities.find((c) => c.slug === 'owensboro-ky');
    const team = { team: [{ slug: 'zz-privacycheck', name: 'Zz Privacycheck', title: 'Licensed Agent', photo: '/src/assets/images/team/none.webp', service_areas: ['Owensboro'],
      licenses: [{ state: 'KY', number: '000000', lines_of_authority: ['Property'], verified_on: '2026-10-01', expires: '2027-03-31' }] }] };
    const before = renderHubTeam(owensboro, { team, landingData }, '2027-03-30');
    const after = renderHubTeam(owensboro, { team, landingData }, '2027-04-01');
    assert.match(before, /Zz Privacycheck/);
    assert.equal(after, '', 'the licence expired: the block drops out with no commit');
    const hub = (block) => page('/insurance/owensboro-ky', `<h1>Owensboro insurance</h1>${block}<p>Call us.</p>`);
    assert.equal(L.contentHash(hub(before)), L.contentHash(hub(after)));
  });
});

describe('recorded dates', () => {
  const html = page('/about/', '<p>About us</p>');
  const manifest = { pages: { '/about/': { lastmod: '2026-10-03', hash: L.contentHash(html) } } };

  test('the date is used only while the hash matches', () => {
    assert.equal(L.recordedLastmod(manifest, '/about/', html), '2026-10-03');
    assert.equal(L.recordedLastmod(manifest, '/about/', page('/about/', '<p>About us, now longer</p>')), null);
    assert.equal(L.recordedLastmod(manifest, '/contact', html), null);
    assert.equal(L.recordedLastmod({ pages: { '/about/': { lastmod: '2026-10', hash: L.contentHash(html) } } }, '/about/', html), null);
  });

  test('refresh keeps unchanged dates, dates changed and new pages, drops gone routes, needs a date', () => {
    const changed = page('/about/', '<p>About us, now longer</p>');
    const neu = page('/new', '<p>New</p>');
    const old = { _about: 'x', pages: { ...manifest.pages, '/gone': { lastmod: '2026-05-01', hash: '0123456789abcdef' } } };
    const keep = L.refreshManifest(old, [{ route: '/about/', html }], null);
    assert.deepEqual(keep.manifest.pages, { '/about/': manifest.pages['/about/'] });
    assert.deepEqual(keep.changed, []);
    assert.equal(keep.manifest._about, 'x');
    const r = L.refreshManifest(old, [{ route: '/new', html: neu }, { route: '/about/', html: changed }], '2026-12-10');
    assert.deepEqual(r.changed, ['/about/', '/new']);
    assert.equal(r.manifest.pages['/about/'].lastmod, '2026-12-10');
    assert.equal(r.manifest.pages['/about/'].hash, L.contentHash(changed));
    assert.ok(!('/gone' in r.manifest.pages));
    assert.throws(() => L.refreshManifest(old, [{ route: '/new', html: neu }], undefined), /pass the date/);
  });

  test('manifest problems: bad dates, future dates, dates before the site, bad hashes, .html routes', () => {
    const bad = { pages: {
      '/a': { lastmod: '2026-13', hash: '0123456789abcdef' },
      '/b': { lastmod: '2027-01-01', hash: '0123456789abcdef' },
      '/c': { lastmod: '2025-01-01', hash: '0123456789abcdef' },
      '/d': { lastmod: '2026-05-01', hash: 'xyz' },
      '/e.html': { lastmod: '2026-05-01', hash: '0123456789abcdef' },
      '/f': { lastmod: '2026-05-01', hash: '0123456789abcdef', when: 'now' },
    } };
    const p = L.manifestProblems(bad, '2026-12-09');
    for (const r of ['/a', '/b', '/c', '/d', '/e.html', '/f']) assert.ok(p.some((x) => x.startsWith(r + ':')), `${r}: ${p.join(' | ')}`);
    assert.deepEqual(L.manifestProblems({ pages: { '/ok': { lastmod: '2026-05-01', hash: '0123456789abcdef' } } }, '2026-12-09'), []);
  });
});

describe('sitemap', () => {
  function fixture(files) {
    const build = fs.mkdtempSync(path.join(os.tmpdir(), 'lastmod-test-'));
    for (const [rel, html] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(build, rel)), { recursive: true });
      fs.writeFileSync(path.join(build, rel), html);
    }
    return build;
  }

  test('dates come from the page or from a matching record; a changed page has none', () => {
    const team = page('/about/team', '<p>Our team</p>');
    const claims = page('/about/claims', '<p>Claims help, edited</p>');
    const build = fixture({ 'index.html': page('/', '<p>Home</p>'), 'about/team.html': team, 'about/claims.html': claims });
    const manifest = { pages: {
      '/about/team': { lastmod: '2026-11-15', hash: L.contentHash(team) },
      '/about/claims': { lastmod: '2026-11-15', hash: L.contentHash(page('/about/claims', '<p>Claims help</p>')) },
    } };
    try {
      generateSitemap(build, { manifest });
      const xml = fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8');
      const dated = Object.fromEntries([...xml.matchAll(/<loc>([^<]+)<\/loc>\n    <lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1].slice(O.length), m[2]]));
      assert.deepEqual(dated, { '/about/team': '2026-11-15' });
    } finally {
      fs.rmSync(build, { recursive: true, force: true });
    }
  });

  test('a page whose words changed since its record: no lastmod, a warning, and the build goes on', (t) => {
    const claims = page('/about/claims', '<p>Claims help, edited on main by an admin push</p>');
    const team = page('/about/team', '<p>Our team</p>');
    const build = fixture({ 'index.html': page('/', '<p>Home</p>'), 'about/claims.html': claims, 'about/team.html': team });
    const manifest = { pages: {
      '/about/claims': { lastmod: '2026-11-15', hash: L.contentHash(page('/about/claims', '<p>Claims help</p>')) },
      '/about/team': { lastmod: '2026-10-03', hash: L.contentHash(team) },
    } };
    const warned = [];
    t.mock.method(console, 'warn', (msg) => { warned.push(String(msg)); });
    t.mock.method(console, 'log', () => {});
    try {
      const entries = generateSitemap(build, { manifest });
      const dates = sitemapDates(fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8'));
      assert.equal(dates.get('/about/claims'), null, 'no lastmod for the changed page');
      assert.equal(dates.get('/about/team'), '2026-10-03', 'a matching record keeps its date');
      assert.deepEqual(entries.filter((e) => e.staleRecord).map((e) => e.route), ['/about/claims']);
      assert.equal(warned.length, 1);
      assert.match(warned[0], /lastmod omitted for 1 page\(s\)[\s\S]*\/about\/claims/);
    } finally {
      fs.rmSync(build, { recursive: true, force: true });
    }
  });

  test('the build never dates a page with its own clock', () => {
    const code = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const src = code('scripts/builders/sitemap.js') + code('scripts/lib/page-lastmod.js');
    assert.doesNotMatch(src, /new Date\(|Date\.now\(|statSync|mtime|git log|execSync/);
  });
});

describe('data/lastmod.json and the build', () => {
  const manifest = L.loadManifest();

  test('the committed file is well formed', () => {
    assert.ok(Object.keys(manifest.pages).length >= 100, 'the first dates cover the pages that state none');
    assert.deepEqual(L.manifestProblems(manifest, new Date().toISOString().slice(0, 10)), []);
    const keys = Object.keys(manifest.pages);
    assert.deepEqual(keys, [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), 'routes in code-unit order (stable diffs)');
  });

  test('every lastmod in the built sitemap is the page\'s own date or its current record', () => {
    const xml = fs.readFileSync(path.join(BUILD, 'sitemap.xml'), 'utf8');
    const entries = sitemapEntries(BUILD, { manifest });
    const byLoc = new Map(entries.map((e) => [e.loc, e]));
    let fromManifest = 0;
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>\n    <lastmod>([^<]+)<\/lastmod>/g)) {
      const e = byLoc.get(m[1]);
      assert.ok(e, m[1]);
      assert.equal(e.lastmod, m[2]);
      if (e.lastmodSource === 'manifest') {
        fromManifest++;
        assert.equal(manifest.pages[e.route].lastmod, m[2], e.route);
      } else assert.equal(e.lastmodSource, 'page', e.route);
    }
    assert.ok(fromManifest > 0, 'the manifest dates some pages');
  });

  test('scripts/lastmod-manifest.js covers exactly the sitemap pages that state no date', () => {
    const { manifestPages } = require('../scripts/lastmod-manifest');
    const routes = manifestPages(BUILD).map((p) => p.route);
    const own = sitemapEntries(BUILD, { manifest: { pages: {} } }).filter((e) => e.lastmod).map((e) => e.route);
    assert.ok(routes.includes('/') && routes.includes('/insurance/louisville-ky'));
    // Owensboro and Mt. Washington show an "Updated" date (AEO-08), so they date themselves.
    assert.ok(!routes.includes('/insurance/owensboro-ky') && !routes.includes('/insurance/mt-washington-ky'));
    assert.ok(!routes.includes('/blog/'), '/blog/ dates itself from its newest post');
    for (const r of own) assert.ok(!routes.includes(r), r);
  });

  // No gate: a page whose words changed since data/lastmod.json recorded them
  // (a SAGE, Hive or admin push to main) never fails the build or this suite.
  // It loses its lastmod until someone records the day the change shipped.
  test('a page whose record is stale or missing has no lastmod in the built sitemap (and fails nothing)', () => {
    const { manifestPages } = require('../scripts/lastmod-manifest');
    const dates = sitemapDates(fs.readFileSync(path.join(BUILD, 'sitemap.xml'), 'utf8'));
    const pages = manifestPages(BUILD);
    assert.ok(pages.length > 100);
    for (const p of pages) {
      assert.ok(dates.has(p.route), p.route);
      assert.equal(dates.get(p.route), L.recordedLastmod(manifest, p.route, p.html), p.route);
    }
  });

  test('pages that state no date get none from anywhere but a matching record', () => {
    for (const e of sitemapEntries(BUILD, { manifest: { pages: {} } })) {
      assert.ok(e.lastmod === null || e.lastmodSource === 'page', `${e.route}: ${e.lastmod}`);
    }
  });
});
