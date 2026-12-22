/**
 * GA4 session ids for the server's generate_lead (lead-measurement 3.3.7, CONV-03).
 *
 * SAGE sends the one generate_lead from the server, and GA4 files it under the
 * visitor's session only if it carries that session's id and number. They live
 * in the _ga_<stream> cookie, whose layout is observed, not documented: GS2 first,
 * GS1 as the fallback, and "no session" (never an exception) for anything else.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ATTR = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'attribution.js'), 'utf8');

/** A page with the given cookies (name -> raw value, already URL-safe or encoded as a browser would store it). */
function page({ cookies = {}, suffix } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
    url: 'https://www.thewayagency.com/intake/', runScripts: 'dangerously',
    beforeParse(w) { if (suffix !== undefined) w.TWA_GA4_COOKIE_SUFFIX = suffix; },
  });
  const w = dom.window;
  for (const [k, v] of Object.entries(cookies)) w.document.cookie = `${k}=${v};path=/`;
  const s = w.document.createElement('script');
  s.textContent = ATTR;
  w.document.head.appendChild(s);
  assert.ok(w.TWA, 'attribution.js did not define window.TWA');
  return w;
}
const ids = (w) => JSON.parse(JSON.stringify(w.TWA.getTrackingIds()));

const GS2 = 'GS2.1.s1727800000$o3$g1$t1727800100$j0$l0$h0';
const GS1 = 'GS1.1.1727800000.3.1.1727800100.0.0.0';

describe('getTrackingIds: GA4 session id and number', () => {
  test('GS2: session id from s, number from o; the client id is unchanged', () => {
    const t = ids(page({ cookies: { _ga: 'GA1.1.111.222', _ga_QA: GS2 } }));
    assert.equal(t.ga_client_id, '111.222');
    assert.equal(t.ga_session_id, '1727800000');
    assert.equal(t.ga_session_number, '3');
  });
  test('GS2 as a browser stores it, with the $ percent-encoded', () => {
    const t = ids(page({ cookies: { _ga_QA: encodeURIComponent(GS2) } }));
    assert.equal(t.ga_session_id, '1727800000');
    assert.equal(t.ga_session_number, '3');
  });
  test('GS1 gives the same', () => {
    const t = ids(page({ cookies: { _ga: 'GA1.1.111.222', _ga_QA: GS1 } }));
    assert.equal(t.ga_session_id, '1727800000');
    assert.equal(t.ga_session_number, '3');
  });
  test('GS2 fields in another order, and extra fields, still parse', () => {
    const t = ids(page({ cookies: { _ga_QA: 'GS2.1.o7$s1727811111$t1727811200$g0$x9' } }));
    assert.equal(t.ga_session_id, '1727811111');
    assert.equal(t.ga_session_number, '7');
  });
  test('no _ga_* cookie: empty strings, and the other ids are untouched', () => {
    const t = ids(page({ cookies: { _ga: 'GA1.1.111.222', _fbp: 'fb.1.1.2' } }));
    assert.equal(t.ga_session_id, '');
    assert.equal(t.ga_session_number, '');
    assert.equal(t.ga_client_id, '111.222');
    assert.equal(t.fbp, 'fb.1.1.2');
  });
  test('a stale second _ga_* cookie loses to the more recently active one, in either order', () => {
    const stale = 'GS2.1.s1111111111$o1$g1$t1111111200$j0$l0$h0';
    const fresh = 'GS2.1.s1727800000$o3$g1$t1727800100$j0$l0$h0';
    for (const cookies of [{ _ga_OLD: stale, _ga_NEW: fresh }, { _ga_NEW: fresh, _ga_OLD: stale }]) {
      assert.equal(ids(page({ cookies })).ga_session_id, '1727800000');
    }
    assert.equal(ids(page({ cookies: { _ga_OLD: stale, _ga_NEW: GS1 } })).ga_session_id, '1727800000', 'GS1 and GS2 compete on the same clock');
  });
  test('with TWA_GA4_COOKIE_SUFFIX set, only that cookie is read', () => {
    const other = 'GS2.1.s1999999999$o9$g1$t1999999999$j0$l0$h0';
    const w = page({ suffix: 'QA123456', cookies: { _ga_QA123456: GS2, _ga_LIVE9999: other } });
    assert.equal(ids(w).ga_session_id, '1727800000');
    const none = page({ suffix: 'QA123456', cookies: { _ga_LIVE9999: other } });
    assert.equal(ids(none).ga_session_id, '', 'the named stream is absent: no session, not the other stream');
  });
  test('a bad suffix is ignored, not trusted', () => {
    for (const suffix of ['', 'a b', '<script>', 5, null]) {
      assert.equal(ids(page({ suffix, cookies: { _ga_QA: GS2 } })).ga_session_id, '1727800000', String(suffix));
    }
  });
  test('garbage never throws and never yields a session', () => {
    const junk = ['', 'GS2.1.', 'GS2.1.s', 'GS2.1.sabc$o1', 'GS2.1.s$o1', 'GS2.1.s99999999999999999999999999$o1', 'GS1.1.abc.3.1.1', 'GS1.1.1.2.3',
      'GS3.1.s1727800000$o3', 'nonsense', '%E0%A4%A', 'GS2.1.s1727800000$o9999999$t5', '$$$$', 'GS2.1.' + 's1'.repeat(500)];
    for (const v of junk) {
      let t;
      assert.doesNotThrow(() => { t = ids(page({ cookies: { _ga: 'GA1.1.1.2', _ga_QA: v } })); }, v);
      assert.ok(t.ga_session_id === '' || /^\d{1,20}$/.test(t.ga_session_id), `${v}: ${t.ga_session_id}`);
      assert.ok(t.ga_session_number === '' || /^\d{1,6}$/.test(t.ga_session_number), v);
    }
  });
  test('a number that is not digits is dropped but the session id kept', () => {
    const t = ids(page({ cookies: { _ga_QA: 'GS2.1.s1727800000$oabc$t1727800100' } }));
    assert.equal(t.ga_session_id, '1727800000');
    assert.equal(t.ga_session_number, '');
  });
  test('a malformed cookie does not hide a good one', () => {
    const t = ids(page({ cookies: { _ga_BAD: '%E0%A4%A', _ga_OK: GS2 } }));
    assert.equal(t.ga_session_id, '1727800000');
  });
  test('parseGaSession is the one parser', () => {
    assert.deepEqual({ ...page().TWA.parseGaSession(GS2) }, { sid: '1727800000', sn: '3', t: 1727800100 });
    assert.equal(page().TWA.parseGaSession(undefined), null);
  });
});

