/**
 * Security lap 2026-11, site half of PR S2 (L7b-02, L5c-02, L5c-04, L7b-03).
 *
 *   L7b-02 / L5c-02  A value in data/*.json is text. The page builders encode
 *                    it (HTML and JSON-LD), the one link field goes through an
 *                    allowlist sanitiser, and validate-build fails on markup in
 *                    a rendered text field.
 *   L5c-04           A data-driven redirect target (target_product_page) is a
 *                    plain site path this build serves, and _redirects sends no
 *                    one off the site; otherwise validate-build fails.
 *   L7b-03           The pre-commit hook fails loudly without its secret
 *                    scanner, the scanner blocks a staged token, and CI runs a
 *                    pinned gitleaks with --redact.
 *   (L7b-01 context) Workflows: pinned actions, minimal permissions, no
 *                    pull_request_target.
 *
 * The end-to-end tests build a throwaway copy of the repo (copySite) with the
 * fixture written into the COPY's data/, never the real data/. Nothing here
 * reaches the network: builds run against the stub SAGE.
 * Setup happens in before() and inside tests, never at describe level (a throw
 * there would report "fail 0").
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, execFileSync, spawnSync } = require('child_process');

const { ROOT, goodRules, startStubSage, runBuild, copySite } = require('./helpers/site-build');

// The two payloads of the brief: a script-element breakout and an attribute
// breakout.
const BREAKOUT = '</script><script>alert(1)</script>';
const ATTR = '" onmouseover="x';

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n');

function runValidate(dir) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(dir, 'scripts', 'validate-build.js')], { cwd: dir, timeout: 120000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, out: String(stdout) + String(stderr) }));
  });
}

async function buildCopy(site) {
  const sage = await startStubSage(() => goodRules(site.dir));
  try { return await runBuild(site.dir, sage.url); } finally { await sage.close(); }
}

/** Parse a built page; return what a browser would run or show. */
function inspect(html) {
  const { JSDOM } = require('jsdom');
  const doc = new JSDOM(html).window.document;
  const scripts = [...doc.querySelectorAll('script')];
  const executable = scripts.filter((s) => (s.getAttribute('type') || '') !== 'application/ld+json');
  const ld = scripts.filter((s) => s.getAttribute('type') === 'application/ld+json');
  const handlers = [...doc.querySelectorAll('*')].flatMap((el) => [...el.attributes].filter((a) => /^on/i.test(a.name)).map((a) => `<${el.tagName.toLowerCase()} ${a.name}>`));
  return { doc, executable, ld, handlers, text: doc.body ? doc.body.textContent : '' };
}

// ─── L7b-02 / L5c-02: builders encode data; validate-build refuses markup ───

