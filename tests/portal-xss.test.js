/**
 * L7a-07 (security lap 2026-11): staff-supplied portal field labels and keys
 * render as text, never as markup or script.
 *
 * SAGE's POST /api/portal/generate takes `fields` as any JSON, stores it, and
 * GET /api/portal/:token hands it back. The portal turned each one into a
 * <label>, an id and inline on* handlers with no escaping, so a label such as
 * `"><img src=x onerror=alert(1)>` ran script on www.thewayagency.com in the
 * customer's browser. These tests load the real page sources into jsdom with a
 * stub fetch that returns such fields, and check the rendered DOM: the payload
 * is text, no element was injected, and no element carries an on* handler
 * (the page uses data-action / data-field-key delegation instead). The partner
 * page gets the same check for its server-supplied referral fields.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const PAYLOAD = '"><img src=x onerror=alert(1)>';
const BAD_KEY = 'a\'b"x';

function resp(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => JSON.parse(JSON.stringify(body)) };
}

/** Load a page source into jsdom with its inline scripts running and fetch stubbed. */
function load(srcRel, url, route) {
  const html = fs.readFileSync(path.join(ROOT, srcRel), 'utf8');
  const calls = [];
  const state = { alerts: 0 };
  const vc = new VirtualConsole(); // keep jsdom's "not implemented" noise out of the test output
  const dom = new JSDOM(html, {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.fetch = async (u, opts) => {
        calls.push({ url: String(u), method: (opts && opts.method) || 'GET' });
        return resp(200, route(String(u), opts) || {});
      };
      window.scrollTo = () => {};
      window.alert = () => { state.alerts++; };
    },
  });
  return { dom, window: dom.window, document: dom.window.document, calls, state };
}

