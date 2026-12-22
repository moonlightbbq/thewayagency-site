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
const { renderHead_GTM } = require('../scripts/shared-templates.js');
// The context script the build writes into the head of /intake/ (its first script).
const HEAD_CTX = renderHead_GTM({ pageCtx: { page_type: 'quote_form', page_line: 'general', page_market: 'none' } }).match(/<script>[\s\S]*?<\/script>/)[0];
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

/** reply(body): what POST /api/intake answers: { status, body } or 'network', or a promise of one. */
async function load({ query = '', preview = false, stub = false, reply = () => ({ status: 200, body: { ok: true, reference: 'AAAAA', sessionId: UUID } }), host = 'www.thewayagency.com', local = {}, session = {}, headCtx = false, turnstileRender = () => {} } = {}) {
  const posts = [];
  const html = stub ? HTML : PAGE;
  const dom = new JSDOM(headCtx ? html.replace('</head>', () => HEAD_CTX + '</head>') : html, {
    runScripts: 'dangerously',
    url: `https://${host}/intake/${query}`,
    beforeParse(w) {
      if (preview) w.TWA_ENV = 'preview';
      for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, v);
      for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v);
      w.fetch = (input, init) => {
        const href = String(input);
        if (href.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(RULES) });
        if (href.includes('sage.thewayagency.com') && init && init.method === 'POST') posts.push({ url: href, body: JSON.parse(init.body) });
        if (href.endsWith('/api/intake')) {
          return Promise.resolve(reply(posts[posts.length - 1].body)).then((r) => {
            if (r === 'network') throw new TypeError('Failed to fetch');
            return { ok: r.status < 400, status: r.status, json: () => Promise.resolve(r.body) };
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, sessionId: 's1' }) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
      w.turnstile = { render(_el, opts) { turnstileRender(opts); return 'w1'; }, reset() {} };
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
// Copied into this realm, so deepEqual compares values only.
const dl = (w, event) => Array.from(w.dataLayer || []).filter((e) => e && e.event === event).map((e) => JSON.parse(JSON.stringify(e)));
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

  test('OUT_OF_AREA: one out_of_area error and no success', async () => {
    const r = await run(() => ({ status: 400, body: { ok: false, code: 'OUT_OF_AREA', error: 'We are not licensed there.' } }));
    assert.deepEqual(r.errors, [{ event: 'lead_submit_error', form_type: 'quote_full', error_code: 'out_of_area' }]);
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
    assert.deepEqual(r.errors, [{ event: 'lead_submit_error', form_type: 'quote_full', error_code: 'http_4xx' }]);
  });
  test('a full quote that could not be stored for replay (storage blocked): network, not offline_queued', async () => {
    const { w } = await load({ reply: () => 'network' });
    try {
      cart(w, ['auto']);
      w.Storage.prototype.setItem = () => { throw new Error('blocked'); };
      await w.submitShort();
      assert.deepEqual(dl(w, 'lead_submit_error'), [{ event: 'lead_submit_error', form_type: 'quote_full', error_code: 'network' }]);
    } finally { w.close(); }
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

// The offline queue (localStorage twa_intake_queue).
const QUEUE = 'twa_intake_queue';
const DAY = 24 * 60 * 60 * 1000;
const TOKEN = 'test-token-test-token-test-token-test-token';
const OK = { status: 200, body: { ok: true, reference: 'AAAAA', sessionId: UUID } };
const mintNow = (opts) => setTimeout(() => opts.callback(TOKEN), 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quotes = (posts) => posts.filter((p) => p.url.endsWith('/api/intake'));
const savedQuotes = (w) => [].concat(JSON.parse(w.localStorage.getItem(QUEUE) || '[]'));
const queuedItem = (ageMs, attribution) => JSON.stringify({
  payload: { sessionId: 's-old', firstName: ID.fname, email: ID.email, products: ['auto'], formData: {}, attribution, offline_replay: true, queued_at: Date.now() - ageMs },
  ref: 'QTEST', ts: Date.now() - ageMs,
});

describe('a queued quote is not sent again once the request got through', () => {
  // A quick lead carries less than the queued full quote: see 'a quick lead never clears a queued full quote'.
  for (const [label, submit, query] of [['full submit', 'submitShort', ''], ['full wizard submit', 'submitIntake', '?twa_form=long']]) {
    test(`failed submit, then a successful ${label}: the queue is gone and nothing is replayed`, async () => {
      let online = false;
      const { w, posts } = await load({ query, reply: () => (online ? OK : 'network'), turnstileRender: mintNow });
      try {
        cart(w, ['auto']);
        await w.submitIntake();
        assert.ok(w.localStorage.getItem(QUEUE), 'the failed submit was queued');
        assert.deepEqual(dl(w, 'lead_submit_error').map((e) => e.error_code), ['offline_queued']);
        online = true;
        w.eval(`turnstileToken = '${TOKEN}'`);
        await w[submit]();
        assert.equal(dl(w, SUCCESS).length, 1);
        assert.equal(w.localStorage.getItem(QUEUE), null, 'the visitor\'s details stayed in storage');
        const sent = quotes(posts).length;
        assert.equal(sent, 2);
        w.dispatchEvent(new w.Event('online'));
        await sleep(400);
        assert.equal(quotes(posts).length, sent, 'the old copy was sent as a second submission');
        assert.equal(dl(w, SUCCESS).length, 1);
      } finally { w.close(); }
    });
  }

  test('a replay still waiting for its security token when the retry succeeds sends nothing', async () => {
    const waiting = [];
    let online = false;
    const { w, posts } = await load({ reply: () => (online ? OK : 'network'), turnstileRender: (opts) => { if (opts.size === 'invisible') waiting.push(opts); } });
    try {
      cart(w, ['auto']);
      await w.submitShort();
      assert.ok(w.localStorage.getItem(QUEUE));
      online = true;
      // The failed submit's own replay check is already running; this one waits behind it.
      const replay = w.flushIntakeQueue();
      for (let i = 0; i < 100 && !waiting.length; i++) await sleep(5);
      assert.equal(waiting.length, 1, 'the replay is waiting for a token');
      w.eval(`turnstileToken = '${TOKEN}'`);
      await w.submitShort();
      assert.equal(quotes(posts).length, 2);
      waiting[0].callback(TOKEN);
      await replay;
      assert.equal(quotes(posts).length, 2);
    } finally { w.close(); }
  });
});

// SAGE's own rule (finalSubmitSessionAction in sage-server): a submit under a
// session a final submit already finished, with the same email and phone, is
// answered ok and NOT stored, whatever products it names.
function fakeSage() {
  const sage = { online: true, stored: [], finished: {} };
  sage.reply = (b) => {
    if (!sage.online) return 'network';
    const who = `${b.email}|${String(b.phone || '').replace(/\D/g, '')}`;
    if (b.sessionId && sage.finished[b.sessionId] === who) return { status: 200, body: { ok: true, reference: 'RPLAY', sessionId: b.sessionId } };
    const id = b.sessionId && !sage.finished[b.sessionId] ? b.sessionId : `00000000-0000-4000-8000-${String(sage.stored.length).padStart(12, '0')}`;
    sage.finished[id] = who;
    sage.stored.push(`${b.email}: ${b.products.join()}`);
    return { status: 200, body: { ok: true, reference: 'AAAAA', sessionId: id } };
  };
  return sage;
}
const OTHER = { email: 'qz.otherperson@example.com', phone: '(555) 555-0199' };
const itemOf = (payload, ageMs = DAY) => {
  const q = JSON.parse(queuedItem(ageMs));
  Object.assign(q.payload, payload);
  return JSON.stringify(q);
};
// Holds the replay's security tokens until mint() is called.
function heldTokens() {
  const held = [];
  return {
    render: (o) => { if (o.size === 'invisible') held.push(o); },
    requested: () => until(() => held.length, 'a replay token request'),
    mint: () => { for (const o of held.splice(0)) o.callback(TOKEN); },
  };
}
async function until(cond, what) {
  for (let i = 0; i < 400 && !cond(); i++) await sleep(5);
  assert.ok(cond(), 'timed out waiting for ' + what);
}

describe('a successful submit removes only its own queued quote', () => {
  for (const [label, submit, query] of [['full submit', 'submitShort', ''], ['quick lead', 'submitQuickLead', '?twa_form=long']]) {
    test(`another person's queued quote survives a ${label} and is replayed later`, async () => {
      const sage = fakeSage(), tokens = heldTokens(), stored = itemOf(OTHER);
      const { w, posts } = await load({ query, local: { [QUEUE]: stored }, reply: sage.reply, turnstileRender: tokens.render });
      try {
        cart(w, ['auto']);
        await w[submit]();
        assert.deepEqual(sage.stored, [`${ID.email}: auto`]);
        assert.equal(w.localStorage.getItem(QUEUE), stored, 'the other person\'s saved quote was thrown away');
        await tokens.requested();
        tokens.mint();
        await until(() => !w.localStorage.getItem(QUEUE), 'the replay');
        assert.deepEqual(sage.stored, [`${ID.email}: auto`, `${OTHER.email}: auto`]);
        assert.equal(quotes(posts).length, 2);
      } finally { w.close(); }
    });
  }

  test('a queued homeowners quote survives a quick auto-only lead, and SAGE stores it', async () => {
    const sage = fakeSage(), tokens = heldTokens();
    const { w, posts } = await load({ query: '?twa_form=long', reply: sage.reply, turnstileRender: tokens.render });
    try {
      w.eval(`sessionId = '${UUID}'`);
      sage.online = false;
      cart(w, ['homeowners']);
      await w.submitIntake();
      assert.equal(savedQuotes(w)[0].payload.sessionId, UUID);
      sage.online = true;
      w.eval(`turnstileToken = '${TOKEN}'`);
      cart(w, ['auto']);
      await w.submitQuickLead();
      assert.equal(quotes(posts)[1].body.sessionId, UUID);
      assert.deepEqual(savedQuotes(w).map((q) => q.payload.products), [['homeowners']]);
      await tokens.requested();
      tokens.mint();
      await until(() => !w.localStorage.getItem(QUEUE), 'the replay');
      assert.deepEqual(sage.stored, [`${ID.email}: auto`, `${ID.email}: homeowners`]);
      assert.equal(dl(w, SUCCESS).length, 2);
    } finally { w.close(); }
  });

  test('a replay finished the page\'s session: the same cart re-sent is still a replay, a bigger cart is stored', async () => {
    for (const [ids, stored] of [[['homeowners'], ['homeowners']], [['homeowners', 'auto'], ['homeowners', 'homeowners,auto']]]) {
      const sage = fakeSage();
      const { w } = await load({ reply: sage.reply, turnstileRender: mintNow });
      try {
        w.eval(`sessionId = '${UUID}'`);
        sage.online = false;
        cart(w, ['homeowners']);
        await w.submitShort();
        sage.online = true;
        await w.flushIntakeQueue();
        await w.flushIntakeQueue();
        assert.equal(w.localStorage.getItem(QUEUE), null);
        w.eval(`turnstileToken = '${TOKEN}'`);
        cart(w, ids);
        await w.submitShort();
        assert.deepEqual(sage.stored, stored.map((p) => `${ID.email}: ${p}`));
      } finally { w.close(); }
    }
  });

  test('the same request, typed differently and with one more product, clears the queue', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: itemOf({ email: ' QZ.LeadEvents@Example.com', phone: '1-555-555-0188' }) } });
    try {
      cart(w, ['auto', 'homeowners']);
      await w.submitShort();
      assert.equal(w.localStorage.getItem(QUEUE), null);
      assert.equal(quotes(posts).length, 1);
    } finally { w.close(); }
  });

  test('what was posted decides, not what the form says when SAGE answers', async () => {
    const mine = { email: ID.email, phone: ID.phone };
    for (const [queued, kept] of [[mine, false], [OTHER, true]]) {
      let answer;
      const { w, posts } = await load({ local: { [QUEUE]: itemOf(queued) }, reply: () => new Promise((r) => { answer = r; }) });
      try {
        cart(w, ['auto']);
        const submit = w.submitShort();
        await until(() => quotes(posts).length, 'the post');
        w.document.getElementById('i_email').value = OTHER.email;
        w.document.getElementById('i_phone').value = OTHER.phone;
        w.eval("selectedProducts.length = 0; selectedProducts.push('renters')");
        answer(OK);
        await submit;
        assert.equal(!!w.localStorage.getItem(QUEUE), kept);
      } finally { w.close(); }
    }
  });

  test('a different phone, a product that was not posted, or a queued quote with no contact or no products is not a match', async () => {
    for (const payload of [{ email: ID.email, phone: OTHER.phone }, { email: OTHER.email, phone: ID.phone }, { email: '', phone: '' }, { email: ID.email, phone: ID.phone, products: ['auto', 'homeowners'] }, { email: ID.email, phone: ID.phone, products: [] }, { email: ID.email, phone: ID.phone, products: undefined }]) {
      const stored = itemOf(payload);
      const { w } = await load({ local: { [QUEUE]: stored } });
      try {
        w.settleIntakeQueue(w.postedRequest({ email: payload.email && ID.email, phone: payload.phone && ID.phone, products: ['auto'] }));
        assert.equal(w.localStorage.getItem(QUEUE), stored, JSON.stringify(payload));
      } finally { w.close(); }
    }
  });
});

describe('a quick lead never clears a queued full quote', () => {
  test('failed full submit, then a successful quick lead: the full quote stays and SAGE stores it with its answers', async () => {
    const sage = fakeSage(), tokens = heldTokens();
    const { w, posts } = await load({ query: '?twa_form=long', reply: sage.reply, turnstileRender: tokens.render });
    try {
      w.eval(`sessionId = '${UUID}'`);
      sage.online = false;
      cart(w, ['auto']);
      await w.submitIntake();
      assert.equal(savedQuotes(w).length, 1, 'the failed full submit was queued');
      sage.online = true;
      w.eval(`turnstileToken = '${TOKEN}'`);
      await w.submitQuickLead();
      assert.equal(quotes(posts)[1].body.formData.quick_lead, 'true');
      const kept = savedQuotes(w);
      assert.deepEqual(kept.map((q) => q.payload.products), [['auto']], 'the quick lead threw the full quote away');
      // Under the session the quick lead finished, SAGE would answer it as a replay and store nothing.
      assert.equal(kept[0].payload.sessionId, null);
      await tokens.requested();
      tokens.mint();
      await until(() => !w.localStorage.getItem(QUEUE), 'the replay');
      assert.deepEqual(sage.stored, [`${ID.email}: auto`, `${ID.email}: auto`]);
      const replayed = quotes(posts).filter((p) => p.body.offline_replay);
      assert.equal(replayed.length, 1);
      assert.notEqual(replayed[0].body.formData.quick_lead, 'true');
    } finally { w.close(); }
  });

  test('settling: a quick lead removes a queued quick lead, a full submit removes both, a quick lead keeps a full quote', async () => {
    const mine = { email: ID.email, phone: ID.phone };
    for (const [queuedQuick, postedQuick, removed] of [[false, true, false], [true, true, true], [false, false, true], [true, false, true]]) {
      const stored = itemOf({ ...mine, formData: queuedQuick ? { quick_lead: 'true' } : {} });
      const { w } = await load({ local: { [QUEUE]: stored } });
      try {
        w.settleIntakeQueue(w.postedRequest({ ...mine, products: ['auto'], formData: postedQuick ? { quick_lead: 'true' } : {} }));
        assert.equal(w.localStorage.getItem(QUEUE) === null, removed, `queued quick ${queuedQuick}, posted quick ${postedQuick}`);
      } finally { w.close(); }
    }
  });
});

describe('a corrected resubmit from the same form replaces the queued one', () => {
  const FIX = { email: 'qz.corrected@example.com', phone: '(555) 555-0177' };
  for (const [label, session] of [['with a session id', UUID], ['with no session id', null]]) {
    for (const field of ['email', 'phone']) {
      test(`${label}: the ${field} corrected offline leaves one quote, the corrected one, and one lead`, async () => {
        const sage = fakeSage();
        const { w, posts } = await load({ reply: sage.reply, turnstileRender: mintNow });
        try {
          sage.online = false;
          cart(w, ['auto']);
          w.eval(`sessionId = ${JSON.stringify(session)}`);
          await w.submitShort();
          w.document.getElementById('i_' + field).value = FIX[field];
          w.eval(`sessionId = ${JSON.stringify(session)}; turnstileToken = '${TOKEN}'`);
          await w.submitShort();
          const saved = savedQuotes(w);
          assert.equal(saved.length, 1, 'both tries were kept');
          assert.equal(saved[0].payload[field], FIX[field]);
          sage.online = true;
          await w.flushIntakeQueue();
          assert.equal(w.localStorage.getItem(QUEUE), null);
          const replayed = quotes(posts).filter((p) => p.body.offline_replay);
          assert.equal(replayed.length, 1);
          assert.equal(replayed[0].body[field], FIX[field]);
          assert.equal(sage.stored.length, 1);
        } finally { w.close(); }
      });
    }
  }

  // Another person filling the form on the same device and session is a lead of their
  // own (SAGE files a different email or phone as a new lead), never a correction.
  for (const [label, session] of [['with a session id', UUID], ['with no session id', null]]) {
    const changes = [
      ['another person (name, email and phone)', { i_fname: 'Qzsecondfirst', i_lname: 'Qzsecondlast', i_email: OTHER.email, i_phone: OTHER.phone }],
      ['the same name with both email and phone changed', { i_email: OTHER.email, i_phone: OTHER.phone }],
      ['another name with the email kept', { i_fname: 'Qzsecondfirst', i_lname: 'Qzsecondlast', i_phone: OTHER.phone }],
    ];
    for (const [change, fields] of changes) {
      test(`${label}: ${change} on the same cart keeps both quotes, and both are sent`, async () => {
        const sage = fakeSage();
        const { w, posts } = await load({ reply: sage.reply, turnstileRender: mintNow });
        try {
          sage.online = false;
          cart(w, ['auto']);
          w.eval(`sessionId = ${JSON.stringify(session)}`);
          await w.submitShort();
          for (const [id, val] of Object.entries(fields)) w.document.getElementById(id).value = val;
          w.eval(`sessionId = ${JSON.stringify(session)}; turnstileToken = '${TOKEN}'`);
          await w.submitShort();
          const saved = savedQuotes(w);
          assert.deepEqual(saved.map((q) => q.payload.firstName), [ID.fname, fields.i_fname || ID.fname], 'the first person\'s quote was thrown away');
          assert.equal(saved[0].payload.phone, ID.phone);
          sage.online = true;
          await w.flushIntakeQueue();
          assert.equal(w.localStorage.getItem(QUEUE), null);
          assert.equal(quotes(posts).filter((p) => p.body.offline_replay).length, 2);
          assert.equal(sage.stored.length, 2);
        } finally { w.close(); }
      });
    }
  }

  test('genuinely different requests are both kept: another cart, another session, another visitor, or a quote from an earlier visit', async () => {
    const vid = (w) => w.eval('getVisitorId()');
    const cases = [
      ['another cart', (w) => itemOf({ ...OTHER, sessionId: UUID, products: ['renters'], twa_vid: vid(w) })],
      ['another session', (w) => itemOf({ ...OTHER, sessionId: UUID2, twa_vid: vid(w) })],
      ['another visitor', (w) => itemOf({ ...OTHER, sessionId: UUID, twa_vid: 'v-someone-else' })],
      ['no session, saved on an earlier visit', (w) => itemOf({ ...OTHER, sessionId: null, twa_vid: vid(w) })],
    ];
    for (const [label, make] of cases) {
      const { w } = await load({ reply: () => 'network' });
      try {
        const stored = make(w);
        w.localStorage.setItem(QUEUE, stored);
        w.eval(`sessionId = ${label.startsWith('no session') ? 'null' : `'${UUID}'`}; turnstileToken = '${TOKEN}'`);
        cart(w, ['auto']);
        await w.submitShort();
        assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [OTHER.email, ID.email], label);
      } finally { w.close(); }
    }
  });
});

describe('replays per check are capped, and SAGE\'s hourly limit stops a check', () => {
  const PEOPLE = [0, 1, 2].map((i) => ({ email: `qz.backlog${i}@example.com`, phone: `(555) 555-010${i}` }));
  const backlog = () => JSON.stringify(PEOPLE.map((p, i) => JSON.parse(itemOf({ ...p, sessionId: null }, (3 - i) * DAY))));

  // The page runs one check as it loads; pageCheck() waits for it.
  const pageCheck = (w) => w.eval('_replayChecks');

  test('three queued quotes: one check sends the two oldest, the next check the third', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: backlog() }, turnstileRender: mintNow });
    try {
      await pageCheck(w);
      assert.deepEqual(quotes(posts).map((p) => p.body.email), [PEOPLE[0].email, PEOPLE[1].email]);
      assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [PEOPLE[2].email]);
      await w.flushIntakeQueue();
      assert.deepEqual(quotes(posts).map((p) => p.body.email), PEOPLE.map((p) => p.email));
      assert.equal(w.localStorage.getItem(QUEUE), null);
    } finally { w.close(); }
  });

  test('two checks at once still send at most two each, never one quote twice', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: backlog() }, turnstileRender: mintNow });
    try {
      await Promise.all([w.flushIntakeQueue(), w.flushIntakeQueue()]);
      const sent = quotes(posts).map((p) => p.body.email);
      assert.deepEqual(sent, PEOPLE.map((p) => p.email));
    } finally { w.close(); }
  });

  // A quote SAGE refuses for itself (a 400 before its last try, a 403 with a token, a
  // 5xx) goes to the back, so it never holds a slot ahead of a quote SAGE would take.
  const refusals = [
    ['400 VALIDATION_ERROR', { status: 400, body: { ok: false, error: 'Invalid email', code: 'VALIDATION_ERROR' } }],
    ['403 with a token', { status: 403, body: { ok: false, error: 'Security check failed' } }],
    ['500', { status: 500, body: { ok: false, error: 'Server error' } }],
    ['502 with no JSON', { status: 502, body: null }],
  ];
  for (const [label, refusal] of refusals) {
    test(`two oldest quotes refused (${label}): the third goes out by the second check, and no check sends more than two`, async () => {
      const refused = new Set([PEOPLE[0].email, PEOPLE[1].email]);
      const { w, posts } = await load({ local: { [QUEUE]: backlog() }, reply: (b) => (refused.has(b.email) ? refusal : OK), turnstileRender: mintNow });
      try {
        await pageCheck(w);
        assert.equal(quotes(posts).length, 2, 'first check');
        await w.flushIntakeQueue();
        assert.equal(quotes(posts).length, 4, 'second check');
        assert.ok(quotes(posts).some((p) => p.body.email === PEOPLE[2].email), 'the valid quote never went out');
        assert.deepEqual(savedQuotes(w).map((q) => q.payload.email).sort(), [PEOPLE[0].email, PEOPLE[1].email], 'the refused quotes stay');
        assert.equal(dl(w, SUCCESS).length, 1);
        for (let i = 0; i < 3; i++) await w.flushIntakeQueue();
        const sent = quotes(posts).map((p) => p.body.email);
        assert.equal(sent.filter((e) => e === PEOPLE[2].email).length, 1, 'the accepted quote was sent again');
        assert.equal(sent.length, 10, 'two posts per check');
      } finally { w.close(); }
    });
  }

  test('a refused quote that went in the meantime is not put back', async () => {
    const { w } = await load();
    try {
      const list = JSON.parse(backlog()), first = JSON.stringify(list[0]);
      w.localStorage.setItem(QUEUE, JSON.stringify(list.slice(1)));
      w.requeueLast(first);
      assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [PEOPLE[1].email, PEOPLE[2].email]);
      w.localStorage.setItem(QUEUE, JSON.stringify(list));
      w.requeueLast(first);
      assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [PEOPLE[1].email, PEOPLE[2].email, PEOPLE[0].email]);
    } finally { w.close(); }
  });

  test('a rate-limit answer stops the check and keeps every quote, even a last try', async () => {
    const answers = [
      { status: 429, body: { error: 'Too many submissions. Please try again later.' } },
      { status: 429, body: null },
      { status: 400, body: { error: 'Too many submissions. Please try again later.' } },
      { status: 400, body: { error: 'Slow down', code: 'RATE_LIMITED' } },
    ];
    for (const answer of answers) {
      const stored = JSON.stringify(PEOPLE.map((p) => JSON.parse(itemOf({ ...p, sessionId: null }, 8 * DAY))));
      const { w, posts } = await load({ local: { [QUEUE]: stored }, reply: () => answer, turnstileRender: mintNow });
      try {
        await pageCheck(w);
        assert.equal(quotes(posts).length, 1, JSON.stringify(answer));
        assert.equal(w.localStorage.getItem(QUEUE), stored, JSON.stringify(answer));
        await w.flushIntakeQueue();
        assert.equal(quotes(posts).length, 2, 'one post per check');
        assert.equal(w.localStorage.getItem(QUEUE), stored);
        assert.equal(dl(w, SUCCESS).length, 0);
      } finally { w.close(); }
    }
  });
});

