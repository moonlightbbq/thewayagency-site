/**
 * Page Generators
 * Hub pages, product pages, city landing pages, city+product bridge pages, industry pages.
 */

const fs = require('fs');
const path = require('path');
// The agency reference for every JSON-LD block here (never a full agency node: SCHEMA-01, SCHEMA-02).
const { orgRef, STATE_NAMES, stateNamesText, stateAreaServed } = require('../lib/entity');
const { licensedStates, areaServedStates } = require('../lib/licensed-states');
const { canonicalHref, pageUrl } = require('../lib/site-urls');
const { flyerRedirectScript } = require('../lib/flyer-redirects');
// Navigation blocks rendered from data/internal-links.json (LOCAL-01, BLOG-03, TECH-01, MKT-04).
const { renderGuides, renderLocalHelp, renderNearby, renderRelatedIndustries, renderIndustriesSection } = require('./internal-links');
// Local proof modules; each renders nothing until verified data exists (LOCAL-05).
const { renderHubTeam, renderHubCarriers, renderRatingLine, HUB_RATING_LINE_APPROVED } = require('./hub-proof');
// Kentucky facts with their primary sources: the product pages' "If you live in
// Kentucky" block (COPY-13, BEN-14) and the hubs' answer-first opening (AEO-08).
const { renderProductBlock, renderHubAnswer, load: loadKyFacts } = require('../lib/ky-facts');
// build.js passes data/ky-facts.json as ctx.kyFacts; a caller that builds one
// page without it (tests, tools) gets the committed file.
let _kyFactsDefault = null;
const kyFactsOf = (ctx) => (ctx && ctx.kyFacts) || (_kyFactsDefault = _kyFactsDefault || loadKyFacts());
// The Google rating badge: "<rating> on Google" linking to the listing, or nothing (TRUST-14).
const { renderReviewBadge } = require('../lib/review-badge');
// The proof strip under a hero and the review cards (BEN-04, DES-13).
const { renderProofStrip, renderReviewGrid } = require('../lib/proof');
// Output encoding (security lap 2026-11, L7b-02 / L5c-02). Every value from
// data/*.json is text: esc() in an element or a quoted attribute, jsonLd() in
// a JSON-LD <script>. Only the MARKUP_FIELDS of scripts/lib/html-safety.js
// (landing-page context_sections[].body, which carries internal links) go
// through the allowlist sanitiser, safeInlineHtml(). Markup the templates
// write themselves (<br>, the hero accent <span>) is never from data.
const { escHtml, jsonLd, safeInlineHtml, safeUrl } = require('../lib/html-safety');
// The call + text pair every CTA group ends with (VIS-15, UX-01).
const { renderContactPair, renderContactActions } = require('../shared-templates');
const { marketFor } = require('../lib/page-context');
// Answer-first sections for the industry and carrier pages that have them in data.
const { renderAnswer, renderCoverageNotes, renderKyLinks, renderContracts, renderFaqs, renderCarrierProfile } = require('./answer-first');

// Health line pages (/health/ and /health/*, Medicare included) keep their
// pre-batch hero AND closing CTA band until the licensed health signer acts on
// the health copy (sage-server PR #63): see scripts/lib/health-hold.js.
const { HEALTH_HELD_LINES } = require('../lib/health-hold');

/**
 * The health line's request label (HEALTH_HELD_LINES heroes and closing bands):
 * health is a request funnel, never a quote (owner 2026-12-14). Medicare reads
 * "Request a Medicare Plan Review" ("Plan" keeps it from sounding like an official
 * Medicare review, 42 CFR 1003.600); every other health name reads "Send a Request".
 * Every non-health hero reads "Get a Quote".
 */
function quoteCtaLabel(name) {
  const n = String(name);
  if (n === 'Medicare') return 'Request a Medicare Plan Review';
  // Health is a request funnel, never a quote (owner 2026-12-14).
  return 'Send a Request';
}

// ─── HTML Escape Helper ────────────────────────

// A display name in running text: lower case, except words written in capitals
// (acronyms such as HVAC, RV, E&O) and proper names listed here (COPY-11).
const PROPER_WORDS = new Set(['Medicare', 'Medicaid', 'Kentucky', 'Indiana', 'Ohio', 'Tennessee']);
function runningName(name) {
  return String(name).split(/(\s+)/).map(w => (/^[A-Z0-9&]{2,}s?$/.test(w) || PROPER_WORDS.has(w) ? w : w.toLowerCase())).join('');
}

/**
 * The first n sentences of a summary, ending in one full stop (VIS-14: cutting
 * at every '.' and appending '.' printed "covered event.." on one-sentence
 * summaries). A sentence ends at . ! or ? followed by a space and a capital.
 */
function summaryLead(text, n = 2) {
  const t = String(text || '').trim();
  if (!t) return '';
  const lead = t.split(/(?<=[.!?])\s+(?=[A-Z(])/).slice(0, n).join(' ').trim();
  return /[.!?]$/.test(lead) ? lead : `${lead}.`;
}

// Products named in the plural, and their singular for "the right ... for you".
const PLURAL_PRODUCTS = new Set(['annuities', 'bonds']);
const PRODUCT_SINGULAR = Object.freeze({ annuities: 'annuity', bonds: 'surety bond' });
/** A product's name in running text: "general liability insurance", "RV insurance", "surety bonds". */
function coverageName(product) {
  const n = runningName(product.name);
  if (/\binsurance$/i.test(n) || PLURAL_PRODUCTS.has(product.id)) return n;
  return `${n} insurance`;
}

// Text for HTML: scripts/lib/html-safety.js escHtml (keeps a character
// reference already in the data, e.g. testimonials' &#39;).
const esc = escHtml;

// A replacement for String.prototype.replace that is never read as a pattern
// ("$&", "$'" in a data value would otherwise splice the template).
const literal = (s) => () => s;

// A link from data (a products.json url, a slug path): decoded as the browser
// will decode it, refused unless it is a site path or http(s), and written
// with every "&" encoded (html-safety.js safeUrl). esc() alone is not enough
// in an href: it keeps character references, so "&#106;avascript:" would
// reach the browser as "javascript:". A refused link throws, so build.js
// stops and Cloudflare keeps the last good deploy.
const link = (url, where) => safeUrl(canonicalHref(url), where);
// A hero or CTA button: the template's tel:/sms: links, else a checked link.
const buttonHref = (h) => (/^(?:tel|sms):\+?[0-9]+$/.test(String(h)) ? String(h) : safeUrl(h, 'button'));

// The states the agency is licensed in: data/entity.json licensed_states
// (scripts/lib/licensed-states.js). Hub eyebrows and trust bars state the hub's
// own state from STATE_NAMES (scripts/lib/entity.js); they never print a founding
// or "serving since" year (TRUST-02).
const LICENSED = licensedStates();
const LICENSED_NAMES = stateNamesText(LICENSED); // every licensed state, by name

// One hours line for the hub trust bars (owner decision 2026-10-02: Monday to
// Friday, 9:00 AM to 5:00 PM Eastern; shown as ET so it stays right in daylight time).
const HUB_HOURS_TEXT = 'Call or text Mon–Fri, 9–5 ET';

// The hub strip: the same proof strip as the home and product pages, led by the
// hub's licence state and with its hours as the call/text title. The Google
// rating joins it only once the owner approves the hub rating line
// (priority-hubs D5, hub-proof.js HUB_RATING_LINE_APPROVED). The hub hero right
// above carries the call + text buttons, so the strip states the hours as text
// and does not repeat the links (integration round, 2026-12-10).
function renderHubTrustBar(stateFull, ctx) {
  return `    ${renderProofStrip({
    reviews: ctx && ctx.reviews,
    phone: ctx && ctx.office && ctx.office.phone,
    rating: HUB_RATING_LINE_APPROVED,
    licensedIn: stateFull,
    talkTitle: HUB_HOURS_TEXT,
    talk: 'hours',
    talkOnPhones: true,
  })}`;
}

// The product pages that carry the proof strip under the hero. The strip says
// nothing about a product (the Google rating, "Independent agency", call/text),
// so life pages carry it too. Health pages do not: every page in the health
// line, Medicare included, waits for the licensed health signer (PR #63).
const PROOF_STRIP_LINES = new Set(['personal', 'commercial', 'life']);

// The strip on a product page or a line index (/personal/, /commercial/, /life/):
// inside <main>, right under the hero. That hero already carries the call + text
// pair, so the strip leaves its call/text item out (integration round, 2026-12-10).
function renderLineProofStrip(lineKey, ctx) {
  if (!PROOF_STRIP_LINES.has(lineKey)) return '';
  return `
  ${renderProofStrip({ reviews: ctx.reviews, phone: ctx.office.phone, talk: false })}
`;
}

// ─── Breadcrumb Helper ──────────────────────────

function renderBreadcrumbs(items) {
  // items: [{ name, url }] — last item has no url (current page)
  const htmlItems = items.map((item, i) => {
    if (i < items.length - 1) {
      return `<a href="${link(item.url, 'breadcrumb')}">${esc(item.name)}</a>`;
    }
    return `<span>${esc(item.name)}</span>`;
  }).join(' <span class="breadcrumb__sep" aria-hidden="true">›</span> ');

  // Styled by .breadcrumb (components.css): the page container's left edge, so
  // it lines up with the logo, the hero copy and the reading column (VIS-10).
  const html = `    <nav aria-label="Breadcrumb" class="breadcrumb">
      ${htmlItems}
    </nav>`;

  const schema = jsonLd({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": items.map((item, i) => ({
      "@type": "ListItem",
      "position": i + 1,
      "name": item.name,
      ...(item.url ? { "item": pageUrl(item.url) } : {})
    }))
  });

  return { html, schema };
}

