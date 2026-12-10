'use strict';
/**
 * Blog taxonomy for the index and the post template (VIS-16, DES-11).
 *
 * postCategory(): every published post lands in exactly one line-of-business
 * category, so every card sits under one of the index filters. On 2026-12-08
 * 56 of 80 cards had data-category="" because only 29 markdown files and 5
 * calendar entries carry a `category`, and the index read nothing else. The
 * category now comes from the first of these that names one:
 *
 *   1. the post's front-matter `category`
 *   2. its calendar entry's `category`
 *   3. the line of its product page: front-matter `related_page`, then the
 *      calendar's `target_product_page` (/personal/..., /commercial/...,
 *      /life/..., /health/...)
 *   4. a frozen hand-made page's category (legacy-blog-pages.js)
 *   5. the line of its calendar `related_cluster` in data/content-taxonomy.json
 *      (the cluster's authority page or pages; /industries/ pages are business)
 *   6. 'general'
 *
 * featuredLocalPosts(): the two or three local guides the index leads with.
 * A post qualifies when every one of its calendar target_location_pages is a
 * priority-market hub (data/locations.json hub_tiers), its slug names one of
 * those places, it is not held from the money pages (internal-links.json
 * blocked_guides) and it is not a health post. Owensboro posts lead, then
 * Mt Washington and Bullitt County, newest first within a place.
 *
 * updatedDate(): the date a post was last updated, when it was: a real
 * YYYY-MM-DD `modified` later than its `date`. A back-posted entry (calendar
 * display_date, scripts/lib/display-date.js) whose `modified` is only its real
 * go-live date was not updated, so it shows none.
 *
 * Dependency-free (Node 18). Reads nothing; generate-blog.js passes the data.
 */

const CATEGORIES = Object.freeze(['personal', 'commercial', 'life', 'health', 'life_health', 'general']);
const CATEGORY_LABELS = Object.freeze({
  personal: 'Personal',
  commercial: 'Commercial',
  life: 'Life',
  health: 'Health',
  life_health: 'Life & Health',
  general: 'General',
});
// The index lists the filters in this order (not alphabetically).
const CATEGORY_ORDER = Object.freeze(['personal', 'commercial', 'life', 'health', 'life_health', 'general']);

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

/** The category when it is one the site knows, else ''. */
function knownCategory(value) {
  const c = str(value).toLowerCase();
  return CATEGORIES.includes(c) ? c : '';
}

/** The line a site path belongs to ('/personal/home.html' -> 'personal'), else ''. */
function lineOfPath(p) {
  const m = /^\/(personal|commercial|life|health|industries)\//.exec(str(p));
  if (!m) return '';
  return m[1] === 'industries' ? 'commercial' : m[1];
}

/** The line every authority page of a taxonomy cluster shares (the first page's line wins a mix), else ''. */
function lineOfCluster(clusterKey, clusters) {
  const c = clusters && Object.prototype.hasOwnProperty.call(clusters, str(clusterKey)) ? clusters[str(clusterKey)] : null;
  if (!c || typeof c !== 'object') return '';
  const pages = [c.authority_page, ...(Array.isArray(c.authority_pages) ? c.authority_pages : [])].filter(Boolean);
  for (const p of pages) {
    const line = lineOfPath(p);
    if (line) return line;
  }
  return '';
}

/**
 * @param {object} fm        the post's front matter ({} for a calendar-only or hand-made post)
 * @param {object} cal       its calendar entry ({} when it has none)
 * @param {{legacy?: string, clusters?: object}} [opts]
 *   legacy: a frozen hand-made page's category; clusters: content-taxonomy.json clusters
 * @returns {string} one of CATEGORIES, never ''
 */
function postCategory(fm, cal, { legacy = '', clusters = {} } = {}) {
  const f = fm || {};
  const c = cal || {};
  return knownCategory(f.category)
    || knownCategory(c.category)
    || lineOfPath(f.related_page)
    || lineOfPath(c.target_product_page)
    || knownCategory(legacy)
    || lineOfCluster(c.related_cluster, clusters)
    || 'general';
}

/** The index's filter label for a category. */
function categoryLabel(category) {
  return CATEGORY_LABELS[category] || CATEGORY_LABELS.general;
}

/**
 * The places a priority hub stands for, as slug words: the hub slug without
 * its state ('owensboro', 'mt-washington') and the county its label names
 * ('Mt Washington and Bullitt County' -> 'bullitt-county').
 */
