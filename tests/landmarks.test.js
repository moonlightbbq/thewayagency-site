/**
 * The H1 and the hero sit inside <main id="main"> (A11Y-08): "Skip to main
 * content" and the main landmark land on the page title and the hero's quote,
 * call and text buttons, not below them.
 *
 * Reads the hand-made pages in src/ and the whole build/ that `npm test` makes
 * first (tests/helpers/build-for-tests.js), so every generator (pages.js,
 * generate-blog.js) and every hand-made page is covered.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { landmarkProblems } = require('../scripts/lib/landmarks');
const { extractMain } = require('../scripts/snapshot-legal-pages');

const ROOT = path.join(__dirname, '..');
const NAV = '<nav class="nav"><div class="nav__links" id="navLinks"></div></nav>';
const HERO = '<section class="hero"><div class="hero__content"><h1 class="hero__title">T</h1></div></section>';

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

describe('landmarkProblems', () => {
  test('a hero before <main> fails; inside <main> passes', () => {
    assert.deepEqual(landmarkProblems(`<body>${NAV}${HERO}<main id="main"><p>x</p></main></body>`),
      ['the <h1> sits outside <main>', 'the hero sits outside <main>']);
    assert.deepEqual(landmarkProblems(`<body>${NAV}<main id="main">${HERO}<p>x</p></main></body>`), []);
  });

  test('main needs the skip-link id, must close, and appear once', () => {
    assert.deepEqual(landmarkProblems(`${NAV}<main>${HERO}</main>`), ['<main> has no id="main" (the skip link target)']);
    assert.deepEqual(landmarkProblems(`${NAV}<main id="main">${HERO}`), ['<main> is never closed']);
    assert.deepEqual(landmarkProblems(`${NAV}${HERO}`), ['expected one <main>, found 0']);
  });

  test('an <h1> inside a script string or a comment does not count; pages without the site nav are not checked', () => {
    assert.deepEqual(landmarkProblems(`${NAV}<script>var s = '<h1>x</h1>';</script><!-- <h1> --><main id="main"><h1>T</h1></main>`), []);
    assert.deepEqual(landmarkProblems('<body><h1>Standalone card</h1></body>'), []);
  });
});

describe('every page keeps its H1 and hero inside <main>', () => {
  test('hand-made pages in src/', () => {
    const files = htmlFiles(path.join(ROOT, 'src'));
    assert.ok(files.length > 30);
    for (const f of files) assert.deepEqual(landmarkProblems(fs.readFileSync(f, 'utf8')), [], path.relative(ROOT, f));
  });

  test('every built page (generators included)', () => {
    const files = htmlFiles(path.join(ROOT, 'build'));
    assert.ok(files.length > 150, `build/ has ${files.length} pages`);
    let withHero = 0;
    for (const f of files) {
      const html = fs.readFileSync(f, 'utf8');
      if (html.includes('class="hero')) withHero++;
      assert.deepEqual(landmarkProblems(html), [], path.relative(ROOT, f));
    }
    assert.ok(withHero > 100, `${withHero} built pages have a hero`);
  });
});

describe('legal archive comparison (scripts/snapshot-legal-pages.js)', () => {
  test('moving the hero into <main> is not a content change; a wording change still is', () => {
    const body = '\n    <section class="section"><p>Policy text.</p></section>\n  </main>';
    const before = `<section class="hero"><h1>Privacy Policy</h1></section>\n  <main id="main">${body}`;
    const after = `<main id="main">\n  <section class="hero"><h1>Privacy Policy</h1></section>${body}`;
    assert.equal(extractMain(after), extractMain(before));
    assert.notEqual(extractMain(after.replace('Policy text.', 'New policy text.')), extractMain(before));
  });
});
