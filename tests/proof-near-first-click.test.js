/**
 * BEN-04, DES-13, DES-12, A11Y-13 (site review 2026-12): proof near the first
 * click, the home page's review row and card shells, and the About comparison
 * table.
 *
 * - The proof strip shows the Google rating only from googleRating() data (never
 *   stale, never the review form), "Independent agency" with the carriers link,
 *   and a call link paired with a text link on the agency's number. Hubs keep
 *   the rating out until the owner approves the hub rating line (D5). It sits
 *   under the hero on home, personal, commercial and life product pages and
 *   hubs (never health); on phones it is a short list and leaves call/text to
 *   the sticky bar, except on hubs, where that item names the hours.
 * - The home review cards come from data/testimonials.json by fixed rules:
 *   no blocked id, no savings, price or health talk, newest first, three at most.
 *   No tag is needed, so a newly synced review can lead the row; the blocklist
 *   keeps one off. The LOB card overlays keep 80% white text at 4.5:1.
 * - The About table has a caption, a corner <td>, row headers and a focusable
 *   scroll region, and lays out as one card per row on phones.
 *
 * The fixtures are invented (no real reviewer). The built-site checks read the
 * build/ that `npm test` makes first (tests/helpers/build-for-tests.js).
 */
'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const proof = require('../scripts/lib/proof');
const { googleRating } = require('../scripts/lib/review-badge');
const { findUnpairedTelLinks } = require('../scripts/lib/contact-pairing');
const { HUB_RATING_LINE_APPROVED } = require('../scripts/builders/hub-proof');

const LISTING = 'https://g.page/r/listing-id';
const NOW = new Date('2026-12-09T12:00:00Z');
const FRESH = {
  google_rating: '4.8', google_review_count: '27', google_reviews_last_updated: '2026-12-01T10:00:00Z',
  google_maps_url: LISTING, google_review_url: `${LISTING}/review`,
};
const PHONE = '(502) 413-5335';
const readData = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const readBuild = (rel) => {
  const f = path.join(BUILD, rel);
  assert.ok(fs.existsSync(f), `${rel}: npm test builds build/ first (tests/helpers/build-for-tests.js)`);
  return fs.readFileSync(f, 'utf8');
};
const stripOf = (html) => (html.match(/<div class="proof-strip(?: [^"]*)?">[\s\S]*?<\/ul>\s*<\/div>/) || [])[0] || '';
const CSS = () => fs.readFileSync(path.join(ROOT, 'src', 'css', 'components.css'), 'utf8');
// The body of the first `@media(max-width:<px>px){...}` block that holds `needle`.
const mediaBlock = (css, px, needle) => {
  const re = new RegExp(`@media\\(max-width:${px}px\\)\\{`, 'g');
  let m;
  while ((m = re.exec(css))) {
    let depth = 1; let i = re.lastIndex;
    for (; i < css.length && depth; i++) { if (css[i] === '{') depth++; else if (css[i] === '}') depth--; }
    const body = css.slice(re.lastIndex, i - 1);
    if (body.includes(needle)) return body;
  }
  return '';
};
const text = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/\s+/g, ' ').trim();