// ─── Data Helpers ───────────────────────────────

function getFAQsForProduct(knowledgeBase, productId) {
  return (knowledgeBase.entries || []).filter(e => e.product === productId).slice(0, 5);
}

function getCarriersForLine(carriers, lineKey) {
  // No cross-line fallback: life and health pages never show the property and
  // casualty carriers (TRUST-05). data/carriers.json has no life or health rows
  // yet, so those pages show no strip. Wholesalers and MGAs (type
  // "intermediary") are not carriers "we represent" and stay off the strip.
  const rows = Array.isArray(carriers[lineKey]) ? carriers[lineKey] : [];
  return rows.filter(c => c.type !== 'intermediary');
}

// The carrier strip (A11Y-06, VIS-13). One list that names each carrier once;
// the second copy only makes the scroll loop seamless, so it is aria-hidden and
// hidden by CSS until app.js (initCarrierStrip) starts the motion. app.js shows
// the Pause button before anything moves, and never animates under reduced
// motion, so without JS the strip is a static, wrapped list. src/pages/index.html
// carries the same markup by hand (tests/visual-system.test.js keeps them in step).
function renderCarrierStrip(names) {
  if (!names.length) return '';
  const setA = names.map(n => `<li class="carriers__logo">${esc(n)}</li>`).join('\n          ');
  const setB = names.map(n => `<li class="carriers__logo" aria-hidden="true">${esc(n)}</li>`).join('\n          ');
  return `
    <section class="carriers" aria-labelledby="carriers-label">
      <div class="carriers__head">
        <p class="carriers__label" id="carriers-label">Insurance companies we're appointed with</p>
        <button type="button" class="carriers__toggle" hidden>Pause<span class="sr-only"> the carrier list</span></button>
      </div>
      <div class="carriers__viewport">
        <ul class="carriers__track" role="list">
          ${setA}
          ${setB}
        </ul>
      </div>
    </section>`;
}

function generateCarrierMarquee(carriers, lineKey) {
  return renderCarrierStrip(getCarriersForLine(carriers, lineKey).map(c => c.name));
}

// Column count that leaves the fewest empty slots in the last row (VIS-09):
// 4 and 8 cards fill four columns, 3, 6 and 9 fill three. What is left over is
// centred by the grid CSS (base.css), never left as a lone card on the left.
function balancedGridClass(n) {
  if (n <= 2) return 'grid--2';
  const empty = (c) => (c - (n % c)) % c;
  return empty(4) < empty(3) ? 'grid--4' : 'grid--3';
}

// A closing card for a product grid: not sure what you need? Call or text.
// Every call link is paired with a text link (agency rule).
function renderHelpCard(office, lineKey) {
  return `          <div class="card card--help">
            <h3 class="card__title">Not sure which coverage you need?</h3>
            <p class="card__text">${lineKey === 'health' ? 'Call or text us, and someone from our agency will follow up.' : 'Call or text us. We\'ll ask a few questions and point you to the right coverage.'}</p>
            <div class="card__actions">${renderContactActions(office.phone)}</div>
          </div>`;
}

function getTestimonialsForLine(testimonials, lineKey, blocked = []) {
  const lineMap = { personal: 'personal', commercial: 'commercial', life: 'life', health: 'health' };
  const lineName = lineMap[lineKey] || 'personal';
  const blockedIds = new Set(blocked || []);
  // Accept testimonials tagged with either the new line keys or the legacy
  // 'life_health' bucket so existing testimonial data still surfaces. No
  // padding from other lines: a page shows only reviews about its own line,
  // even if that means none (TRUST-11; health pages are regulated, 806 KAR 12:010).
  const filtered = testimonials.testimonials.filter(t => {
    if (blockedIds.has(t.id)) return false;
    const lines = Array.isArray(t.product_lines) ? t.product_lines : [];
    if (lines.includes(lineName)) return true;
    if ((lineName === 'life' || lineName === 'health') && lines.includes('life_health')) return true;
    return false;
  });
  return filtered.slice(0, 3);
}

function generateTestimonials(testimonials, reviews, lineKey, blocked = [], chosen = null) {
  const revs = chosen || getTestimonialsForLine(testimonials, lineKey, blocked);
  if (!revs.length) return '';
  return `
    <section class="section section--light">
      <div class="container">
        <div class="section-header">
          <p class="section-header__eyebrow">What Clients Say</p>
          <h2>Real reviews from real clients</h2>
          ${renderReviewBadge('section', reviews)}
        </div>
        ${renderReviewGrid(revs)}
      </div>
    </section>`;
}

// Reviews on a product page (VIS-03): only reviews tagged with this product
// (testimonials.json products[]), never the same line-level review on every
// page. With none, no section at all: a reviews heading over a lone badge
// promises reviews it does not show, and the footer badge already carries the
// Google rating on every page.
function generateProductReviews(testimonials, reviews, productId, blocked = []) {
  const blockedIds = new Set(blocked || []);
  const revs = (testimonials.testimonials || []).filter(t => !blockedIds.has(t.id)
    && Array.isArray(t.products) && t.products.includes(productId)).slice(0, 3);
  if (!revs.length) return '';
  return generateTestimonials({ testimonials: revs }, reviews, '__product__', [], revs);
}

// ─── Template Functions ─────────────────────────

// The Google Fonts links, the icon links and the square og:image below are
// rewritten for every built page by scripts/lib/head-assets.js (run from
// injectVersion): self-hosted Montserrat, the mark icon set and the page
// family's 1200x630 share card (SEO-11, DES-09, SEO-05).
function renderHead({ title, description, canonical, ogTitle, ogDescription, ogUrl, schema, robots, pagePath }) {
  // Ordinary render-blocking links (same-origin, versioned, immutable-cached). No
  // inlined critical subset and no media="print" swap: that swap restyled sections
  // after first paint (PERF-03).
  const cssBlock = `
  <link rel="stylesheet" href="/src/css/base.css">
  <link rel="stylesheet" href="/src/css/components.css">
  <link rel="stylesheet" href="/src/css/leadgen.css">`;

  // Flyer redirects (Y-76): first in <head>, before GTM; '' on every page but two.
  const flyer = pagePath ? flyerRedirectScript(pagePath) : '';
  // Every value here is text (titles and descriptions come from data): encoded
  // once, here, so no caller can forget. `schema` is JSON-LD the callers build
  // with jsonLd().
  const t = esc(title);
  const d = esc(description);
  const ogT = esc(ogTitle || title);
  const ogD = esc(ogDescription || description);
  return `<head>
  <meta charset="UTF-8">${flyer ? `
  ${flyer}` : ''}
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${t}</title>
  <meta name="description" content="${d}">
  <link rel="canonical" href="${safeUrl(canonical, 'canonical')}">${robots ? `
  <meta name="robots" content="${esc(robots)}">` : ''}
  <meta property="og:title" content="${ogT}">
  <meta property="og:description" content="${ogD}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${safeUrl(ogUrl || canonical, 'og:url')}">
  <meta property="og:site_name" content="The Way Agency">
  <meta property="og:image" content="https://www.thewayagency.com/src/assets/images/logo-social.jpg">
  <meta property="og:image:width" content="631">
  <meta property="og:image:height" content="631">
  <meta property="og:image:type" content="image/jpeg">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${ogT}">
  <meta name="twitter:description" content="${ogD}">
  <meta name="twitter:image" content="https://www.thewayagency.com/src/assets/images/logo-social.jpg">
  <meta name="theme-color" content="#173358">
  <meta name="google-site-verification" content="UR_730X-tkdo6fvlzh_yGux9csokDdBhdEJANQAYlEo">
  <link rel="icon" href="/src/assets/images/favicon.png">
  <link rel="apple-touch-icon" href="/src/assets/images/apple-touch-icon.png">
  <link rel="preload" as="image" type="image/png" href="/src/assets/images/logo-horizontal-2x.png" fetchpriority="high">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="dns-prefetch" href="https://www.googletagmanager.com">
  <link rel="dns-prefetch" href="https://sage.thewayagency.com">
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600&display=swap" rel="stylesheet">${cssBlock}${schema ? (schema.includes('<script') ? `
  ${schema}` : `
  <script type="application/ld+json">
  ${schema}
  </script>`) : ''}
</head>`;
}

// `title` is markup the caller builds (it may carry the template's <br> or the
// accent <span>): callers escape any data in it. eyebrow, subtitle and the
// buttons are text and are encoded here.
// One CTA system (VIS-15, UX-01): the primary "Get a Quote" button, then the
// call + text pair under it, so call and text are in the first viewport of
// every generated page; never a separate Call button plus an "Or Text" button.
function renderHero({ eyebrow, title, subtitle, buttons, minHeight, bgStyle, variant, contact = true }) {
  const height = minHeight || '40vh';
  const variantClass = variant ? ` hero--${variant}` : '';
  const eyebrowHtml = eyebrow ? `\n      <p class="hero__eyebrow">${esc(eyebrow)}</p>` : '';
  const subtitleHtml = subtitle ? `\n      <p class="hero__subtitle">${esc(subtitle)}</p>` : '';
  const bgStyleAttr = bgStyle ? ` style="${bgStyle}"` : '';
  const buttonsHtml = buttons && buttons.length > 0 ? `\n      <div class="hero__actions">\n${buttons.map(b => `        <a href="${buttonHref(b.href)}" class="${esc(b.className || 'btn btn--primary btn--lg')}">${esc(b.text)}</a>`).join('\n')}\n      </div>` : '';
  return `  <section class="hero${variantClass}" style="min-height:${height};">
    <div class="hero__bg"${bgStyleAttr}></div>
    <div class="hero__texture"></div>
    <div class="hero__content">${eyebrowHtml}
      <h1 class="hero__title">${title}</h1>${subtitleHtml}${buttonsHtml}${contact ? `\n      ${renderContactPair()}` : ''}
    </div>
    <div class="hero__accent"></div>
  </section>`;
}

