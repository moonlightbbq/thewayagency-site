/**
 * L7a-06 (security lap 2026-11): a strict, enforced Content-Security-Policy on
 * /portal/*, /partner/*, /login and /intake/*.
 *
 * The site-wide policy allows script-src 'unsafe-inline' and all of
 * cdn.jsdelivr.net, so it stops no injected script. Each PII route now has a
 * second policy in _headers (Pages sends both; browsers enforce both) with no
 * 'unsafe-inline' script and no inline handler: its inline scripts are allowed
 * by sha256 hashes that scripts/build.js computes from the built HTML. These
 * tests check the source _headers against scripts/lib/pii-csp.js, the built
 * build/_headers against the built pages, and that the guard catches a page
 * edit that would otherwise break or weaken the policy.
 *
 * The real-browser check is scripts/check-pii-csp-browser.js (Chromium, CSP
 * violations fail it).
 *
 *   node --test tests/          (npm test builds build/ first)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const csp = require('../scripts/lib/pii-csp');

const SRC_HEADERS = () => fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
const BUILT_HEADERS = () => fs.readFileSync(path.join(ROOT, 'build', '_headers'), 'utf8');
const readBuilt = csp.readBuiltFrom(path.join(ROOT, 'build'));

const SITE = 'https://www.thewayagency.com';
// Insert before the LAST </body>: the partner page's own JS writes a '</body>' string.
const beforeLastBody = (html, add) => { const i = html.lastIndexOf('</body>'); return html.slice(0, i) + add + html.slice(i); };

/**
 * Does one CSP source list allow a script URL loaded by a page on SITE?
 * An independent oracle (CSP3 source matching, enough for these policies):
 * 'self' is the page's origin; a host-source matches scheme, host (with a
 * leading *.) and, when it has a path, the exact path, or the prefix when the
 * path ends in "/". The query string never takes part.
 */
function allows(sources, url) {
  const u = new URL(url, SITE);
  return sources.some((s) => {
    if (s === "'self'") return u.origin === SITE;
    const m = /^(https?):\/\/([^/]+)(\/.*)?$/.exec(s);
    if (!m) return false;
    const [, scheme, host, p] = m;
    if (u.protocol !== scheme + ':') return false;
    const hostOk = host.startsWith('*.') ? u.hostname.endsWith(host.slice(1)) : u.hostname === host;
    if (!hostOk) return false;
    if (!p || p === '/') return true;
    return p.endsWith('/') ? u.pathname.startsWith(p) : u.pathname === p;
  });
}

