/**
 * The 404 page is a way back in, not a dead end (site review 2026-12, UX-13 and
 * DES-17):
 * - a real H1 on the type scale (it used var(--text-5xl), which base.css never
 *   defined, so it rendered at body size),
 * - Get a Quote with a paired call and text,
 * - fixed routes: the coverage sections, both priority hubs, the blog,
 * - "Did you mean": src/js/not-found.js matches the missing path against
 *   /404-suggestions.json and shows strong matches only.
 *
 * Also a guard for the root cause: every type-scale token a page or builder
 * uses (var(--text-xs) ... var(--text-hero)) must be defined in base.css.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PAGE = read('src/pages/404.html');
const NF_SRC = read('src/js/not-found.js');
const nf = require('../src/js/not-found.js');

// A small synthetic list in the shape scripts/generate-404-data.js writes.
const LIST = [
  { url: '/personal/', title: 'Personal Insurance', keywords: ['personal', 'home', 'auto', 'renters'] },
  { url: '/personal/auto', title: 'Auto Insurance', keywords: ['auto insurance', 'auto'] },
  { url: '/personal/home', title: 'Home Insurance', keywords: ['home insurance', 'home'] },
  { url: '/commercial/', title: 'Commercial Insurance', keywords: ['commercial', 'business', 'liability'] },
  { url: '/commercial/commercial-auto', title: 'Commercial Auto Insurance', keywords: ['commercial auto'] },
  { url: '/insurance/owensboro-ky', title: 'Insurance in Owensboro, KY', keywords: ['owensboro', 'owensboro ky', 'daviess'] },
  { url: '/insurance/mt-washington-ky', title: 'Insurance in Mt Washington, KY', keywords: ['mt washington', 'mt washington ky', 'bullitt'] },
  { url: '/insurance/louisville-ky', title: 'Insurance in Louisville, KY', keywords: ['louisville', 'louisville ky', 'jefferson'] },
  { url: '/blog/', title: 'Insurance Blog', keywords: ['blog', 'articles', 'tips'] },
  { url: '/blog/after-car-accident-kentucky', title: 'What to Do After a Car Accident in Kentucky', keywords: ['after', 'accident', 'kentucky'] },
  { url: '/blog/personal-auto-wont-cover-work-driving', title: 'Why Personal Auto Will Not Cover Work Driving', keywords: ['personal', 'auto', 'wont', 'cover', 'work', 'driving'] },
  { url: '/intake/', title: 'Get a Quote', keywords: ['quote', 'apply', 'start'] },
  { url: '/contact', title: 'Contact Us', keywords: ['contact', 'phone', 'email', 'call'] },
];
const urls = (p) => nf.rank(p, LIST, 3).map((m) => m.url);

describe('404 page markup', () => {
  const dom = new JSDOM(PAGE);
  const d = dom.window.document;

  test('one H1 on the type scale, larger than anything else in main', () => {
    const h1s = d.querySelectorAll('h1');
    assert.equal(h1s.length, 1);
    assert.ok(h1s[0].closest('main'), 'the H1 is in main');
    assert.doesNotMatch(PAGE, /--text-5xl/, 'the undefined token is gone');
    assert.match(PAGE, /\.nf__title\{font-size:clamp\([^)]*var\(--text-4xl\)\)/, 'the H1 is 36px at full size');
    assert.equal(h1s[0].getAttribute('style'), null, 'no inline size override');
  });

  test('Get a Quote, and a call link paired with a text link', () => {
    const actions = d.querySelector('.nf__actions');
    assert.ok(actions.querySelector('a[href="/intake/"]'));
    assert.equal(actions.querySelectorAll('a[href="tel:+15024135335"]').length, 1);
    assert.equal(actions.querySelectorAll('a[href="sms:+15024135335"]').length, 1);
  });

  test('fixed routes: coverage sections, both priority hubs (Owensboro first), the blog, contact', () => {
    const hrefs = [...d.querySelectorAll('.nf__routes a')].map((a) => a.getAttribute('href'));
    for (const h of ['/personal/', '/personal/auto', '/personal/home', '/commercial/', '/life/', '/health/', '/insurance/owensboro-ky', '/insurance/mt-washington-ky', '/blog/', '/contact']) {
      assert.ok(hrefs.includes(h), `missing ${h}`);
    }
    assert.ok(hrefs.indexOf('/insurance/owensboro-ky') < hrefs.indexOf('/insurance/mt-washington-ky'));
    for (const a of d.querySelectorAll('.nf__routes a')) assert.ok(a.textContent.trim(), 'every link has text');
  });

  test('the site chrome stays: nav, footer, skip link, and the styles for the mobile call/text bar', () => {
    for (const css of ['base.css', 'components.css', 'leadgen.css']) {
      assert.ok(d.querySelector(`link[rel="stylesheet"][href="/src/css/${css}"]`), css);
    }
    assert.match(read('src/css/leadgen.css'), /\.sticky-cta\s*\{/, 'leadgen.css still carries the sticky bar styles');
    assert.ok(d.querySelector('a.skip-link[href="#main"]'));
    assert.ok(d.querySelector('nav.nav #navLinks'));
    assert.ok(d.querySelector('footer.footer'));
  });

  test('"Did you mean" starts hidden and loads its script', () => {
    const box = d.getElementById('nf-suggest');
    assert.ok(box && box.hasAttribute('hidden'));
    assert.ok(box.querySelector('h2') && box.querySelector('ul'));
    assert.ok(d.querySelector('script[src="/src/js/not-found.js"][defer]'));
    assert.match(PAGE, /\.nf__suggest\[hidden\]\{display:none\}/, 'the hidden attribute is not overridden by display');
  });

  test('new copy has no em dashes', () => {
    const main = d.querySelector('main').textContent;
    assert.doesNotMatch(main, /—/);
  });
});

describe('not-found.js matching', () => {
  test('a typo finds the page in the same section first', () => {
    assert.equal(urls('/personal/autoo')[0], '/personal/auto');
    assert.equal(urls('/insurance/louisvile-ky')[0], '/insurance/louisville-ky');
  });

  test('old blog URLs find the post', () => {
    assert.equal(urls('/blog/old-car-accident-post')[0], '/blog/after-car-accident-kentucky');
  });

  test('a guessed URL finds the right hub or page', () => {
    assert.equal(urls('/owensboro')[0], '/insurance/owensboro-ky');
    assert.equal(urls('/mt-washington-insurance')[0], '/insurance/mt-washington-ky');
    assert.equal(urls('/business-insurance')[0], '/commercial/');
    assert.equal(urls('/contact-us')[0], '/contact');
    assert.equal(urls('/auto.html')[0], '/personal/auto');
    assert.equal(urls('/quote')[0], '/intake/');
  });

  test('an unknown page in a known section offers that section', () => {
    assert.deepEqual(urls('/personal/xyz'), ['/personal/']);
    assert.deepEqual(urls('/blog/xyz'), ['/blog/']);
  });

  test('nothing is offered when nothing matches well', () => {
    assert.deepEqual(urls('/this-page-does-not-exist'), []);
    assert.deepEqual(urls('/abc'), []);
    assert.deepEqual(urls('/404'), []);
    assert.deepEqual(urls('/'), []);
    assert.deepEqual(urls('/insurance-kentucky'), [], 'site-wide words alone match nothing');
  });

  test('at most three, never the missing path itself, never an off-site or odd URL', () => {
    const list = LIST.concat([
      { url: '//evil.example/auto', title: 'Auto', keywords: ['auto'] },
      { url: 'https://evil.example/auto', title: 'Auto', keywords: ['auto'] },
      { url: '/auto?x=1', title: 'Auto', keywords: ['auto'] },
      { url: '/auto', title: 'Auto', keywords: ['auto'] },
    ]);
    const got = nf.rank('/auto', list, 3).map((m) => m.url);
    assert.ok(got.length <= 3);
    assert.ok(!got.includes('/auto'), 'the missing path itself is never offered');
    for (const u of got) assert.ok(nf.safePath(u), u);
    assert.equal(nf.safePath('//evil.example/x'), false);
    assert.equal(nf.safePath('javascript:alert(1)'), false);
    assert.equal(nf.safePath('/personal/auto'), true);
  });

  test('bad input never throws', () => {
    assert.deepEqual(nf.rank('/%E0%A4%A', LIST, 3), []);
    assert.deepEqual(nf.rank('/auto', null, 3), []);
    assert.deepEqual(nf.rank('/auto', [null, {}, { url: '/x' }], 3), []);
  });

  test('oneEditApart', () => {
    assert.ok(nf.oneEditApart('autoo', 'auto'));
    assert.ok(nf.oneEditApart('louisvile', 'louisville'));
    assert.ok(nf.oneEditApart('renterz', 'renters'));
    assert.ok(!nf.oneEditApart('auto', 'auto'));
    assert.ok(!nf.oneEditApart('home', 'life'));
  });
});

describe('not-found.js on the page', () => {
  async function run(pathname, list) {
    const dom = new JSDOM(PAGE, { url: 'https://www.thewayagency.com' + pathname, runScripts: 'outside-only' });
    const w = dom.window;
    w.fetch = (u) => {
      assert.equal(u, '/404-suggestions.json');
      return Promise.resolve({ ok: true, json: () => Promise.resolve(list) });
    };
    w.eval(NF_SRC);
    await new Promise((r) => setTimeout(r, 20));
    return w.document;
  }

  test('strong matches render as plain links and reveal the box', async () => {
    const list = LIST.concat([{ url: '/personal/renters', title: '<img src=x onerror=alert(1)>Renters', keywords: ['renters'] }]);
    const d = await run('/personal/renterz', list);
    const box = d.getElementById('nf-suggest');
    assert.equal(box.hidden, false);
    const links = [...box.querySelectorAll('li a')];
    assert.equal(links[0].getAttribute('href'), '/personal/renters');
    assert.equal(links[0].textContent, '<img src=x onerror=alert(1)>Renters', 'titles are text, never HTML');
    assert.equal(box.querySelectorAll('img').length, 0);
  });

  test('no match keeps the box hidden and empty', async () => {
    const d = await run('/this-page-does-not-exist', LIST);
    const box = d.getElementById('nf-suggest');
    assert.equal(box.hidden, true);
    assert.equal(box.querySelectorAll('li').length, 0);
  });

  test('a failed fetch keeps the box hidden', async () => {
    const dom = new JSDOM(PAGE, { url: 'https://www.thewayagency.com/personal/autoo', runScripts: 'outside-only' });
    dom.window.fetch = () => Promise.reject(new Error('offline'));
    dom.window.eval(NF_SRC);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(dom.window.document.getElementById('nf-suggest').hidden, true);
  });
});

describe('type-scale tokens are defined (root cause of the 16px 404 H1)', () => {
  test('every var(--text-<size>) used in src/ and the builders exists in base.css', () => {
    const base = read('src/css/base.css');
    const defined = new Set([...base.matchAll(/(--text-[a-z0-9]+)\s*:/g)].map((m) => m[1]));
    assert.ok(defined.has('--text-4xl') && defined.has('--text-hero'));
    const files = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'assets') walk(rel); }
        else if (/\.(html|css|js)$/.test(e.name)) files.push(rel);
      }
    };
    walk('src');
    walk('scripts/builders');
    files.push('scripts/shared-templates.js', 'scripts/generate-blog.js');
    const bad = [];
    for (const rel of files) {
      const src = read(rel);
      for (const m of src.matchAll(/var\((--text-(?:xs|sm|base|lg|xl|\d+xl|hero))\b/g)) {
        if (!defined.has(m[1])) bad.push(`${rel}: ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});