describe('a replay removes only the quote it sent', () => {
  for (const [label, age] of [['a fresh one', DAY], ['a last try', 8 * DAY]]) {
    test(`a newer quote queued while ${label} is in flight survives`, async () => {
      const answers = [], newer = itemOf(OTHER, 0);
      const { w, posts } = await load({ local: { [QUEUE]: queuedItem(age) }, reply: () => new Promise((r) => answers.push(r)), turnstileRender: mintNow });
      try {
        await until(() => quotes(posts).length, 'the replay');
        w.localStorage.setItem(QUEUE, newer);
        answers[0](OK);
        await until(() => dl(w, SUCCESS).length, 'the replayed lead');
        assert.equal(w.localStorage.getItem(QUEUE), newer);
        w.dispatchEvent(new w.Event('online'));
        await until(() => quotes(posts).length === 2, 'the newer quote\'s replay');
        assert.equal(quotes(posts)[1].body.email, OTHER.email);
      } finally { w.close(); }
    });
  }
  test('two triggers at once send it once', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: queuedItem(DAY) }, turnstileRender: mintNow });
    try {
      await Promise.all([w.flushIntakeQueue(), w.flushIntakeQueue()]);
      assert.equal(quotes(posts).length, 1);
    } finally { w.close(); }
  });
});

