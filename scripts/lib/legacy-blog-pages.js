/**
 * The hand-made blog pages in src/pages/blog/, frozen (sage-server BL-07,
 * AIA-018).
 *
 * scripts/builders/blog-helpers.js copyBlogPages copies these into build/blog/
 * as they are. They pass none of the gates a markdown post passes (the content
 * calendar, a reviewer's hold, the signed review credit, the front-matter
 * checks of blog-content-guard.js), so any new or edited page there would
 * publish whatever it says, including a "Reviewed by <a licensed agent>"
 * byline and a JSON-LD reviewedBy nobody approved, at any /blog/<name>.html
 * URL, around a hold on the post of that name. The set is therefore frozen:
 * the build copies a page only when its name is listed here and its bytes hash
 * to the listed sha256, and fails otherwise. None of these pages makes a review
 * claim (tests/blog-byline-honesty.test.js keeps it so).
 *
 * New posts are markdown in src/blog/ (src/blog/README.md). Editing one of
 * these pages is a deliberate code change: update its hash here in the same
 * commit (the build's error message prints the new one). SAGE never writes
 * here: AI file blocks can only reach src/, and sage-server
 * hive/lib/parse-file-blocks.js refuses src/pages/blog/ as well as src/blog/.
 *
 * The hash is of the file with CRLF line endings read as LF, so a Windows
 * checkout builds the same.
 */
'use strict';

const crypto = require('crypto');

const LEGACY_BLOG_PAGES = Object.freeze({
  'after-car-accident-kentucky.html': '63bed3390b561242caa997db4e41145f205023facd3dad5a943e74cf737ff40d',
  'bundling-home-auto.html': '2b9101e9bd49fb4be503060abd1817b1c2c0de203ac126c715ed874c2d01b5dc',
  'cyber-safety.html': 'a86e0a74520d10affde05ac067ef6d2c777a0eddfd6bb5e2bf4e12b72b6dffd6',
  'earthquake-insurance.html': '65b53033de4d8279a21535d8df5be90755f417d93f03bd0e8dd6b7ca3a44480a',
  'home-vs-landlord-insurance.html': '92550eeda0d30c93d9bdf33b4fd3b53edad6156f4066be5ec859597e2988bdd4',
  'index.html': '42e80205c11ae0811841734ef62b7ff6f75edad71c4f678f1a277a9d376bc3e9',
  'landlord-insurance.html': '44c4305d7007f7d1c28094739cdab14dab646876970ec70974117a064150694f',
  'medicare-enrollment-guide.html': '4362853a2c2e473589b4ffdd09cf771a76b6ac3934f7e979484651bb61da2a63',
  'pet-insurance-guide.html': '029ab7005cf976abf473acd54b9dff445fe14461c4ccf622cd2efa6e7acddabe',
  'tornado-season.html': '9cd8c2b63504d984f91cbad0e4ccbf92470f3de22d68f2078b45f63b9367d66f',
  'understanding-deductibles.html': 'c2f8a86332cefac7f9d454748d3924b9cc5990e914338870781717b6ba4c6e13',
  'winter-storm.html': '1a1cac4690e8e356a498228b48df28496e50b14b3889dd3ebe98dbfd9e469a1a',
  'workers-comp-kentucky.html': '3d219c4f765a051e2a43a09084ebca010a3ce80305f689c7e1b38bc6b8318e65',
});

// Each hand-made page's category for the blog index filters (VIS-16): the
// line of the coverage page it links as "Related coverage". A hand-made page
// has no front matter, and four of these have no calendar fields that name a
// product either, so without this they were in no filter.
const LEGACY_BLOG_CATEGORIES = Object.freeze({
  'after-car-accident-kentucky.html': 'personal',
  'bundling-home-auto.html': 'personal',
  'cyber-safety.html': 'commercial',
  'earthquake-insurance.html': 'personal',
  'home-vs-landlord-insurance.html': 'personal',
  'landlord-insurance.html': 'personal',
  'medicare-enrollment-guide.html': 'health',
  'pet-insurance-guide.html': 'personal',
  'tornado-season.html': 'personal',
  'understanding-deductibles.html': 'personal',
  'winter-storm.html': 'personal',
  'workers-comp-kentucky.html': 'commercial',
});

// Each hand-made page's author, as its byline names them (data/team.json
// slugs), so its card on the blog index names the same person (VIS-16). The
// Medicare guide's held byline names Sheilia Royal without an anchor.
const LEGACY_BLOG_AUTHORS = Object.freeze({
  'after-car-accident-kentucky.html': 'audrey-lillpop',
  'bundling-home-auto.html': 'audrey-lillpop',
  'cyber-safety.html': 'kelly-mccallister',
  'earthquake-insurance.html': 'kelly-mccallister',
  'home-vs-landlord-insurance.html': 'sheilia-royal',
  'landlord-insurance.html': 'sheilia-royal',
  'medicare-enrollment-guide.html': 'sheilia-royal',
  'pet-insurance-guide.html': 'audrey-lillpop',
  'tornado-season.html': 'audrey-lillpop',
  'understanding-deductibles.html': 'kelly-mccallister',
  'winter-storm.html': 'audrey-lillpop',
  'workers-comp-kentucky.html': 'kelly-mccallister',
});

/** sha256 hex of a page's text, CRLF read as LF. */
function legacyPageHash(content) {
  const text = Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
  return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

/**
 * Why a file in src/pages/blog/ must not be copied into build/blog/, or null.
 * @param {string} file     the file name
 * @param {string|Buffer} content
 */
function legacyPageProblem(file, content) {
  if (!Object.prototype.hasOwnProperty.call(LEGACY_BLOG_PAGES, file)) {
    return `src/pages/blog/${file} is not one of the frozen hand-made blog pages (scripts/lib/legacy-blog-pages.js): a new post is markdown in src/blog/, where the review gate applies`;
  }
  const got = legacyPageHash(content);
  if (got !== LEGACY_BLOG_PAGES[file]) {
    return `src/pages/blog/${file} changed (sha256 ${got}, frozen ${LEGACY_BLOG_PAGES[file]}): a hand-made blog page passes no review gate, so an edit must update its hash in scripts/lib/legacy-blog-pages.js deliberately`;
  }
  return null;
}

module.exports = { LEGACY_BLOG_PAGES, LEGACY_BLOG_CATEGORIES, LEGACY_BLOG_AUTHORS, legacyPageHash, legacyPageProblem };