// The CTA band's contact row as it was before the one CTA system (VIS-15), kept
// only for the held health line pages (scripts/lib/health-hold.js). Do not use
// it anywhere else; delete it with the hold.
function renderHeldContactMethods(office) {
  return `
        <div class="contact-methods">
          <a href="tel:+15024135335">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            ${esc(office.phone)}
          </a>
          <a href="sms:+15024135335">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            Text us
          </a>
          <a href="mailto:${esc(office.email)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            Email
          </a>
        </div>`;
}

// title, text and the buttons are text (they carry data: product, city and
// carrier names), encoded here. The buttons are the primary "Get a Quote" and at
// most one secondary ("Review my coverage"); call and text come from the pair
// below them, the number shown once (VIS-15), then a quiet email line.
// held: a health line page (HEALTH_HELD_LINES) keeps the pre-batch phone / text /
// email row, byte for byte, until PR #63 (scripts/lib/health-hold.js).
function renderCTA({ title, text, buttons, contactMethods, held = false }, office) {
  const showContact = contactMethods !== false;
  return `    <section class="cta-banner">
      <div class="container">
        <h2 class="cta-banner__title">${esc(title)}</h2>
        <p class="cta-banner__text">${esc(text)}</p>
        <div class="cta-banner__actions">
${buttons.map(b => `          <a href="${buttonHref(b.href)}" class="${esc(b.className || 'btn btn--primary btn--lg')}">${esc(b.text)}</a>`).join('\n')}
        </div>${showContact ? (held ? renderHeldContactMethods(office) : `
        ${renderContactPair()}
        <p class="cta-banner__email">Or email <a href="mailto:${esc(office.email)}">${esc(office.email)}</a></p>`) : ''}
      </div>
    </section>`;
}

// The inline quote form only hands off to /intake/ (src/js/app.js
// initInlineForms). Privacy hardening (TRUST-08), no visible change:
// - The name/email/phone inputs carry data-field and NO name attribute, so no
//   native submit can ever put them in a URL, and app.js reads them by
//   data-field and passes them on through sessionStorage.
// - action/method send a submit that happens before app.js has bound its
//   handler (app.js is deferred) to /intake/ with page context only, instead
//   of a GET to this page's own URL carrying the typed values.
// - data-ab-arm is inert until the CONV-06 A/B test exists.
// - held: a health line page keeps the pre-batch "Get Quote" label until PR #63
//   (scripts/lib/health-hold.js); every other form says "Get a Quote" (VIS-15).
function renderInlineForm(formId, hiddenFields, { held = false, label = '' } = {}) {
  const hiddenHtml = Object.entries(hiddenFields).map(([k, v]) =>
    `          <input type="hidden" name="${esc(k)}" value="${esc(v)}">`
  ).join('\n');
  return `        <div class="inline-quote-section">
          <h3>%%FORM_HEADING%%</h3>
          <p>%%FORM_SUBTEXT%%</p>
          <form class="inline-quote-form" data-ab-arm="control" action="/intake/" method="get" novalidate>
${hiddenHtml}
            <input type="hidden" name="src" value="inline">
            <label for="${esc(formId)}-name" class="sr-only">Your name</label>
            <input id="${esc(formId)}-name" type="text" data-field="name" placeholder="Your name" required autocomplete="name">
            <label for="${esc(formId)}-email" class="sr-only">Email address</label>
            <input id="${esc(formId)}-email" type="email" data-field="email" placeholder="Email address" required autocomplete="email">
            <label for="${esc(formId)}-phone" class="sr-only">Phone (optional)</label>
            <input id="${esc(formId)}-phone" type="tel" data-field="phone" placeholder="Phone (optional)" autocomplete="tel">
            <!-- Honeypot - display:none, never off-screen. display:none is what
                 actually defeats autofill (Chrome and the password managers skip
                 it, but fill an off-screen field and 403 a real lead at sage's
                 checkHoneypot). The data-* attrs are belt-and-braces, matching
                 intake.html / contact.html / apply.html / forrest-frank-2026.html. -->
            <input type="text" name="_hp_company" style="display:none" tabindex="-1" autocomplete="off" aria-hidden="true"
                   data-1p-ignore data-lpignore="true" data-form-type="other">
            <button type="submit">${esc(label || (held ? 'Get Quote' : 'Get a Quote'))}</button>
          </form>
          <p class="inline-quote-note">We never sell your data. <a href="/privacy">Privacy Policy</a></p>
        </div>`;
}

// ─── Hub Page Config ────────────────────────────

const hubConfig = {
  personal: {
    title: 'Personal Insurance | Home, Auto & More | The Way Agency',
    description: 'Personal insurance solutions: home, auto, renters, umbrella, flood, motorcycle, boat, classic car, earthquake, and pet. We compare the insurance companies we\'re appointed with to find the right coverage and price.',
    canonical: '/personal/',
    hero: { eyebrow: 'Personal Insurance', title: 'Protection for you<br>and your family', subtitle: 'From your home and vehicles to your personal liability, we help families find the right coverage.' },
    sectionEyebrow: 'Coverage Options',
    sectionTitle: 'Personal insurance products',
    sectionDesc: 'Each product page explains what the coverage is, who needs it, what it costs, and what it doesn\'t cover, in plain language.',
    ctaTitle: 'Get a personal insurance quote',
    ctaText: 'Tell us what you need and we\'ll compare the insurance companies we\'re appointed with for the best options.',
    crossSell: [
      { href: '/commercial/', title: 'Commercial Insurance', text: 'Liability, property, auto, workers comp, and more for your business.', label: 'Explore Commercial' },
      { href: '/life/', title: 'Life Insurance', text: 'Term life, whole life, annuities, disability, and final expense coverage.', label: 'Explore Life' },
      { href: '/health/', title: 'Health Insurance', text: 'Medicare, individual and group health, dental, vision, and supplemental coverage.', label: 'Explore Health' },
    ],
    schema: { serviceName: 'Personal Insurance', serviceType: 'Personal Lines Insurance', serviceDesc: 'Home, auto, renters, umbrella, flood, motorcycle, boat, classic car, earthquake, and pet insurance for families and individuals.' },
  },
  commercial: {
    title: 'Commercial Insurance | The Way Agency',
    description: 'Commercial insurance for businesses: general liability, property, auto, workers comp, cyber, bonds, builders risk, special events, and professional liability.',
    canonical: '/commercial/',
    hero: { eyebrow: 'Commercial Insurance', title: 'Protection that lets<br>your business grow', subtitle: 'From general liability to workers comp, we help businesses build coverage that matches real risk and real operations.' },
    sectionEyebrow: 'Coverage Options',
    sectionTitle: 'Commercial insurance products',
    sectionDesc: 'Each product page explains who needs the coverage, what it protects against, what it costs, and what it does not cover.',
    ctaTitle: 'Get a commercial insurance quote',
    ctaText: 'Tell us about your business and we\'ll build a coverage program from the insurance companies we\'re appointed with.',
    crossSell: [
      { href: '/personal/', title: 'Personal Insurance', text: 'Home, auto, umbrella, and specialty coverage for you and your family.', label: 'Explore Personal' },
      { href: '/life/', title: 'Life Insurance', text: 'Term life, whole life, annuities, disability, and final expense coverage.', label: 'Explore Life' },
      { href: '/health/', title: 'Health Insurance', text: 'Medicare, group and individual health, dental, and supplemental coverage.', label: 'Explore Health' },
    ],
    schema: { serviceName: 'Commercial Insurance', serviceType: 'Commercial Lines Insurance', serviceDesc: 'General liability, property, auto, workers comp, cyber, bonds, builders risk, special events, and professional liability for businesses.' },
  },
  life: {
    title: 'Life Insurance | Term, Whole, Annuities & More | The Way Agency',
    description: 'Life insurance and lifetime protection: term life, whole life, annuities, disability, and final expense coverage.',
    canonical: '/life/',
    hero: { eyebrow: 'Life Insurance', title: 'Plan for what<br>matters most', subtitle: 'Term life, whole life, annuities, disability, and final expense. We help you navigate the options and choose with confidence.' },
    ctaTitle: 'Get a life insurance quote',
    ctaText: 'Tell us what you need and we\'ll walk you through your options in plain language.',
    crossSell: [
      { href: '/health/', title: 'Health Insurance', text: 'Medicare, individual and group health, dental, vision, and supplemental coverage.', label: 'Explore Health' },
      { href: '/personal/', title: 'Personal Insurance', text: 'Home, auto, umbrella, and specialty coverage for you and your family.', label: 'Explore Personal' },
    ],
    schema: { serviceName: 'Life Insurance', serviceType: 'Life Insurance', serviceDesc: 'Term life, whole life, annuities, disability, and final expense insurance for individuals and families.' },
    groups: [
      { eyebrow: 'Life & Income Protection', title: 'Life and income protection', ids: ['term-life', 'whole-life', 'annuities', 'disability', 'final-expense'] },
    ],
  },
  health: {
    title: 'Health Insurance | Medicare, Individual, Group & More | The Way Agency',
    description: 'Health insurance and supplemental coverage: Medicare, Medicaid, individual and group health, family health, dental, vision, and supplemental coverage.',
    canonical: '/health/',
    hero: { eyebrow: 'Health Insurance', title: 'Coverage built<br>around your care', subtitle: 'Medicare, Medicaid, individual and group health, dental, vision, and supplemental coverage. Send us a request or call, and someone from our agency will follow up.' },
    ctaTitle: 'Questions about health insurance?',
    ctaText: 'Tell us what you need, and someone from our agency will follow up.',
    crossSell: [
      { href: '/life/', title: 'Life Insurance', text: 'Term life, whole life, annuities, disability, and final expense coverage.', label: 'Explore Life' },
      { href: '/personal/', title: 'Personal Insurance', text: 'Home, auto, umbrella, and specialty coverage for you and your family.', label: 'Explore Personal' },
    ],
    schema: { serviceName: 'Health Insurance', serviceType: 'Health Insurance', serviceDesc: 'Medicare, Medicaid, individual and group health, family health, dental, vision, and supplemental health coverage for individuals, families, and small businesses.' },
    groups: [
      { eyebrow: 'Health Coverage', title: 'Health insurance options', ids: ['medicare', 'medicaid', 'supplemental-health', 'group-health', 'individual-health', 'family-health', 'dental-vision'] },
    ],
  },
};