describe('the queue holds every quote that was saved', () => {
  const two = () => JSON.stringify([JSON.parse(itemOf(OTHER)), JSON.parse(itemOf({ email: ID.email, phone: ID.phone, sessionId: UUID2 }))]);

  for (const answer of ['fails on the network', 'never reaches SAGE while a replay is held back']) {
    test(`another person's quote is queued and a full submit ${answer}: both are saved, both reach SAGE`, async () => {
      const sage = fakeSage(), tokens = heldTokens();
      const { w } = await load({ local: { [QUEUE]: itemOf(OTHER) }, reply: sage.reply, turnstileRender: tokens.render });
      try {
        sage.online = false;
        if (answer.includes('held')) await tokens.requested();
        cart(w, ['auto']);
        const live = w.submitShort();
        tokens.mint();
        await live;
        assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [OTHER.email, ID.email]);
        sage.online = true;
        for (let i = 0; i < 200 && w.localStorage.getItem(QUEUE); i++) { w.dispatchEvent(new w.Event('online')); tokens.mint(); await sleep(10); }
        assert.deepEqual(sage.stored, [`${OTHER.email}: auto`, `${ID.email}: auto`]);
        assert.equal(dl(w, SUCCESS).length, 2);
      } finally { w.close(); }
    });
  }

  test('storage that is full: the new quote is not saved, the one already there stays', async () => {
    const stored = itemOf(OTHER);
    const { w } = await load({ local: { [QUEUE]: stored }, reply: () => 'network' });
    try {
      w.eval("Storage.prototype.setItem = function () { throw new Error('QuotaExceededError'); }");
      cart(w, ['auto']);
      await w.submitShort();
      assert.equal(w.localStorage.getItem(QUEUE), stored);
      assert.deepEqual(dl(w, 'lead_submit_error').map((e) => e.error_code), ['network']);
    } finally { w.close(); }
  });

  test('pressing Submit again offline keeps one copy of the same request, the newest; a different cart is added', async () => {
    const { w } = await load({ reply: () => 'network' });
    try {
      for (const ids of [['auto'], ['auto', 'homeowners'], ['renters']]) {
        w.eval(`turnstileToken = '${TOKEN}'`);
        cart(w, ids);
        await w.submitShort();
      }
      assert.deepEqual(savedQuotes(w).map((q) => q.payload.products), [['auto', 'homeowners'], ['renters']]);
    } finally { w.close(); }
  });

  test('one quote refused or failing does not hold up the next; each is settled on its own', async () => {
    for (const status of [400, 403, 500]) {
      const { w, posts } = await load({ local: { [QUEUE]: two() }, turnstileRender: mintNow, reply: (b) => (b.email === OTHER.email ? { status, body: { error: 'no' } } : OK) });
      try {
        await w.flushIntakeQueue();
        assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [OTHER.email], `${status}`);
        assert.equal(dl(w, SUCCESS).length, 1);
        assert.equal(quotes(posts).filter((p) => p.body.email === ID.email).length, 1);
      } finally { w.close(); }
    }
  });

  test('offline, over the hourly limit, or with no security token: one post per check, both quotes stay', async () => {
    const noToken = (o) => setTimeout(() => o['error-callback']('110200'), 0);
    for (const [reply, render] of [['network', mintNow], [{ status: 429, body: { error: 'Too many' } }, mintNow], [{ status: 403, body: { error: 'Verification failed' } }, noToken]]) {
      const stored = two();
      const { w, posts } = await load({ local: { [QUEUE]: stored }, reply: () => reply, turnstileRender: render });
      try {
        await w.flushIntakeQueue();
        const sent = quotes(posts).length;
        await w.flushIntakeQueue();
        assert.equal(quotes(posts).length, sent + 1);
        assert.equal(w.localStorage.getItem(QUEUE), stored);
      } finally { w.close(); }
    }
  });

  test('a quote over 30 days old goes unsent; the one beside it is sent', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: JSON.stringify([JSON.parse(itemOf(OTHER, 31 * DAY)), JSON.parse(itemOf({ email: ID.email }))]) }, turnstileRender: mintNow });
    try {
      await w.flushIntakeQueue();
      assert.deepEqual(quotes(posts).map((p) => p.body.email), [ID.email]);
      assert.equal(w.localStorage.getItem(QUEUE), null);
    } finally { w.close(); }
  });

  test('what is stored is not readable: nothing is sent, and the next failed submit is still saved', async () => {
    for (const junk of ['{oops', 'null', '7', '[null, {}]']) {
      const { w, posts } = await load({ local: { [QUEUE]: junk }, reply: () => 'network', turnstileRender: mintNow });
      try {
        await w.flushIntakeQueue();
        assert.equal(quotes(posts).length, 0);
        cart(w, ['auto']);
        await w.submitShort();
        assert.deepEqual(savedQuotes(w).map((q) => q.payload.email), [ID.email], junk);
      } finally { w.close(); }
    }
  });
});

