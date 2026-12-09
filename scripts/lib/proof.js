/**
 * Proof near the first click (BEN-04, DES-13): the proof strip under a hero and
 * the recent Google review cards. Both render from repo data only, so nothing
 * here can show a rating, a count or a quote the data does not hold.
 *
 * renderProofStrip(opts) is one strip, used on the home page, the personal,
 * commercial and life product pages and every city and county hub:
 *   - the Google rating: "<rating> on Google", the stars and "<count> reviews",
 *     linked to the Business Profile listing (never the review form). It reads
 *     scripts/lib/review-badge.js googleRating() output and renders nothing when
 *     that is null (missing data, no listing URL, or more than 30 days since the
 *     last sync), so a stale rating never shows. Hubs pass rating:false until the
 *     owner approves the hub rating line (hub-proof.js HUB_RATING_LINE_APPROVED, D5).
 *   - "Independent agency", linking to /carriers/ (the companies we quote).
 *   - a call link with its text link beside it (CONV-04 pairing), on the
 *     agency's one number from data/locations.json.
 *   A hub may lead with its "Licensed in <state>" item.
 *
 * On phones (640px and below, components.css) the strip is a short list, one
 * line per item, so a product page's opening answer is not pushed below the
 * fold. The call/text item is hidden there (tel and sms together, so the
 * pairing holds): on phones the sticky bar (app.js initStickyMobileCTA, every
 * page at 768px and below, shown once the reader scrolls) carries Call and Text.
 * A hub keeps the item (talkOnPhones), because its title carries the office hours.
 *
 * pickRecentReviews() chooses the home page's review cards from
 * data/testimonials.json, which scripts/update-reviews.js keeps in step with the
 * Google listing (the same sync that feeds the rating). Rules, in order:
 *   - never an id in data/testimonials-blocklist.json `blocked`;
 *   - a Google review rated 4 or 5, with an ISO date (the card shows the month);
 *   - no savings, price or rate talk (claims D9: never savings-amount
 *     testimonials), no health or Medicare talk (licensed sign-off, PR #63), and
 *     no machine translation;
 *   - 40 to 320 characters, so three sit level in a row;
 *   - newest first, at most three.
 * The row refreshes itself: no one picks these cards. A review the scheduled
 * sync (.github/workflows, update-reviews.js) appends to testimonials.json, with
 * product_lines empty, can lead the home page from the next deploy when it
 * passes the rules above. To keep a review off the site,
 * add its id to testimonials-blocklist.json `blocked` (it then leaves the home
 * row and every product page). Product pages still show only entries tagged
 * with their product line (pages.js getTestimonialsForLine).
 * No quote is ever written or edited here: the text is printed as it is stored
 * (encoded by escHtml, which keeps a character reference such as &#39; intact).
 *
 * Handcrafted pages carry empty marker pairs that injectVersion fills:
 *   <!--render:proof:strip--><!--/render:proof:strip-->
 *   <!--render:proof:reviews--><!--/render:proof:reviews-->
 * An unknown, unpaired or nested marker throws, so a typo fails the build.
 */
'use strict';

const { escHtml } = require('./html-safety');
const { renderStars, ratingParts, GOOGLE_G_SVG } = require('./review-badge');

const esc = escHtml;

// One phone number in data/locations.json, "(502) 413-5335" -> "+15024135335".
function e164(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  return null;
}

const ICON = {
  google: GOOGLE_G_SVG.replace('width="16" height="16"', 'class="proof-strip__icon" width="20" height="20"'),
  independent: '<svg class="proof-strip__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>',
  licensed: '<svg class="proof-strip__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  talk: '<svg class="proof-strip__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
};

function item(icon, title, sub, mod) {
  const subHtml = sub ? `<span class="proof-strip__sub">${sub}</span>` : '';
  return `
        <li class="proof-strip__item${mod ? ` proof-strip__item--${mod}` : ''}">${icon}<span class="proof-strip__text"><strong class="proof-strip__title">${title}</strong>${subHtml}</span></li>`;
}

