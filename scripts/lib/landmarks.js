'use strict';
/**
 * The page title and the hero sit inside <main>, and the floating contact
 * controls inside <aside aria-label="Quick contact"> (A11Y-08).
 *
 * "Skip to main content" targets #main, and screen-reader users jump to the
 * main landmark. When the hero (the H1 and the hero's quote, call and text
 * buttons) sat before <main>, both landed below the page title and the H1
 * belonged to no landmark at all.
 *
 * Dependency-free on purpose: CI's safe-build job runs validate-build.js on
 * Node 18 without `npm ci`. Comments and the contents of <script>, <style>,
 * <template> and <textarea> are blanked first (same length, so offsets hold),
 * so a heading inside a script string does not count.
 */

const RAW = /<(script|style|template|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi;

function blankRaw(html) {
  return String(html).replace(RAW, (m) => ' '.repeat(m.length));
}

/**
 * Problems with where a page's H1 and hero sit, as strings ([] when fine).
 * Only pages with the site chrome (the #navLinks menu and its skip link) are
 * checked; a page with neither an H1 nor a hero has nothing to check. The
 * standalone /happy-birthday card has no site nav, skip link or <main>.
 * @param {string} html
 * @returns {string[]}
 */
function landmarkProblems(html) {
  const text = blankRaw(html);
  if (!text.includes('id="navLinks"')) return [];
  const h1s = [...text.matchAll(/<h1\b/gi)].map((m) => m.index);
  const heroes = [...text.matchAll(/<section\b[^>]*\bclass="hero\b/gi)].map((m) => m.index);
  if (!h1s.length && !heroes.length) return [];
  const mains = [...text.matchAll(/<main\b[^>]*>/gi)];
  if (mains.length !== 1) return [`expected one <main>, found ${mains.length}`];
  const open = mains[0].index;
  const close = text.indexOf('</main>', open);
  if (close < 0) return ['<main> is never closed'];
  if (!/\bid="main"/.test(mains[0][0])) return ['<main> has no id="main" (the skip link target)'];
  const problems = [];
  if (h1s.some((i) => i < open || i > close)) problems.push('the <h1> sits outside <main>');
  if (heroes.some((i) => i < open || i > close)) problems.push('the hero sits outside <main>');
  return problems;
}

// The floating contact controls: the /intake/ help pill (static HTML), the
// sticky call / text / quote bar and the chat bubble (app.js makes both at run
// time inside the same aside; tests/landmarks.test.js drives app.js for those).
const FLOATING = /<([a-z]+)\b[^>]*\bclass="(?:[^"]*\s)?(intake-help-float|sticky-cta|twa-cb-bubble)(?=["\s])/gi;
const QUICK_CONTACT = /<aside\b[^>]*\baria-label="Quick contact"[^>]*>/gi;

/**
 * Floating contact controls written in a page's HTML must sit in (or be) an
 * <aside aria-label="Quick contact">, so they are not outside every landmark
 * (A11Y-08).
 * @param {string} html
 * @returns {string[]}
 */
function quickContactProblems(html) {
  const text = blankRaw(html);
  const asides = [...text.matchAll(QUICK_CONTACT)].map((m) => ({ open: m.index, close: text.indexOf('</aside>', m.index) }));
  const problems = [];
  for (const m of text.matchAll(FLOATING)) {
    const inside = asides.some((a) => a.open <= m.index && (a.close < 0 || m.index < a.close));
    if (!inside) problems.push(`the floating .${m[2]} is outside <aside aria-label="Quick contact">`);
  }
  return problems;
}

module.exports = { landmarkProblems, quickContactProblems };
