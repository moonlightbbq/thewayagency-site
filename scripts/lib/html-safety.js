'use strict';
/**
 * Output encoding for the page builders (security lap 2026-11: L7b-02, L5c-02).
 *
 * Every page scripts/builders/pages.js writes from data/*.json goes to
 * production on the agency's own origin, beside the intake and quote forms,
 * under a CSP that still allows 'unsafe-inline'. The data files are edited by
 * people and by SAGE (AI data_edits, the content queue), so a value in them is
 * text, never markup, unless this file says otherwise:
 *
 *   - escHtml(value)       text in an element or a quoted attribute;
 *   - jsonLd(value)        a JSON-LD <script> body (no "</script>" breakout);
 *   - sanitizeInlineHtml() the few fields that carry links on purpose
 *                          (MARKUP_FIELDS), through a strict allowlist;
 *   - dataMarkupProblems() what scripts/validate-build.js fails on: markup in a
 *                          text field, or a markup field the allowlist changes.
 *
 * SAGE refuses markup in a data edit at the source (sage-server, Hive edit
 * policy). This is the site's own defence in depth: a bad value that gets past
 * that check is still printed as text, and CI goes red on it.
 *
 * Dependency-free: validate-build.js runs on Node 18 without npm ci.
 */
const fs = require('fs');
const path = require('path');

