/**
 * One CTA system (VIS-15, UX-01, BEN-08): a primary "Get a Quote" button, at most
 * one secondary ("Review my coverage"), then the call + text pair, "Call or text
 * (502) 413-5335" with two equal tap targets and the number shown once. Heroes of
 * the home page, About and every generated page carry the pair, so call and text
 * are in the first viewport; no "Call (502) 413-5335" button beside an "Or Text"
 * button, no second copy of the number under the buttons.
 *
 * (This file used to test quoteCtaLabel's "a"/"an" grammar, CONV-04. The heroes
 * now all read "Get a Quote", so that helper is gone; validate-build check 7f
 * still fails a "Get a Auto ..." label anywhere.)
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
const { renderHero, renderCTA, renderInlineForm } = require('../scripts/builders/pages');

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

  test('the inline form button says "Get a Quote"', () => {
    assert.match(renderInlineForm('x', {}), /<button type="submit">Get a Quote<\/button>/);
  });
});

describe('built pages', () => {
  const files = htmlFiles(path.join(ROOT, 'build'));
  const rel = (f) => path.relative(path.join(ROOT, 'build'), f).split(path.sep).join('/');

  test('no contact-pair marker is left unfilled', () => {
    for (const f of files) assert.equal(fs.readFileSync(f, 'utf8').includes(CONTACT_PAIR_MARKER), false, rel(f));
  });

  test('call and text in the first viewport: home, About and every generated page hero carries the pair', () => {
    const generated = /^(personal|commercial|life|health|insurance|industries|carriers)\//;
    let n = 0;
    for (const f of files) {
      const r = rel(f);
      if (!(generated.test(r) || r === 'index.html' || r === 'about/index.html')) continue;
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

  test('home: the hero-cta A/B button is untouched; "Learn About Us" gave way to the pair (BEN-08)', () => {
    const hero = heroOf(read('build/index.html'));
    assert.match(hero, /<a href="\/intake\/\?src=hero" class="btn btn--primary btn--lg" data-ab-test="hero-cta" data-i18n="hero\.cta_quote">Get a Quote<\/a>/);
    assert.doesNotMatch(hero, /Learn About Us/);
    assert.equal(count(bandsOf(read('build/index.html')).join(''), 'class="contact-pair"'), 1, 'the closing band has the pair');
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
