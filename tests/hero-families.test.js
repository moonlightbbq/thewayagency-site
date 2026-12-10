/**
 * Hero families and the brand device (site review 2026-12, batch "direction").
 *
 *   DES-04   the logo mark is the one graphic device: the hero art (two 45-degree
 *            bands and the rising arrow), the mark before the hero eyebrow, the
 *            list marker, the article header rule; no gradient hero
 *   VIS-02   one hero component in six families, so a page type reads at a
 *            glance: home, hub, product, industry, article, utility; every hero
 *            outside the article family has a photo slot (.hero__media) that a
 *            photo can drop into later
 *   BEN-15   capitals for small labels only: buttons and navigation are set as
 *            written, in every stylesheet and in the inline styles the builders
 *            and the blog generator print
 *
 * Source checks read src/ and scripts/; built-page checks read build/, which
 * `npm test` builds first (tests/helpers/build-for-tests.js).
 *
 *   node --test tests/hero-families.test.js
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { renderHero, HERO_FAMILIES } = require('../scripts/shared-templates');
const { parseFrontMatter } = require('../scripts/generate-blog');
const { categoryLabel } = require('../scripts/lib/blog-taxonomy');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const COMP = noComments(read('src/css/components.css'));
const BASE = noComments(read('src/css/base.css'));
const BLOG = noComments(read('src/css/blog.css'));
// A page's hero alone (a hero holds no nested <section>), parsed on its own: a
// full JSDOM of every built page would not fit the test heap.
const heroOf = (html) => {
  const i = html.indexOf('<section class="hero');
  return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i) + '</section>'.length);
};
const dom = (html) => {
  const w = new JSDOM(`<!DOCTYPE html><body>${html}</body>`).window;
  return w.document;
};
const built = (rel) => {
  for (const c of [rel, `${rel}.html`, path.join(rel, 'index.html')]) {
    const f = path.join(BUILD, c);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return fs.readFileSync(f, 'utf8');
  }
  throw new Error(`build/${rel} is missing (npm test builds build/ first)`);
};
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

// One rule body by its exact selector (the first match).
const rule = (css, sel) => {
  const m = css.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`));
  return m ? m[1] : null;
};

// WCAG contrast.
const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const token = (name) => {
  const m = BASE.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`));
  assert.ok(m, `--${name} is not a hex token in base.css`);
  return m[1];
};
// rgba(255,255,255,a) over a solid colour.
const over = (alpha, bg) => '#' + hex(bg).map((c) => Math.round((alpha + (1 - alpha) * c) * 255).toString(16).padStart(2, '0')).join('');

describe('renderHero: one component, six families (VIS-02)', () => {
  test('the six families, and an unknown one is refused', () => {
    assert.deepEqual(HERO_FAMILIES, ['home', 'hub', 'product', 'industry', 'article', 'utility']);
    assert.throws(() => renderHero({ family: 'compact', title: 't' }), /unknown hero family/);
  });

  for (const family of ['home', 'hub', 'product', 'industry', 'article', 'utility']) {
    test(`${family}: the family class, the shared parts, ${family === 'article' ? 'no art' : 'the art with its photo slot'}`, () => {
      const html = renderHero({ family, eyebrow: 'Label', title: 'Title', subtitle: 'Sub', buttons: [{ href: '/intake/', text: 'Get a Quote' }] });
      const doc = dom(heroOf(html));
      const hero = doc.querySelector('section.hero');
      assert.equal(hero.className, `hero hero--${family}`);
      assert.equal(hero.getAttribute('style'), null, 'no inline height: the family sets it');
      assert.equal(doc.querySelector('.hero__content > h1.hero__title').textContent, 'Title');
      assert.equal(doc.querySelector('.hero__eyebrow').textContent, 'Label');
      assert.equal(doc.querySelector('.hero__subtitle').textContent, 'Sub');
      assert.equal(doc.querySelector('.hero__actions a').getAttribute('href'), '/intake/');
      const media = doc.querySelectorAll('.hero__art > .hero__media');
      assert.equal(media.length, family === 'article' ? 0 : 1);
      if (media.length) assert.equal(media[0].children.length, 0, 'the photo slot starts empty');
      assert.doesNotMatch(html, /hero__(bg|texture|accent)/);
    });
  }

  test('light families swap the white outline button for the navy one; dark ones keep it', () => {
    const b = [{ href: 'tel:+15024135335', text: 'Call', className: 'btn btn--outline-white btn--lg' }];
    for (const f of ['product', 'industry', 'article', 'utility']) {
      assert.match(renderHero({ family: f, title: 't', buttons: b }), /class="btn btn--outline btn--lg"/, f);
    }
    for (const f of ['home', 'hub']) {
      assert.match(renderHero({ family: f, title: 't', buttons: b }), /class="btn btn--outline-white btn--lg"/, f);
    }
  });

  test('the hub caption is text, encoded, with a hidden pin icon; other families print none unless given', () => {
    const html = renderHero({ family: 'hub', title: 't', place: 'Daviess <County>, Kentucky' });
    const p = dom(html).querySelector('.hero__art > p.hero__place');
    assert.equal(p.textContent, 'Daviess <County>, Kentucky');
    assert.equal(p.querySelector('svg').getAttribute('aria-hidden'), 'true');
    assert.doesNotMatch(renderHero({ family: 'product', title: 't' }), /hero__place/);
  });

  test('links are checked: tel/sms as written, site paths encoded, script URLs refused', () => {
    const html = renderHero({ family: 'utility', title: 't', eyebrow: 'Blog', eyebrowHref: '/blog/', buttons: [{ href: 'sms:+15024135335', text: 'Text' }] });
    assert.match(html, /<p class="hero__eyebrow"><span class="hero__eyebrow-text"><a href="\/blog\/">Blog<\/a><\/span><\/p>/);
    assert.match(html, /href="sms:\+15024135335"/);
    assert.throws(() => renderHero({ family: 'utility', title: 't', buttons: [{ href: 'javascript:alert(1)', text: 'x' }] }));
    assert.throws(() => renderHero({ family: 'utility', title: 't', eyebrow: 'x', eyebrowHref: 'javascript:alert(1)' }));
  });

  test('an eyebrow trail is plain, encoded text after the link, behind a hidden separator', () => {
    const html = renderHero({ family: 'article', title: 't', eyebrow: 'Blog', eyebrowHref: '/blog/', eyebrowTrail: 'Personal <Insurance>' });
    assert.match(html, /<p class="hero__eyebrow"><span class="hero__eyebrow-text"><a href="\/blog\/">Blog<\/a><span class="hero__eyebrow-sep" aria-hidden="true"> \/ <\/span>Personal &lt;Insurance&gt;<\/span><\/p>/);
    const p = dom(html).querySelector('.hero__eyebrow');
    assert.equal(p.childNodes.length, 1, 'one label box after the mark');
    assert.equal(p.firstChild.className, 'hero__eyebrow-text');
    // A plain label stays a single text node.
    assert.equal(dom(renderHero({ family: 'hub', title: 't', eyebrow: 'Independent agency' })).querySelector('.hero__eyebrow').innerHTML, 'Independent agency');
    // No trail, no separator.
    assert.doesNotMatch(renderHero({ family: 'article', title: 't', eyebrow: 'Blog', eyebrowHref: '/blog/', eyebrowTrail: null }), /hero__eyebrow-sep/);
  });
});

describe('Call and Text stay together (VIS-02)', () => {
  test('renderHero groups a tel link and the sms link after it into one .hero__pair', () => {
    const html = renderHero({ family: 'industry', title: 't', buttons: [
      { href: '/intake/', text: 'Get a Quote' },
      { href: 'tel:+15024135335', text: 'Call' },
      { href: 'sms:+15024135335', text: 'Or Text' },
    ] });
    const doc = dom(html);
    const kids = [...doc.querySelector('.hero__actions').children];
    assert.deepEqual(kids.map((k) => k.tagName), ['A', 'SPAN']);
    assert.equal(kids[1].className, 'hero__pair');
    assert.deepEqual([...kids[1].children].map((a) => a.getAttribute('href')), ['tel:+15024135335', 'sms:+15024135335']);
    // Not a pair: a lone call button, or text before call.
    assert.doesNotMatch(renderHero({ family: 'hub', title: 't', buttons: [{ href: 'tel:+15024135335', text: 'Call' }] }), /hero__pair/);
    assert.doesNotMatch(renderHero({ family: 'hub', title: 't', buttons: [{ href: 'sms:+15024135335', text: 'Text' }, { href: 'tel:+15024135335', text: 'Call' }] }), /hero__pair/);
  });
  test('the pair wraps as one flex item', () => {
    assert.match(rule(COMP, '.hero__pair'), /display:flex/);
  });
});

describe('every built page uses one hero family (VIS-02, DES-04)', () => {
  const pages = fs.existsSync(BUILD) ? walk(BUILD) : [];
  const withHero = pages.filter((f) => /<section class="hero[ "]/.test(fs.readFileSync(f, 'utf8')));

  test('build/ has heroes to check', () => {
    assert.ok(withHero.length > 100, `only ${withHero.length} built pages with a hero`);
  });

  test('one hero per page, a known family, no inline height, no gradient layers, a photo slot', () => {
    const bad = [];
    for (const f of withHero) {
      const html = fs.readFileSync(f, 'utf8');
      const rel = path.relative(BUILD, f);
      const tags = html.match(/<section class="hero[^>]*>/g);
      if (tags.length !== 1) { bad.push(`${rel}: ${tags.length} heroes`); continue; }
      const m = tags[0].match(/^<section class="hero hero--([a-z]+)">$/);
      if (!m || !HERO_FAMILIES.includes(m[1])) { bad.push(`${rel}: ${tags[0]}`); continue; }
      if (/hero__(bg|texture|accent)\b|hero--compact/.test(html)) bad.push(`${rel}: an old hero layer is back`);
      const doc = dom(heroOf(html));
      const hero = doc.querySelector('section.hero');
      const art = hero.querySelectorAll(':scope > .hero__art > .hero__media');
      if (m[1] === 'article' ? art.length !== 0 : art.length !== 1) bad.push(`${rel}: ${art.length} photo slots in a ${m[1]} hero`);
      if (!hero.querySelector(':scope > .hero__content > h1.hero__title')) bad.push(`${rel}: no h1.hero__title in .hero__content`);
      for (const img of hero.querySelectorAll('.hero__media img')) if (!img.hasAttribute('alt')) bad.push(`${rel}: hero photo without alt`);
      for (const sms of hero.querySelectorAll('.hero__actions a[href^="sms:"]')) {
        const prev = sms.previousElementSibling;
        // A .hero__actions--equal row (the claims hero, VIS-15) is one grid: the pair shares a row or stacks together.
        const together = sms.parentElement.className === 'hero__pair' || sms.parentElement.classList.contains('hero__actions--equal');
        if (prev && /^tel:/.test(prev.getAttribute('href') || '') && !together) bad.push(`${rel}: Call and Text are not one .hero__pair`);
        if (!prev && sms.parentElement.className !== 'hero__pair' && sms.parentElement.previousElementSibling && /^tel:/.test(sms.parentElement.previousElementSibling.getAttribute('href') || '')) bad.push(`${rel}: Call and Text are split`);
      }
    }
    assert.deepEqual(bad, []);
  });

  const family = (rel) => (dom(heroOf(built(rel))).querySelector('section.hero').className.match(/hero--([a-z]+)/) || [])[1];
  const expect = {
    home: [''],
    product: ['personal', 'personal/auto', 'personal/home', 'commercial', 'commercial/general-liability', 'life', 'life/term-life', 'health'],
    hub: ['insurance/owensboro-ky', 'insurance/mt-washington-ky', 'insurance/louisville-ky', 'insurance/daviess-county-ky'],
    industry: ['industries', 'industries/restaurants'],
    article: ['blog/after-car-accident-kentucky', 'blog/best-auto-insurance-rates-mt-washington-ky'],
    utility: ['about', 'about/team', 'contact', 'privacy', 'terms', 'blog', 'carriers', 'carriers/progressive', 'login', 'about/careers'],
  };
  for (const [fam, rels] of Object.entries(expect)) {
    test(`${fam}: ${rels.map((r) => '/' + r).join(' ')}`, () => {
      for (const rel of rels) assert.equal(family(rel || 'index'), fam, `/${rel}`);
    });
  }

  test('every city and county hub captions its photo panel with its county and state', () => {
    const data = JSON.parse(read('data/landing-pages.json'));
    for (const c of data.cities) {
      const p = dom(heroOf(built(`insurance/${c.slug}`))).querySelector('.hero__place');
      assert.ok(p, `${c.slug}: no caption`);
      assert.ok(p.textContent.startsWith(c.county || c.city), `${c.slug}: caption "${p.textContent}"`);
    }
    for (const c of data.counties) {
      const p = dom(heroOf(built(`insurance/${c.slug}`))).querySelector('.hero__place');
      assert.ok(p && p.textContent.startsWith(c.county_name), `${c.slug}: caption "${p && p.textContent}"`);
    }
  });

  test('the hub caption never says office or visit (a service-area business)', () => {
    for (const f of fs.readdirSync(path.join(BUILD, 'insurance')).filter((x) => x.endsWith('.html'))) {
      const p = dom(heroOf(fs.readFileSync(path.join(BUILD, 'insurance', f), 'utf8'))).querySelector('.hero__place');
      assert.doesNotMatch(p.textContent, /office|visit|location|storefront|PO Box/i, f);
    }
  });

  test('the article header: the byline is the first thing in the article, and the featured image follows it', () => {
    const src = read('scripts/generate-blog.js');
    const meta = src.indexOf('<div class="blog-meta blog-meta--post">');
    const fig = src.indexOf('${featuredFigure}');
    assert.ok(meta > 0 && fig > meta, 'byline before the featured image');
    for (const rel of ['blog/after-car-accident-kentucky', 'blog/best-auto-insurance-rates-mt-washington-ky']) {
      const html = built(rel);
      assert.match(html, /<article class="product-content blog-content">\s*<div class="blog-meta[^"]*">/, rel);
    }
  });

  test('a linked trail: the post\'s category filter, in the same one label box', () => {
    // Rebased onto the integration stack: a generated post's hero links its category
    // filter on the blog index (DES-11), so the trail can be a link too.
    const html = renderHero({ family: 'article', title: 't', eyebrow: 'Blog', eyebrowHref: '/blog/', eyebrowTrail: 'Personal', eyebrowTrailHref: '/blog/?category=personal', contact: false });
    assert.match(html, /<p class="hero__eyebrow"><span class="hero__eyebrow-text"><a href="\/blog\/">Blog<\/a><span class="hero__eyebrow-sep" aria-hidden="true"> \/ <\/span><a href="\/blog\/\?category=personal">Personal<\/a><\/span><\/p>/);
    assert.throws(() => renderHero({ family: 'article', title: 't', eyebrow: 'Blog', eyebrowHref: '/blog/', eyebrowTrail: 'x', eyebrowTrailHref: 'javascript:alert(1)' }));
  });

  test('hand-made posts: "Blog" links back to the blog and the line follows as text; the health post is untouched', () => {
    const lines = new Set(['Personal Insurance', 'Commercial Insurance', 'Life Insurance']);
    let n = 0;
    for (const f of fs.readdirSync(path.join(ROOT, 'src/pages/blog')).filter((x) => x.endsWith('.html') && x !== 'index.html')) {
      const m = read(`src/pages/blog/${f}`).match(/<p class="hero__eyebrow">(.*?)<\/p>/);
      if (!m) continue;
      if (/medicare|health/.test(f)) { assert.doesNotMatch(m[1], /<a /, `${f}: health copy waits on PR #63`); continue; }
      const t = m[1].match(/^<span class="hero__eyebrow-text"><a href="\/blog\/">Blog<\/a><span class="hero__eyebrow-sep" aria-hidden="true"> \/ <\/span>([^<]+)<\/span>$/);
      assert.ok(t && lines.has(t[1]), `${f}: "${m[1]}"`);
      n++;
    }
    assert.ok(n >= 10, `only ${n} hand-made posts checked`);
  });

  test('every built generated post: "Blog" to /blog/, then its category to its filter; byline links without inline style', () => {
    // Rebased onto the integration stack: the trail is the post's category, linked to the
    // blog index filter (DES-11), as the stack's blog template has it.
    let n = 0;
    for (const f of fs.readdirSync(path.join(ROOT, 'src/blog')).filter((x) => x.endsWith('.md'))) {
      const { meta } = parseFrontMatter(read(`src/blog/${f}`));
      const slug = meta.slug || f.slice(0, -3);
      const file = path.join(BUILD, 'blog', `${slug}.html`);
      if (!fs.existsSync(file)) continue;
      const html = fs.readFileSync(file, 'utf8');
      const section = (html.match(/<meta property="article:section" content="([a-z_]+)">/) || [])[1];
      assert.ok(section, `${slug}: no article:section`);
      const label = dom(heroOf(html)).querySelector('.hero__eyebrow');
      const links = label.querySelectorAll('a');
      assert.equal(links.length, 2, slug);
      assert.equal(links[0].getAttribute('href'), '/blog/', slug);
      assert.equal(links[0].textContent, 'Blog', slug);
      assert.equal(links[1].getAttribute('href'), `/blog/?category=${section}`, slug);
      assert.equal(label.textContent, `Blog / ${links[1].textContent}`, slug);
      const at = html.indexOf('<div class="blog-meta');
      const meta1 = html.slice(at, html.indexOf('</div>', at));
      assert.doesNotMatch(meta1, /<a [^>]*style=/, `${slug}: a byline link has an inline style`);
      n++;
    }
    assert.ok(n > 20, `only ${n} generated posts checked`);
  });

  test('every hero eyebrow link on every built page says where it goes, and is underlined', () => {
    // Link purpose (WCAG 2.4.4): an eyebrow link's text names its target.
    const NAMES = { '/blog/': 'Blog' };
    const bad = [];
    for (const f of walk(BUILD)) {
      const html = fs.readFileSync(f, 'utf8');
      const i = html.indexOf('class="hero__eyebrow"');
      if (i < 0) continue;
      const p = html.slice(i, html.indexOf('</p>', i));
      for (const m of p.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)) {
        // A post's category link (DES-11) is named for its filter: "Personal" -> /blog/?category=personal.
        const cat = /^\/blog\/\?category=([a-z_]+)$/.exec(m[1]);
        if (cat ? categoryLabel(cat[1]) !== m[2] : NAMES[m[1]] !== m[2]) bad.push(`${path.relative(BUILD, f)}: "${m[2]}" -> ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
    assert.match(rule(COMP, '.hero__eyebrow a'), /text-decoration:underline/);
  });

  test('every built hero eyebrow is the mark and one label box, so a long label wraps as one line of type', () => {
    // .hero__eyebrow is a flex row. Bare inline siblings (a link, the separator,
    // the trail) would each be a flex item and stack in columns on a phone
    // ("Blog /" beside "Commercial" over "Insurance"). The label is one text node
    // or one .hero__eyebrow-text span holding everything.
    const bad = [];
    let wrapped = 0;
    for (const f of walk(BUILD)) {
      const html = fs.readFileSync(f, 'utf8');
      if (!html.includes('class="hero__eyebrow"')) continue;
      const p = dom(heroOf(html)).querySelector('.hero__eyebrow');
      if (!p) continue;
      const kids = [...p.childNodes].filter((n) => !(n.nodeType === 3 && !n.textContent.trim()));
      const rel = path.relative(BUILD, f);
      if (kids.length !== 1) { bad.push(`${rel}: ${kids.length} flex items after the mark`); continue; }
      const k = kids[0];
      if (k.nodeType === 3) continue;
      if (k.nodeType === 1 && k.tagName === 'SPAN' && k.className === 'hero__eyebrow-text') { wrapped++; continue; }
      bad.push(`${rel}: <${k.nodeName.toLowerCase()} class="${k.className || ''}"> as the label`);
    }
    assert.deepEqual(bad, []);
    assert.ok(wrapped > 20, `only ${wrapped} linked labels checked`);
    // The box may shrink below its text width, so it wraps instead of overflowing.
    assert.match(rule(COMP, '.hero__eyebrow-text'), /min-width:0/);
  });
});

describe('the brand device in CSS (DES-04, BEN-15)', () => {
  test('the mark is drawn from the logo geometry: two 45-degree bars and the rising arrow', () => {
    const root = COMP.match(/:root\{([^}]*)\}/)[1];
    const mark = root.match(/--way-mark:url\("data:image\/svg\+xml,([^"]+)"\)/);
    assert.ok(mark, '--way-mark missing');
    const svg = decodeURIComponent(mark[1]);
    assert.match(svg, /viewBox='0 0 162 79'/);
    assert.match(svg, /fill='#3097D3' d='M0 25 25 0l53 53-25 25z'/);
    assert.match(svg, /fill='#20BCEE' d='M58 25 83 0l53 53-25 25z'/);
    assert.match(svg, /fill='#65C5B3' d='M113 25l17\.5-17\.5L124 1h37v37l-6\.5-6\.5L137 49z'/);
    assert.match(root, /--way-arrow:url\("data:image\/svg\+xml,/);
    assert.match(root, /--way-bar:url\("data:image\/svg\+xml,/);
    // The brand colours in the mark are the palette tokens.
    assert.equal(token('blue'), '#3097D3');
    assert.equal(token('cyan'), '#20BCEE');
    assert.equal(token('green'), '#65C5B3');
  });

  test('the old gradient hero is gone; the CTA band keeps the one surface glow', () => {
    assert.doesNotMatch(COMP, /\.hero__(bg|texture|accent)\b|\.hero--compact\b/);
    assert.doesNotMatch(COMP, /linear-gradient\(135deg/, 'a 135-degree gradient surface is back');
    const radial = [...COMP.matchAll(/([^{}]+)\{[^}]*radial-gradient/g)].map((m) => m[1].trim());
    assert.deepEqual(radial, ['.cta-banner::before']);
  });

  test('the bands are 45-degree skews and the arrow box equals a band (the mark\'s proportions)', () => {
    const before = rule(COMP, '.hero__art::before');
    assert.match(before, /transform:skewX\(45deg\)/);
    // Each band is a box edge (anti-aliased when skewed), never a hard gradient
    // stop: the first band is the box, the second its solid shadow.
    assert.match(before, /width:var\(--band\);/);
    assert.match(before, /background:var\(--band-1\)/);
    assert.match(before, /box-shadow:calc\(var\(--band\) \+ var\(--band-gap\)\) 0 0 var\(--band-2\)/);
    // No skewed layer anywhere draws its bands with gradient stops.
    for (const m of COMP.matchAll(/([^{}]+)\{([^}]*skewX\([^}]*)\}/g)) {
      assert.doesNotMatch(m[2], /gradient\(/, `${m[1].trim()}: bands drawn with gradient stops`);
    }
    const after = rule(COMP, '.hero__art::after');
    assert.match(after, /width:var\(--band\);height:var\(--band\)/);
    assert.match(after, /background:var\(--way-arrow\)/);
  });

  test('each family has its own rule, and the photo slot takes an image', () => {
    for (const f of HERO_FAMILIES) assert.ok(new RegExp(`\\.hero--${f}\\{`).test(COMP), `.hero--${f} has no rule`);
    assert.match(rule(COMP, '.hero__media>img'), /object-fit:cover/);
    assert.match(rule(COMP, '.hero__media'), /background:var\(--media-fill\)/);
    // With a photo, the bands step aside (hub, product) or the utility art takes the cut.
    assert.match(rule(COMP, '.hero--hub .hero__art:has(img)'), /--bands-x:/);
    assert.match(rule(COMP, '.hero--product .hero__art:has(img)'), /--bands-x:/);
    assert.match(rule(COMP, '.hero--utility .hero__art:has(img)'), /--band-1:var\(--blue\);--band-2:var\(--cyan\)/);
    assert.match(COMP, /\.hero--utility \.hero__media:empty\{display:none\}/);
  });

  test('the eyebrow carries the mark; the article byline carries the rule with the mark', () => {
    assert.match(rule(COMP, '.hero__eyebrow::before'), /background:var\(--way-mark\)/);
    assert.match(rule(BLOG, '.blog-meta'), /border-bottom:1px solid var\(--border\)/);
    assert.match(rule(BLOG, '.blog-meta::after'), /var\(--way-mark\)/);
  });

  test('plain lists in reading columns, and the covers list, use the bar marker; the doesn\'t-cover list a grey dash; other classed and contents lists neither', () => {
    const m = COMP.match(/:is\(\.product-content,\.container--reading,\.page-legal main \.container--narrow\) ul:is\(:not\(\[class\],\[style\*="list-style:none"\]\),\.coverage-list,\.exclusion-list\)>li::before\{([^}]*)\}/);
    assert.ok(m, 'list marker rule missing');
    assert.match(m[1], /background:var\(--way-bar\)/);
    // The native marker is an empty string, never none: WebKit drops the list
    // role from a list styled list-style:none (VoiceOver stops announcing it).
    const ul = COMP.match(/:is\(\.product-content,\.container--reading,\.page-legal main \.container--narrow\) ul:is\(:not\(\[class\],\[style\*="list-style:none"\]\),\.coverage-list,\.exclusion-list\)\{([^}]*)\}/);
    assert.ok(ul, 'list rule missing');
    assert.match(ul[1], /list-style-type:""/);
    assert.doesNotMatch(ul[1], /list-style(-type)?:\s*none/);
    // "Not covered" must not wear the brand mark that "covered" does: the
    // exclusion list's marker is a short grey dash, after the shared rule.
    const ex = COMP.match(/:is\(\.product-content,\.container--reading,\.page-legal main \.container--narrow\) ul\.exclusion-list>li::before\{([^}]*)\}/);
    assert.ok(ex, 'no exclusion-list marker');
    assert.ok(ex.index > m.index, 'the exclusion marker must follow the shared marker rule');
    assert.match(ex[1], /background:var\(--text-muted\)/);
    assert.match(ex[1], /height:2px/);
    assert.doesNotMatch(ex[1], /way-bar|way-mark/);
    // The builders' two content lists no longer force a disc inline.
    assert.doesNotMatch(read('scripts/builders/pages.js'), /<ul style="list-style:disc/);
  });

  test('the How-it-works path is the green line with an arrowhead', () => {
    assert.match(rule(COMP, '.step:not(:last-child)::after'), /background:var\(--green\)/);
    assert.match(rule(COMP, '.step:not(:last-child)::before'), /border-top:2px solid var\(--green\);border-right:2px solid var\(--green\)/);
  });

  test('the line cards are flat navy with the device in the corner, no gradient behind copy', () => {
    assert.match(rule(COMP, '.lob-card'), /background:var\(--navy-dark\)/);
    const band = rule(COMP, '.lob-card::after');
    assert.match(band, /transform:skewX\(45deg\)/);
    // Two bands as box edges: the navy-light box, the line colour as its shadow.
    assert.match(band, /width:38px;/);
    assert.match(band, /background:var\(--navy-light\);box-shadow:46px 0 0 var\(--lob-accent,var\(--cyan\)\)/);
  });

  test('the line-card bands stay above the copy: band height = --lob-band, top padding = --lob-band + a gap', () => {
    // White copy on the cyan (2.2:1), blue or green band would fail AA, and axe
    // cannot see a pseudo-element background, so the geometry is held here.
    const card = rule(COMP, '.lob-card');
    assert.match(card, /--lob-band:\d+px/);
    // The copy starts at the top under the bands, with no fixed card height (DES-13); the padding keeps it off them.
    assert.doesNotMatch(card, /min-height/);
    assert.match(card, /padding:calc\(var\(--lob-band\) \+ var\(--space-[a-z0-9]+\)\) /);
    const band = rule(COMP, '.lob-card::after');
    assert.match(band, /top:0;/);
    assert.match(band, /height:var\(--lob-band\)/);
    // Nothing else (a media query) resets the card's top padding or the band's height.
    const others = [...COMP.matchAll(/\.lob-card(::after)?\{([^}]*)\}/g)].map((m) => m[2]);
    for (const body of others) {
      assert.doesNotMatch(body, /padding-top|padding:(?!calc\(var\(--lob-band\))/, body);
      if (body !== band) assert.doesNotMatch(body, /(^|;)height:/, body);
    }
  });
});

describe('family details (VIS-02, DES-04)', () => {
  test('on phones an empty hub panel is a short strip with the caption; the full panel waits for a photo', () => {
    const phone = COMP.slice(COMP.indexOf('@media(max-width:768px){\n  .hero--hub'));
    const strip = phone.match(/\.hero--hub \.hero__art:not\(:has\(img\)\)\{([^}]*)\}/);
    assert.ok(strip, 'no phone strip rule for the empty hub panel');
    const h = Number((strip[1].match(/(?:^|;)height:(\d+)px/) || [])[1]);
    assert.ok(h > 0 && h <= 120, `strip height ${h}`);
    assert.match(phone, /\.hero--hub \.hero__art:not\(:has\(img\)\)::after\{display:none\}/);
  });

  test('on small phones an empty hub panel is only its caption chip: no bands, no slot fill, the trust line keeps the fold', () => {
    const i = COMP.indexOf('@media(max-width:480px){\n  .hero--hub');
    assert.ok(i > COMP.indexOf('@media(max-width:768px){\n  .hero--hub'), 'the 480 hub rules must follow the 768 ones');
    const small = COMP.slice(i, COMP.indexOf('\n}', i));
    const art = small.match(/\.hero--hub \.hero__art:not\(:has\(img\)\)\{([^}]*)\}/);
    assert.ok(art && /height:auto/.test(art[1]), 'the empty hub art is not reduced to its caption');
    assert.match(small, /\.hero--hub \.hero__art:not\(:has\(img\)\)::before,\.hero--hub \.hero__art:not\(:has\(img\)\) \.hero__media\{display:none\}/);
    const cap = small.match(/\.hero--hub \.hero__art:not\(:has\(img\)\) \.hero__place\{([^}]*)\}/);
    assert.ok(cap && /(?:^|;)position:static(?:;|$)/.test(cap[1]), 'the caption is not set in the flow under the copy');
    // A plain location line, not a white pill under Call and Text that reads as
    // a fourth button: no fill, no shadow, no pill padding, the hero's copy colour.
    assert.match(cap[1], /(?:^|;)background:transparent(?:;|$)/);
    assert.match(cap[1], /(?:^|;)box-shadow:none(?:;|$)/);
    assert.match(cap[1], /(?:^|;)padding:0(?:;|$)/);
    assert.match(cap[1], /(?:^|;)color:var\(--hero-copy\)(?:;|$)/);
    assert.match(small, /\.hero--hub \.hero__art:not\(:has\(img\)\) \.hero__place svg\{color:var\(--cyan\)\}/);
    // Nothing here touches a hub with a photo: the full panel comes back.
    assert.doesNotMatch(small.replace(/:not\(:has\([^)]*\)\)/g, ''), /:has\(/);
  });

  test('on small phones the home and industry art strips are short', () => {
    const i = COMP.indexOf('@media(max-width:480px){\n  .hero--home');
    assert.ok(i > COMP.indexOf('@media(max-width:1024px){'), 'the 480 strip rules must follow the 1024 ones');
    const small = COMP.slice(i, COMP.indexOf('\n}', i));
    const px = (sel) => Number((small.match(new RegExp(`${sel}\\{[^}]*--art-strip:(\\d+)px`)) || [])[1]);
    assert.ok(px('\\.hero--home') > 0 && px('\\.hero--home') <= 80, `home strip ${px('\\.hero--home')}`);
    assert.ok(px('\\.hero--industry') > 0 && px('\\.hero--industry') <= 64, `industry strip ${px('\\.hero--industry')}`);
  });

  test('on phones the product family keeps a cue: the eyebrow mark as a small navy tile', () => {
    const phone = COMP.slice(COMP.indexOf('@media(max-width:768px){\n  .hero--hub'));
    const tile = phone.match(/\.hero--product:not\(:has\(\.hero__art img\)\) \.hero__eyebrow::before\{([^}]*)\}/);
    assert.ok(tile, 'no phone cue for the product family');
    assert.match(tile[1], /width:3rem;height:3rem/);
    assert.match(tile[1], /background:var\(--navy\) var\(--way-mark\)/);
  });

  test('the industry arrow sits one band-gap inside the navy panel', () => {
    assert.match(rule(COMP, '.hero__art::after'), /\+ var\(--arrow-dx,0px\)\)/);
    assert.match(rule(COMP, '.hero--industry'), /--arrow-dx:var\(--band-gap\)/);
  });

  test('product, line and carrier pages use the start-aligned section header; home keeps the centred one', () => {
    const pages = read('scripts/builders/pages.js');
    assert.doesNotMatch(pages, /<div class="section-header">/);
    assert.ok((pages.match(/<div class="section-header section-header--start">/g) || []).length >= 6);
    assert.match(rule(COMP, '.section-header--start'), /text-align:left/);
    assert.match(COMP, /\.section-header--start:has\(>:not\(\.section-header__eyebrow,h2\)\)\{display:grid;/);
    assert.match(read('src/pages/index.html'), /<div class="section-header">/);
    for (const rel of ['personal/auto', 'personal', 'carriers']) {
      assert.match(built(rel), /class="section-header section-header--start"/, rel);
    }
  });
});

describe('capitals for small labels only (BEN-15)', () => {
  test('buttons and navigation links are set as written', () => {
    assert.doesNotMatch(rule(COMP, '.btn'), /text-transform/);
    assert.doesNotMatch(rule(COMP, '.nav__link'), /text-transform/);
  });
  test('upper case in every shared stylesheet is on small labels only', () => {
    // .blog-feature__place and .blog-cat: the small place and category labels on blog index cards (DES-11).
    const allowed = ['.hero__eyebrow', '.carriers__label', '.footer__heading', '.section-header__eyebrow', '.badge', '.blog-feature__place', '.blog-cat'];
    const files = fs.readdirSync(path.join(ROOT, 'src/css')).filter((f) => f.endsWith('.css'));
    assert.ok(files.includes('leadgen.css') && files.length >= 4, files.join(' '));
    for (const f of files) {
      const css = noComments(read(`src/css/${f}`));
      const sels = [...css.matchAll(/([^{}]+)\{[^}]*text-transform:\s*uppercase/g)].map((m) => m[1].trim());
      for (const sel of sels) assert.ok(allowed.includes(sel), `${f}: ${sel} is upper-cased`);
    }
  });
  test('no button or link is upper-cased inline by a builder, the blog generator or a page', () => {
    const sources = [];
    const add = (dir, ext) => {
      for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, e.name);
        if (e.isDirectory()) add(rel, ext);
        else if (e.name.endsWith(ext)) sources.push(rel);
      }
    };
    add('scripts', '.js');
    add('src', '.html');
    const bad = [];
    for (const rel of sources) {
      let text = read(rel);
      // The health posts' mid-post button keeps its pre-batch look until the licensed health
      // signer clears health copy (PR #63): the healthPost branch of injectMidPostCTA.
      if (rel === path.join('scripts', 'generate-blog.js')) text = text.replace(/if \(healthPost\) \{[\s\S]*?\} else \{/, '');
      for (const m of text.matchAll(/<(a|button)\b[^>]*style="[^"]*text-transform:\s*uppercase[^>]*>/g)) bad.push(`${rel}: ${m[0].slice(0, 80)}`);
    }
    assert.deepEqual(bad, []);
  });
  test('the mid-post quote button in generated posts is the system button, on a flat panel', () => {
    const src = read('scripts/generate-blog.js');
    const i = src.indexOf('function injectMidPostCTA');
    // Health posts keep their pre-batch box until PR #63 (the healthPost branch); every other post gets the system button.
    const body = src.slice(i, src.indexOf('\n}\n', i)).replace(/if \(healthPost\) \{[\s\S]*?\} else \{/, '');
    assert.match(body, /<a href="\$\{href\}" class="btn btn--primary">/);
    assert.doesNotMatch(body, /linear-gradient|text-transform/);
  });
});

describe('hero text passes AA on every family surface', () => {
  const navyDark = token('navy-dark'), navy = token('navy'), light = token('light-bg'), white = '#FFFFFF';
  const darks = [['home', navyDark], ['hub', navy]];
  const lights = [['product', light], ['utility', light], ['industry', white], ['article', white]];
  for (const [f, bg] of darks) {
    test(`${f}: white title, 88% white copy, cyan label and accent`, () => {
      assert.ok(ratio(white, bg) >= 7);
      assert.ok(ratio(over(0.88, bg), bg) >= 4.5);
      assert.ok(ratio(token('cyan'), bg) >= 4.5, `cyan on ${bg}: ${ratio(token('cyan'), bg).toFixed(2)}`);
    });
  }
  for (const [f, bg] of lights) {
    test(`${f}: navy title, body copy, green-dark label, blue-dark accent (large text)`, () => {
      assert.ok(ratio(token('navy'), bg) >= 7);
      assert.ok(ratio(token('text'), bg) >= 7);
      assert.ok(ratio(token('green-dark'), bg) >= 4.5);
      assert.ok(ratio(token('blue-dark'), bg) >= 3, `blue-dark on ${bg}: ${ratio(token('blue-dark'), bg).toFixed(2)}`);
    });
  }
  test('the family surfaces are the ones these checks assume', () => {
    assert.match(rule(COMP, '.hero'), /--hero-bg:var\(--navy-dark\)/);
    assert.match(rule(COMP, '.hero--hub'), /--hero-bg:var\(--navy\)/);
    assert.match(rule(COMP, '.hero--product,.hero--utility'), /--hero-bg:var\(--light-bg\)/);
    assert.match(rule(COMP, '.hero--industry,.hero--article'), /--hero-bg:var\(--white\)/);
    assert.match(rule(COMP, '.hero--product,.hero--industry,.hero--utility,.hero--article'), /--hero-label:var\(--green-dark\);--hero-accent:var\(--blue-dark\)/);
  });
});