async function until(fn, ms = 2000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** Every attribute named on* anywhere under `root` (an injected or inline handler). */
function handlerAttrs(root) {
  const out = [];
  for (const el of root.querySelectorAll('*')) {
    for (const a of el.attributes) if (/^on/i.test(a.name)) out.push(`<${el.tagName.toLowerCase()} ${a.name}="${a.value}">`);
  }
  return out;
}

function portal(config) {
  return load('src/portal.html', 'https://www.thewayagency.com/portal/?t=tok-aaaa', (u, opts) => {
    if (/\/api\/portal\/tok-aaaa$/.test(u) && !(opts && opts.method)) return config;
    return {};
  });
}

describe('L7a-07: portal renders staff-supplied fields as text', () => {
  test('L7a-07: a missing_fields label carrying markup renders as label text, injects no element and no handler', async () => {
    const p = portal({ mode: 'missing_fields', fields_requested: [PAYLOAD, 'Year Built'], customer: {} });
    try {
      const root = p.document.getElementById('root');
      await until(() => root.querySelector('label'));
      const labels = [...root.querySelectorAll('label')].map((l) => l.textContent);
      assert.ok(labels.includes(PAYLOAD), `label text should be the raw payload, got ${JSON.stringify(labels)}`);
      assert.equal(root.querySelectorAll('img').length, 0, `injected <img> in the field markup: ${root.innerHTML.slice(0, 400)}`);
      assert.deepEqual(handlerAttrs(p.document.body), [], 'no inline on* handler anywhere on the page');
      for (const el of root.querySelectorAll('[id^="f_"]')) assert.match(el.id, /^f_[A-Za-z0-9_.-]+$/, `unsafe id ${el.id}`);
    } finally { p.window.close(); }
  });

  test('L7a-07: a risk_profile key with quotes is held to [A-Za-z0-9_.-] and cannot break out of its attributes', async () => {
    const p = portal({
      mode: 'risk_profile',
      customer: {},
      requested: [
        { lob: BAD_KEY, key: 'k', label: PAYLOAD, type: 'text', current: 'v1' },
        { lob: 'home', key: 'roof', label: 'Roof', type: 'select', choices: [{ label: PAYLOAD }, { value: 'b"c' }] },
      ],
    });
    try {
      const root = p.document.getElementById('root');
      await until(() => root.querySelector('input,select'));
      const input = root.querySelector('input');
      assert.ok(input, 'the text field rendered');
      assert.equal(input.id, 'f_a_b_x.k');
      assert.equal(input.getAttribute('data-field-key'), 'a_b_x.k');
      assert.equal(input.value, 'v1', 'the prefill follows the sanitised key');
      const allowed = new Set(['id', 'type', 'value', 'placeholder', 'pattern', 'autocomplete', 'data-field-key']);
      for (const a of input.attributes) assert.ok(allowed.has(a.name), `unexpected attribute ${a.name}="${a.value}" on the field input`);
      const opts = [...root.querySelectorAll('select option')].map((o) => [o.value, o.textContent]);
      assert.deepEqual(opts, [['', 'Select...'], [PAYLOAD, PAYLOAD], ['b"c', 'b"c']]);
      assert.equal(root.querySelectorAll('img').length, 0, `injected <img>: ${root.innerHTML.slice(0, 400)}`);
      assert.deepEqual(handlerAttrs(p.document.body), []);
      assert.equal(p.state.alerts, 0);
    } finally { p.window.close(); }
  });

  test('L7a-07: typing in a rendered field still saves it (delegated input listener)', async () => {
    const p = portal({ mode: 'missing_fields', fields_requested: ['Year Built'], customer: {} });
    try {
      const root = p.document.getElementById('root');
      const input = await until(() => root.querySelector('#f_ho_year'));
      assert.ok(input);
      input.value = '1990';
      input.dispatchEvent(new p.window.Event('input', { bubbles: true }));
      p.document.querySelector('[data-action="next-step"]').click();
      const review = await until(() => root.querySelector('.review-value'));
      assert.equal(review && review.textContent, '1990');
    } finally { p.window.close(); }
  });
});

describe('L7a-07: partner page renders server-supplied referral fields as text', () => {
  const ID = "r1');alert(1);('";
  function partner() {
    return load('src/partner.html', 'https://www.thewayagency.com/partner/?token=tok-aaaa', (u) => {
      if (/\/tracker\?/.test(u)) {
        return { customer_name: PAYLOAD, reference: 'R-1', products: [PAYLOAD], status: 'quoted', is_terminal: false,
          milestones: [{ key: 'received', label: PAYLOAD, reached: true }, { key: 'quoted', label: 'Quoted', reached: false }],
          assigned_to: PAYLOAD, last_activity: PAYLOAD, timeline: [{ date: '2026-01-01', summary: PAYLOAD }] };
      }
      if (/\/api\/partners\/portal\?token=/.test(u)) {
        return {
          partner: { name: PAYLOAD, company: 'C' }, producer: null, total_referrals: 1,
          referrals: [{ id: ID, reference: 'R-1', status: PAYLOAD, customer_name: PAYLOAD, products: [PAYLOAD], created_at: new Date().toISOString() }],
        };
      }
      return {};
    });
  }

  test('L7a-07: the referral history injects no element and no handler, and a click opens the exact referral', async () => {
    const p = partner();
    try {
      await until(() => p.document.getElementById('header-partner-name').textContent);
      p.window.showView('history');
      const box = p.document.getElementById('history-content');
      const card = await until(() => box.querySelector('.referral-card'));
      assert.ok(card, 'a referral card rendered');
      assert.equal(box.querySelectorAll('img').length, 0, `injected <img>: ${box.innerHTML.slice(0, 400)}`);
      assert.deepEqual(handlerAttrs(p.document.body), [], 'no inline on* handler anywhere on the page');
      card.click();
      const call = await until(() => p.calls.find((c) => c.url.includes('/tracker?')));
      assert.ok(call, 'the tracker was requested');
      assert.ok(call.url.includes('/referrals/' + encodeURIComponent(ID) + '/tracker'), call.url);
      const tracker = p.document.getElementById('tracker-content');
      await until(() => tracker.querySelector('.tracker-header'));
      assert.ok(tracker.textContent.includes(PAYLOAD), 'the tracker shows the payload as text');
      assert.equal(tracker.querySelectorAll('img').length, 0, `injected <img> in the tracker: ${tracker.innerHTML.slice(0, 400)}`);
      assert.deepEqual(handlerAttrs(p.document.body), []);
      p.window.stopTrackerPolling();
      assert.equal(p.state.alerts, 0);
    } finally { p.window.close(); }
  });
});