function placeWords(hubSlug, hubLabel) {
  const words = [str(hubSlug).replace(/-(ky|in|tn|oh)$/, '')];
  const county = /([A-Z][a-z]+) County/.exec(str(hubLabel));
  if (county) words.push(`${county[1].toLowerCase()}-county`);
  return words.filter(Boolean);
}

/**
 * @param {Array<{slug:string, title:string, publish_date:string, category:string, target_location_pages?:string[]}>} posts
 *   published posts, newest first
 * @param {{priorityHubs: string[], hubLabels?: object, blocked?: Set<string>, max?: number}} opts
 *   priorityHubs: hub slugs in the order they lead ('owensboro-ky', 'daviess-county-ky', ...)
 * @returns {Array<{post: object, hub: string, label: string}>}
 */
function featuredLocalPosts(posts, { priorityHubs, hubLabels = {}, blocked = new Set(), max = 3 }) {
  const hubs = (priorityHubs || []).map(str).filter((h) => /^[a-z0-9-]+$/.test(h));
  const words = hubs.map((h) => placeWords(h, hubLabels[h]));
  const out = [];
  for (const p of posts || []) {
    if (!p || blocked.has(p.slug) || p.category === 'health' || p.category === 'life_health') continue;
    const targets = (Array.isArray(p.target_location_pages) ? p.target_location_pages : [])
      .map((t) => str(t).replace(/^\/insurance\//, '').replace(/\.html$/, '').replace(/\/$/, ''));
    if (!targets.length || !targets.every((t) => hubs.includes(t))) continue;
    // The first place (in lead order) the slug names.
    const at = words.findIndex((ws) => ws.some((w) => new RegExp(`(^|-)${w}(-|$)`).test(p.slug)));
    if (at < 0) continue;
    out.push({ post: p, hub: hubs[at], label: str(hubLabels[hubs[at]]), rank: at });
  }
  // Stable: lead place first, then the order given (newest first).
  out.sort((a, b) => a.rank - b.rank);
  return out.slice(0, max).map(({ post, hub, label }) => ({ post, hub, label }));
}

/** The county a hub label names ('Mt Washington and Bullitt County' -> 'Bullitt'), else ''. */
function countyOf(label) {
  const m = /([A-Z][a-z]+) County/.exec(str(label));
  return m ? m[1] : '';
}

/**
 * The one priority market a post is written for, as its place name
 * ('Owensboro', 'Mt Washington'), or ''. Every target_location_page must be a
 * priority hub and all of them one county's (Owensboro with rural Daviess
 * County, Mt Washington with Shepherdsville); the place is the first of them
 * in lead order, as its hub label names it (the part before " and ").
 */
function localPlace(targetLocationPages, { priorityHubs, hubLabels = {} }) {
  const hubs = (priorityHubs || []).map(str);
  const targets = (Array.isArray(targetLocationPages) ? targetLocationPages : [])
    .map((t) => str(t).replace(/^\/insurance\//, '').replace(/\.html$/, '').replace(/\/$/, ''));
  if (!targets.length || !targets.every((t) => hubs.includes(t))) return '';
  const counties = new Set(targets.map((t) => countyOf(hubLabels[t])));
  if (counties.size !== 1 || counties.has('')) return '';
  const first = hubs.find((h) => targets.includes(h));
  return str(hubLabels[first]).split(' and ')[0];
}

/**
 * The post's last-updated date (YYYY-MM-DD), or '' when it was not updated.
 * @param {object} fm   front matter (date, modified)
 * @param {object} [cal] its calendar entry (display_date, publish_date)
 */
function updatedDate(fm, cal) {
  const date = str(fm && fm.date).slice(0, 10);
  const modified = str(fm && fm.modified).slice(0, 10);
  if (!YMD.test(date) || !YMD.test(modified) || modified <= date) return '';
  const c = cal || {};
  // Back-posted: `modified` is the day it actually went up, not an update.
  if (str(c.display_date) && modified === str(c.publish_date)) return '';
  return modified;
}

module.exports = {
  CATEGORIES, CATEGORY_LABELS, CATEGORY_ORDER,
  knownCategory, lineOfPath, lineOfCluster, postCategory, categoryLabel,
  placeWords, featuredLocalPosts, localPlace, updatedDate,
};
