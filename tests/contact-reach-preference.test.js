/**
 * /contact: a visitor who asks to be contacted back can choose a text instead
 * of a call, and the Turnstile box takes no space unless Cloudflare asks for a
 * click (site review 2026-12, UX-15).
 *
 * - "Request a call or text back" keeps the value `callback` (a lead subject
 *   in SAGE, so lead measurement is unchanged).
 * - The text choice rides the existing preferred_time select and is folded into
 *   the message like the call windows: no new field, nothing new for SAGE.
 * - Phone stays required: SAGE's POST /api/intake/lead refuses a lead without a
 *   valid phone (contactChannelError in sage-server src/lib/contact-channel.js),
 *   so making it optional here would lose the lead after the form cleared.
 *
 * Drives the real page in jsdom with stubbed fetch and Turnstile. Synthetic
 * values only.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const CONTACT = fs.readFileSync(path.join(ROOT, 'src/pages/contact.html'), 'utf8');
const TOKEN = 'test-token-test-token-test-token-test-token';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function load() {
  const posts = [];
  const renders = [];
  const dom = new JSDOM(CONTACT, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/contact',
    beforeParse(w) {
      w.fetch = (url, opts = {}) => {
        if (opts.method === 'POST' && /\/api\/intake\/lead$/.test(String(url))) {
          posts.push(JSON.parse(opts.body));
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, reference: 'R1' }) });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      w.turnstile = {
        render(_el, opts) { renders.push(opts); setTimeout(() => opts.callback(TOKEN), 0); return 'w1'; },
        reset() {},
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      w.scrollTo = () => {};
      w.dataLayer = [];
    },
  });
  const w = dom.window;
  const d = w.document;
  d.getElementById('c_fname').value = 'Zz';
  d.getElementById('c_lname').value = 'Privacycheck';
  d.getElementById('c_email').value = 'zz.privacycheck@example.com';
  d.getElementById('c_phone').value = '(555) 555-0123';
  return { w, d, posts, renders };
}

async function submit(ctx) {
  ctx.d.getElementById('contactForm').dispatchEvent(new ctx.w.Event('submit', { cancelable: true, bubbles: true }));
  await sleep(300);
}

function choose(ctx, id, value) {
  const el = ctx.d.getElementById(id);
  el.value = value;
  el.dispatchEvent(new ctx.w.Event('change', { bubbles: true }));
}

describe('/contact reach preference (UX-15)', () => {
  test('the callback subject offers a call or a text and keeps its value', () => {
    const ctx = load();
    try {
      const opt = ctx.d.querySelector('#subject option[value="callback"]');
      assert.ok(opt, 'callback option still exists');
      assert.match(opt.textContent, /call or text/i);
      const values = [...ctx.d.querySelectorAll('#cb_time option')].map((o) => o.value);
      assert.deepEqual(values, ['', 'morning', 'afternoon', 'evening', 'text'], 'call windows kept, one text choice added');
      assert.match(ctx.d.querySelector('label[for="cb_time"]').textContent, /reach you/i);
    } finally { ctx.w.close(); }
  });

  test('no new field: the form posts the same keys as before', async () => {
    const ctx = load();
    try {
      const names = [...ctx.d.querySelectorAll('#contactForm [name]')].map((e) => e.name).sort();
      assert.deepEqual(names, ['_hp_company', 'email', 'firstName', 'lastName', 'message', 'phone', 'preferred_time', 'subject']);
    } finally { ctx.w.close(); }
  });

  test('phone stays required, because SAGE refuses a lead without one', async () => {
    const ctx = load();
    try {
      assert.ok(ctx.d.getElementById('c_phone').required);
      ctx.d.getElementById('c_phone').value = '';
      choose(ctx, 'subject', 'quote');
      await submit(ctx);
      assert.equal(ctx.posts.length, 0);
      assert.match(ctx.d.getElementById('contact-error').textContent, /phone/i);
    } finally { ctx.w.close(); }
  });

  test('"A text message instead" reaches SAGE as a callback asking for a text', async () => {
    const ctx = load();
    try {
      choose(ctx, 'subject', 'callback');
      assert.equal(ctx.d.getElementById('callback-time-group').style.display, '');
      choose(ctx, 'cb_time', 'text');
      ctx.d.getElementById('message').value = 'About my renters policy.';
      await submit(ctx);
      assert.equal(ctx.posts.length, 1);
      const p = ctx.posts[0];
      assert.equal(p.subject, 'callback');
      assert.equal(p.source, 'callback_request');
      assert.equal(p.message, 'Please text back instead of calling. About my renters policy.');
      assert.equal(p.preferred_time, undefined, 'still no new payload key');
      assert.match(ctx.d.getElementById('contact-success-msg').textContent, /text you back/);
    } finally { ctx.w.close(); }
  });

  test('a call window is sent exactly as before', async () => {
    const ctx = load();
    try {
      choose(ctx, 'subject', 'callback');
      choose(ctx, 'cb_time', 'morning');
      await submit(ctx);
      assert.equal(ctx.posts[0].message, 'Preferred callback time: morning. ');
      assert.match(ctx.d.getElementById('contact-success-msg').textContent, /call you back/);
    } finally { ctx.w.close(); }
  });

  test('Turnstile is interaction-only and its box takes no space until it shows', async () => {
    const ctx = load();
    try {
      // Stacked on the intake batch (SEO-04): the widget renders on DOMContentLoaded when
      // turnstile is already there, else on the first use of the form (turnstile-on-demand.js).
      await new Promise((r) => setTimeout(r, 0));
      if (!ctx.renders.length) ctx.d.dispatchEvent(new ctx.w.Event('DOMContentLoaded'));
      assert.equal(ctx.renders.length, 1);
      const opts = ctx.renders[0];
      assert.equal(opts.appearance, 'interaction-only');
      const box = ctx.d.getElementById('turnstile-container');
      assert.doesNotMatch(box.getAttribute('style') || '', /margin/, 'no reserved band above Send Message');
      assert.ok(!box.classList.contains('is-interactive'));
      opts['before-interactive-callback']();
      assert.ok(box.classList.contains('is-interactive'), 'spacing appears with the challenge');
      assert.match(CONTACT, /#turnstile-container\.is-interactive\{margin:/);
    } finally { ctx.w.close(); }
  });
});