describe('the same person\'s bigger cart while a replay is in flight', () => {
  // A homeowners quote is queued under this page's session and its replay is out;
  // release() lets SAGE's answer through (SAGE has stored it already when lateAnswer).
  async function replayInFlight({ session = UUID } = {}) {
    const sage = fakeSage();
    let release, hold = false;
    const ctx = await load({
      turnstileRender: mintNow,
      reply: (b) => {
        if (b.offline_replay && hold) { hold = false; const r = sage.reply(b); return new Promise((ok) => { release = () => ok(r); }); }
        return sage.reply(b);
      },
    });
    const { w, posts } = ctx;
    w.eval(`sessionId = ${JSON.stringify(session)}`);
    sage.online = false;
    cart(w, ['homeowners']);
    await w.submitShort();
    await w.flushIntakeQueue();
    const sent = quotes(posts).length;
    sage.online = true;
    hold = true;
    w.flushIntakeQueue();
    await until(() => quotes(posts).length > sent && release, 'the replay');
    w.eval(`turnstileToken = '${TOKEN}'`);
    return { ...ctx, sage, release: () => release() };
  }

  test('submitted live: SAGE stores the bigger cart too', async () => {
    const { w, sage, release } = await replayInFlight();
    try {
      cart(w, ['homeowners', 'auto']);
      await w.submitShort();
      release();
      await w.flushIntakeQueue();
      assert.deepEqual(sage.stored, [`${ID.email}: homeowners`, `${ID.email}: homeowners,auto`]);
      assert.equal(w.localStorage.getItem(QUEUE), null);
    } finally { w.close(); }
  });

  test('failed and queued: the next replay stores it', async () => {
    const { w, sage, release } = await replayInFlight();
    try {
      cart(w, ['homeowners', 'auto']);
      sage.online = false;
      await w.submitShort();
      sage.online = true;
      release();
      await w.flushIntakeQueue();
      await w.flushIntakeQueue();
      assert.deepEqual(sage.stored, [`${ID.email}: homeowners`, `${ID.email}: homeowners,auto`]);
      assert.equal(w.localStorage.getItem(QUEUE), null);
    } finally { w.close(); }
  });

  test('a quote already queued under the session a replay finishes goes as its own request', async () => {
    const sage = fakeSage(), mine = { email: ID.email, phone: ID.phone, sessionId: UUID2 };
    const { w } = await load({
      local: { [QUEUE]: JSON.stringify([JSON.parse(itemOf({ ...mine, products: ['homeowners'] })), JSON.parse(itemOf({ ...mine, products: ['auto'] }))]) },
      reply: sage.reply, turnstileRender: mintNow,
    });
    try {
      await w.flushIntakeQueue();
      assert.deepEqual(sage.stored, [`${ID.email}: homeowners`, `${ID.email}: auto`]);
      assert.equal(w.localStorage.getItem(QUEUE), null);
    } finally { w.close(); }
  });

  test('a replay SAGE refused did not finish the session: the bigger cart still goes under it', async () => {
    const { w, posts } = await load({ reply: (b) => (b.offline_replay ? { status: 429, body: { error: 'Too many' } } : 'network'), turnstileRender: mintNow });
    try {
      w.eval(`sessionId = '${UUID}'`);
      cart(w, ['homeowners']);
      await w.submitShort();
      await w.flushIntakeQueue();
      w.eval(`turnstileToken = '${TOKEN}'`);
      cart(w, ['homeowners', 'auto']);
      await w.submitShort();
      const live = quotes(posts).filter((p) => !p.body.offline_replay);
      assert.deepEqual(live.map((p) => p.body.sessionId), [UUID, UUID]);
    } finally { w.close(); }
  });
});

