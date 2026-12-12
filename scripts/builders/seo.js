/**
 * SEO & Version Injection
 * Handles git info, build versioning, GTM injection, and the review badge markers.
 */

const { execSync } = require('child_process');
const { renderReviewBadgeMarkers } = require('../lib/review-badge');
const { renderStatBandMarkers } = require('../lib/stat-band');
const { renderContactPair, CONTACT_PAIR_MARKER } = require('../shared-templates');
const { renderProofMarkers } = require('../lib/proof');
const { applyHeadAssets } = require('../lib/head-assets');
const { applyHeroPhoto, heroPhotosUnplaced } = require('../lib/hero-photo');
const { pageContextFor } = require('../lib/page-context');

// Pages that load no third-party tags (TRUST-08). /portal/?t= and
// /partner/?token= carry bearer tokens in the URL, and GA4, Clarity and the
// GTM-loaded Meta Pixel collect page URLs; /login is staff sign-in. Output
// paths come from assets.js copyPortalPages (/portal/index.html,
// /partner/index.html) and copyRootPages (/login.html). /intake/ keeps GTM.
// pii-and-privacy decisions D1 (option A) and D4 (drop tags on /login).
const NO_TAG_PAGE = /^\/(portal|partner)\/|^\/login(\.html|\/|$)/;
function isNoTagPage(outputPath) { return !!(outputPath && NO_TAG_PAGE.test(outputPath)); }

function getGitInfo(ROOT) {
  try {
    const commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT }).toString().trim();
    return { commit, branch };
  } catch {
    return { commit: 'unknown', branch: 'unknown' };
  }
}

function createVersionInfo(ROOT) {
  const gitInfo = getGitInfo(ROOT);
  const buildDate = new Date().toISOString();
  const buildVersion = `${buildDate.split('T')[0]}-${gitInfo.commit}`;
  return { gitInfo, buildDate, buildVersion };
}

// Mobile-menu call + text pair (CONV-04, CONTENT_RULES rule 3; above-the-fold
// Step 6.2). Rendered into the HTML for every page with the site nav, so it no
// longer depends on app.js (which used to inject a tel:-only link at load).
// components.css shows it only inside the mobile menu; on desktop the header's
// utility bar (NAV_UTILITY_HTML, below) carries the call + text pair.
const NAV_CONTACT_HTML = '<div class="nav__contact">'
  + '<a href="tel:+15024135335" class="nav__phone"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg> <span>Call (502) 413-5335</span></a>'
  + '<a href="sms:+15024135335" class="nav__phone nav__phone--text"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> <span>Text</span></a>'
  + '</div>';

const PHONE_SVG = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
const TEXT_SVG = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

// Desktop header utility bar (UX-01, BEN-08, BEN-10, UX-14): a route for
// existing clients (claims, policy changes, ID cards) on the left; Contact and
// the call + text pair on the right, the number shown once. Every link goes to a
// page that exists (/about/claims and its #policy-help section, /contact) or to
// the agency's one number. Hidden at 968 px and below, where the menu carries
// the pair (NAV_CONTACT_HTML) and the sticky bar adds Call / Text / Get a Quote.
// Rendered into every page with the site nav, the frozen blog pages included,
// so no page copy can drift.
const NAV_UTILITY_HTML = '<div class="nav__utility"><div class="nav__utility-inner">'
  + '<p class="nav__utility-group"><span class="nav__utility-label">Clients:</span>'
  + '<a href="/about/claims">File a claim</a>'
  + '<a href="/about/claims#policy-help">Policy changes &amp; ID cards</a></p>'
  + '<p class="nav__utility-group"><a href="/contact">Contact</a>'
  + `<a href="tel:+15024135335">${PHONE_SVG}Call (502) 413-5335</a>`
  + `<a href="sms:+15024135335">${TEXT_SVG}Text us</a></p>`
  + '</div></div>';

// Class on <html> of every page that carries the bar. components.css keys the
// taller header (--nav-height 112px at 969 px and wider) on it, so a page with
// the nav but no bar (the /intake/ quote flow) keeps the 76px header.
const NAV_UTILITY_ROOT_CLASS = 'has-nav-utility';

