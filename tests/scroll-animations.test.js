/**
 * No content waits for a scroll event to appear (VIS-06; PERF-04, above-the-fold
 * spec Step 1.5).
 *
 * initScrollAnimations() used to set opacity:0 and translateY(20px) on every
 * .card, .step, .testimonial-card, .section-header and .lob-card below the fold
 * and fade them in when an IntersectionObserver fired. It failed closed: link
 * previews, print, anchor jumps and screenshot tools saw blank bands where the
 * reviews and the "why us" cards should be. The reveal is gone; every section
 * paints with the page. (The homepage hero-cta hold is a separate, documented
 * A/B exception, guarded in tests/hero-css.test.js.)
 *
 * Drives the real src/js/app.js (with attribution.js prepended, as the build does) in
 * jsdom. jsdom has no layout, so each element's top comes from a data-top attribute.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const APP_SRC = fs.readFileSync(path.join(ROOT, 'src', 'js', 'app.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'src', 'js', 'attribution.js'), 'utf8') + '\n;\n' + APP_SRC;

const PAGE = `<!DOCTYPE html><html><head></head><body>
  <section class="hero"><h1 class="hero__title">Title</h1></section>
  <div class="section-header" id="head-in-view" data-top="420"></div>
  <div class="card" id="card-in-view" data-top="600"></div>
  <div class="card" id="card-scrolled-past" data-top="-900"></div>
  <div class="card" id="card-below" data-top="1900"></div>
  <div class="step" id="step-below" data-top="2600"></div>
  <div class="testimonial-card" id="review-below" data-top="3200"></div>
  <a class="lob-card" id="lob-below" data-top="3600"></a>
</body></html>`;

async function loadApp({ reduce = false } = {}) {
  const observed = [];
  const dom = new JSDOM(PAGE, {
    url: 'https://www.thewayagency.com/insurance/owensboro-ky',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, 'innerHeight', { value: 800, configurable: true });
      Object.defineProperty(w, 'innerWidth', { value: 1366, configurable: true });
      w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ chatEnabled: false }) });
      w.matchMedia = (q) => ({ matches: reduce && /prefers-reduced-motion:\s*reduce/.test(q), addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.IntersectionObserver = class {
        constructor(cb, opts) { this.opts = opts || {}; }
        observe(el) { observed.push({ id: el.id, rootMargin: this.opts.rootMargin }); }
        unobserve() {}
        disconnect() {}
      };
      w.Element.prototype.getBoundingClientRect = function () {
        const top = Number(this.getAttribute('data-top') || 0);
        return { top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top };
      };
      w.scrollTo = () => {};
    },
  });
  const w = dom.window;
  w.eval(APP); // like a script at the end of <body>: DOMContentLoaded has not fired yet
  await new Promise((resolve) => {
    if (w.document.readyState === 'complete') return resolve();
    w.addEventListener('load', () => resolve());
  });
  await new Promise((r) => setTimeout(r, 20));
  return { w, observed };
}

const REVEALED = '.card, .step, .testimonial-card, .section-header, .lob-card';

describe('no scroll reveal (VIS-06)', () => {
  for (const reduce of [false, true]) {
    test(`no section is hidden or moved, in view or below the fold${reduce ? ' (reduced motion)' : ''}`, async () => {
      const { w, observed } = await loadApp({ reduce });
      try {
        for (const el of w.document.querySelectorAll(REVEALED)) {
          assert.equal(el.style.opacity, '', `${el.id} was hidden`);
          assert.equal(el.style.transform, '', `${el.id} was moved`);
        }
        const ids = new Set([...w.document.querySelectorAll(REVEALED)].map((el) => el.id));
        assert.deepEqual(observed.filter((o) => ids.has(o.id)), [], 'a section is waiting on an IntersectionObserver');
        assert.doesNotMatch(w.document.head.innerHTML, /animate-in/, 'the reveal stylesheet is still injected');
      } finally { w.close(); }
    });
  }

  test('app.js carries no reveal code', () => {
    assert.doesNotMatch(APP_SRC, /initScrollAnimations|animate-in|translateY\(20px\)/);
  });

  test('no stylesheet hides the revealed components at rest', () => {
    for (const f of ['base.css', 'components.css', 'leadgen.css', 'blog.css']) {
      const css = fs.readFileSync(path.join(ROOT, 'src', 'css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (!/\.(card|step|testimonial-card|section-header|lob-card)\b/.test(m[1])) continue;
        assert.doesNotMatch(m[2], /(^|;)opacity:\s*0(?![.\d])/, `${f}: ${m[1].trim()} starts hidden`);
      }
    }
  });
});