/**
 * @param {object} opts
 * @param {ReturnType<import('./review-badge').googleRating>} opts.reviews  googleRating() output, or null
 * @param {string} opts.phone  data/locations.json offices[0].phone
 * @param {boolean} [opts.rating=true]  false keeps the rating out (hubs, until D5)
 * @param {string} [opts.licensedIn]  a hub's state name: leads with "Licensed in <state>"
 * @param {string} [opts.talkTitle]  the call/text item's title
 * @param {boolean} [opts.talkOnPhones=false]  keep the call/text item on phones (hubs: it names the hours)
 * @returns {string}
 */
function renderProofStrip(opts) {
  const o = opts || {};
  const tel = e164(o.phone);
  if (!tel) throw new Error(`proof strip: the office phone "${o.phone}" is not a 10-digit US number`);
  const items = [];
  if (o.licensedIn) items.push(item(ICON.licensed, `Licensed in ${esc(o.licensedIn)}`, ''));
  const r = o.rating === false ? null : ratingParts(o.reviews);
  if (r) {
    items.push(`
        <li class="proof-strip__item"><a class="review-badge__listing" href="${esc(r.listingUrl)}" target="_blank" rel="noopener">${ICON.google}<span class="proof-strip__text"><strong class="proof-strip__title">${r.rating} on Google</strong><span class="proof-strip__sub"><span class="proof-strip__stars" aria-hidden="true">${renderStars(r.stars)}</span> <span class="proof-strip__count">${r.count} reviews</span></span></span></a></li>`);
  }
  items.push(item(ICON.independent, 'Independent agency', '<a href="/carriers/">Companies we quote</a>'));
  items.push(item(ICON.talk, esc(o.talkTitle || 'Call or text our team'),
    `<a href="tel:${tel}">${esc(o.phone)}</a><span aria-hidden="true"> &middot; </span><a href="sms:${tel}">Text us</a>`, 'talk'));
  return `<div class="proof-strip${o.talkOnPhones ? ' proof-strip--talk-on-phones' : ''}">
      <ul class="proof-strip__list">${items.join('')}
      </ul>
    </div>`;
}

// ─── Recent Google reviews ──────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Savings, price or rate talk (claims D9), health or Medicare (held for a
// licensed signer), and Google's machine translation.
const EXCLUDE_TEXT = [
  /\bsav(?:e|ed|es|ing|ings)\b/i, /\$/, /\bdollars?\b/i, /\bcheap/i, /\bexpensive\b/i, /\bprice/i,
  /\brates?\b/i, /\bless than\b/i, /\bmoney\b/i, /\bafford/i, /\bcosts?\b/i, /\bpremiums?\b/i, /\bpercent\b|%/i,
  /\bmedicare\b|\bmedicaid\b|\bhealth\b|\bsupplement/i,
  /translated by google/i,
];
const MIN_LEN = 40;
const MAX_LEN = 320;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Why a testimonial may not lead the home page, or null when it may. */
function homeReviewProblem(t, blockedIds) {
  if (!t || typeof t !== 'object') return 'not an entry';
  if (blockedIds.has(t.id)) return 'blocked';
  if (t.source !== 'google') return 'not a Google review';
  const rating = Number(t.rating);
  if (!(rating >= 4 && rating <= 5)) return 'rated below 4';
  if (!ISO_DATE.test(String(t.date || ''))) return 'no date';
  const text = String(t.text || '').trim();
  if (!String(t.name || '').trim()) return 'no name';
  if (text.length < MIN_LEN || text.length > MAX_LEN) return 'length';
  if (EXCLUDE_TEXT.some((re) => re.test(text))) return 'excluded wording';
  return null;
}

