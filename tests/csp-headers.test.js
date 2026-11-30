/**
 * TECH-08: the site-wide Content-Security-Policy in _headers allows what
 * Google's tag CSP guide (2026-09-18) lists for GA4 with Google signals and
 * for GTM Preview mode, and never 'unsafe-eval'.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const HEADERS = fs.readFileSync(path.join(__dirname, '..', '_headers'), 'utf8');

// The site-wide policy is the one in the /* block. The PII routes add a second,
// stricter policy each (L7a-06, tests/pii-csp.test.js); no other block may.
function csp() {
  const { policyFor } = require('../scripts/lib/pii-csp');
  const value = policyFor(HEADERS, '/*');
  assert.ok(value, 'the /* block has a Content-Security-Policy');
  const count = HEADERS.split('\n').filter((l) => /^\s+Content-Security-Policy:/.test(l)).length;
  assert.equal(count, 5, 'one site-wide policy plus one per PII route (/intake/*, /portal/*, /partner/*, /login)');
  const out = {};
  for (const d of value.split(';')) {
    const [name, ...sources] = d.trim().split(/\s+/);
    if (name) out[name] = sources;
  }
  return out;
}

describe('CSP (TECH-08)', () => {
  // Parsed in before(), never in the describe body: a throw there prints
  // "not ok" but node --test still exits 0.
  let p;
  before(() => { p = csp(); });
  const want = {
    'script-src': ['https://tagmanager.google.com'],
    'style-src': ['https://tagmanager.google.com'],
    'font-src': ['data:'],
    'connect-src': ['https://*.g.doubleclick.net', 'https://*.google-analytics.com', 'https://www.googletagmanager.com'],
    'img-src': ['https://*.g.doubleclick.net', 'https://*.google-analytics.com'],
  };
  for (const [dir, tokens] of Object.entries(want)) {
    test(`${dir} allows ${tokens.join(', ')}`, () => {
      assert.ok(p[dir], `${dir} missing`);
      for (const t of tokens) assert.ok(p[dir].includes(t), `${dir} lacks ${t}`);
    });
  }

  test("no directive allows 'unsafe-eval'", () => {
    for (const [dir, sources] of Object.entries(p)) assert.ok(!sources.includes("'unsafe-eval'"), `${dir} allows 'unsafe-eval'`);
    for (const l of HEADERS.split('\n').filter((x) => /Content-Security-Policy:/.test(x))) assert.doesNotMatch(l, /unsafe-eval/);
  });

  test('the sources that were there before are kept', () => {
    for (const t of ["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com', 'https://www.googletagmanager.com', 'https://*.clarity.ms', 'https://connect.facebook.net']) {
      assert.ok(p['script-src'].includes(t), `script-src lost ${t}`);
    }
    for (const t of ['https://sage.thewayagency.com', 'https://region1.google-analytics.com', 'https://*.clarity.ms', 'https://www.facebook.com']) {
      assert.ok(p['connect-src'].includes(t), `connect-src lost ${t}`);
    }
    assert.ok(p['font-src'].includes('https://fonts.gstatic.com'));
    assert.deepEqual(p['frame-ancestors'], ["'none'"]);
    assert.deepEqual(p['default-src'], ["'self'"]);
  });
});

describe('X-XSS-Protection', () => {
  test('is 0 site-wide (the legacy filter is off; CSP does the work, L7a-06 remediation)', () => {
    const lines = HEADERS.split('\n').filter((l) => /^\s+X-XSS-Protection:/i.test(l));
    assert.deepEqual(lines.map((l) => l.trim()), ['X-XSS-Protection: 0']);
  });
});
