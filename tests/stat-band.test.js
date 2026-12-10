/**
 * DES-02, BEN-03 (site review 2026-12-08): the About stat band printed
 * "3 States Licensed" and "5.0 Google Rating" while data/entity.json licensed
 * four states and the footer badge on the same page said 4.9 from 34 reviews.
 *
 * Why the build let it through: the licensed-states guard only read LISTS of
 * state names or codes ("Kentucky, Indiana, Ohio and Tennessee"); a numeral
 * next to the word "States" is not a list, so no rule (and no exception rule)
 * ever looked at it. The review-badge check in validate-build.js only matched
 * "<rating> on Google" inside one run of HTML, and "5.0</p><p>Google Rating"
 * is neither.
 *
 * Now: the band is rendered from data (scripts/lib/stat-band.js); the
 * licensed-states guard also checks every COUNT of states against
 * entity.json; and ratingTextProblems() reads visible text, so a figure and
 * its label in separate elements are compared with the data.
 *
 *   node --test tests/stat-band.test.js
 */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { statBandFacts, renderStatBand, renderStatBandMarkers } = require('../scripts/lib/stat-band');
const guard = require('../scripts/lib/licensed-states-guard');
const { googleRating, ratingTextProblems } = require('../scripts/lib/review-badge');
const { licensedStates } = require('../scripts/lib/licensed-states');

const FOUR = ['KY', 'IN', 'OH', 'TN'];
const THREE = ['KY', 'IN', 'TN'];
const G = { rating: '4.9', count: 34, listingUrl: 'https://g.page/r/example', reviewUrl: null };

// The band exactly as origin/main 909f295 shipped it.
const OLD_BAND = `<div class="grid grid--2" style="text-align:center;gap:var(--space-xl);">
          <div>
            <p style="font-size:clamp(2rem,5vw,3rem);font-weight:700;color:var(--navy);margin-bottom:4px;line-height:1;">3</p>
            <p style="font-size:var(--text-sm);color:var(--slate);font-weight:500;">States Licensed</p>
          </div>
          <div>
            <p style="font-size:clamp(2rem,5vw,3rem);font-weight:700;color:var(--navy);margin-bottom:4px;line-height:1;">5.0</p>
            <p style="font-size:var(--text-sm);color:var(--slate);font-weight:500;">Google Rating</p>
          </div>
        </div>`;

describe('the stat band renders from data', () => {
  test('the state count and codes come from the licensed states; the Google figures from googleRating()', () => {
    assert.deepEqual(statBandFacts({ states: FOUR, reviews: G }).map((f) => [f.value, f.label]), [
      ['4', 'States licensed'], ['4.9', 'Rating on Google'], ['34', 'Google reviews'],
    ]);
    assert.deepEqual(statBandFacts({ states: THREE, reviews: G })[0].value, '3');
    assert.match(renderStatBand({ states: FOUR, reviews: G }), /KY, IN, OH &amp; TN/);
    assert.match(renderStatBand({ states: FOUR, reviews: G }), /href="https:\/\/g\.page\/r\/example"/);
  });
  test('no usable rating: the Google figures drop out, no fallback number', () => {
    const html = renderStatBand({ states: FOUR, reviews: null });
    assert.equal(statBandFacts({ states: FOUR, reviews: null }).length, 1);
    assert.doesNotMatch(html, /Google|\d\.\d/);
    assert.match(html, /--stat-cols:1/);
  });
  test('no licensed states or an unknown state throws', () => {
    assert.throws(() => statBandFacts({ states: [], reviews: G }));
    assert.throws(() => statBandFacts({ states: ['KY', 'ZZ'], reviews: G }));
    assert.throws(() => statBandFacts({ states: ['KY', 'toString'], reviews: G }));
  });
  test('any USPS state code renders, so a licence decision cannot break the build', () => {
    const f = statBandFacts({ states: ['KY', 'IN', 'OH', 'TN', 'GA'], reviews: null });
    assert.deepEqual([f[0].value, f[0].note], ['5', 'KY, IN, OH, TN &amp; GA']);
  });
  test('markers: filled, and a nested or unpaired marker fails the build', () => {
    const out = renderStatBandMarkers('<main><!--render:stat-band--><!--/render:stat-band--></main>', { states: FOUR, reviews: G });
    assert.doesNotMatch(out, /render:stat-band/);
    assert.match(out, /class="stat-band"/);
    assert.throws(() => renderStatBandMarkers('<!--render:stat-band-->', { states: FOUR, reviews: G }), /unpaired/);
    assert.throws(() => renderStatBandMarkers('<!--render:stat-band--><!--render:stat-band--><!--/render:stat-band-->', { states: FOUR, reviews: G }), /nested|unpaired/);
    assert.equal(renderStatBandMarkers('<p>no marker</p>', {}), '<p>no marker</p>');
  });
  test('the About page source types no count or rating: it carries the marker', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'about', 'index.html'), 'utf8');
    assert.match(src, /<!--render:stat-band--><!--\/render:stat-band-->/);
    assert.doesNotMatch(src, /States Licensed|Google Rating|>\s*5\.0\s*</i);
    assert.doesNotMatch(src, /tri-state/i);
  });
});

