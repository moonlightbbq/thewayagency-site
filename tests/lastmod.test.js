/**
 * Sitemap lastmod from data/lastmod.json (SEO-13; scripts/lib/page-lastmod.js):
 * a page that states no date of its own gets the recorded date of its last
 * content change, only while its content still hashes to the recorded value.
 * Never the build time, never a date for a page that changed since.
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
    assert.ok(routes.includes('/') && routes.includes('/insurance/owensboro-ky') && routes.includes('/insurance/mt-washington-ky'));
    assert.ok(!routes.includes('/blog/'), '/blog/ dates itself from its newest post');
    for (const r of own) assert.ok(!routes.includes(r), r);
  });

  test('pages that state no date get none from anywhere but a matching record', () => {
    for (const e of sitemapEntries(BUILD, { manifest: { pages: {} } })) {
      assert.ok(e.lastmod === null || e.lastmodSource === 'page', `${e.route}: ${e.lastmod}`);
    }
  });
});
