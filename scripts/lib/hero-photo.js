'use strict';
/**
 * The hero photo slot (VIS-02, kept from the held direction batch, PR #147, on
 * the current hero). Photography waits on the owner; this is the slot it drops
 * into, so a photo can go live without layout work.
 *
 * HOW TO ADD A PHOTO
 *   1. Put the image under src/assets/images/hero/ (webp or jpg, about 1600 px
 *      wide; it is cropped to cover the hero, the copy side stays readable).
 *   2. Map the page's route in data/hero-photos.json "photos":
 *        "/personal/auto": { "src": "/src/assets/images/hero/auto.webp",
 *                            "width": 1600, "height": 900,
 *                            "alt": "A family loading their SUV in Owensboro" }
 *      alt is required. A purely decorative photo writes "alt": "" together with
 *      "decorative": true, so an empty alt is always a decision, never a gap.
 *      width and height are the file's own pixel size.
 *   3. Build. The page's hero gets
 *        <div class="hero__media"><img ...></div>
 *      right after its .hero__bg layer (components.css "Hero photo slot").
 *
 * A mapped route that no built page has fails the build (the route must be the
 * page's canonical one, trailing slash included or not exactly as the page has it).
 *
 * With no entry for a page the build prints nothing at all: no box, no request,
 * no change to the hero. The slot is absolute (inset 0) and the photo covers
 * it, so the hero keeps its height and layout either way. Blog posts (the
 * hero--article) are refused: a post shows its featured image in the article.
 *
 * scripts/builders/seo.js injectVersion applies it to every page the build
 * writes (hand-made, generated, the frozen legacy blog pages), keyed by the
 * page's canonical route. tests/hero-photo-slot.test.js holds it.
 */
const fs = require('fs');
const path = require('path');
const { escHtml } = require('./html-safety');
const { routeOf } = require('./head-assets');

const PHOTO_EXT = /\.(webp|jpe?g|png|avif)$/i;
const PHOTO_DIR = '/src/assets/images/';

/** What is wrong with one data/hero-photos.json entry ([] = fine). `root` checks that the file exists. */
function heroPhotoProblems(route, photo, root) {
  const at = `data/hero-photos.json ${route}`;
  const problems = [];
  if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//')) problems.push(`${at}: the key must be a site route such as /personal/auto`);
  if (!photo || typeof photo !== 'object' || Array.isArray(photo)) return [...problems, `${at}: must be an object { src, width, height, alt }`];
  const { src, width, height, alt, decorative } = photo;
  if (typeof src !== 'string' || !src.startsWith(PHOTO_DIR) || src.includes('..') || !PHOTO_EXT.test(src)) {
    problems.push(`${at}: src must be an image under ${PHOTO_DIR} (webp, jpg, png or avif)`);
  } else if (root && !fs.existsSync(path.join(root, src))) {
    problems.push(`${at}: ${src} does not exist`);
  }
  for (const [k, v] of [['width', width], ['height', height]]) {
    if (!Number.isInteger(v) || v <= 0) problems.push(`${at}: ${k} must be the image's pixel ${k} (a whole number), so the slot never jumps`);
  }
  if (typeof alt !== 'string') problems.push(`${at}: alt is required (describe the photo, or "" with "decorative": true)`);
  else if (alt.trim() === '' && decorative !== true) problems.push(`${at}: an empty alt needs "decorative": true`);
  else if (alt.trim() !== '' && decorative === true) problems.push(`${at}: a decorative photo has alt ""`);
  else if (alt !== alt.trim()) problems.push(`${at}: alt has leading or trailing spaces`);
  if (decorative !== undefined && typeof decorative !== 'boolean') problems.push(`${at}: decorative is true or left out`);
  const extra = Object.keys(photo).filter((k) => !['src', 'width', 'height', 'alt', 'decorative'].includes(k));
  if (extra.length) problems.push(`${at}: unknown field(s) ${extra.join(', ')}`);
  return problems;
}

/** Every problem in a parsed data/hero-photos.json ([] = fine). */
function heroPhotosProblems(data, root) {
  if (!data || typeof data !== 'object' || !data.photos || typeof data.photos !== 'object' || Array.isArray(data.photos)) {
    return ['data/hero-photos.json: needs a "photos" object (route -> photo)'];
  }
  return Object.entries(data.photos).flatMap(([route, photo]) => heroPhotoProblems(route, photo, root));
}

/** The slot's markup for one valid entry. */
function heroPhotoHtml(photo) {
  return `<div class="hero__media"><img src="${escHtml(photo.src)}" alt="${escHtml(photo.alt)}" width="${photo.width}" height="${photo.height}" decoding="async"></div>`;
}

/**
 * Put the page's photo, if data/hero-photos.json maps its route, into its hero.
 * No entry: the page is returned unchanged. A mapped page with no hero, an
 * article hero or no .hero__bg layer fails the build rather than drop the photo.
 * `placed` (a Set, optional) collects every route that got its photo, so the
 * build can fail on a mapped route no page has (heroPhotosUnplaced).
 * Idempotent.
 */
function applyHeroPhoto(html, photos, outputPath, placed) {
  if (!photos) return html;
  const route = routeOf(html, outputPath);
  if (!route || !Object.prototype.hasOwnProperty.call(photos, route)) return html;
  const photo = photos[route];
  const problems = heroPhotoProblems(route, photo);
  if (problems.length) throw new Error(problems.join('\n'));
  const start = html.indexOf('<section class="hero');
  if (start < 0) throw new Error(`hero photo: ${route} has no hero to put its photo in`);
  const end = html.indexOf('</section>', start);
  const hero = html.slice(start, end);
  if (/^<section class="hero[^"]*\bhero--article\b/.test(hero)) throw new Error(`hero photo: ${route} is a blog post; a post shows its featured image in the article, not in the hero`);
  if (placed) placed.add(route);
  if (hero.includes('class="hero__media"')) return html;
  const bg = /<div class="hero__bg"[^>]*><\/div>/.exec(hero);
  if (!bg) throw new Error(`hero photo: ${route}'s hero has no .hero__bg layer to put the photo after`);
  const at = start + bg.index + bg[0].length;
  const indent = (/\n([ \t]*)<div class="hero__bg"/.exec(hero) || [, '    '])[1];
  return `${html.slice(0, at)}\n${indent}${heroPhotoHtml(photo)}${html.slice(at)}`;
}

/**
 * The mapped routes no built page matched ([] = every photo was placed). A key
 * such as "/personal/auto/" (the canonical is /personal/auto), "/about" (it is
 * /about/) or a typo would otherwise build clean and never show.
 */
function heroPhotosUnplaced(photos, placed) {
  return Object.keys(photos || {}).filter((route) => !placed.has(route));
}

module.exports = { PHOTO_DIR, heroPhotoProblems, heroPhotosProblems, heroPhotoHtml, applyHeroPhoto, heroPhotosUnplaced };
