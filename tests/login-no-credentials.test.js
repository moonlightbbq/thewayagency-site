/**
 * L7a-03 (security lap 2026-11): /login collects no credentials.
 *
 * The public /login page posted staff passwords to SAGE's /api/auth/login and
 * magic-link requests to a route SAGE does not have, from the marketing site,
 * where it could never succeed. It now only points people to the right place:
 * clients to the secure link we send them, partners to /partner/, staff to
 * SAGE's own sign-in. The URL stays so existing links keep working.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');

function doc(rel) {
  return new JSDOM(fs.readFileSync(path.join(ROOT, rel), 'utf8')).window.document;
}

describe('L7a-03: /login posts nothing to SAGE', () => {
  for (const rel of ['src/pages/login.html', 'build/login.html']) {
    test(`L7a-03: ${rel} has no form, no password or email field and no inline script`, () => {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `${rel} missing (npm test builds build/ first)`);
      const d = doc(rel);
      const main = d.querySelector('main');
      assert.ok(main, '<main> present');
      assert.equal(d.querySelectorAll('form').length, 0, 'no <form>');
      assert.equal(d.querySelectorAll('input[type="password"]').length, 0, 'no password field');
      assert.equal(main.querySelectorAll('input, textarea, select').length, 0, 'no input of any kind in <main>');
      const inline = [...d.querySelectorAll('script:not([src])')].filter((s) => !/ld\+json/.test(s.type || ''));
      assert.equal(inline.length, 0, 'no inline script (the page needs none, so its CSP lists no hash)');
      const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.doesNotMatch(html, /\/api\/auth\//, 'no call to SAGE auth routes');
    });
  }
  test('L7a-03: it links staff to SAGE sign-in and partners to the partner portal', () => {
    const d = doc('src/pages/login.html');
    const sage = d.getElementById('login-sage-link');
    assert.ok(sage, 'SAGE sign-in link');
    assert.equal(new URL(sage.href).origin, 'https://sage.thewayagency.com');
    assert.equal(d.getElementById('login-partner-link')?.getAttribute('href'), '/partner/');
  });
  test('L7a-03: /login keeps its canonical URL (inbound links keep working)', () => {
    assert.match(fs.readFileSync(path.join(ROOT, 'src/pages/login.html'), 'utf8'), /<link rel="canonical" href="https:\/\/www\.thewayagency\.com\/login">/);
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8'), /^\/login\b/m, 'no redirect rule for /login');
  });
});
