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
 * - /intake/ keeps script-src 'self' and googletagmanager.com (owner decision
 *   CONV-02), so Cloudflare's same-origin tag gateway (/c5b0/gtm.js?id=<any>)
 *   is not blocked there; the three token/sign-in routes name exact files.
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
const SELF_SCRIPTS_TOKEN = '{{pii-same-origin-scripts}}';
const MAX_HEADER_LINE = 2000; // Cloudflare Pages _headers limit per line

// The live origin. On /portal/*, /partner/* and /login, script-src names each
// same-origin script by its exact URL instead of 'self': Cloudflare's Google
// tag gateway answers /c5b0/gtm.js?id=GTM-<anyone> from this origin, so 'self'
// would admit an attacker's GTM container to a page holding a bearer token. A
// CSP path source matches the exact path and ignores the query string.
const SITE_ORIGIN = 'https://www.thewayagency.com';
// Cloudflare's email obfuscation injects this script at the edge on pages
// that show an address (seen live 2026-11-30). If Cloudflare changes the path,
// obfuscated addresses on these pages stop decoding until it is updated here.
const CF_EMAIL_DECODE = '/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js';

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
 * noSelf: script-src lists same-origin scripts by exact URL, never 'self'.
 * selfScripts: the only same-origin script paths the built page may load (the
 *   build derives the list from the built HTML and fails on any other).
 * Every directive is listed in full; nothing falls back to the site-wide one.
 */
const PII_PAGES = [
  {
    route: '/portal/*', file: 'portal/index.html', noSelf: true, selfScripts: [],
    script: [...MAPS_SCRIPT],
    connect: [SAGE, ...MAPS_CONNECT, VPIC],
    img: [SAGE, ...MAPS_IMG],
    frame: [],
  },
  {
    route: '/partner/*', file: 'partner/index.html', noSelf: true, selfScripts: [],
    script: [...MAPS_SCRIPT],
    connect: [SAGE, ...MAPS_CONNECT],
    img: [SAGE, ...MAPS_IMG],
    frame: [],
  },
  {
    route: '/login', file: 'login.html', noSelf: true, selfScripts: ['/src/js/app.js'],
    script: [TURNSTILE],
    connect: [SAGE, TURNSTILE],
    img: [SAGE],
    frame: [TURNSTILE],
  },
  {
    // Keeps 'self' (attribution.js, Maps loader) and googletagmanager.com by
    // owner decision CONV-02, so the /c5b0/ gateway can load here: a known limit.
    route: '/intake/*', file: 'intake/index.html',
    script: [TURNSTILE, ...MAPS_SCRIPT, ...TAG_SCRIPT],
    extraHashes: GTM_CUSTOM_HTML_HASHES,
    connect: [SAGE, TURNSTILE, ...MAPS_CONNECT, ...TAG_CONNECT],
    img: [SAGE, ...MAPS_IMG, ...TAG_IMG],
    frame: [TURNSTILE, ...TAG_FRAME],
  },
];

/** The policy text for one page, with the build-time tokens left in script-src. */
function policyTemplate(page) {
  const scriptSources = `${page.noSelf ? SELF_SCRIPTS_TOKEN : "'self'"} ${INLINE_HASHES_TOKEN} ${[...(page.extraHashes || []), ...page.script].join(' ')}`.replace(/\s+$/, '');
  const d = [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    // Same list for <script> elements, so a later edit to script-src alone
    // cannot widen what an injected element may load.
    ...(page.noSelf ? [`script-src-elem ${scriptSources}`] : []),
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

/**
 * Paths (no query) of the same-origin scripts the page loads by src: relative
 * URLs and absolute ones on this site. Sorted, de-duplicated.
 */
function sameOriginScriptPaths(html, file) {
  const base = `${SITE_ORIGIN}/${file}`;
  const out = new Set();
  const re = /<script\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(html))) {
    const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    if (!src) continue;
    let u;
    try { u = new URL((src[1] ?? src[2] ?? src[3]).trim(), base); } catch { continue; }
    if (u.hostname === 'www.thewayagency.com' || u.hostname === 'thewayagency.com') out.add(u.pathname);
  }
  return [...out].sort();
}

/** The full policy for a built page: tokens replaced from its HTML. */
function expectedPolicy(page, html) {
  const self = [...new Set([...sameOriginScriptPaths(html, page.file).filter((p) => (page.selfScripts || []).includes(p)), CF_EMAIL_DECODE])]
    .sort().map((p) => SITE_ORIGIN + p).join(' ');
  return policyTemplate(page)
    .split(SELF_SCRIPTS_TOKEN).join(self)
    .split(INLINE_HASHES_TOKEN).join(inlineHashes(html).join(' '))
    .replace(/ {2,}/g, ' ');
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
    text = text.replace(line, `  Content-Security-Policy: ${expectedPolicy(page, html)}\n`);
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
  if (builtHeaders.includes(INLINE_HASHES_TOKEN) || builtHeaders.includes(SELF_SCRIPTS_TOKEN)) problems.push('_headers still holds a {{pii-...}} token: the build did not fill the PII CSP');
  builtHeaders.split('\n').forEach((line, i) => {
    if (line.length > MAX_HEADER_LINE) problems.push(`_headers line ${i + 1} is ${line.length} characters; Cloudflare Pages allows ${MAX_HEADER_LINE.toLocaleString('en-US')}`);
  });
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
    if (page.noSelf) {
      for (const dir of ['script-src', 'script-src-elem']) {
        if (!p[dir]) problems.push(`${where}: ${dir} missing`);
        else if (p[dir].includes("'self'")) problems.push(`${where}: ${dir} allows 'self' (admits the same-origin /c5b0/ tag gateway)`);
      }
      for (const sp of sameOriginScriptPaths(html, page.file)) {
        if (!(page.selfScripts || []).includes(sp)) problems.push(`${where}: same-origin script ${sp} is not listed in selfScripts for this page (scripts/lib/pii-csp.js); add it only if the page must load it`);
      }
    }
    const expected = expectedPolicy(page, html);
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
  SELF_SCRIPTS_TOKEN,
  SITE_ORIGIN,
  CF_EMAIL_DECODE,
  MAX_HEADER_LINE,
  sameOriginScriptPaths,
  expectedPolicy,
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