describe('renderProofStrip', () => {
  test('shows the rating from data, linked to the listing, with independence and a paired call/text', () => {
    const html = proof.renderProofStrip({ reviews: googleRating(FRESH, NOW), phone: PHONE });
    const a = html.match(/<a class="review-badge__listing" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    assert.ok(a, 'a rating link');
    assert.equal(a[1], LISTING, 'the listing, never the review form');
    assert.match(text(a[2]), /^4\.8 on Google (?:&#9733;){5} 27 reviews$/);
    assert.match(html, /<a href="\/carriers\/">Companies we quote<\/a>/);
    assert.match(html, /<a href="tel:\+15024135335">\(502\) 413-5335<\/a>/);
    assert.match(html, /<a href="sms:\+15024135335">Text us<\/a>/);
    assert.deepEqual(findUnpairedTelLinks(html), []);
    assert.match(text(html), /Independent agency/);
  });

  test('no rating when the data is stale, has no listing, or is not googleRating() output', () => {
    const stale = googleRating({ ...FRESH, google_reviews_last_updated: '2026-10-01T00:00:00Z' }, NOW);
    assert.equal(stale, null);
    for (const reviews of [stale, null, { rating: '5.0', count: '31' }, { count: 1 }, { rating: '4.9', count: '20+', listingUrl: LISTING }]) {
      const html = proof.renderProofStrip({ reviews, phone: PHONE });
      assert.doesNotMatch(html, /on Google|reviews|review-badge|&#9733;/, JSON.stringify(reviews));
      assert.match(html, /Independent agency/);
    }
  });

  test('a hub leads with its state, keeps the rating out until D5, and names its hours', () => {
    const html = proof.renderProofStrip({ reviews: googleRating(FRESH, NOW), phone: PHONE, rating: false, licensedIn: 'Kentucky', talkTitle: 'Call or text Mon–Fri, 9–5 ET' });
    assert.doesNotMatch(html, /on Google|reviews/);
    const items = text(html).split(/(?=Licensed in|Independent agency|Call or text)/).map((s) => s.trim());
    assert.deepEqual(items.map((s) => s.split(' ').slice(0, 2).join(' ')), ['Licensed in', 'Independent agency', 'Call or']);
    assert.match(html, /Call or text Mon–Fri, 9–5 ET/);
  });

  test('the call/text item is marked so phones can drop it, unless the strip keeps it (hubs: the hours)', () => {
    const plain = proof.renderProofStrip({ reviews: null, phone: PHONE });
    assert.match(plain, /^<div class="proof-strip">/);
    const talk = plain.match(/<li class="proof-strip__item proof-strip__item--talk">[\s\S]*?<\/li>/);
    assert.ok(talk, 'the call/text item carries the talk modifier');
    assert.match(talk[0], /href="tel:\+15024135335"/);
    assert.match(talk[0], /href="sms:\+15024135335"/, 'tel and sms sit in the same item, so they hide and show together');
    assert.equal((plain.match(/proof-strip__item--talk/g) || []).length, 1, 'only the call/text item');
    const hub = proof.renderProofStrip({ reviews: null, phone: PHONE, talkOnPhones: true, talkTitle: 'Call or text Mon–Fri, 9–5 ET' });
    assert.match(hub, /^<div class="proof-strip proof-strip--talk-on-phones">/);
  });

  test('a phone that is not a US number fails loudly', () => {
    assert.throws(() => proof.renderProofStrip({ reviews: null, phone: '' }), /office phone/);
    assert.throws(() => proof.renderProofStrip({ reviews: null, phone: '413-5335' }), /office phone/);
  });

  test('data is encoded', () => {
    const html = proof.renderProofStrip({ reviews: null, phone: PHONE, licensedIn: '<b>X</b>', talkTitle: '"><i>' });
    assert.doesNotMatch(html, /<b>|<i>/);
  });
});

describe('pickRecentReviews', () => {
  const T = (id, date, txt, extra = {}) => ({ id, name: `Reviewer ${id}`, rating: 5, source: 'google', date, text: txt, ...extra });
  const OK = 'Kind, quick and clear the whole way through, and we always knew what came next.';
  const data = { testimonials: [
    T('a', '2026-01-02', OK),
    T('b', '2026-06-01', OK),
    T('c', '2026-11-20', OK),
    T('d', '2026-12-01', OK),
    T('blocked', '2026-12-08', OK),
    T('saved', '2026-12-07', 'They saved us a lot on our home and auto, and answered every question.'),
    T('dollars', '2026-12-07', 'Great team that cut our bill by $400 a year without losing any coverage.'),
    T('rates', '2026-12-07', 'Nice people, quick responses and good rates. They answer every question.'),
    T('health', '2026-12-07', 'They walked my mother through her Medicare choices with real patience.'),
    T('translated', '2026-12-07', '(Translated by Google) Very good service and thank you for the help.'),
    T('undated', '', OK),
    T('short', '2026-12-07', 'Great!'),
    T('long', '2026-12-07', OK.repeat(5)),
    T('low', '2026-12-07', OK, { rating: 3 }),
    T('yelp', '2026-12-07', OK, { source: 'yelp' }),
  ] };

  const ALL = data.testimonials.map((t) => t.id);

  test('a newly synced review never leads the row until a person opts it in (integration round)', () => {
    // update-reviews.js appends entries with product_lines [] and no agent. The home row shows only
    // ids in testimonials-blocklist.json `home_approved`: no list, no card (fails closed).
    const synced = T('new-sync', '2026-12-09', OK, { product_lines: [], products: [], agent: '' });
    const withNew = { testimonials: [...data.testimonials, synced] };
    assert.deepEqual(proof.pickRecentReviews(withNew, ['blocked'], 3, ALL).map((t) => t.id), ['d', 'c', 'b'], 'not approved: left out');
    assert.deepEqual(proof.pickRecentReviews(withNew, ['blocked']).map((t) => t.id), [], 'no approved list: nothing');
    assert.deepEqual(proof.pickRecentReviews(withNew, ['blocked'], 3, [...ALL, 'new-sync']).map((t) => t.id), ['new-sync', 'd', 'c']);
    assert.deepEqual(proof.pickRecentReviews(withNew, ['blocked', 'new-sync'], 3, [...ALL, 'new-sync']).map((t) => t.id), ['d', 'c', 'b'], 'blocked beats approved');
    const header = fs.readFileSync(path.join(ROOT, 'scripts', 'update-reviews.js'), 'utf8').split('*/')[0].replace(/\s*\*\s*/g, ' ');
    assert.doesNotMatch(header, /needs no tag/, 'the auto-publish contract is gone');
    assert.match(header, /`home_approved`/);
    assert.match(header, /shows nowhere until someone reads it/);
  });

  test('newest first, three at most, only entries that pass every rule', () => {
    assert.deepEqual(proof.pickRecentReviews(data, ['blocked'], 3, ALL).map((t) => t.id), ['d', 'c', 'b']);
    assert.deepEqual(proof.pickRecentReviews(data, ['blocked'], 10, ALL).map((t) => t.id), ['d', 'c', 'b', 'a']);
  });

  test('each excluded entry has its reason', () => {
    const blocked = new Set(['blocked']);
    const why = Object.fromEntries(data.testimonials.map((t) => [t.id, proof.homeReviewProblem(t, blocked, new Set(ALL))]));
    assert.equal(proof.homeReviewProblem(data.testimonials[0], blocked, new Set()), 'not approved for the home page');
    assert.equal(proof.homeReviewProblem(data.testimonials[0], blocked), 'not approved for the home page');
    assert.deepEqual(why, {
      a: null, b: null, c: null, d: null, blocked: 'blocked', saved: 'excluded wording', dollars: 'excluded wording',
      rates: 'excluded wording', health: 'excluded wording', translated: 'excluded wording', undated: 'no date',
      short: 'length', long: 'length', low: 'rated below 4', yelp: 'not a Google review',
    });
  });

  test('the live data: only approved, none blocked, none with savings or health talk, all dated Google reviews', () => {
    const list = readData('testimonials-blocklist.json');
    const blocked = list.blocked || [];
    const picked = proof.pickRecentReviews(readData('testimonials.json'), blocked, 3, list.home_approved);
    assert.ok(picked.length >= 1 && picked.length <= 3);
    for (const t of picked) {
      assert.ok(!blocked.includes(t.id), t.id);
      assert.ok(list.home_approved.includes(t.id), t.id);
      assert.equal(t.source, 'google');
      assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/);
      for (const re of proof.EXCLUDE_TEXT) assert.doesNotMatch(t.text, re, t.id);
    }
  });

  test('cards print the stored text encoded, the star count as text, and the month Google published it', () => {
    const card = proof.renderReviewCard(T('x', '2026-11-20', 'Don&#39;t <b>bold</b> me', { published_at: '2026-11-20' }));
    assert.match(card, /Don&#39;t &lt;b&gt;bold&lt;\/b&gt; me/);
    assert.match(card, /role="img" aria-label="5 out of 5 stars"/);
    assert.match(card, /Google review &middot; November 2026/);
    const handDated = proof.renderReviewCard(T('y', '2024-06-15', OK));
    assert.match(handDated, /<p class="testimonial-card__source">Google review<\/p>/, 'a hand-entered date is never printed');
    assert.equal(proof.monthYear('2026-13-01'), '');
    assert.equal(proof.renderReviewGrid([]), '');
    assert.match(proof.renderReviewGrid([T('x', '2026-11-20', OK), T('y', '2026-11-21', OK)]), /class="testimonial-grid" data-count="2"/);
  });
});

describe('renderProofMarkers', () => {
  const data = { reviews: googleRating(FRESH, NOW), office: { phone: PHONE }, testimonials: { testimonials: [] }, blocked: [] };
  test('fills both markers and leaves no marker behind', () => {
    const out = proof.renderProofMarkers('<main><!--render:proof:strip--><!--/render:proof:strip--><!--render:proof:reviews--><!--/render:proof:reviews--></main>', data);
    assert.match(out, /class="proof-strip"/);
    assert.doesNotMatch(out, /render:proof/);
  });
  test('a typo, a mismatched or unpaired marker, or missing data fails the build', () => {
    assert.throws(() => proof.renderProofMarkers('<!--render:proof:strips--><!--/render:proof:strips-->', data), /unknown kind/);
    assert.throws(() => proof.renderProofMarkers('<!--render:proof:strip--><!--/render:proof:reviews-->', data), /opens "strip" but closes "reviews"/);
    assert.throws(() => proof.renderProofMarkers('<!--render:proof:strip-->', data), /unpaired/);
    assert.throws(() => proof.renderProofMarkers('<!--render:proof:strip--><!--/render:proof:strip-->', { reviews: null }), /no office phone/);
    assert.throws(() => proof.renderProofMarkers('<!--render:proof:reviews--><!--/render:proof:reviews-->', { office: { phone: PHONE } }), /no testimonials/);
  });
});

describe('the built site', () => {
  const rating = googleRating(readData('locations.json').agency);

  test('home: the proof strip sits right under the hero, before the carrier list', () => {
    const html = readBuild('index.html');
    const heroEnd = html.indexOf('</section>', html.indexOf('<section class="hero'));
    const strip = html.indexOf('<div class="proof-strip">');
    assert.ok(strip > heroEnd && strip < html.indexOf('<section class="carriers"'), 'strip between the hero and the carriers');
    const s = stripOf(html);
    if (rating) {
      assert.match(s, new RegExp(`href="${rating.listingUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
      assert.match(text(s), new RegExp(`${rating.rating.replace('.', '\\.')} on Google .* ${rating.count} reviews`));
    } else {
      assert.doesNotMatch(s, /on Google/);
    }
    assert.deepEqual(findUnpairedTelLinks(s), []);
    assert.doesNotMatch(html, /render:proof|class="trust-bar"/);
  });

  test('home: the review row holds the picked reviews, no stray link under the cards, no hand-typed card', () => {
    const html = readBuild('index.html');
    const list = readData('testimonials-blocklist.json');
    const picked = proof.pickRecentReviews(readData('testimonials.json'), list.blocked, 3, list.home_approved);
    assert.equal((html.match(/class="testimonial-card"/g) || []).length, picked.length);
    assert.match(html, new RegExp(`class="testimonial-grid" data-count="${picked.length}"`));
    assert.doesNotMatch(html, /max-width:420px;margin:0 auto;/, 'the old single-card grid');
    assert.doesNotMatch(html, /<p[^>]*><a href="\/health\/">Health insurance options<\/a><\/p>/, 'the stray link under the cards');
    const life = html.match(/<div class="lob-card lob-card--life">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
    assert.ok(life, 'the Life & Health card');
    assert.match(life[0], /href="\/life\/"/);
    assert.match(life[0], /href="\/health\/"/);
    const src = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'index.html'), 'utf8');
    assert.doesNotMatch(src, /testimonial-card__author/, 'review cards come from data, never typed into the page');
  });

  test('product pages: personal, commercial and life carry the strip, health does not', () => {
    const products = readData('products.json');
    assert.ok((products.life || []).length, 'life product pages exist');
    for (const line of ['personal', 'commercial', 'life', 'health']) {
      for (const p of products[line] || []) {
        const html = readBuild(`${line}/${p.slug}.html`);
        const has = html.includes('<div class="proof-strip">');
        assert.equal(has, line !== 'health', `${line}/${p.slug}`);
        if (has) {
          const strip = html.indexOf('<div class="proof-strip">');
          assert.ok(strip > html.indexOf('<main id="main">') && strip < html.indexOf('</main>'), `${line}/${p.slug}: the strip is inside <main>`);
          assert.ok(strip > html.indexOf('</section>', html.indexOf('<section class="hero')), `${line}/${p.slug}: under the hero`);
          assert.doesNotMatch(stripOf(html), /href="(?:tel|sms):|proof-strip__item--talk/, `${line}/${p.slug}: the hero carries call + text, the strip does not repeat them`);
        }
      }
    }
  });

  test('priority hubs: the strip under the hero, with the rating only once D5 is approved', () => {
    for (const slug of ['owensboro-ky', 'mt-washington-ky']) {
      const s = stripOf(readBuild(`insurance/${slug}.html`));
      assert.ok(s, slug);
      assert.match(text(s), /Licensed in Kentucky/);
      assert.match(s, /href="\/carriers\/"/);
      assert.deepEqual(findUnpairedTelLinks(s), []);
      if (!HUB_RATING_LINE_APPROVED) assert.doesNotMatch(s, /on Google|reviews/, `${slug}: rating waits on D5`);
      assert.match(s, /^<div class="proof-strip proof-strip--talk-on-phones">/, `${slug}: the hours stay on phones`);
      assert.match(text(s), /Call or text Mon–Fri, 9–5 ET/, `${slug}: the hours, as text`);
      assert.doesNotMatch(s, /href="(?:tel|sms):/, `${slug}: no second call/text pair under the hero's own buttons`);
    }
  });

  test('CSS: tablets keep the strip in one row; phones get a short list without the call/text item', () => {
    const css = CSS();
    assert.equal(mediaBlock(css, 768, '.proof-strip'), '', 'no 768px rule stacks the strip into a column');
    const tablet = mediaBlock(css, 900, '.proof-strip');
    assert.ok(tablet, 'a tablet rule for the strip');
    assert.doesNotMatch(tablet, /flex-direction:column/, 'tablets keep one row');
    const phone = mediaBlock(css, 640, '.proof-strip');
    assert.ok(phone, 'a phone rule for the strip');
    assert.match(phone, /\.proof-strip__text\{flex-direction:row;flex-wrap:wrap/, 'one line per item');
    assert.match(phone, /\.proof-strip__item--talk\{display:none\}/, 'the sticky bar carries Call and Text on phones');
    assert.match(phone, /\.proof-strip--talk-on-phones \.proof-strip__item--talk\{display:flex\}/, 'hubs keep their hours');
    // The sticky bar that takes over on phones exists at every width the phone rule covers.
    const app = fs.readFileSync(path.join(ROOT, 'src', 'js', 'app.js'), 'utf8');
    // Stacked on the floating batch: the bar is built when isMobileLayout() (width <= FLOAT_MOBILE_MAX).
    assert.match(app, /function initStickyMobileCTA\(\) \{\s*if \(!isMobileLayout\(\)\) return;/);
    assert.match(app, /function isMobileLayout\(\) \{ return window\.innerWidth <= FLOAT_MOBILE_MAX; \}/);
    const gate = app.match(/const FLOAT_MOBILE_MAX = (\d+);/);
    assert.ok(gate && Number(gate[1]) >= 640, 'the sticky Call/Text bar covers phones');
    assert.match(app, /link\('tel:' \+ CONFIG\.phoneRaw[\s\S]{0,200}link\('sms:' \+ CONFIG\.phoneRaw/);
  });

  test('CSS: the LOB cards have no empty photo area and the review row sizes to its cards', () => {
    const css = CSS();
    const lob = css.match(/\.lob-card\{[^}]*\}/)[0];
    assert.doesNotMatch(lob, /min-height:\s*[1-9]/);
    assert.match(css, /\.testimonial-grid\[data-count="1"\]\{[^}]*max-width/);
    assert.match(css, /\.btn-row\{[^}]*gap:12px/);
    assert.match(css, /@media\(max-width:480px\)\{\.btn-row\{flex-direction:column;align-items:stretch[^}]*\}\.btn-row \.btn\{width:100%\}\}/);
  });
});

describe('Home: the LOB cards keep white text readable now that it sits at the top (DES-13)', () => {
  const css = CSS();
  const base = fs.readFileSync(path.join(ROOT, 'src', 'css', 'base.css'), 'utf8');
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const token = (name) => hex(base.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))[1]);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (x, y) => { const [a, b] = [lum(x), lum(y)].sort((m, n) => n - m); return (a + 0.05) / (b + 0.05); };
  const mix = (x, y, t) => x.map((v, i) => v * (1 - t) + y[i] * t);
  const WHITE = [255, 255, 255];

  // Stacked on the visual batch (DES-06): all three cards share one navy gradient and
  // mark their line with a 4px accent bar, so the check runs over that one gradient.
  test('92% white copy is at 4.5:1 or more over every part of the card gradient', () => {
    // The direction batch (DES-04) makes the card one flat colour; a flat card is checked as a
    // gradient whose three stops are that colour.
    const flat = css.match(/\.lob-card\{[^}]*background:var\(--([a-z-]+)\)\}/);
    const m = flat ? [null, flat[1], flat[1], flat[1]] : css.match(/\.lob-card\{[^}]*background:linear-gradient\(135deg,var\(--([a-z-]+)\) 0%,var\(--([a-z-]+)\) 50%,var\(--([a-z-]+)\) 120%\)/);
    assert.ok(m, 'the .lob-card gradient');
    const [a, b, c] = [token(m[1]), token(m[2]), token(m[3])];
    assert.match(css, /\.lob-card__text\{color:rgba\(255,255,255,\.92\)/);
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const surface = t <= 0.5 ? mix(a, b, t / 0.5) : mix(b, c, (t - 0.5) / 0.7);
      assert.ok(ratio(mix(surface, WHITE, 0.92), surface) >= 4.5, `at ${t.toFixed(2)}`);
    }
  });
  test('Life & Health keeps its green: the card is marked by the green accent', () => {
    assert.match(css, /\.lob-card--life\{--lob-accent:var\(--green\)\}/);
  });
});

describe('About: the comparison table and its buttons', () => {
  const html = readBuild('about/index.html');
  const table = (html.match(/<table class="compare-table"[\s\S]*?<\/table>/) || [])[0] || '';

  test('caption, corner cell, column and row headers', () => {
    assert.match(table, /<caption[^>]*>How buying direct, a captive agent and an independent agent compare<\/caption>/);
    const headRow = table.match(/<thead[^>]*>\s*<tr[^>]*>([\s\S]*?)<\/tr>/)[1];
    assert.match(headRow, /^\s*<td role="cell"><\/td>/, 'the corner is a <td>, not an empty <th>');
    assert.equal((headRow.match(/<th scope="col"/g) || []).length, 3);
    const rows = table.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)[1].match(/<tr[\s\S]*?<\/tr>/g);
    assert.equal(rows.length, 6);
    for (const r of rows) {
      assert.match(r, /^<tr role="row"><th scope="row" role="rowheader">[^<]+<\/th>/);
      assert.equal((r.match(/<td /g) || []).length, 3, r);
      assert.equal((r.match(/class="compare-table__us"/g) || []).length, 1, r);
    }
    assert.doesNotMatch(table, /<th[^>]*><\/th>/, 'no empty header cell');
  });

  test('the scroll box is a labelled, focusable region', () => {
    assert.match(html, /<div class="compare-table__scroll" role="region" aria-labelledby="compare-caption" tabindex="0">\s*<table/);
    assert.match(table, /<caption id="compare-caption"/);
  });

  test('the phone layout labels each value and leads with the independent answer', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'components.css'), 'utf8');
    const m = css.match(/@media\(max-width:600px\)\{([\s\S]*?)\n\}/);
    assert.ok(m, 'a 600px block for the table');
    assert.match(m[1], /\.compare-table tbody td\.compare-table__us\{order:1/);
    assert.match(m[1], /\.compare-table__label\{display:block/);
    for (const label of ['Buy direct', 'Captive agent', 'Independent agent']) {
      assert.equal((table.match(new RegExp(`<span class="compare-table__label" aria-hidden="true">${label}</span>`, 'g')) || []).length, 6, label);
    }
  });

  test('the Mission buttons sit in a gapped row; the values use h3 under their h2', () => {
    assert.match(html, /<div class="btn-row">\s*<a href="\/about\/team" class="btn btn--outline">Meet Our Team<\/a>\s*<a href="\/intake\/" class="btn btn--primary">Get a Quote<\/a>\s*<\/div>/);
    const values = html.slice(html.indexOf('>Our values</h2>'), html.indexOf('WHERE WE SERVE'));
    assert.doesNotMatch(values, /<h4/);
    assert.equal((values.match(/<h3 /g) || []).length, 4);
  });
});

// Integration round (site review 2026-12-10): the home review row is opt-in, and a
// blocked review (the related-party one included) renders nowhere on the built site.
describe('reviews: explicit opt-in, related parties blocked with a reason', () => {
  const list = readData('testimonials-blocklist.json');
  const all = readData('testimonials.json').testimonials;
  const builtHtml = () => {
    const out = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (e.name !== 'src') walk(p); } else if (e.name.endsWith('.html')) out.push([path.relative(path.join(ROOT, 'build'), p), fs.readFileSync(p, 'utf8')]);
      }
    };
    walk(path.join(ROOT, 'build'));
    return out;
  };
  const snippet = (t) => proof.renderReviewCard(t).match(/<p class="testimonial-card__text">([\s\S]*?)<\/p>/)[1].slice(0, 60);

  test('the related-party review is blocked, and every blocked id has a reason', () => {
    assert.ok(list.blocked.includes('caleb-royal--agreatfamilyo'));
    assert.match(list.blocked_reasons['caleb-royal--agreatfamilyo'], /[Rr]elated party/);
    assert.ok(Array.isArray(list.home_approved), 'home_approved is a list');
    for (const id of list.home_approved) assert.ok(!list.blocked.includes(id), `${id} is both approved and blocked`);
  });

  test('home: every card is an approved id; no blocked or unapproved review renders there', () => {
    const html = readBuild('index.html');
    const approved = new Set(list.home_approved);
    for (const t of all) {
      const shown = html.includes(snippet(t));
      if (!approved.has(t.id) || list.blocked.includes(t.id)) assert.ok(!shown, `${t.id} is on the home page without opt-in`);
    }
  });

  test('a blocked review renders on no built page', () => {
    const pages = builtHtml();
    assert.ok(pages.length > 50);
    for (const id of list.blocked) {
      const t = all.find((x) => x.id === id);
      if (!t) continue;
      const hits = pages.filter(([, h]) => h.includes(snippet(t))).map(([p]) => p);
      assert.deepEqual(hits, [], `${id} renders on`);
    }
  });

  test('an untagged synced review renders on no product page and not on the home page', () => {
    const untagged = all.filter((t) => !(t.product_lines || []).length && !(t.products || []).length && !list.home_approved.includes(t.id));
    assert.ok(untagged.length > 5);
    const pages = builtHtml();
    for (const t of untagged) {
      const hits = pages.filter(([, h]) => h.includes(snippet(t))).map(([p]) => p);
      assert.deepEqual(hits, [], `${t.id} renders on`);
    }
  });
});

