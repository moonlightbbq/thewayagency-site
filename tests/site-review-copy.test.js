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
  test('health pages and Medicare posts cite official sources only, with a checked date (2026-12)', () => {
    const OFFICIAL = /^(?:[a-z0-9-]+\.)*(?:gov|kipda\.org|gradd\.com|shiphelp\.org)$/;
    const pages = ['health/medicare.html', 'health/medicaid.html', 'health/group-health.html', 'health/individual-health.html', 'blog/medicare-enrollment-guide.html', 'blog/medicare-open-enrollment-2027.html', 'blog/medicare-enrollment-guide-louisville-2026.html'];
    for (const page of pages) {
      const html = built(page);
      const at = html.search(/<h2[^>]*>Sources<\/h2>/);
      assert.ok(at > 0, `${page}: no Sources section`);
      const block = html.slice(at, html.indexOf('</ul>', at));
      assert.match(text(html.slice(at, at + 4000)), /Checked December 14, 2026|Sources checked December 14, 2026/, `${page}: no checked date`);
      const hrefs = [...block.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
      assert.ok(hrefs.length >= 1, `${page}: empty Sources list`);
      for (const h of hrefs) assert.match(new URL(h.replace(/&amp;/g, '&')).hostname, OFFICIAL, `${page}: ${h} is not an official source`);
    }
    assert.match(text(built('health/medicaid.html')), /Starting January 1, 2027/);
    assert.doesNotMatch(text(built('blog/medicare-enrollment-guide-louisville-2026.html')), /Louisville Metro Department of Public Health/);
  });
  test('health pages: licensed-reviewed wording, no plan comparison, no partner name, no stale figures (2026-12)', () => {
    const t = text(built('health/medicare.html'));
    assert.match(t, /Who needs Medicare\?/);
    assert.match(t, /Questions about Medicare\?/);
    assert.match(t, /a licensed agent will follow up/);
    for (const page of ['health/index.html', 'health/medicare.html', 'health/medicaid.html', 'health/individual-health.html', 'health/family-health.html', 'health/group-health.html', 'health/supplemental-health.html', 'health/dental-vision.html']) {
      // The related-coverage list carries the life line's own disability summary (not health copy).
      const p = text(built(page)).replace(/Disability Insurance - Replaces a portion of your income \(typically 50–70%\)/g, '');
      assert.doesNotMatch(p, /not just selling insurance|find the right carriers|compare all available plans|find the right (medicare|medicaid|plan)|plan comparison|KeyLife|Key Life|[Ff]ree quote/i, page);
      assert.doesNotMatch(p, /\$\d|\d+(\.\d+)?%/, `${page}: a dollar or percentage figure`);
    }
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
    assert.match(text(html), /Mount Washington \(Mt\. Washington\) is a growing Bullitt County city/);
  });
  test('MUST-FAIL before: the hub mixed "Mt Washington" and "Mt. Washington"; only the held Medicare answer keeps the old form', () => {
    const t = text(built('insurance/mt-washington-ky.html'));
    const old = t.match(/\bMt Washington\b/g) || [];
    assert.equal(old.length, 0, `${old.length} "Mt Washington" on the hub`);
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

// Review round 1 of the facts batch: the gaps the two reviewers found.
describe('facts batch, review round 1', () => {
  const mainOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const headings = (html) => [...mainOf(html).matchAll(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>/g)]
    .map((m) => text(m[2]).trim()).filter(Boolean);
  // Names that keep their capitals in a sentence-case heading.
  const PROPER = ['The Way Agency', '"The Way"', 'The Way', 'Personal Insurance', 'Commercial Insurance', 'Life & Health', 'Employee Benefits Division Leader',
    'P&C Insurance Agent', 'Owensboro', 'Mt. Washington', 'Daviess County', 'Bullitt County', 'Kentucky', 'Indiana', 'Ohio', 'Tennessee', 'Google'];
  const titleCaseWords = (h) => {
    let s = h;
    for (const p of PROPER) s = s.split(p).join(' ');
    return s.split(/\s+/).slice(1).filter((w) => /^[A-Z][a-z]/.test(w) && !/^(?:KY|IN|OH|TN|I)$/.test(w));
  };

  test('heading case (DES-16): the touched pages use sentence case in <main>, rows included', () => {
    assert.deepEqual(titleCaseWords('Multiple Quotes, One Call'), ['Quotes,', 'One', 'Call'], 'MUST-FAIL: the old home heading');
    assert.deepEqual(titleCaseWords('Insurance in Mt. Washington & Bullitt County'), []);
    const problems = [];
    for (const rel of ['index.html', 'about/index.html', 'about/claims.html', 'about/careers.html', 'about/careers/intern.html',
      'about/careers/pc-insurance-agent.html', 'about/careers/employee-benefits-leader.html', 'about/locations.html']) {
      for (const h of headings(built(rel))) if (titleCaseWords(h).length) problems.push(`${rel}: "${h}"`);
    }
    assert.deepEqual(problems, []);
  });

  test('home FAQ (COPY-08): the premium answer is scoped to the carrier, visible and in FAQPage JSON-LD', () => {
    const html = built('index.html');
    assert.doesNotMatch(html, /You pay the same premium whether you buy direct or through us/);
    // True for every placement, surplus lines included: no 'filed with the state' (E&S rates are not filed).
    assert.doesNotMatch(html, /filed with the state/);
    // Integration review round 2: no channel-parity claim (some carriers price agency and direct business separately).
    assert.doesNotMatch(html, /whether you buy|Same carrier, same premium/);
    // Integration review round 3: no flat "No." either (that is the same channel claim).
    const scoped = 'We add no fee for our help. The carrier sets the premium,';
    assert.ok(text(mainOf(html)).includes(scoped), 'visible answer');
    const faq = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
      .find((j) => j['@type'] === 'FAQPage');
    const answer = faq.mainEntity.find((q) => /cost more to use an independent agent/.test(q.name)).acceptedAnswer.text;
    assert.ok(answer.includes(scoped), 'JSON-LD answer');
    assert.doesNotMatch(answer, /^No\b/, 'JSON-LD answer opens with a flat "No."');
    assert.doesNotMatch(text(mainOf(html)), /cost more to use an independent agent\?\s+No\./, 'visible answer opens with a flat "No."');
  });

  test('About case study (COPY-08): no savings figure, no "full market", no out-of-market city as the example', () => {
    const t = text(mainOf(built('about/index.html')));
    assert.doesNotMatch(t, /\d+\s*(?:%|percent)|shops the full market|family in Louisville|saved by bundling/);
  });

  test('product pages without a review of their own print no reviews section; the footer still carries the rating', () => {
    const t = read('testimonials.json').testimonials;
    const blocked = new Set(read('testimonials-blocklist.json').blocked || []);
    const footerBadge = /review-badge--footer/.test(built('index.html'));
    const problems = [];
    for (const { line, p } of NON_HEALTH) {
      if (t.some((r) => !blocked.has(r.id) && Array.isArray(r.products) && r.products.includes(p.id))) continue;
      const html = built(`${line}/${p.slug}.html`);
      if (/What Clients Say|Reviews from our clients|review-badge--section/.test(mainOf(html))) problems.push(`${p.id}: empty reviews section`);
      if (footerBadge && !/review-badge--footer/.test(html)) problems.push(`${p.id}: footer badge missing`);
    }
    assert.deepEqual(problems, []);
  });

  test('industry pages (VIS-04): intro and closing line come from data, one per industry, and no template sentence is left', () => {
    const industries = read('landing-pages.json').industries;
    for (const key of ['coverage_intro', 'cta_text']) {
      const vals = industries.map((ind) => ind[key]);
      assert.ok(vals.every((v) => typeof v === 'string' && v.length > 30), `${key} missing`);
      assert.equal(new Set(vals).size, vals.length, `${key} repeats`);
    }
    for (const ind of industries) {
      const t = text(built(`industries/${ind.slug}.html`));
      assert.ok(t.includes(ind.coverage_intro.replace(/&/g, '&')), `${ind.slug}: intro`);
      assert.ok(t.includes(ind.cta_text), `${ind.slug}: closing line`);
      assert.doesNotMatch(t, /Based on our experience|specialize in your industry|build a program that matches|If something goes wrong, call or text us|We quote [a-z].* with the commercial carriers/, ind.slug);
      // Claims help names this trade's own typical claim (the why_us texts are unique, tested above).
      const claim = ind.why_us.find((w) => w.title === 'Help with a claim');
      assert.ok(claim && t.includes(claim.text), `${ind.slug}: claim help`);
      assert.match(t, new RegExp(`Tell us about your ${ind.business_noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} and`), `${ind.slug}: form subtext names the business`);
    }
  });

  test('carrier pages (VIS-14): no em dash in the template sentence; copy lint catches one', () => {
    assert.doesNotMatch(text(built('carriers/geico.html')), /—/);
    assert.equal(copyLintProblems('<p>we compare options from multiple companies — including Geico — to find</p>', 'carriers/geico.html').length, 2, 'MUST-FAIL: the old sentence');
  });

  test('careers (COPY-08): "no production ceilings" only for the P&C role, and no unsourced growth superlative', () => {
    const pcOnly = /no production ceilings/i;
    const careers = built('about/careers.html');
    const head = careers.slice(0, careers.indexOf('</head>'));
    assert.doesNotMatch(head, pcOnly, 'careers meta speaks for every role');
    // Once in the body: the P&C card.
    assert.equal((text(mainOf(careers)).match(/no production ceilings/gi) || []).length, 1);
    assert.match(text(mainOf(careers)), /P&C Insurance Agent Compensation with no production ceilings/);
    for (const rel of ['about/careers.html', 'about/careers/intern.html', 'about/careers/pc-insurance-agent.html', 'about/careers/employee-benefits-leader.html']) {
      assert.doesNotMatch(text(built(rel)), /fast-growing|rapidly growing/i, rel);
    }
  });

  test('claims page (COPY-09): the after-hours instruction is said twice at most (the step and the hours line)', () => {
    const t = text(mainOf(built('about/claims.html')));
    assert.ok((t.match(/after[- ]hours/gi) || []).length <= 2, t.match(/[^.]*after[- ]hours[^.]*\./gi).join('\n'));
  });

  test('dash rewrites (VIS-14) left no comma splice behind', () => {
    const all = ['content-commercial.json', 'knowledge-base.json'].map((f) => fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')).join('\n');
    for (const splice of ['bid on, undercovering', 'classifications, misclassifying', 'existing policy, adding a driver']) assert.ok(!all.includes(splice), splice);
  });
});

// Integration round (site review 2026-12-10): the facts batch's review leftovers.
describe('facts batch, integration round', () => {
  const mainOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const metaDescriptions = (html) => [...html.matchAll(/<meta (?:name|property)="(description|og:description|twitter:description)" content="([^"]*)"/g)]
    .map((m) => [m[1], m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'")]);

  test('meta, og and twitter descriptions on the pages this batch rewrote stay under 155 characters', () => {
    for (const rel of ['index.html', 'about/claims.html', 'about/careers.html', 'about/careers/pc-insurance-agent.html',
      'about/careers/intern.html', 'about/careers/employee-benefits-leader.html', 'personal/auto.html']) {
      // Product og/twitter descriptions are the product summary (a separate template); the meta description is checked there.
      const metas = metaDescriptions(built(rel)).filter(([name]) => !rel.startsWith('personal/') || name === 'description');
      assert.ok(metas.length >= 1, `${rel}: no description`);
      for (const [name, value] of metas) assert.ok(value.length < 155, `${rel} ${name} is ${value.length}: ${value}`);
    }
  });

  test('industry "Help with a claim" follows /about/claims: report to the carrier promptly, the 24/7 line after hours, then our help', () => {
    for (const ind of read('landing-pages.json').industries) {
      const claim = ind.why_us.find((w) => w.title === 'Help with a claim').text;
      const report = claim.search(/report it to your carrier (?:promptly|as soon as you know)/);
      const after = claim.search(/[Aa]fter hours, use the carrier's 24\/7 claims line/);
      const help = claim.search(/We help you file it/);
      assert.ok(report >= 0 && after > report && help > after, `${ind.slug}: ${claim}`);
      assert.doesNotMatch(claim, /call or text us/i, ind.slug);
    }
  });

  test('industry copy states no unsourced comparison (rates "among the highest", contracts "often ask for $1M")', () => {
    const all = JSON.stringify(read('landing-pages.json').industries);
    assert.doesNotMatch(all, /among the highest|often ask for \$1M|we know which ones/i);
  });

  test('product copy: no savings promise or ranking line on motorcycle, renters and builders risk', () => {
    const t = text(mainOf(built('personal/motorcycle.html'))) + text(mainOf(built('personal/renters.html')))
      + text(mainOf(built('commercial/builders-risk.html')));
    assert.doesNotMatch(t, /significant savings|one of the most|best value/i);
  });

  test('careers: no stray comma before "and mentorship", "growing" once per card', () => {
    for (const rel of ['about/careers.html', 'about/careers/intern.html', 'about/careers/pc-insurance-agent.html', 'about/careers/employee-benefits-leader.html']) {
      const t = text(built(rel));
      assert.doesNotMatch(t, /ceilings, and mentorship/, rel);
      assert.doesNotMatch(t, /growing EB division[^.]*\.[^.]*\.[^.]*a growing agency/, rel);
      // Integration review round 2: "growing" said once a page at most, in the body.
      const body = text(mainOf(built(rel)));
      assert.ok((body.match(/\bgrowing\b(?! a book)/gi) || []).length <= 1, `${rel}: ${body.match(/[^.]*\bgrowing\b[^.]*\./gi)}`);
      assert.doesNotMatch(body, /Real growth|a growing agency/i, rel);
    }
  });

  test('integration review round 2: no uninsured-driver ranking, umbrella ranking, carrier "strength and backing" or channel-parity line', () => {
    for (const rel of ['insurance/owensboro-ky.html', 'insurance/daviess-county-ky.html', 'insurance/shepherdsville-ky.html',
      'insurance/mt-washington-ky.html', 'insurance/lexington-ky.html', 'insurance/henderson-ky.html']) {
      assert.doesNotMatch(text(built(rel)), /one of the higher|elevated uninsured/i, rel);
    }
    assert.doesNotMatch(text(built('personal/umbrella.html')), /one of the highest/i);
    const carrierPages = [...new Set(Object.values(read('carriers.json')).flat().map((c) => c.slug))]
      .filter((slug) => fs.existsSync(path.join(BUILD, 'carriers', `${slug}.html`)));
    assert.ok(carrierPages.length >= 10, `only ${carrierPages.length} carrier pages built`);
    for (const slug of carrierPages) {
      const t = text(built(`carriers/${slug}.html`));
      assert.doesNotMatch(t, /strength and backing/i, slug);
      assert.match(t, /As your agent, we help you choose coverage with /, slug);
    }
    for (const rel of ['index.html', 'about/index.html']) assert.doesNotMatch(text(built(rel)), /whether you buy|Same carrier, same premium/i, rel);
  });

  test('integration review round 3: no uninsured-rate or growth ranking on the hubs, no flat "No." cost answer, a plain contractor story', () => {
    const hubs = { 'insurance/mt-washington-ky.html': 'because some drivers carry no insurance',
      'insurance/louisville-ky.html': 'because some drivers carry no insurance',
      'insurance/shepherdsville-ky.html': 'is a growing city with new construction along KY-44',
      'insurance/fishers-in.html': 'Fishers sits in southern Hamilton County just northeast of Indianapolis.' };
    for (const [rel, line] of Object.entries(hubs)) {
      const t = text(built(rel)).replace(/&nbsp;/g, ' ');
      assert.doesNotMatch(t, /rate of uninsured|fastest[- ]growing|heaviest traffic|above-average/i, rel);
      assert.ok(t.includes(line), `${rel}: ${line}`);
    }
    const kb = read('knowledge-base.json');
    const entries = (Array.isArray(kb) ? kb : kb.entries || Object.values(kb).flat()).filter((e) => e && /cost more to use an independent/i.test(e.question || ''));
    assert.ok(entries.length >= 2, 'both knowledge-base cost answers found');
    for (const e of entries) {
      assert.doesNotMatch(e.answer, /^No\b/, e.id);
      assert.doesNotMatch(e.answer, /commission/i, e.id);
      assert.match(e.answer, /^We add no fee for our help\. The carrier sets the premium/, e.id);
    }
    const about = text(mainOf(built('about/index.html')));
    assert.doesNotMatch(about, /dramatically better|hundreds of thousands|actually lower/);
    assert.match(about, /We restructured his program\. The total premium came down and the gaps were closed\./);
  });

  test('"Mt. Washington" does not wrap: a no-break space in body text, the head and JSON-LD untouched', () => {
    const { noBreakPlaceNames } = require('../scripts/lib/no-break-place-names');
    const page = '<html><head><title>Mt. Washington</title></head><body><p>Owensboro, Mt. Washington and</p><a title="Mt. Washington" href="/x">Mt. Washington</a><script type="application/ld+json">{"name":"Mt. Washington"}</script></body></html>';
    assert.equal(noBreakPlaceNames(page), '<html><head><title>Mt. Washington</title></head><body><p>Owensboro, Mt.&nbsp;Washington and</p><a title="Mt. Washington" href="/x">Mt.&nbsp;Washington</a><script type="application/ld+json">{"name":"Mt. Washington"}</script></body></html>');
    for (const rel of ['index.html', 'about/index.html', 'insurance/mt-washington-ky.html']) {
      const html = built(rel);
      const body = html.slice(html.indexOf('<body'));
      const visible = body.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
      assert.doesNotMatch(visible, /Mt\. Washington/, `${rel}: a breakable "Mt. Washington" in body text`);
      assert.match(visible, /Mt\.&nbsp;Washington/, rel);
    }
  });

  test('carrier pages: plain "help you file and follow up", no "advocacy"', () => {
    const t = text(built('carriers/geico.html'));
    assert.doesNotMatch(t, /advocacy|strength and backing/i);
    assert.match(t, /As your agent, we help you choose coverage with Geico and help you file and follow up on claims\./);
  });

  test('follow-up round (stage 10): no commission talk or advocate line in the fees post, plain industry notes, no number-one ranking, growth once on the Bullitt County hubs', () => {
    const post = text(mainOf(built('blog/how-independent-agents-save-money.html')));
    assert.doesNotMatch(post, /commission|compensated|advoca|in your corner|fair settlement|push back/i);
    assert.match(post, /We add no fee for our help\. The carrier sets the premium\./);
    for (const ind of read('landing-pages.json').industries) {
      assert.doesNotMatch(ind.ky_notes, /\b(?:Most|Many)\b|\bfrequently\b|must carry workers comp|Workers comp is required/, ind.slug);
    }
    assert.match(text(mainOf(built('industries/electrical-contractors.html'))), /Kentucky requires workers comp for electrical contractors with 1\+ employees\./);
    assert.doesNotMatch(text(mainOf(built('personal/motorcycle.html'))), /number[- ]one/i);
    for (const rel of ['insurance/mt-washington-ky.html', 'insurance/shepherdsville-ky.html']) {
      const body = text(mainOf(built(rel)));
      const said = body.match(/[^.]*\bgrow(?:s|n|ing|th)?\b[^.]*\./gi) || [];
      assert.ok(said.length <= 1, `${rel}: ${said.join(' | ')}`);
    }
  });

  test('/about/locations has no Title Case "Get in Touch"', () => {
    assert.doesNotMatch(built('about/locations.html'), /Get in Touch/);
  });
});