describe('a page with no session id: Submit pressed again after the replay got through', () => {
  for (const [label, ids, stored] of [['the same cart is one lead', ['auto'], ['auto']], ['a bigger cart is stored', ['auto', 'renters'], ['auto', 'auto,renters']]]) {
    test(label, async () => {
      const sage = fakeSage();
      const { w } = await load({ reply: sage.reply, turnstileRender: mintNow });
      try {
        assert.equal(w.eval('sessionId'), null);
        sage.online = false;
        cart(w, ['auto']);
        await w.submitShort();
        sage.online = true;
        await w.flushIntakeQueue();
        await w.flushIntakeQueue();
        assert.equal(w.localStorage.getItem(QUEUE), null);
        w.eval(`turnstileToken = '${TOKEN}'`);
        cart(w, ids);
        await w.submitShort();
        assert.deepEqual(sage.stored, stored.map((p) => `${ID.email}: ${p}`));
        assert.equal(dl(w, SUCCESS).length, stored.length);
      } finally { w.close(); }
    });
  }
  test('a quote from an earlier visit does not give this page its session id', async () => {
    const { w } = await load({ local: { [QUEUE]: itemOf({ sessionId: null }) }, turnstileRender: mintNow });
    try {
      await w.flushIntakeQueue();
      assert.equal(w.localStorage.getItem(QUEUE), null);
      assert.equal(w.eval('sessionId'), null);
    } finally { w.close(); }
  });
});

