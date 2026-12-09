/**
 * Site review 2026-12-08, copy batch: the template tells and copy errors stay
 * fixed (COPY-11, VIS-03, VIS-04, VIS-14).
 *
 *   - product pages: no italic "We're not just selling insurance" pull-line,
 *     headings name the coverage the way a person writes it ("RV insurance",
 *     "general liability insurance", "surety bonds"), the closing band is the
 *     product's own (content-*.json closer), and reviews are the product's own;
 *   - industry pages: the "why us" block is written per industry in data, so
 *     no restaurant or firm reads about job sites or specialty trades;
 *   - hub cards: a one-sentence summary never ends "..";
 *   - health pages are held as they are (health copy waits for the licensed
 *     health signer, PR #63).
 *
 * Reads data, the builders, and the build npm test makes first.
 *   node --test tests/site-review-copy.test.js
 */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const pages = require('../scripts/builders/pages');
const { copyLintProblems, staleHeld, HELD } = require('../scripts/lib/copy-lint');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const built = (rel) => fs.readFileSync(path.join(BUILD, rel), 'utf8');
const text = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

const products = read('products.json');
const rich = Object.assign({}, read('content-personal.json'), read('content-commercial.json'), read('content-life.json'));
const NON_HEALTH = ['personal', 'commercial', 'life'].flatMap((line) => (products[line] || []).map((p) => ({ line, p })));

describe('card summaries (VIS-14)', () => {
  test('summaryLead keeps whole sentences and ends with one full stop', () => {
    assert.equal(pages.summaryLead('Covers the building during a covered event.', 2), 'Covers the building during a covered event.');
    assert.equal(pages.summaryLead('One. Two. Three.', 2), 'One. Two.');
    assert.equal(pages.summaryLead('Pays if you die during the term (typically 10, 20, or 30 years). The most affordable type. No cash value.', 2),
      'Pays if you die during the term (typically 10, 20, or 30 years). The most affordable type.');
    assert.equal(pages.summaryLead('Parts A & B cover hospital care', 1), 'Parts A & B cover hospital care.');
  });
  test('MUST-FAIL before: the old cut printed ".." on a one-sentence summary', () => {
    const s = 'Protects your business income lost during a covered event.';
    assert.match(String(s).split('.').slice(0, 2).join('.') + '.', /\.\.$/);
    assert.doesNotMatch(pages.summaryLead(s, 2), /\.\.$/);
  });
  test('the built line hubs print no ".." anywhere in visible text', () => {
    for (const rel of ['personal/index.html', 'commercial/index.html', 'life/index.html']) {
      assert.doesNotMatch(text(built(rel)), /\w\.\.(?!\.)/, rel);
    }
  });
});

