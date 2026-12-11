/**
 * The hero photo slot (VIS-02, kept from the held direction batch, PR #147, on
 * the current hero; the six hero families and the brand device were not kept).
 *
 * Photography waits on the owner. A page gets a hero photo only when
 * data/hero-photos.json maps its route; the build (scripts/lib/hero-photo.js,
 * applied by scripts/builders/seo.js injectVersion) puts it in the hero after
 * the .hero__bg layer. With no entry the page is unchanged: no slot, no request,
 * no layout change. A photo needs alt text (or alt "" marked decorative) and its
 * pixel size, sits in an absolute slot, and multiplies into the gradient, so the
 * hero neither jumps nor loses text contrast.
 *
 * Built-page checks read build/, which `npm test` builds first
 * (tests/helpers/build-for-tests.js).
 *
 *   node --test tests/hero-photo-slot.test.js
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { heroPhotoProblems, heroPhotosProblems, heroPhotoHtml, applyHeroPhoto, heroPhotosUnplaced } = require('../scripts/lib/hero-photo');
const { createInjectVersion } = require('../scripts/builders/seo');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const noComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const COMP = noComments(read('src/css/components.css'));
const BASE = read('src/css/base.css');
const DATA = JSON.parse(read('data/hero-photos.json'));

const rule = (css, sel) => {
  const m = css.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&')}\\{([^}]*)\\}`));
  return m ? m[1] : null;
};
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

// A page shaped like the builders' and the hand pages' hero.
const page = (route, heroClass = 'hero') => `<!DOCTYPE html><html><head><meta charset="UTF-8">
  <link rel="canonical" href="https://www.thewayagency.com${route}">
</head><body>
  <main id="main">
  <section class="${heroClass}" style="min-height:40vh;">
    <div class="hero__bg"></div>
    <div class="hero__texture"></div>
    <div class="hero__content">
      <h1 class="hero__title">Auto insurance</h1>
    </div>
    <div class="hero__accent"></div>
  </section>
  </main>
</body></html>`;
const PHOTO = { src: '/src/assets/images/hero/auto.webp', width: 1600, height: 900, alt: 'A family loading their SUV' };

describe('data/hero-photos.json', () => {
  test('is valid, and documents how to add a photo', () => {
    assert.deepEqual(heroPhotosProblems(DATA, ROOT), []);
    assert.match(DATA._how, /alt/);
    assert.match(DATA._how, /decorative/);
    assert.match(DATA._how, /scripts\/lib\/hero-photo\.js/);
  });
  test('every photo it maps exists, is under the images folder and carries its size and alt', () => {
    for (const [route, photo] of Object.entries(DATA.photos)) {
      assert.deepEqual(heroPhotoProblems(route, photo, ROOT), [], route);
    }
  });
});

describe('a photo entry is checked before it reaches a page', () => {
  test('a described photo with its pixel size passes', () => {
    assert.deepEqual(heroPhotoProblems('/personal/auto', PHOTO), []);
    assert.deepEqual(heroPhotoProblems('/', { ...PHOTO, alt: '', decorative: true }), []);
  });
  test('alt is required; an empty alt only when marked decorative, and a decorative photo has no alt text', () => {
    const { alt, ...noAlt } = PHOTO;
    assert.match(heroPhotoProblems('/a', noAlt).join(), /alt is required/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, alt: '' }).join(), /empty alt needs "decorative": true/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, alt: '   ' }).join(), /empty alt needs "decorative": true/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, decorative: true }).join(), /decorative photo has alt ""/);
  });
  test('width and height are whole pixel sizes, so the slot never jumps', () => {
    assert.match(heroPhotoProblems('/a', { ...PHOTO, width: undefined }).join(), /width must be/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, height: '900' }).join(), /height must be/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, height: 0 }).join(), /height must be/);
  });
  test('src is a site image under /src/assets/images/; a missing file is caught when the root is given', () => {
    for (const src of ['https://example.com/a.jpg', '/src/assets/images/../../x.jpg', '/src/assets/images/a.svg', '//cdn/a.jpg']) {
      assert.match(heroPhotoProblems('/a', { ...PHOTO, src }).join(), /src must be an image/, src);
    }
    assert.match(heroPhotoProblems('/a', PHOTO, ROOT).join(), /does not exist/);
  });
  test('the key is a site route, and unknown fields are refused', () => {
    assert.match(heroPhotoProblems('personal/auto', PHOTO).join(), /site route/);
    assert.match(heroPhotoProblems('/a', { ...PHOTO, style: 'x' }).join(), /unknown field/);
    assert.deepEqual(heroPhotosProblems({}), ['data/hero-photos.json: needs a "photos" object (route -> photo)']);
  });
});

describe('the build puts a mapped photo in the hero and leaves every other page alone', () => {
  test('no entry: the page is returned byte for byte', () => {
    const html = page('/personal/auto');
    assert.equal(applyHeroPhoto(html, {}, '/personal/auto/index.html'), html);
    assert.equal(applyHeroPhoto(html, { '/personal/home': PHOTO }), html);
    assert.equal(applyHeroPhoto(html, undefined), html);
  });
  test('an entry: one slot right after .hero__bg, before the texture and the copy, with alt, size and async decoding', () => {
    const out = applyHeroPhoto(page('/personal/auto'), { '/personal/auto': PHOTO });
    assert.equal(out.match(/class="hero__media"/g).length, 1);
    assert.match(out, /<div class="hero__bg"><\/div>\n    <div class="hero__media"><img src="\/src\/assets\/images\/hero\/auto\.webp" alt="A family loading their SUV" width="1600" height="900" decoding="async"><\/div>\n    <div class="hero__texture"><\/div>/);
    assert.equal(applyHeroPhoto(out, { '/personal/auto': PHOTO }), out, 'idempotent');
  });
  test('the route is the canonical one, so the home page and a hand page match their paths', () => {
    assert.match(applyHeroPhoto(page('/'), { '/': { ...PHOTO, alt: '', decorative: true } }), /<img src="[^"]+" alt="" width/);
    assert.match(applyHeroPhoto(page('/about/'), { '/about/': PHOTO }), /hero__media/);
  });
  test('alt text is encoded', () => {
    assert.match(heroPhotoHtml({ ...PHOTO, alt: 'Tom "Tiny" <Jones>' }), /alt="Tom &quot;Tiny&quot; &lt;Jones&gt;"/);
  });
  test('a mapped page with no hero, a blog post hero or an invalid entry fails the build rather than drop the photo', () => {
    assert.throws(() => applyHeroPhoto('<html><head><link rel="canonical" href="https://www.thewayagency.com/x"></head><body></body></html>', { '/x': PHOTO }), /has no hero/);
    assert.throws(() => applyHeroPhoto(page('/blog/a-post', 'hero hero--article'), { '/blog/a-post': PHOTO }), /featured image/);
    assert.throws(() => applyHeroPhoto(page('/x'), { '/x': { ...PHOTO, alt: undefined } }), /alt is required/);
  });
  test('injectVersion applies it to every page it writes', () => {
    const inject = createInjectVersion({ buildVersion: 't', gitInfo: { branch: 'b' }, buildDate: 'd', reviews: null, renderHead_GTM: () => '', renderBody_GTM: () => '', heroPhotos: { '/personal/auto': PHOTO } });
    assert.match(inject(page('/personal/auto')), /<div class="hero__media"><img /);
    assert.doesNotMatch(inject(page('/personal/home')), /hero__media/);
  });
  test('build.js loads the map, stops on a bad entry, and hands the photos to injectVersion', () => {
    const src = read('scripts/build.js');
    assert.match(src, /loadJson\(path\.join\(DATA, 'hero-photos\.json'\)\)/);
    assert.match(src, /heroPhotosProblems\(heroPhotosData, ROOT\)/);
    assert.match(src, /createInjectVersion\(\{[^\n]*heroPhotos: heroPhotosData\.photos \}\);/);
    // Every page is written before the guard, and the guard stops the build.
    const guard = src.indexOf('injectVersion.heroPhotosUnplaced()');
    assert.ok(guard > 0, 'build.js checks for mapped routes no page has');
    assert.match(src.slice(guard, guard + 400), /process\.exit\(1\)/);
    assert.ok(guard > src.lastIndexOf('injectVersion('), 'the guard runs after the last page is written');
  });
  test('a mapped route no page matched is named, so a slash mismatch or a typo fails the build', () => {
    const photos = { '/personal/auto': PHOTO, '/personal/auto/': PHOTO, '/about': PHOTO, '/persnal/home': PHOTO };
    const inject = createInjectVersion({ buildVersion: 't', gitInfo: { branch: 'b' }, buildDate: 'd', reviews: null, renderHead_GTM: () => '', renderBody_GTM: () => '', heroPhotos: photos });
    assert.deepEqual(inject.heroPhotosUnplaced(), Object.keys(photos));
    inject(page('/personal/auto'));
    inject(page('/about/'));
    inject(page('/personal/home'));
    assert.deepEqual(inject.heroPhotosUnplaced(), ['/personal/auto/', '/about', '/persnal/home']);
    // A page already carrying its photo still counts as placed; an empty map is never short.
    const placed = new Set();
    applyHeroPhoto(applyHeroPhoto(page('/x'), { '/x': PHOTO }), { '/x': PHOTO }, undefined, placed);
    assert.deepEqual([...placed], ['/x']);
    assert.deepEqual(heroPhotosUnplaced({}, new Set()), []);
    assert.deepEqual(heroPhotosUnplaced(undefined, new Set()), []);
  });
});

describe('the slot in CSS: no layout change, no lost contrast', () => {
  test('the slot is an absolute layer over the whole hero, behind the copy, and takes no pointer events', () => {
    const media = rule(COMP, '.hero__media');
    assert.ok(media, '.hero__media rule');
    for (const d of ['position:absolute', 'inset:0', 'z-index:0', 'overflow:hidden', 'pointer-events:none']) assert.ok(media.split(';').includes(d), d);
    // The copy and the texture stay above it.
    assert.match(rule(COMP, '.hero__content'), /position:relative;z-index:2/);
    assert.match(rule(COMP, '.hero__texture'), /z-index:1/);
  });
  test('the photo covers the slot at the slot\'s size, so it can never change the hero\'s height', () => {
    const img = rule(COMP, '.hero__media>img');
    assert.ok(img, '.hero__media>img rule');
    for (const d of ['display:block', 'width:100%', 'height:100%', 'object-fit:cover']) assert.ok(img.split(';').includes(d), d);
    assert.doesNotMatch(COMP, /\.hero__media[^{]*\{[^}]*(min-height|aspect-ratio|margin|padding)/);
  });
  test('the photo multiplies into the gradient (never lighter than it), blended inside the hero only', () => {
    assert.ok(rule(COMP, '.hero__media').split(';').includes('mix-blend-mode:multiply'));
    assert.equal(rule(COMP, '.hero:has(>.hero__media)'), 'isolation:isolate');
    // Nothing raises the photo's opacity or blends it any lighter elsewhere.
    assert.doesNotMatch(COMP, /\.hero__media[^{]*\{[^}]*(mix-blend-mode:(?!multiply)|filter:)/);
  });
  test('a printed page leaves the photo out', () => {
    assert.match(BASE, /@media print \{[^@]*\.hero__media \{ display: none; \}/);
  });
});

describe('built pages', () => {
  const pages = fs.existsSync(BUILD) ? walk(BUILD) : [];
  test('build/ has pages to check', () => {
    assert.ok(pages.length > 50, 'run npm test (it builds build/ first)');
  });
  test('only the pages data/hero-photos.json maps carry a photo slot, one each, inside the hero', () => {
    const mapped = new Set(Object.keys(DATA.photos));
    const { routeOfFile } = require('../scripts/lib/site-urls');
    const bad = [];
    for (const f of pages) {
      const html = fs.readFileSync(f, 'utf8');
      const rel = path.relative(BUILD, f);
      const n = (html.match(/class="hero__media"/g) || []).length;
      const route = routeOfFile(rel);
      if (!mapped.has(route) && n) bad.push(`${rel}: a photo slot it was not given`);
      if (mapped.has(route) && n !== 1) bad.push(`${rel}: ${n} photo slots`);
      if (n) {
        const start = html.indexOf('<section class="hero');
        const at = html.indexOf('class="hero__media"');
        if (start < 0 || at < start || at > html.indexOf('</section>', start)) bad.push(`${rel}: the slot is outside the hero`);
        if (!/<div class="hero__media"><img src="[^"]+" alt="[^"]*" width="\d+" height="\d+"/.test(html)) bad.push(`${rel}: the photo has no alt or size`);
      }
    }
    assert.deepEqual(bad, []);
  });
  test('every route data/hero-photos.json maps is a built page (no photo dropped for a route with no page)', () => {
    const { routeOfFile } = require('../scripts/lib/site-urls');
    const built = new Set(pages.map((f) => routeOfFile(path.relative(BUILD, f))));
    assert.deepEqual(Object.keys(DATA.photos).filter((r) => !built.has(r)), []);
  });
});
