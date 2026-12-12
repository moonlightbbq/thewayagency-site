/**
 * The browser's success events (lead-measurement 1.3, 3.3.9; CONV-02, CONV-11).
 *
 * SAGE sends the one generate_lead key event from the server. The browser pushes
 * lead_submit_success to the dataLayer ONLY after SAGE answered ok:true, once per
 * lead_id, with ids and enums and never a name, email or phone. A refused or
 * failed submit pushes lead_submit_error and no success. A preview build
 * (window.TWA_ENV === 'preview') posts test_mode:true; production never does.
 * The wizard must still send the lead when attribution fails.
 *
 * Drives the REAL src/intake.html in jsdom with src/js/attribution.js inlined;
 * every fetch is answered locally (nothing reaches SAGE). Synthetic values only.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'src', 'intake.html'), 'utf8');
const ATTR = fs.readFileSync(path.join(ROOT, 'src', 'js', 'attribution.js'), 'utf8');
const PAGE = HTML.replace('<script src="/src/js/attribution.js"></script>', '<script>' + ATTR + '</script>');

const UUID = '3f0c9a52-5b7e-4a53-9c1f-0a6f2f1d7b11';
const UUID2 = '8a1d4e60-2c3b-4f7a-8e55-1b9c0d2e3f44';
const RULES = {
  serviceStates: ['KY', 'IN', 'TN'],
  productLines: { auto: 'personal', homeowners: 'personal', renters: 'personal', bop: 'commercial', term_life: 'life', medicare: 'health' },
  stateNames: { KY: 'Kentucky' }, declineTemplate: "We aren't licensed in {{STATE}}.", stateToken: '{{STATE}}',
};
// Distinctive synthetic identity: none of it may reach a pushed event.
const ID = { fname: 'Qzfirstname', lname: 'Qzlastname', email: 'qz.leadevents@example.com', phone: '(555) 555-0188' };

/** reply(): what POST /api/intake answers: { status, body } or 'network'. */
async function load({ query = '', preview = false, stub = false, reply = () => ({ status: 200, body: { ok: true, reference: 'AAAAA', sessionId: UUID } }), host = 'www.thewayagency.com' } = {}) {
  const posts = [];
  const dom = new JSDOM(stub ? HTML : PAGE, {
    runScripts: 'dangerously',
    url: `https://${host}/intake/${query}`,
    beforeParse(w) {
      if (preview) w.TWA_ENV = 'preview';
      w.fetch = (input, init) => {
        const href = String(input);
        if (href.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(RULES) });
        if (href.includes('sage.thewayagency.com') && init && init.method === 'POST') posts.push({ url: href, body: JSON.parse(init.body) });
        if (href.endsWith('/api/intake')) {
          const r = reply(posts[posts.length - 1].body);
          if (r === 'network') return Promise.reject(new TypeError('Failed to fetch'));
          return Promise.resolve({ ok: r.status < 400, status: r.status, json: () => Promise.resolve(r.body) });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, sessionId: 's1' }) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
      w.turnstile = { render() { return 'w1'; }, reset() {} };
    },
  });
  const w = dom.window;
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 5));
    if (w.serviceStateNames && w.serviceStateNames()) break;
  }
  w.eval("_turnstileSiteKey = 'test-key-test-key-test-key'; turnstileToken = 'test-token-test-token-test-token-test-token'");
  const set = { i_fname: ID.fname, i_lname: ID.lname, i_email: ID.email, i_phone: ID.phone, i_state: 'KY' };
  for (const [id, val] of Object.entries(set)) { const el = w.document.getElementById(id); if (el) el.value = val; }
  return { w, posts };
}
const cart = (w, ids) => w.eval(`selectedProducts = ${JSON.stringify(ids)}`);
const dl = (w, event) => (w.dataLayer || []).filter((e) => e && e.event === event).map((e) => JSON.parse(JSON.stringify(e)));
const SUCCESS = 'lead_submit_success';

