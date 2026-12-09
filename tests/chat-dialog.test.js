/**
 * Floating layers and the chat dialog (site review 2026-12: A11Y-09, A11Y-15,
 * DES-15, UX-12, VIS-07).
 *
 * - The chat panel is a dialog named by its header. Every launcher has
 *   aria-expanded and aria-controls. Focus moves in on open and goes back to the
 *   launcher on close (close button, Escape or a second click). On a phone the
 *   dialog is modal and the page behind it is inert.
 * - Replies stream in, so the conversation log is not itself live: each finished
 *   message (welcome, reply, error, confirmation) is said once through a polite
 *   live region.
 * - On a phone the chat docks into the sticky bar as a fourth item, so no bubble
 *   floats over the page; a template without the bar's stylesheet keeps the bubble.
 * - While a fixed layer shows at the bottom, <html> gets scroll-padding-bottom
 *   so keyboard focus is never hidden under it, and the page gets bottom padding
 *   equal to the bar.
 * - The exit-intent dialog gives focus back when it closes.
 *
 * Drives the real scripts, concatenated as the build does (business-hours.js +
 * attribution.js + app.js), in jsdom. SAGE is stubbed.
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IN_HOURS = '2026-10-06T16:00:00Z'; // Tue 12:00 ET: no after-hours teaser
// What leadgen.css gives the bar (jsdom applies stylesheet rules to getComputedStyle).
const BAR_CSS = '<style>.sticky-cta{position:fixed;bottom:0;left:0;right:0}</style>';

/** reply: SAGE's streamed answer to a posted message; 'fail' answers HTTP 500. */
async function loadApp({ url = 'https://www.thewayagency.com/personal/auto', width = 1366, head = '', body = '', reply = 'Thanks! We can help.' } = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head>${head}</head><body><main><section class="hero"><h1>t</h1><a id="heroCta" href="/intake/">Get a Quote</a></section>${body}</main></body></html>`, {
    url, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, 'innerWidth', { value: width, configurable: true });
      w.TextDecoder = TextDecoder;
      w.fetch = (u) => {
        const s = String(u);
        if (s.includes('/api/chat/message')) {
          if (reply === 'fail') return Promise.resolve({ ok: false, status: 500 });
          const sse = new TextEncoder().encode(`data: ${JSON.stringify({ text: reply })}\n\ndata: {"done":true,"sessionId":"tst-session"}\n\n`);
          let sent = false;
          return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: () => Promise.resolve(sent ? { done: true } : ((sent = true), { done: false, value: sse })) }) } });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(s.includes('/api/status') ? { chatEnabled: true } : {}) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.scrollTo = () => {};
      const D = w.Date;
      w.Date = class extends D {
        constructor(...a) { super(...(a.length ? a : [IN_HOURS])); }
        static now() { return new D(IN_HOURS).getTime(); }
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
const $ = (w, sel) => w.document.querySelector(sel);
const panel = (w) => $(w, '#twaChatPanel');
const isOpen = (w) => panel(w).classList.contains('open');
const input = (w) => $(w, '.twa-cb-input input');
const announced = (w) => [...$(w, '.twa-cb-sr').children].map((p) => p.textContent);
const esc = (w) => w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
function scrollTo(w, y) {
  Object.defineProperty(w, 'scrollY', { value: y, configurable: true });
  w.dispatchEvent(new w.Event('scroll'));
}

describe('chat dialog semantics (A11Y-09)', () => {
  test('the panel is a dialog named by its header; the bubble says what it controls', async () => {
    const w = await loadApp();
    try {
      const p = panel(w);
      assert.equal(p.getAttribute('role'), 'dialog');
      const title = w.document.getElementById(p.getAttribute('aria-labelledby'));
      assert.ok(title && p.contains(title), 'aria-labelledby points inside the panel');
      assert.equal(title.textContent.trim(), 'The Way Agency');
      const b = $(w, '.twa-cb-bubble');
      assert.equal(b.getAttribute('aria-controls'), 'twaChatPanel');
      assert.equal(b.getAttribute('aria-expanded'), 'false');
      assert.equal(b.getAttribute('aria-haspopup'), 'dialog');
      assert.equal(b.getAttribute('aria-label'), 'Chat with us');
      const log = $(w, '.twa-cb-msgs');
      assert.equal(log.getAttribute('role'), 'log');
      assert.equal(log.getAttribute('tabindex'), '0', 'the scrolling conversation is reachable by keyboard');
      const live = $(w, '.twa-cb-sr');
      assert.ok(p.contains(live));
      assert.equal(live.getAttribute('aria-live'), 'polite');
      // The panel's privacy link reads at 4.5:1 or better on white (#64748b, not #94a3b8).
      assert.equal($(w, '.twa-cb-powered a').style.color, 'rgb(100, 116, 139)');
    } finally { w.close(); }
  });

  test('desktop: opens non-modal with focus in the input; Escape closes and focus returns to the bubble', async () => {
    const w = await loadApp();
    try {
      const b = $(w, '.twa-cb-bubble');
      b.focus();
      b.click();
      assert.equal(isOpen(w), true);
      assert.equal(b.getAttribute('aria-expanded'), 'true');
      assert.equal(panel(w).hasAttribute('aria-modal'), false, 'desktop panel sits beside the page: not modal');
      assert.equal($(w, 'main').hasAttribute('inert'), false);
      assert.equal(w.document.activeElement, input(w));
      esc(w);
      assert.equal(isOpen(w), false);
      assert.equal(b.getAttribute('aria-expanded'), 'false');
      assert.equal(w.document.activeElement, b, 'focus was lost on close');
    } finally { w.close(); }
  });

  test('the close button returns focus to the bubble too', async () => {
    const w = await loadApp();
    try {
      $(w, '.twa-cb-bubble').click();
      $(w, '.twa-cb-close').click();
      assert.equal(isOpen(w), false);
      assert.equal(w.document.activeElement, $(w, '.twa-cb-bubble'));
    } finally { w.close(); }
  });

  test('the welcome and each finished reply are announced once, politely; the streaming log itself is not live', async () => {
    const w = await loadApp();
    try {
      $(w, '.twa-cb-bubble').click();
      await sleep(200);
      assert.equal(announced(w).length, 1);
      assert.match(announced(w)[0], /AI assistant/);
      assert.equal($(w, '.twa-cb-msgs').getAttribute('aria-live'), 'off');
      input(w).value = 'Do you write boat insurance?';
      $(w, '.twa-cb-input button').click();
      await sleep(300);
      assert.deepEqual(announced(w).slice(1), ['Thanks! We can help.']);
    } finally { w.close(); }
  });

  test('a failed reply is announced', async () => {
    const w = await loadApp({ reply: 'fail' });
    try {
      $(w, '.twa-cb-bubble').click();
      input(w).value = 'hello';
      $(w, '.twa-cb-input button').click();
      await sleep(300);
      assert.match(announced(w).at(-1), /Connection issue/);
    } finally { w.close(); }
  });

  test('the live region keeps only the last few lines', async () => {
    const w = await loadApp();
    try {
      $(w, '.twa-cb-bubble').click();
      for (const m of ['a', 'b', 'c', 'd']) {
        input(w).value = m;
        $(w, '.twa-cb-input button').click();
        await sleep(250);
      }
      assert.ok($(w, '.twa-cb-sr').children.length <= 3);
    } finally { w.close(); }
  });
});

describe('phone layout: chat docked in the sticky bar (DES-15, UX-12, VIS-07)', () => {
  test('the bar gets a Chat item before Get a Quote; the bubble is hidden by the docked class', async () => {
    const w = await loadApp({ width: 390, head: BAR_CSS });
    try {
      const bar = $(w, '#stickyMobileCTA');
      const items = [...bar.children].map((el) => el.textContent.trim());
      assert.deepEqual(items, ['Call', 'Text', 'Chat', 'Get a Quote']);
      const chat = $(w, '#stickyMobileCTA .sticky-cta__link--chat');
      assert.equal(chat.tagName, 'BUTTON');
      assert.equal(chat.getAttribute('type'), 'button');
      assert.equal(chat.getAttribute('aria-controls'), 'twaChatPanel');
      assert.equal(chat.getAttribute('aria-expanded'), 'false');
      assert.ok(bar.classList.contains('sticky-cta--with-chat'));
      assert.ok(w.document.documentElement.classList.contains('twa-cb-docked'));
      // The rule that hides the bubble is scoped to the docked class and the phone breakpoint.
      const css = [...w.document.querySelectorAll('style')].map((s) => s.textContent).join('');
      assert.match(css, /@media\(max-width:768px\)\{html\.twa-cb-docked \.twa-cb-bubble\{display:none\}\}/);
      assert.doesNotMatch(css, /\.twa-cb-bubble\{bottom:calc\(80px/, 'the bubble no longer floats 80 px up over the page');
    } finally { w.close(); }
  });

  test('the docked item opens a modal dialog (page inert, bar hidden); Escape restores both and focus returns to it', async () => {
    const w = await loadApp({ width: 390, head: BAR_CSS });
    try {
      scrollTo(w, 900);
      const chat = $(w, '#stickyMobileCTA .sticky-cta__link--chat');
      chat.focus();
      chat.click();
      assert.equal(isOpen(w), true);
      assert.equal(panel(w).getAttribute('aria-modal'), 'true');
      assert.equal(chat.getAttribute('aria-expanded'), 'true');
      assert.equal($(w, '.twa-cb-bubble').getAttribute('aria-expanded'), 'true');
      assert.ok($(w, 'main').hasAttribute('inert'), 'page behind the modal is not inert');
      assert.equal(panel(w).hasAttribute('inert'), false);
      assert.equal($(w, '#stickyMobileCTA').style.display, 'none');
      assert.equal(w.document.body.style.overflow, 'hidden');
      assert.equal(w.document.activeElement, input(w));
      esc(w);
      assert.equal(isOpen(w), false);
      assert.equal(panel(w).hasAttribute('aria-modal'), false);
      assert.equal($(w, 'main').hasAttribute('inert'), false);
      assert.equal([...w.document.body.children].filter((el) => el.hasAttribute('inert')).length, 0);
      assert.equal($(w, '#stickyMobileCTA').style.display, '');
      assert.equal(w.document.body.style.overflow, '');
      assert.equal(w.document.activeElement, chat, 'focus did not return to the Chat item');
    } finally { w.close(); }
  });

  test('a template whose bar is not styled as a fixed bar keeps the bubble (no dock)', async () => {
    const w = await loadApp({ width: 390 });
    try {
      assert.equal($(w, '#stickyMobileCTA .sticky-cta__link--chat'), null);
      assert.equal(w.document.documentElement.classList.contains('twa-cb-docked'), false);
    } finally { w.close(); }
  });

  test('desktop has no bar and no docked item', async () => {
    const w = await loadApp({ head: BAR_CSS });
    try {
      assert.equal($(w, '#stickyMobileCTA'), null);
      assert.equal(w.document.documentElement.classList.contains('twa-cb-docked'), false);
    } finally { w.close(); }
  });

  test('the bar pads for the home-indicator safe area', () => {
    assert.match(read('src/css/leadgen.css'), /\.sticky-cta \{[^}]*padding:[^;}]*env\(safe-area-inset-bottom, 0px\)/);
  });
});

describe('focus never hidden under a fixed layer (A11Y-15)', () => {
  test('phone: while the bar shows, the page has scroll-padding-bottom and bottom padding for it; none once it hides', async () => {
    const w = await loadApp({ width: 390, head: BAR_CSS });
    try {
      const html = w.document.documentElement;
      assert.equal(html.style.scrollPaddingBottom, '', 'clearance before the bar shows');
      scrollTo(w, 900);
      assert.ok($(w, '#stickyMobileCTA').classList.contains('sticky-cta--visible'));
      // jsdom has no layout, so the bar's measured height falls back to 64 px.
      assert.equal(w.document.body.style.paddingBottom, '64px');
      assert.equal(html.style.scrollPaddingBottom, '72px');
      scrollTo(w, 0);
      assert.equal(w.document.body.style.paddingBottom, '');
      assert.equal(html.style.scrollPaddingBottom, '');
    } finally { w.close(); }
  });

  test('wider screens: the bubble at the bottom right reserves scroll-padding-bottom', async () => {
    const w = await loadApp();
    try {
      assert.equal(w.document.documentElement.style.scrollPaddingBottom, '88px');
    } finally { w.close(); }
  });
});

describe('exit-intent dialog', () => {
  test('closing it returns focus to where it was (A11Y-09)', async () => {
    const w = await loadApp({ url: 'https://www.thewayagency.com/personal/auto' });
    try {
      const cta = $(w, '#heroCta');
      cta.focus();
      w.document.dispatchEvent(new w.MouseEvent('mouseout', { clientY: 2, relatedTarget: null, bubbles: true }));
      assert.ok($(w, '#exitOverlay'), 'exit popup did not show');
      assert.notEqual(w.document.activeElement, cta, 'focus moved into the popup');
      esc(w);
      assert.equal(w.document.activeElement, cta);
    } finally { w.close(); }
  });
});
