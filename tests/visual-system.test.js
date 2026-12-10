/**
 * The visual system (site review 2026-12, batch "visual"): tokens, type, grid,
 * cards, motion and links. Each block names the finding it guards.
 *
 *   DES-05, VIS-11, A11Y-14  type: weight 400 body, 3 loaded weights, 13px floor,
 *                            one body grey at 4.5:1 or better, one heading scale;
 *                            built pages: no inline paragraph copy under 16px, nothing
 *                            under 13px in <main> or a page <style> block
 *   DES-06                   one neutral family; gold, linen and stone retired; AA error
 *                            red; solid icon discs
 *   DES-10, VIS-10 (legal)   the six compliance pages load the shared stylesheets
 *   DES-10, VIS-10           one left edge: hero, breadcrumb, nav and reading column
 *                            share the container and its gutter
 *   DES-07, VIS-08           hub and carrier card grids break out of the reading column
 *   VIS-09                   one column only up to 600px; orphans centred or closed out
 *   VIS-19                   two radii plus full, one card hover, no inline JS hover
 *   A11Y-11                  line cards: no light gradient behind copy (flat navy)
 *   A11Y-12                  links in running text are underlined
 *   VIS-13, A11Y-06          carrier strip: read once, pause control, still without JS
 *                            or under reduced motion; breadcrumb above it
 *
 * Source checks run on src/ and scripts/; built-page checks read build/, which
 * `npm test` builds first (tests/helpers/build-for-tests.js).
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SHARED_CSS = ['src/css/base.css', 'src/css/components.css', 'src/css/leadgen.css', 'src/css/blog.css'];
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const built = (rel) => {
  for (const c of [rel, `${rel}.html`, path.join(rel, 'index.html')]) {
    const f = path.join(BUILD, c);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return fs.readFileSync(f, 'utf8');
  }
  throw new Error(`build/${rel} is missing (npm test builds build/ first)`);
};
const dom = (html) => new JSDOM(html).window.document;

// The pages that load the shared stylesheets and are ours to restyle. The giveaway
// pages, the birthday game, intake, partner and portal carry their own designs;
// 404.html belongs to another batch.
const MARKETING_PAGES = (() => {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith('.html')) out.push(rel);
    }
  };
  walk('src/pages');
  const own = /(404|boogi-bliss-advent-2026|forrest-frank-2026|snowball-2026|happy-birthday)\.html$/;
  return out.filter((p) => !own.test(p));
})();

function luminance(hex) {
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(1).slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const token = (name) => {
  const m = read('src/css/base.css').match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `--${name} is not defined in base.css`);
  return m[1].trim();
};

describe('type (DES-05, VIS-11, A11Y-14)', () => {
  test('body text is weight 400 in the one body colour, at 16px or more', () => {
    const body = noComments(read('src/css/base.css')).match(/\nbody\{([^}]*)\}/)[1];
    assert.match(body, /font-weight:400/);
    assert.match(body, /color:var\(--text\)/);
    assert.match(body, /font-size:var\(--text-body\)/);
    assert.match(token('text-body'), /^clamp\(1rem,/, 'the body size never goes below 16px');
  });

  test('no Light (300) text in the shared stylesheets, and no text under 13px', () => {
    for (const f of SHARED_CSS) {
      const css = noComments(read(f));
      assert.doesNotMatch(css, /font-weight:\s*300\b/, `${f} still sets weight 300`);
      assert.doesNotMatch(css, /font-weight:\s*700\b/, `${f} asks for 700, which is not loaded`);
      assert.doesNotMatch(css, /font-size:\s*(?:[0-9]|1[0-2])px/, `${f} sets text under 13px`);
    }
    assert.equal(token('text-xs'), '0.8125rem', 'the smallest text token is 13px');
  });

  test('the running-text greys pass AA on white and on the light band', () => {
    for (const [name, min] of [['text', 7], ['text-muted', 4.5]]) {
      const hex = token(name);
      for (const bg of ['#FFFFFF', token('light-bg')]) {
        assert.ok(ratio(hex, bg) >= min, `--${name} ${hex} on ${bg} is ${ratio(hex, bg).toFixed(2)}:1, under ${min}:1`);
      }
    }
    // The old names land on the one family.
    for (const [old, now] of [['slate', 'var(--text)'], ['gray', 'var(--text-muted)'], ['stone', 'var(--text-muted)'], ['linen', 'var(--light-bg)']]) {
      assert.equal(token(old), now, `--${old} should alias ${now}`);
    }
  });

  test('one heading scale: every H1 uses --text-h1, the home hero the display size, posts the article size', () => {
    const base = noComments(read('src/css/base.css'));
    const comp = noComments(read('src/css/components.css'));
    assert.match(base, /\nh1\{font-size:var\(--text-h1\)/);
    assert.match(base, /\nh2\{font-size:var\(--text-h2\)/);
    assert.match(base, /\nh3\{font-size:var\(--text-h3\)/);
    assert.match(base, /text-wrap:balance/);
    assert.match(comp, /\.hero__title\{[^}]*font-size:var\(--text-h1\)/);
    assert.match(comp, /\.hero--home \.hero__title\{font-size:var\(--text-display\)\}/);
    assert.match(comp, /\.hero--article \.hero__title\{font-size:var\(--text-h1-article\)/);
    // No template sizes its hero title on its own any more.
    assert.doesNotMatch(comp, /\.hero--compact \.hero__title\{[^}]*font-size/);
    assert.match(read('src/pages/index.html'), /<section class="hero hero--home">/);
    // Blog posts take the article hero from the shared renderer (DES-04, VIS-02).
    assert.match(read('scripts/generate-blog.js'), /renderHero\(\{ family: 'article'/);
  });

  test('marketing pages load three Montserrat weights (400, 500, 600), never Light', () => {
    const want = 'family=Montserrat:wght@400;500;600&';
    for (const f of ['scripts/builders/pages.js', 'scripts/generate-blog.js', ...MARKETING_PAGES]) {
      const src = read(f);
      const fonts = src.match(/family=Montserrat:wght@[^"&]*&/g) || [];
      for (const u of fonts) assert.equal(u, want, `${f} loads ${u}`);
    }
  });

  test('404, giveaway, intake, portal and partner pages load 400/500/600 only and set no weight outside it (integration round)', () => {
    const want = 'family=Montserrat:wght@400;500;600&';
    for (const f of ['src/pages/404.html', 'src/pages/boogi-bliss-advent-2026.html', 'src/pages/forrest-frank-2026.html', 'src/pages/snowball-2026.html',
      'src/intake.html', 'src/portal.html', 'src/partner.html']) {
      const src = read(f);
      const fonts = src.match(/family=Montserrat:wght@[^"&]*&/g) || [];
      assert.ok(fonts.length >= 1, `${f} loads no Montserrat`);
      for (const u of fonts) assert.equal(u, want, `${f} loads ${u}`);
      // Script text is left alone (console styling); markup and CSS ask only for loaded weights.
      const markup = src.replace(/<script\b[\s\S]*?<\/script>/g, '');
      assert.doesNotMatch(markup, /font-weight:\s*(?:[1-37-9]00|bold|lighter|bolder)\b/, `${f} asks for a weight it does not load`);
    }
    const comp = noComments(read('src/css/components.css'));
    assert.doesNotMatch(comp, /font-weight:\s*(?:[1-37-9]00|bold)\b/, 'components.css asks for a weight no page loads');
  });

  test('section eyebrows pass AA as 13px text on white and on the light band (cyan is 2.2:1 there)', () => {
    const comp = noComments(read('src/css/components.css'));
    const name = comp.match(/(?:^|[}\s])\.section-header__eyebrow\{[^}]*color:var\(--([a-z-]+)\)/)[1];
    const hex = token(name);
    for (const bg of ['#FFFFFF', token('light-bg')]) {
      assert.ok(ratio(hex, bg) >= 4.5, `eyebrow --${name} ${hex} on ${bg} is ${ratio(hex, bg).toFixed(2)}:1`);
    }
    assert.match(comp, /\.section--navy \.section-header__eyebrow\{color:var\(--cyan\)\}/, 'a navy section keeps the cyan eyebrow');
  });

  test('section eyebrows keep the eyebrow style: no generic .section-header p rule outranks .section-header__eyebrow', () => {
    const comp = noComments(read('src/css/components.css'));
    assert.match(comp, /\.section-header__eyebrow\{[^}]*font-size:var\(--text-xs\)[^}]*text-transform:uppercase/);
    // A rule ".section-header p" (0,1,1) beats ".section-header__eyebrow" (0,1,0) and turned every eyebrow into body text.
    for (const m of comp.matchAll(/([^{}]+)\{[^}]*\}/g)) {
      for (const sel of m[1].split(',').map((x) => x.trim())) {
        if (/\.section-header\s+p\b/.test(sel)) assert.match(sel, /:not\(\.section-header__eyebrow\)/, `"${sel}" overrides the eyebrow`);
      }
    }
  });

  test('the shared focus ring reaches the carrier strip toggle (no rule removes or recolours it)', () => {
    const comp = noComments(read('src/css/components.css'));
    assert.match(comp, /(^|\n):focus-visible\{outline:2px solid var\(--focus-ring,var\(--navy\)\);outline-offset:2px\}/);
    for (const m of comp.matchAll(/([^{}]*carriers__toggle[^{}]*)\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[2], /outline\s*:\s*(?:none|0)\b|outline-color|--focus-ring/, `${m[1]} changes the ring`);
    }
    // The strip sits on white (.carriers), outside any dark surface, so the ring is the default navy.
    assert.match(comp, /\.carriers\{[^}]*background:var\(--white\)/);
  });

  test('marketing pages set no Light (300) weight inline', () => {
    for (const f of MARKETING_PAGES) {
      assert.doesNotMatch(read(f), /font-weight:\s*300\b/, `${f} sets weight 300 inline`);
    }
  });

  // Built pages: what a template or hand page sets inline, which the shared-CSS checks
  // above cannot see. /intake/ belongs to the intake batch (A11Y-04) and is checked there.
  const BUILT_PAGES = (() => {
    const out = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.html')) out.push(path.relative(BUILD, p));
      }
    };
    if (fs.existsSync(BUILD)) walk(BUILD);
    const own = /(^|\/)(404|boogi-bliss-advent-2026|forrest-frank-2026|snowball-2026|happy-birthday|portal|partner)\.html$|^(intake|partner|portal|admin)\//;
    return out.filter((p) => !own.test(p.split(path.sep).join('/')));
  })();
  const SIZE_PX = { 'var(--text-xs)': 13, 'var(--text-sm)': 14, 'var(--text-base)': 16 };
  const px = (v) => {
    v = v.trim();
    if (v in SIZE_PX) return SIZE_PX[v];
    let m = /^([\d.]+)px$/.exec(v);
    if (m) return Number(m[1]);
    m = /^([\d.]+)r?em$/.exec(v);
    return m ? Number(m[1]) * 16 : null; // clamp() and other tokens are 16px or more
  };
  const mainOf = (html) => { const a = html.indexOf('<main'); const b = html.indexOf('</main>'); return a >= 0 && b > a ? html.slice(a, b) : ''; };
  const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, ' ').trim();

  test('built pages: a paragraph in <main> set inline under 16px is a short label, never copy', () => {
    assert.ok(BUILT_PAGES.length > 150, `only ${BUILT_PAGES.length} built pages`);
    const bad = [];
    for (const rel of BUILT_PAGES) {
      for (const m of mainOf(fs.readFileSync(path.join(BUILD, rel), 'utf8')).matchAll(/<p\b[^>]*\bstyle="([^"]*)"[^>]*>([\s\S]*?)<\/p>/g)) {
        const fz = /(?:^|;)\s*font-size:\s*([^;]+)/.exec(m[1]);
        const size = fz && px(fz[1]);
        const t = text(m[2]);
        if (size !== null && size < 16 && t.length > 60) bad.push(`${rel}: ${size}px "${t.slice(0, 60)}"`);
      }
    }
    assert.deepEqual(bad, [], 'paragraph copy is 16px or more; 13-14px is for labels and meta only');
  });

  test('built pages: nothing in <main> or in a page <style> block is set under 13px', () => {
    const bad = [];
    for (const rel of BUILT_PAGES) {
      const html = fs.readFileSync(path.join(BUILD, rel), 'utf8');
      const head = html.slice(0, html.indexOf('</head>'));
      const css = [...head.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
      const inline = [...mainOf(html).matchAll(/\bstyle="([^"]*)"/g)].map((m) => m[1]).join(';');
      for (const m of `${css};${inline}`.matchAll(/font-size:\s*([^;}"!]+)/g)) {
        const size = px(m[1]);
        if (size !== null && size < 13) bad.push(`${rel}: font-size:${m[1].trim()}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});

describe('the compliance pages use the shared system (DES-10, VIS-10, A11Y-14)', () => {
  const COMPLIANCE = ['privacy', 'terms', 'disclosures', 'privacy-notice', 'ai-disclosure', 'information-security'];
  test('each loads base.css and components.css and carries no inline copy of the design system', () => {
    for (const n of COMPLIANCE) {
      const html = read(`src/pages/${n}.html`);
      const head = html.slice(0, html.indexOf('</head>'));
      assert.match(head, /<link rel="stylesheet" href="\/src\/css\/base\.css">\s*<link rel="stylesheet" href="\/src\/css\/components\.css">/, n);
      assert.doesNotMatch(head, /:root\s*\{|\.hero__content\s*\{|\.grid--3\s*\{/, `${n}: an inline design-system copy is back`);
      assert.match(html, /<body class="page-legal">/, `${n}: body.page-legal maps the archived narrow column onto the reading column`);
    }
  });
  test('on those pages the archived narrow column is the reading column on the container edge', () => {
    const base = noComments(read('src/css/base.css'));
    assert.match(base, /\.page-legal main \.container--narrow\{max-width:var\(--max-width\)\}/);
    assert.match(base, /\.page-legal main \.container--narrow>:not\(\.grid,\.breakout\)\{max-width:var\(--measure\)\}/);
    // The <main> markup itself is the archived legal text and does not change (legal-archive/),
    // compared without the page hero as scripts/snapshot-legal-pages.js does (the hero moved
    // inside <main> for A11Y-08 after 2026.11 was archived).
    const { extractMain } = require('../scripts/snapshot-legal-pages');
    for (const n of ['terms', 'privacy']) assert.equal(extractMain(read(`legal-archive/2026.11/${n}.html`)), extractMain(read(`src/pages/${n}.html`)), n);
  });
});

describe('palette (DES-06)', () => {
  test('error text is AA on white and on the light band, at 14px or more', () => {
    for (const bg of ['#FFFFFF', token('light-bg')]) assert.ok(ratio(token('error'), bg) >= 4.5, `--error on ${bg}`);
    const comp = noComments(read('src/css/components.css'));
    assert.match(comp, /p\.field-error\{[^}]*font-size:var\(--text-sm\)[^}]*color:var\(--error\)/);
    assert.match(comp, /\.form-privacy\{font-size:var\(--text-sm\)/);
    assert.doesNotMatch(read('src/js/app.js'), /class="field-error"[^>]*style=/, 'field errors take their size from components.css');
  });

  test('icon discs are solid navy: no blue-to-cyan gradient left in a hand page', () => {
    for (const f of MARKETING_PAGES) assert.doesNotMatch(read(f), /linear-gradient\(135deg,var\(--blue\),var\(--cyan\)\)/, f);
    assert.match(noComments(read('src/css/components.css')), /\.icon-disc\{[^}]*background:var\(--navy\)/);
  });

  test('gold is retired: no gold token, no gold on the team page', () => {
    assert.doesNotMatch(read('src/css/base.css'), /--gold\b/);
    assert.doesNotMatch(read('src/pages/about/team.html'), /var\(--gold\)|#b8860b/i);
  });

  test('the home page alternates white and the one cool band (no warm linen)', () => {
    assert.doesNotMatch(read('src/pages/index.html'), /section--linen|var\(--linen\)|var\(--stone\)/);
  });

  test('step discs, job icons and the nav hover are solid; the line cards share one recipe', () => {
    const comp = noComments(read('src/css/components.css'));
    assert.doesNotMatch(comp, /\.step__number\{[^}]*gradient/);
    assert.doesNotMatch(comp, /\.job-benefit__icon\{[^}]*gradient/);
    assert.doesNotMatch(comp, /\.nav__dropdown-item:hover\{[^}]*gradient/);
    assert.doesNotMatch(comp, /\.lob-card--(personal|commercial|life)\{[^}]*background/);
  });
});

describe('the life card copy never sits on a light gradient (A11Y-11)', () => {
  test('one dark recipe for every line card, 92% white copy, no green fade behind text', () => {
    const comp = noComments(read('src/css/components.css'));
    const card = comp.match(/\.lob-card\{([^}]*)\}/)[1];
    // Flat navy since the direction batch (DES-04): no gradient at all behind the copy.
    assert.match(card, /background:var\(--navy-dark\)/);
    assert.doesNotMatch(card, /gradient/);
    assert.match(comp, /\.lob-card__text\{color:rgba\(255,255,255,\.92\)/);
    // Each line only sets its accent bar colour; the background is the shared dark recipe.
    for (const line of ['personal', 'commercial', 'life']) {
      const own = [...comp.matchAll(new RegExp(`\\.lob-card--${line}\\{([^}]*)\\}`, 'g'))].map((m) => m[1]);
      assert.ok(own.length > 0, `no .lob-card--${line} rule`);
      for (const body of own) assert.match(body, /^--lob-accent:var\(--[a-z-]+\)$/, `.lob-card--${line} sets more than its accent: ${body}`);
    }
    assert.match(comp, /\.lob-card::before\{[^}]*height:4px[^}]*background:var\(--lob-accent/);
  });
});

describe('one left edge (DES-10, VIS-10)', () => {
  const comp = noComments(read('src/css/components.css'));
  test('the hero copy fills the container instead of shrinking to its text', () => {
    assert.match(comp, /\.hero__content\{[^}]*width:100%;max-width:var\(--max-width\);margin:0 auto;padding:var\(--space-3xl\) var\(--gutter\)/);
  });
  test('nav, hero, breadcrumb, trust bar, footer and the container share one gutter', () => {
    assert.match(noComments(read('src/css/base.css')), /\.container\{[^}]*padding:0 var\(--gutter\)\}/);
    for (const sel of ['.nav__inner', '.breadcrumb', '.trust-bar__inner', '.footer__grid']) {
      const rule = comp.match(new RegExp(`\\${sel}\\{([^}]*)\\}`));
      assert.ok(rule, `${sel} rule missing`);
      assert.match(rule[1], /var\(--gutter\)/, `${sel} does not use --gutter`);
      assert.match(rule[1], /max-width:var\(--max-width\)/, `${sel} is not on the container width`);
    }
  });
  test('the breadcrumb carries no inline layout and sits directly under the hero on product pages', () => {
    const html = built('personal/auto');
    assert.match(html, /<nav aria-label="Breadcrumb" class="breadcrumb">/);
    const hero = html.indexOf('<section class="hero');
    const crumb = html.indexOf('<nav aria-label="Breadcrumb"');
    const strip = html.indexOf('<section class="carriers"');
    assert.ok(hero >= 0 && crumb > hero && strip > crumb, 'order should be hero, breadcrumb, carrier strip');
    assert.doesNotMatch(html.slice(hero, crumb), /<section class="(?!hero)/, 'nothing between the hero and the breadcrumb');
  });
  test('article templates put the reading column on the container edge', () => {
    for (const [page, sel] of [['insurance/owensboro-ky', '.container--reading'], ['carriers/progressive', '.container--reading'],
      ['industries/restaurants', '.container--reading'], ['personal/auto', 'article.product-content']]) {
      assert.ok(dom(built(page)).querySelector(sel), `${page}: no ${sel}`);
    }
    assert.match(comp, /\.product-content\{max-width:var\(--max-width\);margin:0 auto;padding:var\(--space-section\) var\(--gutter\)\}/);
    assert.match(comp, /\.product-content>:not\(\.grid,\.breakout\)\{max-width:var\(--measure\)\}/);
  });
});

describe('card grids in article templates (DES-07, VIS-08)', () => {
  test('every city and county hub: the four-line grid is a direct child of the reading column', () => {
    const hubs = fs.readdirSync(path.join(BUILD, 'insurance')).filter((f) => f.endsWith('.html'));
    assert.ok(hubs.length >= 20, `only ${hubs.length} hubs built`);
    for (const f of hubs) {
      const doc = dom(fs.readFileSync(path.join(BUILD, 'insurance', f), 'utf8'));
      assert.equal(doc.querySelectorAll('.container--narrow .grid').length, 0, `${f}: a grid inside the narrow column`);
      const grid = [...doc.querySelectorAll('.grid--4')].find((g) => g.querySelector('a[href="/personal/"]'));
      assert.ok(grid, `${f}: no line grid`);
      assert.ok(grid.parentElement.classList.contains('container--reading'), `${f}: the line grid does not break out`);
      assert.equal(grid.getAttribute('style'), null, `${f}: inline style on the grid`);
    }
  });

  test('carrier pages size their product grid to its count, outside any narrow column', () => {
    const files = fs.readdirSync(path.join(BUILD, 'carriers')).filter((f) => f.endsWith('.html') && f !== 'index.html');
    assert.ok(files.length >= 10);
    for (const f of files) {
      const doc = dom(fs.readFileSync(path.join(BUILD, 'carriers', f), 'utf8'));
      assert.equal(doc.querySelectorAll('.container--narrow .grid').length, 0, `${f}: grid inside the narrow column`);
    }
    const prog = dom(built('carriers/progressive')).querySelector('.container--reading > .grid');
    assert.ok(prog.classList.contains('grid--4') && prog.children.length === 4, 'Progressive: four lines in one row of four');
  });
});

describe('grids (VIS-09)', () => {
  const base = noComments(read('src/css/base.css'));
  test('one column only up to 600px; tracks are minmax(0,1fr)', () => {
    assert.doesNotMatch(base, /@media\(max-width:768px\)\{\.grid--2/);
    assert.match(base, /\.grid\{display:grid;gap:var\(--grid-gap\);grid-template-columns:minmax\(0,1fr\)\}/);
    assert.match(base, /@media\(min-width:601px\)\{\s*\.grid--2,\.grid--3,\.grid--4\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)\}/);
    assert.doesNotMatch(base, /repeat\(\d,1fr\)/, 'a bare 1fr track can be pushed wider than its container');
  });
  test('an incomplete last row is centred at every width', () => {
    for (const rule of [
      '.grid--2>:nth-child(2n+1):last-child{grid-column:2/span 2}',
      '.grid--3>:nth-child(2n+1):last-child,.grid--4>:nth-child(2n+1):last-child{grid-column:2/span 2}',
      '.grid--3>:nth-child(3n+1):last-child{grid-column:3/span 2}',
      '.grid--3>:nth-child(3n+1):nth-last-child(2){grid-column:2/span 2}',
      '.grid--4>:nth-child(4n+1):last-child{grid-column:4/span 2}',
      '.grid--4>:nth-child(4n+1):nth-last-child(2){grid-column:3/span 2}',
      '.grid--4>:nth-child(4n+1):nth-last-child(3){grid-column:2/span 2}',
    ]) assert.ok(base.replace(/\s+/g, '').includes(rule.replace(/\s+/g, '')), `missing: ${rule}`);
  });
  test('a filterable grid (blog index) keeps plain columns, so hidden cards never leave a gap', () => {
    assert.match(base, /\.grid--flow>\*\{grid-column:auto !important\}/);
    assert.match(read('scripts/generate-blog.js'), /<div class="grid grid--3 grid--flow" id="blogGrid">/);
  });
  test('balancedGridClass picks the column count with the fewest empty slots', () => {
    const { balancedGridClass } = require('../scripts/builders/pages.js');
    const want = { 1: 'grid--2', 2: 'grid--2', 3: 'grid--3', 4: 'grid--4', 5: 'grid--3', 6: 'grid--3', 7: 'grid--4', 8: 'grid--4', 9: 'grid--3', 14: 'grid--3' };
    for (const [n, cls] of Object.entries(want)) assert.equal(balancedGridClass(Number(n)), cls, `n=${n}`);
  });
  test('the personal hub closes its 13 products with the call-or-text card', () => {
    const doc = dom(built('personal'));
    const grid = [...doc.querySelectorAll('.grid--3')].find((g) => g.querySelector('a[href="/personal/auto"]'));
    const help = grid.querySelector('.card--help');
    assert.ok(help && grid.lastElementChild === help, 'no help card closing the grid');
    assert.ok(help.querySelector('a[href^="tel:"]') && help.querySelector('a[href^="sms:"]'), 'the call link must be paired with a text link');
    // The CTA system's 44px pair buttons (not 14px inline links), numbers from data/locations.json.
    const office = JSON.parse(read('data/locations.json')).offices[0];
    const digits = `+1${office.phone.replace(/\D/g, '')}`;
    for (const a of help.querySelectorAll('a')) assert.ok(a.classList.contains('contact-pair__btn'), `${a.textContent.trim()}: not a contact-pair button`);
    assert.equal(help.querySelector('a[href^="tel:"]').getAttribute('href'), `tel:${digits}`);
    assert.equal(help.querySelector('a[href^="sms:"]').getAttribute('href'), `sms:${digits}`);
    assert.doesNotMatch(read('scripts/builders/pages.js').match(/function renderHelpCard[\s\S]*?\n\}/)[0], /tel:\+1\d|sms:\+1\d/, 'no hard-coded number in the help card');
    assert.equal(grid.children.length % 3, 2, 'the last row holds two cards, centred');
  });
  test('the help card sits on the white card surface, marked by an accent bar (its links never sit on the light band)', () => {
    const comp = noComments(read('src/css/components.css'));
    const help = comp.match(/\.card--help\{([^}]*)\}/)[1];
    assert.doesNotMatch(help, /background/, 'the help card must keep the white .card surface');
    assert.match(help, /box-shadow:inset 0 4px 0 var\(--cyan\)/);
  });
  test('cross-sell rows hold all three other lines in one row', () => {
    for (const page of ['personal', 'personal/auto']) {
      const doc = dom(built(page));
      const grid = [...doc.querySelectorAll('.grid')].find((g) => g.querySelector('a[href="/life/"]') && g.querySelector('a[href="/health/"]'));
      assert.ok(grid.classList.contains('grid--3') && grid.children.length === 3, `${page}: cross-sell is not one row of three`);
      assert.equal(grid.getAttribute('style'), null);
    }
  });
});

describe('shape and hover (VIS-19)', () => {
  test('two radii plus full; the shared stylesheets use no other radius', () => {
    assert.equal(token('radius-sm'), '6px');
    assert.equal(token('radius-lg'), '12px');
    assert.equal(token('radius-full'), '999px');
    for (const f of SHARED_CSS) {
      const css = noComments(read(f)).replace(/:root\{[\s\S]*?\n\}/, '');
      const bad = [...css.matchAll(/border-radius:\s*([^;}]+)/g)].map((m) => m[1].trim())
        .filter((v) => !/^(0|var\(--(radius-(sm|lg|full)|border-radius(-lg)?)\)|var\(--radius-lg\) var\(--radius-lg\) 0 0|0 var\(--radius-lg\) var\(--radius-lg\) 0|0 var\(--border-radius\) var\(--border-radius\) 0)( !important)?$/.test(v));
      assert.deepEqual(bad, [], `${f}: radius values outside the tokens`);
    }
  });
  test('only link cards lift on hover, and no page hovers with inline script', () => {
    const comp = noComments(read('src/css/components.css'));
    assert.doesNotMatch(comp, /(^|\})\.card:hover\{/, 'a plain .card:hover lifts cards that are not links');
    assert.match(comp, /a\.card:hover\{box-shadow:var\(--shadow-md\);transform:translateY\(-2px\);border-color:var\(--cyan\)\}/);
    for (const f of [...MARKETING_PAGES, 'scripts/builders/pages.js', 'scripts/generate-blog.js', 'scripts/shared-templates.js']) {
      assert.doesNotMatch(read(f), /\sonmouse(enter|leave|over|out)=/, `${f}: inline JS hover`);
    }
  });
  test('the home page sections use classes, not inline styles', () => {
    const html = read('src/pages/index.html');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    assert.ok((main.match(/style="/g) || []).length <= 1, 'inline styles left in the home <main>'); // the D1 testimonial wrapper belongs to another batch
  });
});

describe('links in running text are underlined (A11Y-12)', () => {
  test('base.css underlines links in paragraphs, lists, cells, meta lines and breadcrumbs, never buttons or components', () => {
    const base = noComments(read('src/css/base.css'));
    const rule = base.match(/main \*:is\(p,li,td,dd,figcaption,blockquote\) a:not\(\.btn\):not\(\[class\*="__"\]\),\s*\.product-meta a,\.blog-meta a,\.breadcrumb a\{([^}]*)\}/);
    assert.ok(rule, 'running-text underline rule missing');
    assert.match(rule[1], /text-decoration:underline/);
  });
  test('the rule survives the build minifier (no space dropped before :is)', () => {
    const { minifyCss } = require('../scripts/builders/assets.js');
    assert.match(minifyCss(read('src/css/base.css')), /main \*:is\(p,li,td,dd,figcaption,blockquote\) a:not/);
  });
});

describe('carrier strip (VIS-13, A11Y-06)', () => {
  const { renderCarrierStrip } = require('../scripts/builders/pages.js');

  function assertStrip(doc, where) {
    const strip = doc.querySelector('section.carriers');
    assert.ok(strip, `${where}: no strip`);
    const items = [...strip.querySelectorAll('.carriers__track > li.carriers__logo')];
    const a = items.filter((li) => !li.hasAttribute('aria-hidden'));
    const b = items.filter((li) => li.getAttribute('aria-hidden') === 'true');
    assert.ok(a.length > 0, `${where}: no names`);
    assert.deepEqual(b.map((li) => li.textContent), a.map((li) => li.textContent), `${where}: the loop copy must repeat the names, aria-hidden`);
    assert.equal(a.length + b.length, items.length);
    const btn = strip.querySelector('button.carriers__toggle');
    assert.ok(btn && btn.getAttribute('type') === 'button' && btn.hasAttribute('hidden'), `${where}: the Pause button must ship hidden until app.js wires it`);
    assert.match(btn.textContent, /^Pause/);
    assert.equal(strip.querySelectorAll('[style]').length, 0, `${where}: inline styles in the strip`);
  }

  test('the builder and the hand-written home strip have the same accessible structure', () => {
    assertStrip(dom(`<body>${renderCarrierStrip(['Alpha & Co', 'Beta'])}</body>`), 'renderCarrierStrip');
    assertStrip(dom(read('src/pages/index.html')), 'src/pages/index.html');
    assertStrip(dom(built('personal/auto')), 'build/personal/auto');
  });

  test('CSS moves the strip only under .carriers--animated, and shows the loop copy only then', () => {
    const comp = noComments(read('src/css/components.css'));
    const animated = [...comp.matchAll(/([^{}]+)\{[^}]*animation:scroll-left[^}]*\}/g)].map((m) => m[1].trim());
    assert.deepEqual(animated, ['.carriers--animated .carriers__track']);
    assert.match(comp, /\.carriers__logo\[aria-hidden="true"\]\{display:none\}/);
    assert.match(comp, /\.carriers--paused \.carriers__track\{animation-play-state:paused\}|\.carriers--paused \.carriers__track\{animation-play-state:paused\}/);
    assert.doesNotMatch(comp, /\.carriers__logo\{[^}]*opacity/, 'no faded names');
    const nameColor = comp.match(/\.carriers__logo\{[^}]*color:var\(--([a-z-]+)\)/)[1];
    assert.ok(ratio(token(nameColor), '#FFFFFF') >= 4.5, `carrier names use --${nameColor}`);
  });

  const APP = read('src/js/attribution.js') + '\n;\n' + read('src/js/app.js');
  async function load(reduce) {
    const d = new JSDOM(`<!DOCTYPE html><html><head></head><body>${renderCarrierStrip(['Alpha', 'Beta'])}</body></html>`, {
      url: 'https://www.thewayagency.com/personal/auto', runScripts: 'outside-only', pretendToBeVisual: true,
      beforeParse(w) {
        w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ chatEnabled: false }) });
        w.matchMedia = (q) => ({ matches: reduce && /prefers-reduced-motion:\s*reduce/.test(q), addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
        w.scrollTo = () => {};
      },
    });
    const w = d.window;
    w.eval(APP);
    await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r())));
    await new Promise((r) => setTimeout(r, 20));
    return w;
  }

  test('app.js shows the Pause button, then animates; the button pauses and plays', async () => {
    const w = await load(false);
    try {
      const strip = w.document.querySelector('.carriers');
      const btn = strip.querySelector('.carriers__toggle');
      assert.equal(btn.hidden, false);
      assert.ok(strip.classList.contains('carriers--animated'));
      btn.click();
      assert.ok(strip.classList.contains('carriers--paused'));
      assert.match(btn.textContent, /^Play the carrier list/);
      btn.click();
      assert.ok(!strip.classList.contains('carriers--paused'));
      assert.match(btn.textContent, /^Pause the carrier list/);
    } finally { w.close(); }
  });

  test('under reduced motion the strip stays a still list with no button', async () => {
    const w = await load(true);
    try {
      const strip = w.document.querySelector('.carriers');
      assert.ok(!strip.classList.contains('carriers--animated'));
      assert.equal(strip.querySelector('.carriers__toggle').hidden, true);
    } finally { w.close(); }
  });
});