describe('lead_submit_success: after SAGE says ok, once per lead', () => {
  test('quick lead: one event with the lead id, form, line and personal product; nothing about the person', async () => {
    const { w } = await load({ query: '?twa_form=long' });
    try {
      cart(w, ['auto']);
      await w.submitQuickLead();
      const ev = dl(w, SUCCESS);
      assert.equal(ev.length, 1);
      assert.deepEqual(ev[0], { event: SUCCESS, lead_id: UUID, form_type: 'quote_quick', line_of_business: 'personal', products: 'auto', market: 'none' });
      assert.ok(!('error_code' in ev[0]) || ev[0].error_code === undefined);
    } finally { w.close(); }
  });

  test('full (short-form) submit: form_type quote_full', async () => {
    const { w } = await load();
    try {
      cart(w, ['auto', 'homeowners']);
      await w.submitShort();
      const ev = dl(w, SUCCESS);
      assert.equal(ev.length, 1);
      assert.equal(ev[0].lead_id, UUID);
      assert.equal(ev[0].form_type, 'quote_full');
      assert.equal(ev[0].line_of_business, 'personal');
      assert.equal(ev[0].products, 'auto,homeowners');
    } finally { w.close(); }
  });

  test('mixed lines say mixed; a commercial cart names its product; life and Medicare ids never ride', async () => {
    const cases = [
      [['auto', 'bop'], 'mixed', 'auto,bop'],
      [['bop'], 'commercial', 'bop'],
      [['medicare'], 'health', ''],
      [['term_life'], 'life', ''],
      [['auto', 'medicare'], 'mixed', 'auto'],
    ];
    for (const [ids, line, products] of cases) {
      const { w } = await load({ query: '?twa_form=long' });
      try {
        cart(w, ids);
        await w.submitQuickLead();
        const ev = dl(w, SUCCESS);
        assert.equal(ev.length, 1, ids.join());
        assert.equal(ev[0].line_of_business, line, ids.join());
        assert.equal(ev[0].products, products, ids.join());
      } finally { w.close(); }
    }
  });

  test('no event carries the name, email or phone, and the whole dataLayer carries none of it raw', async () => {
    const { w } = await load();
    try {
      cart(w, ['auto']);
      await w.submitShort();
      const all = JSON.stringify(w.dataLayer.map((e) => (e && e.length !== undefined && typeof e !== 'string' ? Array.from(e) : e)));
      for (const raw of [ID.fname, ID.lname, ID.email, '555-0188', '5555550188', 'leadevents']) {
        assert.ok(!all.includes(raw), `${raw} reached the dataLayer`);
      }
    } finally { w.close(); }
  });

  test('the same lead id twice pushes once; a different id pushes again', async () => {
    const { w } = await load();
    try {
      assert.equal(w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID, form_type: 'quote_quick' }), true);
      assert.equal(w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID, form_type: 'quote_quick' }), false);
      assert.equal(w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID2, form_type: 'quote_quick' }), true);
      assert.equal(dl(w, SUCCESS).length, 2);
    } finally { w.close(); }
  });

  test('submitting twice with the same SAGE answer is still one event', async () => {
    const { w } = await load();
    try {
      cart(w, ['auto']);
      await w.submitShort();
      await w.submitShort();
      assert.equal(dl(w, SUCCESS).length, 1);
    } finally { w.close(); }
  });

  test('the guard survives a reload of the page within the session (sessionStorage), not across sessions', async () => {
    const a = await load();
    try {
      assert.equal(a.w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID, form_type: 'quote_full' }), true);
      assert.ok(a.w.sessionStorage.getItem(`twa_lead_evt:${SUCCESS}:${UUID}`));
    } finally { a.w.close(); }
  });

  test('a market stored by the page context rides on the event; junk does not', async () => {
    const { w } = await load();
    try {
      w.sessionStorage.setItem('twa_mkt', 'mt-washington');
      w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID, form_type: 'quote_full' });
      assert.equal(dl(w, SUCCESS)[0].market, 'mt-washington');
      w.sessionStorage.setItem('twa_mkt', 'jordan@example.com');
      w.TWA.pushLeadEvent(SUCCESS, { lead_id: UUID2, form_type: 'quote_full', market: 'also junk' });
      assert.equal(dl(w, SUCCESS)[1].market, 'none');
    } finally { w.close(); }
  });

  test('a lead id or form value that is not a machine token cannot smuggle text in', async () => {
    const { w } = await load();
    try {
      w.TWA.pushLeadEvent(SUCCESS, { lead_id: 'jordan@example.com', form_type: 'Jordan Q. Public', line_of_business: '(555) 555-0188', products: 'a b c' });
      const ev = dl(w, SUCCESS)[0];
      assert.equal(ev.lead_id, '');
      assert.doesNotMatch(JSON.stringify(ev), /[@()\s]/);
    } finally { w.close(); }
  });

  test('an unknown event name is refused', async () => {
    const { w } = await load();
    try {
      assert.equal(w.TWA.pushLeadEvent('conversion', { lead_id: UUID }), false);
      assert.equal(dl(w, 'conversion').length, 0);
    } finally { w.close(); }
  });
});