// A character reference already in the data ("Don&#39;t" in testimonials.json)
// stays as it is, so it still reads as the character. A reference can never
// open a tag or end an attribute, so keeping it is safe.
const CHAR_REF = /&(?=(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/;

/** Text for an element body or a quoted attribute value. null/undefined -> ''. */
function escHtml(value) {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/&/g, (m, i, s) => (CHAR_REF.test(s.slice(i)) ? '&' : '&amp;'))
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * JSON for a <script type="application/ld+json"> body. '<', '>' and '&' are
 * written as \u escapes (the same JSON), so no value can close the script
 * element or open a comment in it; U+2028/U+2029 likewise.
 */
function jsonLd(value, space) {
  return escJsonText(JSON.stringify(value, null, space));
}

/** The same escaping for JSON text already made with JSON.stringify. */
function escJsonText(json) {
  return String(json)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// ─── Allowlist sanitiser (fields that carry links on purpose) ──────────────

const ALLOWED_TAGS = new Set(['a', 'strong', 'em', 'p', 'ul', 'ol', 'li', 'br']);
// One tag: name, then attributes (quoted, unquoted or bare), then > or />.
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** An attribute value as the browser reads it (the few references that matter for a URL). */
function decodeRefs(v) {
  return String(v).replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);?/g, (m, ref) => {
    if (ref[0] === '#') {
      const code = /^#[xX]/.test(ref) ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', sol: '/', tab: '\t', newline: '\n' }[ref.toLowerCase()];
    return named === undefined ? m : named;
  });
}

/**
 * A link the sanitiser keeps: https:, or site-relative ("/x", never "//x" or
 * "/\x", which browsers read as another host). No whitespace, controls,
 * quotes or angle brackets anywhere.
 */
function safeHref(raw) {
  const v = decodeRefs(raw);
  if (/[\u0000- \u007f"'<>\\`]/.test(v)) return null;
  if (/^https:\/\/[^/]/i.test(v)) return v;
  if (/^\/(?![/\\])/.test(v)) return v;
  return null;
}

/**
 * Markup from data, allowlist only: a, strong, em, p, ul, ol, li, br; on <a>
 * only href (https: or site-relative); no other attribute (no on*, no style,
 * no class), no comment. Anything else is printed as text.
 * Returns { html, problems }: problems lists what was dropped or escaped, so
 * validate-build can refuse a value instead of shipping a changed one.
 */
function sanitizeInlineHtml(value) {
  const s = value === undefined || value === null ? '' : String(value);
  const problems = [];
  let out = '';
  let last = 0;
  const text = (t) => {
    if (/[<>]/.test(t)) problems.push('"<" or ">" outside an allowed tag');
    return escHtml(t);
  };
  TAG.lastIndex = 0;
  let m;
  while ((m = TAG.exec(s)) !== null) {
    out += text(s.slice(last, m.index));
    last = TAG.lastIndex;
    const [whole, close, rawName, rawAttrs] = m;
    const name = rawName.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) {
      problems.push(`<${close}${name}> is not an allowed tag (${[...ALLOWED_TAGS].join(', ')})`);
      out += escHtml(whole);
      continue;
    }
    if (close) {
      if (rawAttrs.trim()) problems.push(`</${name}> carries attributes`);
      out += name === 'br' ? '' : `</${name}>`;
      continue;
    }
    let href = null;
    ATTR.lastIndex = 0;
    let a;
    while ((a = ATTR.exec(rawAttrs)) !== null) {
      const attr = a[1].toLowerCase();
      const val = a[2] !== undefined ? a[2] : (a[3] !== undefined ? a[3] : a[4]);
      if (name === 'a' && attr === 'href' && val !== undefined && href === null) {
        href = safeHref(val);
        if (href === null) problems.push('<a href> is not an https: or site-relative link');
        continue;
      }
      problems.push(`<${name} ${attr}> is not an allowed attribute${name === 'a' ? ' (only href)' : ''}`);
    }
    out += name === 'a' ? (href === null ? '<a>' : `<a href="${escHtml(href)}">`) : `<${name}>`;
  }
  out += text(s.slice(last));
  return { html: out, problems };
}

/** The sanitised HTML only (what the builders print). */
function safeInlineHtml(value) {
  return sanitizeInlineHtml(value).html;
}

// ─── Data guard (scripts/validate-build.js) ─────────────────────────────────

/**
 * Fields the site renders as markup on purpose; everything else in a rendered
 * data file is text. Path: file, then the JSON path with [] for any index.
 * Each is printed through safeInlineHtml() by scripts/builders/pages.js.
 */
const MARKUP_FIELDS = [
  'landing-pages.json $.cities[].context_sections[].body',
  'landing-pages.json $.counties[].context_sections[].body',
];

/**
 * Data files no builder renders, and why. Every other data/*.json file is
 * scanned whole, so a new data file is checked until it is listed here.
 */
const NOT_RENDERED = {
  'content-backlog.json': 'SAGE topic queue; no page renders it (its target pages are checked by redirect-targets.js)',
  'blog-writing-baseline.json': 'blog-writing guard counts',
  'blog-writing-exceptions.json': 'blog-writing guard exceptions',
};

/**
 * Data files only some keys of which are rendered: only those keys are scanned.
 * content-calendar.json carries SAGE's research briefs and notes (never
 * rendered); scripts/generate-blog.js prints titles, descriptions, categories
 * and slugs, encoded.
 */
const RENDERED_KEYS = {
  'content-calendar.json': new Set(['title', 'description', 'category', 'slug', 'author', 'author_title', 'default_author', 'default_author_title', 'reviewer', 'display_date']),
};

// What a rendered text field may not contain.
const TEXT_RULES = [
  [/[<>]/, '"<" or ">"'],
  [/javascript\s*:/i, '"javascript:"'],
  [/vbscript\s*:/i, '"vbscript:"'],
  [/(^|[\s"'\/;])on[a-z]+\s*=/i, 'an on*= event-handler pattern'],
];

/** Problems in one data value (exported for tests and for SAGE-side reuse). */
function textValueProblems(value) {
  const v = decodeRefs(String(value));
  return TEXT_RULES.filter(([re]) => re.test(v)).map(([, what]) => what);
}

/**
 * Problems in data/*.json: a rendered text field holding markup or a script
 * pattern, or a MARKUP_FIELDS value the allowlist would change. Each problem
 * names the file and the JSON path, never the value (CI logs are public).
 * @param {string} dataDir  the data directory (data/ of the repo by default)
 */
function dataMarkupProblems(dataDir) {
  const problems = [];
  const names = fs.readdirSync(dataDir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort();
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(NOT_RENDERED, name)) continue;
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8')); } catch (e) {
      problems.push(`${name}: not valid JSON (${e.message})`);
      continue;
    }
    const onlyKeys = RENDERED_KEYS[name] || null;
    const walk = (v, p, key) => {
      if (Array.isArray(v)) { v.forEach((x) => walk(x, `${p}[]`, key)); return; }
      if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (k.startsWith('_')) continue; // _doc / _comment: documentation, never rendered
          walk(x, `${p}.${k}`, k);
        }
        return;
      }
      if (typeof v !== 'string') return;
      if (onlyKeys && !onlyKeys.has(key)) return;
      const field = `${name} ${p}`;
      if (MARKUP_FIELDS.includes(field)) {
        const { problems: ps } = sanitizeInlineHtml(v);
        for (const q of ps) problems.push(`${field}: markup outside the allowlist: ${q}`);
        return;
      }
      for (const what of textValueProblems(v)) problems.push(`${field}: ${what} in a text field (the site prints it as text; only ${MARKUP_FIELDS.join('; ')} may carry links)`);
    };
    walk(doc, '$', null);
  }
  return problems;
}

module.exports = {
  escHtml,
  jsonLd,
  escJsonText,
  sanitizeInlineHtml,
  safeInlineHtml,
  safeHref,
  textValueProblems,
  dataMarkupProblems,
  MARKUP_FIELDS,
  NOT_RENDERED,
  RENDERED_KEYS,
  ALLOWED_TAGS,
};