describe('the licensed-states guard checks counts of states (the hole that let "3 States Licensed" ship)', () => {
  const run = (html, licensed, rel = 'about/index.html', countAllow = []) => guard.licensedStateProblems(html, rel, licensed, [], countAllow).problems;

  test('MUST-FAIL: the old band, a figure and its label in separate elements', () => {
    const p = run(OLD_BAND, FOUR);
    assert.equal(p.length, 1);
    assert.match(p[0], /"3 States" counts 3 states, but data\/entity\.json licenses 4/);
  });
  test('MUST-FAIL: word counts and eyebrows that disagree with the data', () => {
    assert.equal(run('<p>We serve clients across all three states.</p>', FOUR).length, 1);
    assert.equal(run('<p class="hero__eyebrow">Four States. Dozens of Communities.</p>', THREE, 'about/locations.html').length, 1);
    assert.equal(run('{"text":"Licensed in 5 states"}', FOUR, 'llms-full.txt').length, 1);
  });
  test('a count that matches the data passes, and the band as rendered passes', () => {
    assert.deepEqual(run('<p>We serve clients across all four states.</p>', FOUR), []);
    assert.deepEqual(run(renderStatBand({ states: FOUR, reviews: G }), FOUR), []);
    assert.deepEqual(run(renderStatBand({ states: THREE, reviews: G }), THREE), []);
  });
  test('comments and scripts are not copy; JSON-LD is', () => {
    assert.deepEqual(run('<!-- the full 50-state list --><script>// just the 50 states</script>', FOUR, 'intake/index.html'), []);
    assert.equal(run('<script type="application/ld+json">{"text":"licensed in three states"}</script>', FOUR).length, 1);
    assert.deepEqual(run('const n = "3 states";', FOUR, 'src/js/app.js'), []);
  });
  test('blog text: only a licensing or service sentence is checked', () => {
    assert.deepEqual(run('<p>Workers comp is required in all 50 states.</p>', FOUR, 'blog/a-post.html'), []);
    assert.deepEqual(run('<p>Kentucky was one of only four states in the top 10.</p>', THREE, 'blog/a-post.html'), []);
    assert.equal(run('<p>We are licensed in three states.</p>', FOUR, 'blog/a-post.html').length, 1);
  });
  test('an exception passes only by an explicit rule naming the file and the count', () => {
    const allow = [{ file: 'blog/a-post.html', count: 3, reason: 'published post text, kept for the test' }];
    assert.deepEqual(run('<p>We serve families across all three states.</p>', FOUR, 'blog/a-post.html', allow), []);
    assert.equal(run('<p>We serve families across all three states.</p>', FOUR, 'blog/other.html', allow).length, 1);
    assert.equal(run('<p>We serve families across all two states.</p>', FOUR, 'blog/a-post.html', allow).length, 1);
    for (const r of guard.COUNT_ALLOW) {
      assert.match(r.file, /^blog\/[a-z0-9-]+\.html$/, r.file);
      assert.ok(Number.isInteger(r.count) && r.reason.length > 15, r.file);
    }
  });
});

describe('rating text agrees with the data', () => {
  test('MUST-FAIL: the old band\'s "5.0 Google Rating" beside a 4.9 rating', () => {
    const p = ratingTextProblems(OLD_BAND, 'about/index.html', G);
    assert.equal(p.length, 1);
    assert.match(p[0], /"5\.0 Google Rating" but the data says 4\.9/);
  });
  test('MUST-FAIL: a review count that is not the data\'s, or a "+" count', () => {
    assert.equal(ratingTextProblems('<p>31</p><p>Google reviews</p>', 'x.html', G).length, 1);
    assert.equal(ratingTextProblems('<p>30+ reviews on Google</p>', 'x.html', G).length, 1);
  });
  test('MUST-FAIL: any rating text when there is no current rating', () => {
    assert.equal(ratingTextProblems(renderStatBand({ states: FOUR, reviews: G }), 'x.html', null).length, 2);
  });
  test('the band and the badge as rendered pass', () => {
    assert.deepEqual(ratingTextProblems(renderStatBand({ states: FOUR, reviews: G }), 'about/index.html', G), []);
    assert.deepEqual(ratingTextProblems('<strong>4.9 on Google</strong> <span>&middot; 34 reviews</span>', 'x.html', G), []);
  });
  test('scripts/build.js runs the rating guard over BUILD and throws on a problem', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'build.js'), 'utf8');
    assert.match(src, /ratingTextProblems\(fs\.readFileSync\(p, 'utf8'\), [^\n]*, _reviews\)/);
    assert.match(src, /throw new Error\(`Google rating text guard failed/);
    assert.match(src, /licensedStates: require\('\.\/lib\/licensed-states'\)\.licensedStates\(\)/);
  });
});

describe('the built About page (npm test builds build/ first)', () => {
  const build = path.join(ROOT, 'build');
  test('the band shows the data\'s figures, and every count exception rule is still used', () => {
    const html = fs.readFileSync(path.join(build, 'about', 'index.html'), 'utf8');
    const agency = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'locations.json'), 'utf8')).agency;
    const g = googleRating(agency);
    const values = [...html.matchAll(/<p class="stat-band__value">([^<]+)<\/p>/g)].map((m) => m[1]);
    assert.deepEqual(values, g ? [String(licensedStates().length), g.rating, String(g.count)] : [String(licensedStates().length)]);
    assert.doesNotMatch(html, /render:stat-band/);
    const r = guard.licensedStateProblemsInTree(build, licensedStates());
    const unused = guard.COUNT_ALLOW.filter((a) => !r.usedCountRules.includes(a)).map((a) => `${a.file} ${a.count}`);
    assert.deepEqual(unused, [], 'a stale count exception rule');
  });
});