describe('a refused or failed submit pushes an error and never a success', () => {
  const run = async (reply, submit = 'submitShort', query = '') => {
    const { w } = await load({ reply, query });
    try {
      cart(w, ['auto']);
      await w[submit]();
      return { errors: dl(w, 'lead_submit_error'), successes: dl(w, SUCCESS), conversions: dl(w, 'conversion') };
    } finally { w.close(); }
  };

  test('OUT_OF_AREA is a decline, not an error: no error event (as before) and no success', async () => {
    const r = await run(() => ({ status: 400, body: { ok: false, code: 'OUT_OF_AREA', error: 'We are not licensed there.' } }));
    assert.equal(r.errors.length, 0);
    assert.equal(r.successes.length, 0);
  });
  test('403: http_403 (existing code)', async () => {
    const r = await run(() => ({ status: 403, body: { ok: false } }));
    assert.deepEqual([...r.errors.map((e) => e.error_code)], ['http_403']);
    assert.equal(r.successes.length, 0);
  });
  test('500: http_5xx', async () => {
    const r = await run(() => ({ status: 500, body: { ok: false } }), 'submitQuickLead', '?twa_form=long');
    assert.deepEqual([...r.errors.map((e) => e.error_code)], ['http_5xx']);
    assert.equal(r.successes.length, 0);
  });
  test('a rejected fetch: network (quick lead, which shows the call/text fallback)', async () => {
    const r = await run(() => 'network', 'submitQuickLead', '?twa_form=long');
    assert.deepEqual([...r.errors.map((e) => e.error_code)], ['network']);
    assert.equal(r.successes.length, 0);
  });
  test('an ok:false answer on a 200 is an error, not a success', async () => {
    const r = await run(() => ({ status: 200, body: { ok: false, error: 'Server error' } }));
    assert.equal(r.successes.length, 0);
    assert.equal(r.conversions.length, 0);
  });
  test('the offline queue is not a lead; replaying it once SAGE answers ok is, exactly once', async () => {
    let online = false;
    const { w, posts } = await load({ reply: () => (online ? { status: 200, body: { ok: true, reference: 'AAAAA', sessionId: UUID } } : 'network') });
    try {
      cart(w, ['auto']);
      await w.submitShort();
      assert.equal(dl(w, SUCCESS).length, 0, 'queued offline: nothing stored by SAGE yet');
      assert.ok(w.localStorage.getItem('twa_intake_queue'));
      online = true;
      await w.flushIntakeQueue();
      assert.equal(dl(w, SUCCESS).length, 1);
      assert.equal(dl(w, SUCCESS)[0].form_type, 'quote_full');
      assert.equal(dl(w, SUCCESS)[0].lead_id, UUID);
      assert.equal(w.localStorage.getItem('twa_intake_queue'), null);
      assert.ok(posts.length >= 2);
    } finally { w.close(); }
  });
});

