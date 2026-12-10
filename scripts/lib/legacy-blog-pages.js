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
 *
 * 2026-12 (site review DES-04, VIS-02): every page's hero wrapper moved to the
 * shared hero markup (hero--article / hero--utility, no gradient layers). The
 * hero text, the byline and the article are unchanged; the hashes below are
 * of those markup-only edits. Round 2: the hero label of every post but the
 * Medicare one became '<a href="/blog/">Blog</a> / <line>', the link back to
 * the blog the generated posts carry (the line text itself is unchanged; the
 * Medicare post waits on the licensed health signer, PR #63). Round 3: that
 * label sits in one <span class="hero__eyebrow-text"> with a spaced separator,
 * so it wraps as one line of type on a phone (markup only, same words).
 */
'use strict';

const crypto = require('crypto');

const LEGACY_BLOG_PAGES = Object.freeze({
  'after-car-accident-kentucky.html': '2e9eaa33aad2603af8fe5dc0de6b01b66789c8a6463b37619ace338832234549',
  'bundling-home-auto.html': 'afd3af7cb291e7f413458f7209145ade7d3f8672458d50caa51db3904c0f27f6',
  'cyber-safety.html': '0635b56f21f7da643cc7f85031dd8829fc54c42dd20fbdfdcf007dbd34872f2d',
  'earthquake-insurance.html': 'd6f1f2b50b89f94a11639c68cdc2ad6ce5e18f4b5e7263385a6f9742b15f6c8b',
  'home-vs-landlord-insurance.html': 'b1d448a436825b4e7b4ad0353558e62f0700f3d34ea3bca72323602892d6eddd',
  'index.html': 'edd68d38a138624ce59a1700ab9660658349c73d0421d6f8f76773ff27c36635',
  'landlord-insurance.html': 'ac075d776e8784232e4bd38df3fe161515ef0d1b9d9852611bc5a61446dcabd6',
  'medicare-enrollment-guide.html': '60469539f80e954ef82ddef19ef4ac90315a9f48c3eea47bdacc4cfc84523958',
  'pet-insurance-guide.html': '573d46fad1854d61d49a60e8db0e8d81479345e763a3fe8fc49a731bbd3c7326',
  'tornado-season.html': '5769adb1e59b5cdb584b5ff0cfd768f6caa039e1a05254b0bf0e638c456d26bf',
  'understanding-deductibles.html': '8907c9b33d1872331b1a4a4a0c3ebbe14bd4bf3bd5f64157e82df43cd7cba40b',
  'winter-storm.html': 'f3a0f44e2b16832d6556f6ec5d1868868f3b1ffb8ca4dba3e396d29c9e548cd4',
  'workers-comp-kentucky.html': '92cc12bbd88662a2125a9076ef6e42cc7f2ef48697107559ee6017bfa2b8a4fc',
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
