#!/usr/bin/env node
/**
 * Refresh data/lastmod.json, the content dates behind the sitemap's lastmod
 * (SEO-13; scripts/lib/page-lastmod.js explains the model).
 *
 * Run it after a build, on a branch whose content changed, with the date the
 * change goes live (normally the day it merges):
 *
 *   node scripts/build.js && node scripts/lastmod-manifest.js --date 2026-12-10 --write
 *
 * Pages whose content hash still matches keep their recorded date. Pages that
 * are new or whose text changed get --date. Routes that left the sitemap are
 * dropped. Without --write it prints the new file to stdout and the summary to
 * stderr. In the sandbox, send stdout to a temp file outside the worktree and
 * move it over data/lastmod.json afterwards (a redirect straight onto the file
 * empties it before the build reads it; scripts/lib/page-lastmod.js shows the line).
 *
 *   node scripts/lastmod-manifest.js --check   exit 1 when any page lacks a current record
 *                                               (a manual check; no build or test runs it)
 *
 * It never picks a date itself: a page's date is a fact about the content
 * change, so the person making the change states it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { sitemapEntries } = require('./builders/sitemap');
const { MANIFEST_PATH, loadManifest, refreshManifest, manifestProblems } = require('./lib/page-lastmod');

const ROOT = path.resolve(__dirname, '..');
const BUILD = path.join(ROOT, 'build');

function args(argv) {
  const out = { write: false, check: false, date: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') out.write = true;
    else if (argv[i] === '--check') out.check = true;
    else if (argv[i] === '--date') out.date = argv[++i];
    else if (argv[i].startsWith('--date=')) out.date = argv[i].slice('--date='.length);
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return out;
}

/** The sitemap pages whose lastmod comes from the manifest (not from the page itself). */
function manifestPages(buildDir) {
  // With an empty manifest, every entry left without a date is one the manifest must date.
  return sitemapEntries(buildDir, { manifest: { pages: {} } })
    .filter((e) => !e.lastmod)
    .map((e) => {
      const rel = e.route === '/' ? 'index.html' : e.route.endsWith('/') ? `${e.route.slice(1)}index.html` : `${e.route.slice(1)}.html`;
      return { route: e.route, html: fs.readFileSync(path.join(buildDir, rel), 'utf8') };
    });
}

function main() {
  const opt = args(process.argv.slice(2));
  if (!fs.existsSync(path.join(BUILD, 'sitemap.xml'))) throw new Error('build/ is missing: run node scripts/build.js first');
  if (opt.date && !/^\d{4}-\d{2}-\d{2}$/.test(opt.date)) throw new Error('--date must be YYYY-MM-DD');
  const current = loadManifest(MANIFEST_PATH);
  const pages = manifestPages(BUILD);
  if (opt.check) {
    const { changed } = refreshManifest(current, pages, '1970-01-01');
    const gone = Object.keys(current.pages || {}).filter((r) => !pages.some((p) => p.route === r));
    if (changed.length || gone.length) {
      console.error(`data/lastmod.json is out of date: ${changed.length} page(s) new or changed (${changed.slice(0, 8).join(', ')}${changed.length > 8 ? ', ...' : ''}), ${gone.length} route(s) gone.`);
      console.error('Refresh: node scripts/lastmod-manifest.js --date <YYYY-MM-DD the change goes live> --write');
      process.exit(1);
    }
    console.error(`data/lastmod.json is current (${pages.length} pages)`);
    return;
  }
  const { manifest, changed } = refreshManifest(current, pages, opt.date);
  const problems = manifestProblems(manifest, new Date().toISOString().slice(0, 10));
  if (problems.length) throw new Error(`refreshed manifest has problems:\n  ${problems.join('\n  ')}`);
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  console.error(`${pages.length} pages; ${changed.length} new or changed${changed.length ? ` (dated ${opt.date}): ${changed.join(', ')}` : ''}`);
  if (opt.write) fs.writeFileSync(MANIFEST_PATH, text);
  else process.stdout.write(text);
}

if (require.main === module) {
  try { main(); } catch (e) { console.error(`lastmod-manifest: ${e.message}`); process.exit(2); }
}

module.exports = { manifestPages };