/** Add `cls` to the document's <html> tag (keeping any class it has). */
function addRootClass(html, cls, outputPath) {
  const m = /<html\b([^>]*)>/i.exec(html);
  if (!m) throw new Error(`nav__utility: ${outputPath || 'a page'} has no <html> tag to mark with ${cls}`);
  const attrs = m[1];
  const c = /\sclass="([^"]*)"/.exec(attrs);
  const next = c
    ? (c[1].split(/\s+/).includes(cls) ? attrs : attrs.replace(c[0], ` class="${(c[1] + ' ' + cls).trim()}"`))
    : `${attrs} class="${cls}"`;
  return html.slice(0, m.index) + `<html${next}>` + html.slice(m.index + m[0].length);
}

/**
 * Insert NAV_UTILITY_HTML as the first row of the site nav (the
 * <nav class="nav" id="nav"> that holds #navLinks) and mark <html> with
 * NAV_UTILITY_ROOT_CLASS. A page with the menu but not that nav element fails
 * the build rather than ship without the bar.
 */
function injectNavUtility(html, outputPath) {
  if (!html.includes('id="navLinks"') || html.includes('class="nav__utility"')) return html;
  const m = /<nav class="nav" id="nav"[^>]*>/.exec(html);
  if (!m || m.index > html.indexOf('id="navLinks"')) throw new Error(`nav__utility: ${outputPath || 'a page'} has #navLinks but no <nav class="nav" id="nav"> around it`);
  const at = m.index + m[0].length;
  return addRootClass(html.slice(0, at) + '\n      ' + NAV_UTILITY_HTML + html.slice(at), NAV_UTILITY_ROOT_CLASS, outputPath);
}

/**
 * Insert NAV_CONTACT_HTML right before the menu's "Get a Quote" button
 * (the last .btn--primary link inside #navLinks). A page that has the nav but
 * not that button fails the build: a silent skip would ship a menu without the
 * pair.
 */
function injectNavContact(html, outputPath) {
  const at = html.indexOf('id="navLinks"');
  if (at < 0 || html.includes('class="nav__contact"')) return html;
  const navEnd = html.indexOf('</nav>', at);
  const segment = html.slice(at, navEnd < 0 ? html.length : navEnd);
  const re = /<a\b[^>]*\bclass="[^"]*\bbtn btn--primary\b[^"]*"[^>]*>/g;
  let last = -1;
  let m;
  while ((m = re.exec(segment)) !== null) last = m.index;
  if (last < 0) throw new Error(`nav__contact: ${outputPath || 'a page'} has #navLinks but no "Get a Quote" button to place the call/text pair before`);
  const pos = at + last;
  return html.slice(0, pos) + NAV_CONTACT_HTML + html.slice(pos);
}