// ─── Hub Page Generator ─────────────────────────

function generateHubPage(lineKey, ctx) {
  const { products, office, seoData, renderNav, renderFooter, renderScripts } = ctx;
  const config = hubConfig[lineKey];
  // line key === slug now that life/health are separate top-level keys
  const lineSlug = lineKey;
  const lineProducts = products[lineKey] || [];

  const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

  function productCard(p) {
    return `          <a href="${link(p.url, `products.json ${p.id} url`)}" class="card">
            <h3 class="card__title">${esc(p.name)}</h3>
            <p class="card__text">${esc(summaryLead(p.summary, 2))}</p>
            <span class="card__link">Learn more ${arrowSvg}</span>
          </a>`;
  }

  let productSections;
  if (config.groups) {
    productSections = config.groups.map((group, i) => {
      const groupProducts = group.ids.map(id => lineProducts.find(p => p.slug === id)).filter(Boolean);
      return `
    <section class="section${i % 2 === 1 ? ' section--light' : ''}">
      <div class="container">
        <div class="section-header">
          <p class="section-header__eyebrow">${group.eyebrow}</p>
          <h2>${group.title}</h2>
        </div>
        <div class="grid grid--3">
${groupProducts.map(p => productCard(p)).join('\n')}
        </div>
      </div>
    </section>`;
    }).join('\n');
  } else {
    // A lone last card (13 personal products in rows of three) is closed out
    // with the call-or-text help card, so the last row reads as designed (VIS-09).
    const helpCard = lineProducts.length % 3 === 1 ? `\n${renderHelpCard(office, lineKey)}` : '';
    productSections = `
    <section class="section">
      <div class="container">
        <div class="section-header">
          <p class="section-header__eyebrow">${config.sectionEyebrow}</p>
          <h2>${config.sectionTitle}</h2>
          <p>${config.sectionDesc}</p>
        </div>
        <div class="grid grid--3">
${lineProducts.map(p => productCard(p)).join('\n')}${helpCard}
        </div>
      </div>
    </section>`;
  }

  const crossSellCards = config.crossSell.map(cs => `          <a href="${cs.href}" class="card">
            <h3 class="card__title">${cs.title}</h3>
            <p class="card__text">${cs.text}</p>
            <span class="card__link">${cs.label} ${arrowSvg}</span>
          </a>`).join('\n');

  const hubBreadcrumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: config.hero.eyebrow },
  ]);

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: config.title,
    description: config.description,
    canonical: `https://www.thewayagency.com${config.canonical}`,
    pagePath: config.canonical,
    ogTitle: config.title,
    ogDescription: config.description,
    ogUrl: `https://www.thewayagency.com${config.canonical}`,
    schema: `<script type="application/ld+json">
  ${jsonLd({
      "@context": "https://schema.org",
      "@type": "Service",
      "@id": `https://www.thewayagency.com${config.canonical}#service`,
      "name": config.schema.serviceName,
      "serviceType": config.schema.serviceType,
      "description": config.schema.serviceDesc,
      "url": `https://www.thewayagency.com${config.canonical}`,
      "provider": orgRef(),
      "areaServed": stateAreaServed(areaServedStates({ line: lineKey }))
    }, 2)}
  </script>
  <script type="application/ld+json">
  ${jsonLd({
      "@context": "https://schema.org",
      "@type": "ItemList",
      "name": config.hero.eyebrow + " Products",
      "itemListElement": lineProducts.map((p, i) => ({
        "@type": "ListItem",
        "position": i + 1,
        "name": p.name,
        "url": pageUrl(p.url)
      }))
    }, 2)}
  </script>
  <script type="application/ld+json">
  ${hubBreadcrumbs.schema}
  </script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: config.hero.eyebrow,
    title: config.hero.title,
    subtitle: config.hero.subtitle,
    buttons: [{ href: `/intake/?line=${lineSlug}`, text: HEALTH_HELD_LINES.has(lineKey) ? quoteCtaLabel(config.hero.eyebrow) : 'Get a Quote', className: 'btn btn--primary btn--lg' }],
    minHeight: '38vh',
    variant: 'compact',
    contact: !HEALTH_HELD_LINES.has(lineKey),
  })}
${renderLineProofStrip(lineKey, ctx)}
${hubBreadcrumbs.html}
${productSections}
${lineKey === 'commercial' ? renderIndustriesSection(ctx) : ''}
    <section class="section">
      <div class="container container--reading">${renderGuides(config.canonical, ctx, 'Guides')}${renderLocalHelp()}
      </div>
    </section>

    <!-- Cross-sell -->
    <section class="section section--light">
      <div class="container">
        <div class="section-header">
          <p class="section-header__eyebrow">Also Available</p>
          <h2>Need other coverage?</h2>
        </div>
        <div class="grid ${balancedGridClass(config.crossSell.length)}">
${crossSellCards}
        </div>
      </div>
    </section>

