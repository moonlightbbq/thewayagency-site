/**
 * The after-hours chat never opens itself, never takes focus and never takes the
 * visitor's keystrokes (CONV-01, above-the-fold spec Step 5).
 *
 * After hours, desktop used to open a 360x480 chat 3 s after load and move focus into
 * it, so typing on /contact landed in the chat. Now: no auto-open on any width, a
 * non-modal teaser instead, no teaser on form pages, focus moves only on a click, and
 * chatbot_opened is pushed only after a click.
 *
 * The teaser never covers the hero (site review 2026-12: UX-12, BEN-16, VIS-07,
 * DES-15): it shows only on wide, tall screens with a mouse (on a phone the chat
 * is docked in the sticky bar; a phone on its side or a touch-only tablet gets no
 * pill over its content), only once the visitor has scrolled past the hero, once per visit,
 * as a <button>, and the bubble carries no fake "unread" dot.
 *
 * Drives the real scripts, concatenated as the build does (business-hours.js +
 * attribution.js + app.js), in jsdom with an emulated clock.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const APP = ['src/js/business-hours.js', 'src/js/attribution.js', 'src/js/app.js'].map(read).join('\n;\n');

const AFTER_HOURS = '2026-10-04T02:00:00Z'; // Sat 22:00 ET (21:00 CT)
const IN_HOURS = '2026-10-06T16:00:00Z'; // Tue 12:00 ET
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadApp({ url = 'https://www.thewayagency.com/insurance/owensboro-ky', body = '', width = 1366, height = 900, touch = false, now = AFTER_HOURS, session = {} } = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body><section class="hero"><h1 class="hero__title">t</h1></section>${body}</body></html>`, {
    url, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v);
      Object.defineProperty(w, 'innerWidth', { value: width, configurable: true });
      Object.defineProperty(w, 'innerHeight', { value: height, configurable: true });
      w.fetch = (u) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(String(u).includes('/api/status') ? { chatEnabled: true } : {}) });
      // touch: a touch-only screen, as '(hover: none) and (pointer: coarse)' reports it.
      w.matchMedia = (q) => ({ matches: touch && /hover:\s*none/.test(q) && /pointer:\s*coarse/.test(q), addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.scrollTo = () => {};
      const D = w.Date;
      w.Date = class extends D {
        constructor(...a) { super(...(a.length ? a : [now])); }
        static now() { return new D(now).getTime(); }
      };
    },
  });
  const w = dom.window;
  w.eval(APP);
  await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r())));
  for (let i = 0; i < 50 && !w.document.querySelector('.twa-cb-bubble'); i++) await sleep(10);
  assert.ok(w.document.querySelector('.twa-cb-bubble'), 'chat bubble did not render');
  return w;
}
/**
 * Scroll the page. jsdom has no layout, so the hero's box is stubbed: by default
 * it has scrolled off the top (bottom <= 0) once scrollY passes its height.
 */
function scrollTo(w, y, { heroHeight = 600 } = {}) {
  Object.defineProperty(w, 'scrollY', { value: y, configurable: true });
  const hero = w.document.querySelector('.hero');
  if (hero) hero.getBoundingClientRect = () => ({ top: -y, bottom: heroHeight - y, left: 0, right: 0, width: 0, height: heroHeight });
  w.dispatchEvent(new w.Event('scroll'));
}
const panelOpen = (w) => w.document.querySelector('.twa-cb-panel').classList.contains('open');
const teaser = (w) => !!w.document.querySelector('.twa-cb-teaser');
const chatInput = (w) => w.document.querySelector('.twa-cb-panel input, .twa-cb-panel textarea');
const opened = (w) => (w.dataLayer || []).filter((e) => e && e.event === 'chatbot_opened');