describe('L7a-06: strict CSP on the PII routes', () => {
  test('L7a-06: _headers carries the strict policy from scripts/lib/pii-csp.js for each PII route', () => {
    const h = SRC_HEADERS();
    for (const page of csp.PII_PAGES) {
      const v = csp.policyFor(h, page.route);
      assert.ok(v, `${page.route}: no Content-Security-Policy in its _headers block`);
      assert.equal(v, csp.policyTemplate(page), `${page.route}: policy differs from scripts/lib/pii-csp.js`);
    }
  });

  for (const page of csp.PII_PAGES) {
    test(`L7a-06: ${page.route} policy has no 'unsafe-inline' script, no whole CDN and no inline handlers`, () => {
      const p = csp.parsePolicy(csp.policyTemplate(page));
      assert.ok(!p['script-src'].includes("'unsafe-inline'"));
      assert.ok(!p['script-src'].includes("'unsafe-eval'"));
      assert.ok(!p['script-src'].some((s) => /jsdelivr|unpkg|cdnjs/.test(s) || s === 'https:' || s === '*'), p['script-src'].join(' '));
      assert.deepEqual(p['script-src-attr'], ["'none'"]);
      assert.deepEqual(p['object-src'], ["'none'"]);
      assert.deepEqual(p['frame-ancestors'], ["'none'"]);
      assert.ok(p['connect-src'].includes('https://sage.thewayagency.com'), 'the SAGE API stays reachable');
    });
  }

  test('L7a-06: token and sign-in pages allow no ad or analytics host (TRUST-08); only /intake/ keeps its tags', () => {
    const TAGS = /googletagmanager|google-analytics|doubleclick|clarity\.ms|facebook|googleadservices/;
    for (const page of csp.PII_PAGES.filter((p) => p.route !== '/intake/*')) {
      assert.doesNotMatch(csp.policyTemplate(page), TAGS, page.route);
    }
    assert.match(csp.policyTemplate(csp.PII_PAGES.find((p) => p.route === '/intake/*')), /https:\/\/www\.googletagmanager\.com/);
  });

  test('L7a-06: build/_headers lists the hash of every inline script on each built PII page, and nothing else is wrong', () => {
    const built = BUILT_HEADERS();
    assert.ok(!built.includes(csp.INLINE_HASHES_TOKEN), 'the build filled the hash token');
    for (const page of csp.PII_PAGES) {
      const html = readBuilt(page.file);
      assert.ok(html, `${page.file} built`);
      const script = csp.parsePolicy(csp.policyFor(built, page.route))['script-src'];
      for (const h of csp.inlineHashes(html)) assert.ok(script.includes(h), `${page.route}: ${h} missing`);
    }
    assert.deepEqual(csp.piiCspProblems(built, readBuilt), []);
  });

  test("L7a-06: no 'self' script source on /portal/*, /partner/*, /login, so the same-origin tag gateway (/c5b0/) cannot load", () => {
    const built = BUILT_HEADERS();
    const GATEWAY = [SITE + '/c5b0/gtm.js?id=GTM-X', SITE + '/c5b0/', SITE + '/c5b0/gtag/js?id=G-X'];
    for (const route of ['/portal/*', '/partner/*', '/login']) {
      const p = csp.parsePolicy(csp.policyFor(built, route) || '');
      for (const dir of ['script-src', 'script-src-elem']) {
        const src = p[dir];
        assert.ok(src, `${route}: ${dir} present`);
        assert.ok(!src.includes("'self'"), `${route}: ${dir} still allows 'self': ${src.join(' ')}`);
        for (const g of GATEWAY) assert.equal(allows(src, g), false, `${route}: ${dir} allows ${g}`);
        assert.equal(allows(src, SITE + '/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js'), true, `${route}: Cloudflare email decode`);
      }
      assert.deepEqual(p['script-src-elem'], p['script-src'], `${route}: script-src-elem matches script-src`);
    }
    const login = csp.parsePolicy(csp.policyFor(built, '/login'))['script-src'];
    assert.equal(allows(login, SITE + '/src/js/app.js?v=2026-01-01-abc'), true, '/login runs app.js (query ignored)');
    assert.equal(allows(login, SITE + '/src/js/attribution.js'), false, 'only the files the page loads');
  });

  test('L7a-06: an unlisted same-origin script src on a token page fails the guard', () => {
    const page = csp.PII_PAGES.find((p) => p.route === '/partner/*');
    const tampered = (rel) => (rel === page.file ? beforeLastBody(readBuilt(rel), '<script src="/src/js/extra.js?v=1"></script>') : readBuilt(rel));
    const problems = csp.piiCspProblems(BUILT_HEADERS(), tampered);
    assert.ok(problems.some((p) => /partner.*same-origin script \/src\/js\/extra\.js/.test(p)), problems.join('\n'));
  });

  test('L7a-06: every _headers line stays within Cloudflare\'s 2,000-character limit, and the guard reports a longer one', () => {
    const built = BUILT_HEADERS();
    for (const [i, line] of built.split('\n').entries()) assert.ok(line.length <= 2000, `build/_headers line ${i + 1} is ${line.length} characters`);
    const long = built.replace('/admin/*\n', '/admin/*\n  X-Long: ' + 'a'.repeat(2001) + '\n');
    assert.notEqual(long, built, 'the tamper applied');
    const problems = csp.piiCspProblems(long, readBuilt);
    assert.ok(problems.some((p) => /2,?000/.test(p)), problems.join('\n'));
  });

  test('L7a-06: hashes are the browser\'s: sha256 of the exact script text, CRLF read as LF, data blocks skipped', () => {
    const html = '<script>a()</script><script type="application/ld+json">{"x":1}</script><script src="/x.js"></script><script type="module">b()\r\n</script>';
    assert.deepEqual(csp.inlineScripts(html), ['a()', 'b()\n']);
    assert.equal(csp.sha256('a()'), `'sha256-${crypto.createHash('sha256').update('a()').digest('base64')}'`);
  });

  describe('the guard fails a built page that would break or weaken its policy', () => {
    const page = csp.PII_PAGES.find((p) => p.route === '/portal/*');
    const tamper = (fn) => (rel) => (rel === page.file ? fn(readBuilt(rel)) : readBuilt(rel));

    test('L7a-06: an inline script added after the build (hash not in the policy) is reported', () => {
      const problems = csp.piiCspProblems(BUILT_HEADERS(), tamper((h) => beforeLastBody(h, '<script>alert(1)</script>')));
      assert.ok(problems.some((p) => /portal.*is not in its script-src/.test(p)), problems.join('\n'));
    });
    test('L7a-06: an inline on* handler on a PII page is reported', () => {
      const problems = csp.piiCspProblems(BUILT_HEADERS(), tamper((h) => h.replace('<body>', '<body><img src=x onerror="alert(1)">')));
      assert.ok(problems.some((p) => /portal.*inline event handler/.test(p)), problems.join('\n'));
    });
    test("L7a-06: a policy edited to allow 'unsafe-inline' or all of jsDelivr is reported", () => {
      const weakened = BUILT_HEADERS().replace(/(\/portal\/\*\n[^\n]*\n\s+Content-Security-Policy: [^\n]*?script-src)/, "$1 'unsafe-inline' https://cdn.jsdelivr.net");
      assert.notEqual(weakened, BUILT_HEADERS(), 'the tamper applied');
      const problems = csp.piiCspProblems(weakened, readBuilt);
      assert.ok(problems.some((p) => /unsafe-inline/.test(p)), problems.join('\n'));
      assert.ok(problems.some((p) => /whole CDN/.test(p)), problems.join('\n'));
    });
    test('L7a-06: a PII route with no policy is reported', () => {
      const stripped = BUILT_HEADERS().replace(/(\/login\n)\s+Content-Security-Policy:[^\n]*\n/, '$1');
      assert.notEqual(stripped, BUILT_HEADERS(), 'the tamper applied');
      const problems = csp.piiCspProblems(stripped, readBuilt);
      assert.ok(problems.some((p) => /\/login.*no Content-Security-Policy/.test(p)), problems.join('\n'));
    });
  });

  test('L7a-06: the PII page sources carry no inline handler and load no jsDelivr script', () => {
    for (const rel of ['src/portal.html', 'src/partner.html', 'src/intake.html', 'src/pages/login.html']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.doesNotMatch(src, /\son[a-z]+\s*=\s*\\?["']/i, `${rel}: inline handler`);
      assert.doesNotMatch(src, /cdn\.jsdelivr\.net\/npm/, `${rel}: jsDelivr script`);
    }
  });
});
