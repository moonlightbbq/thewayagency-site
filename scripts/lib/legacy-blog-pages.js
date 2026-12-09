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
  'after-car-accident-kentucky.html': '614097925fb8a266d4ef4de14a068eefda20e0db2c08557cb4e40eb9711fafe6',
  'bundling-home-auto.html': '4c7d951a5e76e188625ed39f514c48807ab6e89c7f93b2a198b336ccb1960564',
  'cyber-safety.html': '1387dde2af53d3d6a4c9a359bfdf6647fe946f731d96a0e37c56927f0a13e222',
  'earthquake-insurance.html': 'a9ce072f5c8e91be044a5a1e7c6bd703bd9e6feb04ee97af868fc2518674c2b7',
  'home-vs-landlord-insurance.html': '386d743b37297e9c60649cf1fa6675cac4add5773dbde1e300cea910dcf7db47',
  'index.html': '14b3863e69652da5fdf393ce187f2cc02a1a50a0cfe17b14966aab795c278257',
  'landlord-insurance.html': '1e8a6f0929556e0b54f1eb13d0325a633aea553adb40bc46b32ec49139262fbf',
  'medicare-enrollment-guide.html': '3b0f37456bbafb7ee93d8410100575fa5767409baff2445383743ca579097dcd',
  'pet-insurance-guide.html': '5fb603018bfbbdaa745a368e14a391d253d67d0569a752dd22535162528fb5d9',
  'tornado-season.html': '8b8dc75cbefbefcd7c3cf6545c570a860ea3e2ac0329426b176a6795a7584e2f',
  'understanding-deductibles.html': '0673b387dcc947dc3308febe31312034d5dfa5f90b5a08d1520f991e41399dbe',
  'winter-storm.html': '2b5c46d90d1d298dcac860857d6d378c5cfaa24fce2dfe93aaf1f8a6b44167bd',
  'workers-comp-kentucky.html': 'bbda79b7239ffc4f201ec7b9f7059d8cfccc18078eaa26e65b038c2a6add052a',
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