${renderCTA({
    title: config.ctaTitle,
    text: config.ctaText,
    buttons: [
      { href: `/intake/?line=${lineSlug}`, text: HEALTH_HELD_LINES.has(lineKey) ? 'Send a Request' : 'Get a Quote', className: 'btn btn--primary btn--lg' },
      { href: '/contact', text: HEALTH_HELD_LINES.has(lineKey) ? 'Request a Coverage Review' : 'Review my coverage', className: 'btn btn--outline-white btn--lg' },
    ],
    held: HEALTH_HELD_LINES.has(lineKey),
  }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── Product Page Template ──────────────────────

function generateProductPage(product, lineName, lineSlug, lineKey, ctx) {
  const { products, office, knowledgeBase, carriers, testimonials, testimonialsBlocklist, reviews, richContent, seoData, renderNav, renderFooter, renderScripts, kyFacts, team } = ctx;
  const rc = richContent[product.id] || {};
  const faqs = rc.faqs || [];
  const kbFaqs = getFAQsForProduct(knowledgeBase, product.id);
  const allFaqs = [...faqs];
  for (const kb of kbFaqs) {
    if (!allFaqs.some(f => f.question === kb.question)) {
      allFaqs.push({ question: kb.question, answer: kb.answer });
    }
  }
  const displayFaqs = allFaqs.slice(0, 5);

  const directAnswerSection = rc.direct_answer ? `
      <p class="lead">${esc(rc.direct_answer)}</p>` : `
      <p class="lead">${esc(product.summary)}</p>`;

  // Health pages have their own wording (licensed health review, 2026-12): no
  // plan comparison or "find the right" claims, no partner name, and the form
  // heading, form subtext and closer say someone from our agency follows up. Headings
  // keep the product's own name, and health pages show the line's testimonials,
  // not product reviews. The hero and CTA buttons stay held (health-hold.js).
  const healthHold = lineKey === 'health';
  // The product's name in running text (COPY-11): a display name with its
  // capitals kept ("RV insurance", not "rv insurance"), "insurance" added where
  // the product name leaves it off ("general liability insurance"), plural
  // where the product is plural ("surety bonds", "annuities").
  const plural = !healthHold && PLURAL_PRODUCTS.has(product.id);
  // Health headings: Medicare and Medicaid keep their capital; other health names read as running text.
  const healthName = /^Medic/.test(String(product.name)) ? String(product.name) : String(product.name).toLowerCase();
  const pname = healthHold ? esc(healthName) : esc(coverageName(product));
  const doesWord = plural ? 'do' : 'does';

  const whoNeedsSection = rc.who_needs_it ? `
      <h2>Who needs ${pname}?</h2>
      <p>${esc(rc.who_needs_it)}</p>` : (product.requirement ? `
      <h2>${plural ? 'Are' : 'Is'} ${pname} required?</h2>
      <p>${esc(product.requirement)}</p>` : '');

  const coversSection = rc.what_it_covers && rc.what_it_covers.length > 0 ? `
      <h2>What ${doesWord} ${pname} cover?</h2>
      <ul class="coverage-list">
        ${rc.what_it_covers.map(c => `<li>${esc(c)}</li>`).join('\n        ')}
      </ul>` : '';

  const notCoverHeading = healthHold ? `What ${pname} does not cover` : `What ${pname} ${doesWord} not cover`;
  const doesntCoverSection = (rc.what_it_doesnt_cover && rc.what_it_doesnt_cover.length > 0) ? `
      <h2>${notCoverHeading}</h2>
      <ul class="exclusion-list">
        ${rc.what_it_doesnt_cover.map(e => `<li>${esc(e)}</li>`).join('\n        ')}
      </ul>` : (product.common_exclusions && product.common_exclusions.length > 0 ? `
      <h2>${notCoverHeading}</h2>
      <ul class="exclusion-list">
        ${product.common_exclusions.map(e => `<li>${esc(e)}</li>`).join('\n        ')}
      </ul>` : '');

  // What drives the price, never an unsourced price figure (BEN-14): the old
  // fallback printed products.json typical_cost_range ("In our experience:
  // $X-$Y/year") with no source, date or state. tests/ky-facts.test.js keeps
  // premium figures out of the cost copy.
  const costSection = rc.cost_narrative ? `
      <h2>What ${doesWord} ${pname} cost?</h2>
      <p>${esc(rc.cost_narrative)}</p>` : (product.cost_factors && product.cost_factors.length ? `
      <h2>What ${doesWord} ${pname} cost?</h2>
      <p>
        Key factors that affect your premium include: ${esc(product.cost_factors.join(', '))}.
        As an independent agency, we compare the insurance companies we're appointed with and match you with the right one for your situation.
      </p>` : '');

  // "If you live in Kentucky": the page's Kentucky rules, each with its source
  // (data/ky-facts.json; '' for a page with none).
  const kySection = renderProductBlock(kyFacts || kyFactsOf(ctx), product.url, { team });

  const faqSection = displayFaqs.length > 0 ? `
      <section class="faq-section" style="margin-top:var(--space-2xl);">
        <h2>Frequently asked questions</h2>
        ${displayFaqs.map(f => `
        <div class="faq-item">
          <button class="faq-item__question" aria-expanded="false">
            <h3 style="margin:0;font-size:var(--text-lg);pointer-events:none;">${esc(f.question)}</h3>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;transition:transform 0.2s;pointer-events:none;"><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <div class="faq-item__answer">
            <p>${esc(f.answer)}</p>
          </div>
        </div>`).join('')}
      </section>` : '';

  // Health pages are a request funnel, not a knowledge base (owner 2026-12-14:
  // "we dont want to maintain a knowledgebase that might have errors"): a one-line
  // description, how a request works, the form. No FAQs, coverage lists, costs or
  // sources; health leads come to the agency, which follows up and hands off to a licensed health agent.
  const healthHowItWorks = healthHold ? `
      <h2>How it works</h2>
      <ol class="health-steps">
        <li>Send us a request or call, and tell us a little about what you need.</li>
        <li>Someone from our agency follows up to learn about your situation.</li>
        <li>A licensed health agent works with you from there.</li>
      </ol>` : '';

  const faqSchema = !healthHold && displayFaqs.length > 0 ? `
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
      ${displayFaqs.map(f => `{
        "@type": "Question",
        "name": ${jsonLd(f.question)},
        "acceptedAnswer": {
          "@type": "Answer",
          "text": ${jsonLd(f.answer)}
        }
      }`).join(',\n      ')}
    ]
  }
  </script>` : '';

  const allProducts = [...(products.personal || []), ...(products.commercial || []), ...(products.life || []), ...(products.health || [])];
  const relatedLinks = (product.related_products || []).map(rId => {
    const rp = allProducts.find(p => p.id === rId);
    if (!rp) return '';
    // Health pages list related coverage by name only: no other line's summary (and its figures) on a health page.
    if (healthHold) return `<li><a href="${link(rp.url, `products.json ${rp.id} url`)}"><strong>${esc(rp.name)}</strong></a></li>`;
    return `<li><a href="${link(rp.url, `products.json ${rp.id} url`)}"><strong>${esc(rp.name)}</strong></a>: ${rp.summary ? esc(summaryLead(rp.summary, 1)) : ''}</li>`;
  }).filter(Boolean).join('\n        ');

  const allLines = {
    personal:   { name: 'Personal Insurance',   text: 'Home, auto, umbrella, and specialty coverage for you and your family.', link: '/personal/', label: 'Explore Personal' },
    commercial: { name: 'Commercial Insurance', text: 'General liability, commercial property, workers\' comp, and more for your business.', link: '/commercial/', label: 'Explore Commercial' },
    life:       { name: 'Life Insurance',       text: 'Term life, whole life, annuities, disability, and final expense coverage.', link: '/life/', label: 'Explore Life' },
    health:     { name: 'Health Insurance',     text: 'Medicare, individual and group health, dental, vision, and supplemental coverage.', link: '/health/', label: 'Explore Health' },
  };
  const otherLines = Object.entries(allLines).filter(([key]) => key !== lineKey).map(([, info]) => info);

  const relatedSection = relatedLinks ? `
      <h2>Related coverage to consider</h2>
      <ul>
        ${relatedLinks}
      </ul>
      <p><a href="/${lineSlug}/">Browse all ${lineName} options</a></p>` : '';

  const crossSellSection = `
      <section class="section section--light">
        <div class="container">
          <div class="section-header">
            <p class="section-header__eyebrow">Also Available</p>
            <h2>Need other coverage?</h2>
          </div>
          <div class="grid ${balancedGridClass(otherLines.length)}">
            ${otherLines.map(line => `<a href="${line.link}" class="card">
              <h3 class="card__title">${line.name}</h3>
              <p class="card__text">${line.text}</p>
              <span class="card__link">${line.label} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg></span>
            </a>`).join('\n            ')}
          </div>
        </div>
      </section>`;

  const productUrl = pageUrl(product.url);
  const serviceSchema = `<script type="application/ld+json">
  ${jsonLd({
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${productUrl}#service`,
    "name": product.name,
    "serviceType": product.name,
    "url": productUrl,
    "provider": orgRef(),
    "areaServed": stateAreaServed(areaServedStates({ line: lineKey, productId: product.id })),
    "description": product.summary || ''
  }, 2)}
  </script>${faqSchema}`;

  const formHtml = renderInlineForm(product.id, { product: product.id, line: lineSlug }, { held: HEALTH_HELD_LINES.has(lineKey), label: healthHold ? 'Send My Request' : '' })
    .replace('%%FORM_HEADING%%', literal(healthHold ? `Questions about ${pname}?` : `Let's find the right ${esc(PRODUCT_SINGULAR[product.id] || coverageName(product))} for you`))
    .replace('%%FORM_SUBTEXT%%', healthHold
      ? 'Tell us a little about yourself, and someone from our agency will follow up.'
      : 'Tell us a little about yourself and we\'ll come back with options for your situation.');

  const breadcrumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: lineName, url: `/${lineSlug}/` },
    { name: product.name },
  ]);

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: product.title_tag,
    description: product.meta_description || product.summary,
    canonical: pageUrl(product.url),
    pagePath: product.url,
    ogTitle: product.title_tag,
    ogDescription: product.summary,
    ogUrl: pageUrl(product.url),
    schema: serviceSchema + `
  <script type="application/ld+json">
  ${breadcrumbs.schema}
  </script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: lineName,
    title: esc(product.h1 || product.name),
    buttons: [{ href: `/intake/?product=${encodeURIComponent(product.id)}`, text: HEALTH_HELD_LINES.has(lineKey) ? quoteCtaLabel(product.name) : 'Get a Quote', className: 'btn btn--primary btn--lg' }],
    minHeight: '38vh',
    variant: 'compact',
    contact: !HEALTH_HELD_LINES.has(lineKey),
  })}
${renderLineProofStrip(lineKey, ctx)}
${breadcrumbs.html}
  ${generateCarrierMarquee(carriers, lineKey)}
    <article class="product-content">${healthHold ? `
      ${directAnswerSection}
      ${healthHowItWorks}
      <!-- Inline Quote Form -->
${formHtml}

      ${relatedSection}
${renderLocalHelp()}` : `
      ${directAnswerSection}
      ${whoNeedsSection}${kySection}
      ${coversSection}
      ${doesntCoverSection}
      ${costSection}
      ${faqSection}
      <!-- Inline Quote Form -->
${formHtml}

      ${relatedSection}