describe('the proof strip on the line index pages, and one star colour (integration round)', () => {
  test('/personal/, /commercial/ and /life/ carry the strip inside <main>, right under the hero; /health/ does not', () => {
    for (const line of ['personal', 'commercial', 'life', 'health']) {
      const html = readBuild(`${line}/index.html`);
      const strip = html.indexOf('<div class="proof-strip">');
      if (line === 'health') { assert.equal(strip, -1, 'health waits on PR #63'); continue; }
      assert.ok(strip > html.indexOf('<main id="main">') && strip < html.indexOf('</main>'), `${line}: inside <main>`);
      const heroEnd = html.indexOf('</section>', html.indexOf('<section class="hero'));
      assert.ok(strip > heroEnd && strip < html.indexOf('class="breadcrumb', heroEnd), `${line}: between the hero and the breadcrumb`);
      assert.doesNotMatch(stripOf(html), /href="(?:tel|sms):/, `${line}: the hero carries call + text`);
    }
  });
  test('the talk option: links, hours as text, or none; anything else throws', () => {
    const PH = '(502) 413-5335';
    assert.match(proof.renderProofStrip({ reviews: null, phone: PH }), /href="tel:\+15024135335"/);
    const hours = proof.renderProofStrip({ reviews: null, phone: PH, talk: 'hours', talkTitle: 'Call or text Mon–Fri, 9–5 ET' });
    assert.match(hours, /proof-strip__item--talk/);
    assert.doesNotMatch(hours, /href="(?:tel|sms):/);
    assert.doesNotMatch(proof.renderProofStrip({ reviews: null, phone: PH, talk: false }), /proof-strip__item--talk|href="tel:/);
    assert.throws(() => proof.renderProofStrip({ reviews: null, phone: PH, talk: 'yes' }), /unknown talk option/);
  });
  test('one star colour: strip, badge, review cards, blog widget and intake all use --star (#B7791F)', () => {
    const base = fs.readFileSync(path.join(ROOT, 'src', 'css', 'base.css'), 'utf8');
    assert.match(base, /--star: #B7791F;/);
    const css = CSS();
    assert.match(css, /\.proof-strip__stars\{color:var\(--star\)/);
    assert.match(css, /\.testimonial-card__stars\{[^}]*color:var\(--star\)/);
    const { STAR_COLOR } = require('../scripts/lib/review-badge');
    assert.equal(STAR_COLOR, '#B7791F');
    for (const f of ['src/js/app.js', 'src/intake.html', 'scripts/lib/review-badge.js', 'scripts/lib/proof.js']) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.doesNotMatch(src, /color:\s*#FBBC05/i, `${f}: Google yellow stars`);
    }
    const home = readBuild('index.html');
    assert.doesNotMatch(home, /__stars[^>]*color:#(?!B7791F)/i);
  });
});