/**
 * @param {{testimonials: object[]}} testimonials  data/testimonials.json
 * @param {string[]} [blocked]  data/testimonials-blocklist.json `blocked`
 * @param {number} [n=3]
 */
function pickRecentReviews(testimonials, blocked = [], n = 3) {
  const blockedIds = new Set(blocked || []);
  const rows = (testimonials && Array.isArray(testimonials.testimonials)) ? testimonials.testimonials : [];
  return rows
    .filter((t) => homeReviewProblem(t, blockedIds) === null)
    .sort((a, b) => (a.date === b.date ? String(a.id).localeCompare(String(b.id)) : (a.date < b.date ? 1 : -1)))
    .slice(0, n);
}

const STAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-hidden="true" focusable="false"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';

/** "2026-11-20" -> "November 2026"; '' for anything else. */
function monthYear(iso) {
  if (!ISO_DATE.test(String(iso || ''))) return '';
  const [y, m] = String(iso).split('-').map(Number);
  return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${y}` : '';
}

/** One review card: the same markup on the home page and the product pages. */
function renderReviewCard(t) {
  const stars = Math.max(0, Math.min(5, Math.floor(Number(t.rating) || 0)));
  const source = t.source === 'google' ? 'Google review' : esc(t.source);
  const when = monthYear(t.date);
  return `
          <div class="testimonial-card">
            <span class="testimonial-card__quote-mark" aria-hidden="true">&ldquo;</span>
            <div class="testimonial-card__stars" role="img" aria-label="${stars} out of 5 stars">${STAR_SVG.repeat(stars)}</div>
            <p class="testimonial-card__text">${esc(t.text)}</p>
            <p class="testimonial-card__author">${esc(t.name)}</p>
            <p class="testimonial-card__source">${source}${when ? ` &middot; ${when}` : ''}</p>
          </div>`;
}

/** The review cards in a row sized to how many there are; '' for none. */
function renderReviewGrid(list) {
  if (!list || !list.length) return '';
  return `<div class="testimonial-grid" data-count="${list.length}">${list.map(renderReviewCard).join('')}
        </div>`;
}

// ─── Markers in handcrafted pages ───────────────

const MARKER = /<!--render:proof:([a-z]+)-->([\s\S]*?)<!--\/render:proof:([a-z]+)-->/g;
const KINDS = Object.freeze(['strip', 'reviews']);

/**
 * Fill every proof marker pair in `html`.
 * @param {string} html
 * @param {{ reviews?: object|null, office?: {phone: string}, testimonials?: object, blocked?: string[] }} data
 * @param {string} [where]
 */
function renderProofMarkers(html, data, where = 'a page') {
  if (!/render:proof:/.test(html)) return html;
  const d = data || {};
  const out = html.replace(MARKER, (all, open, inner, close) => {
    if (open !== close) throw new Error(`proof marker: ${where} opens "${open}" but closes "${close}"`);
    if (!KINDS.includes(open)) throw new Error(`proof marker: ${where} uses unknown kind "${open}"`);
    if (/render:proof:/.test(inner)) throw new Error(`proof marker: ${where} has a nested marker`);
    if (open === 'strip') {
      if (!d.office || !d.office.phone) throw new Error(`proof marker: ${where} has a strip marker but the build passed no office phone`);
      return renderProofStrip({ reviews: d.reviews, phone: d.office.phone });
    }
    if (!d.testimonials) throw new Error(`proof marker: ${where} has a reviews marker but the build passed no testimonials`);
    return renderReviewGrid(pickRecentReviews(d.testimonials, d.blocked));
  });
  if (/render:proof:/.test(out)) throw new Error(`proof marker: ${where} has an unpaired proof marker`);
  return out;
}

module.exports = {
  renderProofStrip, pickRecentReviews, homeReviewProblem, renderReviewCard, renderReviewGrid,
  renderProofMarkers, monthYear, e164, EXCLUDE_TEXT,
};
