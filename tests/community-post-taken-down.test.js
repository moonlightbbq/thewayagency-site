/**
 * /blog/community-involvement-2026 is taken down until it is rewritten (owner
 * decision, 2026-12-28): it was declined on 2026-08-29, published on 2026-09-09
 * anyway, and claims community work nobody confirmed. These checks fail if the
 * old post is built, listed or linked again, or if a scheduled job could put it
 * back. They need the whole build that `npm test` makes first.
 *
 * When the rewritten post is approved and scheduled, delete this file together
 * with its two 302 rules in _redirects.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { parseRedirects, sourceRegExp } = require('../scripts/lib/url-hygiene');
const { evaluateInvariants } = require('../scripts/lib/content-queue');

const ROOT = path.join(__dirname, '..');
const SLUG = 'community-involvement-2026';
const TITLE = 'Community Involvement in 2026';
const HELD_TEXT = path.join(ROOT, 'docs', 'held-posts', `${SLUG}.md`);
const json = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name), 'utf8'));

/** Every file under dir, as build-relative paths. */
function files(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const p = path.posix.join(rel, e.name);
    return e.isDirectory() ? files(dir, p) : [p];
  });
}

test('the built site has no page for the post, and no page, feed, sitemap, llms or search file names it', () => {
  const build = path.join(ROOT, 'build');
  const built = files(build);
  for (const must of ['blog/index.html', 'blog/feed.xml', 'sitemap.xml', 'llms.txt', 'llms-full.txt', '404-suggestions.json', '_redirects']) {
    assert.ok(built.includes(must), `${must} is not built: npm test builds build/ first`);
  }
  assert.deepEqual(built.filter((f) => f.includes(SLUG)), [], 'a file is built for the post');
  const naming = built.filter((f) => {
    if (f === '_redirects') return false;
    const text = fs.readFileSync(path.join(build, f), 'latin1');
    return text.includes(SLUG) || text.includes(TITLE);
  });
  assert.deepEqual(naming, [], 'built files that still name or link the post');
});

test('both forms of its URL go to the community page in one temporary hop', () => {
  const rules = parseRedirects(fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8'));
  const match = (p) => rules.find((r) => sourceRegExp(r.source).test(p)); // the top-most rule wins
  for (const url of [`/blog/${SLUG}`, `/blog/${SLUG}.html`]) {
    const r = match(url);
    assert.ok(r, `${url} has no rule`);
    assert.equal(r.destination, '/about/community', url);
    assert.equal(r.status, 302, url);
  }
  assert.equal(match('/about/community'), undefined, 'the destination is redirected again');
  assert.ok(fs.existsSync(path.join(ROOT, 'src', 'pages', 'about', 'community.html')));
});

test('no scheduled job can put it back: no source file, calendar entry or slot, and its topic is on hold', () => {
  assert.ok(fs.existsSync(HELD_TEXT), 'the text is kept for the rewrite');
  for (const f of [`src/blog/${SLUG}.md`, `src/pages/blog/${SLUG}.html`]) {
    assert.equal(fs.existsSync(path.join(ROOT, f)), false, `${f} is back: the build would render it`);
  }
  const cal = json('content-calendar.json');
  // Any entry, but above all one dated 2026-09-09: that exact slug and date is
  // still in calendar-status.js ADVISORY_GRANDFATHERED, which publishes without
  // a licensed approval. With no entry the exception applies to nothing.
  const entries = Object.values(cal).filter(Array.isArray).flat().filter((e) => e && (e.slug === SLUG || e.locked_slug === SLUG));
  assert.deepEqual(entries, [], 'the post is on the calendar again');
  // On hold, not absent: SAGE's topic research skips a slug or keyword the backlog holds.
  assert.deepEqual(json('content-backlog.json').candidates.filter((c) => c.slug === SLUG).map((c) => c.status), ['on-hold']);
});

test('the publish workflow\'s queue check reports nothing about it', () => {
  const { violations } = evaluateInvariants(json('content-calendar.json'), json('content-backlog.json'), new Date().toISOString().slice(0, 10));
  assert.deepEqual(violations.filter((v) => v.message.includes(SLUG) || v.message.includes('2026-09-09')), []);
});
