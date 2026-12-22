/**
 * The contact form's success events (lead-measurement 3.3.10, owner decision D2).
 *
 * A message whose subject is quote, review, callback or other is a sales
 * inquiry: lead_submit_success. A claim or billing message is a service request:
 * service_request_submitted, never a lead and never a conversion. Pushed only
 * after SAGE answers ok:true, once per lead_id, with no name, email or phone.
 * A refused submit pushes lead_submit_error and no success. The visitor sees the
 * same messages as before.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const CONTACT = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'contact.html'), 'utf8');
const ATTR = fs.readFileSync(path.join(ROOT, 'src', 'js', 'attribution.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UUID = '5d2f7a10-9c4e-4b66-a1d3-77e0c8b2f9aa';
const IDENTITY = ['Qzfirst', 'Qzlast', 'qz.contact@example.com', '5555550144', '(555) 555-0144'];

async function submit({ subject, answer = { status: 200, body: { ok: true, reference: 'AB123', sessionId: UUID } }, preview = false, withTwa = true, cookies = {} } = {}) {
  const posts = [];
  const dom = new JSDOM(CONTACT, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/contact',
    beforeParse(w) {
      if (preview) w.TWA_ENV = 'preview';
      for (const [k, v] of Object.entries(cookies)) w.document.cookie = `${k}=${v};path=/`;
      w.dataLayer = [];
      w.fetch = (u, opts = {}) => {
        if (opts.method === 'POST') {
          posts.push(JSON.parse(opts.body));
          if (answer === 'reject') return Promise.reject(new TypeError('Failed to fetch'));
          return Promise.resolve({ ok: answer.status < 400, status: answer.status, json: () => Promise.resolve(answer.body || {}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      // A loaded Turnstile that answers at once.
      w.turnstile = { render(_el, opts) { setTimeout(() => opts.callback('test-token-test-token-test-token'), 0); return 'w1'; }, reset() {} };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      w.scrollTo = () => {};
    },
  });
  const w = dom.window, d = w.document;
  if (withTwa) { const s = d.createElement('script'); s.textContent = ATTR; d.head.appendChild(s); }
  d.getElementById('c_fname').value = IDENTITY[0];
  d.getElementById('c_lname').value = IDENTITY[1];
  d.getElementById('c_email').value = IDENTITY[2];
  d.getElementById('c_phone').value = IDENTITY[4];
  d.getElementById('subject').value = subject;
  d.getElementById('contactForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await sleep(350);
  const ev = (name) => Array.from(w.dataLayer).filter((e) => e && e.event === name).map((e) => JSON.parse(JSON.stringify(e)));
  return { w, d, posts, ev };
}

describe('/contact: success events by subject (D2)', () => {
  for (const [subject, form] of [['quote', 'contact'], ['review', 'contact'], ['other', 'contact'], ['callback', 'callback']]) {
    test(`${subject} is a lead: lead_submit_success form_type ${form}`, async () => {
      const { w, ev } = await submit({ subject });
      try {
        assert.equal(ev('lead_submit_success').length, 1);
        assert.deepEqual(ev('lead_submit_success')[0], { event: 'lead_submit_success', lead_id: UUID, form_type: form, line_of_business: 'unknown', products: '', market: 'none' });
        assert.equal(ev('service_request_submitted').length, 0);
        assert.equal(ev('lead_submit_error').length, 0);
      } finally { w.close(); }
    });
  }

  for (const subject of ['claim', 'billing']) {
    test(`${subject} is a service request, not a lead and not a conversion`, async () => {
      const { w, ev } = await submit({ subject });
      try {
        assert.equal(ev('lead_submit_success').length, 0);
        assert.equal(ev('service_request_submitted').length, 1);
        assert.deepEqual(ev('service_request_submitted')[0], { event: 'service_request_submitted', lead_id: UUID, form_type: 'service_request', line_of_business: 'unknown', products: '', market: 'none' });
        assert.equal(ev('conversion').length, 0);
        assert.equal(ev('lead_contact_submitted').length, 0);
      } finally { w.close(); }
    });
  }

  test('the lead subjects match the form\'s own options, so no subject falls through unclassified', async () => {
    const { w, d } = await submit({ subject: 'quote' });
    try {
      const values = [...d.querySelectorAll('#subject option')].map((o) => o.value).filter(Boolean).sort();
      assert.deepEqual(values, ['billing', 'callback', 'claim', 'other', 'quote', 'review']);
    } finally { w.close(); }
  });

  test('a market stored by the page context rides on the event', async () => {
    const { w, d, ev } = await submit({ subject: 'quote' });
    try {
      w.sessionStorage.setItem('twa_mkt', 'owensboro');
      w.TWA.pushLeadEvent('lead_submit_success', { lead_id: '5d2f7a10-9c4e-4b66-a1d3-77e0c8b2f9bb', form_type: 'contact' });
      assert.equal(ev('lead_submit_success').pop().market, 'owensboro');
      assert.ok(d);
    } finally { w.close(); }
  });

  test('no event carries the name, email or phone', async () => {
    const { w } = await submit({ subject: 'quote' });
    try {
      const mine = w.dataLayer.filter((e) => e && ['lead_submit_success', 'service_request_submitted', 'lead_submit_error'].includes(e.event));
      assert.ok(mine.length >= 1);
      const flat = JSON.stringify(mine);
      for (const v of IDENTITY) assert.ok(!flat.includes(v), `${v} reached an event`);
    } finally { w.close(); }
  });

  test('the visitor sees the same confirmation as before', async () => {
    const { w, d } = await submit({ subject: 'quote' });
    try {
      assert.equal(d.getElementById('contactForm').style.display, 'none');
      assert.match(d.getElementById('contact-success-msg').textContent, /^Thanks, Qzfirst! We'll get back to you within one business day\. Ref: #AB123$/);
    } finally { w.close(); }
  });
});

describe('/contact: a failed submit is an error, never a success', () => {
  test('403: lead_submit_error http_403, and no success', async () => {
    const { w, ev } = await submit({ subject: 'quote', answer: { status: 403, body: {} } });
    try {
      assert.deepEqual([...ev('lead_submit_error').map((e) => e.error_code)], ['http_403']);
      assert.equal(ev('lead_submit_success').length, 0);
    } finally { w.close(); }
  });
  test('500: http_5xx', async () => {
    const { w, ev } = await submit({ subject: 'billing', answer: { status: 500, body: {} } });
    try {
      assert.deepEqual([...ev('lead_submit_error').map((e) => e.error_code)], ['http_5xx']);
      assert.equal(ev('service_request_submitted').length, 0);
    } finally { w.close(); }
  });
  test('a network failure: network', async () => {
    const { w, ev } = await submit({ subject: 'quote', answer: 'reject' });
    try {
      assert.deepEqual([...ev('lead_submit_error').map((e) => e.error_code)], ['network']);
      assert.equal(ev('lead_submit_success').length, 0);
    } finally { w.close(); }
  });
  test('a 200 with ok:false: an error event, the visitor still sees the server\'s message, and no success', async () => {
    const { w, d, ev } = await submit({ subject: 'quote', answer: { status: 200, body: { ok: false, error: 'Please try again.' } } });
    try {
      assert.equal(d.getElementById('contact-error').textContent, 'Please try again.');
      assert.deepEqual([...ev('lead_submit_error').map((e) => e.error_code)], ['http_4xx']);
      assert.equal(ev('lead_submit_success').length, 0);
    } finally { w.close(); }
  });
});

describe('/contact: the error event names the form as the success event does', () => {
  for (const [subject, form] of [['quote', 'contact'], ['review', 'contact'], ['other', 'contact'], ['callback', 'callback'], ['claim', 'service_request'], ['billing', 'service_request']]) {
    test(`${subject}: form_type ${form} on a 400, a 500 and a network failure, one event each`, async () => {
      for (const [answer, code] of [[{ status: 400, body: { error: 'Please check the form.' } }, 'http_4xx'], [{ status: 500, body: {} }, 'http_5xx'], ['reject', 'network']]) {
        const { w, ev } = await submit({ subject, answer });
        try {
          assert.deepEqual(ev('lead_submit_error'), [{ event: 'lead_submit_error', form_type: form, error_code: code }]);
        } finally { w.close(); }
      }
    });
  }
  test('an OUT_OF_AREA refusal: out_of_area', async () => {
    const { w, d, ev } = await submit({ subject: 'quote', answer: { status: 400, body: { code: 'OUT_OF_AREA', error: 'We are not licensed there.' } } });
    try {
      assert.equal(d.getElementById('contact-error').textContent, 'We are not licensed there.');
      assert.deepEqual(ev('lead_submit_error'), [{ event: 'lead_submit_error', form_type: 'contact', error_code: 'out_of_area' }]);
    } finally { w.close(); }
  });
});

describe('/contact: test mode and resilience', () => {
  test('a malformed _fbp, _fbc or _ga cookie does not stop the message', async () => {
    for (const name of ['_fbp', '_fbc', '_ga']) {
      const { w, d, posts } = await submit({ subject: 'quote', cookies: { [name]: '%E0%A4%A' } });
      try {
        assert.equal(posts.length, 1, `${name}: the message was not posted`);
        assert.equal(d.getElementById('contactForm').style.display, 'none');
      } finally { w.close(); }
    }
  });
  test('a preview build posts test_mode:true; production does not', async () => {
    const p = await submit({ subject: 'quote', preview: true });
    const q = await submit({ subject: 'quote' });
    try {
      assert.equal(p.posts[0].test_mode, true);
      assert.ok(!('test_mode' in q.posts[0]));
    } finally { p.w.close(); q.w.close(); }
  });
  test('the real session ids ride the payload', async () => {
    const { w, posts } = await submit({ subject: 'quote' });
    try {
      assert.ok('ga_session_id' in posts[0]._tracking && 'ga_session_number' in posts[0]._tracking);
    } finally { w.close(); }
  });
  test('without attribution.js the message is still sent and the page still confirms', async () => {
    const { w, d, posts, ev } = await submit({ subject: 'quote', withTwa: false });
    try {
      assert.equal(posts.length, 1);
      assert.equal(d.getElementById('contactForm').style.display, 'none');
      assert.equal(ev('lead_submit_success').length, 0);
    } finally { w.close(); }
  });
});
