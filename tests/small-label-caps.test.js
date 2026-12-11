/**
 * BEN-15: capitals for small labels only (site review 2026-12, from the held
 * "direction" batch, PR #147). Buttons and navigation are set as written, in
 * every stylesheet and in the inline styles the builders and the blog generator
 * print; upper case stays on the small labels (eyebrows, the carrier and footer
 * headings, badges, the blog index card labels). The home hero-cta-v2 A/B labels
 * are untouched (tests/cta-label.test.js holds them).
 *
 * Source checks only (src/ and scripts/), no build needed.
 *
 *   node --test tests/small-label-caps.test.js
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const COMP = noComments(read('src/css/components.css'));
const LEADGEN = noComments(read('src/css/leadgen.css'));

// One rule body by its exact selector (the first match).
const rule = (css, sel) => {
  const m = css.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : null;
};

describe('capitals for small labels only (BEN-15)', () => {
  test('buttons and navigation links are set as written', () => {
    const btn = rule(COMP, '.btn');
    const nav = rule(COMP, '.nav__link');
    assert.ok(btn && nav, 'the .btn and .nav__link rules');
    assert.doesNotMatch(btn, /text-transform/);
    assert.doesNotMatch(nav, /text-transform/);
    // Sentence case needs no wide tracking.
    assert.match(btn, /letter-spacing:\.01em/);
    assert.doesNotMatch(nav, /letter-spacing/);
  });

  test('the sticky bar, the inline quote submit, the wizard next button and the exit-popup submit are set as written', () => {
    for (const sel of ['.inline-quote-form button[type="submit"]', '.wizard-next', '.sticky-cta__link', '.exit-popup__submit']) {
      const body = rule(LEADGEN, sel);
      assert.ok(body, `${sel} rule`);
      assert.doesNotMatch(body, /text-transform|letter-spacing/, sel);
    }
    // Without capitals the sticky bar's labels move up to the small-text size.
    assert.match(rule(LEADGEN, '.sticky-cta__link'), /font-size:\s*var\(--text-sm\)/);
  });

  test('upper case in every shared stylesheet is on small labels only', () => {
    // .blog-feature__place and .blog-cat: the small place and category labels on blog index cards (DES-11).
    // .ky-table td::before: the column name above each cell of the Kentucky rules table on a phone (AEO-08).
    const allowed = ['.hero__eyebrow', '.carriers__label', '.footer__heading', '.section-header__eyebrow', '.badge', '.blog-feature__place', '.blog-cat', '.ky-table td::before'];
    const files = fs.readdirSync(path.join(ROOT, 'src/css')).filter((f) => f.endsWith('.css'));
    assert.ok(files.includes('leadgen.css') && files.length >= 4, files.join(' '));
    for (const f of files) {
      const css = noComments(read(`src/css/${f}`));
      const sels = [...css.matchAll(/([^{}]+)\{[^}]*text-transform:\s*uppercase/g)].map((m) => m[1].trim());
      for (const sel of sels) assert.ok(allowed.includes(sel), `${f}: ${sel} is upper-cased`);
    }
  });

  test('no button or link is upper-cased inline by a builder, the blog generator or a page', () => {
    const sources = [];
    const add = (dir, ext) => {
      for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name);
        if (e.isDirectory()) add(rel, ext);
        else if (e.name.endsWith(ext)) sources.push(rel);
      }
    };
    add('scripts', '.js');
    add('src', '.html');
    const bad = [];
    for (const rel of sources) {
      let text = read(rel);
      // The health posts' mid-post button keeps its pre-batch look until the licensed health
      // signer clears health copy (PR #63): the healthPost branch of injectMidPostCTA.
      if (rel === path.join('scripts', 'generate-blog.js')) text = text.replace(/if \(healthPost\) \{[\s\S]*?\} else \{/, '');
      for (const m of text.matchAll(/<(a|button)\b[^>]*style="[^"]*text-transform:\s*uppercase[^>]*>/g)) bad.push(`${rel}: ${m[0].slice(0, 80)}`);
    }
    assert.deepEqual(bad, []);
  });

  test('the mid-post quote button in generated posts is the system button', () => {
    const src = read('scripts/generate-blog.js');
    const i = src.indexOf('function injectMidPostCTA');
    assert.ok(i >= 0, 'injectMidPostCTA');
    // Health posts keep their pre-batch box until PR #63 (the healthPost branch); every other post gets the system button.
    const body = src.slice(i, src.indexOf('\n}\n', i)).replace(/if \(healthPost\) \{[\s\S]*?\} else \{/, '');
    assert.match(body, /<a href="\$\{href\}" class="btn btn--primary">/);
    assert.doesNotMatch(body, /linear-gradient|text-transform/);
  });
});