describe('L7b-02 / L5c-02: data markup in HTML sinks is printed as text (end to end, in a copy)', () => {
  let site;
  let build;
  let validate;
  before(async () => {
    site = copySite('sec-data-markup-');
    const data = path.join(site.dir, 'data');
    const lp = readJson(path.join(data, 'landing-pages.json'));
    const city = lp.cities[0];
    city.title = `Insurance in Testville${ATTR}`;
    city.meta_description = `Agency in Testville ${BREAKOUT}`;
    city.context = `Testville context ${BREAKOUT}\n\nSecond paragraph${ATTR}`;
    city.context_sections[0].heading = `Heading ${BREAKOUT}`;
    city.context_sections[0].body = `Read <a href="/personal/home" onmouseover="x">our guide</a> ${BREAKOUT}`;
    city.context_closing = `Closing ${BREAKOUT}`;
    city.faqs[0].answer = `Answer${ATTR}`;
    writeJson(path.join(data, 'landing-pages.json'), lp);
    const products = readJson(path.join(data, 'products.json'));
    products.personal[0].title_tag = `Home Insurance${ATTR}`;
    products.personal[0].summary = `Home cover ${BREAKOUT}. More.`;
    writeJson(path.join(data, 'products.json'), products);
    build = await buildCopy(site);
    build.city = city.slug;
    build.product = products.personal[0].url;
    validate = build.code === 0 ? await runValidate(site.dir) : null;
  });
  after(() => { if (site) site.done(); });

  test('L7b-02: the build runs', () => {
    assert.equal(build.code, 0, build.out.slice(-3000));
  });

  test('L7b-02: a city page prints </script><script> and " onmouseover=" as text, never as markup', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', 'insurance', `${build.city}.html`), 'utf8');
    const page = inspect(html);
    assert.deepEqual(page.executable.filter((s) => s.textContent.includes('alert(1)')).map((s) => s.outerHTML.slice(0, 80)), [], 'no script element runs the payload');
    assert.deepEqual(page.handlers, [], 'no event-handler attribute on any element');
    assert.ok(!html.includes(BREAKOUT), 'the breakout never appears raw in the page source');
    assert.ok(page.text.includes(`Testville context ${BREAKOUT}`), 'the context is shown as the literal text');
    assert.ok(page.text.includes(`Heading ${BREAKOUT}`), 'the section heading is shown as text');
    assert.equal(page.doc.querySelector('title').textContent, `Insurance in Testville${ATTR}`, 'the <title> holds the literal value');
    assert.equal(page.doc.querySelector('meta[name="description"]').getAttribute('content'), `Agency in Testville ${BREAKOUT}`, 'the meta description attribute holds the literal value');
  });

  test('L5c-02: the link field keeps its allowlisted <a href>, drops onmouseover and prints <script> as text', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', 'insurance', `${build.city}.html`), 'utf8');
    const page = inspect(html);
    const link = [...page.doc.querySelectorAll('main a')].find((a) => a.textContent === 'our guide');
    assert.ok(link, 'the allowlisted link survives');
    assert.equal(link.getAttribute('href'), '/personal/home');
    assert.equal(link.attributes.length, 1, 'href is its only attribute');
  });

  test('L7b-02: a product page encodes title_tag and summary in <head>, the body and JSON-LD', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', `${build.product.replace(/^\//, '')}.html`), 'utf8');
    const page = inspect(html);
    assert.deepEqual(page.handlers, []);
    assert.deepEqual(page.executable.filter((s) => s.textContent.includes('alert(1)')).map((s) => s.outerHTML.slice(0, 80)), []);
    assert.equal(page.doc.querySelector('title').textContent, `Home Insurance${ATTR}`);
    const svc = page.ld.map((s) => JSON.parse(s.textContent)).find((n) => n['@type'] === 'Service');
    assert.equal(svc.description, `Home cover ${BREAKOUT}. More.`);
  });

  test('L7b-02: the hub page card prints the product summary as text', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', 'personal', 'index.html'), 'utf8');
    const page = inspect(html);
    assert.deepEqual(page.executable.filter((s) => s.textContent.includes('alert(1)')).map((s) => s.outerHTML.slice(0, 80)), []);
    assert.ok(!html.includes(BREAKOUT));
  });

  test('L5c-02: validate-build FAILS on markup in rendered text fields and names each field (no value)', () => {
    assert.ok(validate, 'validate-build ran');
    assert.equal(validate.code, 1, validate.out.slice(-3000));
    for (const field of [
      'landing-pages.json $.cities[].title',
      'landing-pages.json $.cities[].meta_description',
      'landing-pages.json $.cities[].context',
      'landing-pages.json $.cities[].context_sections[].heading',
      'landing-pages.json $.cities[].context_closing',
      'landing-pages.json $.cities[].faqs[].answer',
      'products.json $.personal[].title_tag',
      'products.json $.personal[].summary',
    ]) {
      assert.ok(validate.out.includes(`Data markup: ${field}:`), `validate-build names ${field}`);
    }
    assert.match(validate.out, /Data markup: landing-pages\.json \$\.cities\[\]\.context_sections\[\]\.body: markup outside the allowlist/);
    assert.ok(!/Data markup:[^\n]*alert\(1\)/.test(validate.out), 'the problem lines name the field, not the value');
  });
});

