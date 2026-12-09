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
  'after-car-accident-kentucky.html': '943efd9e50bc9311d003ffa0909ca1750958a7abea91fb4096c557ca78baa85f',
  'bundling-home-auto.html': '821abd3dd380b12b533331da62c16901e8b73d567fb48046886e27119b7c4c8b',
  'cyber-safety.html': '623db8baa364d5563ed922c74658109cf16dabfaee15fa39db2976910256996d',
  'earthquake-insurance.html': 'e2e89ff0c01e7447c20610fbba75fabbe29f4390c5146efd6f64b606cf85c7e6',
  'home-vs-landlord-insurance.html': 'e7ce5f6164d8962dfbe1da6ad9f8c3b8657fa020fe5cd491b8dbbed5d1e50558',
  'index.html': '14b3863e69652da5fdf393ce187f2cc02a1a50a0cfe17b14966aab795c278257',
  'landlord-insurance.html': '5ac8f69bb283a89142f92daf5bf5578c38ec0cb5f4202e7277faca3226a32a18',
  'medicare-enrollment-guide.html': 'c9c511e92e105a289fa1996238cc4e80f5ede4951ccb2a1c173adf0d95ccac28',
  'pet-insurance-guide.html': '96bc9ab9c89f73cc299469d8b960975f25301c70d198fd82e181b1f3bf5c4809',
  'tornado-season.html': '0e96826418840f48847c046abe5008efac1ce97a9bac8b42a2e9740c97e6b101',
  'understanding-deductibles.html': '520a3f465e08eb29514dbf653abc4e734e65a59b64d191fb166ced45939073d4',
  'winter-storm.html': '3574d641cfbf9d9634dfb71d63a84929243142c545c75bb93cced5ff81e974c0',
  'workers-comp-kentucky.html': '77c226a0a352f7eaef09adceff3c44bd028e721a354e3373c99c55e7fda9ca7d',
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
