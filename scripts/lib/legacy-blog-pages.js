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
  'after-car-accident-kentucky.html': '9d7513786a3d5ecd6126d56aeb2d4f40eabd8f356166e54175785d4e8947cddf',
  'bundling-home-auto.html': '1748476944b863f4fe2e9da45a23b7581043ecb4bb0710ea3be6ab17cf8be0bb',
  'cyber-safety.html': '96b354082162b24990b97dad4bca76b65768793e79f0cb1e1881df9063df8911',
  'earthquake-insurance.html': 'd561c4f0dcf62422e520e36360385f86fab4ed19d27a6011fff1586626ff652e',
  'home-vs-landlord-insurance.html': '5385058a1013381be6fb676436c914fdef6a6ec692deb07ad4492ce797157b2f',
  'index.html': '8bfe376f2788769c97875774ef2f15b74ade80fb8883c92cbb6c338c228e4e46',
  'landlord-insurance.html': 'cce3e9202d0d537b431cbe955fcde7aec4b86648a2917626f96fc2512cae915a',
  'medicare-enrollment-guide.html': '8edbd6f2ef4d40f4f562004b1850250d9be95a17bf4f491ac8d7a296938c78b4',
  'pet-insurance-guide.html': '67ea62c9d02969ce6b955d5071642165c33e86d91e043057220cb49866f1dd2b',
  'tornado-season.html': '17ee8790e84275021b32807124d88d40e04f33afb86987010797a2fefd0c13c6',
  'understanding-deductibles.html': 'fe617fd997a6449e0281d385187be1dd676a3a95ccc6ea2030b8465fa3b0e442',
  'winter-storm.html': 'ceeca109e7f8988a1ac8fcd09a5aa88cd40f68c8ce684b62c4dcc6c8b09472b0',
  'workers-comp-kentucky.html': '95a5f5b01049d8ec75416705b75e7fd94bdbbe07da644c690311201f86c994f1',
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
