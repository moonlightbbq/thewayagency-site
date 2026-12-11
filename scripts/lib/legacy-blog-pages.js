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
  'after-car-accident-kentucky.html': 'f71b3c355221505c56cf1678213c7ee78a09cba68e160660b4120d4b0b01985e',
  'bundling-home-auto.html': 'f6e1de94aa63c8661d50456eb006b791b0f68a1df00bd7717689637b986a8beb',
  'cyber-safety.html': '13d41eae112c0a1fd8891a666ba91fba44010dd1723be6fcb73706a74c8f6386',
  'earthquake-insurance.html': '82d6b925d999333ce036061ae44cb1e769f8d1f6a948a19f8fdd7433e8bc494f',
  'home-vs-landlord-insurance.html': 'f7e76965ba1569d510a7d30156d84f717b36467ef9184759fff59095f9df214a',
  'index.html': '14b3863e69652da5fdf393ce187f2cc02a1a50a0cfe17b14966aab795c278257',
  'landlord-insurance.html': 'd6ad7b2986e31351d62fc868e555b5bd3cae9a50a87ab58616c4ab25c40e24eb',
  'medicare-enrollment-guide.html': 'c9c511e92e105a289fa1996238cc4e80f5ede4951ccb2a1c173adf0d95ccac28',
  'pet-insurance-guide.html': 'a78ce7319f23ed6a3cd44071089f7fd967b4ce234b632b438963ce16f9d0f428',
  'tornado-season.html': '9cd8c2b63504d984f91cbad0e4ccbf92470f3de22d68f2078b45f63b9367d66f',
  'understanding-deductibles.html': 'a5e334ac426611e08fe179e912d4632eb902a4483d369ea33341620ea3e55f92',
  'winter-storm.html': 'decf36bb0bde5d3589fa2857348cc3abbb9728a5e17949ed976b26aad7019dcb',
  'workers-comp-kentucky.html': '049e4defdd565c560303d96d4c901d97929c8f8959f5b8190ea1db39f29eef83',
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
