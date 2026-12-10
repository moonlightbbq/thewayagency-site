'use strict';
/**
 * Health and Medicare pages keep their pre-batch calls to action until the
 * licensed health signer acts on the health copy (sage-server PR #63). The
 * owner's rule: no Medicare or health copy changes before then.
 *
 * What is held (the site-review 'chrome' batch, VIS-15 / UX-01 / BEN-08):
 * - generated health line pages (/health/ and /health/*, Medicare included):
 *   the hero (its own quote label, no call + text pair) and the closing CTA
 *   band ('Request a Coverage Review' / 'Request a Review' and the old
 *   phone / text / email row);
 * - generated blog posts on a health topic: the closing CTA band keeps
 *   'Contact Us' and gets no call + text pair, and the mid-post quote box keeps
 *   its inline-styled 'Get a Free Quote' button.
 * The sitewide header, menu, footer, sticky bar, the <main> landmark and the
 * focus ring are not health copy and apply everywhere.
 *
 * A post is on a health topic when scripts/lib/feed-hold.js holds it (slug on
 * its list, category health or life_health, or a slug, title or tag naming
 * Medicare, Medicaid, kynect or health) or when its related page is under
 * /health/.
 *
 * REMOVE THIS FILE (its callers in scripts/builders/pages.js and
 * scripts/generate-blog.js, including injectMidPostCTA's held button, the
 * .cta-banner .contact-methods rules in src/css/leadgen.css and the hold tests
 * in tests/cta-label.test.js) when the
 * health copy is signed off, so those pages join the one CTA system.
 *
 * Dependency-free.
 */
const { feedHoldReason } = require('./feed-hold');

// Line keys of scripts/builders/pages.js (products.json lines).
const HEALTH_HELD_LINES = new Set(['health']);

/** True for a site path under /health/ (extensionless or .html). */
function isHealthPath(p) {
  return /^\/health(?:\/|\.html$|$)/i.test(String(p || '').trim());
}

/**
 * @param {{slug?: string, title?: string, category?: string, tags?: string|string[]}} meta
 * @param {string} [relatedPage] the post's related page, site-relative
 * @returns {boolean} true when the post's CTA band is held
 */
function isHealthHeldPost(meta, relatedPage) {
  return feedHoldReason(meta || {}) !== '' || isHealthPath(relatedPage);
}

module.exports = { HEALTH_HELD_LINES, isHealthPath, isHealthHeldPost };
