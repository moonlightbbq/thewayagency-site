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

describe('CSP hardening (SEO-15)', () => {
  let p;
  before(() => { p = csp(); });

  test('no whole-CDN or scheme-wide script source', () => {
    for (const s of p['script-src']) assert.ok(!/jsdelivr|unpkg|cdnjs/.test(s) && s !== 'https:' && s !== '*', s);
    const rules = HEADERS.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    assert.doesNotMatch(rules, /cdn\.jsdelivr\.net/, 'no _headers rule allows jsDelivr');
  });

  test("object-src 'none', base-uri 'self', form-action 'self', frame-ancestors 'none'", () => {
    assert.deepEqual(p['object-src'], ["'none'"]);
    assert.deepEqual(p['base-uri'], ["'self'"]);
    assert.deepEqual(p['form-action'], ["'self'"]);
    assert.deepEqual(p['frame-ancestors'], ["'none'"]);
  });

  test("'unsafe-inline' stays only with its reason written down", () => {
    if (p['script-src'].includes("'unsafe-inline'")) assert.match(HEADERS, /# Why script-src keeps 'unsafe-inline'/);
  });

  test('every <form> in the built site submits to this origin (form-action self)', () => {
    const BUILD = path.join(__dirname, '..', 'build');
    const forms = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) forms.push(...(fs.readFileSync(f, 'utf8').match(/<form\b[^>]*>/g) || []));
      }
    })(BUILD);
    assert.ok(forms.length > 0);
    for (const tag of forms) {
      const action = (/\saction="([^"]*)"/.exec(tag) || [])[1];
      assert.ok(action === undefined || action.startsWith('/') && !action.startsWith('//'), tag);
    }
  });
});

describe('cache and HSTS (SEO-12)', () => {
  const blocks = {};
  let cur = null;
  for (const line of HEADERS.split('\n')) {
    if (/^#/.test(line) || !line.trim()) continue;
    if (/^\S/.test(line)) { cur = line.trim(); blocks[cur] = blocks[cur] || []; } else if (cur) blocks[cur].push(line.trim());
  }
  const cache = (route) => (blocks[route] || []).filter((l) => /^Cache-Control:/i.test(l)).map((l) => l.replace(/^Cache-Control:\s*/i, ''));

  test('no Cache-Control rule for HTML: Pages serves it max-age=0, must-revalidate', () => {
    assert.ok(!('/' in blocks), 'no "/" block');
    assert.ok(!('/*.html' in blocks), 'no "/*.html" block');
    assert.deepEqual(cache('/*'), []);
  });

  test('versioned CSS and JS stay immutable; unversioned assets get 7 days, not immutable', () => {
    assert.deepEqual(cache('/src/css/*'), ['public, max-age=31536000, immutable']);
    assert.deepEqual(cache('/src/js/*'), ['public, max-age=31536000, immutable']);
    assert.deepEqual(cache('/src/assets/*'), ['public, max-age=604800']);
  });

  test('the HSTS line states what the zone serves: 6 months, no preload', () => {
    const hsts = (blocks['/*'] || []).filter((l) => /^Strict-Transport-Security:/i.test(l));
    assert.deepEqual(hsts, ['Strict-Transport-Security: max-age=15552000']);
  });

  test('pages load CSS and JS with ?v= (so immutable is safe)', () => {
    const BUILD = path.join(__dirname, '..', 'build');
    for (const rel of ['index.html', 'personal/auto.html', 'about/team.html', 'blog/index.html']) {
      const html = fs.readFileSync(path.join(BUILD, rel), 'utf8');
      for (const m of html.matchAll(/(?:href|src)="(\/src\/(?:css|js)\/[^"]+)"/g)) {
        if (m[1].startsWith('/src/css/fonts/')) continue; // versioned by file name
        assert.match(m[1], /\?v=/, `${rel}: ${m[1]}`);
      }
    }
  });
});

describe('X-XSS-Protection', () => {
  test('is 0 site-wide (the legacy filter is off; CSP does the work, L7a-06 remediation)', () => {
    const lines = HEADERS.split('\n').filter((l) => /^\s+X-XSS-Protection:/i.test(l));
    assert.deepEqual(lines.map((l) => l.trim()), ['X-XSS-Protection: 0']);
  });
});