describe('after-hours chat', () => {
  test('desktop: no auto-open, no focus and no teaser in the first viewport; the teaser shows once past the hero', async () => {
    const w = await loadApp();
    try {
      await sleep(3500);
      assert.equal(panelOpen(w), false);
      assert.notEqual(w.document.activeElement, chatInput(w));
      assert.equal(opened(w).length, 0, 'chatbot_opened without a click');
      assert.equal(teaser(w), false, 'teaser over the first viewport (hero CTAs)');
      scrollTo(w, 450); // past 400 px but the 600 px hero is still on screen
      assert.equal(teaser(w), false, 'teaser while the hero is still in view');
      scrollTo(w, 700);
      assert.equal(teaser(w), true);
      assert.equal(panelOpen(w), false);
      assert.notEqual(w.document.activeElement, w.document.querySelector('.twa-cb-teaser'), 'the teaser took focus');
    } finally { w.close(); }
  });

  test('the teaser is a button that opens the chat dialog; the bubble has no "unread" dot', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      const t = w.document.querySelector('.twa-cb-teaser');
      assert.equal(t.tagName, 'BUTTON');
      assert.equal(t.getAttribute('type'), 'button');
      assert.equal(t.getAttribute('aria-controls'), 'twaChatPanel');
      const bubble = w.document.querySelector('.twa-cb-bubble');
      assert.equal(bubble.querySelectorAll('span').length, 0, 'a badge element on the bubble');
      assert.equal(bubble.children.length, 1, 'the bubble holds only its icon');
    } finally { w.close(); }
  });

  test('once per visit: shown sets the session flag, and a page with the flag shows none', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      assert.equal(teaser(w), true);
      assert.equal(w.sessionStorage.getItem('twa_cb_teaser_seen'), '1');
    } finally { w.close(); }
    const w2 = await loadApp({ session: { twa_cb_teaser_seen: '1' } });
    try {
      scrollTo(w2, 900);
      assert.equal(teaser(w2), false);
    } finally { w2.close(); }
  });

  for (const width of [390, 768]) {
    test(`phone layout (${width} px): never a teaser, never an open panel`, async () => {
      const w = await loadApp({ width });
      try {
        await sleep(800);
        scrollTo(w, 1200);
        await sleep(50);
        assert.equal(teaser(w), false);
        assert.equal(panelOpen(w), false);
      } finally { w.close(); }
    });
  }

  for (const [name, opts] of [
    ['a phone on its side (844x390)', { width: 844, height: 390 }],
    ['a large phone on its side (932x430)', { width: 932, height: 430 }],
    ['a touch-only tablet in landscape (1180x820)', { width: 1180, height: 820, touch: true }],
  ]) {
    test(`${name}: no teaser pill over the content`, async () => {
      const w = await loadApp(opts);
      try {
        scrollTo(w, 1200);
        await sleep(50);
        assert.equal(teaser(w), false);
        assert.equal(panelOpen(w), false);
      } finally { w.close(); }
    });
  }

  test('the teaser CSS stays hidden on narrow, short and touch-only screens too (after a resize or rotation)', async () => {
    const w = await loadApp();
    try {
      const css = [...w.document.querySelectorAll('style')].map((s) => s.textContent).join('');
      assert.match(css, /@media\(max-width:768px\),\(max-height:500px\),\(hover:none\) and \(pointer:coarse\)\{\.twa-cb-teaser\{display:none\}\}/);
    } finally { w.close(); }
  });

  for (const [name, opts] of [
    ['/contact', { url: 'https://www.thewayagency.com/contact', body: '<form id="contactForm"><input id="c_fname"></form>' }],
    ['/contact.html', { url: 'https://www.thewayagency.com/contact.html' }],
    ['a page with an inline quote form', { body: '<form class="inline-quote-form"><input name="x"></form>' }],
    ['the careers application', { url: 'https://www.thewayagency.com/about/careers/apply', body: '<form id="applyForm"></form>' }],
    ['the giveaway', { url: 'https://www.thewayagency.com/forrest-frank-2026', body: '<form id="giveawayForm"></form>' }],
  ]) {
    test(`no teaser on ${name}`, async () => {
      const w = await loadApp(opts);
      try {
        await sleep(800);
        scrollTo(w, 900);
        assert.equal(teaser(w), false);
        assert.equal(panelOpen(w), false);
      } finally { w.close(); }
    });
  }

  test('a tap elsewhere after it appears withdraws the teaser', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      assert.equal(teaser(w), true);
      w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
      await sleep(400);
      assert.equal(teaser(w), false);
      assert.equal(panelOpen(w), false);
    } finally { w.close(); }
  });

  test('Escape withdraws the teaser', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(400);
      assert.equal(teaser(w), false);
    } finally { w.close(); }
  });

  test('Escape on the focused teaser returns focus to where it came from, not <body>', async () => {
    const w = await loadApp({ body: '<a href="/x" id="before">before</a>' });
    try {
      scrollTo(w, 900);
      const before = w.document.getElementById('before');
      before.focus();
      const t = w.document.querySelector('.twa-cb-teaser');
      t.focus();
      assert.equal(w.document.activeElement, t);
      t.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.equal(w.document.activeElement, before, 'focus went back to the element before the teaser');
      await sleep(400);
      assert.equal(teaser(w), false);
      assert.equal(w.document.activeElement, before);
    } finally { w.close(); }
  });

  test('with nothing focused before it, a withdrawn focused teaser hands focus to the chat launcher', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      const t = w.document.querySelector('.twa-cb-teaser');
      t.focus();
      w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
      assert.notEqual(w.document.activeElement, w.document.body);
      assert.equal(w.document.activeElement, w.document.querySelector('.twa-cb-bubble'));
      await sleep(400);
      assert.equal(teaser(w), false);
      assert.equal(w.document.activeElement, w.document.querySelector('.twa-cb-bubble'));
    } finally { w.close(); }
  });

  test('inside business hours: no teaser', async () => {
    const w = await loadApp({ now: IN_HOURS });
    try {
      await sleep(800);
      scrollTo(w, 900);
      assert.equal(teaser(w), false);
      assert.equal(panelOpen(w), false);
    } finally { w.close(); }
  });

  test('a bubble click opens the chat, focuses its input, and records trigger "click"', async () => {
    const w = await loadApp();
    try {
      w.document.querySelector('.twa-cb-bubble').click();
      assert.equal(panelOpen(w), true);
      assert.equal(w.document.activeElement, chatInput(w));
      assert.equal(opened(w).map((e) => e.trigger).join(','), 'click');
    } finally { w.close(); }
  });

  test('a teaser tap (pointerdown, then click) opens the chat with focus, and the teaser goes', async () => {
    const w = await loadApp();
    try {
      scrollTo(w, 900);
      const t = w.document.querySelector('.twa-cb-teaser');
      t.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
      assert.ok(t.isConnected, 'the teaser was withdrawn by the tap meant for it');
      t.click();
      assert.equal(panelOpen(w), true);
      assert.equal(w.document.activeElement, chatInput(w));
      await sleep(400);
      assert.equal(teaser(w), false);
    } finally { w.close(); }
  });
});

// Review F1 (2026-10-03): the teaser must never take the chat bubble out of its fixed position.
test('after-hours teaser does not override the bubble position', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'js', 'app.js'), 'utf8');
  assert.ok(!/bubble\.style\.position\s*=/.test(src), 'app.js must not set bubble.style.position');
});

// VIS-07 (site review 2026-12): no fake notification badge or pulse anywhere in the chat.
test('no unread dot or pulse animation in app.js', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'js', 'app.js'), 'utf8');
  assert.doesNotMatch(src, /twaCbPulse/);
  assert.doesNotMatch(src, /#ef4444/i);
});
