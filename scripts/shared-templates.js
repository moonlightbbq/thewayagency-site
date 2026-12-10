/**
 * Shared HTML template renderers for The Way Agency site.
 *
 * Used by build.js and generate-blog.js to ensure nav, footer,
 * and script blocks are identical across all generated pages.
 *
 * Usage:
 *   const { renderNav, renderFooter, renderScripts } = require('./shared-templates');
 *   const office = { street: '...', city: '...', state: '...', zip: '...', phone: '...', email: '...' };
 *   const html = renderNav() + content + renderFooter(office) + renderScripts();
 */

// The Google rating badge (TRUST-14).
const { renderReviewBadge } = require('./lib/review-badge');
// data/locations.json office fields are text (security lap 2026-11, L7b-02).
const { escHtml: esc, safeUrl } = require('./lib/html-safety');
const { stateCodesText } = require('./lib/entity');
const { licensedStates } = require('./lib/licensed-states'); // the footer's licence line: data/entity.json

// The call + text pair of every CTA group (VIS-15, UX-01, BEN-08): "Call or text
// (502) 413-5335" with two equal tap targets, the number shown once, both links
// to the agency's one number and no prefilled text body (CONTENT_RULES rule 3).
// It sits under the primary button in heroes and CTA bands (components.css
// .contact-pair). Hand-made pages write the marker CONTACT_PAIR_MARKER and the
// build fills it (scripts/builders/seo.js), so there is one copy of the markup.
const CONTACT_PAIR_MARKER = '<!--render:contact-pair-->';
const CONTACT_PHONE_SVG = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
const CONTACT_TEXT_SVG = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

function renderContactPair() {
  return '<div class="contact-pair">'
    + '<span class="contact-pair__label">Call or text (502) 413-5335</span>'
    + renderContactActions('(502) 413-5335')
    + '</div>';
}

