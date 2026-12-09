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
  'after-car-accident-kentucky.html': 'd06d0eb3896c15297aa468c685dbcfcbce86bc20c4b8c411d5a8e71608d16b0a',
  'bundling-home-auto.html': 'a1536687c1a6e3907b266cabc3ada458e6daf923fb250b8c9cb8b03f46a4852d',
  'cyber-safety.html': 'fed0b43789e19044564330c16f9f1ce612206a4c7010cee6475d16d15ee4f645',
  'earthquake-insurance.html': '1670cf57ead7d95e139bd1ae6074c0e145bb3c2cfa9c852080b130f73e9b48ae',
  'home-vs-landlord-insurance.html': '5172bb34aa6760367cac6442c2efb023ddb34d3aca61ec7642a1860d8a310854',
  'index.html': '14b3863e69652da5fdf393ce187f2cc02a1a50a0cfe17b14966aab795c278257',
  'landlord-insurance.html': 'f916ed2a90c4b523204229b3bb5310e1d0f06c812a3e301158200247813def04',
  'medicare-enrollment-guide.html': 'c9c511e92e105a289fa1996238cc4e80f5ede4951ccb2a1c173adf0d95ccac28',
  'pet-insurance-guide.html': '78ec088cdf99867e666464552b9e70033949ec552007383a95d25f64ce258592',
  'tornado-season.html': '29f226388496717b05ee1172d9cb695f65c0a0d56fe8d103f39a18ca0e8cbfb5',
  'understanding-deductibles.html': '988cc8628dbf412c860c8bedb8d455757c25892ec268aa09b5d08ef3db5cef33',
  'winter-storm.html': 'b2856603aa26f21154ca2c86de2a5caf0aae96065c0f548329ee8392e11c0527',
  'workers-comp-kentucky.html': '6acd193cebf59dd10feea270c9a306f0b4456f8a2679102a98000f71f359fdc7',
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

module.exports = { LEGACY_BLOG_PAGES, LEGACY_BLOG_CATEGORIES, legacyPageHash, legacyPageProblem };