describe('no replay while a live submit is in flight; one check when it has finished', () => {
  for (const [label, submit, query] of [['full submit', 'submitShort', ''], ['quick lead', 'submitQuickLead', '?twa_form=long']]) {
    test(`${label}: held back while it runs, sent after it fails`, async () => {
      const tokens = heldTokens();
      let answer;
      const { w, posts } = await load({
        query, local: { [QUEUE]: itemOf(OTHER) }, turnstileRender: tokens.render,
        reply: (b) => (b.email === OTHER.email ? OK : new Promise((r) => { answer = r; })),
      });
      try {
        await tokens.requested();      // the page-load check is waiting for its token
        cart(w, ['auto']);
        const live = w[submit]();
        await until(() => quotes(posts).length, 'the live post');
        tokens.mint();                 // and gets it while the live submit runs
        w.dispatchEvent(new w.Event('online'));
        await sleep(100);
        tokens.mint();
        await sleep(50);
        assert.deepEqual(quotes(posts).map((p) => p.body.email), [ID.email]);
        answer({ status: 500, body: { ok: false } });
        await live;
        await tokens.requested();
        tokens.mint();
        await until(() => !w.localStorage.getItem(QUEUE), 'the replay');
        assert.deepEqual(quotes(posts).map((p) => p.body.email), [ID.email, OTHER.email]);
      } finally { w.close(); }
    });
    test(`${label} that throws: the queue is still replayed and the next submit still goes`, async () => {
      const tokens = heldTokens();
      const { w, posts } = await load({ query, local: { [QUEUE]: itemOf(OTHER) }, turnstileRender: tokens.render });
      try {
        cart(w, ['auto']);
        w.eval("window._attr = TWA.getAttribution; TWA.getAttribution = function () { throw new Error('boom'); }");
        await assert.rejects(w[submit](), /boom/);
        w.eval('TWA.getAttribution = window._attr');
        await tokens.requested();
        tokens.mint();
        await until(() => !w.localStorage.getItem(QUEUE), 'the replay');
        await w[submit]();
        assert.deepEqual(quotes(posts).map((p) => p.body.email), [OTHER.email, ID.email]);
      } finally { w.close(); }
    });
  }
});

