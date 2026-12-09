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
  'after-car-accident-kentucky.html': 'a89061183877e3f223eb10154d4971dbdbc5dd8ee9cc4b5795c6b35032e6e225',
  'bundling-home-auto.html': '49bfc884c4d324cdb24b31c51fc82ed5135f37bfcf4a24d7ec2d4000e64622b4',
  'cyber-safety.html': 'a60be9afae66940f29ff54a112bfdb7e5d1058fc53d4ff64187602fcb752fc38',
  'earthquake-insurance.html': 'eb76f5baaf08304341786174ebea816875156208685b358bafe5da8548d56357',
  'home-vs-landlord-insurance.html': 'a1d9f951dbdc55720f3be9dde91cdcfcde454030ab2c51639c38f78803d4e9ec',
  'index.html': 'fe155b44b01c2866bb83fee4d674dd14345489965c22927dcd268051bc387b05',
  'landlord-insurance.html': 'be8807cf8ac4bde298c474dddbe1abb4836396afc15558bab4589915e3ea8f43',
  'medicare-enrollment-guide.html': '433117d25f15dd9b56c305dcfc0a35d0f1932a6fd475eb1ce77f6ae4f0462a30',
  'pet-insurance-guide.html': '4d41446bc1252a9b2e16165c3a1f34a48baccd88041a22cd62151f58a558f2a1',
  'tornado-season.html': '15325e8fddd31d4c0a866717f242ad9f300d45913ed614475c9d722988a0ab95',
  'understanding-deductibles.html': 'f18931b151df27dbb8c2054d8aef2c00da48ba34d51baed4933bf09ccc5ff8c0',
  'winter-storm.html': '86b61380c87d59bddf5751e6e68fbee8ab90de126270de503c54a3bcb79c90e1',
  'workers-comp-kentucky.html': '74b32aafbcf3e522a280b9ec1a27dbb5e3bff5fa251b58981e190a5b7823794a',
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
