/**
 * Strict Content-Security-Policy for the pages that handle tokens, PII or
 * sign-in: /portal/*, /partner/*, /login and /intake/* (security lap 2026-11,
 * L7a-06).
 *
 * The site-wide policy in _headers (/*) allows script-src 'unsafe-inline' and
 * all of https://cdn.jsdelivr.net, so it stops no injected script. Each PII
 * route gets a second Content-Security-Policy in _headers. Cloudflare Pages
 * sends both (it joins repeated header values with a comma) and the browser
 * enforces both, so a script or connection must pass the site-wide policy AND
 * this one.
 *
 * This policy allows no 'unsafe-inline' script and no inline event handler.
 * Each page's own inline <script> blocks are allowed by their sha256 hash, and
 * those hashes are computed at build time from the BUILT HTML: _headers holds
 * the token INLINE_HASHES_TOKEN in each PII block, and fillPiiCsp() replaces it
 * in build/_headers. piiCspProblems() (run by build.js and validate-build.js)
 * fails when a built PII page has an inline script whose hash is not in its
 * policy, an inline on* handler, a javascript: URL, or a policy that lost a
 * rule, so an edit cannot silently break the page or bring 'unsafe-inline'
 * back.
 *
 * Known limits (see the PR):
 * - Cloudflare's Bot Management JavaScript detection, if enabled on the zone,
 *   injects a per-request inline script (/cdn-cgi/challenge-platform). It has
 *   no stable hash, so it is blocked on these four routes.
 * - /intake/ keeps GTM, GA4, Clarity and the Meta Pixel (owner decision
 *   CONV-02). The Meta Pixel is a GTM Custom HTML tag, which GTM injects as an
 *   inline script; GTM_CUSTOM_HTML_HASHES allows exactly that tag's text. If
 *   the tag changes in GTM, its hash must change here or the pixel stops on
 *   /intake/ (the form itself keeps working).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const INLINE_HASHES_TOKEN = '{{pii-inline-script-hashes}}';

const SAGE = 'https://sage.thewayagency.com';
const TURNSTILE = 'https://challenges.cloudflare.com';
const MAPS_SCRIPT = ['https://maps.googleapis.com', 'https://maps.gstatic.com'];
const MAPS_CONNECT = ['https://maps.googleapis.com', 'https://places.googleapis.com'];
const MAPS_IMG = ['https://maps.gstatic.com', 'https://maps.googleapis.com'];
const FONTS_CSS = 'https://fonts.googleapis.com';
const FONTS = 'https://fonts.gstatic.com';
const VPIC = 'https://vpic.nhtsa.dot.gov';

// /intake/ only (owner decision CONV-02 keeps its tags; TRUST-08 keeps them off
// the token and sign-in pages).
const TAG_SCRIPT = ['https://www.googletagmanager.com', 'https://*.clarity.ms', 'https://connect.facebook.net', 'https://www.googleadservices.com', 'https://googleads.g.doubleclick.net'];
const TAG_CONNECT = ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://analytics.google.com', 'https://*.g.doubleclick.net', 'https://www.google.com', 'https://www.googleadservices.com', 'https://googleads.g.doubleclick.net', 'https://*.clarity.ms', 'https://www.facebook.com', 'https://connect.facebook.net'];
const TAG_IMG = ['https://www.googletagmanager.com', 'https://*.google-analytics.com', 'https://*.g.doubleclick.net', 'https://www.google.com', 'https://googleads.g.doubleclick.net', 'https://www.facebook.com', 'https://*.clarity.ms'];
const TAG_FRAME = ['https://www.googletagmanager.com', 'https://td.doubleclick.net'];

// The GTM container's one live Custom HTML tag (GTM-MCQG9SN3, the Meta Pixel
// base code), read from the published container on 2026-11-30. GTM injects its
// <script> body as an inline script, which only its hash can allow.
const GTM_CUSTOM_HTML_HASHES = ["'sha256-N7yH2mVSYyqifCmhwToX6OlFSyZO0ByotzoDGC3z3Zg='"];

/**
 * route: the _headers path. file: the built page under build/.
 * Every directive is listed in full; nothing falls back to the site-wide one.
 */
