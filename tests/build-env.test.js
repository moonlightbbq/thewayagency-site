/**
 * Build environment (lead-measurement 3.3.2/3.3.3, CONV-11): a Pages preview build
 * loads GTM only through its "Preview builds" environment (or not at all), no
 * Clarity, and sets window.TWA_ENV = "preview"; production changes only by the
 * page-context script, which comes before GTM; portal, partner and login carry
 * neither.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { buildEnv } = require('../scripts/lib/build-env');
const { renderHead_GTM, renderBody_GTM } = require('../scripts/shared-templates');
const { goodRules, startStubSage, runBuild, copySite } = require('./helpers/site-build');

// Low-entropy fake values: gitleaks scans every commit.
const QS = '&gtm_auth=aaaaaaaaaaaaaaaaaaaaaa&gtm_preview=env-1&gtm_cookies_win=x';

describe('buildEnv', () => {
  test('production: main branch, or no Pages variables at all', () => {
    assert.deepEqual(buildEnv({}), { preview: false, gtmEnvQs: '', ga4CookieSuffix: '' });
    assert.equal(buildEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' }).preview, false);
    assert.equal(buildEnv({ CF_PAGES_BRANCH: 'qa-x' }).preview, false, 'needs CF_PAGES=1 too');
  });
  test('preview: a Pages build on another branch, or TWA_BUILD_ENV=preview', () => {
    assert.equal(buildEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'qa-x' }).preview, true);
    assert.equal(buildEnv({ TWA_BUILD_ENV: 'preview' }).preview, true);
  });
  test('the GTM environment string is kept only for a preview, and only in the exact shape', () => {
    assert.equal(buildEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'qa-x', GTM_ENV_QS: QS }).gtmEnvQs, QS);
    assert.equal(buildEnv({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main', GTM_ENV_QS: QS }).gtmEnvQs, '', 'never on production');
    for (const bad of ['&gtm_auth=a', QS + '&x=1', "&gtm_auth=a'+alert(1)+'&gtm_preview=b", '&gtm_auth=aaa&gtm_preview=b</script>', 'gtm_auth=aaa&gtm_preview=bbb', '']) {
      assert.equal(buildEnv({ TWA_BUILD_ENV: 'preview', GTM_ENV_QS: bad }).gtmEnvQs, '', bad);
    }
  });
  test('the GA4 cookie suffix is validated', () => {
    assert.equal(buildEnv({ GA4_COOKIE_SUFFIX: 'ABCD1234' }).ga4CookieSuffix, 'ABCD1234');
    for (const bad of ['abc', 'AB"</script>', 'ABC', 'A'.repeat(21), 'ab cd1234']) assert.equal(buildEnv({ GA4_COOKIE_SUFFIX: bad }).ga4CookieSuffix, '', bad);
  });
});

describe('the head templates', () => {
  const ctx = { page_type: 'geo_hub', page_line: 'general', page_market: 'owensboro' };
  test('production: context script, then GTM, then Clarity; no TWA_ENV', () => {
    const h = renderHead_GTM({ pageCtx: ctx, env: buildEnv({}) });
    assert.ok(h.indexOf('TWA_PAGE_CTX') > -1 && h.indexOf('TWA_PAGE_CTX') < h.indexOf('googletagmanager.com/gtm.js'));
    assert.ok(h.indexOf('googletagmanager.com/gtm.js') < h.indexOf('clarity.ms'));
    assert.ok(!h.includes('TWA_ENV') && !h.includes('gtm_auth'));
    assert.ok(h.includes('"page_market":"owensboro"'));
  });
  test('the context script escapes "<" so a value cannot close the script', () => {
    const h = renderHead_GTM({ pageCtx: { page_type: 'x</script><b>', page_line: 'general', page_market: 'none' }, env: buildEnv({}) });
    assert.ok(!h.includes('</script><b>'));
    assert.ok(h.includes('\\u003c/script>'));
  });
  test('preview with a GTM environment: env query on both snippets, no Clarity, TWA_ENV set', () => {
    const env = buildEnv({ TWA_BUILD_ENV: 'preview', GTM_ENV_QS: QS, GA4_COOKIE_SUFFIX: 'QA123456' });
    const h = renderHead_GTM({ pageCtx: ctx, env });
    assert.ok(h.includes('window.TWA_ENV="preview"') && h.includes('window.TWA_GA4_COOKIE_SUFFIX="QA123456"'));
    assert.ok(h.includes('gtm_preview=env-1') && !h.includes('clarity.ms'));
    assert.ok(h.indexOf('TWA_ENV') < h.indexOf('googletagmanager.com/gtm.js'));
    assert.ok(renderBody_GTM({ env }).includes('gtm_preview=env-1'));
  });
  test('preview with no environment: no GTM at all, no Clarity, still TWA_ENV (test mode)', () => {
    const env = buildEnv({ TWA_BUILD_ENV: 'preview' });
    const h = renderHead_GTM({ pageCtx: ctx, env });
    assert.ok(h.includes('window.TWA_ENV="preview"'));
    assert.ok(!h.includes('googletagmanager') && !h.includes('clarity.ms'));
    assert.equal(renderBody_GTM({ env }), '');
  });
  test('/intake/: the context reads only line and market from the URL, against the enums', () => {
    const h = renderHead_GTM({ pageCtx: { page_type: 'quote_form', page_line: 'general', page_market: 'none' }, env: buildEnv({}) });
    assert.ok(h.includes('q.get("line")') && h.includes('q.get("market")'));
    for (const k of ['name', 'email', 'phone', 'first_name']) assert.ok(!h.includes(`q.get("${k}")`), k);
    assert.ok(h.includes('"oh"'), 'Ohio is a valid market');
  });
});

describe('the real build, production and preview', () => {
  let site, srv, prod, preview, previewQs;
  const read = (b, rel) => fs.readFileSync(path.join(b, rel), 'utf8');
  const walk = (dir, out = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, out); else if (e.name.endsWith('.html')) out.push(full);
    }
    return out;
  };

  before(async () => {
    srv = await startStubSage(() => goodRules());
    site = copySite('build-env-');
    // Production, built in the copy; then moved aside for the preview builds.
    let r = await runBuild(site.dir, srv.url, { env: { CF_PAGES: '1', CF_PAGES_BRANCH: 'main' } });
    assert.equal(r.code, 0, r.out);
    prod = path.join(site.dir, 'build-prod');
    fs.renameSync(path.join(site.dir, 'build'), prod);
    r = await runBuild(site.dir, srv.url, { env: { CF_PAGES: '1', CF_PAGES_BRANCH: 'qa-x' } });
    assert.equal(r.code, 0, r.out);
    preview = path.join(site.dir, 'build-preview');
    fs.renameSync(path.join(site.dir, 'build'), preview);
    r = await runBuild(site.dir, srv.url, { env: { CF_PAGES: '1', CF_PAGES_BRANCH: 'qa-x', GTM_ENV_QS: QS, GA4_COOKIE_SUFFIX: 'QA123456' } });
    assert.equal(r.code, 0, r.out);
    previewQs = path.join(site.dir, 'build-preview-qs');
    fs.renameSync(path.join(site.dir, 'build'), previewQs);
  });
  after(async () => { if (srv) await srv.close(); if (site) site.done(); });

  test('production: version.json env, no TWA_ENV assignment anywhere, no GTM environment, Clarity kept', () => {
    assert.equal(JSON.parse(read(prod, 'version.json')).env, 'production');
    for (const f of walk(prod)) {
      const h = fs.readFileSync(f, 'utf8');
      assert.ok(!h.includes('window.TWA_ENV='), f);
      assert.ok(!/gtm_(auth|preview|cookies_win)/.test(h), f);
    }
    assert.ok(read(prod, 'index.html').includes('clarity.ms'));
  });

  test('production: on every page that loads GTM, the context script comes first', () => {
    let n = 0;
    for (const f of walk(prod)) {
      const h = fs.readFileSync(f, 'utf8');
      if (!h.includes('googletagmanager.com/gtm.js')) continue;
      n++;
      assert.ok(h.includes('TWA_PAGE_CTX'), `${f} has no page context`);
      assert.ok(h.indexOf('TWA_PAGE_CTX') < h.indexOf('googletagmanager.com/gtm.js'), `${f}: context after GTM`);
    }
    assert.ok(n > 100, `only ${n} pages load GTM`);
  });

  test('sample pages: a geo hub, a blog post and /intake/', () => {
    const geo = read(prod, 'insurance/owensboro-ky.html');
    assert.ok(geo.includes('"page_type":"geo_hub","page_line":"general","page_market":"owensboro"'));
    const mt = read(prod, 'insurance/mt-washington-ky.html');
    assert.ok(mt.includes('"page_market":"mt-washington"'));
    const post = read(prod, 'blog/mt-washington-auto-insurance.html');
    assert.ok(post.includes('"page_type":"blog_post"') && post.includes('"page_market":"mt-washington"'));
    assert.ok(post.indexOf('TWA_PAGE_CTX') < post.indexOf('googletagmanager.com/gtm.js'));
    const intake = read(prod, 'intake/index.html');
    assert.ok(intake.includes('page_type:"quote_form"') && intake.indexOf('TWA_PAGE_CTX') < intake.indexOf('googletagmanager.com/gtm.js'));
    assert.equal((geo.match(/TWA_PAGE_CTX=/g) || []).length, 1, 'injected once');
    assert.equal(read(prod, 'index.html').match(/"page_type":"homepage"/g).length, 1);
  });

  test('inline forms carry the page market as a hidden field', () => {
    assert.match(read(prod, 'insurance/owensboro-ky.html'), /<input type="hidden" name="market" value="owensboro">/);
    assert.match(read(prod, 'insurance/mt-washington-ky.html'), /<input type="hidden" name="market" value="mt-washington">/);
    assert.match(read(prod, 'insurance/daviess-county-ky.html'), /<input type="hidden" name="market" value="owensboro">/);
    assert.match(read(prod, 'insurance/nashville-tn.html'), /<input type="hidden" name="market" value="tn">/);
  });

  test('portal, partner and login carry neither the context nor any tag', () => {
    for (const rel of ['portal/index.html', 'partner/index.html', 'login.html']) {
      const h = read(prod, rel);
      assert.ok(!h.includes('TWA_PAGE_CTX') && !h.includes('googletagmanager') && !h.includes('clarity.ms'), rel);
    }
  });

  test('preview, no GTM environment: no GTM, no Clarity, TWA_ENV on every page, version.json says preview', () => {
    assert.equal(JSON.parse(read(preview, 'version.json')).env, 'preview');
    let n = 0;
    for (const f of walk(preview)) {
      const h = fs.readFileSync(f, 'utf8');
      if (/portal\/index|partner\/index|login\.html/.test(f)) continue;
      if (!h.includes('window.TWA_PAGE_CTX=')) continue;
      n++;
      assert.ok(h.includes('window.TWA_ENV="preview"'), f);
      assert.ok(!h.includes('googletagmanager.com/gtm.js') && !h.includes('googletagmanager.com/ns.html') && !h.includes('clarity.ms/tag'), f);
    }
    assert.ok(n > 100, `only ${n} pages carry the context`);
  });

  test('preview with a GTM environment: the query string is on both snippets, no Clarity, the cookie suffix is set', () => {
    for (const rel of ['index.html', 'insurance/owensboro-ky.html', 'blog/mt-washington-auto-insurance.html', 'intake/index.html']) {
      const h = read(previewQs, rel);
      assert.equal((h.match(/gtm_preview=env-1/g) || []).length, 2, `${rel}: head and noscript`);
      assert.ok(h.includes('window.TWA_GA4_COOKIE_SUFFIX="QA123456"') && !h.includes('clarity.ms'), rel);
    }
  });

  test('the built /intake/ policy allows its own context script by hash', () => {
    for (const b of [prod, previewQs]) {
      const ctx = read(b, 'intake/index.html').match(/<script>([^<]*window\.TWA_PAGE_CTX=[^<]*)<\/script>/);
      assert.ok(ctx, 'no context script on /intake/');
      const hash = `'sha256-${crypto.createHash('sha256').update(ctx[1], 'utf8').digest('base64')}'`;
      const headers = read(b, '_headers').split('\n');
      const policy = headers.slice(headers.findIndex((l) => /^\/intake\b/.test(l))).find((l) => /^\s+Content-Security-Policy:/.test(l));
      assert.ok(policy && policy.includes(hash), 'the context script would be blocked on /intake/');
    }
  });

  test('the PII pages still allow their inline scripts by hash (the context script is hashed in)', () => {
    const headers = read(previewQs, '_headers');
    assert.ok(!headers.includes('{{pii-inline-script-hashes}}'));
  });
});
