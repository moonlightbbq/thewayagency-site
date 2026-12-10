/**
 * Turnstile on demand (SEO-04, site review 2026-12): Cloudflare's api.js, and the
 * ~1.8 MB challenge a rendered widget downloads, load on the first use of a form,
 * never at page entry, and every submit still waits for a token.
 *
 * Drives src/js/turnstile-on-demand.js and the real /intake/ page in jsdom. jsdom
 * never fetches the script, so the tests play Cloudflare's part: they install a
 * stub window.turnstile and fire the tag's load event. Synthetic values only.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const MODULE = fs.readFileSync(path.join(ROOT, 'src/js/turnstile-on-demand.js'), 'utf8');
const ATTR_TAG = '<script src="/src/js/attribution.js"></script>';
const HTML = fs.readFileSync(path.join(ROOT, 'src/intake.html'), 'utf8');
assert.ok(HTML.includes(ATTR_TAG), 'intake.html no longer loads attribution.js the way this test inlines it');
// attribution.js inlined, as the page runs it (it carries the hand-off reader).
// A deferred script runs after the whole page has parsed, before DOMContentLoaded.
// jsdom fetches no subresources, so the test drops the tag and inlines the module at
// the end of <body>: every page script runs first, as in a browser, and one that looked
// for TWA_TURNSTILE at parse time fails here too.
const LOADER_TAG = '<script src="/src/js/turnstile-on-demand.js" defer></script>';
function withLoader(html, rel) {
  assert.equal(html.split(LOADER_TAG).length, 2, `${rel}: one deferred loader tag`);
  const out = html.replace(LOADER_TAG, '');
  const end = out.lastIndexOf('</body>');
  return out.slice(0, end) + '<script>' + MODULE + '</script>' + out.slice(end);
}
const INTAKE = withLoader(HTML.replace(ATTR_TAG, '<script>' + fs.readFileSync(path.join(ROOT, 'src/js/attribution.js'), 'utf8') + '</script>'), 'src/intake.html');
const SITEKEY = 'test-key-test-key-test-key';
const TOKEN = 'test-token-test-token-test-token-test-token';
const API = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 3000) {
  for (let t = 0; t < ms; t += 10) { if (fn()) return; await sleep(10); }
  assert.fail(`timed out waiting for ${what}`);
}
const tags = (w) => [...w.document.querySelectorAll('script[src^="https://challenges.cloudflare.com/turnstile/"]')];
// Cloudflare's part: api.js arrives and defines window.turnstile.
function arrive(w, renders = [], { token = TOKEN } = {}) {
  w.turnstile = {
    render(sel, opts) { renders.push(typeof sel === 'string' ? sel : '(element)'); if (token) setTimeout(() => opts.callback(token), 0); return 'w' + renders.length; },
    reset() {},
  };
  for (const s of tags(w)) s.dispatchEvent(new w.Event('load'));
  return renders;
}

function bare() {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><form id="f"><input id="a"><button id="b">Send</button></form><p id="outside">x</p></body></html>', { runScripts: 'outside-only', url: 'https://www.thewayagency.com/contact' });
  dom.window.eval(MODULE);
  return dom.window;
}

describe('src/js/turnstile-on-demand.js', () => {
  test('adds no script until the form is used, then exactly one async api.js tag', async () => {
    const w = bare();
    try {
      let ready = 0;
      w.TWA_TURNSTILE.loadOnFirstUse(w.document.getElementById('f'), () => { ready++; });
      w.document.getElementById('outside').dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
      assert.equal(tags(w).length, 0, 'a tap outside the form loads nothing');
      w.document.getElementById('a').dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
      w.document.getElementById('a').dispatchEvent(new w.Event('input', { bubbles: true }));
      assert.equal(tags(w).length, 1);
      assert.equal(tags(w)[0].src, API);
      assert.equal(tags(w)[0].async, true);
      arrive(w);
      await until(() => ready === 1, 'onReady');
      w.document.getElementById('b').dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
      await sleep(20);
      assert.equal(ready, 1, 'onReady runs once');
      assert.equal(tags(w).length, 1, 'one request per page');
    } finally { w.close(); }
  });

  test('a key press or autofill input counts as first use too', async () => {
    for (const ev of ['keydown', 'input', 'pointerdown']) {
      const w = bare();
      try {
        w.TWA_TURNSTILE.loadOnFirstUse([w.document.getElementById('f')], () => {});
        w.document.getElementById('a').dispatchEvent(new w.Event(ev, { bubbles: true }));
        assert.equal(tags(w).length, 1, ev);
      } finally { w.close(); }
    }
  });

  test('load() shares a tag another script added (the chat check), and resolves once api.js is there', async () => {
    const w = bare();
    try {
      const s = w.document.createElement('script');
      s.src = API; s.async = true;
      w.document.head.appendChild(s);
      const p = w.TWA_TURNSTILE.load();
      assert.equal(tags(w).length, 1);
      arrive(w);
      assert.equal(await p, true);
      assert.equal(await w.TWA_TURNSTILE.load(), true);
    } finally { w.close(); }
  });

  test('a blocked api.js resolves false, and the next load() asks again', async () => {
    const w = bare();
    try {
      const p = w.TWA_TURNSTILE.load();
      tags(w)[0].dispatchEvent(new w.Event('error'));
      assert.equal(await p, false);
      assert.equal(tags(w).length, 0, 'the failed tag is removed');
      const again = w.TWA_TURNSTILE.load();
      assert.equal(tags(w).length, 1, 'a retry requests api.js again');
      arrive(w);
      assert.equal(await again, true);
    } finally { w.close(); }
  });
});

// ── /intake/ ────────────────────────────────────────────────────────────────
async function loadIntake({ prefill = false } = {}) {
  const posts = [];
  const dom = new JSDOM(INTAKE, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/intake/',
    beforeParse(w) {
      if (prefill) w.sessionStorage.setItem('twa_inline_prefill', JSON.stringify({ v: 1, at: Date.now(), name: 'Zz Ondemand', email: 'zz.ondemand@example.com', phone: '(555) 555-0123' }));
      w.fetch = (u, opts = {}) => {
        const url = String(u);
        if (opts.method === 'POST' && /\/api\/intake$/.test(url)) { posts.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, reference: 'R1' }) }); }
        if (url.includes('/api/config')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ turnstileSiteKey: SITEKEY }) });
        if (url.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ serviceStates: ['KY', 'IN', 'TN'], stateNames: { KY: 'Kentucky' } }) });
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
    },
  });
  const w = dom.window;
  await sleep(60);
  return { w, posts };
}

describe('/intake/ loads Turnstile on the first use of the form', () => {
  test('nothing from Cloudflare at page entry; the first focus loads api.js and mints the /track token', async () => {
    const { w } = await loadIntake();
    try {
      await sleep(100);
      assert.equal(tags(w).length, 0, 'no api.js before the visitor uses the form');
      w.document.getElementById('i_fname').dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
      assert.equal(tags(w).length, 1);
      const renders = arrive(w);
      await until(() => renders.includes('#turnstile-track'), 'the /track widget');
    } finally { w.close(); }
  });

  test('a visitor who arrives with the hand-off already filled in starts it at once', async () => {
    const { w } = await loadIntake({ prefill: true });
    try {
      assert.equal(w.document.getElementById('i_email').value, 'zz.ondemand@example.com');
      assert.equal(tags(w).length, 1);
    } finally { w.close(); }
  });

  test('a submit before any first use loads api.js and waits for the token: never posts without one', async () => {
    const { w, posts } = await loadIntake();
    try {
      const d = w.document;
      d.getElementById('i_fname').value = 'Zz';
      d.getElementById('i_lname').value = 'Ondemand';
      d.getElementById('i_email').value = 'zz.ondemand@example.com';
      d.getElementById('i_phone').value = '(555) 555-0123';
      w.eval("selectedProducts = ['auto']");
      assert.equal(tags(w).length, 0);
      const done = w.submitShort();
      await until(() => tags(w).length === 1, 'api.js requested by the submit');
      await sleep(30);
      assert.equal(posts.length, 0, 'no POST while Turnstile is still loading');
      arrive(w);
      await done;
      assert.equal(posts.length, 1);
      assert.equal(posts[0].cfToken, TOKEN);
    } finally { w.close(); }
  });
});

// ── /contact, /about/careers/apply and the giveaway pages ───────────────────
const WIDGET_PAGES = {
  'src/pages/contact.html': { form: 'contactForm', input: 'c_fname', url: '/contact' },
  'src/pages/about/careers/apply.html': { form: 'applyForm', input: 'apply-email', url: '/about/careers/apply' },
  // Giveaways run with the clock inside their window (snowball closed 2026-11-29,
  // boogi closes 2026-12-11); after the close a page renders no form and loads no
  // Turnstile (tested below).
  'src/pages/snowball-2026.html': { form: 'giveawayForm', url: '/snowball-2026', now: '2026-11-20T15:00:00Z' },
  'src/pages/boogi-bliss-advent-2026.html': { form: 'giveawayForm', url: '/boogi-bliss-advent-2026', now: '2026-12-05T15:00:00Z' },
};
function loadPage(rel, posts = [], { now = WIDGET_PAGES[rel].now } = {}) {
  const html = withLoader(fs.readFileSync(path.join(ROOT, rel), 'utf8'), rel);
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com' + WIDGET_PAGES[rel].url,
    beforeParse(w) {
      if (now) { const at = Date.parse(now); w.Date.now = () => at; }
      w.fetch = (u, opts = {}) => {
        if (opts.method === 'POST') posts.push(JSON.parse(opts.body));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, valid: true }) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      w.dataLayer = [];
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
    },
  });
  return dom.window;
}

describe('widget pages load Turnstile on the first use of their form', () => {
  for (const [rel, page] of Object.entries(WIDGET_PAGES)) {
    test(`${rel}: nothing at page entry; the first focus in the form loads api.js and renders the widget`, async () => {
      const w = loadPage(rel);
      try {
        await sleep(50);
        assert.equal(tags(w).length, 0, 'no api.js at page entry');
        const form = w.document.getElementById(page.form);
        const field = page.input ? w.document.getElementById(page.input) : form.querySelector('input:not([type=hidden])');
        field.dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
        assert.equal(tags(w).length, 1, 'api.js requested on first use');
        const renders = arrive(w);
        await until(() => renders.includes('#turnstile-container'), 'the widget');
      } finally { w.close(); }
    });
  }

  test('an ended giveaway (snowball-2026 after its close) loads no Turnstile at all', async () => {
    const w = loadPage('src/pages/snowball-2026.html', [], { now: '2026-12-09T15:00:00Z' });
    try {
      await sleep(50);
      assert.equal(w.document.getElementById('giveawayForm').style.display, 'none');
      w.document.querySelector('#giveawayForm input:not([type=hidden])').dispatchEvent(new w.FocusEvent('focusin', { bubbles: true }));
      await sleep(30);
      assert.equal(tags(w).length, 0);
    } finally { w.close(); }
  });

  test('/contact: a submit before any first use loads api.js and waits for the token before posting', async () => {
    const posts = [];
    const w = loadPage('src/pages/contact.html', posts);
    try {
      await sleep(50);
      const d = w.document;
      d.getElementById('c_fname').value = 'Zz';
      d.getElementById('c_lname').value = 'Ondemand';
      d.getElementById('c_email').value = 'zz.ondemand@example.com';
      d.getElementById('c_phone').value = '(555) 555-0123';
      d.getElementById('subject').value = 'quote';
      d.getElementById('contactForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
      await until(() => tags(w).length === 1, 'api.js requested by the submit');
      await sleep(30);
      assert.equal(posts.length, 0, 'no POST while Turnstile is still loading');
      arrive(w);
      await until(() => posts.length === 1, 'the POST');
      assert.equal(posts[0].cfToken, TOKEN);
    } finally { w.close(); }
  });
});