function createInjectVersion({ buildVersion, gitInfo, buildDate, reviews, licensedStates, office, testimonials, testimonialsBlocklist, renderHead_GTM, renderBody_GTM, heroPhotos, env }) {
  const versionMeta = `<meta name="build-version" content="${buildVersion}">`;
  const versionComment = `<!-- build: ${buildVersion} | ${gitInfo.branch} | ${buildDate} -->`;
  const versionFooter = `<!-- build: ${buildVersion} -->`;
  // Routes that got their hero photo; injectVersion.heroPhotosUnplaced() names the rest.
  const heroPhotosPlaced = new Set();

  function injectVersion(html, outputPath) {
    // Add meta tag after charset
    html = html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">\n  ${versionMeta}`);
    // Add build comment after doctype
    html = html.replace('<!DOCTYPE html>', `<!DOCTYPE html>\n${versionComment}`);
    // Add version to footer bottom
    html = html.replace(
      /(<div class="footer__legal-links">[\s\S]*?<\/div>\s*<\/div>)/,
      `$1\n      ${versionFooter}`
    );
    // Handcrafted pages mark where the Google rating badge goes; fill it from
    // the current data, or with nothing when the rating is missing or stale
    // (TRUST-14). Visible text only: the agency's own rating is never JSON-LD (SCHEMA-03).
    html = renderReviewBadgeMarkers(html, reviews, outputPath || 'a page');
    // The About stat band: the licensed-state count from data/entity.json and the
    // Google figures from the same googleRating() as the badge, never typed by hand
    // (DES-02, BEN-03). Google figures drop out when the rating is null.
    html = renderStatBandMarkers(html, { states: licensedStates, reviews }, outputPath || 'a page');
    // Hand-made pages mark where a CTA group's call + text pair goes (VIS-15):
    // one copy of the markup, scripts/shared-templates.js renderContactPair.
    html = html.split(CONTACT_PAIR_MARKER).join(renderContactPair());
    // The proof strip and the recent Google review cards (BEN-04, DES-13), from
    // the same rating and data/testimonials.json; a marker the build has no
    // data for throws (scripts/lib/proof.js).
    html = renderProofMarkers(html, {
      reviews, office, testimonials,
      blocked: (testimonialsBlocklist && testimonialsBlocklist.blocked) || [],
      approved: (testimonialsBlocklist && testimonialsBlocklist.home_approved) || [],
    }, outputPath || 'a page');
    // Self-hosted font, mark-only icons, per-section share card (SEO-11, DES-09,
    // SEO-05): one rewrite for every page, hand-made or generated.
    html = applyHeadAssets(html, outputPath);
    // The hero photo slot (VIS-02): a page data/hero-photos.json maps gets its photo
    // in the hero; every other page is unchanged (scripts/lib/hero-photo.js).
    html = applyHeroPhoto(html, heroPhotos, outputPath, heroPhotosPlaced);
    // Add hreflang if not already present
    if (!html.includes('hreflang')) {
      const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)">/);
      if (canonicalMatch) {
        html = html.replace(canonicalMatch[0], `${canonicalMatch[0]}\n  <link rel="alternate" hreflang="en-US" href="${canonicalMatch[1]}">`);
      }
    }
    // Add noindex for portal, intake, partner, login pages
    if (!html.includes('name="robots"')) {
      const canonicalUrl = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1] || '';
      const isNoindex = /\/(intake|portal|partner|login)[\/.]/.test(canonicalUrl) ||
        (outputPath && /\/(intake|portal|partner|login)[\/.]/.test(outputPath));
      if (isNoindex) {
        html = html.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <meta name="robots" content="noindex, nofollow">');
      }
    }
    html = injectNavContact(html, outputPath);
    html = injectNavUtility(html, outputPath);
    // The menu toggle names the panel it controls and starts collapsed (PERF-07);
    // app.js keeps aria-expanded in step.
    html = html.replace(/<button class="nav__toggle" id="navToggle"([^>]*)>/g, (tag, rest) => {
      let extra = '';
      if (!/\saria-controls=/.test(rest)) extra += ' aria-controls="navLinks"';
      if (!/\saria-expanded=/.test(rest)) extra += ' aria-expanded="false"';
      return `<button class="nav__toggle" id="navToggle"${extra}${rest}>`;
    });
    // Cache-bust JS and CSS with build version
    html = html.replace(/src="\/src\/js\/([\w-]+)\.js"/g, `src="/src/js/$1.js?v=${buildVersion}"`);
    html = html.replace(/href="\/src\/css\/(\w+)\.css"/g, `href="/src/css/$1.css?v=${buildVersion}"`);

    // Inject GTM head snippet (before </head>) and body snippet (after <body>).
    // Token-bearing and staff-auth pages load no third-party tags (TRUST-08):
    // renderHead_GTM() also carries the Clarity snippet, and GTM loads GA4 and
    // the Meta Pixel, so skipping it removes all of them. Cloudflare's own
    // edge injections are outside the build (owner: gateway off).
    // A page that writes a person's name into its text from the URL fragment opts out
    // with <meta name="twa-analytics" content="none">: GTM's Clarity session replay
    // records page text and GA records document.title.
    // A page that already carries the head (the generated blog templates, which
    // pass their own page context) has gtm.js, or on a preview build with no GTM
    // environment, the context script alone.
    if (!isNoTagPage(outputPath) && !html.includes('gtm.js') && !html.includes('TWA_PAGE_CTX') && !/<meta name="twa-analytics" content="none">/.test(html)) {
      // The page's own address names its context: its canonical link, else the
      // output path (lead-measurement 3.3.4). A page that is neither gets 'other'.
      const canon = (html.match(/<link rel="canonical" href="https?:\/\/[^/"]+([^"]*)">/) || [])[1];
      const pageCtx = pageContextFor(canon || outputPath || '/page-without-an-address');
      html = html.replace('</head>', renderHead_GTM({ pageCtx, env }) + '\n</head>');
      const body = renderBody_GTM({ env });
      if (body) html = html.replace(/<body[^>]*>/, '$&\n' + body);
    }
    return html;
  }
  // The data/hero-photos.json routes no page written so far matched (VIS-02);
  // build.js fails on any once every page is written.
  injectVersion.heroPhotosUnplaced = () => heroPhotosUnplaced(heroPhotos, heroPhotosPlaced);
  return injectVersion;
}

module.exports = { getGitInfo, createVersionInfo, createInjectVersion, injectNavContact, injectNavUtility, NAV_CONTACT_HTML, NAV_UTILITY_HTML, NAV_UTILITY_ROOT_CLASS, isNoTagPage };