describe('after a successful quick lead the page is finished', () => {
  test('trackAbandonment pushes nothing (CONV-08 stays fixed)', async () => {
    const { w } = await load({ query: '?twa_form=long' });
    try {
      cart(w, ['auto']);
      await w.submitQuickLead();
      assert.equal(w.eval('_submitted'), true);
      w.trackAbandonment();
      assert.equal(dl(w, 'intake_abandoned').length, 0);
    } finally { w.close(); }
  });
});

describe('preview builds post test_mode; production never does', () => {
  test('TWA_ENV=preview: every post to SAGE carries test_mode:true', async () => {
    const { w, posts } = await load({ preview: true });
    try {
      cart(w, ['auto']);
      await w.submitShort();
      assert.ok(posts.length >= 1);
      for (const p of posts) assert.equal(p.body.test_mode, true, p.url);
    } finally { w.close(); }
    const q = await load({ preview: true, query: '?twa_form=long' });
    try {
      cart(q.w, ['auto']);
      await q.w.submitQuickLead();
      assert.ok(q.posts.length >= 1);
      for (const p of q.posts) assert.equal(p.body.test_mode, true, p.url);
    } finally { q.w.close(); }
  });
  test('production origins (www and the apex, with ?agent=) send no test_mode key', async () => {
    for (const [host, query] of [['www.thewayagency.com', ''], ['thewayagency.com', '?agent=sheilia-royal']]) {
      const { w, posts } = await load({ host, query });
      try {
        cart(w, ['auto']);
        await w.submitShort();
        assert.ok(posts.length >= 1);
        for (const p of posts) assert.ok(!('test_mode' in p.body), `${host}${query} ${p.url}`);
      } finally { w.close(); }
    }
  });
});

describe('attribution failing never stops a lead', () => {
  test('without attribution.js (the resilience stub): the lead is posted with no GA ids, and no event, no throw', async () => {
    const { w, posts } = await load({ stub: true });
    try {
      cart(w, ['auto']);
      await w.submitShort();
      assert.equal(posts.length, 1);
      assert.deepEqual({ ...posts[0].body._tracking }, {});
      assert.equal(dl(w, SUCCESS).length, 0);
      assert.equal(w.document.getElementById('ref-number').textContent, 'Reference: #AAAAA');
    } finally { w.close(); }
  });

  test('getTrackingIds and pushLeadEvent throwing: the lead is still posted and the page still confirms', async () => {
    const { w, posts } = await load();
    try {
      w.eval("TWA.getTrackingIds = function () { throw new Error('cookie jar exploded'); }; TWA.pushLeadEvent = function () { throw new Error('boom'); }");
      cart(w, ['auto']);
      await w.submitShort();
      assert.equal(posts.length, 1);
      assert.deepEqual({ ...posts[0].body._tracking }, {});
      assert.equal(w.document.getElementById('ref-number').textContent, 'Reference: #AAAAA');
    } finally { w.close(); }
  });

  test('the real session ids ride the post when the GA cookie is there', async () => {
    const { w, posts } = await load();
    try {
      w.document.cookie = '_ga=GA1.1.111.222;path=/';
      w.document.cookie = '_ga_QA=GS2.1.s1727800000$o3$g1$t1727800100$j0$l0$h0;path=/';
      cart(w, ['auto']);
      await w.submitShort();
      assert.equal(posts[0].body._tracking.ga_client_id, '111.222');
      assert.equal(posts[0].body._tracking.ga_session_id, '1727800000');
      assert.equal(posts[0].body._tracking.ga_session_number, '3');
    } finally { w.close(); }
  });
});