describe('getTrackingIds: a malformed ad or client-id cookie reads as absent', () => {
  for (const [cookie, key] of [['_fbp', 'fbp'], ['_fbc', 'fbc'], ['_ga', 'ga_client_id']]) {
    test(`${cookie}: '' instead of a throw, and the others are kept`, () => {
      const good = { _fbp: 'fb.1.1.2', _fbc: 'fb.1.1.click', _ga: 'GA1.1.111.222' };
      const want = { fbp: 'fb.1.1.2', fbc: 'fb.1.1.click', ga_client_id: '111.222' };
      const t = ids(page({ cookies: { ...good, [cookie]: '%E0%A4%A', _ga_QA: GS2 } }));
      assert.deepEqual({ fbp: t.fbp, fbc: t.fbc, ga_client_id: t.ga_client_id }, { ...want, [key]: '' });
      assert.equal(t.ga_session_id, '1727800000');
    });
  }
});

describe('getAttribution: session market', () => {
  test('is none until a priority page stored one, then the stored enum value; junk is none', () => {
    const w = page();
    assert.equal(w.TWA.getAttribution().session_market, 'none');
    w.sessionStorage.setItem('twa_mkt', 'mt-washington');
    assert.equal(w.TWA.getAttribution().session_market, 'mt-washington');
    w.sessionStorage.setItem('twa_mkt', 'Not A Market');
    assert.equal(w.TWA.getAttribution().session_market, 'none');
  });
});

describe('buildIntakeHandoff: the market rides the URL as an enum value only', () => {
  const w = page();
  const q = (data) => new w.URLSearchParams(w.TWA.buildIntakeHandoff(data, '').url.split('?')[1]);
  test('a valid market is passed', () => assert.equal(q({ city: 'Owensboro', market: 'owensboro' }).get('market'), 'owensboro'));
  test('none, junk and typed text are not', () => {
    for (const m of ['none', 'Jordan Q Public', 'jordan@example.com', undefined, '']) assert.equal(q({ market: m }).get('market'), null, String(m));
  });
});