${renderGuides(product.url, ctx, 'Guides')}${renderLocalHelp()}${renderRelatedIndustries(product.id, ctx)}`}
    </article>

    ${crossSellSection}

    ${healthHold
      ? generateTestimonials(testimonials, reviews, lineKey, (testimonialsBlocklist && testimonialsBlocklist.blocked) || [])
      : generateProductReviews(testimonials, reviews, product.id, (testimonialsBlocklist && testimonialsBlocklist.blocked) || [])}

${renderCTA({
      title: `Ready to talk about ${healthHold ? healthName : coverageName(product)}?`,
      text: healthHold
        ? 'Send us a request or call, and someone from our agency will follow up.'
        : (rc.closer || "Tell us what you need and we'll come back with clear options."),
      buttons: [
        { href: `/intake/?product=${encodeURIComponent(product.id)}`, text: healthHold ? quoteCtaLabel(product.name) : 'Get a Quote', className: 'btn btn--primary btn--lg' },
        { href: '/contact', text: healthHold ? 'Ask a Question' : 'Review my coverage', className: 'btn btn--outline-white btn--lg' },
      ],
      contactMethods: true,
      held: HEALTH_HELD_LINES.has(lineKey),
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── City Landing Page ──────────────────────────

// A hub's H1 from data (landing-pages.json `h1`, copy of record rewrites.md
// sections 2-3), with the place name in the accent span; '' when unset.
function hubH1(h1, place) {
  if (!h1) return '';
  const text = esc(h1);
  const name = esc(place);
  const i = text.indexOf(name);
  return i < 0 ? text : `${text.slice(0, i)}<span class="hero__title-accent">${name}</span>${text.slice(i + name.length)}`;
}

// A hub's context block (city or county): the context paragraphs and the
// closing line are text; each context_sections[] heading is text and its body
// the one data field that carries links on purpose (internal links), printed
// through the allowlist sanitiser (scripts/lib/html-safety.js MARKUP_FIELDS).
// The rendered markup is unchanged for the data of record.
function renderContext(place) {
  const paras = String(place.context || '').split(/\n\n+/).map(p => `        <p>${esc(p.trim())}</p>`).join('\n');
  const sections = (place.context_sections || []).map(s => {
    const sectionId = String(s.slug || String(s.heading || '').split(/\s+/)[0]).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `        <h3 id="${sectionId}">${esc(s.heading)}</h3>\n        <p>${safeInlineHtml(s.body)}</p>`;
  }).join('\n');
  const closing = place.context_closing ? `        <p>${esc(place.context_closing)}</p>` : '';
  return `${paras}\n${sections}\n${closing}`;
}

function generateCityPage(city, ctx) {
  const { office, landingData, renderNav, renderFooter, renderScripts } = ctx;

  // The hub's WebPage + Service JSON-LD comes from schema-generator.js
  // _buildHubNodes (the city only as an area served; no agency node here).

  const faqs = Array.isArray(city.faqs) ? city.faqs : [];
  const faqAccordion = faqs.length > 0 ? `
        <section class="faq-section" style="margin-top:var(--space-2xl);">
          <h2>Frequently asked questions about insurance in ${esc(city.city)}</h2>
${faqs.map(f => `          <div class="faq-item">
            <button class="faq-item__question" aria-expanded="false">
              <h3 style="margin:0;font-size:var(--text-lg);pointer-events:none;">${esc(f.question)}</h3>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;transition:transform 0.2s;pointer-events:none;"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <div class="faq-item__answer">
              <div class="faq-item__answer-inner">
                <p>${esc(f.answer)}</p>
              </div>
            </div>
          </div>`).join('\n')}
        </section>` : '';

  const faqSchema = faqs.length > 0 ? `<script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
${faqs.map(f => `      {
        "@type": "Question",
        "name": ${jsonLd(f.question)},
        "acceptedAnswer": { "@type": "Answer", "text": ${jsonLd(f.answer)} }
      }`).join(',\n')}
    ]
  }
  </script>` : '';

  const cityFormHtml = renderInlineForm(city.slug, { city: city.city, state: city.state, market: marketFor(city.state, city.county) })
    .replace('%%FORM_HEADING%%', literal(`Get an insurance quote in ${esc(city.city)}`))
    .replace('%%FORM_SUBTEXT%%', 'Tell us your name and email and a licensed agent will follow up with options.');

  // One breadcrumb trail, printed and in JSON-LD (TECH-01). The parent is
  // /about/locations, whose H1 is "Where we serve" (/insurance/ has no page).
  const crumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Where we serve', url: '/about/locations' },
    { name: `${city.city}, ${city.state}` },
  ]);

  const defaultTitle = `Insurance in ${city.city}, ${city.state} | The Way Agency`;
  const defaultDescription = `Insurance agency serving ${city.city}, ${city.state}. Home, auto, commercial, and life insurance. Get a quote today.`;
  const defaultOgDescription = `Insurance agency serving ${city.city}, ${city.state}. Home, auto, commercial, and life insurance.`;
  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: city.title || defaultTitle,
    description: city.meta_description || defaultDescription,
    canonical: `https://www.thewayagency.com/insurance/${city.slug}`,
    ogTitle: city.title || defaultTitle,
    ogDescription: city.meta_description || defaultOgDescription,
    ogUrl: `https://www.thewayagency.com/insurance/${city.slug}`,
    schema: `${faqSchema}
  <script type="application/ld+json">${crumbs.schema}</script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: `Independent agency · Licensed in ${STATE_NAMES[city.state] || city.state}`,
    title: hubH1(city.h1, city.city) || `Insurance in <span class="hero__title-accent">${esc(city.city)}</span>, ${esc(city.state)}`,
    subtitle: `Personal, commercial, and life insurance for ${city.city} families and businesses.`,
    buttons: [
      { href: `/intake/?city=${encodeURIComponent(city.city)}&state=${encodeURIComponent(city.state)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
    ],
    minHeight: '38vh',
    variant: 'compact',
  })}

${crumbs.html}
${renderHubTrustBar(STATE_NAMES[city.state] || city.state, ctx)}

    <section class="section">
      <div class="container container--reading">${renderHubAnswer(city, city.city, kyFactsOf(ctx), { team: ctx.team })}${renderRatingLine(ctx)}${renderHubTeam(city, ctx)}
        <h2>Why ${esc(city.city)} families and businesses choose The Way Agency</h2>
${renderContext(city)}${renderHubCarriers(city, ctx)}

        <h2>Insurance options in ${esc(city.city)}</h2>
        ${(() => {
          const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
          // A direct child of the reading column, so it breaks out to the full
          // container width instead of crushing four cards into 736px (DES-07, VIS-08).
          return `<div class="grid grid--4 grid--spaced">
          <a href="/personal/" class="card"><h3 class="card__title">Personal Insurance</h3><p class="card__text">Home, auto, umbrella, renters, flood, and specialty coverage.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/commercial/" class="card"><h3 class="card__title">Commercial Insurance</h3><p class="card__text">Liability, property, auto, workers comp, cyber, bonds.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/life/" class="card"><h3 class="card__title">Life Insurance</h3><p class="card__text">Term life, whole life, annuities, disability, final expense.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/health/" class="card"><h3 class="card__title">Health Insurance</h3><p class="card__text">Medicare, individual and group health, dental, vision, supplemental.</p><span class="card__link">View options ${arrowSvg}</span></a>
        </div>`;
        })()}

${cityFormHtml}
${faqAccordion}${renderGuides(`/insurance/${city.slug}`, ctx, 'Local guides')}${renderNearby(city.slug, ctx)}

        <h2>How it works</h2>
        <p><strong>1. Tell us what you need.</strong> Request a quote online or call ${esc(office.phone)}. We just need basic info to get started.</p>
        <p><strong>2. We find the right carriers.</strong> We compare options across the insurance companies we represent to find the best coverage and price for your situation in ${esc(city.city)}.</p>
        <p><strong>3. You choose with confidence.</strong> We present clear recommendations and help you understand exactly what you're buying.</p>
        <p class="text-sm text-muted">We aim to respond same-day during business hours (Mon\u2013Fri, 9:00 AM \u2013 5:00 PM).</p>
      </div>
    </section>

${renderCTA({
      title: `Ready to get started in ${city.city}?`,
      text: "Request a quote or call us directly. We're here to help.",
      buttons: [
        { href: `/intake/?city=${encodeURIComponent(city.city)}&state=${encodeURIComponent(city.state)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── County Landing Page ────────────────────────
// Sibling of generateCityPage. Same structure but framed at the county level:
// areaServed becomes AdministrativeArea, framing references county_name instead
// of city.city, internal links target the parent_city_slug sub-anchors.

function generateCountyPage(county, ctx) {
  const { office, renderNav, renderFooter, renderScripts } = ctx;
  const countyName = county.county_name;
  const stateAbbr = county.state;
  const stateFull = county.state_full || STATE_NAMES[stateAbbr] || stateAbbr;

  // The hub's WebPage + Service JSON-LD comes from schema-generator.js
  // _buildHubNodes (the county only as an area served; no agency node here).

  const faqs = Array.isArray(county.faqs) ? county.faqs : [];
  const faqAccordion = faqs.length > 0 ? `
        <section class="faq-section" style="margin-top:var(--space-2xl);">
          <h2>Frequently asked questions about insurance in ${esc(countyName)}</h2>
${faqs.map(f => `          <div class="faq-item">
            <button class="faq-item__question" aria-expanded="false">
              <h3 style="margin:0;font-size:var(--text-lg);pointer-events:none;">${esc(f.question)}</h3>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;transition:transform 0.2s;pointer-events:none;"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <div class="faq-item__answer">
              <div class="faq-item__answer-inner">
                <p>${esc(f.answer)}</p>
              </div>
            </div>
          </div>`).join('\n')}
        </section>` : '';

  const faqSchema = faqs.length > 0 ? `<script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
${faqs.map(f => `      {
        "@type": "Question",
        "name": ${jsonLd(f.question)},
        "acceptedAnswer": { "@type": "Answer", "text": ${jsonLd(f.answer)} }
      }`).join(',\n')}
    ]
  }
  </script>` : '';

  const crumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Where we serve', url: '/about/locations' },
    { name: `${countyName}, ${stateAbbr}` },
  ]);

  const defaultTitle = `Insurance in ${countyName}, ${stateAbbr} | The Way Agency`;
  const defaultDescription = `Insurance agency serving ${countyName}, ${stateAbbr}. Home, auto, commercial, farm, and life insurance.`;

  const countyFormHtml = renderInlineForm(county.slug, { county: countyName, state: stateAbbr, market: marketFor(stateAbbr, countyName) })
    .replace('%%FORM_HEADING%%', literal(`Get an insurance quote in ${esc(countyName)}`))
    .replace('%%FORM_SUBTEXT%%', 'Tell us your name and email and a licensed agent will follow up with options.');

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: county.title || defaultTitle,
    description: county.meta_description || defaultDescription,
    canonical: `https://www.thewayagency.com/insurance/${county.slug}`,
    ogTitle: county.title || defaultTitle,
    ogDescription: county.meta_description || defaultDescription,
    ogUrl: `https://www.thewayagency.com/insurance/${county.slug}`,
    schema: `${faqSchema}
  <script type="application/ld+json">${crumbs.schema}</script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: `Independent agency · Licensed in ${stateFull}`,
    title: hubH1(county.h1, countyName) || `Insurance in <span class="hero__title-accent">${esc(countyName)}</span>, ${esc(stateAbbr)}`,
    subtitle: `Personal, commercial, farm, and life insurance for ${countyName} families and businesses.`,
    buttons: [
      { href: `/intake/?county=${encodeURIComponent(countyName)}&state=${encodeURIComponent(stateAbbr)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
    ],
    minHeight: '38vh',
    variant: 'compact',
  })}