describe('product pages name the coverage properly and close with their own line (COPY-11, VIS-03)', () => {
  test('display names keep acronyms and add "insurance" where the product name leaves it off', () => {
    assert.equal(pages.runningName('RV Insurance'), 'RV insurance');
    assert.equal(pages.runningName('HVAC Contractors'), 'HVAC contractors');
    assert.equal(pages.coverageName({ id: 'general-liability', name: 'General Liability' }), 'general liability insurance');
    assert.equal(pages.coverageName({ id: 'final-expense', name: 'Final Expense' }), 'final expense insurance');
    assert.equal(pages.coverageName({ id: 'bonds', name: 'Surety Bonds' }), 'surety bonds');
    assert.equal(pages.coverageName({ id: 'annuities', name: 'Annuities' }), 'annuities');
  });
  test('every non-health product has its own closer, and no two are the same', () => {
    const closers = NON_HEALTH.map(({ p }) => (rich[p.id] || {}).closer);
    assert.ok(closers.every((c) => typeof c === 'string' && c.length > 30), 'a product without a closer');
    assert.equal(new Set(closers).size, closers.length);
  });
  test('built non-health product pages: no pull-line, no slot-filled lower-case names, the closer in the band', () => {
    const problems = [];
    for (const { line, p } of NON_HEALTH) {
      const rel = `${line}/${p.slug}.html`;
      const t = text(built(rel));
      if (/not just selling insurance|someone in your corner|No pressure, no jargon/.test(t)) problems.push(`${rel}: stock line`);
      if (/\b(?:rv|hvac) insurance\b|right annuities|right final expense for|does NOT cover/.test(t)) problems.push(`${rel}: slot-filled heading`);
      if (!t.includes(`Ready to talk about ${pages.coverageName(p)}? ${rich[p.id].closer.replace(/&/g, '&')}`)) problems.push(`${rel}: closer`);
    }
    assert.deepEqual(problems, []);
  });
  test('reviews on a product page are tagged with that product (none otherwise); health pages keep the line rule', () => {
    const t = read('testimonials.json').testimonials;
    const blocked = new Set(read('testimonials-blocklist.json').blocked || []);
    for (const { line, p } of NON_HEALTH) {
      const html = built(`${line}/${p.slug}.html`);
      const want = t.filter((r) => !blocked.has(r.id) && Array.isArray(r.products) && r.products.includes(p.id)).slice(0, 3).length;
      assert.equal((html.match(/class="testimonial-card"/g) || []).length, want, p.id);
    }
  });
  test('held: health pages are unchanged by this batch (licensed health signer, PR #63)', () => {
    const t = text(built('health/medicare.html'));
    assert.match(t, /We're not just selling insurance\./);
    assert.match(t, /Who needs medicare\?/);
  });
});

describe('industry pages are written per industry (VIS-04)', () => {
  const industries = read('landing-pages.json').industries;
  const CONTRACTOR_ONLY = /\bjob ?site\b|\bspecialty trades?\b|\bsubcontractors?\b|\bon a job\b/i;
  const CONTRACTORS = new Set(['hvac-contractors', 'electrical-contractors', 'plumbing-contractors', 'roofing-contractors', 'general-contractors']);
  test('every industry has its own why-us points and business noun; no point repeats across industries', () => {
    const seen = new Map();
    for (const ind of industries) {
      assert.ok(Array.isArray(ind.why_us) && ind.why_us.length >= 2, ind.slug);
      assert.ok(typeof ind.business_noun === 'string' && ind.business_noun.length > 2, ind.slug);
      for (const w of ind.why_us) {
        assert.ok(!seen.has(w.text), `${ind.slug} repeats ${seen.get(w.text)}: ${w.text}`);
        seen.set(w.text, ind.slug);
      }
    }
  });
  test('MUST-FAIL before: the shared block put contractor lines on every page; now non-contractor pages carry none', () => {
    for (const ind of industries) {
      const t = text(built(`industries/${ind.slug}.html`));
      assert.doesNotMatch(t, /Why choose The Way Agency for|For specialty trades|push back on the carrier|generalist agencies/, ind.slug);
      if (!CONTRACTORS.has(ind.slug)) assert.doesNotMatch(t, CONTRACTOR_ONLY, ind.slug);
      assert.match(t, new RegExp(`Get coverage for your ${ind.business_noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), ind.slug);
    }
  });
});

describe('copy lint over built pages (VIS-14)', () => {
  test('MUST-FAIL: each slip the review found is caught', () => {
    const page = (body) => `<html><head><meta name="description" content="x"></head><body>${body}</body></html>`;
    assert.equal(copyLintProblems(page('<p>Protects income lost during a covered event..</p>'), 'commercial/index.html').length, 1);
    assert.equal(copyLintProblems(page('<p>help you understand your coverage  -  at no extra cost</p>'), 'index.html').length, 1);
    assert.equal(copyLintProblems(page('<li>Bonds are NOT insurance</li>'), 'commercial/bonds.html').length, 1);
    assert.equal(copyLintProblems('<meta name="description" content="Page not found - The Way Agency.">', '404.html').length, 1);
  });
  test('allowed: ellipses, en-dash ranges, hyphenated words, acronyms, comments and scripts', () => {
    const html = '<p>Wait...</p><p>$50–$100 a year, a 10-year-old roof, HVAC and E&amp;O, Mon-Fri</p><!-- a - b --><script>x = a - b;</script>';
    assert.deepEqual(copyLintProblems(html, 'index.html'), []);
  });
  test('scope: blog, health and compliance pages are left to their own lanes', () => {
    const bad = '<p>coverage  -  at no extra cost..</p>';
    for (const rel of ['blog/x.html', 'health/medicare.html', 'privacy.html', 'terms.html']) assert.deepEqual(copyLintProblems(bad, rel), [], rel);
  });
  test('the built site is clean, and every held string still matches its page', () => {
    const problems = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.html')) problems.push(...copyLintProblems(fs.readFileSync(p, 'utf8'), path.relative(BUILD, p).split(path.sep).join('/')));
      }
    };
    walk(BUILD);
    assert.deepEqual(problems, []);
    assert.deepEqual(staleHeld((rel) => { try { return built(rel); } catch (_) { return null; } }), []);
    assert.ok(HELD.every((h) => h.reason && h.reason.includes('PR #63')));
  });
  test('validate-build runs the copy lint', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'validate-build.js'), 'utf8');
    assert.match(src, /copyLintProblems\(fs\.readFileSync\(file, 'utf8'\), rel\)/);
  });
});

describe('the second priority market has one short name and its official one (COPY-18, AEO-13, DES-16)', () => {
  const ldNodes = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap((m) => { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : (j['@graph'] || [j]); });
  const areaServed = (rel) => ldNodes(built(rel)).filter((n) => n['@type'] === 'Service').flatMap((n) => n.areaServed || []);

  test('the hub title and first sentence carry "Mount Washington (Mt. Washington)"', () => {
    const html = built('insurance/mt-washington-ky.html');
    assert.match(html, /<title>Insurance in Mount Washington \(Mt\. Washington\), KY \| The Way Agency<\/title>/);
    assert.match(text(html), /Mount Washington \(Mt\. Washington\) is one of the fastest-growing communities in Bullitt County/);
  });
  test('MUST-FAIL before: the hub mixed "Mt Washington" and "Mt. Washington"; only the held Medicare answer keeps the old form', () => {
    const t = text(built('insurance/mt-washington-ky.html'));
    const old = t.match(/\bMt Washington\b/g) || [];
    // The one held string: the Bullitt County Medicare FAQ answer (licensed health signer, PR #63).
    assert.ok(old.length <= 1, `${old.length} "Mt Washington" on the hub`);
    if (old.length) assert.match(t, /We help Mt Washington and Bullitt County clients compare Medicare/);
    assert.ok((t.match(/\bMt\. Washington\b/g) || []).length > 10);
  });
  test('footers and home page use "Mt. Washington"', () => {
    for (const rel of ['index.html', 'about/index.html', 'contact.html', 'personal/auto.html', 'insurance/owensboro-ky.html']) {
      const t = text(built(rel));
      assert.doesNotMatch(t, /\bMt Washington\b/, rel);
      assert.match(t, /Mt\. Washington & Bullitt County/, rel);
    }
  });
  test('hub schema: official name, short form as alternateName, Wikipedia and Wikidata sameAs for both priority markets', () => {
    const mw = areaServed('insurance/mt-washington-ky.html');
    const city = mw.find((n) => n['@type'] === 'City');
    assert.equal(city.name, 'Mount Washington, KY');
    assert.equal(city.alternateName, 'Mt. Washington, KY');
    assert.deepEqual(city.sameAs, ['https://en.wikipedia.org/wiki/Mount_Washington,_Kentucky', 'https://www.wikidata.org/wiki/Q2667318']);
    assert.deepEqual(mw.find((n) => n.name === 'Bullitt County, KY').sameAs, ['https://en.wikipedia.org/wiki/Bullitt_County,_Kentucky', 'https://www.wikidata.org/wiki/Q491976']);
    const ow = areaServed('insurance/owensboro-ky.html');
    const owCity = ow.find((n) => n['@type'] === 'City');
    assert.equal(owCity.name, 'Owensboro, KY');
    assert.equal(owCity.alternateName, undefined);
    assert.deepEqual(owCity.sameAs, ['https://en.wikipedia.org/wiki/Owensboro,_Kentucky', 'https://www.wikidata.org/wiki/Q494295']);
    const dc = areaServed('insurance/daviess-county-ky.html').find((n) => n.name === 'Daviess County, KY');
    assert.deepEqual(dc.sameAs, ['https://en.wikipedia.org/wiki/Daviess_County,_Kentucky', 'https://www.wikidata.org/wiki/Q400757']);
  });
  test('a hub without sameAs data gets none (no invented links)', () => {
    for (const n of areaServed('insurance/evansville-in.html')) assert.equal(n.sameAs, undefined);
  });
  test('About headings are sentence case', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'about', 'index.html'), 'utf8');
    for (const h of ['Our story', 'Our mission', 'Coverage in action']) assert.ok(src.includes(`<h2>${h}</h2>`), h);
  });
});