describe('how long a queued quote is kept', () => {
  test('6 days old, back online: replayed on page load with a fresh token, counted once, then cleared', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: queuedItem(6 * DAY) }, turnstileRender: mintNow });
    try {
      for (let i = 0; i < 200 && w.localStorage.getItem(QUEUE); i++) await sleep(10);
      assert.equal(quotes(posts).length, 1, 'a real offline lead was lost');
      const b = quotes(posts)[0].body;
      assert.equal(b.sessionId, 's-old');
      assert.equal(b.firstName, ID.fname);
      assert.equal(b.offline_replay, true);
      assert.equal(b.cfToken, TOKEN);
      assert.equal(w.localStorage.getItem(QUEUE), null);
      assert.equal(dl(w, SUCCESS).length, 1);
    } finally { w.close(); }
  });

  test('6 days old and still offline: kept for the next try', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: queuedItem(6 * DAY) }, reply: () => 'network', turnstileRender: mintNow });
    try {
      for (let i = 0; i < 200 && !quotes(posts).length; i++) await sleep(10);
      await sleep(30);
      assert.equal(quotes(posts).length, 1);
      assert.ok(w.localStorage.getItem(QUEUE));
    } finally { w.close(); }
  });

  test('6 days old and SAGE refuses: kept', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: queuedItem(6 * DAY) }, reply: () => ({ status: 403, body: { ok: false } }), turnstileRender: mintNow });
    try {
      await w.flushIntakeQueue();
      assert.ok(quotes(posts).length >= 1);
      assert.ok(w.localStorage.getItem(QUEUE));
    } finally { w.close(); }
  });

  // Over 7 days old, or no usable save time: a refusal of the quote itself is final.
  const aged = (ts) => { const q = JSON.parse(queuedItem(0)); q.ts = ts; q.payload.queued_at = ts; return JSON.stringify(q); };
  const OVERDUE = {
    '8 days old': () => aged(Date.now() - 8 * DAY),
    '29 days old': () => aged(Date.now() - 29 * DAY),
    'no save time': () => aged(undefined),
    'an unreadable save time': () => aged('last Tuesday'),
    'a save time in the future': () => aged(Date.now() + 3 * DAY),
    'a save time from a reset device clock (1970)': () => aged(86400000),
  };
  const REFUSED = { status: 400, body: { error: 'At least one product must be selected' } };
  for (const [label, item] of Object.entries(OVERDUE)) {
    test(`${label}: gone once SAGE accepts it or refuses its content`, async () => {
      for (const [reply, leads] of [[OK, 1], [REFUSED, 0]]) {
        const { w, posts } = await load({ local: { [QUEUE]: item() }, reply: () => reply, turnstileRender: mintNow });
        try {
          await w.flushIntakeQueue();
          await w.flushIntakeQueue();
          assert.equal(quotes(posts).length, 1, `${reply.status}: sent once`);
          assert.equal(quotes(posts)[0].body.sessionId, 's-old');
          assert.equal(w.localStorage.getItem(QUEUE), null, `${reply.status}`);
          assert.equal(dl(w, SUCCESS).length, leads);
        } finally { w.close(); }
      }
    });
    test(`${label}: an answer that can change next time (403, 429, 5xx, a 400 that is not SAGE's) keeps it, and it is stored later`, async () => {
      for (const reply of [{ status: 403, body: { error: 'Verification failed' } }, { status: 429, body: { error: 'Too many' } }, { status: 500, body: { error: 'Failed' } }, { status: 503, body: null }, { status: 400, body: null }]) {
        const stored = item();
        let answer = reply;
        const { w, posts } = await load({ local: { [QUEUE]: stored }, reply: () => answer, turnstileRender: mintNow });
        try {
          await w.flushIntakeQueue();
          assert.ok(quotes(posts).length >= 1);
          assert.equal(w.localStorage.getItem(QUEUE), stored, `${reply.status}: a saved quote was thrown away`);
          answer = OK;
          await w.flushIntakeQueue();
          assert.equal(w.localStorage.getItem(QUEUE), null);
          assert.equal(dl(w, SUCCESS).length, 1);
        } finally { w.close(); }
      }
    });
    test(`${label}, no answer at all (offline): kept, and tried again`, async () => {
      const stored = item();
      const { w, posts } = await load({ local: { [QUEUE]: stored }, reply: () => 'network', turnstileRender: mintNow });
      try {
        await w.flushIntakeQueue();
        const tries = quotes(posts).length;
        assert.ok(tries >= 1);
        assert.equal(w.localStorage.getItem(QUEUE), stored);
        await w.flushIntakeQueue();
        assert.equal(quotes(posts).length, tries + 1);
      } finally { w.close(); }
    });
  }

  test('a fresh quote, or one saved by a clock a little fast, stays even when SAGE refuses its content', async () => {
    for (const ts of [Date.now() - 6 * DAY, Date.now() + 2 * 60 * 1000, Date.now() + 23 * 60 * 60 * 1000]) {
      const stored = aged(ts);
      const { w, posts } = await load({ local: { [QUEUE]: stored }, reply: () => REFUSED, turnstileRender: mintNow });
      try {
        await w.flushIntakeQueue();
        assert.ok(quotes(posts).length >= 1);
        assert.equal(w.localStorage.getItem(QUEUE), stored);
      } finally { w.close(); }
    }
  });

  test('31 days old: deleted and never sent', async () => {
    const { w, posts } = await load({ local: { [QUEUE]: queuedItem(31 * DAY) }, turnstileRender: mintNow });
    try {
      await w.flushIntakeQueue();
      await sleep(300);
      assert.equal(w.localStorage.getItem(QUEUE), null);
      assert.equal(quotes(posts).length, 0);
      assert.equal(dl(w, SUCCESS).length, 0);
    } finally { w.close(); }
  });

  test('the replay\'s event carries the market SAGE receives, not the later session\'s', async () => {
    const { w, posts } = await load({
      local: { [QUEUE]: queuedItem(DAY, { session_market: 'owensboro' }) }, session: { twa_mkt: 'tn' }, turnstileRender: mintNow,
    });
    try {
      for (let i = 0; i < 200 && w.localStorage.getItem(QUEUE); i++) await sleep(10);
      assert.equal(quotes(posts)[0].body.attribution.session_market, 'owensboro');
      assert.equal(dl(w, SUCCESS)[0].market, 'owensboro');
    } finally { w.close(); }
  });
});