const PII_PAGES = [
  {
    route: '/portal/*', file: 'portal/index.html',
    script: [...MAPS_SCRIPT],
    connect: [SAGE, ...MAPS_CONNECT, VPIC],
    img: [SAGE, ...MAPS_IMG],
    frame: [],
  },
  {
    route: '/partner/*', file: 'partner/index.html',
    script: [...MAPS_SCRIPT],
    connect: [SAGE, ...MAPS_CONNECT],
    img: [SAGE, ...MAPS_IMG],
    frame: [],
  },
  {
    route: '/login', file: 'login.html',
    script: [TURNSTILE],
    connect: [SAGE, TURNSTILE],
    img: [SAGE],
    frame: [TURNSTILE],
  },
  {
    route: '/intake/*', file: 'intake/index.html',
    script: [TURNSTILE, ...MAPS_SCRIPT, ...TAG_SCRIPT],
    extraHashes: GTM_CUSTOM_HTML_HASHES,
    connect: [SAGE, TURNSTILE, ...MAPS_CONNECT, ...TAG_CONNECT],
    img: [SAGE, ...MAPS_IMG, ...TAG_IMG],
    frame: [TURNSTILE, ...TAG_FRAME],
  },
];

/** The policy text for one page, with the hash token left in script-src. */
function policyTemplate(page) {
  const d = [
    "default-src 'self'",
    `script-src 'self' ${INLINE_HASHES_TOKEN} ${[...(page.extraHashes || []), ...page.script].join(' ')}`.replace(/\s+$/, ''),
    "script-src-attr 'none'",
    `style-src 'self' 'unsafe-inline' ${FONTS_CSS}`,
    `font-src 'self' data: ${FONTS}`,
    `img-src 'self' data: ${page.img.join(' ')}`,
    `connect-src 'self' ${page.connect.join(' ')}`,
    `frame-src ${page.frame.length ? page.frame.join(' ') : "'none'"}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return d.join('; ');
}

const JS_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module', 'text/ecmascript', 'application/ecmascript']);

/**
 * Every inline script element in `html` that a browser would run, as its exact
 * text. The HTML parser turns CRLF into LF before a browser hashes the text.
 */
function inlineScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/\ssrc\s*=/i.test(attrs)) continue;
    const t = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
    if (!JS_TYPES.has(t ? t[1].toLowerCase() : '')) continue;
    out.push(m[2].replace(/\r\n?/g, '\n'));
  }
  return out;
}

function sha256(text) {
  return `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
}

/** Sorted, de-duplicated hash sources for a page's inline scripts. */
function inlineHashes(html) {
  return [...new Set(inlineScripts(html).map(sha256))].sort();
}

/** The _headers line for one page, as it sits in the repo (hash token in place). */
function headersLine(page) {
  return `  Content-Security-Policy: ${policyTemplate(page)}`;
}

/** The CSP value for a route in a _headers text (the PII block, not /*), or null. */
function policyFor(headersText, route) {
  const lines = headersText.split('\n');
  let inBlock = false;
  for (const line of lines) {
    if (/^\S/.test(line)) { inBlock = line.trim() === route; continue; }
    if (inBlock) {
      const m = /^\s+Content-Security-Policy:\s*(.+)$/.exec(line);
      if (m) return m[1].trim();
    }
  }
  return null;
}

function parsePolicy(value) {
  const out = {};
  for (const d of value.split(';')) {
    const [name, ...src] = d.trim().split(/\s+/);
    if (name) out[name.toLowerCase()] = src;
  }
  return out;
}

/**
 * Replace the hash token in each PII block of build/_headers with the hashes of
 * that page's built inline scripts. Returns { headers, filled: [{route, hashes}] }.
 */
function fillPiiCsp(headersText, readBuilt) {
  let text = headersText;
  const filled = [];
  for (const page of PII_PAGES) {
    const html = readBuilt(page.file);
    const tmpl = policyTemplate(page);
    const line = `  Content-Security-Policy: ${tmpl}\n`;
    if (html == null || text.split(line).length !== 2) continue; // piiCspProblems reports it
    const hashes = inlineHashes(html);
    const policy = tmpl.replace(INLINE_HASHES_TOKEN, hashes.join(' ')).replace(/  +/g, ' ');
    text = text.replace(line, `  Content-Security-Policy: ${policy}\n`);
    filled.push({ route: page.route, hashes });
  }
  return { headers: text, filled };
}

/**
 * Problems with the built PII pages against the BUILT _headers. Empty means
 * every PII route has its strict policy, every inline script on its page is
 * hashed in it, and the page has no inline handler or javascript: URL.
 */
function piiCspProblems(builtHeaders, readBuilt) {
  const problems = [];
  if (builtHeaders.includes(INLINE_HASHES_TOKEN)) problems.push(`_headers still holds ${INLINE_HASHES_TOKEN}: the build did not fill the PII CSP hashes`);
  for (const page of PII_PAGES) {
    const where = `${page.route} (${page.file})`;
    const html = readBuilt(page.file);
    if (html == null) { problems.push(`${where}: built page missing`); continue; }
    const value = policyFor(builtHeaders, page.route);
    if (!value) { problems.push(`${where}: no Content-Security-Policy block in _headers`); continue; }
    const p = parsePolicy(value);
    const script = p['script-src'] || [];
    if (script.includes("'unsafe-inline'") || script.includes("'unsafe-eval'")) problems.push(`${where}: script-src allows 'unsafe-inline' or 'unsafe-eval'`);
    if (script.some((s) => /^https:\/\/cdn\.jsdelivr\.net\/?$/.test(s) || s === 'https:' || s === '*')) problems.push(`${where}: script-src allows a whole CDN or scheme`);
    if (JSON.stringify(p['script-src-attr']) !== JSON.stringify(["'none'"])) problems.push(`${where}: script-src-attr must be 'none'`);
    if (JSON.stringify(p['frame-ancestors']) !== JSON.stringify(["'none'"])) problems.push(`${where}: frame-ancestors must be 'none'`);
    if (JSON.stringify(p['object-src']) !== JSON.stringify(["'none'"])) problems.push(`${where}: object-src must be 'none'`);
    const expected = policyTemplate(page).replace(INLINE_HASHES_TOKEN, inlineHashes(html).join(' ')).replace(/  +/g, ' ');
    for (const h of inlineHashes(html)) {
      if (!script.includes(h)) problems.push(`${where}: inline script ${h} is not in its script-src (edit the page, then rebuild)`);
    }
    if (value !== expected) problems.push(`${where}: Content-Security-Policy differs from scripts/lib/pii-csp.js (expected: ${expected})`);
    const handlers = html.match(/<[a-z][^>]*\son[a-z]+\s*=\s*["'][^>]*>/gi) || [];
    // Also catches handlers inside markup the page's scripts build as strings.
    const inScript = html.match(/\son[a-z]+\s*=\s*\\?["']/gi) || [];
    if (handlers.length || inScript.length) problems.push(`${where}: inline event handler (${(handlers[0] || inScript[0]).slice(0, 80)}): blocked by the CSP; use addEventListener / data-action`);
    if (/\b(href|src|action)\s*=\s*["']\s*javascript:/i.test(html)) problems.push(`${where}: javascript: URL, blocked by the CSP`);
  }
  return problems;
}

function readBuiltFrom(buildDir) {
  return (rel) => {
    const f = path.join(buildDir, rel);
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  };
}

module.exports = {
  INLINE_HASHES_TOKEN,
  GTM_CUSTOM_HTML_HASHES,
  PII_PAGES,
  policyTemplate,
  headersLine,
  inlineScripts,
  inlineHashes,
  sha256,
  policyFor,
  parsePolicy,
  fillPiiCsp,
  piiCspProblems,
  readBuiltFrom,
};
