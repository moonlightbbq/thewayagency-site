/**
 * The About page stat band, rendered from data (DES-02, BEN-03).
 *
 * The band used to be hand-typed in src/pages/about/index.html: "3 States
 * Licensed" while data/entity.json licensed four, and "5.0 Google Rating" while
 * the footer badge on the same page said 4.9 from 34 reviews. Every figure here
 * now comes from the one place it is kept:
 *   - the licensed-state count and codes: data/entity.json licensed_states
 *     (scripts/lib/licensed-states.js);
 *   - the Google rating and review count: googleRating() in
 *     scripts/lib/review-badge.js, the same reader the footer badge uses. When
 *     that is null (missing or stale data) the two Google figures are left out,
 *     never replaced by a fallback.
 *
 * A hand-made page marks the spot with the empty pair
 *   <!--render:stat-band--><!--/render:stat-band-->
 * and scripts/builders/seo.js fills it at build time. A stray or nested marker
 * fails the build, as the review-badge markers do.
 *
 * Dependency-free (CI's safe-build job runs without npm ci).
 */
'use strict';

// Any USPS state code is accepted, so a licence decision in data/entity.json
// never needs a code change here (the licensed-states guard checks the list itself).
const { US_STATES } = require('./licensed-states-guard');

function esc(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** ['KY','IN','OH','TN'] -> 'KY, IN, OH &amp; TN' (the footer's wording). */
function codesText(codes) {
  const c = codes.map((s) => esc(s));
  if (c.length <= 1) return c[0] || '';
  return `${c.slice(0, -1).join(', ')} &amp; ${c[c.length - 1]}`;
}

/**
 * The band's facts: [{ value, label, note }], value and label as plain text,
 * note as HTML. States first, then the Google rating and review count when
 * googleRating() returned a usable rating.
 * @param {{ states: string[], reviews: object|null }} data
 */
function statBandFacts({ states, reviews } = {}) {
  if (!Array.isArray(states) || states.length === 0) throw new Error('stat band: no licensed states (data/entity.json licensed_states)');
  for (const s of states) if (!Object.prototype.hasOwnProperty.call(US_STATES, s)) throw new Error(`stat band: unknown licensed state "${s}"`);
  const facts = [{ value: String(states.length), label: states.length === 1 ? 'State licensed' : 'States licensed', note: codesText(states) }];
  const g = reviews;
  if (g && /^\d\.\d$/.test(String(g.rating)) && Number.isSafeInteger(Number(g.count)) && Number(g.count) >= 1
      && typeof g.listingUrl === 'string' && /^https:\/\/\S+$/.test(g.listingUrl)) {
    facts.push({ value: String(g.rating), label: 'Rating on Google', note: 'out of 5' });
    facts.push({
      value: String(Number(g.count)),
      label: Number(g.count) === 1 ? 'Google review' : 'Google reviews',
      note: `<a href="${esc(g.listingUrl)}" target="_blank" rel="noopener">Read them on Google</a>`,
    });
  }
  return facts;
}

/** The band's markup. */
function renderStatBand(data) {
  const facts = statBandFacts(data);
  const items = facts.map((f) => `          <div class="stat-band__item">
            <p class="stat-band__value">${esc(f.value)}</p>
            <p class="stat-band__label">${esc(f.label)}</p>
            <p class="stat-band__note">${f.note}</p>
          </div>`).join('\n');
  return `<div class="stat-band" style="--stat-cols:${facts.length};">
${items}
        </div>`;
}

const MARKER = /<!--render:stat-band-->([\s\S]*?)<!--\/render:stat-band-->/g;

/** Fill every stat-band marker pair; throws on a nested or unpaired marker. */
function renderStatBandMarkers(html, data, where = 'a page') {
  if (!html.includes('render:stat-band')) return html;
  const out = html.replace(MARKER, (all, inner) => {
    if (/render:stat-band/.test(inner)) throw new Error(`stat band marker: ${where} has a nested marker`);
    return renderStatBand(data);
  });
  if (/render:stat-band/.test(out)) throw new Error(`stat band marker: ${where} has an unpaired stat-band marker`);
  return out;
}

module.exports = { statBandFacts, renderStatBand, renderStatBandMarkers };
