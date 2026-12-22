'use strict';
/**
 * Copy lint for built pages (site review 2026-12-08, VIS-14).
 *
 * The typing slips the review found in visible copy, all of which came from
 * data and templates rather than from one page:
 *   - double-period: "during a covered event.." (a summary cut that added a
 *     full stop to a sentence that already had one); an ellipsis is fine;
 *   - spaced-hyphen: "your coverage  -  at no extra cost" (a hyphen standing in
 *     for a dash). Site convention: no dash punctuation in running copy, so use
 *     a colon, comma, parentheses or a new sentence; a range takes an en dash
 *     with no spaces ("$50–$100");
 *   - shouted: "does NOT cover", "Bonds are NOT insurance" (caps for stress);
 *   - em-dash: "compare options from multiple companies — including Geico —"
 *     (the same no-dash convention: the carrier template mixed em dashes with
 *     the spaced hyphens the rest of the site used).
 *
 * Out of scope, by decision rather than by accident:
 *   - blog/ posts (generated from src/blog/*.md and the frozen hand-made posts;
 *     the blog has its own review lane);
 *   - health/ pages and the health copy they share, which wait for the
 *     licensed health signer (PR #63);
 *   - the six compliance pages (their <main> copy changes only with a Version
 *     bump; scripts/check-legal-pages.js already guards their dashes).
 *
 * Dependency-free (validate-build.js runs on Node 18 in CI).
 */

const SKIP_DIRS = ['blog/', 'health/', 'portal/', 'intake/', 'partner/', 'src/'];
const SKIP_FILES = new Set([
  'privacy.html', 'terms.html', 'disclosures.html', 'privacy-notice.html', 'ai-disclosure.html', 'information-security.html',
]);

// Held strings: each names the page, the exact text and why it stays.
const HELD = [
  {
    page: 'life/disability.html',
    text: 'when a covered health event occurs - accident',
    reason: 'the Supplemental Health summary (data/products.json health) in the related-coverage list; health copy waits for the licensed health signer (PR #63)',
  },
];

const RULES = [
  { id: 'double-period', re: /[A-Za-z0-9)"'’]\.\.(?!\.)/g },
  { id: 'spaced-hyphen', re: /[A-Za-z0-9,)%]\s+-\s+[A-Za-z0-9($]/g },
  { id: 'shouted', re: /\b(?:NOT|NEVER|ALWAYS|MUST|ONLY)\b/g },
  { id: 'em-dash', re: /—/g },
];

function decode(s) {
  return s.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&#8217;/g, "'")
    .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

/** Visible text plus the title and meta description, whitespace collapsed. */
function visibleCopy(html) {
  const metas = [...html.matchAll(/<meta\s+name="description"\s+content="([^"]*)"/gi)].map((m) => m[1]).join(' ');
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decode(`${body} ${metas}`).replace(/\s+/g, ' ');
}

function inScope(rel) {
  return !SKIP_FILES.has(rel) && !SKIP_DIRS.some((d) => rel.startsWith(d));
}

/** Problems for one built page; [] when the page is out of scope. */
function copyLintProblems(html, rel, held = HELD) {
  if (!inScope(rel)) return [];
  let text = visibleCopy(html);
  for (const h of held) if (h.page === rel) text = text.split(h.text).join(' ');
  const out = [];
  for (const { id, re } of RULES) {
    for (const m of text.matchAll(re)) {
      out.push(`${rel}: ${id} "${text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()}"`);
    }
  }
  return out;
}

/** HELD entries that no longer match their page (so stale ones get removed). */
function staleHeld(readPage, held = HELD) {
  return held.filter((h) => {
    const html = readPage(h.page);
    return html === null || !visibleCopy(html).includes(h.text);
  }).map((h) => `${h.page}: "${h.text}"`);
}

module.exports = { copyLintProblems, staleHeld, visibleCopy, inScope, HELD, RULES };
