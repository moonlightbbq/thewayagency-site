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
  'after-car-accident-kentucky.html': '50590317dcd409e8491b326685f3278d95ea7b9c69b7b043553d8b809dfe672e',
  'bundling-home-auto.html': 'a03372c4d7c0188211ae5b93f812c5c4d0ebc94ed7c5075d30039d89332cbedd',
  'cyber-safety.html': 'c7e4dcf4600e6c4cdc459b91de07361bf7883796ad01d4e576cb3f665515c852',
  'earthquake-insurance.html': '2bec712dfe5d787a1936399c0f815643d444aef8979b0d2083412b54310dc9e6',
  'home-vs-landlord-insurance.html': '5e6ddaa4836e6f306ad2f373bf35afd3777f8c0eacf5052b85d7d669750ed47f',
  'index.html': '14b3863e69652da5fdf393ce187f2cc02a1a50a0cfe17b14966aab795c278257',
  'landlord-insurance.html': '9d7681ca7ee4fe5f455b28f0093b24eaacef5ae884d719e69d0328b2b6bba90e',
  'medicare-enrollment-guide.html': 'c9c511e92e105a289fa1996238cc4e80f5ede4951ccb2a1c173adf0d95ccac28',
  'pet-insurance-guide.html': 'dcb5dbbb323e959d22e547c14ea7890636ba97165f9223c8ab818d5896ce6101',
  'tornado-season.html': 'a8d4cc3be588461fc840b53a4ed1dd592f028eec07dcd4ab2f443e88b5a5be76',
  'understanding-deductibles.html': 'e57b34134682ba2155b8d77ca3a4aa0c8450ee4dbce2e46534ec5567f242a35b',
  'winter-storm.html': 'bcad236aac696eb0e16cb3a1f318ba4476862eb52bbeb941ee76b57e2060c94f',
  'workers-comp-kentucky.html': 'cf9c42c41499acb9b7e9ddc9ae6d6c43f2807337daf645cf26d887c6a4c1e84e',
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

module.exports = { LEGACY_BLOG_PAGES, legacyPageHash, legacyPageProblem };