/** '(502) 413-5335' -> '+15024135335' for tel: and sms: links. */
function phoneHref(phone) {
  const d = String(phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (d.length !== 10) throw new Error(`contact pair: cannot read phone "${phone}"`);
  return `+1${d}`;
}

/**
 * The pair's two buttons alone (Call, Text), for a card that already says "call or
 * text us" (the /personal/ help card): 44px targets from the CTA system, with
 * hrefs read from the office phone in data/locations.json.
 */
function renderContactActions(phone) {
  const href = phoneHref(phone);
  const shown = esc(phone);
  return '<span class="contact-pair__actions">'
    + `<a class="contact-pair__btn" href="tel:${href}" aria-label="Call ${shown}">${CONTACT_PHONE_SVG}Call</a>`
    + `<a class="contact-pair__btn" href="sms:${href}" aria-label="Text ${shown}">${CONTACT_TEXT_SVG}Text</a>`
    + '</span>';
}

function renderNav() {
  return `  <nav class="nav" id="nav">
    <div class="nav__inner">
      <a href="/" class="nav__logo" aria-label="Home">
        <img src="/src/assets/images/logo-horizontal-2x.png" alt="The Way Agency" width="203" height="40" fetchpriority="high" style="height:40px;width:auto;">
      </a>
      <div class="nav__links" id="navLinks">
        <div class="nav__dropdown">
          <a href="/personal/" class="nav__link">Personal</a>
          <div class="nav__dropdown-menu">
            <a href="/personal/home" class="nav__dropdown-item">Home</a>
            <a href="/personal/auto" class="nav__dropdown-item">Auto</a>
            <a href="/personal/renters" class="nav__dropdown-item">Renters</a>
            <a href="/personal/condo" class="nav__dropdown-item">Condo</a>
            <a href="/personal/landlord" class="nav__dropdown-item">Landlord</a>
            <a href="/personal/umbrella" class="nav__dropdown-item">Umbrella</a>
            <a href="/personal/flood" class="nav__dropdown-item">Flood</a>
            <a href="/personal/motorcycle" class="nav__dropdown-item">Motorcycle</a>
            <a href="/personal/boat" class="nav__dropdown-item">Boat</a>
            <a href="/personal/rv" class="nav__dropdown-item">RV</a>
            <a href="/personal/classic-car" class="nav__dropdown-item">Classic Car</a>
            <a href="/personal/earthquake" class="nav__dropdown-item">Earthquake</a>
            <a href="/personal/pet" class="nav__dropdown-item">Pet</a>
          </div>
        </div>
        <div class="nav__dropdown">
          <a href="/commercial/" class="nav__link">Commercial</a>
          <div class="nav__dropdown-menu">
            <a href="/commercial/general-liability" class="nav__dropdown-item">General Liability</a>
            <a href="/commercial/commercial-property" class="nav__dropdown-item">Commercial Property</a>
            <a href="/commercial/commercial-auto" class="nav__dropdown-item">Commercial Auto</a>
            <a href="/commercial/workers-compensation" class="nav__dropdown-item">Workers Comp</a>
            <a href="/commercial/cyber" class="nav__dropdown-item">Cyber</a>
            <a href="/commercial/bonds" class="nav__dropdown-item">Bonds</a>
            <a href="/commercial/builders-risk" class="nav__dropdown-item">Builders Risk</a>
            <a href="/commercial/special-event" class="nav__dropdown-item">Special Events</a>
            <a href="/commercial/professional-liability" class="nav__dropdown-item">Professional Liability</a>
          </div>
        </div>
        <div class="nav__dropdown">
          <a href="/life/" class="nav__link">Life</a>
          <div class="nav__dropdown-menu">
            <a href="/life/term-life" class="nav__dropdown-item">Term Life</a>
            <a href="/life/whole-life" class="nav__dropdown-item">Whole Life</a>
            <a href="/life/annuities" class="nav__dropdown-item">Annuities</a>
            <a href="/life/disability" class="nav__dropdown-item">Disability</a>
            <a href="/life/final-expense" class="nav__dropdown-item">Final Expense</a>
          </div>
        </div>
        <div class="nav__dropdown">
          <a href="/health/" class="nav__link">Health</a>
          <div class="nav__dropdown-menu">
            <a href="/health/medicare" class="nav__dropdown-item">Medicare</a>
            <a href="/health/medicaid" class="nav__dropdown-item">Medicaid</a>
            <a href="/health/individual-health" class="nav__dropdown-item">Individual Health</a>
            <a href="/health/family-health" class="nav__dropdown-item">Family Health</a>
            <a href="/health/group-health" class="nav__dropdown-item">Group Health</a>
            <a href="/health/supplemental-health" class="nav__dropdown-item">Supplemental Health</a>
            <a href="/health/dental-vision" class="nav__dropdown-item">Dental &amp; Vision</a>
          </div>
        </div>
        <div class="nav__dropdown">
          <a href="/about/" class="nav__link">About</a>
          <div class="nav__dropdown-menu" style="grid-template-columns:1fr;">
            <a href="/about/" class="nav__dropdown-item">Who We Are</a>
            <a href="/about/team" class="nav__dropdown-item">Our Team</a>
            <a href="/about/locations" class="nav__dropdown-item">Where We Serve</a>
            <a href="/about/community" class="nav__dropdown-item">Community</a>
            <a href="/about/careers" class="nav__dropdown-item">Careers</a>
            <a href="/about/claims" class="nav__dropdown-item">Claims &amp; Policy Help</a>
            <a href="/contact" class="nav__dropdown-item">Contact</a>
          </div>
        </div>
        <a href="/blog/" class="nav__link">Blog</a>
        <a href="/intake/" class="btn btn--primary">Get a Quote</a>
      </div>
      <button class="nav__toggle" id="navToggle" aria-label="Toggle menu"><span></span><span></span><span></span></button>
    </div>
  </nav>`;
}

// The footer's service-area group (LOCAL-01): the two priority-market hubs and
// the full list, extensionless. The 34 hand-made pages under src/ carry the same
// block as text (tests/priority-hubs.test.js keeps every copy identical to this).
const SERVICE_AREA_LINKS = [
  ['/insurance/owensboro-ky', 'Owensboro &amp; Daviess County'],
  ['/insurance/mt-washington-ky', 'Mt. Washington &amp; Bullitt County'],
  ['/about/locations', 'All service areas'],
];

function renderServiceAreasColumn() {
  return `      <div data-footer-group="service-areas">
        <h2 class="footer__heading">Service Areas</h2>
        <div class="footer__link-list">
${SERVICE_AREA_LINKS.map(([href, text]) => `          <a href="${href}">${text}</a>`).join('\n')}
        </div>
      </div>`;
}

// `reviews` is scripts/lib/review-badge.js googleRating(agency) or null: no
// badge without a fresh rating and a listing URL (TRUST-14; no fallback rating or count).
function renderFooter(office, reviews) {
  return `  <footer class="footer">
    <div class="footer__grid">
      <div class="footer__brand">
        <img class="footer__logo" src="/src/assets/images/logo-horizontal-white-2x.png" alt="The Way Agency" width="183" height="36" style="height:36px;width:auto;" loading="lazy">
        <address class="footer__address" style="font-style:normal;">${esc(office.street)}<br>${esc(office.city)}, ${esc(office.state)} ${esc(office.zip)}</address>
        <div class="footer__contact-link">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
          <a href="tel:+15024135335">Call ${esc(office.phone)}</a>
        </div>
        <div class="footer__contact-link">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <a href="sms:+15024135335">Text ${esc(office.phone)}</a>
        </div>
        <div class="footer__contact-link">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
          <a href="mailto:${esc(office.email)}">${esc(office.email)}</a>
        </div>
        <p style="font-size:var(--text-xs);margin-top:var(--space-md);color:rgba(255,255,255,0.5);">Mon\u2013Fri: 9:00 AM \u2013 5:00 PM</p>
        ${renderReviewBadge('footer', reviews)}
        <div class="footer__socials">
          <a href="https://www.facebook.com/TheWayAgency/" aria-label="Facebook" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
          </a>
          <a href="https://www.instagram.com/thewayagencyins/" aria-label="Instagram" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="5"/><circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none"/></svg>
          </a>
          <a href="https://www.linkedin.com/company/the-way-agency-insurance" aria-label="LinkedIn" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2zM4 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>
          </a>
        </div>
      </div>
      <div>
        <h2 class="footer__heading">Personal</h2>
        <div class="footer__link-list">
          <a href="/personal/home">Home</a>
          <a href="/personal/auto">Auto</a>
          <a href="/personal/renters">Renters</a>
          <a href="/personal/umbrella">Umbrella</a>
          <a href="/personal/flood">Flood</a>
        </div>
      </div>
      <div>
        <h2 class="footer__heading">Commercial</h2>
        <div class="footer__link-list">
          <a href="/commercial/general-liability">General Liability</a>
          <a href="/commercial/commercial-property">Property</a>
          <a href="/commercial/commercial-auto">Auto</a>
          <a href="/commercial/workers-compensation">Workers Comp</a>
          <a href="/commercial/cyber">Cyber</a>
        </div>
      </div>
${renderServiceAreasColumn()}
      <div>
        <h2 class="footer__heading">Company</h2>
        <div class="footer__link-list">
          <a href="/about/">About Us</a>
          <a href="/about/team">Our Team</a>
          <a href="/about/locations">Where We Serve</a>
          <a href="/blog/">Blog</a>
          <a href="/intake/">Get a Quote</a>
          <a href="/about/claims">Claims &amp; Policy Help</a>
          <a href="/contact">Contact</a>
        </div>
      </div>
    </div>
    <div class="footer__bottom">
      <p>&copy; ${new Date().getFullYear()} The Way Agency. All rights reserved. &middot; <span style="white-space:nowrap">Website by <a href="https://waiveflow.com/" rel="noopener" target="_blank" style="text-decoration:underline;text-underline-offset:2px">WaiveFlow</a></span></p>
      <div class="footer__legal-links">
        <a href="/disclosures">Disclosures</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </div>
    </div>
    <p class="footer__license">Licensed in ${stateCodesText(licensedStates(), { conj: '&amp;' })}. Way Associates, Inc dba The Way Agency.</p>
  </footer>`;
}

// ─── Hero (DES-04, VIS-02, BEN-15) ──────────────
// One hero component in six families; each family has its own surface and its
// own use of the brand device (components.css "Hero"), so page types read apart:
//   home      navy, display type, the logo mark as a full-height supergraphic
//   hub       navy, a local photo panel captioned with the place (`place`)
//   product   light, the mark in a tile (line and product pages)
//   industry  white, a navy panel cut at 45 degrees by the bands
//   article   white article header, no art (blog posts)
//   utility   light and compact, small bands at the right edge
// .hero__media is the photo slot: a photo is added later as <img alt=""> inside
// it (photography waits on the owner); without one the slot shows the device.
// Hand-written pages (src/pages) use the same markup; tests/hero-families.test.js
// holds every built page to it.
const HERO_FAMILIES = ['home', 'hub', 'product', 'industry', 'article', 'utility'];
// Light surfaces take the navy outline button where a dark hero has the white one.
const LIGHT_HEROES = new Set(['product', 'industry', 'article', 'utility']);
const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';

// A hero button: the template's tel:/sms: links, else a checked site link.
const heroButtonHref = (h) => (/^(?:tel|sms):\+?[0-9]+$/.test(String(h)) ? String(h) : safeUrl(h, 'hero button'));

/**
 * `title` is markup the caller builds (the template's <br> or the accent <span>);
 * callers escape any data in it. eyebrow, eyebrowHref, eyebrowTrail, subtitle,
 * place and the buttons are text and are encoded here. eyebrowTrail is a plain
 * label after the (linked) eyebrow, behind a hidden "/": a link names the page
 * it goes to, and the trail says where this page sits ("Blog / Personal
 * Insurance"). A linked or trailed label sits in one .hero__eyebrow-text span.
 *
 * One CTA system (VIS-15, UX-01): after the buttons comes the shared call + text
 * pair, so call and text are in the first viewport of every generated page.
 * `contact: false` leaves it out (the held health pages, until PR #63).
 */
function renderHero({ family = 'utility', eyebrow, eyebrowHref, eyebrowTrail, eyebrowTrailHref, title, subtitle, buttons, place, contact = true } = {}) {
  if (!HERO_FAMILIES.includes(family)) throw new Error(`renderHero: unknown hero family "${family}"`);
  const light = LIGHT_HEROES.has(family);
  const label = eyebrow ? (eyebrowHref ? `<a href="${safeUrl(eyebrowHref, 'hero eyebrow')}">${esc(eyebrow)}</a>` : esc(eyebrow)) : '';
  // eyebrowTrailHref links the trail too (a post's category filter on the blog index, DES-11).
  const trailText = eyebrowTrail && eyebrowTrailHref ? `<a href="${safeUrl(eyebrowTrailHref, 'hero eyebrow')}">${esc(eyebrowTrail)}</a>` : esc(eyebrowTrail || '');
  const trail = label && eyebrowTrail ? `<span class="hero__eyebrow-sep" aria-hidden="true"> / </span>${trailText}` : '';
  // The eyebrow is a flex row of two items, the mark and the label. A label with
  // a link or a trail is wrapped in one .hero__eyebrow-text box: left bare, the
  // link, the separator and the trail would each be a flex item and wrap in
  // their own columns on a phone, instead of as one line of type.
  const text = eyebrowHref || trail ? `<span class="hero__eyebrow-text">${label}${trail}</span>` : label;
  const eyebrowHtml = label ? `\n      <p class="hero__eyebrow">${text}</p>` : '';
  const subtitleHtml = subtitle ? `\n      <p class="hero__subtitle">${esc(subtitle)}</p>` : '';
  const buttonClass = (c) => {
    const cls = String(c || 'btn btn--primary btn--lg');
    return light ? cls.replace(/\bbtn--outline-white\b/, 'btn--outline') : cls;
  };
  const buttonHtml = (b) => `<a href="${heroButtonHref(b.href)}" class="${esc(buttonClass(b.className))}">${esc(b.text)}</a>`;
  // A call button followed by a text button is one unit (.hero__pair): when the
  // row wraps, the pair moves to the next line together, so "Or Text" is never
  // left alone, split from its "Call" partner.
  const items = [];
  for (let i = 0; i < (buttons || []).length; i++) {
    const b = buttons[i], next = buttons[i + 1];
    if (next && /^tel:/.test(String(b.href)) && /^sms:/.test(String(next.href))) {
      items.push(`<span class="hero__pair">${buttonHtml(b)}${buttonHtml(next)}</span>`);
      i++;
    } else items.push(buttonHtml(b));
  }
  const buttonsHtml = items.length > 0 ? `\n      <div class="hero__actions">\n${items.map((h) => `        ${h}`).join('\n')}\n      </div>` : '';
  const placeHtml = place ? `<p class="hero__place">${PIN_SVG}${esc(place)}</p>` : '';
  const artHtml = family === 'article' ? '' : `\n    <div class="hero__art"><div class="hero__media"></div>${placeHtml}</div>`;
  return `  <section class="hero hero--${family}">
    <div class="hero__content">${eyebrowHtml}
      <h1 class="hero__title">${title}</h1>${subtitleHtml}${buttonsHtml}${contact ? `\n      ${renderContactPair()}` : ''}
    </div>${artHtml}
  </section>`;
}

function renderHead_GTM() {
  // GTM head snippet + Microsoft Clarity — goes in <head> before </head>
  return `
  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  })(window,document,'script','dataLayer','GTM-MCQG9SN3');</script>
  <!-- End Google Tag Manager -->
  <!-- Microsoft Clarity -->
  <script type="text/javascript">(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","w1trotz02p");</script>`;
}

function renderBody_GTM() {
  // GTM noscript — goes immediately after <body>
  return `  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-MCQG9SN3"
  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) -->`;
}

function renderScripts() {
  return `  <div id="ai-chat-root"></div>
  <script src="/src/js/app.js" defer></script>`;
}

module.exports = { renderNav, renderFooter, renderScripts, renderHead_GTM, renderBody_GTM, renderServiceAreasColumn, SERVICE_AREA_LINKS, renderContactPair, renderContactActions, CONTACT_PAIR_MARKER, renderHero, HERO_FAMILIES };