${crumbs.html}
${renderHubTrustBar(stateFull, ctx)}

    <section class="section">
      <div class="container container--reading">${renderHubAnswer(county, countyName, kyFactsOf(ctx), { team: ctx.team })}${renderRatingLine(ctx)}${renderHubTeam(county, ctx)}
        <h2>Why ${esc(countyName)} families and businesses choose The Way Agency</h2>
${renderContext(county)}${renderHubCarriers(county, ctx)}

        <h2>Insurance options in ${esc(countyName)}</h2>
        ${(() => {
          const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
          // A direct child of the reading column, so it breaks out to the full
          // container width instead of crushing four cards into 736px (DES-07, VIS-08).
          return `<div class="grid grid--4 grid--spaced">
          <a href="/personal/" class="card"><h3 class="card__title">Personal Insurance</h3><p class="card__text">Home, auto, umbrella, renters, flood, and specialty coverage.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/commercial/" class="card"><h3 class="card__title">Commercial Insurance</h3><p class="card__text">Liability, property, auto, workers comp, cyber, bonds.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/life/" class="card"><h3 class="card__title">Life Insurance</h3><p class="card__text">Term life, whole life, annuities, disability, final expense.</p><span class="card__link">View options ${arrowSvg}</span></a>
          <a href="/health/" class="card"><h3 class="card__title">Health Insurance</h3><p class="card__text">Medicare, individual and group health, dental, vision, supplemental.</p><span class="card__link">View options ${arrowSvg}</span></a>
        </div>`;
        })()}

${countyFormHtml}
${faqAccordion}${renderGuides(`/insurance/${county.slug}`, ctx, 'Local guides')}${renderNearby(county.slug, ctx)}

        <h2>How it works</h2>
        <p><strong>1. Tell us what you need.</strong> Request a quote online or call ${esc(office.phone)}. We just need basic info to get started.</p>
        <p><strong>2. We find the right carriers.</strong> We compare options across the insurance companies we represent to find the best coverage and price for your situation in ${esc(countyName)}.</p>
        <p><strong>3. You choose with confidence.</strong> We present clear recommendations and help you understand exactly what you're buying.</p>
        <p class="text-sm text-muted">We aim to respond same-day during business hours (Mon–Fri, 9:00 AM – 5:00 PM).</p>
      </div>
    </section>

${renderCTA({
      title: `Ready to get started in ${countyName}?`,
      text: "Request a quote or call us directly. We're here to help.",
      buttons: [
        { href: `/intake/?county=${encodeURIComponent(countyName)}&state=${encodeURIComponent(stateAbbr)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── Industry Landing Page ──────────────────────

function generateIndustryPage(ind, ctx) {
  const { office, renderNav, renderFooter, renderScripts } = ctx;

  const coverageList = (ind.typical_coverage || []).map(c => `<li>${esc(c)}</li>`).join('\n            ');
  // The industry's name in running text: lower case except acronyms ("HVAC
  // contractors", not "hvac contractors"), encoded. Its business in the
  // singular comes from data (landing-pages.json business_noun: "restaurant",
  // "firm"), never from chopping an "s" off the name (COPY-11, VIS-04).
  const iname = esc(ind.name);
  const inameLc = esc(runningName(ind.name));
  const business = esc(ind.business_noun || 'business');

  // Every sentence a reader sees here is the industry's own, from data
  // (VIS-04, COPY-11): the coverage intro, the "why us" points and the closing
  // line. No shared block, so a restaurant never reads about job sites or
  // specialty trades, and no line repeats word for word on eight pages. Claims
  // help is one of the why_us points, with that trade's own typical claim.
  const whyUs = Array.isArray(ind.why_us) && ind.why_us.length ? `
        <h2>What we do for ${inameLc}</h2>
${ind.why_us.map(w => `        <p><strong>${esc(w.title)}.</strong> ${esc(w.text)}</p>`).join('\n')}` : '';
  const coverageIntro = ind.coverage_intro ? `
        <p>${esc(ind.coverage_intro)}</p>` : '';

  // An industry with coverage_notes says what each policy does; one with
  // ky_links points to the signed Kentucky sections instead of restating a rule
  // (AI-answer plan A5). The others keep the plain list and ky_notes.
  const coverageBlock = ind.coverage_notes ? renderCoverageNotes(ind.coverage_notes) : `        <ul style="list-style:disc;padding-left:var(--space-xl);margin-bottom:var(--space-xl);">
            ${coverageList}
        </ul>`;
  const kyBlock = ind.ky_links ? renderKyLinks(ind) : `        <h2>Kentucky-specific requirements</h2>
        <p>${esc(ind.ky_notes)}</p>`;

  const indFormHtml = renderInlineForm(ind.slug, { industry: ind.slug, line: 'commercial' })
    .replace('%%FORM_HEADING%%', literal(`Get a quote for your ${business}`))
    .replace('%%FORM_SUBTEXT%%', literal(`Tell us about your ${business} and we'll come back with options from the commercial carriers we represent.`));

  // One breadcrumb trail, printed and in JSON-LD (TECH-01).
  const crumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Commercial Insurance', url: '/commercial/' },
    { name: 'Industries', url: '/industries/' },
    { name: ind.name },
  ]);

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: `Insurance for ${ind.name} in Kentucky | The Way Agency`,
    description: `Insurance for ${runningName(ind.name)} in ${LICENSED_NAMES}. ${String(ind.description || '').split('.')[0]}. Get a quote.`,
    canonical: `https://www.thewayagency.com/industries/${encodeURIComponent(ind.slug)}`,
    ogTitle: `Insurance for ${ind.name} in Kentucky | The Way Agency`,
    ogDescription: `Insurance for ${runningName(ind.name)} in ${LICENSED_NAMES}. Get a quote.`,
    ogUrl: `https://www.thewayagency.com/industries/${encodeURIComponent(ind.slug)}`,
    // The page's Service JSON-LD comes from schema-generator.js _buildIndustryService.
    schema: `<script type="application/ld+json">${crumbs.schema}</script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: 'Industry Specialty',
    title: `Insurance for<br>${iname}`,
    subtitle: ind.description,
    buttons: [
      { href: `/intake/?line=commercial&industry=${encodeURIComponent(ind.slug)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
    ],
    minHeight: '38vh',
    variant: 'compact',
  })}

${crumbs.html}
    <section class="section">
      <div class="container container--reading">
${renderAnswer(ind.answer)}        <h2>${ind.coverage_notes ? 'What each policy does' : `What ${inameLc} typically need`}</h2>${coverageIntro}
${coverageBlock}

${kyBlock}

${indFormHtml}
${renderContracts(ind)}${renderFaqs(ind.faqs, `Questions from ${inameLc}`)}
${renderGuides(`/industries/${ind.slug}`, ctx, 'Guides')}
        <p><a href="/industries/">All industries we insure</a></p>

${whyUs}
      </div>
    </section>

