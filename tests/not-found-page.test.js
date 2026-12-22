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
  { url: '/personal/auto', title: 'Auto Insurance', keywords: ['auto insurance', 'auto'], aliases: ['car'] },
  { url: '/personal/classic-car', title: 'Classic Car Insurance', keywords: ['classic car insurance', 'classic car'] },
  { url: '/personal/home', title: 'Home Insurance', keywords: ['home insurance', 'home'], aliases: ['homeowners', 'homeowner', 'house'] },
  { url: '/commercial/', title: 'Commercial Insurance', keywords: ['commercial', 'business', 'liability'] },
  { url: '/commercial/commercial-auto', title: 'Commercial Auto Insurance', keywords: ['commercial auto'] },
  { url: '/insurance/owensboro-ky', title: 'Insurance in Owensboro, KY', keywords: ['owensboro', 'owensboro ky', 'daviess'] },
  { url: '/insurance/mt-washington-ky', title: 'Insurance in Mt Washington, KY', keywords: ['mt washington', 'mt washington ky', 'bullitt'] },
  { url: '/insurance/louisville-ky', title: 'Insurance in Louisville, KY', keywords: ['louisville', 'louisville ky', 'jefferson'] },
  { url: '/insurance/johnson-city-tn', title: 'Insurance in Johnson City, TN', keywords: ['johnson city', 'johnson city tn', 'washington county'] },
  { url: '/blog/louisville-homeowners-tips', title: 'Insurance Tips for Louisville Homeowners', keywords: ['louisville', 'homeowners', 'tips'] },
  { url: '/blog/homeowners-policy-flooding', title: "Why Your Homeowners Policy Won't Cover Flooding", keywords: ['homeowners', 'policy', 'flooding'] },
  { url: '/blog/renters-landlord-policy', title: "Renters Insurance: What Your Landlord's Policy Doesn't Cover", keywords: ['renters', 'landlord', 'policy'] },
  { url: '/blog/', title: 'Insurance Blog', keywords: ['blog', 'articles', 'tips'] },
  { url: '/blog/after-car-accident-kentucky', title: 'What to Do After a Car Accident in Kentucky', keywords: ['after', 'accident', 'kentucky'] },
  { url: '/blog/personal-auto-wont-cover-work-driving', title: 'Why Personal Auto Will Not Cover Work Driving', keywords: ['personal', 'auto', 'wont', 'cover', 'work', 'driving'] },
  { url: '/intake/', title: 'Get a Quote', keywords: ['quote', 'apply', 'start'] },
  { url: '/contact', title: 'Contact Us', keywords: ['contact', 'phone', 'email', 'call'] },
  { url: '/about/', title: 'About Us', keywords: ['about', 'agency'] },
  { url: '/about/claims', title: 'Claims Support', keywords: ['claims', 'claim', 'accident'] },
  { url: '/about/team', title: 'Our Insurance Team', keywords: ['team', 'staff', 'agents', 'people'] },
  { url: '/about/careers', title: 'Careers at The Way Agency', keywords: ['careers', 'jobs', 'job', 'hiring', 'employment'] },
  { url: '/about/careers/apply', title: 'Apply to Join Our Team', keywords: ['job application', 'careers apply'] },
  { url: '/privacy', title: 'Privacy Policy', keywords: ['privacy'] },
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
    // Stacked on the chrome batch: the pair is the CTA system's, filled at build (VIS-15).
    assert.match(actions.innerHTML, /<!--render:contact-pair-->/);
    const built = path.join(ROOT, 'build', '404.html');
    if (fs.existsSync(built)) {
      const b = new JSDOM(fs.readFileSync(built, 'utf8')).window.document.querySelector('.nf__actions');
      assert.equal(b.querySelectorAll('a[href="tel:+15024135335"]').length, 1);
      assert.equal(b.querySelectorAll('a[href="sms:+15024135335"]').length, 1);
      assert.equal(b.querySelectorAll('.contact-pair').length, 1);
    }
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

  test('no invented brand mark: the nav logo is the brand moment until DES-09 ships a standalone mark', () => {
    assert.doesNotMatch(PAGE, /nf__mark|skewX/);
    const main = d.querySelector('main');
    assert.equal(main.querySelectorAll('img').length, 0);
    for (const svg of main.querySelectorAll('svg')) assert.ok(svg.classList.contains('nf__arrow'), 'only the link arrows are drawn');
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

  test('a wrong letter case offers the page itself first (page URLs are case-sensitive)', () => {
    assert.equal(urls('/Personal/Auto')[0], '/personal/auto');
    assert.equal(urls('/PERSONAL/AUTO.html')[0], '/personal/auto');
    assert.equal(urls('/Personal/')[0], '/personal/');
    assert.equal(urls('/Contact')[0], '/contact');
    assert.equal(urls('/About/Claims/')[0], '/about/claims');
    assert.equal(urls('/about/team.php')[0], '/about/team', 'an old extension: the page itself, first');
    assert.equal(urls('/about/team.htm')[0], '/about/team');
  });

  test('the About pages, careers and legal pages are found by their usual guesses', () => {
    assert.equal(urls('/claims')[0], '/about/claims');
    assert.equal(urls('/team')[0], '/about/team');
    assert.equal(urls('/careers')[0], '/about/careers');
    assert.equal(urls('/careers/apply')[0], '/about/careers/apply');
    assert.ok(!urls('/careers/apply').includes('/intake/'), 'a careers URL never offers Get a Quote');
    assert.equal(urls('/privacy-policy')[0], '/privacy');
  });

  test('weak words ("policy", "apply") count only next to a word that matched', () => {
    assert.deepEqual(urls('/privacy-policy'), ['/privacy'], 'no blog post that only shares "policy"');
    assert.deepEqual(urls('/policy'), []);
    assert.deepEqual(urls('/apply'), [], 'a quote or a job: too ambiguous to guess');
    assert.deepEqual(urls('/policies'), [], 'plural too');
  });

  test('a keyword of several words counts only as the whole phrase', () => {
    const mw = urls('/mount-washington');
    assert.equal(mw[0], '/insurance/mt-washington-ky');
    assert.ok(!mw.includes('/insurance/johnson-city-tn'), '"washington county" (TN) does not answer Mount Washington');
    assert.equal(urls('/washington-county')[0], '/insurance/johnson-city-tn', 'the whole phrase still finds it');
  });

  test('everyday product words find the product page first', () => {
    assert.equal(urls('/homeowners')[0], '/personal/home');
    assert.equal(urls('/homeowners-insurance')[0], '/personal/home');
    assert.equal(urls('/car-insurance')[0], '/personal/auto');
    assert.equal(urls('/classic-car')[0], '/personal/classic-car');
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
    assert.equal(nf.rank('/auto/', list, 3)[0].url, '/auto', 'a variant of a real page is that page, first');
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

describe('the built /404-suggestions.json (real site data)', () => {
  // npm test builds build/ first (tests/helpers/build-for-tests.js; Y-97).
  const file = path.join(ROOT, 'build', '404-suggestions.json');
  const built = () => {
    assert.ok(fs.existsSync(file), 'npm test builds build/ first; run tests/helpers/build-for-tests.js or node scripts/build.js');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const real = (p) => nf.rank(p, built(), 3).map((m) => m.url);

  test('every suggestion is a safe same-site URL of a page the build wrote', () => {
    const list = built();
    assert.ok(list.length > 50);
    const missing = [];
    for (const s of list) {
      assert.ok(nf.safePath(s.url), s.url);
      assert.ok(typeof s.title === 'string' && s.title, s.url);
      const rel = s.url.endsWith('/') ? s.url + 'index.html' : s.url + '.html';
      if (!fs.existsSync(path.join(ROOT, 'build', rel))) missing.push(s.url);
    }
    assert.deepEqual(missing, []);
  });

  test('the About, careers, login and legal pages and the county hub are in it', () => {
    const have = new Set(built().map((s) => s.url));
    for (const u of ['/about/claims', '/about/team', '/about/locations', '/about/careers', '/about/careers/apply', '/login', '/privacy', '/terms', '/disclosures', '/insurance/daviess-county-ky']) {
      assert.ok(have.has(u), u);
    }
  });

  test('common wrong URLs get the right page first on the real data', () => {
    assert.equal(real('/Personal/Auto')[0], '/personal/auto');
    assert.equal(real('/personal/autoo')[0], '/personal/auto');
    assert.equal(real('/claims')[0], '/about/claims');
    assert.equal(real('/team')[0], '/about/team');
    assert.equal(real('/about/team.php')[0], '/about/team');
    assert.equal(real('/workers-comp')[0], '/commercial/workers-compensation');
    assert.equal(real('/careers/apply')[0], '/about/careers/apply');
    assert.equal(real('/privacy-policy')[0], '/privacy');
    assert.equal(real('/homeowners')[0], '/personal/home');
    assert.equal(real('/car-insurance')[0], '/personal/auto');
    assert.equal(real('/owensboro')[0], '/insurance/owensboro-ky');
    assert.equal(real('/daviess-county')[0], '/insurance/daviess-county-ky');
    assert.equal(real('/mount-washington')[0], '/insurance/mt-washington-ky');
    assert.equal(real('/business-insurance')[0], '/commercial/');
  });

  test('no off-market or unrelated guesses for those URLs', () => {
    assert.ok(!real('/mount-washington').some((u) => /-tn$|-in$/.test(u)), 'no TN or IN page for Mount Washington');
    assert.ok(!real('/careers/apply').includes('/intake/'));
    for (const u of real('/privacy-policy')) assert.match(u, /privacy/, 'only privacy pages for /privacy-policy');
    assert.deepEqual(real('/apply'), []);
    assert.deepEqual(real('/this-page-does-not-exist'), []);
  });
});

// Integration round (site review 2026-12-10): Owensboro and Mt. Washington lead the
// local suggestions, titles are sentence case, "Common pages", cards do not stretch.
describe('404: priority places first, sentence case, common pages (integration round)', () => {
  const file = path.join(ROOT, 'build', '404-suggestions.json');
  const built = () => JSON.parse(fs.readFileSync(file, 'utf8'));

  test('a page about another city never ranks ahead of a matching Owensboro or Mt. Washington page', () => {
    const list = [
      { url: '/blog/louisville-homeowners-tips', title: 'Insurance tips for Louisville homeowners', keywords: ['louisville', 'homeowners'], place: 'other' },
      { url: '/blog/mt-washington-home-insurance', title: 'Home insurance for Mt. Washington homeowners', keywords: ['washington', 'home', 'insurance'], place: 'priority' },
      { url: '/personal/home', title: 'Home insurance', keywords: ['home insurance', 'home'], aliases: ['homeowners'] },
    ];
    assert.deepEqual(nf.rank('/homeowners', list, 3).map((m) => m.url),
      ['/personal/home', '/blog/mt-washington-home-insurance', '/blog/louisville-homeowners-tips']);
    // Without the place tags the other city's post led the local slot (the defect).
    const untagged = list.map(({ place, ...x }) => x);
    assert.equal(nf.rank('/homeowners', untagged, 3)[1].url, '/blog/louisville-homeowners-tips');
  });

  test('on the real data, every local suggestion for a generic path puts the priority places first', () => {
    const list = built();
    const place = Object.fromEntries(list.map((s) => [s.url, s.place]));
    assert.equal(place['/insurance/owensboro-ky'], 'priority');
    assert.equal(place['/insurance/mt-washington-ky'], 'priority');
    assert.equal(place['/insurance/daviess-county-ky'], 'priority');
    assert.equal(place['/insurance/louisville-ky'], 'other');
    assert.equal(place['/blog/mt-washington-home-insurance'], 'priority');
    assert.equal(place['/blog/insurance-tips-louisville-homeowners'], 'other');
    for (const p of ['/homeowners', '/home-insurance', '/auto-insurance', '/flood', '/business-insurance', '/blog/homeowners-tips', '/blog/flood-insurance', '/medicare']) {
      const got = nf.rank(p, list, 3).map((m) => place[m.url]).filter(Boolean);
      const firstOther = got.indexOf('other');
      if (firstOther !== -1) assert.ok(!got.slice(firstOther).includes('priority'), `${p}: ${got}`);
    }
    const home = nf.rank('/homeowners', list, 3).map((m) => m.url);
    assert.ok(!home.includes('/blog/insurance-tips-louisville-homeowners') || home.some((u) => place[u] === 'priority'), home.join(' '));
  });

  test('suggestion titles are sentence case, with proper nouns and acronyms kept', () => {
    const t = Object.fromEntries(built().map((s) => [s.url, s.title]));
    assert.equal(t['/personal/auto'], 'Auto insurance');
    assert.equal(t['/personal/rv'], 'RV insurance');
    assert.equal(t['/insurance/mt-washington-ky'], 'Insurance in Mt. Washington, KY');
    assert.equal(t['/about/careers'], 'Careers at The Way Agency');
    assert.equal(t['/contact'], 'Contact us');
    assert.equal(t['/blog/after-car-accident-kentucky'], 'What to do after a car accident in Kentucky: A step-by-step guide');
    assert.equal(t['/blog/mt-washington-auto-insurance'], 'Auto insurance for Mt. Washington commuters: What Bullitt County drivers should know');
    assert.equal(t['/blog/professional-liability-who-needs-eo'], 'Professional liability insurance: Who needs E&O coverage?');
    for (const [url, title] of Object.entries(t)) {
      // After the first word (and after a colon or question mark), a capital is a proper noun or an acronym.
      const words = title.split(/\s+/).slice(1).filter((w, i, a) => !/[:?!]$/.test(i ? a[i - 1] : title.split(/\s+/)[0]));
      for (const raw of words) {
        const w = raw.replace(/[:?!,;]+$/, '').replace(/'s$/, '');
        if (!/^[A-Z]/.test(w)) continue;
        assert.ok(/^[A-Z&.\d-]{2,}|^(?:I|The|Way|Agency|Kentucky|Indiana|Tennessee|Ohio|River|Valley|Farm|Bureau|Medicare|Medicaid|Google|Mt\.|Mount|Washington|County|[A-Z][a-z]+(?:'s)?,?)$/.test(w), `${url}: "${w}" in "${title}"`);
      }
    }
  });

  test('"Common pages", and the link cards keep their own height', () => {
    assert.match(PAGE, /<h2 id="nf-routes-title" class="nf__routes-title">Common pages<\/h2>/);
    assert.doesNotMatch(PAGE, /[Pp]opular/);
    assert.match(PAGE, /\.nf__groups\{[^}]*align-items:start/);
    assert.match(PAGE, /Mt\. Washington &amp; Bullitt County/);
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
