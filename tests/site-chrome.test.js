/**
 * Site chrome (site review 2026-12, batch "chrome"):
 * - UX-01 / BEN-08: call AND text in the desktop header (the utility bar).
 * - BEN-10: a route for existing clients (claims, policy changes, ID cards) in the
 *   header, the About menu and the footer, to pages that exist.
 * - UX-14: Contact in the menu; "Where We Serve", never "Locations" (no offices).
 * - A11Y-07: the footer licence / legal-entity line is legible.
 * - A11Y-05: one visible focus ring (--focus-ring: navy, white on every dark surface);
 *   no stylesheet suppresses the outline.
 * - The compliance pages load base.css and components.css, so they share the chrome block.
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
const { injectNavUtility, NAV_UTILITY_HTML, NAV_UTILITY_ROOT_CLASS } = require('../scripts/builders/seo');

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

  test('injected once, as the first row of the site nav; <html> is marked for the taller header', () => {
    const out = injectNavUtility(page(renderNav()), '/x.html');
    assert.equal(out.split('class="nav__utility"').length - 1, 1);
    assert.ok(out.indexOf('class="nav__utility"') < out.indexOf('class="nav__inner"'));
    assert.ok(/<nav class="nav" id="nav">\s*<div class="nav__utility">/.test(out));
    assert.equal(NAV_UTILITY_ROOT_CLASS, 'has-nav-utility');
    assert.ok(out.startsWith('<!DOCTYPE html><html class="has-nav-utility">'), out.slice(0, 60));
    assert.equal(injectNavUtility(out, '/x.html'), out, 'idempotent');
    // lang and an existing class are kept.
    const withClass = injectNavUtility(`<!DOCTYPE html><html lang="en" class="js"><body>${renderNav()}</body></html>`, '/y.html');
    assert.match(withClass, /^<!DOCTYPE html><html lang="en" class="js has-nav-utility">/);
  });

  test('pages without the site menu are left alone; a menu outside the site nav fails the build', () => {
    const plain = '<html><body><h1>x</h1></body></html>';
    assert.equal(injectNavUtility(plain, '/p.html'), plain);
    // The quote flow's header (a nav without #navLinks) gets no bar and no mark.
    const quoteFlow = '<html lang="en"><body><nav class="nav" id="nav"><div class="nav__inner"></div></nav></body></html>';
    assert.equal(injectNavUtility(quoteFlow, '/intake/index.html'), quoteFlow);
    assert.throws(() => injectNavUtility('<div class="nav__links" id="navLinks"></div>', '/bad.html'), /nav__utility: \/bad\.html/);
  });

  test('every built page with the site menu carries the bar once and the <html> mark; no other page has the mark', () => {
    const files = htmlFiles(path.join(ROOT, 'build'));
    let n = 0;
    for (const f of files) {
      const html = fs.readFileSync(f, 'utf8');
      const marked = /<html\b[^>]*\bclass="[^"]*\bhas-nav-utility\b/.test(html);
      if (!html.includes('id="navLinks"')) {
        assert.equal(marked, false, `${path.relative(ROOT, f)}: marked without the bar`);
        continue;
      }
      n++;
      assert.equal(html.split('class="nav__utility"').length - 1, 1, path.relative(ROOT, f));
      assert.ok(marked, `${path.relative(ROOT, f)}: <html> lacks has-nav-utility`);
    }
    assert.ok(n > 150, `${n} pages with the menu`);
    // The quote flow has the site header (components.css) but not the bar, so it keeps 76px.
    const intake = read('build/intake/index.html');
    assert.match(intake, /<nav class="nav"/);
    assert.match(intake, /css\/components\.css/);
    assert.doesNotMatch(intake, /has-nav-utility|class="nav__utility"/);
    const claims = read('build/about/claims.html');
    assert.match(claims, /<section class="section" id="policy-help">/);
    // E&O: the policy-change route says a change takes effect only once confirmed in
    // writing (the rule in ai-disclosure.html and terms.html), before the contact pair.
    const policyHelp = /<section class="section" id="policy-help">([\s\S]*?)<\/section>/.exec(claims)[1];
    const confirm = policyHelp.indexOf('A change is not in effect until we or your insurance company confirm it to you in writing.');
    assert.ok(confirm > policyHelp.indexOf('Policy changes:'), 'confirmation sentence after the policy-change bullet');
    assert.ok(confirm < policyHelp.indexOf('class="contact-pair"'), 'confirmation sentence before the contact pair');
    assert.match(read('build/ai-disclosure.html'), /confirms, or guarantees insurance coverage unless confirmed in writing by the insurance carrier or The Way Agency/, 'the source rule is still on the site');
    assert.ok(fs.existsSync(path.join(ROOT, 'build/contact.html')));
  });

  test('components.css shows the bar from 969 px; --nav-height grows only on pages marked with the bar', () => {
    const css = read('src/css/components.css');
    assert.match(css, /\.nav__utility\{display:none\}/);
    assert.match(css, /@media\(min-width:969px\)\{\s*html\.has-nav-utility\{--nav-height:112px\}\s*\.has-nav-utility \.nav\{display:flex;flex-direction:column\}\s*\.has-nav-utility \.nav__inner\{[^}]*\}[\s\S]*?\.nav__utility\{display:block;flex:0 0 36px;/);
    // Every --nav-height other than base.css's 76px is scoped to the mark (the /intake/ regression).
    for (const m of css.matchAll(/([^{}]*)\{[^{}]*--nav-height:\s*\d+px/g)) assert.equal(m[1].trim(), 'html.has-nav-utility', m[0]);
    for (const rule of ['.nav{display:flex', '.nav__inner{width:100%']) assert.ok(!css.includes(`\n  ${rule}`), `unscoped ${rule}`);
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
  // The containers the chrome block turns white (components.css; the compliance pages load it).
  const DARK_LIST = ['.hero', '.section--navy', '.cta-banner', '.footer', '.nav__utility'];

  test('the sticky bar turns its ring white only where leadgen.css paints it navy (an unstyled bar keeps the navy ring)', () => {
    assert.ok(!darkRule().includes('.sticky-cta'), 'the shared rule would make the ring white on an unstyled bar');
    const rule = /\n\.sticky-cta \{([^}]*)\}/.exec(read('src/css/leadgen.css'));
    assert.ok(rule, 'the .sticky-cta rule in leadgen.css');
    assert.match(rule[1], /background:\s*var\(--navy\)/);
    assert.match(rule[1], /--focus-ring:\s*var\(--white\)/);
  });
  const darkRule = () => {
    const m = /\n((?:\.[\w-]+,)*\.[\w-]+)\{--focus-ring:var\(--white\)\}/.exec(css);
    assert.ok(m, 'the dark-surface --focus-ring rule');
    return m[1].split(',');
  };

  test('one ring (2px, offset 2px) in --focus-ring: navy by default, at least 3:1 on white; white on the dark surfaces', () => {
    assert.match(css, /(^|\n):focus-visible\{outline:2px solid var\(--focus-ring,var\(--navy\)\);outline-offset:2px\}/);
    assert.ok(contrast(hex('#173358'), hex('#FFFFFF')) >= 3);
    assert.deepEqual(darkRule(), DARK_LIST);
    // White against the lightest hero blue and against navy-dark.
    assert.ok(contrast(hex('#FFFFFF'), hex('#2680B5')) >= 3);
    assert.ok(contrast(hex('#FFFFFF'), hex('#0F2240')) >= 3);
    assert.doesNotMatch(read('src/css/base.css'), /outline:\s*2px solid var\(--cyan\)/, 'the old 2.2:1 cyan ring is gone');
    // No rule recolours the ring some other way: every override goes through --focus-ring.
    for (const m of css.matchAll(/[^{}]*:focus-visible[^{}]*\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /outline-color/, m[0]);
  });

  // Every rule in the site's CSS that paints a navy background must turn the ring white
  // for what sits inside it (set --focus-ring, or be in the chrome list), or say here why
  // it needs nothing. A new dark container then fails this test instead of shipping a
  // navy ring on navy (round-1 review: the /intake/ help float and the chat header).
  const DARK_BG = /background(?:-color|-image)?\s*:[^;}]*(?:var\(--navy(?:-dark)?\)|var\(--blue-dark\)|#173358|#0f2240|#1a4a7a)/i;
  const EXEMPT = {
    '.hero__bg': 'decorative layer inside .hero, which sets the ring; nothing focusable inside',
    '.rc-btn--navy': 'the button is the control; its ring sits on the light section around it (producer recruiting page)',
    '.lob-card--personal': 'the card is the link; its ring sits on the light section around it',
    '.lob-card--commercial': 'the card is the link; its ring sits on the light section around it',
    '.blog-filter__pill--active': 'the pill is the button; its ring sits on the light page',
    '.blog-feature--lead': 'the card is the link; its ring sits on the light page around it',
    '.loc-state-badge': 'a label; nothing focusable inside',
    '.agent-card__avatar-initials': 'initials; nothing focusable inside',
    '.producer-card__avatar-initials': 'initials; nothing focusable inside',
    '.ff-hero': 'inside <main>, which sets --focus-ring to cyan on this dark page',
    '.bd-btn': 'the birthday page loads no components.css and sets its own gold ring',
    '.bd-cta': 'the birthday page loads no components.css; .bd-cta a and .bd-btn have its gold ring',
    // The visual system (DES-06): one navy surface recipe for these; nothing focusable sits inside them.
    // A div card's links sit in .lob-card__content, which sets the white ring (integration review round 2).
    '.lob-card': 'the card is the link (its ring sits on the light section around it), or its links sit in .lob-card__content, which sets the ring',
    '.step__number': 'a step number; nothing focusable inside',
    '.icon-disc': 'a decorative icon disc; nothing focusable inside',
    '.job-benefit__icon': 'a decorative icon; nothing focusable inside',
    '.team-badge-principal': 'a role label; nothing focusable inside',
    // The floating layer (DES-15, A11Y-09).
    '.twa-cb-teaser': 'the teaser is the button; its own :focus-visible rule in app.js draws a white ring with a blue halo',
    // /intake/ (A11Y-02, A11Y-04): navy marks a picked state on a control that sits on the light form.
    '.product-check': 'the check badge inside a picked tile; decorative, nothing focusable inside',
    '.toggle-btn.active': 'the button is the control; its ring sits on the light form around it',
    '.bundle-pill.added': 'the pill is the button; its ring sits on the light form around it',
  };
  const STATE = /:(hover|active|focus|focus-visible|focus-within|checked)\b|::?(before|after)\b/;
  function cssSources() {
    const out = [];
    // Stylesheets only: src/css/fonts/ holds the self-hosted font files (SEO-11).
    for (const f of fs.readdirSync(path.join(ROOT, 'src/css')).filter((x) => x.endsWith('.css'))) out.push([`src/css/${f}`, read(`src/css/${f}`)]);
    const htmls = [...htmlFiles(path.join(ROOT, 'src'))];
    for (const f of htmls) {
      const styles = [...fs.readFileSync(f, 'utf8').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
      if (styles) out.push([path.relative(ROOT, f), styles]);
    }
    // The chat widget's CSS is a list of strings in app.js.
    out.push(['src/js/app.js', [...read('src/js/app.js').matchAll(/'([^'\n]*\{[^'\n]*\}[^'\n]*)'/g)].map((m) => m[1]).join('\n')]);
    return out;
  }

  test('every dark-background rule sets a light ring for its content or is a listed exemption', () => {
    const misses = [];
    let checked = 0;
    const rules = (text) => [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map((m) => ({ sels: m[1].split(',').map((x) => x.trim()).filter(Boolean), body: m[2] }));
    for (const [where, text] of cssSources()) {
      const all = rules(text);
      // Selectors that set --focus-ring in any rule of the same source (e.g. `.skip-link`
      // in the chrome block, apart from the rule that paints it).
      const setsRing = new Set(all.filter((r) => /--focus-ring\s*:/.test(r.body)).flatMap((r) => r.sels));
      for (const r of all) {
        if (!DARK_BG.test(r.body)) continue;
        for (const sel of r.sels) {
          if (STATE.test(sel)) continue; // a state of the focused element itself: its ring sits outside it
          checked++;
          if (setsRing.has(sel) || DARK_LIST.includes(sel) || EXEMPT[sel]) continue;
          // `.blog-content .stat-highlight` and the like: the last compound names the surface.
          const last = sel.split(/\s+/).pop();
          if (EXEMPT[last]) continue;
          misses.push(`${where}: ${sel}`);
        }
      }
    }
    // About 25 since the compliance pages load components.css instead of carrying inline copies.
    assert.ok(checked > 20, `${checked} dark rules checked`);
    assert.deepEqual(misses, [], 'dark surfaces without a light focus ring');
  });

  test('links inside a navy LOB card get the white ring; a card that is the link keeps the navy one (integration review round 2)', () => {
    // The home Life & Health card is a div with two outline-white links on the navy gradient.
    assert.match(css, /\n\.lob-card__content\{[^}]*--focus-ring:var\(--white\)\}/);
    assert.ok(!/\n\.lob-card\{[^}]*--focus-ring/.test(css), 'the card itself must not turn the ring white: an <a class="lob-card"> ring sits on the light section');
    const home = read('build/index.html');
    assert.ok((home.match(/class="lob-card lob-card--/g) || []).length >= 3, 'the home LOB cards');
    // Every focusable inside a div card is inside its .lob-card__content.
    const life = /<div class="lob-card lob-card--life">\s*<div class="lob-card__content">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/.exec(home);
    assert.ok(life, 'the Life & Health card with its content wrapper');
    assert.equal((life[1].match(/<a\b/g) || []).length, 2, 'Explore Life and Explore Health inside the content wrapper');
    assert.match(read('build/src/css/components.css'), /\.lob-card__content\{[^}]*--focus-ring:var\(--white\)\}/, 'built: the card-content ring');
  });

  test('the surfaces the round-1 review found: /intake/ help float, chat header, partner header, blog boxes', () => {
    assert.match(read('src/intake.html'), /\.intake-help-float \{[^}]*background: var\(--navy\);[^}]*--focus-ring: #fff;/);
    assert.match(read('src/js/app.js'), /'\.twa-cb-header\{background:linear-gradient\(135deg,#173358,#1a4a7a\);color:#fff;--focus-ring:#fff;/);
    // The bubble and the skip link float over light and dark surfaces: white ring, inset.
    assert.match(read('src/js/app.js'), /'\.twa-cb-bubble\{[^']*background:#173358;color:#fff;--focus-ring:#fff;/);
    assert.match(read('src/js/app.js'), /'\.twa-cb-bubble:focus-visible\{outline-offset:-6px\}'/);
    assert.match(css, /\n\.skip-link\{--focus-ring:var\(--white\)\}\n\.skip-link:focus-visible\{outline-offset:-6px\}/);
    assert.match(read('src/partner.html'), /\.portal-header \{[^}]*--focus-ring: #fff;/);
    assert.match(read('src/css/blog.css'), /\.blog-content \.stat-highlight\{[^}]*--focus-ring:var\(--white\)\}/);
    // The generated posts' mid-post quote box is a light box since the blog batch (VIS-17):
    // white with a navy rule, so the shared navy ring shows on it; no inline navy box is left.
    assert.match(read('src/css/blog.css'), /\.blog-inline-cta\{[^}]*background:var\(--white\)/);
    assert.doesNotMatch(read('scripts/generate-blog.js'), /<div style="background:linear-gradient\(135deg,var\(--navy-dark\),var\(--navy\)\)/);
    // The dark giveaway pages recolour the ring through the same variable.
    assert.match(read('src/pages/forrest-frank-2026.html'), /\n\s*main\{ --focus-ring:var\(--ff-cyan\); \}/);
    assert.match(read('src/pages/snowball-2026.html'), /\n\s*main\{ --focus-ring:var\(--sb-gold\); \}/);
  });

  test('no stylesheet, page or script suppresses the outline', () => {
    const files = [
      ...fs.readdirSync(path.join(ROOT, 'src/css')).filter((f) => f.endsWith('.css')).map((f) => `src/css/${f}`),
      'src/js/app.js', 'src/intake.html', 'src/partner.html', 'src/portal.html',
      ...htmlFiles(path.join(ROOT, 'src/pages')).map((f) => path.relative(ROOT, f)),
    ];
    for (const rel of files) assert.doesNotMatch(read(rel), /outline\s*:\s*(none|0)\b/, rel);
  });

  test('the portal (no components.css) carries the same ring, white on its dark header', () => {
    const html = read('src/portal.html');
    assert.ok(!html.includes('/src/css/components.css'), 'portal still loads no components.css: if it does, drop this inline ring');
    assert.match(html, /:focus-visible\{outline:2px solid var\(--focus-ring,#173358\);outline-offset:2px\}/);
    assert.match(html, /\.site-header,\.skip-link\{--focus-ring:#fff\}/);
    assert.match(html, /\.skip-link:focus-visible\{outline-offset:-6px\}/, 'the skip link ring sits inside it, as in components.css');
  });

  test('partner.html loads components.css, so its fields get the shared ring', () => {
    assert.ok(read('src/partner.html').includes('/src/css/components.css'));
  });

  test('the FAQ state icon is navy, not 2.2:1 cyan', () => {
    assert.match(css, /\.faq-item__icon\{[^}]*color:var\(--navy\)\}/);
  });

  test('the built stylesheet keeps the ring and the dark-surface rule', () => {
    const built = read('build/src/css/components.css');
    assert.match(built, /:focus-visible\{outline:2px solid var\(--focus-ring,var\(--navy\)\);outline-offset:2px\}/);
    assert.ok(built.includes(`${DARK_LIST.join(',')}{--focus-ring:var(--white)}`), 'built: dark-surface rule');
    assert.match(built, /html\.has-nav-utility\{--nav-height:112px\}/);
  });
});

describe('compliance pages load the shared sheets (the chrome block lives in components.css only)', () => {
  test('components.css has the block', () => assert.ok(/\/\* chrome:start[\s\S]*?\/\* chrome:end \*\//.test(read('src/css/components.css'))));
  for (const n of COMPLIANCE) {
    test(`${n}: links base.css and components.css in <head>, no inline copy of the block`, () => {
      const html = read(`src/pages/${n}.html`);
      const head = html.slice(0, html.indexOf('</head>'));
      assert.match(head, /<link rel="stylesheet" href="\/src\/css\/base\.css">/);
      assert.match(head, /<link rel="stylesheet" href="\/src\/css\/components\.css">/);
      assert.doesNotMatch(html, /chrome:start/, 'no inline copy left to drift');
    });
  }
});
