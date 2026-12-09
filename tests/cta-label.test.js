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
 * - the health line's heroes and the Medicare guide's band, until the licensed
 *   health signer acts on health copy (sage-server PR #63);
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
const { renderHero, renderCTA, renderInlineForm, quoteCtaLabel, HERO_HELD_LINES } = require('../scripts/builders/pages');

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

  test('quoteCtaLabel (held health heroes): the right article (CONV-04)', () => {
    assert.equal(quoteCtaLabel('Health Insurance'), 'Get a Health Insurance Quote');
    assert.equal(quoteCtaLabel('Individual Health'), 'Get an Individual Health Quote');
    assert.equal(quoteCtaLabel('Medicare'), 'Get a Medicare Quote');
    assert.equal(quoteCtaLabel('Auto Insurance'), 'Get an Auto Insurance Quote');
    assert.equal(quoteCtaLabel('Universal Life'), 'Get a Universal Life Quote');
    assert.equal(quoteCtaLabel('Usage-Based Auto'), 'Get a Usage-Based Auto Quote');
  });

  test('the inline form button says "Get a Quote"', () => {
    assert.match(renderInlineForm('x', {}), /<button type="submit">Get a Quote<\/button>/);
  });
});

describe('built pages', () => {
  const MEDICARE_GUIDE = 'blog/medicare-enrollment-guide.html';
  const files = htmlFiles(path.join(ROOT, 'build'));
  const rel = (f) => path.relative(path.join(ROOT, 'build'), f).split(path.sep).join('/');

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
      if (MEDICARE_GUIDE === r) continue; // held: see the health test below
      for (const band of bandsOf(fs.readFileSync(f, 'utf8'))) {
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

  test('health line and the Medicare guide are held (PR #63): their own quote label, no new pair', () => {
    assert.deepEqual([...HERO_HELD_LINES], ['health']);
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
      assert.match(labels[0], /^Get an? .+ Quote$/, r);
    }
    assert.ok(n >= 8, `${n} health heroes`);
    assert.equal(buttonLabels(heroOf(read('build/health/medicare.html')))[0], 'Get a Medicare Quote');
    assert.equal(buttonLabels(heroOf(read('build/health/index.html')))[0], 'Get a Health Insurance Quote');
    const band = bandsOf(read(`build/${MEDICARE_GUIDE}`)).join('');
    assert.deepEqual(buttonLabels(band), ['Get a Quote', 'Ask a Question']);
    assert.equal(count(band, 'contact-pair'), 0);
  });

  test('every other "Get a Quote" band ends with the pair; "Contact Us" only where the system is held', () => {
    const LEGAL = ['privacy', 'terms', 'disclosures', 'privacy-notice', 'ai-disclosure', 'information-security'].map((n) => `${n}.html`);
    const CAREERS = /^about\/careers(\.html|\/(intern|pc-insurance-agent|employee-benefits-leader)\.html)$/;
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      for (const band of bandsOf(fs.readFileSync(f, 'utf8'))) {
        const labels = buttonLabels(band);
        if (labels.includes('Contact Us')) assert.ok(LEGAL.includes(r) || CAREERS.test(r), `${r}: "Contact Us" in a band`);
        if (labels[0] !== 'Get a Quote' || LEGAL.includes(r) || r === MEDICARE_GUIDE) continue;
        n++;
        assert.equal(count(band, 'class="contact-pair"'), 1, `${r}: band without the pair`);
      }
    }
    assert.ok(n > 160, `${n} bands`);
    assert.equal(count(read('build/login.html'), 'class="contact-pair"'), 1, 'login band');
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
  });
});

describe('CSS', () => {
  const css = read('src/css/components.css');
  test('phones: full-width CTA buttons; the pair splits into two equal targets', () => {
    const m = /@media\(max-width:600px\)\{([\s\S]*?)\n\}/.exec(css.slice(css.indexOf('/* ── CTA groups')));
    assert.ok(m, 'phone block');
    assert.match(m[1], /\.hero__actions \.btn,\.cta-banner__actions \.btn\{width:100%\}/);
    assert.match(m[1], /\.contact-pair__btn\{flex:1 1 0;min-width:0\}/);
    assert.match(css, /\.contact-pair__btn\{[^}]*min-height:44px/);
  });
});
