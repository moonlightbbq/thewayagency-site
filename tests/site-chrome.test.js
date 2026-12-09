/**
 * Site chrome (site review 2026-12, batch "chrome"):
 * - UX-01 / BEN-08: call AND text in the desktop header (the utility bar).
 * - BEN-10: a route for existing clients (claims, policy changes, ID cards) in the
 *   header, the About menu and the footer, to pages that exist.
 * - UX-14: Contact in the menu; "Where We Serve", never "Locations" (no offices).
 * - A11Y-07: the footer licence / legal-entity line is legible.
 * - A11Y-05: one visible focus ring; no stylesheet suppresses the outline.
 * - The compliance pages repeat the components.css chrome block verbatim.
 *
 * Reads src/, the shared templates and the build/ that `npm test` makes first.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { renderNav, renderFooter } = require('../scripts/shared-templates');
const { injectNavUtility, NAV_UTILITY_HTML } = require('../scripts/builders/seo');

const OFFICE = { street: 'PO Box 187', city: 'Owensboro', state: 'KY', zip: '42302', phone: '(502) 413-5335', email: 'hello@thewayagency.com' };
const COMPLIANCE = ['privacy', 'terms', 'disclosures', 'privacy-notice', 'ai-disclosure', 'information-security'];

function htmlFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) out.push(p);
    }
  })(dir);
  return out;
}
const HANDMADE_WITH_NAV = htmlFiles(path.join(ROOT, 'src')).filter((f) => fs.readFileSync(f, 'utf8').includes('id="navLinks"'));
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const aboutMenu = (html) => {
  const at = html.indexOf('<a href="/about/" class="nav__link">About</a>');
  assert.ok(at > 0, 'About menu');
  const m = /<div class="nav__dropdown-menu"[^>]*>([\s\S]*?)<\/div>/.exec(html.slice(at));
  return m[1].split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
};
const companyColumn = (html) => {
  const at = html.indexOf('footer__heading">Company<');
  assert.ok(at > 0, 'Company column');
  return html.slice(at, html.indexOf('</div>', at));
};

describe('desktop header utility bar (UX-01, BEN-08, BEN-10)', () => {
  const page = (nav) => `<!DOCTYPE html><html><body>${nav}<main id="main"></main></body></html>`;

  test('the bar carries the client route, Contact and one call + text pair, the number once', () => {
    assert.deepEqual(hrefs(NAV_UTILITY_HTML), ['/about/claims', '/about/claims#policy-help', '/contact', 'tel:+15024135335', 'sms:+15024135335']);
    assert.equal(NAV_UTILITY_HTML.split('(502) 413-5335').length - 1, 1, 'the number shows once');
    assert.match(NAV_UTILITY_HTML, />File a claim</);
    assert.match(NAV_UTILITY_HTML, />Policy changes &amp; ID cards</);
    assert.match(NAV_UTILITY_HTML, /Text us<\/a>/);
    assert.doesNotMatch(NAV_UTILITY_HTML, /sms:[^"]*\?/, 'no prefilled text body');
  });

  test('injected once, as the first row of the site nav', () => {
    const out = injectNavUtility(page(renderNav()), '/x.html');
    assert.equal(out.split('class="nav__utility"').length - 1, 1);
    assert.ok(out.indexOf('class="nav__utility"') < out.indexOf('class="nav__inner"'));
    assert.ok(/<nav class="nav" id="nav">\s*<div class="nav__utility">/.test(out));
    assert.equal(injectNavUtility(out, '/x.html'), out, 'idempotent');
  });

  test('pages without the site menu are left alone; a menu outside the site nav fails the build', () => {
    const plain = '<html><body><h1>x</h1></body></html>';
    assert.equal(injectNavUtility(plain, '/p.html'), plain);
    assert.throws(() => injectNavUtility('<div class="nav__links" id="navLinks"></div>', '/bad.html'), /nav__utility: \/bad\.html/);
  });

  test('every built page with the site menu carries the bar once; its targets exist', () => {
    const files = htmlFiles(path.join(ROOT, 'build'));
    let n = 0;
    for (const f of files) {
      const html = fs.readFileSync(f, 'utf8');
      if (!html.includes('id="navLinks"')) continue;
      n++;
      assert.equal(html.split('class="nav__utility"').length - 1, 1, path.relative(ROOT, f));
    }
    assert.ok(n > 150, `${n} pages with the menu`);
    const claims = read('build/about/claims.html');
    assert.match(claims, /<section class="section" id="policy-help">/);
    assert.ok(fs.existsSync(path.join(ROOT, 'build/contact.html')));
  });

  test('components.css shows the bar from 969 px and grows --nav-height with it', () => {
    const css = read('src/css/components.css');
    assert.match(css, /\.nav__utility\{display:none\}/);
    assert.match(css, /@media\(min-width:969px\)\{\s*:root\{--nav-height:112px\}[\s\S]*?\.nav__utility\{display:block;flex:0 0 36px;/);
  });
});

describe('menu and footer labels (UX-14, BEN-10)', () => {
  const ABOUT = [
    '<a href="/about/" class="nav__dropdown-item">Who We Are</a>',
    '<a href="/about/team" class="nav__dropdown-item">Our Team</a>',
    '<a href="/about/locations" class="nav__dropdown-item">Where We Serve</a>',
    '<a href="/about/community" class="nav__dropdown-item">Community</a>',
    '<a href="/about/careers" class="nav__dropdown-item">Careers</a>',
    '<a href="/about/claims" class="nav__dropdown-item">Claims &amp; Policy Help</a>',
    '<a href="/contact" class="nav__dropdown-item">Contact</a>',
  ].join('\n');

  test('renderNav: the About menu has Where We Serve, Claims & Policy Help and Contact', () => {
    assert.equal(aboutMenu(renderNav()), ABOUT);
  });

  test('every hand-made page with the menu carries the same About menu', () => {
    assert.ok(HANDMADE_WITH_NAV.length >= 36, `${HANDMADE_WITH_NAV.length}`);
    for (const f of HANDMADE_WITH_NAV) assert.equal(aboutMenu(fs.readFileSync(f, 'utf8')), ABOUT, path.relative(ROOT, f));
  });

  test('the footer Company column links Where We Serve, Claims & Policy Help and Contact, everywhere', () => {
    const sources = [['renderFooter', renderFooter(OFFICE, null)],
      ...htmlFiles(path.join(ROOT, 'src')).map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]).filter(([, h]) => h.includes('footer__heading">Company<'))];
    assert.ok(sources.length >= 37);
    for (const [where, html] of sources) {
      const col = companyColumn(html);
      assert.match(col, /<a href="\/about\/locations">Where We Serve<\/a>/, where);
      assert.match(col, /<a href="\/about\/claims">Claims &amp; Policy Help<\/a>\s*<a href="\/contact">Contact<\/a>/, where);
    }
  });

  test('no link anywhere is labelled "Locations" (service-area business, no offices)', () => {
    assert.doesNotMatch(renderNav() + renderFooter(OFFICE, null), />Locations</);
    for (const f of htmlFiles(path.join(ROOT, 'src'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /<a [^>]*>Locations<\/a>/, path.relative(ROOT, f));
  });
});

// WCAG relative luminance and contrast for "#rrggbb" or an rgba() white over a background.
function lum([r, g, b]) {
  const c = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('footer licence line (A11Y-07)', () => {
  test('one class, no inline 11px / 30% styling, in the template and every hand-made footer', () => {
    const sources = [['renderFooter', renderFooter(OFFICE, null)],
      ...htmlFiles(path.join(ROOT, 'src')).map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]).filter(([, h]) => h.includes('<footer class="footer"'))];
    for (const [where, html] of sources) {
      assert.match(html, /<p class="footer__license">Licensed in [^<]+\. Way Associates, Inc dba The Way Agency\.<\/p>/, where);
      assert.doesNotMatch(html, /font-size:11px;color:rgba\(255,255,255,0\.3\)/, where);
    }
  });

  test('the CSS sets at least 12px and at least 4.5:1 on navy-dark', () => {
    const rule = /\.footer__license\{([^}]*)\}/.exec(read('src/css/components.css'))[1];
    const size = Number(/font-size:(\d+)px/.exec(rule)[1]);
    assert.ok(size >= 12, `${size}px`);
    const a = Number(/color:rgba\(255,255,255,([.\d]+)\)/.exec(rule)[1]);
    const navyDark = hex('#0F2240');
    const fg = navyDark.map((v) => Math.round(255 * a + v * (1 - a)));
    assert.ok(contrast(fg, navyDark) >= 4.5, `${contrast(fg, navyDark).toFixed(2)}:1`);
  });
});

describe('focus indicators (A11Y-05)', () => {
  const css = read('src/css/components.css');

  test('one navy ring (2px, offset 2px) at least 3:1 on white; white on the dark sections', () => {
    assert.match(css, /(^|\n):focus-visible\{outline:2px solid var\(--navy\);outline-offset:2px\}/);
    assert.ok(contrast(hex('#173358'), hex('#FFFFFF')) >= 3);
    const dark = /\n(\.hero \*:focus-visible[^{]*)\{outline-color:var\(--white\)\}/.exec(css);
    assert.ok(dark, 'dark-section override');
    for (const s of ['.hero', '.section--navy', '.cta-banner', '.footer', '.sticky-cta', '.nav__utility']) assert.ok(dark[1].includes(`${s} *:focus-visible`), s);
    // White against the lightest hero blue and against navy-dark.
    assert.ok(contrast(hex('#FFFFFF'), hex('#2680B5')) >= 3);
    assert.ok(contrast(hex('#FFFFFF'), hex('#0F2240')) >= 3);
    assert.doesNotMatch(read('src/css/base.css'), /outline:\s*2px solid var\(--cyan\)/, 'the old 2.2:1 cyan ring is gone');
  });

  test('no stylesheet, page or script suppresses the outline (portal and partner excepted, see follow-up)', () => {
    const files = [
      ...fs.readdirSync(path.join(ROOT, 'src/css')).map((f) => `src/css/${f}`),
      'src/js/app.js', 'src/intake.html',
      ...htmlFiles(path.join(ROOT, 'src/pages')).map((f) => path.relative(ROOT, f)),
    ];
    for (const rel of files) assert.doesNotMatch(read(rel), /outline\s*:\s*(none|0)\b/, rel);
  });

  test('the FAQ state icon is navy, not 2.2:1 cyan', () => {
    assert.match(css, /\.faq-item__icon\{[^}]*color:var\(--navy\)\}/);
  });

  test('the built stylesheet keeps the ring', () => {
    assert.match(read('build/src/css/components.css'), /:focus-visible\{outline:2px solid var\(--navy\);outline-offset:2px\}/);
    // The minifier deletes the space before ':' (scripts/builders/assets.js), so
    // `.hero :focus-visible` would ship as `.hero:focus-visible` and leave a navy
    // ring on the navy hero; the explicit '*' keeps the descendant combinator.
    const built = read('build/src/css/components.css');
    for (const s of ['.hero', '.section--navy', '.cta-banner', '.footer', '.sticky-cta', '.nav__utility']) {
      assert.ok(built.includes(`${s} *:focus-visible`), `built: ${s} *:focus-visible`);
    }
    assert.doesNotMatch(built, /\.hero:focus-visible/);
  });
});

describe('compliance pages repeat the chrome block (inline CSS, no components.css)', () => {
  const block = /\/\* chrome:start[\s\S]*?\/\* chrome:end \*\//.exec(read('src/css/components.css'));
  test('components.css has the block', () => assert.ok(block));
  for (const n of COMPLIANCE) {
    test(`${n}: same block, inside <head>`, () => {
      const html = read(`src/pages/${n}.html`);
      const at = html.indexOf(block[0]);
      assert.ok(at > 0, 'block copied verbatim');
      assert.ok(at < html.indexOf('</head>'));
    });
  }
});
