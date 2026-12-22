/**
 * Failure states on /contact and /intake/ always offer tappable call and text
 * links, keep what the visitor typed, push one PII-free lead_submit_error, and
 * never post without a Turnstile token (CONV-10, above-the-fold spec Step 7).
 * /contact no longer calls a server refusal a "Connection error".
 *
 * Drives the real pages in jsdom with stubbed fetch and Turnstile. No network,
 * synthetic values only.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const CONTACT = fs.readFileSync(path.join(ROOT, 'src/pages/contact.html'), 'utf8');
const INTAKE = fs.readFileSync(path.join(ROOT, 'src/intake.html'), 'utf8');
const TOKEN = 'test-token-test-token-test-token-test-token';
const SITEKEY = 'test-key-test-key-test-key';
const PII = ['Zz', 'Privacycheck', 'zz.privacycheck@example.com', '5555550123', '(555) 555-0123'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// turnstile: 'none' (not loaded), 'stuck' (never returns a token), 'ok' (token at once),
// 'tick' (Cloudflare shows a box; the visitor ticks it 11 seconds later)
function turnstileStub(mode) {
  if (mode === 'none') return undefined;
  return {
    resets: 0,
    render(_el, opts) {
      if (mode === 'ok') setTimeout(() => opts.callback(TOKEN), 0);
      if (mode === 'tick') { setTimeout(() => opts['before-interactive-callback']?.(), 0); setTimeout(() => opts['after-interactive-callback']?.(), 10600); setTimeout(() => opts.callback(TOKEN), 11000); }
      return 'w1';
    },
    reset() { this.resets += 1; },
  };
}

// answer: { status, body } | 'reject'
function fetchStub(w, answer, posts, extra = {}) {
  return (url, opts = {}) => {
    const u = String(url);
    if (opts.method === 'POST' && /\/api\/intake(\/lead)?$/.test(u)) {
      posts.push(u);
      (posts.bodies = posts.bodies || []).push(JSON.parse(opts.body));
      if (answer === 'reject') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve({ ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: () => Promise.resolve(answer.body || {}) });
    }
    if (u.includes('/api/config')) {
      if (extra.configCalls) extra.configCalls.push(u);
      if (extra.config === 'reject') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(extra.config || {}) });
    }
    if (u.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ serviceStates: ['KY', 'IN', 'TN'], stateNames: { KY: 'Kentucky' } }) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
  };
}

function checkFallback(w, el, events, formType, code, { email } = {}) {
  const tel = el.querySelectorAll('a[href="tel:+15024135335"]');
  const sms = el.querySelectorAll('a[href="sms:+15024135335"]');
  assert.equal(tel.length, 1, `no call link in: ${el.textContent}`);
  assert.equal(sms.length, 1, `no text link in: ${el.textContent}`);
  assert.ok(![...el.querySelectorAll('a')].some((a) => /body=/.test(a.getAttribute('href'))));
  if (email) assert.equal(el.querySelectorAll('a[href^="mailto:"]').length, 1);
  assert.doesNotMatch(el.textContent, /Connection error/);
  const errs = events.filter((e) => e && e.event === 'lead_submit_error');
  assert.equal(errs.length, 1, 'exactly one lead_submit_error');
  assert.deepEqual(Object.keys(errs[0]).sort(), ['error_code', 'event', 'form_type']);
  assert.equal(errs[0].form_type, formType);
  assert.equal(errs[0].error_code, code);
  const flat = JSON.stringify(errs[0]);
  for (const v of PII) assert.ok(!flat.includes(v), 'no PII in the event');
}

// ── /contact ────────────────────────────────────────────────────────────────
async function loadContact({ turnstile = 'ok', answer = { status: 200, body: { ok: true } } } = {}) {
  const posts = [];
  const dom = new JSDOM(CONTACT, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/contact',
    beforeParse(w) {
      w.fetch = fetchStub(w, answer, posts);
      w.turnstile = turnstileStub(turnstile);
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
  d.getElementById('subject').value = 'quote';
  return { w, d, posts };
}
async function submitContact(ctx, waitMs = 300) {
  ctx.d.getElementById('contactForm').dispatchEvent(new ctx.w.Event('submit', { cancelable: true, bubbles: true }));
  await sleep(waitMs);
  return ctx.d.getElementById('contact-error');
}
function contactValuesIntact(d) {
  assert.equal(d.getElementById('c_fname').value, 'Zz');
  assert.equal(d.getElementById('c_email').value, 'zz.privacycheck@example.com');
  assert.equal(d.getElementById('contactForm').style.display, '');
}

describe('/contact failure states', () => {
  test('(a) no Turnstile: fallback at once, no POST', async () => {
    const ctx = await loadContact({ turnstile: 'none' });
    try {
      const el = await submitContact(ctx);
      assert.equal(ctx.posts.length, 0, 'posted without a token');
      assert.match(el.textContent, /couldn't run the security check/);
      checkFallback(ctx.w, el, ctx.w.dataLayer, 'contact', 'turnstile_unavailable');
      contactValuesIntact(ctx.d);
    } finally { ctx.w.close(); }
  });

  test('(b) a token that never arrives: fallback after the poll, no POST', async () => {
    const ctx = await loadContact({ turnstile: 'stuck' });
    try {
      const el = await submitContact(ctx, 10800);
      assert.equal(ctx.posts.length, 0);
      checkFallback(ctx.w, el, ctx.w.dataLayer, 'contact', 'turnstile_timeout');
      contactValuesIntact(ctx.d);
    } finally { ctx.w.close(); }
  });

  for (const [status, code, re] of [[403, 'http_403', /couldn't verify/], [429, 'http_429', /several messages/], [500, 'http_5xx', /didn't accept/], [503, 'http_5xx', /didn't accept/]]) {
    test(`(c/d) server ${status}: accurate message with call and text, not "Connection error"`, async () => {
      const ctx = await loadContact({ answer: { status, body: { error: 'Verification failed' } } });
      try {
        const el = await submitContact(ctx);
        assert.equal(ctx.posts.length, 1);
        assert.match(el.textContent, re);
        checkFallback(ctx.w, el, ctx.w.dataLayer, 'contact', code);
        contactValuesIntact(ctx.d);
      } finally { ctx.w.close(); }
    });
  }

  test('(e) rejected fetch: connection message with call, text and email', async () => {
    const ctx = await loadContact({ answer: 'reject' });
    try {
      const el = await submitContact(ctx);
      assert.match(el.textContent, /couldn't reach our server/);
      checkFallback(ctx.w, el, ctx.w.dataLayer, 'contact', 'network', { email: true });
      contactValuesIntact(ctx.d);
    } finally { ctx.w.close(); }
  });

  test('400 shows the server\'s own words, no fallback, and one http_4xx event', async () => {
    const ctx = await loadContact({ answer: { status: 400, body: { error: 'Please enter a valid phone number.' } } });
    try {
      const el = await submitContact(ctx);
      assert.equal(el.textContent, 'Please enter a valid phone number.');
      assert.equal(el.querySelectorAll('a').length, 0);
      assert.deepEqual(Array.from(ctx.w.dataLayer).filter((e) => e && e.event === 'lead_submit_error').map((e) => ({ ...e })),
        [{ event: 'lead_submit_error', form_type: 'contact', error_code: 'http_4xx' }]);
    } finally { ctx.w.close(); }
  });

  test('MUST-FAIL before: a box to tick is waited for, extra presses never restart it, and it sends once', async () => {
    const ctx = await loadContact({ turnstile: 'tick' });
    try {
      const el = await submitContact(ctx, 1000);
      assert.match(el.textContent, /tick the security box/);
      assert.equal(ctx.d.getElementById('contact-submit-btn').disabled, true);
      await submitContact(ctx, 100);
      ctx.d.getElementById('message').value = 'edited while waiting';
      await submitContact(ctx, 11000);
      assert.equal(ctx.w.turnstile.resets, 0, 'the running check was thrown away');
      assert.equal(ctx.posts.length, 1);
      assert.equal(ctx.posts.bodies[0].message, 'edited while waiting');
      assert.equal(ctx.w.dataLayer.filter((e) => e && e.event === 'lead_submit_error').length, 0);
    } finally { ctx.w.close(); }
  });

  test('success still works', async () => {
    const ctx = await loadContact({ answer: { status: 200, body: { ok: true, reference: 'R1' } } });
    try {
      await submitContact(ctx);
      assert.equal(ctx.d.getElementById('contact-success').style.display, 'block');
      assert.equal(ctx.w.dataLayer.filter((e) => e && e.event === 'lead_submit_error').length, 0);
    } finally { ctx.w.close(); }
  });
});

// ── /intake/ ────────────────────────────────────────────────────────────────
// sitekey: true (a key), false (config without the field: unknown), '' (SAGE
// reports Turnstile off), 'reject' (the config request fails every time)
async function loadIntake({ turnstile = 'ok', answer = { status: 200, body: { ok: true, reference: 'R1' } }, sitekey = true, query = '' } = {}) {
  const posts = [];
  const configCalls = [];
  const config = sitekey === true ? { turnstileSiteKey: SITEKEY } : sitekey === '' ? { turnstileSiteKey: '' } : sitekey === 'reject' ? 'reject' : {};
  const dom = new JSDOM(INTAKE, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/intake/' + query,
    beforeParse(w) {
      w.fetch = fetchStub(w, answer, posts, { config, configCalls });
      w.turnstile = turnstileStub(turnstile);
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
    },
  });
  const w = dom.window;
  await sleep(50);
  const d = w.document;
  d.getElementById('i_fname').value = 'Zz';
  d.getElementById('i_lname').value = 'Privacycheck';
  d.getElementById('i_email').value = 'zz.privacycheck@example.com';
  d.getElementById('i_phone').value = '(555) 555-0123';
  w.eval("selectedProducts = ['auto']");
  if (turnstile === 'ok') w.eval(`turnstileToken = ${JSON.stringify(TOKEN)}`);
  return { w, d, posts, configCalls };
}
const intakeErrors = (w) => Array.from(w.dataLayer || []).filter((e) => e && e.event === 'lead_submit_error');
function intakeValuesIntact(d) {
  assert.equal(d.getElementById('i_fname').value, 'Zz');
  assert.equal(d.getElementById('i_email').value, 'zz.privacycheck@example.com');
}

// The final submit is the short form's "Get My Quote" on step 2 (every visitor).
// ?twa_form=long (QA, and the one-line rollback) keeps its step-4 submit covered:
// its errors must land on step 4, never in the hidden #step2-error.
// The quick-lead link is four-step only, so that case loads with ?twa_form=long.
// button: [id, label restored after a failure], or null when not checked.
// netCode: a full quote is stored for replay when the request fails; a quick lead is not.
for (const [label, run, errId, formType, query, button, netCode] of [
  ['final submit (short form, step 2)', (w) => w.submitShort(), 'step2-error', 'quote_full', '', ['submit-btn-short', 'Get My Quote'], 'offline_queued'],
  ['final submit (four-step ?twa_form=long, step 4)', (w) => w.submitIntake(), 'step4-error', 'quote_full', '?twa_form=long', ['submit-btn', 'Submit Quote Request'], 'offline_queued'],
  ['quick lead (four-step ?twa_form=long, step 2)', (w) => w.submitQuickLead(), 'step2-error', 'quote_quick', '?twa_form=long', null, 'network'],
]) {
  const buttonRestored = (d) => {
    if (!button) return;
    const btn = d.getElementById(button[0]);
    assert.equal(btn.textContent, button[1]);
    assert.equal(btn.disabled, false);
  };
  describe(`/intake/ ${label} failure states`, () => {
    test('(a) no Turnstile: fallback, and NO POST', async () => {
      const ctx = await loadIntake({ query, turnstile: 'none' });
      try {
        await run(ctx.w);
        assert.equal(ctx.posts.length, 0, 'posted an empty token SAGE always rejects');
        const el = ctx.d.getElementById(errId);
        checkFallback(ctx.w, el, intakeErrors(ctx.w), formType, 'turnstile_unavailable');
        intakeValuesIntact(ctx.d);
        buttonRestored(ctx.d);
      } finally { ctx.w.close(); }
    });

    test('(a2) Turnstile loaded but /api/config has no turnstileSiteKey field (unknown): fallback, no POST', async () => {
      const ctx = await loadIntake({ query, turnstile: 'stuck', sitekey: false });
      try {
        ctx.w.eval('turnstileToken = null');
        await run(ctx.w);
        assert.equal(ctx.posts.length, 0);
        checkFallback(ctx.w, ctx.d.getElementById(errId), intakeErrors(ctx.w), formType, 'turnstile_unavailable');
      } finally { ctx.w.close(); }
    });

    test('(a3) SAGE reports Turnstile off (empty site key): posts with no token, no fallback', async () => {
      const ctx = await loadIntake({ query, turnstile: 'none', sitekey: '', answer: { status: 200, body: { ok: true, reference: 'R1' } } });
      try {
        ctx.w.eval('turnstileToken = null');
        await run(ctx.w);
        assert.equal(ctx.posts.length, 1, 'an ops switch-off must still let leads through');
        assert.equal(intakeErrors(ctx.w).length, 0);
        assert.doesNotMatch(ctx.d.getElementById(errId).textContent, /security check/);
      } finally { ctx.w.close(); }
    });

    test('(a4) /api/config unreachable: one retry at submit, then a server (not browser) message, no POST', async () => {
      const ctx = await loadIntake({ query, turnstile: 'stuck', sitekey: 'reject' });
      try {
        ctx.w.eval('turnstileToken = null');
        const before = ctx.configCalls.length;
        await run(ctx.w);
        assert.ok(ctx.configCalls.length > before, 'the config is requested again at submit');
        assert.equal(ctx.posts.length, 0);
        const el = ctx.d.getElementById(errId);
        checkFallback(ctx.w, el, intakeErrors(ctx.w), formType, 'turnstile_unavailable');
        assert.match(el.textContent, /couldn't reach our server/);
      } finally { ctx.w.close(); }
    });

    test('(b) a token that never arrives: fallback after the poll, no POST', async () => {
      const ctx = await loadIntake({ query, turnstile: 'stuck' });
      try {
        await run(ctx.w);
        assert.equal(ctx.posts.length, 0);
        checkFallback(ctx.w, ctx.d.getElementById(errId), intakeErrors(ctx.w), formType, 'turnstile_timeout');
        intakeValuesIntact(ctx.d);
      } finally { ctx.w.close(); }
    });

    test('MUST-FAIL before: a box to tick is waited for and never restarted', async () => {
      const ctx = await loadIntake({ query, turnstile: 'tick' });
      try {
        const done = run(ctx.w);
        await sleep(1000);
        run(ctx.w); // a second press while it waits
        assert.match(ctx.d.getElementById(errId).textContent, /tick the security box/);
        await sleep(9000); // still before the tick; a used token may be reset afterwards
        assert.equal(ctx.w.turnstile.resets, 0, 'the running check was thrown away');
        await done;
        assert.equal(ctx.posts.length, 1);
        assert.equal(intakeErrors(ctx.w).filter((e) => /^turnstile/.test(e.error_code)).length, 0);
      } finally { ctx.w.close(); }
    });

    for (const [status, code] of [[403, 'http_403'], [413, 'http_4xx'], [429, 'http_429'], [500, 'http_5xx']]) {
      test(`(c/d) server ${status}: call and text fallback`, async () => {
        const ctx = await loadIntake({ query, answer: { status, body: { error: 'Verification failed' } } });
        try {
          await run(ctx.w);
          assert.equal(ctx.posts.length, 1);
          checkFallback(ctx.w, ctx.d.getElementById(errId), intakeErrors(ctx.w), formType, code);
          intakeValuesIntact(ctx.d);
          buttonRestored(ctx.d);
        } finally { ctx.w.close(); }
      });
    }

    test('(e) rejected fetch: fallback with email', async () => {
      const ctx = await loadIntake({ query, answer: 'reject' });
      try {
        await run(ctx.w);
        checkFallback(ctx.w, ctx.d.getElementById(errId), intakeErrors(ctx.w), formType, netCode, { email: true });
        intakeValuesIntact(ctx.d);
        buttonRestored(ctx.d);
      } finally { ctx.w.close(); }
    });

    test('400 field message is unchanged (no fallback), with one http_4xx event', async () => {
      const ctx = await loadIntake({ query, answer: { status: 400, body: { error: 'Please enter a valid email.' } } });
      try {
        await run(ctx.w);
        const el = ctx.d.getElementById(errId);
        assert.equal(el.textContent, 'Please enter a valid email.');
        assert.equal(el.querySelectorAll('a').length, 0);
        assert.deepEqual(intakeErrors(ctx.w).map((e) => ({ ...e })), [{ event: 'lead_submit_error', form_type: formType, error_code: 'http_4xx' }]);
      } finally { ctx.w.close(); }
    });

    test('OUT_OF_AREA: the visitor sees the same decline, with one out_of_area event', async () => {
      const ctx = await loadIntake({ query, answer: { status: 400, body: { code: 'OUT_OF_AREA', error: "We aren't licensed in Ohio." } } });
      try {
        await run(ctx.w);
        assert.ok(ctx.d.getElementById(errId).classList.contains('hidden'));
        assert.match(ctx.d.body.textContent, /We aren't licensed in Ohio\./);
        assert.deepEqual(intakeErrors(ctx.w).map((e) => ({ ...e })), [{ event: 'lead_submit_error', form_type: formType, error_code: 'out_of_area' }]);
      } finally { ctx.w.close(); }
    });
  });
}

// A posted token is spent. The stub gives each render or reset a token of its own.
describe('/intake/ quick lead: a spent token is never posted again, and a retry never gets stuck', () => {
  async function load() {
    const ctx = await loadIntake({ query: '?twa_form=long', turnstile: 'stuck', answer: { status: 500, body: {} } });
    let n = 0; const widgets = {};
    const give = (id) => setTimeout(() => widgets[id].callback(`token-${++n}-${TOKEN}`), 0);
    ctx.w.turnstile = {
      render(_el, opts) { const id = `w${Object.keys(widgets).length}`; widgets[id] = opts; give(id); return id; },
      reset(id) { if (widgets[id]) give(id); },
    };
    return ctx;
  }
  const tokens = (ctx) => ctx.posts.bodies.map((b) => b.cfToken);
  for (const [name, first, second] of [
    ['quick lead refused, then pressed again', 'submitQuickLead', 'submitQuickLead'],
    ['quick lead refused, then the full form', 'submitQuickLead', 'submitIntake'],
    ['full form refused, then the quick lead', 'submitIntake', 'submitQuickLead'],
  ]) {
    test(name, async () => {
      const ctx = await load();
      try {
        await ctx.w[first]();
        await ctx.w[second]();
        assert.equal(ctx.posts.length, 2);
        assert.ok(tokens(ctx).every((t) => /^token-/.test(t)));
        assert.notEqual(tokens(ctx)[0], tokens(ctx)[1]);
      } finally { ctx.w.close(); }
    });
  }
  test('the full form spends the quick widget\'s token: the quick lead still works afterwards', async () => {
    const ctx = await load();
    try {
      ctx.w.eval("_quick.id = turnstile.render('#turnstile-quick', { callback: (t) => { turnstileToken = _quick.token = t; _quick.stale = false; } })");
      await sleep(20);
      await ctx.w.submitIntake();
      await sleep(20);
      ctx.w.eval('turnstileToken = null');
      await ctx.w.submitQuickLead();
      assert.equal(ctx.posts.length, 2);
      assert.notEqual(tokens(ctx)[0], tokens(ctx)[1]);
    } finally { ctx.w.close(); }
  });
});