describe('L7b-02: data in JSON-LD cannot close the script element (end to end, in a copy)', () => {
  let site;
  let build;
  before(async () => {
    site = copySite('sec-data-jsonld-');
    const data = path.join(site.dir, 'data');
    const lp = readJson(path.join(data, 'landing-pages.json'));
    lp.cities[0].faqs[0].question = `Question ${BREAKOUT}`;
    writeJson(path.join(data, 'landing-pages.json'), lp);
    const carriers = readJson(path.join(data, 'carriers.json'));
    const carrier = carriers.personal.find((c) => c.description);
    carrier.description = `Carrier text ${BREAKOUT}`;
    writeJson(path.join(data, 'carriers.json'), carriers);
    build = await buildCopy(site);
    build.city = lp.cities[0].slug;
    build.carrier = carrier.slug;
  });
  after(() => { if (site) site.done(); });

  // Before the fix the raw "</script>" closed the JSON-LD block: the build's
  // entity-schema guard then refused the broken JSON (no deploy at all), and
  // the HTML after it was live markup.
  test('L7b-02: the build runs with </script> in a carrier description and a FAQ question', () => {
    assert.equal(build.code, 0, build.out.slice(-1500));
  });

  test('L7b-02: the carrier JSON-LD escapes "<", parses, and round-trips the value', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', 'carriers', `${build.carrier}.html`), 'utf8');
    const page = inspect(html);
    assert.deepEqual(page.executable.filter((s) => s.textContent.includes('alert(1)')).map((s) => s.outerHTML.slice(0, 80)), []);
    for (const s of page.ld) assert.doesNotThrow(() => JSON.parse(s.textContent));
    const org = page.ld.map((s) => JSON.parse(s.textContent)).find((n) => n['@type'] === 'Organization');
    assert.equal(org.description, `Carrier text ${BREAKOUT}`);
    assert.ok(!/<\/script><script>alert/i.test(html));
  });

  test('L7b-02: the city FAQ JSON-LD escapes "<", parses, and round-trips the value', () => {
    const html = fs.readFileSync(path.join(site.dir, 'build', 'insurance', `${build.city}.html`), 'utf8');
    const page = inspect(html);
    assert.deepEqual(page.executable.filter((s) => s.textContent.includes('alert(1)')).map((s) => s.outerHTML.slice(0, 80)), []);
    for (const s of page.ld) assert.doesNotThrow(() => JSON.parse(s.textContent));
    const faq = page.ld.map((s) => JSON.parse(s.textContent)).find((n) => n['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity[0].name, `Question ${BREAKOUT}`);
  });
});

describe('L7b-02 / L5c-02: the encoders and the sanitiser', () => {
  test('L7b-02: escHtml encodes markup and keeps an existing character reference', () => {
    const { escHtml } = require('../scripts/lib/html-safety');
    assert.equal(escHtml(BREAKOUT), '&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.equal(escHtml(ATTR), '&quot; onmouseover=&quot;x');
    assert.equal(escHtml('Don&#39;t & Co'), 'Don&#39;t &amp; Co');
    assert.equal(escHtml(null), '');
  });

  test('L7b-02: jsonLd escapes <, > and & and still parses to the same value', () => {
    const { jsonLd } = require('../scripts/lib/html-safety');
    const v = { a: `${BREAKOUT} & <!-- x -->`, b: 'line\u2028sep' };
    const out = jsonLd(v);
    assert.ok(!/[<>&\u2028]/.test(out), out);
    assert.deepEqual(JSON.parse(out), v);
  });

  // A link as the browser resolves it on the live site: the attribute value
  // decoded once (jsdom), then URL-parsed ("\" reads as "/").
  const SITE = 'https://www.thewayagency.com/';
  const hostOf = (href) => new URL(href, SITE).host;

  test('L5c-02: the sanitiser keeps a, strong, em, p, ul, ol, li, br and site-relative hrefs only', () => {
    const { sanitizeInlineHtml } = require('../scripts/lib/html-safety');
    const ok = 'See <a href="/insurance/test-ky">the hub</a>, <strong>b</strong> <em>i</em><br> <a href="/personal/home#faq">x</a>';
    assert.deepEqual(sanitizeInlineHtml(ok), { html: ok, problems: [] });
    for (const bad of [
      '<a href="javascript:alert(1)">x</a>',
      '<a href="java&#115;cript:alert(1)">x</a>',
      '<a href="//evil.example">x</a>',
      '<a href="/\\evil.example">x</a>',
      '<a href="http://example.com">x</a>',
      '<a href="https://example.com/x">x</a>',
      '<a href="/x" onclick="y">x</a>',
      '<p style="x">p</p>',
      '<img src=x onerror=alert(1)>',
      BREAKOUT,
      '<!-- c -->',
      '<svg/onload=alert(1)>',
      // Review 2026-11-30: references decoded twice (sanitiser, then browser).
      '<a href="/&amp;#47;evil.example/x">x</a>',
      '<a href="/&bsol;evil.example/x">x</a>',
      '<a href="/&amp;#9;/evil.example/x">x</a>',
      '<a href="/&#47;evil.example/x">x</a>',
      '<a href="/&Tab;/evil.example/x">x</a>',
    ]) {
      const r = sanitizeInlineHtml(bad);
      assert.ok(r.problems.length > 0, `refused: ${bad}`);
      const page = inspect(`<p>${r.html}</p>`);
      assert.deepEqual(page.handlers, [], bad);
      assert.equal(page.executable.length, 0, bad);
      for (const a of page.doc.querySelectorAll('a[href]')) {
        assert.match(a.getAttribute('href'), /^\/(?![/\\])[A-Za-z0-9/_#?=.-]*$/, bad);
        assert.equal(hostOf(a.getAttribute('href')), 'www.thewayagency.com', bad);
      }
    }
  });

  test('L5c-02: an unclosed or misnested tag is reported and closed, so it cannot wrap what follows', () => {
    const { sanitizeInlineHtml } = require('../scripts/lib/html-safety');
    for (const bad of [
      'Read <a href="/personal/home">our guide',
      '<strong>bold <em>both</strong> em?</em>',
      '<a href="/a">one <a href="/b">two</a></a>',
      'stray </strong> close',
      '<ul><li>one',
    ]) {
      const r = sanitizeInlineHtml(bad);
      assert.ok(r.problems.length > 0, `reported: ${bad}`);
      // The builders print the body in <p>…</p>, then the next section.
      const page = inspect(`<main><p>${r.html}</p>\n<h3 id="next">Next section</h3><p>after</p></main>`);
      const next = page.doc.getElementById('next');
      assert.ok(next, bad);
      assert.equal(next.closest('a, strong, em, ul, li'), null, `the next section is not inside a body element: ${bad}`);
      assert.equal(page.doc.querySelectorAll('a a').length, 0, `no nested links: ${bad}`);
    }
  });

  test('L5c-02: google-reviews-status.json and ingested testimonial text do not turn the data check red', () => {
    const { dataMarkupProblems } = require('../scripts/lib/html-safety');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-data-'));
    try {
      writeJson(path.join(dir, 'google-reviews-status.json'), { last_error: 'HTTP 500 <html>' });
      writeJson(path.join(dir, 'testimonials.json'), { testimonials: [{ id: 't1', name: 'A Reviewer', text: 'Great service <3 would recommend >5 stars' }] });
      assert.deepEqual(dataMarkupProblems(dir), []);
      // Only the ingested text is exempt: the reviewer name is still checked.
      writeJson(path.join(dir, 'testimonials.json'), { testimonials: [{ id: 't1', name: 'A <b>Reviewer</b>', text: 'fine' }] });
      assert.equal(dataMarkupProblems(dir).length, 1);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test('L7b-02: a builder refuses a data-driven href with a script scheme, even entity-encoded', () => {
    const pages = require('../scripts/builders/pages');
    const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
    const locations = read('locations.json');
    const richContent = {};
    for (const f of ['content-personal.json', 'content-commercial.json', 'content-life.json', 'content-health.json']) Object.assign(richContent, read(f));
    const ctx = {
      products: read('products.json'), office: locations.offices[0], team: read('team.json'),
      knowledgeBase: read('knowledge-base.json'), carriers: read('carriers.json'), testimonials: read('testimonials.json'),
      testimonialsBlocklist: read('testimonials-blocklist.json'), reviews: null, richContent,
      landingData: read('landing-pages.json'), internalLinks: read('internal-links.json'), seoData: read('seo.json'),
      renderNav: () => '', renderFooter: () => '', renderScripts: () => '',
    };
    // Control: the real data renders.
    assert.doesNotThrow(() => pages.generateHubPage('personal', ctx));
    for (const url of ['&#106;avascript:alert(1)', 'javascript:alert(1)', '//evil.example/x', '/&bsol;evil.example', 'data:text/html,x']) {
      const products = structuredClone(ctx.products);
      products.personal[1].url = url;
      const c = { ...ctx, products };
      assert.throws(() => pages.generateHubPage('personal', c), /not a safe link/, `hub card: ${url}`);
      const first = { ...products.personal[0], related_products: [products.personal[1].id] };
      assert.throws(() => pages.generateProductPage(first, 'Personal Insurance', 'personal', 'personal', c), /not a safe link/, `related link: ${url}`);
    }
  });

  test('L7b-02: safeUrl keeps http(s) and site paths and encodes "&" so the browser reads exactly what was checked', () => {
    const { safeUrl } = require('../scripts/lib/html-safety');
    assert.equal(safeUrl('/personal/home'), '/personal/home');
    assert.equal(safeUrl('/intake/?a=1&b=2'), '/intake/?a=1&amp;b=2');
    assert.equal(safeUrl('https://example.com/x?y=1'), 'https://example.com/x?y=1');
    for (const bad of ['&#106;avascript:alert(1)', 'javascript:alert(1)', ' javascript:alert(1)', 'vbscript:x', 'data:text/html,x', '//evil.example', '/\\evil.example', '/&bsol;evil.example', 'java\tscript:x', '']) {
      assert.throws(() => safeUrl(bad), /not a safe link/, JSON.stringify(bad));
    }
  });

  test('L5c-02: the real data/ passes the data markup check', () => {
    const { dataMarkupProblems } = require('../scripts/lib/html-safety');
    assert.deepEqual(dataMarkupProblems(path.join(ROOT, 'data')), []);
  });

  test('L5c-02: a fixture data dir with markup in a text field fails the check (temp dir)', () => {
    const { dataMarkupProblems } = require('../scripts/lib/html-safety');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-data-'));
    try {
      writeJson(path.join(dir, 'products.json'), { personal: [{ name: `Home${ATTR}`, summary: 'fine', _doc: 'docs may say <slug>' }] });
      writeJson(path.join(dir, 'landing-pages.json'), { cities: [{ context_sections: [{ heading: 'ok', body: `<a href="/x">ok</a>${BREAKOUT}` }] }] });
      writeJson(path.join(dir, 'content-calendar.json'), { year1: [{ title: 'Fine', research_brief: { note: 'a < b, never rendered' } }] });
      writeJson(path.join(dir, 'content-backlog.json'), { candidates: [{ notes: '<never rendered>' }] });
      const p = dataMarkupProblems(dir);
      // name: one; body: <script> and the two </script> outside the allowlist.
      assert.equal(p.length, 4, p.join('\n'));
      assert.match(p.join('\n'), /products\.json \$\.personal\[\]\.name: "<" or ">"|products\.json \$\.personal\[\]\.name: an on\*= event-handler pattern/);
      assert.match(p.join('\n'), /landing-pages\.json \$\.cities\[\]\.context_sections\[\]\.body: markup outside the allowlist/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test('L7b-02: the real build keeps testimonial character references (no &amp;#39;)', () => {
    const dir = path.join(ROOT, 'build', 'personal');
    const pages = fs.readdirSync(dir).filter((n) => n.endsWith('.html'));
    assert.ok(pages.length > 0, 'npm test builds build/ first');
    for (const n of pages) assert.ok(!fs.readFileSync(path.join(dir, n), 'utf8').includes('&amp;#39;'), n);
  });
});

// ─── L5c-04: data-driven redirect targets ───────────────────────────────────

describe('L5c-04: a data-driven redirect target must be a built site page (end to end, in a copy)', () => {
  let site;
  let build;
  let validate;
  before(async () => {
    site = copySite('sec-redirect-target-');
    const data = path.join(site.dir, 'data');
    const cal = readJson(path.join(data, 'content-calendar.json'));
    const entries = cal.year1.filter((e) => e.target_product_page);
    entries[0].target_product_page = 'https://evil.example';
    entries[1].target_product_page = '/x /evil 200';
    writeJson(path.join(data, 'content-calendar.json'), cal);
    // What the pruner would write from such a value, and a newline injection.
    fs.appendFileSync(path.join(site.dir, '_redirects'), '\n/blog/zzz-retired-a https://evil.example 301\n/blog/zzz-retired-b /x /evil 200 301\n/zzz-* https://evil.example/:splat 302\n');
    build = await buildCopy(site);
    validate = build.code === 0 ? await runValidate(site.dir) : null;
  });
  after(() => { if (site) site.done(); });

  test('L5c-04: the build itself still runs', () => {
    assert.equal(build.code, 0, build.out.slice(-3000));
  });

  test('L5c-04: validate-build FAILS on target_product_page "https://evil.example" and "/x /evil 200"', () => {
    assert.ok(validate, 'validate-build ran');
    assert.equal(validate.code, 1, validate.out.slice(-3000));
    const lines = validate.out.split('\n').filter((l) => l.includes('Redirect target: content-calendar.json'));
    assert.equal(lines.length, 2, validate.out.split('\n').filter((l) => /Redirect target/.test(l)).join('\n'));
    for (const l of lines) assert.match(l, /not a plain site path/);
  });

  test('L5c-04: validate-build FAILS on an off-site or whitespace-injected rule in _redirects', () => {
    assert.ok(validate, 'validate-build ran');
    assert.match(validate.out, /_redirects:\d+ "\/blog\/zzz-retired-a https:\/\/evil\.example 301": destination is not on this site/);
    assert.match(validate.out, /_redirects:\d+ "\/blog\/zzz-retired-b \/x \/evil": 2 field\(s\) after the status/);
    assert.match(validate.out, /_redirects:\d+ "\/zzz-\* https:\/\/evil\.example\/:splat 302": destination is not on this site/);
  });
});

describe('L5c-04: target checks (unit)', () => {
  test('L5c-04: only plain site paths pass; the pruner\'s .html drop is applied first', () => {
    const { isSafeTargetPath, pruneTarget } = require('../scripts/lib/redirect-targets');
    for (const ok of ['/personal/home', '/personal/', '/insurance/mt-washington-ky']) assert.ok(isSafeTargetPath(ok), ok);
    assert.ok(isSafeTargetPath(pruneTarget('/personal/home.html')));
    for (const bad of ['https://evil.example', '//evil.example', '/x /evil 200', '/x\n/* https://evil.example 302', '/x?y=1', '/X', 'personal/home', '/a/../b', '']) {
      assert.ok(!isSafeTargetPath(pruneTarget(bad)), JSON.stringify(bad));
    }
  });

  test('L5c-04: the real calendar and backlog targets are plain paths of built pages', () => {
    const { redirectTargetProblems } = require('../scripts/lib/redirect-targets');
    const { routeOfFile } = require('../scripts/lib/site-urls');
    const build = path.join(ROOT, 'build');
    const routes = new Set();
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (e.name.endsWith('.html')) routes.add(routeOfFile(path.relative(build, f)));
      }
    })(build);
    assert.deepEqual(redirectTargetProblems(path.join(ROOT, 'data'), routes), []);
  });
});

// ─── L7b-03: the pre-commit hook and its scanner ────────────────────────────

describe('L7b-03: the pre-commit hook scans every commit, and says so when it cannot', () => {
  const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=Hook Test', '-c', 'user.email=hook-test@example.invalid', '-c', 'core.hooksPath=.githooks', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  let repo;
  before(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sec-hook-'));
    execFileSync('git', ['init', '-q', repo]);
    fs.mkdirSync(path.join(repo, '.githooks'));
    fs.copyFileSync(path.join(ROOT, '.githooks', 'pre-commit'), path.join(repo, '.githooks', 'pre-commit'));
    fs.chmodSync(path.join(repo, '.githooks', 'pre-commit'), 0o755);
  });
  after(() => { if (repo) fs.rmSync(repo, { recursive: true, force: true }); });

  test('L7b-03: with no scripts/check-secrets.sh the commit FAILS loudly (it used to skip silently)', () => {
    fs.writeFileSync(path.join(repo, 'a.txt'), 'hello\n');
    git(repo, 'add', 'a.txt');
    const r = git(repo, 'commit', '-q', '-m', 'no scanner');
    assert.notEqual(r.status, 0, `the commit went through without a secret scan:\n${r.stdout}${r.stderr}`);
    assert.match(r.stderr + r.stdout, /secret scanner scripts\/check-secrets\.sh is missing or not executable/);
  });

  test('L7b-03: with the scanner, a staged token-shaped string is blocked and a clean file commits', () => {
    fs.mkdirSync(path.join(repo, 'scripts'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts', 'check-secrets.sh'), path.join(repo, 'scripts', 'check-secrets.sh'));
    fs.chmodSync(path.join(repo, 'scripts', 'check-secrets.sh'), 0o755);
    for (const f of ['.gitleaks.toml', '.gitleaksignore']) fs.copyFileSync(path.join(ROOT, f), path.join(repo, f));
    git(repo, 'add', '-A');
    const clean = git(repo, 'commit', '-q', '-m', 'scanner and a clean file');
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    // A fake, low-entropy GitHub-token-shaped string, built at run time so this
    // file never holds one.
    const fake = 'ghp_' + 'a'.repeat(36);
    fs.writeFileSync(path.join(repo, 'leak.js'), `const t = '${fake}';\n`);
    git(repo, 'add', 'leak.js');
    const r = git(repo, 'commit', '-q', '-m', 'leak');
    assert.notEqual(r.status, 0, 'a staged token was committed');
    assert.match(r.stdout + r.stderr, /BLOCKED: secret scanner found a hit/);
    assert.ok(!(r.stdout + r.stderr).includes(fake), 'the scanner prints file:line, never the value');
  });
});

// ─── L7b-03 / L7b-01 context: workflows ─────────────────────────────────────

describe('L7b-03: CI runs a pinned gitleaks with --redact; workflows are pinned and least-privilege', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  const read = () => fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).map((n) => ({ n, s: fs.readFileSync(path.join(dir, n), 'utf8') }));

  test('L7b-03: deploy-protection.yml runs gitleaks in the required `test` job, pinned by version and sha256, with --redact', () => {
    const s = fs.readFileSync(path.join(dir, 'deploy-protection.yml'), 'utf8');
    const job = s.split(/\n  (?=[a-z-]+:\n)/).find((b) => b.startsWith('test:'));
    assert.ok(job, 'the test job exists');
    assert.match(job, /name: Secret scan \(gitleaks\)/);
    assert.match(job, /GITLEAKS_VERSION: \d+\.\d+\.\d+\n/);
    assert.match(job, /GITLEAKS_SHA256: [0-9a-f]{64}\n/);
    assert.match(job, /sha256sum -c -/);
    assert.match(job, /--redact/);
    assert.match(job, /"\$gl" dir \./);
    assert.match(job, /"\$gl" git \. .*--log-opts=/);
    assert.match(job, /fetch-depth: 0/);
    assert.match(s, /on:\n  push:\n    branches: \[main\]\n  pull_request:\n    branches: \[main\]/);
    // The seven merge checks keep their names.
    for (const name of ['test', 'data-integrity', 'safe-build', 'content-guard', 'blog-validation', 'analytics-validation']) {
      assert.match(s, new RegExp(`\\n  ${name}:\\n`), name);
    }
  });

  test('L7b-03: with no reachable base the gitleaks step scans the full history, never the tree only', () => {
    const s = fs.readFileSync(path.join(dir, 'deploy-protection.yml'), 'utf8');
    const step = s.slice(s.indexOf('name: Secret scan (gitleaks)'), s.indexOf('- uses:', s.indexOf('name: Secret scan (gitleaks)')));
    const fallback = step.slice(step.search(/\n\s+else\n/), step.lastIndexOf('fi'));
    assert.ok(fallback.length > 0, 'the step has an else branch');
    assert.match(fallback, /"\$gl" git \. "\$\{opts\[@\]\}"\s*$/m, 'the else branch runs a full-history git scan');
    assert.doesNotMatch(fallback, /--log-opts/);
    assert.doesNotMatch(step, /only the tree was scanned/);
  });

  test('L7b-03: the data/.checksums.json allowlist only admits 64-hex digest lines, not the whole path', () => {
    const toml = fs.readFileSync(path.join(ROOT, '.gitleaks.toml'), 'utf8');
    const blocks = toml.split('[[allowlists]]').slice(1);
    assert.equal(blocks.length, 1);
    const b = blocks[0];
    assert.match(b, /condition = "AND"/, 'path AND regex, not path alone');
    assert.match(b, /paths = \['''\^data\/\\\.checksums\\\.json\$'''\]/);
    assert.match(b, /regexTarget = "line"/);
    const re = /regexes = \['''(.+)'''\]/.exec(b);
    assert.ok(re, 'a regex limits what is allowed');
    const line = new RegExp(re[1].replace(/\\s/g, '\\s'));
    assert.ok(line.test(`  "landing-pages.json": "${'ab'.repeat(32)}",`), 'a digest line is allowed');
    assert.ok(!line.test(`  "api_key": "${'Zx9'.repeat(10)}",`), 'any other value is still scanned');
    assert.ok(!line.test(`  "a.json": "${'ab'.repeat(20)}",`), 'a shorter hex value is still scanned');
  });

  test('L7b-03: every action is pinned to a full commit SHA with its version in a comment', () => {
    for (const { n, s } of read()) {
      for (const m of s.matchAll(/uses:\s*(\S+)(.*)/g)) {
        assert.match(m[1], /^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/, `${n}: ${m[1]}`);
        assert.match(m[2], /# v\d+\.\d+\.\d+/, `${n}: ${m[1]} names its version`);
      }
    }
  });

  test('L7b-03: every workflow sets top-level permissions; write access only on a job; no pull_request_target', () => {
    for (const { n, s } of read()) {
      assert.match(s, /\npermissions:/, `${n} has top-level permissions`);
      const block = /\npermissions:([^\n]*(?:\n[ \t]+[^\n]*)*)/.exec(s);
      assert.ok(block, `${n}: a top-level permissions block`);
      assert.ok(!/:\s*write/.test(block[1]), `${n}: no write permission at the top level`);
      assert.ok(!/pull_request_target\s*:/.test(s.replace(/#.*$/gm, '')), `${n}: no pull_request_target`);
    }
  });
});
