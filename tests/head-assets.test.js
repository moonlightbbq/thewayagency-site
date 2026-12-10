/**
 * scripts/lib/head-assets.js (SEO-11, DES-09, SEO-05): the self-hosted font,
 * the mark-only icon set and the per-section share cards, on synthetic heads,
 * on the committed asset files, and on every page of the build that `npm test`
 * makes first (tests/helpers/build-for-tests.js).
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const H = require('../scripts/lib/head-assets');

const O = 'https://www.thewayagency.com';
const GF = '<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@300;400;500;600;700&display=swap" rel="stylesheet">';
const PRE = '  <link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n';
const OLD_ICONS = '  <link rel="icon" href="/src/assets/images/favicon.png">\n  <link rel="apple-touch-icon" href="/src/assets/images/apple-touch-icon.png">\n';
const OLD_OG = `  <meta property="og:image" content="${O}/src/assets/images/logo-social.jpg">\n  <meta property="og:image:width" content="631">\n  <meta property="og:image:height" content="631">\n  <meta property="og:image:type" content="image/jpeg">\n  <meta name="twitter:card" content="summary_large_image">\n  <meta name="twitter:image" content="${O}/src/assets/images/logo-social.jpg">\n`;
const head = (route, { og = OLD_OG, icons = OLD_ICONS, fonts = `${PRE}  ${GF}\n` } = {}) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SYNTHETIC</title>
  <link rel="canonical" href="${O}${route}">
${og}${icons}${fonts}  <link rel="stylesheet" href="/src/css/base.css">
</head><body><main><h1>SYNTHETIC</h1></main></body></html>`;

function pngSize(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('ascii', 12, 16), 'IHDR', `${file} is not a PNG`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}

describe('font (SEO-11)', () => {
  test('Google-hosted Montserrat becomes the self-hosted, preloaded font; the preconnects go', () => {
    const out = H.selfHostFonts(head('/x'));
    assert.doesNotMatch(out, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.equal(out.split(H.FONT_HEAD).length, 2, 'one font block');
    assert.match(out, /<link rel="preload" href="\/src\/css\/fonts\/montserrat-v31-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
    assert.match(H.FONT_HEAD, /font-display:swap/);
    assert.match(H.FONT_HEAD, /font-weight:300 700/);
    // It sits where the Google stylesheet was: before the site CSS.
    assert.ok(out.indexOf(H.FONT_HEAD) < out.indexOf('/src/css/base.css'));
  });

  test('a page with another Google family keeps it (and the preconnects), without Montserrat', () => {
    const fonts = `${PRE}  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Great+Vibes&family=Montserrat:wght@300;400;500;600;700&display=swap" rel="stylesheet">\n`;
    const out = H.selfHostFonts(head('/x', { fonts }));
    assert.ok(out.includes(H.FONT_HEAD));
    assert.match(out, /<link href="https:\/\/fonts\.googleapis\.com\/css2\?family=Cormorant\+Garamond:wght@500;600&family=Great\+Vibes&display=swap" rel="stylesheet">/);
    assert.doesNotMatch(out, /family=Montserrat/);
    assert.match(out, /rel="preconnect" href="https:\/\/fonts\.gstatic\.com"/);
  });

  test('a page with no Montserrat link is left alone; the rewrite is idempotent', () => {
    const plain = head('/x', { fonts: '' });
    assert.equal(H.selfHostFonts(plain), plain);
    const once = H.selfHostFonts(head('/x'));
    assert.equal(H.selfHostFonts(once), once);
  });

  test('the committed font files are woff2, with the OFL licence beside them', () => {
    for (const f of Object.values(H.FONT_FILES)) {
      const b = fs.readFileSync(path.join(ROOT, f));
      assert.equal(b.toString('ascii', 0, 4), 'wOF2', `${f} is not woff2`);
      assert.ok(b.length < 100 * 1024, `${f}: ${b.length} bytes`);
    }
    assert.match(fs.readFileSync(path.join(ROOT, 'src/css/fonts/OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
  });
});

describe('icons (DES-09)', () => {
  test('the old stacked-logo icons are replaced by the mark set, in place', () => {
    const out = H.setIcons(head('/x'));
    assert.doesNotMatch(out, /favicon\.png|images\/apple-touch-icon\.png/);
    assert.equal(out.split(H.ICON_HEAD).length, 2);
    assert.ok(out.indexOf(H.ICON_HEAD) < out.indexOf('preconnect'), 'where the old links were');
    assert.equal(H.setIcons(out), out, 'idempotent');
  });

  test('a page with no icon links gets the set after its viewport meta', () => {
    const out = H.setIcons(head('/x', { icons: '' }));
    assert.match(out, /<meta name="viewport"[^>]*>\n  <link rel="icon" href="\/src\/assets\/images\/icons\/icon\.svg" type="image\/svg\+xml">/);
  });

  test('icon files: SVG mark, 32, 180, 192 and 512 px PNGs, a 16/32/48 favicon.ico, a manifest', () => {
    const svg = fs.readFileSync(path.join(ROOT, H.ICONS.svg), 'utf8');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.equal((svg.match(/<polygon /g) || []).length, 3, 'the three shapes of the mark, no wordmark');
    assert.doesNotMatch(svg, /<text|<image|<script/);
    for (const [key, size] of [['png32', 32], ['appleTouch', 180], ['png192', 192], ['png512', 512]]) {
      const s = pngSize(path.join(ROOT, H.ICONS[key]));
      assert.deepEqual([s.width, s.height], [size, size], key);
      assert.ok(s.bytes < 10 * 1024, `${key}: ${s.bytes} bytes`);
    }
    const ico = fs.readFileSync(path.join(ROOT, 'favicon.ico'));
    assert.equal(ico.readUInt16LE(2), 1, 'favicon.ico is an ICO file');
    const sizes = [];
    for (let i = 0; i < ico.readUInt16LE(4); i++) sizes.push(ico[6 + i * 16] || 256);
    assert.deepEqual(sizes.sort((a, b) => a - b), [16, 32, 48]);
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.webmanifest'), 'utf8'));
    assert.equal(manifest.name, 'The Way Agency');
    for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(ROOT, icon.src)), icon.src);
    assert.deepEqual(manifest.icons.map((i) => i.sizes).sort(), ['192x192', '512x512', '512x512']);
    assert.ok(!fs.existsSync(path.join(ROOT, 'src/assets/images/favicon.png')), 'the old stacked-logo favicon is gone');
  });

  test('the mark master is an SVG of the three shapes', () => {
    const svg = fs.readFileSync(path.join(ROOT, 'src/assets/images/logo-mark.svg'), 'utf8');
    assert.equal((svg.match(/<polygon /g) || []).length, 3);
    assert.match(svg, /viewBox="0 0 783 389"/);
  });
});

describe('share cards (SEO-05, DES-09)', () => {
  test('one card per page family', () => {
    const cases = {
      '/': 'home', '/personal/': 'personal', '/personal/auto': 'personal', '/commercial/general-liability': 'commercial',
      '/life/term-life': 'life', '/health/': 'health', '/insurance/owensboro-ky': 'local', '/insurance/mt-washington-ky': 'local',
      '/industries/': 'industries', '/industries/restaurants': 'industries', '/blog/': 'blog', '/blog/after-car-accident-kentucky': 'blog',
      '/about/': 'about', '/about/team': 'about', '/contact': 'about', '/carriers/progressive': 'home', '/privacy': 'home',
      '/lifeguard': 'home', '/personality': 'home',
    };
    for (const [route, family] of Object.entries(cases)) assert.equal(H.shareFamily(route), family, route);
  });

  test('the square logo becomes the family card with size, type and alt; twitter:image follows', () => {
    const out = H.setShareImage(head('/insurance/owensboro-ky'), '/insurance/owensboro-ky');
    const card = `${O}/src/assets/images/share/local.png`;
    assert.match(out, new RegExp(`<meta property="og:image" content="${card}">\\n  <meta property="og:image:width" content="1200">\\n  <meta property="og:image:height" content="630">\\n  <meta property="og:image:type" content="image/png">\\n  <meta property="og:image:alt" content="The Way Agency: where we serve">`));
    assert.match(out, new RegExp(`<meta name="twitter:image" content="${card}">\\n  <meta name="twitter:image:alt" content="[^"]+">`));
    assert.doesNotMatch(out, /logo-social\.jpg|content="631"|image\/jpeg/);
    assert.equal(H.setShareImage(out, '/insurance/owensboro-ky'), out, 'idempotent');
  });

  test('a page that names its own image keeps it', () => {
    const own = `  <meta property="og:image" content="${O}/src/assets/images/og-snowball-2026-win.jpg">\n  <meta name="twitter:image" content="${O}/src/assets/images/og-snowball-2026-win.jpg">\n`;
    const html = head('/snowball-2026', { og: own });
    assert.equal(H.setShareImage(html, '/snowball-2026'), html);
  });

  test('applyHeadAssets takes the family from the canonical URL', () => {
    const out = H.applyHeadAssets(head('/commercial/bonds'), '/commercial/bonds.html');
    assert.match(out, /share\/commercial\.png/);
    assert.deepEqual(H.headAssetProblems(out, 'x.html'), []);
    assert.equal(H.applyHeadAssets(out, '/commercial/bonds.html'), out);
  });

  test('card files: 1200x630 PNG, under 200 KB each; the source is committed', () => {
    for (const { file } of Object.values(H.SHARE_CARDS)) {
      const s = pngSize(path.join(ROOT, H.SHARE_DIR, file));
      assert.deepEqual([s.width, s.height], [H.SHARE_WIDTH, H.SHARE_HEIGHT], file);
      assert.ok(s.bytes < 200 * 1024, `${file}: ${s.bytes} bytes`);
    }
    const src = fs.readFileSync(path.join(ROOT, 'docs/share-cards/cards.html'), 'utf8');
    for (const [family, { label, lines, alt }] of Object.entries(H.SHARE_CARDS)) {
      assert.ok(src.includes(`id="card-${family}"`), family);
      assert.ok(src.includes(`<p class="label">${(lines || [label]).join('<br>')}</p>`), `${family}: the card text is the label`);
      if (lines) assert.equal(lines.join(' '), label, family);
      // Alt text is a plain sentence: the agency and the section, never a layout description.
      assert.match(alt, /^The Way Agency: \S/, family);
      assert.doesNotMatch(alt, /logo|heading|image of/i, family);
    }
    assert.equal(H.SHARE_CARDS.local.label, 'Where we serve');
  });

  test('maintainer notes are not published: no README or markdown file under src/css', () => {
    const md = [];
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f); else if (/\.md$/i.test(e.name)) md.push(path.relative(ROOT, f));
      }
    })(path.join(ROOT, 'src/css'));
    assert.deepEqual(md, [], 'the build copies src/css whole: keep notes in docs/');
  });
});

describe('the build (every page)', () => {
  const pages = [];
  (function walk(d) {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (path.relative(BUILD, f) !== 'src') walk(f); } else if (e.name.endsWith('.html')) pages.push(f);
    }
  })(BUILD);

  test('build/ exists (npm test builds it first)', () => assert.ok(pages.length > 150, `${pages.length} pages`));

  test('no page loads Montserrat from Google; each has the font block, the icon set and no square-logo share image', () => {
    const problems = [];
    for (const f of pages) problems.push(...H.headAssetProblems(fs.readFileSync(f, 'utf8'), path.relative(BUILD, f)));
    assert.deepEqual(problems, []);
  });

  test('every section shares its own card', () => {
    const og = (rel) => (/<meta property="og:image" content="([^"]+)"/.exec(fs.readFileSync(path.join(BUILD, rel), 'utf8')) || [])[1];
    assert.equal(og('index.html'), `${O}/src/assets/images/share/home.png`);
    assert.equal(og('personal/auto.html'), `${O}/src/assets/images/share/personal.png`);
    assert.equal(og('insurance/owensboro-ky.html'), `${O}/src/assets/images/share/local.png`);
    assert.equal(og('about/team.html'), `${O}/src/assets/images/share/about.png`);
    assert.equal(og('contact.html'), `${O}/src/assets/images/share/about.png`);
    assert.equal(og('snowball-2026.html'), `${O}/src/assets/images/og-snowball-2026-win.jpg`, 'a giveaway keeps its own image');
  });

  test('the icon and font files, the manifest and favicon.ico are in the build', () => {
    for (const f of [...Object.values(H.FONT_FILES), ...Object.values(H.ICONS), '/favicon.ico', '/src/css/fonts/OFL.txt']) {
      assert.ok(fs.existsSync(path.join(BUILD, f)), f);
    }
  });

  test('the Organization logo in JSON-LD is still the square logo (not a share card)', () => {
    assert.match(fs.readFileSync(path.join(BUILD, 'index.html'), 'utf8'), /"logo":\s*\{?[^}]*logo-social\.jpg/);
  });
});
