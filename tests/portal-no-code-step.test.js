/**
 * The intake portal never asks a visitor for a code (customer portal plan
 * 2026-12-11, Batch 0; follows SAGE #2065).
 *
 * The page's first step used to offer "Verify" beside the phone and email
 * boxes, say "Code sent to your phone" about a code SAGE never sent, hold
 * Continue until a code was typed, and, when the request failed, print a
 * made-up "Verification code: 123456" on screen. SAGE answers 410 on
 * POST /api/portal/:token/verify and /verify-code and stores nothing, so the
 * step is gone: the phone and email boxes stay on their own first step, and
 * Continue goes on.
 *
 * Reads src/portal.html and the built build/portal/index.html, and drives the
 * real page source in jsdom with every fetch answered locally (nothing reaches
 * SAGE). Synthetic values only (555 numbers, example.com).
 *
 *   node --test tests/          (npm test)
 */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src', 'portal.html'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Either retired route, as a path the page could fetch.
const ROUTE = /\/verify(-code)?\b/i;
// Any wording that asks for a code or says one was, or will be, sent.
const CODE_COPY = /code sent|send (a |the |me a )?code|verification code|enter (a |the |your )?code|invalid code|resend|\d-digit code|we(?:'ll| will) (text|email|send) you/i;
// What the removed step was built from.
const REMNANTS = /send-verify|data-code-channel|code-input-wrap|verify-btn|VERIFY_CODES|simulateVerification|sendVerification|checkCode|markVerified|skipVerification|Math\.random/;

describe('the page source and the built page carry no code step', () => {
  const pages = [['src/portal.html', () => SRC]];
  pages.push(['build/portal/index.html', () => {
    const built = path.join(ROOT, 'build', 'portal', 'index.html');
    assert.ok(fs.existsSync(built), 'npm test builds build/ first (tests/helpers/build-for-tests.js); run it, or node scripts/build.js'); // never skipped
    return fs.readFileSync(built, 'utf8');
  }]);
  for (const [name, load] of pages) {
    test(`${name}: neither retired route`, () => {
      const html = load();
      assert.ok(html.includes("'/api/portal/' + TOKEN"), 'this is the portal page');
      assert.doesNotMatch(html, ROUTE);
    });
    test(`${name}: no wording about a code`, () => {
      assert.doesNotMatch(load(), CODE_COPY);
    });
    test(`${name}: nothing left of the removed step, and no made-up code`, () => {
      assert.doesNotMatch(load(), REMNANTS);
    });
  }
});

describe('the contact step asks for the phone and email, and for nothing else', () => {
  /** Load the page; `post(url)` may throw to stand for a request that never arrives. */
  function loadPortal(config, post = () => ({ ok: true, fields_applied: 3 })) {
    const calls = [];
    const dom = new JSDOM(SRC, {
      url: 'https://www.thewayagency.com/portal/?t=tok-nocode', runScripts: 'dangerously', pretendToBeVisual: true,
      virtualConsole: new VirtualConsole(),  // keep jsdom's "not implemented" noise out of the output
      beforeParse(w) {
        w.fetch = (u, opts = {}) => {
          const url = String(u);
          const method = opts.method || 'GET';
          calls.push({ url, method, body: opts.body ? JSON.parse(opts.body) : null });
          if (method === 'GET') {
            const body = /\/api\/portal\/tok-nocode$/.test(url) ? config : {};
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
          }
          try {
            const body = post(url);
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
          } catch (e) { return Promise.reject(e); }
        };
        w.scrollTo = () => {};
      },
    });
    return { w: dom.window, d: dom.window.document, calls };
  }
  async function ready(w, id) {
    for (let i = 0; i < 200 && !w.document.getElementById(id); i++) await sleep(10);
    assert.ok(w.document.getElementById(id), `${id} rendered`);
    await sleep(120);  // the page attaches the phone mask 50 ms after rendering the step
  }
  /** Wait for a condition on the page (never a fixed delay), then require it. */
  async function until(cond, what) {
    for (let i = 0; i < 200 && !cond(); i++) await sleep(10);
    assert.ok(cond(), what);
  }
  function set(w, id, value) {
    const el = w.document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  const click = (d, sel) => d.querySelector(sel).click();
  const CONTACT = { mode: 'missing_fields', fields_requested: ['Phone Number', 'Email Address', 'First Name'], customer: {} };

  test('two boxes and one button: no Verify, no code box, and Continue is ready', async () => {
    const { w, d } = loadPortal(CONTACT);
    try {
      await ready(w, 'f_phone');
      const root = d.getElementById('root');
      assert.deepEqual([...root.querySelectorAll('input')].map((i) => i.id), ['f_phone', 'f_email']);
      const buttons = [...root.querySelectorAll('button')];
      assert.deepEqual(buttons.map((b) => b.textContent.trim()), ['Continue']);
      assert.equal(buttons[0].disabled, false, 'Continue does not wait for anything');
      assert.doesNotMatch(root.textContent, /\bcode\b|verified|resend|\bsent\b/i);
      assert.equal(d.getElementById('f_phone').disabled, false);
      assert.equal(d.getElementById('f_email').disabled, false);
    } finally { w.close(); }
  });

  test('Continue goes to the next step, then review, then the submit: no code request, no verified flag', async () => {
    const { w, d, calls } = loadPortal(CONTACT);
    try {
      await ready(w, 'f_phone');
      set(w, 'f_phone', '+1 270 555 0142');
      set(w, 'f_email', 'zz.nocode@example.com');
      click(d, '[data-action="next-step"]');
      await ready(w, 'f_firstName');
      assert.equal(w.eval('STEP'), 1);
      set(w, 'f_firstName', 'Zz');
      click(d, '[data-action="next-step"]');
      await ready(w, 'submit-btn');
      const review = d.getElementById('root').textContent;
      assert.match(review, /\(270\) 555-0142/);
      assert.match(review, /zz\.nocode@example\.com/);
      assert.doesNotMatch(review, /verified/i, 'the review claims no verification');
      click(d, '#submit-btn');
      await until(() => /Thank You!/.test(d.getElementById('root').textContent), 'the submit finished and the thank-you shows');
      const submit = calls.filter((c) => c.method === 'POST' && /\/api\/portal\/tok-nocode$/.test(c.url));
      assert.equal(submit.length, 1);
      assert.deepEqual(submit[0].body, {
        customer: { phone: '(270) 555-0142', email: 'zz.nocode@example.com', firstName: 'Zz' },
        form_data: {},
      });
      assert.deepEqual(calls.filter((c) => ROUTE.test(c.url)), [], 'neither retired route was called');
    } finally { w.close(); }
  });

  test('a phone-only link with the box left empty still goes on (nothing on this page is required)', async () => {
    const { w, d } = loadPortal({ mode: 'missing_fields', fields_requested: ['Phone Number', 'Year Built'], customer: {} });
    try {
      await ready(w, 'f_phone');
      click(d, '[data-action="next-step"]');
      await ready(w, 'f_ho_year');
      assert.equal(w.eval('STEP'), 1);
    } finally { w.close(); }
  });

  test('when SAGE cannot be reached, no code appears on screen: Continue goes on and the submit says to try again', async () => {
    const { w, d, calls } = loadPortal(CONTACT, () => { throw new TypeError('Failed to fetch'); });
    try {
      await ready(w, 'f_phone');
      set(w, 'f_phone', '(270) 555-0142');
      set(w, 'f_email', 'zz.nocode@example.com');
      const root = d.getElementById('root');
      assert.doesNotMatch(root.textContent, /\d{6}|\bcode\b/i);
      assert.equal(d.getElementById('status-phone').textContent, '');
      assert.equal(d.getElementById('status-email').textContent, '');
      click(d, '[data-action="next-step"]');
      await ready(w, 'f_firstName');
      click(d, '[data-action="next-step"]');
      await ready(w, 'submit-btn');
      click(d, '#submit-btn');
      await until(() => d.querySelector('.toast'), 'the failed submit raised its message');
      assert.equal(d.querySelector('.toast').textContent, 'Connection error \u2014 please try again');
      assert.doesNotMatch(root.textContent, /\d{6}|\bcode\b/i);
      assert.equal(d.getElementById('submit-btn').disabled, false, 'the visitor can submit again');
      assert.deepEqual(calls.filter((c) => ROUTE.test(c.url)), []);
    } finally { w.close(); }
  });

  // The email format message came only from the removed step's Verify click, so
  // it went with the step: the contact step says nothing about the email box,
  // and Continue does not wait on it (the address is saved as typed, as the
  // autosave always did).
  test('the email box shows no message, mid-typing or on leaving it, and Continue goes on', async () => {
    const { w, d } = loadPortal(CONTACT);
    try {
      await ready(w, 'f_phone');
      const el = d.getElementById('f_email');
      const status = d.getElementById('status-email');
      el.focus();
      set(w, 'f_email', 'zz.nocode@example');
      assert.equal(status.textContent, '', 'no message mid-typing');
      el.blur();
      assert.equal(status.textContent, '', 'no message on leaving the box');
      assert.equal(status.className, 'field-status');
      assert.equal(el.classList.contains('invalid'), false);
      click(d, '[data-action="next-step"]');
      await ready(w, 'f_firstName');
      assert.equal(w.eval('STEP'), 1);
    } finally { w.close(); }
  });

  test('a link that asks for neither phone nor email starts on its first field step, as before', async () => {
    const { w, d } = loadPortal({ mode: 'missing_fields', fields_requested: ['First Name', 'Year Built'], customer: {} });
    try {
      await ready(w, 'f_firstName');
      assert.equal(d.getElementById('f_phone'), null);
      assert.equal(d.getElementById('f_email'), null);
      assert.match(d.getElementById('root').textContent, /Step 1 of 2/);
    } finally { w.close(); }
  });
});