${renderCTA({
      title: `Get coverage for your ${business}`,
      text: ind.cta_text || '',
      buttons: [
        { href: `/intake/?line=commercial&industry=${encodeURIComponent(ind.slug)}`, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── Industries Index (TECH-01) ─────────────────
// /industries/ lists every industry page. Built once (audit "build these once");
// content-accuracy WP-G1 links here. No counts and no superlatives.

function generateIndustriesIndex(industries, ctx) {
  const { office, renderNav, renderFooter, renderScripts } = ctx;
  const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
  const title = 'Business Insurance by Industry in Kentucky | The Way Agency';
  const description = 'Coverage checklists for Kentucky contractors, restaurants, manufacturers and professional firms. Call or text (502) 413-5335.';
  const url = 'https://www.thewayagency.com/industries/';
  const crumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Commercial Insurance', url: '/commercial/' },
    { name: 'Industries' },
  ]);
  const cards = (industries || []).map((ind) => `          <a href="${safeUrl(`/industries/${ind.slug}`, 'industry slug')}" class="card">
            <h2 class="card__title">${esc(ind.name)}</h2>
            <p class="card__text">${esc(firstSentence(ind.description))}</p>
            <span class="card__link">${esc(ind.name)} insurance ${arrowSvg}</span>
          </a>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title,
    description,
    canonical: url,
    ogTitle: title,
    ogDescription: description,
    ogUrl: url,
    schema: `<script type="application/ld+json">
  ${jsonLd({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${url}#webpage`,
      url,
      name: 'Business insurance by industry',
      publisher: orgRef(),
      hasPart: (industries || []).map((ind) => ({ '@type': 'WebPage', name: `Insurance for ${ind.name}`, url: `https://www.thewayagency.com/industries/${ind.slug}` })),
    }, 2)}
  </script>
  <script type="application/ld+json">${crumbs.schema}</script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: 'Commercial Insurance',
    title: 'Business insurance by industry',
    subtitle: 'Each page lists the coverage a business in that industry usually needs. Pick your industry to see its checklist.',
    buttons: [{ href: '/intake/?line=commercial', text: 'Get a Quote', className: 'btn btn--primary btn--lg' }],
    minHeight: '38vh',
    variant: 'compact',
  })}

${crumbs.html}
    <section class="section">
      <div class="container">
        <div class="grid ${balancedGridClass((industries || []).length)}">
${cards}
        </div>
        <p class="section-link"><a href="/commercial/">All commercial insurance coverages</a></p>
      </div>
    </section>

${renderCTA({
      title: 'Tell us about your business',
      text: "We'll go through your operations and contracts and come back with coverage options.",
      buttons: [
        { href: '/intake/?line=commercial', text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── Carrier Page ───────────────────────────────

function generateCarrierPage(carrier, line, ctx) {
  const { office, products, renderNav, renderFooter, renderScripts } = ctx;
  const lineName = line === 'personal' ? 'Personal Insurance' : 'Commercial Insurance';
  const lineSlug = line;

  // Find product pages for linked lines
  const allProducts = [...(products.personal || []), ...(products.commercial || []), ...(products.life || []), ...(products.health || [])];
  const linkedProducts = (carrier.lines || []).map(id => allProducts.find(p => p.id === id || p.slug === id)).filter(Boolean);

  const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

  // The carrier's name, encoded once for the page body.
  const cname = esc(carrier.name);
  const quoteHref = carrier.profile && carrier.profile.product ? `/intake/?product=${encodeURIComponent(carrier.profile.product)}` : '/intake/';

  // A sourced profile already links its product page.
  const productCards = linkedProducts.length > 0 && !carrier.profile ? `
        <h2>Coverage lines we place with ${cname}</h2>
        <div class="grid ${balancedGridClass(linkedProducts.length)} grid--spaced">
${linkedProducts.map(p => `          <a href="${link(p.url, `products.json ${p.id} url`)}" class="card card--compact">
            <h3 class="card__title">${esc(p.name)}</h3>
            <span class="card__link">Learn more ${arrowSvg}</span>
          </a>`).join('\n')}
        </div>` : '';

  const strengthsList = (carrier.strengths || []).length > 0 ? `
        <h2>Why we recommend ${cname}</h2>
        <ul style="list-style:disc;padding-left:var(--space-xl);margin-bottom:var(--space-xl);">
          ${carrier.strengths.map(s => `<li>${esc(s)}</li>`).join('\n          ')}
        </ul>` : '';

  // No rating is printed until it carries an as-of date and a source (TRUST-05:
  // GUARD was shown A++ against its own A+, and no rating was dated).
  const ratingBadge = '';

  const breadcrumbs = renderBreadcrumbs([
    { name: 'Home', url: '/' },
    { name: 'Carriers', url: '/carriers/' },
    { name: carrier.name },
  ]);

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: `${carrier.name} Insurance | The Way Agency`,
    description: `${carrier.name} insurance through The Way Agency. ${carrier.description || `We represent ${carrier.name} for ${lineName.toLowerCase()}.`}`,
    canonical: `https://www.thewayagency.com/carriers/${encodeURIComponent(carrier.slug)}`,
    ogTitle: `${carrier.name} Insurance | The Way Agency`,
    ogDescription: carrier.description || `We represent ${carrier.name} at The Way Agency.`,
    ogUrl: `https://www.thewayagency.com/carriers/${encodeURIComponent(carrier.slug)}`,
    schema: `<script type="application/ld+json">
  ${jsonLd({"@context":"https://schema.org","@type":"Organization","name":carrier.name,"description":carrier.description||`${carrier.name} insurance carrier represented by The Way Agency.`})}
  </script>`,
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: 'Our Carriers',
    title: cname,
    subtitle: carrier.description || `We represent ${carrier.name} for ${lineName.toLowerCase()}.`,
    buttons: [
      { href: quoteHref, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
    ],
    minHeight: '38vh',
    variant: 'compact',
  })}

${breadcrumbs.html}
    <section class="section">
      <div class="container container--reading">
        ${ratingBadge}
${renderCarrierProfile(carrier)}
        ${productCards}
        ${strengthsList}
        <h2>How it works</h2>
        <p>As an independent agency, we represent ${cname} alongside other insurance companies. When you request a quote, we compare options from several of the companies we represent, ${cname} among them, and help you weigh coverage, service and price for your situation.</p>
        <p>As your agent, we help you choose coverage with ${cname} and help you file and follow up on claims.</p>
      </div>
    </section>

${renderCTA({
      title: `Ready to see what ${carrier.name} can offer?`,
      text: "Request a quote and we'll compare options from multiple carriers, including " + carrier.name + ".",
      buttons: [
        { href: quoteHref, text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
        { href: '/contact', text: 'Review my coverage', className: 'btn btn--outline-white btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

// ─── Carriers Index Page ────────────────────────

// First sentence without cutting "U.S." (TRUST-05): it ends at . ! or ? followed
// by whitespace and a capital letter, or by the end of the text.
function firstSentence(t) {
  const m = String(t || '').match(/^.*?[.!?](?=\s+[A-Z]|\s*$)/);
  return m ? m[0] : String(t || '');
}

function generateCarriersIndex(carriers, ctx) {
  const { office, renderNav, renderFooter, renderScripts } = ctx;
  const arrowSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';

  // Deduplicate carriers across lines
  const seen = new Set();
  const allCarriers = [];
  for (const line of ['personal', 'commercial']) {
    for (const c of (carriers[line] || [])) {
      if (!seen.has(c.slug)) {
        seen.add(c.slug);
        allCarriers.push({ ...c, line });
      }
    }
  }
  allCarriers.sort((a, b) => a.name.localeCompare(b.name));

  // Split into featured (have descriptions) and standard
  const featured = allCarriers.filter(c => c.description);
  const standard = allCarriers.filter(c => !c.description);

  // Ratings are not printed (see generateCarrierPage); the card text is the
  // description's first sentence without cutting "U.S." short.
  const featuredCards = featured.map(c => `          <a href="${safeUrl(`/carriers/${c.slug}`, 'carrier slug')}" class="card">
            <h3 class="card__title">${esc(c.name)}</h3>
            <p class="card__text">${esc(firstSentence(c.description))}</p>
            <span class="card__link">Learn more ${arrowSvg}</span>
          </a>`).join('\n');

  const standardList = standard.map(c => {
    return `<li>${esc(c.name)}</li>`;
  }).join('\n            ');

  return `<!DOCTYPE html>
<html lang="en">
${renderHead({
    title: 'Our Insurance Carriers | The Way Agency',
    description: 'The Way Agency represents insurance carriers including Travelers, Progressive, Chubb, Liberty Mutual, The Hartford, and more. We shop the market for you.',
    canonical: 'https://www.thewayagency.com/carriers/',
    ogTitle: 'Our Insurance Carriers | The Way Agency',
    ogDescription: 'We represent insurance carriers to find you the best coverage and price.',
    ogUrl: 'https://www.thewayagency.com/carriers/',
    schema: jsonLd({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "@id": "https://www.thewayagency.com/carriers/#webpage",
      "url": "https://www.thewayagency.com/carriers/",
      "name": "Our Insurance Carriers",
      "publisher": orgRef()
    }, 2),
  })}
<body>
  <a href="#main" class="skip-link">Skip to main content</a>
${renderNav()}
  <main id="main">

${renderHero({
    eyebrow: 'Our Carriers',
    title: 'Insurance carriers we represent',
    subtitle: 'We represent insurance carriers across personal and commercial lines. That means we shop the market for you and find the best combination of coverage, service, and price.',
    buttons: [
      { href: '/intake/', text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
    ],
    minHeight: '38vh',
    variant: 'compact',
  })}

    <section class="section">
      <div class="container">
        <div class="section-header">
          <p class="section-header__eyebrow">Featured Carriers</p>
          <h2>Companies we work with most</h2>
        </div>
        <div class="grid ${balancedGridClass(featured.length)}">
${featuredCards}
        </div>
      </div>
    </section>

    <section class="section section--light">
      <div class="container container--reading">
        <h2>All carriers we represent</h2>
        <p>In addition to our featured partners, we have access to these carriers for specialty and standard risks:</p>
        <ul class="name-list">
            ${standardList}
        </ul>
      </div>
    </section>

${renderCTA({
      title: 'Let us shop the market for you',
      text: 'Tell us what you need and we\'ll compare options from our full carrier lineup.',
      buttons: [
        { href: '/intake/', text: 'Get a Quote', className: 'btn btn--primary btn--lg' },
        { href: '/contact', text: 'Review my coverage', className: 'btn btn--outline-white btn--lg' },
      ],
      contactMethods: true,
    }, office)}
  </main>

${renderFooter()}
${renderScripts()}
</body>
</html>`;
}

module.exports = {
  summaryLead, runningName, coverageName,
  getTestimonialsForLine,
  hubConfig,
  generateHubPage,
  generateProductPage,
  generateCityPage,
  generateCountyPage,
  generateIndustryPage,
  generateCarrierPage,
  generateCarriersIndex,
  generateIndustriesIndex,
  renderCarrierStrip,
  balancedGridClass,
  renderHead,
  renderHero,
  renderCTA,
  renderInlineForm,
  quoteCtaLabel,
  HEALTH_HELD_LINES,
};
