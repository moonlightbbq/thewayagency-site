/**
 * One CTA system (VIS-15, UX-01, BEN-08): a primary "Get a Quote" button, at most
 * one secondary ("Review my coverage"), then the call + text pair, "Call or text
 * (502) 413-5335" with two equal tap targets and the number shown once. Heroes of
 * About and every generated page carry the pair, so call and text are in the first
 * viewport; no "Call (502) 413-5335" button beside an "Or Text" button, no second
 * copy of the number under the buttons.
 *
 * Held on purpose, and pinned here so the hold is explicit:
 * - the home hero, while the hero-cta-v2 A/B test runs (owner decision D1, UX-07);
 * - every health and Medicare page, until the licensed health signer acts on
 *   health copy (sage-server PR #63, scripts/lib/health-hold.js): the health
 *   line's heroes AND CTA bands, the Medicare guide's band, and the CTA band of
 *   every generated post on a health topic (and its mid-post 'Get a Free Quote'
 *   box) keep their pre-batch labels and contact markup;
 * - the six legal pages' bands (inside their <main>: a change there needs a
 *   Version bump of the legal page) and the careers bands (hiring, not quotes).
 * quoteCtaLabel's "a"/"an" grammar (CONV-04) is still tested: the held health
 * heroes use it.
 *
 * Reads the shared templates, the generators and the build/ that `npm test` makes.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { renderContactPair, CONTACT_PAIR_MARKER } = require('../scripts/shared-templates');
const { renderHero, renderCTA, renderInlineForm, quoteCtaLabel, HEALTH_HELD_LINES } = require('../scripts/builders/pages');
const { isHealthHeldPost, isHealthPath } = require('../scripts/lib/health-hold');

const OFFICE = { phone: '(502) 413-5335', email: 'hello@thewayagency.com' };
const NUMBER = '(502) 413-5335';
const count = (s, sub) => s.split(sub).length - 1;
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

function htmlFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) out.push(p);
    }
  })(dir);
  return out;
}
// The hero section of a page (the first <section class="hero...">...</section>).
const heroOf = (html) => { const m = /<section class="hero\b[\s\S]*?<div class="hero__accent"><\/div>\s*<\/section>/.exec(html); return m ? m[0] : null; };
const bandsOf = (html) => [...html.matchAll(/<section class="cta-banner">[\s\S]*?<\/section>/g)].map((m) => m[0]);
const buttonLabels = (html) => [...html.matchAll(/<a [^>]*class="btn btn--[^"]*"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1].trim());

describe('the call + text pair', () => {
  const pair = renderContactPair();

  test('two equal targets to the one agency number, the number shown once, no text body', () => {
    assert.deepEqual(hrefs(pair), ['tel:+15024135335', 'sms:+15024135335']);
    assert.equal(count(pair.replace(/aria-label="[^"]*"/g, ''), NUMBER), 1, 'visible number once');
    assert.match(pair, /<span class="contact-pair__label">Call or text \(502\) 413-5335<\/span>/);
    assert.equal(count(pair, 'class="contact-pair__btn"'), 2);
    // The accessible names carry the visible words (WCAG 2.5.3) and the number.
    assert.match(pair, /aria-label="Call \(502\) 413-5335">[\s\S]*?Call<\/a>/);
    assert.match(pair, /aria-label="Text \(502\) 413-5335">[\s\S]*?Text<\/a>/);
  });

  test('renderHero ends with the pair; renderCTA puts it under the buttons with a quiet email line', () => {
    const hero = renderHero({ title: 'T', buttons: [{ href: '/intake/', text: 'Get a Quote' }] });
    assert.equal(count(hero, 'class="contact-pair"'), 1);
    assert.ok(hero.indexOf('class="contact-pair"') > hero.indexOf('hero__actions'));
    assert.equal(count(renderHero({ title: 'T', buttons: [], contact: false }), 'contact-pair'), 0);
    const band = renderCTA({ title: 'T', text: 'x', buttons: [{ href: '/intake/', text: 'Get a Quote' }] }, OFFICE);
    assert.equal(count(band, NUMBER), 1 + 2, 'label once, plus the two aria-labels');
    assert.match(band, /<p class="cta-banner__email">Or email <a href="mailto:hello@thewayagency\.com">/);
    assert.doesNotMatch(band, /contact-methods/);
  });

  test('renderCTA held (health line, PR #63): the pre-batch phone / text / email row, no pair', () => {
    const band = renderCTA({ title: 'T', text: 'x', buttons: [{ href: '/intake/', text: 'Get a Quote' }], held: true }, OFFICE);
    assert.equal(count(band, 'contact-pair'), 0);
    assert.equal(count(band, 'cta-banner__email'), 0);
    const row = /<div class="contact-methods">[\s\S]*?<\/div>/.exec(band);
    assert.ok(row, 'the old contact row');
    assert.deepEqual(hrefs(row[0]), ['tel:+15024135335', 'sms:+15024135335', 'mailto:hello@thewayagency.com']);
    assert.match(row[0], /<\/svg>\s*\(502\) 413-5335\s*<\/a>[\s\S]*<\/svg>\s*Text us\s*<\/a>[\s\S]*<\/svg>\s*Email\s*<\/a>/);
    assert.match(read('src/css/leadgen.css'), /\.cta-banner \.contact-methods \{/, 'its CSS stays while the hold does');
  });

  test('the health-topic predicate: feed-hold rule or a related page under /health/', () => {
    assert.ok(isHealthPath('/health/medicare') && isHealthPath('/health/group-health.html') && isHealthPath('/health/'));
    assert.ok(!isHealthPath('/healthy-home') && !isHealthPath('/personal/home') && !isHealthPath(''));
    assert.ok(isHealthHeldPost({ slug: 'medicare-open-enrollment-2027' }, ''));
    assert.ok(isHealthHeldPost({ slug: 'x', category: 'life_health' }, ''));
    assert.ok(isHealthHeldPost({ slug: 'what-to-ask-before-renewing', title: 'Renewal questions' }, '/health/group-health'));
    assert.ok(!isHealthHeldPost({ slug: 'winter-storm', title: 'Winter storms', category: 'personal' }, '/personal/home'));
  });

  test('quoteCtaLabel (held health heroes): the right article (CONV-04)', () => {
    assert.equal(quoteCtaLabel('Health Insurance'), 'Get a Health Insurance Quote');
    assert.equal(quoteCtaLabel('Individual Health'), 'Get an Individual Health Quote');
    assert.equal(quoteCtaLabel('Medicare'), 'Request a Medicare Plan Review', 'Medicare: consultative, not an official review (42 CFR 1003.600)');
    assert.equal(quoteCtaLabel('Auto Insurance'), 'Get an Auto Insurance Quote');
    assert.equal(quoteCtaLabel('Universal Life'), 'Get a Universal Life Quote');
    assert.equal(quoteCtaLabel('Usage-Based Auto'), 'Get a Usage-Based Auto Quote');
  });

  test('the inline form button says "Get a Quote"', () => {
    assert.match(renderInlineForm('x', {}), /<button type="submit">Get a Quote<\/button>/);
    assert.match(renderInlineForm('x', {}, { held: true }), /<button type="submit">Get Quote<\/button>/, 'held health line form (PR #63)');
  });
});

describe('built pages', () => {
  const MEDICARE_GUIDE = 'blog/medicare-enrollment-guide.html';
  const files = htmlFiles(path.join(ROOT, 'build'));
  const rel = (f) => path.relative(path.join(ROOT, 'build'), f).split(path.sep).join('/');
  // Health pages, found without scripts/lib/health-hold.js (so a gap in its rule
  // fails here): every page under health/, and every blog page whose band quotes
  // a health product or line, or whose file name names a health topic.
  const HEALTH_PRODUCTS = new Set(JSON.parse(read('data/products.json')).health.map((p) => p.id));
  const healthBlog = (r, html) => {
    if (!r.startsWith('blog/')) return false;
    if (/\b(medicare|medicaid|kynect|health)\b/.test(r.replace(/[-/.]/g, ' '))) return true;
    const q = /class="cta-banner"[\s\S]*?href="\/intake\/\?(product|line)=([a-z0-9-]+)"/.exec(html);
    return Boolean(q && (q[1] === 'line' ? q[2] === 'health' : HEALTH_PRODUCTS.has(q[2])));
  };
  const isHealthPage = (r, html) => r.startsWith('health/') || healthBlog(r, html);

  test('no contact-pair marker is left unfilled', () => {
    for (const f of files) assert.equal(fs.readFileSync(f, 'utf8').includes(CONTACT_PAIR_MARKER), false, rel(f));
  });

  test('call and text in the first viewport: About and every generated page hero (health held) carries the pair', () => {
    const generated = /^(personal|commercial|life|insurance|industries|carriers)\//;
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      if (!(generated.test(r) || r === 'about/index.html')) continue;
      const hero = heroOf(fs.readFileSync(f, 'utf8'));
      if (!hero) continue;
      n++;
      assert.equal(count(hero, 'class="contact-pair"'), 1, r);
      assert.deepEqual(hrefs(hero).filter((h) => /^(tel|sms):/.test(h)), ['tel:+15024135335', 'sms:+15024135335'], r);
      for (const label of buttonLabels(hero)) assert.equal(label, 'Get a Quote', `${r}: hero button "${label}"`);
    }
    assert.ok(n > 80, `${n} heroes checked`);
  });

  test('no "Or Text" button and no Call button beside the pair anywhere', () => {
    for (const f of files) {
      const html = fs.readFileSync(f, 'utf8');
      assert.doesNotMatch(html, /class="btn [^"]*"[^>]*>\s*Or Text\s*</i, rel(f));
      assert.doesNotMatch(html, /class="btn [^"]*"[^>]*>Call \(502\) 413-5335</, rel(f));
    }
  });

  test('CTA bands on generated pages: "Get a Quote", at most "Review my coverage", the number once', () => {
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      if (!/^(personal|commercial|life|health|insurance|industries|carriers|blog)\//.test(r)) continue;
      const html = fs.readFileSync(f, 'utf8');
      if (isHealthPage(r, html)) continue; // held: see the health test below
      assert.doesNotMatch(html, /<button type="submit">Get Quote<\/button>/, `${r}: inline form says "Get a Quote"`);
      for (const band of bandsOf(html)) {
        n++;
        const labels = buttonLabels(band);
        assert.equal(labels[0], 'Get a Quote', r);
        assert.ok(labels.length <= 2 && labels.slice(1).every((l) => l === 'Review my coverage'), `${r}: ${labels.join(' / ')}`);
        assert.equal(count(band.replace(/aria-label="[^"]*"/g, ''), NUMBER), 1, `${r}: the number once`);
      }
    }
    assert.ok(n > 150, `${n} bands`);
  });

  test('home: the hero is held while hero-cta-v2 runs (D1); the closing band has the pair', () => {
    const hero = heroOf(read('build/index.html'));
    const actions = /<div class="hero__actions">\s*([\s\S]*?)\s*<\/div>/.exec(hero)[1].split('\n').map((l) => l.trim()).join('\n');
    // Byte-for-byte the two buttons on main: the tested one and its sibling.
    assert.equal(actions, [
      '<a href="/intake/?src=hero" class="btn btn--primary btn--lg" data-ab-test="hero-cta" data-i18n="hero.cta_quote">Get a Quote</a>',
      '<a href="/about/" class="btn btn--outline-white btn--lg" data-i18n="hero.cta_about">Learn About Us</a>',
    ].join('\n'));
    assert.equal(count(hero, 'contact-pair'), 0, 'no pair in the tested hero until the test ends');
    assert.match(read('src/js/app.js'), /'hero-cta-v2': \{/, 'when hero-cta-v2 ends, add the pair to the home hero and update this test');
    assert.equal(count(bandsOf(read('build/index.html')).join(''), 'class="contact-pair"'), 1, 'the closing band has the pair');
  });

  test('health line is held (PR #63): their own quote label, no new pair', () => {
    assert.deepEqual([...HEALTH_HELD_LINES], ['health']);
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      if (!r.startsWith('health/')) continue;
      const hero = heroOf(fs.readFileSync(f, 'utf8'));
      if (!hero) continue;
      n++;
      assert.equal(count(hero, 'contact-pair'), 0, r);
      assert.doesNotMatch(hero, /href="(tel|sms):/, r);
      const labels = buttonLabels(hero);
      assert.equal(labels.length, 1, r);
      assert.match(labels[0], r === 'health/medicare.html' ? /^Request a Medicare Plan Review$/ : /^Get an? .+ Quote$/, r);
    }
    assert.ok(n >= 8, `${n} health heroes`);
    assert.equal(buttonLabels(heroOf(read('build/health/medicare.html')))[0], 'Request a Medicare Plan Review');
    assert.equal(buttonLabels(heroOf(read('build/health/index.html')))[0], 'Get a Health Insurance Quote');
    // The Medicare guide and the other health posts were retired 2026-12-14 (health is a
    // request funnel, not a knowledge base); their URLs redirect to the health pages.
    assert.ok(!fs.existsSync(path.join(ROOT, 'build', MEDICARE_GUIDE)), 'the Medicare guide is retired');
  });

  test('every health page keeps its pre-batch CTA band (PR #63): health line and health-topic posts', () => {
    const seen = { line: [], blog: [] };
    for (const f of files) {
      const r = rel(f);
      const html = fs.readFileSync(f, 'utf8');
      if (!isHealthPage(r, html) || r === MEDICARE_GUIDE) continue;
      for (const band of bandsOf(html)) {
        assert.equal(count(band, 'contact-pair'), 0, `${r}: no new pair in a held band`);
        assert.equal(count(band, 'Review my coverage'), 0, `${r}: no new label in a held band`);
        const labels = buttonLabels(band);
        if (r.startsWith('health/')) {
          seen.line.push(r);
          // Medicare (2026-12): consultative labels, not a quote (42 CFR 1003.600; owner: "we consult").
          assert.deepEqual(labels, r === 'health/medicare.html' ? ['Request a Medicare Plan Review', 'Ask a Question'] : ['Get a Quote', r === 'health/index.html' ? 'Request a Coverage Review' : 'Request a Review'], r);
          assert.deepEqual(hrefs(/<div class="contact-methods">[\s\S]*?<\/div>/.exec(band)[0]), ['tel:+15024135335', 'sms:+15024135335', 'mailto:hello@thewayagency.com'], r);
          if (html.includes('class="inline-quote-form"')) assert.match(html, r === 'health/medicare.html' ? /<button type="submit">Send My Request<\/button>/ : /<button type="submit">Get Quote<\/button>/, `${r}: held form label`);
        } else {
          seen.blog.push(r);
          assert.deepEqual(labels, ['Get a Quote', 'Contact Us'], r);
          assert.doesNotMatch(band, /href="(tel|sms):/, `${r}: no call/text added to a held post`);
        }
      }
    }
    assert.ok(seen.line.length >= 8, `${seen.line.length} health line bands`);
    for (const slug of ['medicare-open-enrollment-2027', 'medicare-enrollment-guide-louisville-2026', 'group-health-insurance-small-business-kentucky']) {
      assert.ok(!seen.blog.includes(`blog/${slug}.html`), `${slug} retired (2026-12-14)`);
    }
  });

  test('every other "Get a Quote" band ends with the pair; "Contact Us" only where the system is held', () => {
    const LEGAL = ['privacy', 'terms', 'disclosures', 'privacy-notice', 'ai-disclosure', 'information-security'].map((n) => `${n}.html`);
    const CAREERS = /^about\/careers(\.html|\/(intern|pc-insurance-agent|employee-benefits-leader)\.html)$/;
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      const html = fs.readFileSync(f, 'utf8');
      const held = isHealthPage(r, html);
      for (const band of bandsOf(html)) {
        const labels = buttonLabels(band);
        if (labels.includes('Contact Us')) assert.ok(LEGAL.includes(r) || CAREERS.test(r) || held, `${r}: "Contact Us" in a band`);
        if (labels[0] !== 'Get a Quote' || LEGAL.includes(r) || held) continue;
        n++;
        assert.equal(count(band, 'class="contact-pair"'), 1, `${r}: band without the pair`);
      }
    }
    assert.ok(n > 160, `${n} bands`);
    assert.equal(count(read('build/login.html'), 'class="contact-pair"'), 1, 'login band');
  });

  test('blog mid-post quote box: the system\'s "Get a Quote" button; health-topic posts held (PR #63)', () => {
    // The blog batch (DES-11, VIS-17) moved the box into .blog-inline-cta; its first link is the quote button.
    const MID = /<div class="blog-inline-cta">\s*<p class="blog-inline-cta__title">(?:Need help with|Questions about) [^<]*\?<\/p>[\s\S]*?<p class="blog-inline-cta__actions">(<a [^>]*>[^<]*<\/a>)/;
    const seen = { system: 0, held: [] };
    for (const f of files) {
      const r = rel(f);
      const html = fs.readFileSync(f, 'utf8');
      if (isHealthPage(r, html)) {
        const m = MID.exec(html);
        if (!m) continue;
        seen.held.push(r);
        assert.match(m[1], /^<a href="[^"]*" style="[^"]*text-transform:uppercase[^"]*">Send a Request<\/a>$/, `${r}: held mid-post button (no "free" offer on health, 2026-12)`);
        continue;
      }
      // The off-system button label anywhere outside the held health pages (the home
      // hero's A/B arm sets its text from app.js, never in the built HTML). Title case
      // is the button label; "Get a free quote" as a link inside a sentence is post copy.
      assert.doesNotMatch(html, />\s*Get a Free Quote\s*</, `${r}: "Get a Free Quote" outside the health hold`);
      const m = MID.exec(html);
      if (!m) continue;
      seen.system++;
      assert.match(m[1], /^<a href="\/intake\/[^"]*" class="btn btn--primary">Get a Quote<\/a>$/, `${r}: ${m[1]}`);
    }
    assert.ok(seen.system > 40, `${seen.system} posts on the system button`);
    // Health posts were retired 2026-12-14; any health-topic post left keeps the held box.
    assert.ok(seen.held.length >= 0, `${seen.held.length} held health posts`);
  });

  test('card links: "Learn more" / "Read article" only as a cue inside a whole-card link, never a bare link', () => {
    // VIS-15 "make whole cards the link": the card is the <a>, so its accessible name
    // is the card title and text; a lone "Learn more" link would be a generic name.
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      const html = fs.readFileSync(f, 'utf8');
      for (const m of html.matchAll(/<span class="card__link">\s*(Learn more|Read article)/g)) {
        n++;
        const before = html.slice(0, m.index);
        const open = before.lastIndexOf('<a ');
        assert.ok(open > before.lastIndexOf('</a>'), `${r}: "${m[1]}" outside a link`);
        assert.match(html.slice(open, html.indexOf('>', open) + 1), /class="card\b/, `${r}: "${m[1]}" inside a link that is not the card`);
      }
      assert.doesNotMatch(html, /<a [^>]*>\s*(Learn more|Read article|Read more)\s*(<svg[\s\S]*?<\/svg>)?\s*<\/a>/i, `${r}: a bare generic link`);
    }
    // About 170 since the blog batch (DES-11, VIS-16) dropped the "Read article" cue from the
    // index cards and turned each post's related-article cards into a list.
    assert.ok(n > 150, `${n} card cues`);
  });

  test('claims page: one pair per intent (filing, then policy help); the hero keeps its claims call', () => {
    const html = read('build/about/claims.html');
    const pairs = [...html.matchAll(/<div class="contact-pair">/g)].length;
    assert.equal(pairs, 2);
    assert.match(html, /<div class="container text-center" style="max-width:640px;">[\s\S]*?We are a phone call away[\s\S]*?<div class="contact-pair">/);
    assert.match(html, /<section class="section" id="policy-help">[\s\S]*?<div class="contact-pair">[\s\S]*?<\/section>/);
    assert.doesNotMatch(html, /justify-content:center;margin-bottom:var\(--space-xl\);"><div class="contact-pair">/, 'no inline wrapper: .text-center centres the pair');
    assert.match(heroOf(html) || html, /<a href="tel:\+15024135335" class="btn btn--primary btn--lg">Call to File a Claim<\/a>/);
    assert.match(read('src/pages/about/claims.html'), /Deliberately claims-specific \(VIS-15 exception\)/);
    // The hero pair joins the CTA system: one width, stacked full width on phones, no inline flex wrapper.
    assert.match(heroOf(html) || html, /<div class="hero__actions hero__actions--equal">\s*<a href="tel:/);
    assert.doesNotMatch(read('src/pages/about/claims.html'), /<p class="policy-help__confirm" style=/, 'the E&O line is styled by components.css');
    assert.match(read('src/css/components.css'), /\.policy-help__confirm\{[^}]*font-size:var\(--text-base\)/);
  });

  test('hand-made blog bands that invite a coverage review keep "Review my coverage" as their secondary', () => {
    for (const slug of ['after-car-accident-kentucky', 'tornado-season', 'understanding-deductibles', 'winter-storm']) {
      const bands = bandsOf(read(`build/blog/${slug}.html`));
      assert.ok(bands.some((b) => buttonLabels(b).join(' / ') === 'Get a Quote / Review my coverage'), slug);
    }
  });
});

describe('CSS', () => {
  const css = read('src/css/components.css');
  test('phones: full-width CTA buttons (the held home hero excepted); the pair splits into two equal targets', () => {
    const m = /@media\(max-width:600px\)\{([\s\S]*?)\n\}/.exec(css.slice(css.indexOf('/* ── CTA groups')));
    assert.ok(m, 'phone block');
    const block = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
    assert.match(block, /\.cta-banner__actions\{flex-direction:column;align-items:stretch\}/);
    assert.match(block, /\.cta-banner__actions \.btn\{width:100%\}/);
    // Heroes stretch too, except the home hero held for hero-cta-v2 (D1): its own
    // rule, so a browser without :has() drops only that rule.
    const HELD = ':not(:has([data-ab-test="hero-cta"]))';
    assert.ok(block.includes(`.hero__actions${HELD}{flex-direction:column;align-items:stretch}`), 'hero stack excludes the held hero');
    assert.ok(block.includes(`.hero__actions${HELD} .btn{width:100%}`), 'hero buttons stretch except the held hero');
    for (const [, prelude] of block.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      for (const sel of prelude.split(',').map((x) => x.trim())) {
        if (sel.startsWith('.hero__actions')) assert.ok(sel.startsWith(`.hero__actions${HELD}`), `unscoped hero rule: ${sel}`);
      }
      if (prelude.includes(':has(')) assert.equal(prelude.split(',').length, 1, `a :has() selector shares a list: ${prelude}`);
    }
    assert.match(m[1], /\.contact-pair__btn\{flex:1 1 0;min-width:0\}/);
    assert.match(css, /\.contact-pair__btn\{[^}]*min-height:44px/);
  });
});
