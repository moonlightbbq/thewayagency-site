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
  'after-car-accident-kentucky.html': 'e019144c5878fe74dce98ee227932a8b345ecb1dc29fb6db38e1c95c5ab68052',
  'bundling-home-auto.html': '1bfac26e582a56342e0f790a431790591bbae69dbf105b0dd514eafa8cb4042b',
  'cyber-safety.html': 'b62c057a5b5ccae22d2e36b02437d1db4ed845496a5726398ae796fbe247ffc2',
  'earthquake-insurance.html': '7f3d04c6a8979263fed7d037cc4227a51269e6e13db434b61138ee54ebacb078',
  'home-vs-landlord-insurance.html': '6ad972b3a11394da51444f0eeec5761b88c8e87b388f1bb52361c293eb71840d',
  'index.html': '6220357f12e6edaaaf81da393fe566eeb2ce8febce993c1e7118b7a7e583bc3a',
  'landlord-insurance.html': '63302939cfe11c9199616b5729a1c68ba270945674d6f51527ca3c7c722dfd0f',
  'medicare-enrollment-guide.html': 'ddc5b26fd61c5bb5f6d70afca68be89950c0c4453bf139f2f5996f3443f26ebc',
  'pet-insurance-guide.html': 'd539aee4cdf822ff2cea418f350aba984d11ded55fcf537e3f3680a7f22136e9',
  'tornado-season.html': '0d966e0269280103dd9578921b2d0da241ad3c22c53ec4f7e1959a8a93e44410',
  'understanding-deductibles.html': '6da2c3246ee9b7c6b824d2a967a1c41fecc959a79d7fc68b9bff92112b224d94',
  'winter-storm.html': '286d05e6062c8aefe04ad9ff26d96559318619411a52b768f05fee172c81b4eb',
  'workers-comp-kentucky.html': 'a9d4f214cc0dba88ef71d6063e8a8b955009fb1fbca379455e7bcc56acdb6356',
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