describe('the market of the page whose form was used', () => {
  const run = async (query, stored) => {
    const { w, posts } = await load({ query, headCtx: true, session: stored ? { twa_mkt: stored } : {} });
    try {
      cart(w, ['auto']);
      await w[query.includes('twa_form=long') ? 'submitQuickLead' : 'submitShort']();
      return { stored: w.sessionStorage.getItem('twa_mkt'), event: dl(w, SUCCESS)[0].market, sage: quotes(posts)[0].body.attribution.session_market };
    } finally { w.close(); }
  };
  test('a valid ?market= replaces the stored one, in the event and in what SAGE receives', async () => {
    const want = { stored: 'mt-washington', event: 'mt-washington', sage: 'mt-washington' };
    assert.deepEqual(await run('?market=mt-washington&src=inline', 'owensboro'), want);
    assert.deepEqual(await run('?market=mt-washington&src=inline&twa_form=long', 'owensboro'), want);
    assert.deepEqual(await run('?market=mt-washington&src=inline'), want);
  });
  test('none, junk or no ?market= keeps the stored one', async () => {
    for (const q of ['', '?market=none', '?market=Jordan%20Q', '?market=']) {
      assert.deepEqual(await run(q, 'owensboro'), { stored: 'owensboro', event: 'owensboro', sage: 'owensboro' }, q);
    }
  });
  test('any other page still keeps the session\'s first market', () => {
    const script = renderHead_GTM({ pageCtx: { page_type: 'geo_hub', page_line: 'general', page_market: 'tn' } }).match(/<script>[\s\S]*?<\/script>/)[0];
    for (const [stored, want] of [['owensboro', 'owensboro'], [null, 'tn']]) {
      const { window: w } = new JSDOM(`<!DOCTYPE html><html><head>${script}</head><body></body></html>`, {
        url: 'https://www.thewayagency.com/insurance/nashville-tn?market=in', runScripts: 'dangerously',
        beforeParse(x) { if (stored) x.sessionStorage.setItem('twa_mkt', stored); },
      });
      assert.equal(w.sessionStorage.getItem('twa_mkt'), want);
      w.close();
    }
  });
});

describe('the ?src= value is cleaned before it reaches the dataLayer', () => {
  const RAW = 'Jordan Q <jordan@example.com> ' + 'x'.repeat(60);
  const CLEAN = 'jordanqjordanexamplecomxxxxxxxxxxxxxxx'.slice(0, 30);
  for (const [submit, extra, stub] of [['submitShort', '', false], ['submitQuickLead', '&twa_form=long', false], ['submitShort', '', true]]) {
    test(`${submit}${stub ? ' without attribution.js' : ''}: every event is clean, SAGE gets the value as before`, async () => {
      const { w, posts } = await load({ query: '?src=' + encodeURIComponent(RAW) + extra, stub });
      try {
        cart(w, ['auto']);
        await w[submit]();
        assert.equal(dl(w, 'intake_start')[0].intake_source, CLEAN);
        assert.equal(dl(w, 'conversion')[0].conversion_source, CLEAN);
        assert.ok(!JSON.stringify(w.dataLayer).includes('jordan@example.com') && !JSON.stringify(w.dataLayer).includes('x'.repeat(31)));
        assert.equal(quotes(posts)[0].body.formData.lead_source, RAW);
      } finally { w.close(); }
    });
  }
  test('the same rule and cap as form_type; an ordinary code is unchanged; nothing usable is direct', async () => {
    const { w } = await load({ headCtx: true, query: '?src=flyer-stm' });
    try {
      assert.equal(dl(w, 'intake_entry')[0].source, 'flyer-stm');
      assert.equal(dl(w, 'intake_start')[0].intake_source, 'flyer-stm');
      for (const v of [RAW, 'inline', 'A,b_c-9', '']) {
        w.TWA.pushLeadEvent(SUCCESS, { form_type: v });
        assert.equal(w.eventToken(v), dl(w, SUCCESS).pop().form_type);
      }
    } finally { w.close(); }
    const junk = await load({ headCtx: true, query: '?src=%40%40' });
    try {
      assert.equal(dl(junk.w, 'intake_entry')[0].source, 'direct');
      assert.equal(dl(junk.w, 'intake_start')[0].intake_source, 'direct');
    } finally { junk.w.close(); }
  });
});

describe('?product=, ?city=, ?line= and ?agent= are cleaned the same way', () => {
  const RAW = 'Jordan Q <jordan@example.com> ' + 'x'.repeat(60);
  const CLEAN = 'jordanqjordanexamplecomxxxxxxxxxxxxxxx'.slice(0, 30);
  test('no raw value reaches the dataLayer; SAGE gets the agent as it came', async () => {
    const q = ['product', 'city', 'line', 'agent'].map((k) => `${k}=${encodeURIComponent(RAW)}`).join('&');
    const { w, posts } = await load({ query: '?' + q });
    try {
      cart(w, ['auto']);
      await w.submitShort();
      const { product, city, line } = dl(w, 'intake_entry')[0];
      assert.deepEqual({ product, city, line }, { product: CLEAN, city: CLEAN, line: CLEAN });
      for (const e of ['intake_start', 'intake_complete']) assert.equal(dl(w, e)[0].intake_agent, CLEAN, e);
      const all = JSON.stringify(w.dataLayer);
      assert.ok(!all.includes('jordan@example.com') && !all.includes('x'.repeat(31)));
      assert.equal(quotes(posts)[0].body.agent, RAW);
    } finally { w.close(); }
  });
  test('ordinary values keep their meaning; absent ones stay empty', async () => {
    const a = await load({ query: '?product=commercial_auto&city=Owensboro&line=life-health&agent=sheilia-royal' });
    try {
      const { product, city, line } = dl(a.w, 'intake_entry')[0];
      assert.deepEqual({ product, city, line }, { product: 'commercial_auto', city: 'owensboro', line: 'life-health' });
      assert.equal(dl(a.w, 'intake_start')[0].intake_agent, 'sheilia-royal');
    } finally { a.w.close(); }
    const b = await load();
    try {
      const { product, city, line } = dl(b.w, 'intake_entry')[0];
      assert.deepEqual({ product, city, line }, { product: '', city: '', line: '' });
      assert.equal(dl(b.w, 'intake_start')[0].intake_agent, '');
    } finally { b.w.close(); }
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
