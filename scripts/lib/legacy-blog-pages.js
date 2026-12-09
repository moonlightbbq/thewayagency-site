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
  'after-car-accident-kentucky.html': '07525e020293bcef102f3726733c0e4763a530fce3948eb1714c5eb6b60f935d',
  'bundling-home-auto.html': '6f85709f48e3729aac5757747b556521024a9a35aa10b22a4106535f2506fbd7',
  'cyber-safety.html': '37f0fe9cb726e4a0fa3b23c0ee08e48e3100cad22d85c74483ea20faf0543dd3',
  'earthquake-insurance.html': 'c385e55da9ee680db82ee24636f8a1a5495fdd462bd805d3f8496ffb7a227f9b',
  'home-vs-landlord-insurance.html': 'c3682de14a3202c1362bbacafa3d0e23320b7641cd8a691de701cff0ceea9e75',
  'index.html': 'f8f223b64f8e13b9ef885c9b7617d4bd0a9a7280769e6b78cb002baafe1787ef',
  'landlord-insurance.html': '8033191a0629e5a4fb43353b21bba5cb7613d3bfde8517b3df06f0b6852b05b5',
  'medicare-enrollment-guide.html': '48ea13927a9f8e0793abb6949ab954de9b0a129f50280fa09b77fa958b3b10c3',
  'pet-insurance-guide.html': '33bdc5aae33289b2bf7e29608d32d28aacfb2dbce7ce2f4011e5cebac3bf100b',
  'tornado-season.html': 'cc63fe3420bb8542d6e7cb983b3b45196fd64f503b92aa0cdbfc9fa0a1eea286',
  'understanding-deductibles.html': 'ad1ddfc2e422e41bf5ac8a2cad0dee916642c59d11a9d0f14f4a8d9f0e0a8c52',
  'winter-storm.html': '859ca7d80daeb6a5e04b1b5c05a80da2239a7d3698102f5f31b480b79e9165df',
  'workers-comp-kentucky.html': '51113a98d0f0e1c9d67c7ac045eb62706a1cd6fdb28fd304b1107bfe5e46ad2c',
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
