'use strict';
/**
 * Data-driven redirect targets (security lap 2026-11: L5c-04).
 *
 * SAGE's content pruner retires a stale post by writing
 *   /blog/<slug> <target_product_page without .html> 301
 * into _redirects, from the calendar entry's target_product_page. That value
 * starts as model output (topic research) and is copied, unchecked, from
 * data/content-backlog.json to data/content-calendar.json. A value that is
 * another host, or that carries whitespace or a newline, would become an
 * off-site redirect or extra _redirects rules once the pruner's PR merged.
 *
 * SAGE validates the value at the source (sage-server). The site's own check:
 * every target_product_page in the calendar and the backlog, read the way the
 * pruner reads it (a trailing .html dropped), must be a plain site path
 * (TARGET_PATH) that this build serves; otherwise scripts/validate-build.js
 * fails. scripts/lib/url-hygiene.js redirectProblems() holds every /blog/ rule
 * in _redirects to the same pattern and refuses off-host and extra-field rules.
 *
 * Dependency-free: validate-build.js runs on Node 18 without npm ci.
 */
const fs = require('fs');
const path = require('path');

// A plain site path: lower-case segments, no host ("//x"), no dots, no query,
// no whitespace. The brief's ^/[a-z0-9/_-]+/?$ with the "//" host form shut.
const TARGET_PATH = /^\/(?!\/)[a-z0-9/_-]+\/?$/;

/** Is `p` a plain site path a redirect may point at? */
function isSafeTargetPath(p) {
  return typeof p === 'string' && TARGET_PATH.test(p) && !p.includes('//');
}

/** The redirect destination the pruner writes for a target_product_page value. */
function pruneTarget(value) {
  return String(value).replace(/\.html$/, '');
}

// The data files and keys whose values a redirect is written from.
const SOURCES = [
  ['content-calendar.json', 'target_product_page'],
  ['content-backlog.json', 'target_product_page'],
];

/**
 * Problems with the data-driven redirect targets.
 * @param {string} dataDir           the data directory
 * @param {Set<string>|null} routes  served routes of the build ('/personal/home'); null skips "is built"
 * @returns {string[]} each names the file and JSON path (no value: CI logs are public)
 */
function redirectTargetProblems(dataDir, routes = null) {
  const problems = [];
  for (const [name, key] of SOURCES) {
    const file = path.join(dataDir, name);
    if (!fs.existsSync(file)) continue;
    let doc;
    try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
      problems.push(`${name}: not valid JSON (${e.message})`);
      continue;
    }
    const walk = (v, p) => {
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${p}[${i}]`)); return; }
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        if (k === key && x !== null && x !== undefined && x !== '') {
          const at = `${name} ${p}.${k}`;
          if (typeof x !== 'string') { problems.push(`${at}: not a string`); continue; }
          const target = pruneTarget(x);
          if (!isSafeTargetPath(target)) problems.push(`${at}: not a plain site path (${TARGET_PATH}, a trailing .html allowed); a redirect is written from it`);
          else if (routes && !routes.has(target)) problems.push(`${at}: names a page this build does not serve; a redirect is written from it`);
          continue;
        }
        walk(x, `${p}.${k}`);
      }
    };
    walk(doc, '$');
  }
  return problems;
}

module.exports = { TARGET_PATH, isSafeTargetPath, pruneTarget, redirectTargetProblems, SOURCES };
