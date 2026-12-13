/* ═══════════════════════════════════════════════
   THE WAY AGENCY  -  Lead Generation Engine
   Version 3.0  -  Production-grade analytics + attribution
   ═══════════════════════════════════════════════ */

(function() {
  'use strict';

  // ═══════════════════════════════════════════════
  // ERROR BOUNDARY & FEATURE DETECTION
  // ═══════════════════════════════════════════════
  var _errorCount = 0;
  var FEATURES = {
    fetch: typeof fetch === 'function',
    localStorage: (function() { try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return true; } catch(e) { return false; } })(),
    crypto: !!(window.crypto && window.crypto.subtle),
    intersectionObserver: typeof IntersectionObserver === 'function',
  };

  window.onerror = function(msg, src, line, col, err) {
    if (_errorCount >= 5) return;
    _errorCount++;
    try {
      if (FEATURES.fetch) {
        fetch('https://sage.thewayagency.com/api/errors/client', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: String(msg).slice(0, 500), source: src, line: line, col: col, stack: err && err.stack ? err.stack.slice(0, 1000) : '', url: location.href, ua: navigator.userAgent }),
        }).catch(function() {});
      }
    } catch(e) {}
  };

  window.addEventListener('unhandledrejection', function(e) {
    if (_errorCount >= 5) return;
    _errorCount++;
    var reason = e.reason ? String(e.reason.message || e.reason).slice(0, 500) : 'Unknown';
    try {
      if (FEATURES.fetch) {
        fetch('https://sage.thewayagency.com/api/errors/client', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'Unhandled rejection: ' + reason, url: location.href, ua: navigator.userAgent }),
        }).catch(function() {});
      }
    } catch(e) {}
  });

  // Broken image handler
  document.addEventListener('error', function(e) {
    if (e.target.tagName === 'IMG') {
      e.target.outerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;width:' + (e.target.width || 40) + 'px;height:' + (e.target.height || 40) + 'px;background:#f1f5f9;border-radius:8px;color:#94a3b8;font-size:14px;">&#128247;</span>';
    }
  }, true);

  // Test trigger
  if (new URLSearchParams(location.search).has('twa_test_error')) {
    setTimeout(function() { throw new Error('TWA test error — this is intentional'); }, 100);
  }

  // ─── Configuration ───────────────────────────
  const CONFIG = {
    webhookUrl: 'https://sage.thewayagency.com/api/intake/lead',
    turnstileSiteKey: '0x4AAAAAACuOvP2DfWPQJz9W',
    phone: '(502) 413-5335',
    phoneRaw: '+15024135335',
    email: 'hello@thewayagency.com',
    textNumber: '(502) 413-5335',
    calendarUrl: '',
    // GA4 + Meta Pixel are loaded by GTM (GTM-MCQG9SN3). Do not initialize here.
    // GA4 measurement ID: G-0LQ0W8VBR7 (configure in GTM, not in code — verified live 2026-06-23 in sage src/lib/api-config.js)
    debug: new URLSearchParams(window.location.search).has('twa_debug'),
  };

  // ─── Utility ─────────────────────────────────
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  // The floating contact controls (the sticky call / text / quote bar, the chat
  // bubble and panel) sit in one <aside aria-label="Quick contact">, so nothing
  // on the page is outside a landmark (A11Y-08). Made on first use, so a page
  // with no floating control has no empty landmark.
  function quickContactRegion() {
    var region = document.getElementById('quick-contact');
    if (!region) {
      region = document.createElement('aside');
      region.id = 'quick-contact';
      region.setAttribute('aria-label', 'Quick contact');
      document.body.appendChild(region);
    }
    return region;
  }
  function $$(sel, ctx) { return Array.from((ctx || document).querySelectorAll(sel)); }
  function createElement(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    });
    if (children) {
      // WARNING: caller must ensure children is trusted HTML or use textContent
      if (typeof children === 'string') el.innerHTML = children;
      else if (Array.isArray(children)) children.forEach(c => el.appendChild(c));
    }
    return el;
  }


  // ═══════════════════════════════════════════════
  // A/B TESTING FRAMEWORK
  // ═══════════════════════════════════════════════
  const AB_EXPERIMENTS = {
    // v2 replaces 'hero-cta' (control / free-quote / 'Compare Rates Now'):
    // the button opens the intake form, not a live rate comparison, so the
    // 'compare' arm promised something the page does not do. New name, not an
    // edited arm list: changing the arm count re-buckets returning visitors.
    // The data-ab-test="hero-cta" selector is the button, not the test name.
    'hero-cta-v2': {
      variants: {
        control: { '[data-ab-test="hero-cta"]': null },
        'free-quote': { '[data-ab-test="hero-cta"]': 'Get a Free Quote' },
      },
      // Uniform split — hashAssign has never read weights; a weighted
      // rollout must launch as a NEW test name (re-bucketing mid-test
      // contaminates returning-visitor assignment).
    },
    // 'dob-required' and 'intake-call-or-text' moved INLINE to src/intake.html
    // (registered via TWA.assignVariant/pushExposure): app.js never loads on
    // /intake/, so both tests were permanently inert here while still pushing
    // ab_exposure on every other page — poisoning the exposure data.
    // 'dob-required' has since been CONCLUDED (owner, 2026-10-18; no readout):
    // do not re-register it here or there.
  };

  // Visitor id / tracking ids / A-B hash live in src/js/attribution.js
  // (window.TWA). The build prepends that file to this one, so TWA always
  // exists by the time these run; /intake/ loads it standalone.
  function getVisitorId() { return window.TWA.getVisitorId(); }
  function getTrackingIds() { return window.TWA.getTrackingIds(); }
  function hashAssign(visitorId, testName, variantCount) { return window.TWA.hashAssign(visitorId, testName, variantCount); }

  function initABTests() {
    const params = new URLSearchParams(window.location.search);
    const forceVariant = params.get('force_variant');
    const visitorId = getVisitorId();

    Object.entries(AB_EXPERIMENTS).forEach(([testName, config]) => {
      const variantNames = Object.keys(config.variants);
      let chosenIdx;
      if (forceVariant && variantNames.includes(forceVariant)) {
        chosenIdx = variantNames.indexOf(forceVariant);
      } else {
        chosenIdx = hashAssign(visitorId, testName, variantNames.length);
      }
      const chosenName = variantNames[chosenIdx];
      const changes = config.variants[chosenName];

      // Apply DOM changes
      Object.entries(changes).forEach(([selector, newText]) => {
        if (newText === null) return; // control — no change
        const el = document.querySelector(selector);
        if (el) el.textContent = newText;
      });

      // Tag what the test owns, control included, so a click and the lead it
      // starts name the test and arm instead of leaning on the date: the old
      // 'hero-cta' and 'hero-cta-v2' share button labels. cta_click carries
      // the data-ab-* pair; an /intake/ link carries ab=<test>.<arm>, which
      // SAGE keeps in the lead's lead_page.
      Object.keys(changes).forEach((selector) => {
        $$(selector).forEach((el) => {
          el.dataset.abExperiment = testName;
          el.dataset.abVariant = chosenName;
          const href = el.getAttribute('href');
          if (href && href.startsWith('/intake/')) {
            const u = new URL(href, window.location.origin);
            u.searchParams.set('ab', testName + '.' + chosenName);
            el.setAttribute('href', u.pathname + u.search);
          }
        });
      });

      // Optional behavior callback (for variants that need more than text-swap)
      if (typeof config.apply === 'function') {
        try { config.apply(chosenName); } catch (e) { console.error('[TWA] AB apply failed for ' + testName + ':', e); }
      }

      // Track exposure
      window.dataLayer = window.dataLayer || [];
      dataLayer.push({ event: 'ab_exposure', test_name: testName, variant: chosenName, visitor_id: visitorId });

      if (CONFIG.debug) _log('AB Test: ' + testName + ' → ' + chosenName);
    });
  }

  // ═══════════════════════════════════════════════
  // ANALYTICS ENGINE (v3 — clean taxonomy)
  // ═══════════════════════════════════════════════

  // ─── Debug logger ─────────────────────────────
  function _log(event, params) {
    if (CONFIG.debug) console.log(`%c[TWA] ${event}`, 'color:#0891b2;font-weight:bold', params || '');
  }

  // ─── Core event dispatch ──────────────────────
  // All tracking goes through dataLayer → GTM handles GA4 forwarding.
  function track(event, params) {
    _log(event, params);
    window.dataLayer = window.dataLayer || [];
    dataLayer.push({ event, ...params });
  }

  // ─── SHA-256 hash helper (for PII) — moved to TWA ──
  const sha256 = (str) => window.TWA.sha256(str);

  // ═══════════════════════════════════════════════
  // ATTRIBUTION ENGINE
  // ═══════════════════════════════════════════════

  // ═══ ATTRIBUTION ENGINE — moved to src/js/attribution.js (window.TWA) ═══
  // The build prepends attribution.js to this file; these wrappers keep the
  // internal call sites unchanged.
  const setCookie = (name, value, days) => window.TWA.setCookie(name, value, days);
  const getCookie = (name) => window.TWA.getCookie(name);
  const captureAttribution = () => window.TWA.captureAttribution();
  const getAttribution = () => window.TWA.getAttribution();

  // Backward compat wrapper
  function getUTMParams() { return getAttribution(); }

  // ═══════════════════════════════════════════════
  // PAGE TYPE DETECTION (for remarketing + context)
  // ═══════════════════════════════════════════════
  function detectPageType() {
    const path = window.location.pathname;
    if (path === '/') return 'homepage';
    if (path.startsWith('/intake')) return 'quote_form';
    if (path.startsWith('/personal/')) return 'product_personal';
    if (path.startsWith('/commercial/')) return 'product_commercial';
    if (path.startsWith('/life/'))   return 'product_life';
    if (path.startsWith('/health/')) return 'product_health';
    if (path.startsWith('/blog/')) return path === '/blog/' ? 'blog_index' : 'blog_post';
    if (path.startsWith('/insurance/')) return 'geo_landing';
    if (path.startsWith('/industries/')) return 'industry_landing';
    if (path.startsWith('/about')) return 'about';
    if (path === '/contact' || path === '/contact.html') return 'contact';
    return 'other';
  }

  // ═══════════════════════════════════════════════
  // ENHANCED CONVERSIONS (hashed PII)
  // ═══════════════════════════════════════════════
  // Moved to TWA (shared with /intake/). dataLayer only: no Meta advanced
  // matching (TRUST-12).
  const pushEnhancedConversion = (data) => window.TWA.pushEnhancedConversion(data);

  // ═══════════════════════════════════════════════
  // CONVERSION EVENTS
  // ═══════════════════════════════════════════════
  function fireConversion(type, data) {
    window.dataLayer = window.dataLayer || [];
    // Google Ads conversion (configure conversion ID/label in GTM)
    dataLayer.push({
      event: 'conversion',
      conversion_type: type,
      conversion_value: data.value || 0,
      conversion_products: data.products || '',
      conversion_reference: data.reference || '',
      conversion_source: data.source || '',
    });
    // Meta conversion events. The Lead carries no product or line (TRUST-12:
    // Meta's terms bar health information, including in event parameters).
    if (window.fbq) {
      if (type === 'quote_request') {
        fbq('track', 'Lead', { content_category: 'quote', value: data.value || 0, currency: 'USD' });
      } else if (type === 'contact_form') {
        fbq('track', 'Contact', { content_name: 'contact_form' });
      } else if (type === 'phone_call') {
        fbq('track', 'Contact', { content_name: 'phone_call' });
      }
    }
    _log('conversion', { type, ...data });
  }

  // ─── Turnstile Helper ───────────────────────
  function getTurnstileToken() {
    return new Promise((resolve) => {
      if (!CONFIG.turnstileSiteKey || !window.turnstile) { resolve(''); return; }
      let resolved = false;
      const container = document.createElement('div');
      container.style.display = 'none';
      document.body.appendChild(container);
      const timeout = setTimeout(() => { if (!resolved) { resolved = true; container.remove(); resolve(''); } }, 5000);
      window.turnstile.render(container, {
        sitekey: CONFIG.turnstileSiteKey,
        size: 'invisible',
        callback: (token) => { if (!resolved) { resolved = true; clearTimeout(timeout); container.remove(); resolve(token); } },
        'error-callback': () => { if (!resolved) { resolved = true; clearTimeout(timeout); container.remove(); resolve(''); } },
        'expired-callback': () => { if (!resolved) { resolved = true; clearTimeout(timeout); container.remove(); resolve(''); } },
      });
    });
  }

  // ═══════════════════════════════════════════════
  // FORM SUBMISSION HANDLER
  // ═══════════════════════════════════════════════
  async function submitLead(data, source) {
    data.timestamp = new Date().toISOString();
    data.source = source || 'website';
    data.page = window.location.pathname;
    data.referrer = document.referrer || 'direct';
    data.twa_vid = getVisitorId();
    data._tracking = getTrackingIds();

    // Attach full attribution data (sage's attributionSchema shape; the old
    // `utm` key was never accepted server-side and is dropped).
    const attr = getAttribution();
    data.attribution = attr;
    // Flatten key fields for sage compat
    if (attr.utm_source) data.utm_source = attr.utm_source;
    if (attr.utm_medium) data.utm_medium = attr.utm_medium;
    if (attr.utm_campaign) data.utm_campaign = attr.utm_campaign;
    if (attr.gclid) data.gclid = attr.gclid;
    if (attr.fbclid) data.fbclid = attr.fbclid;

    if (CONFIG.turnstileSiteKey) {
      data.cfToken = await getTurnstileToken();
    }

    // Fire conversion + enhanced conversion
    const convType = source === 'contact-form' ? 'contact_form' : 'quote_request';
    track(convType === 'contact_form' ? 'lead_contact_submitted' : 'lead_quote_submitted', { category: 'conversion', source, products: data.product || '' });
    pushEnhancedConversion({ email: data.email, phone: data.phone, firstName: data.firstName || data.name, lastName: data.lastName });
    fireConversion(convType, { products: data.product || '', source });

    if (CONFIG.webhookUrl) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(CONFIG.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          console.error('[TWA] Webhook HTTP error:', res.status, errBody.slice(0, 200));
          return { ok: false, error: 'http_' + res.status };
        }
        const result = await res.json();
        if (result.sessionId) {
          try { localStorage.setItem('twa_last_session', result.sessionId); } catch(e) {}
        }
        return result;
      } catch (err) {
        clearTimeout(timeout);
        console.error('[TWA] Submission error:', err);
        return { ok: false, error: 'submission_failed' };
      }
    }
    return { ok: true };
  }

  // ═══════════════════════════════════════════════
  // 1. NAVIGATION
  // ═══════════════════════════════════════════════
  function initNav() {
    const toggle = $('#navToggle');
    const links = $('#navLinks');
    const nav = $('#nav');
    if (!toggle || !links) return;

    // Create backdrop element for smooth opacity animation
    const backdrop = document.createElement('div');
    backdrop.className = 'nav__backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdrop);

    // iOS-safe scroll lock
    function lockScroll() {
      document.documentElement.style.setProperty('--scroll-y', window.scrollY + 'px');
      document.body.classList.add('nav-open');
    }
    function unlockScroll() {
      const scrollY = parseInt(document.documentElement.style.getPropertyValue('--scroll-y') || '0', 10);
      document.body.classList.remove('nav-open');
      document.documentElement.style.removeProperty('--scroll-y');
      window.scrollTo(0, scrollY);
    }

    // Keyboard and screen-reader state (PERF-07). At mobile widths the closed
    // panel is only moved off screen, so its ~44 links stayed in the tab order
    // ahead of the toggle; collapsed sub-menus were invisible tab stops too.
    // `inert` takes both out (visibility cannot: the sub-menus force
    // visibility:visible !important). Desktop menus are never inert.
    const isMobileNav = () => window.innerWidth <= 968;
    const menuOpen = () => links.classList.contains('nav__links--open');
    if (!links.id) links.id = 'navLinks';
    toggle.setAttribute('aria-controls', links.id);
    toggle.setAttribute('aria-expanded', 'false');
    function syncNavInert() {
      const mobile = isMobileNav();
      if (mobile && !menuOpen()) links.setAttribute('inert', ''); else links.removeAttribute('inert');
      $$('.nav__dropdown').forEach(d => {
        const menu = d.querySelector('.nav__dropdown-menu');
        if (!menu) return;
        if (mobile && !d.classList.contains('nav__dropdown--open')) menu.setAttribute('inert', ''); else menu.removeAttribute('inert');
      });
    }
    const menuFocusables = () => $$('a[href], button:not([disabled])', links).filter(el => !el.closest('[inert]'));

    function closeAllDropdowns() {
      $$('.nav__dropdown').forEach(d => d.classList.remove('nav__dropdown--open'));
      $$('.nav__dropdown > .nav__link').forEach(l => l.setAttribute('aria-expanded', 'false'));
      syncNavInert();
    }

    function closeMenu() {
      links.classList.remove('nav__links--open');
      toggle.classList.remove('nav__toggle--open');
      backdrop.classList.remove('nav__backdrop--visible');
      toggle.setAttribute('aria-expanded', 'false');
      closeAllDropdowns();
      unlockScroll();
      syncNavInert();
    }

    toggle.addEventListener('click', () => {
      const opening = !links.classList.contains('nav__links--open');
      if (opening) {
        lockScroll();
        links.classList.add('nav__links--open');
        toggle.classList.add('nav__toggle--open');
        backdrop.classList.add('nav__backdrop--visible');
        toggle.setAttribute('aria-expanded', 'true');
        syncNavInert();
        // Move focus into the panel (it covers the page behind it).
        const first = menuFocusables()[0];
        if (first) first.focus({ preventScroll: true });
      } else {
        closeMenu();
      }
    });

    // While the panel is open, Tab cycles between the toggle and the panel's links
    // instead of moving to page content hidden behind it (WCAG F85).
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !menuOpen() || !isMobileNav()) return;
      const items = menuFocusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!e.shiftKey && (active === last || active === toggle)) {
        e.preventDefault();
        (active === last ? toggle : first).focus();
      } else if (e.shiftKey && (active === first || active === toggle)) {
        e.preventDefault();
        (active === first ? toggle : last).focus();
      }
    });

    let navResizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(navResizeTimer);
      navResizeTimer = setTimeout(syncNavInert, 100);
    }, { passive: true });
    syncNavInert();

    backdrop.addEventListener('click', closeMenu);

    document.addEventListener('click', (e) => {
      if (links.classList.contains('nav__links--open') && !links.contains(e.target) && !toggle.contains(e.target) && !backdrop.contains(e.target)) {
        closeMenu();
      }
    });

    // Escape key closes entire menu
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && links.classList.contains('nav__links--open')) {
        closeMenu();
        toggle.focus();
      }
    });

    window.addEventListener('scroll', () => {
      if (nav) nav.classList.toggle('nav--scrolled', window.scrollY > 10);
    }, { passive: true });

    // Dropdown accordion behavior (only one open at a time)
    $$('.nav__dropdown > .nav__link').forEach(link => {
      link.setAttribute('aria-expanded', 'false');
      link.addEventListener('click', (e) => {
        if (window.innerWidth <= 968) {
          e.preventDefault();
          const dropdown = link.parentElement;
          const wasOpen = dropdown.classList.contains('nav__dropdown--open');
          closeAllDropdowns();
          if (!wasOpen) {
            dropdown.classList.add('nav__dropdown--open');
            link.setAttribute('aria-expanded', 'true');
            syncNavInert();
            // Inject "View All" link if not already present
            const menu = dropdown.querySelector('.nav__dropdown-menu');
            if (menu && !menu.querySelector('.nav__dropdown-item--viewall')) {
              const viewAll = document.createElement('a');
              viewAll.href = link.getAttribute('href');
              viewAll.className = 'nav__dropdown-item nav__dropdown-item--viewall';
              viewAll.textContent = 'View All ' + link.textContent.trim();
              menu.insertBefore(viewAll, menu.firstChild);
            }
          }
        }
      });
      link.addEventListener('keydown', (e) => {
        const dropdown = link.parentElement;
        const menu = dropdown.querySelector('.nav__dropdown-menu');
        if (!menu) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          closeAllDropdowns();
          dropdown.classList.add('nav__dropdown--open');
          link.setAttribute('aria-expanded', 'true');
          const firstItem = menu.querySelector('.nav__dropdown-item');
          if (firstItem) firstItem.focus();
        }
        if (e.key === 'Escape') {
          dropdown.classList.remove('nav__dropdown--open');
          link.setAttribute('aria-expanded', 'false');
          link.focus();
        }
      });
    });

    // Keyboard nav within dropdown menus
    $$('.nav__dropdown-menu').forEach(menu => {
      menu.addEventListener('keydown', (e) => {
        const items = Array.from(menu.querySelectorAll('.nav__dropdown-item'));
        const idx = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' && idx < items.length - 1) { e.preventDefault(); items[idx + 1].focus(); }
        if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); items[idx - 1].focus(); }
        if (e.key === 'Escape') {
          const parentLink = menu.parentElement.querySelector('.nav__link');
          menu.parentElement.classList.remove('nav__dropdown--open');
          if (parentLink) { parentLink.setAttribute('aria-expanded', 'false'); parentLink.focus(); }
        }
      });
    });

    // Track nav link clicks
    $$('.nav__dropdown-item, .nav__link').forEach(link => {
      link.addEventListener('click', () => {
        track('nav_click', {
          category: 'engagement',
          link_text: link.textContent.trim().slice(0, 40),
          destination: link.getAttribute('href') || '',
        });
      });
    });

    // Close menu on navigation (fixes back-button leaving menu open)
    $$('.nav__dropdown-item, .nav__links > .nav__link:not(.btn)').forEach(link => {
      link.addEventListener('click', () => {
        if (links.classList.contains('nav__links--open')) closeMenu();
      });
    });

    // The mobile menu's call + text pair (.nav__contact) is in the HTML now
    // (scripts/builders/seo.js injectNavContact), not injected here.

    // Active page indicator
    const path = window.location.pathname;
    $$('.nav__dropdown > .nav__link, .nav__links > .nav__link:not(.btn)').forEach(link => {
      const href = link.getAttribute('href') || '';
      if (path.startsWith(href) && href !== '/') {
        link.classList.add('nav__link--active');
        link.setAttribute('aria-current', 'page');
      }
    });
  }

  // ═══════════════════════════════════════════════
  // 2. FAQ ACCORDION
  // ═══════════════════════════════════════════════
  function initFAQ() {
    $$('.faq-item__question').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = btn.parentElement;
        const isOpen = item.classList.contains('faq-item--open');
        $$('.faq-item').forEach(i => i.classList.remove('faq-item--open'));
        $$('.faq-item__question').forEach(b => b.setAttribute('aria-expanded', 'false'));
        if (!isOpen) {
          item.classList.add('faq-item--open');
          btn.setAttribute('aria-expanded', 'true');
          // Track FAQ open (Phase 2: CRO measurement)
          const questionText = (btn.querySelector('h3') || btn).textContent.trim().slice(0, 80);
          track('faq_open', {
            category: 'engagement',
            question_text: questionText,
            page_path: window.location.pathname,
          });
        }
      });
    });
  }

  // Blog "Copy Link" buttons (scripts/generate-blog.js): copy the page URL
  // from data-copy-link. A listener, not an inline onclick, so a blog page
  // carries no event-handler attribute at all and the build's blog guard
  // (scripts/lib/blog-html-guard.js; sage-server BL-54) can refuse any.
  function initCopyLink() {
    $$('[data-copy-link]').forEach(btn => {
      btn.addEventListener('click', () => {
        const url = btn.getAttribute('data-copy-link');
        if (!url || !navigator.clipboard) return;
        navigator.clipboard.writeText(url).then(() => {
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy Link'; }, 2000);
        }).catch(() => {});
      });
    });
  }

  // ═══════════════════════════════════════════════
  // 3. INLINE QUOTE FORMS (Product Pages)
  // ═══════════════════════════════════════════════
  function initInlineForms() {
    $$('.inline-quote-form').forEach(form => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        form.querySelectorAll('.field-error').forEach(el => el.remove());
        form.querySelectorAll('input').forEach(el => { el.style.borderColor = ''; el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
        // FormData holds only the hidden page context and the honeypot. The
        // name/email/phone inputs have no name attribute (a native submit must
        // never put them in a URL), so they are read by data-field (TRUST-08).
        const data = Object.fromEntries(new FormData(form));
        const val = (k) => ((form.querySelector(`[data-field="${k}"]`) || {}).value || '').trim();
        data.name = val('name');
        data.email = val('email');
        data.phone = val('phone');
        let hasError = false;
        function showErr(field, msg) {
          hasError = true;
          const el = form.querySelector(`[data-field="${field}"]`);
          if (el) { const errId = 'err-' + field + '-' + Date.now(); el.style.borderColor = 'var(--error)'; el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', errId); el.insertAdjacentHTML('afterend', `<p id="${errId}" class="field-error" role="alert">${msg}</p>`); }
        }
        if (!data.name || !data.name.trim()) showErr('name', 'Name is required');
        if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) showErr('email', 'Please enter a valid email address');
        if (hasError) return;

        // The trap value was read here for years and never checked — silently
        // drop bot fills instead of forwarding them into the wizard.
        if (data._hp_company) return;

        // Funnel event, not a conversion: nothing has been submitted yet —
        // this handler only forwards to /intake/. The old lead_quote_submitted
        // push here counted a "conversion" for every visitor who clicked
        // through and then abandoned step 1; the real conversion fires from
        // intake on actual submission. GTM triggers keyed on the old
        // event/source pair must be retargeted before this ships.
        track('inline_quote_start', { category: 'funnel', source: 'inline-product-form', products: data.product || '' });

        // The URL carries page context only (product, line, industry, city,
        // county, state, agent, src); the wizard preloads it. What the visitor
        // typed rides this tab's sessionStorage and never a URL, because GA4,
        // Clarity and the Meta Pixel collect page URLs (TRUST-08). If storage
        // is blocked the visitor retypes: never fall back to URL parameters.
        const handoff = window.TWA.buildIntakeHandoff(data, window.location.search);
        window.TWA.stashPrefill(handoff.prefill);
        window.location.href = handoff.url;
      });
    });
  }

  // ═══════════════════════════════════════════════
  // 3b. FORM START TRACKING (first-touch per form, per session)
  // ═══════════════════════════════════════════════
  function initFormStartTracking() {
    const selectors = ['#contactForm', '#applyForm', '.inline-quote-form'];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach(form => {
        let fired = false;
        const onFirstTouch = (e) => {
          if (fired) return;
          fired = true;
          const formId = form.id || (form.classList[0] || 'form');
          track('form_start', {
            category: 'engagement',
            form_id: formId,
            page_path: window.location.pathname,
            // The field's name, never its value. Inline-form inputs carry
            // data-field instead of a name attribute (TRUST-08).
            field: (e.target && (e.target.name || (e.target.getAttribute && e.target.getAttribute('data-field')))) || '',
          });
          form.removeEventListener('input', onFirstTouch);
          form.removeEventListener('change', onFirstTouch);
        };
        form.addEventListener('input', onFirstTouch);
        form.addEventListener('change', onFirstTouch);
      });
    }
  }

  // ═══════════════════════════════════════════════
  // 4. STICKY MOBILE CTA BAR
  // ═══════════════════════════════════════════════
  function getIntakeUrl() {
    const path = window.location.pathname;
    const productMatch = path.match(/^\/(personal|commercial|life|health)\/([^/.]+)(?:\.html)?\/?$/);
    if (productMatch && productMatch[2] !== 'index') {
      const slug = productMatch[2];
      const slugMap = { 'home': 'homeowners', 'general-liability': 'cgl', 'commercial-auto': 'commercial_auto',
        'commercial-property': 'bop', 'workers-compensation': 'workers_comp', 'professional-liability': 'eo',
        'builders-risk': 'builders_risk', 'special-event': 'bop', 'classic-car': 'auto',
        'farm-ranch': 'farm_ranch', 'dwelling-fire': 'dwelling_fire',
        // Life
        'term-life': 'term_life', 'whole-life': 'whole_life', 'final-expense': 'final_expense',
        'annuities': 'annuity', 'disability': 'disability',
        // Health
        'medicare': 'medicare', 'medicaid': 'health',
        'individual-health': 'individual_health', 'group-health': 'group_health',
        'family-health': 'individual_health', 'supplemental-health': 'health',
        'dental-vision': 'health' };
      const pid = slugMap[slug] || slug;
      return '/intake/?product=' + encodeURIComponent(pid);
    }
    if (path.match(/\/personal\/?$/))   return '/intake/?line=personal';
    if (path.match(/\/commercial\/?$/)) return '/intake/?line=commercial';
    if (path.match(/\/life\/?$/))       return '/intake/?line=life';
    if (path.match(/\/health\/?$/))     return '/intake/?line=health';
    const geoMatch = path.match(/^\/insurance\/([^/.]+)(?:\.html)?\/?$/);
    if (geoMatch) {
      const parts = geoMatch[1].split('-');
      const state = parts.pop().toUpperCase();
      const title = (ws) => ws.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      // County hubs (daviess-county-ky) carry county=, not city= (the intake reads both).
      if (parts.length > 1 && parts[parts.length - 1] === 'county') {
        return '/intake/?county=' + encodeURIComponent(title(parts.slice(0, -1))) + '&state=' + encodeURIComponent(state);
      }
      return '/intake/?city=' + encodeURIComponent(title(parts)) + '&state=' + encodeURIComponent(state);
    }
    const indMatch = path.match(/^\/industries\/([^/.]+)(?:\.html)?\/?$/);
    if (indMatch) return '/intake/?line=commercial&industry=' + encodeURIComponent(indMatch[1]);
    return '/intake/';
  }

  // The sticky quote link keeps the page's own context: the hero's /intake/ link
  // already carries ?product= / ?city= / ?industry=, so reuse it, and mark the
  // source. getIntakeUrl() is only the fallback for pages without a hero link.
  function stickyQuoteHref() {
    const hero = document.querySelector('.hero__actions a[href^="/intake/"], .hero a.btn[href^="/intake/"]');
    const u = new URL(hero ? hero.getAttribute('href') : getIntakeUrl(), window.location.origin);
    u.searchParams.set('src', 'sticky');
    u.searchParams.delete('ab'); // the hero's A/B tag names the hero button, not this bar
    return u.pathname + u.search;
  }

  // ─── Fixed bottom layers ─────────────────────
  // One breakpoint for every layer fixed to the bottom edge: at this width and
  // below the sticky bar shows (leadgen.css hides it above), the chat docks into
  // it (no floating bubble) and the chat panel fills the screen (DES-15, UX-12,
  // VIS-07). A short viewport (a phone on its side) also gets the full-screen
  // chat, since the floating panel would run off the top there.
  const FLOAT_MOBILE_MAX = 768;
  const FLOAT_SHORT_MAX = 500;
  // On a phone nothing floats over the first viewport: the bar, and the chat
  // bubble where it cannot dock, show only past this much scroll (UX-12).
  const FLOAT_REVEAL_Y = 400;
  function isMobileLayout() { return window.innerWidth <= FLOAT_MOBILE_MAX; }
  function isChatFullscreen() { return isMobileLayout() || window.innerHeight <= FLOAT_SHORT_MAX; }

  // While a layer is fixed to the bottom edge (the sticky bar on phones, the
  // chat bubble on wider screens), <html> gets scroll-padding-bottom of its
  // height, so an element reached with Tab is scrolled clear of it instead of
  // just into view underneath it (A11Y-15, WCAG 2.2 2.4.11). Inline styles, so
  // it works on every template, including the ones without base.css.
  const bottomLayers = {};
  function setBottomClearance(name, px) {
    bottomLayers[name] = px > 0 ? px : 0;
    const max = Math.max(0, ...Object.values(bottomLayers));
    document.documentElement.style.scrollPaddingBottom = max ? max + 'px' : '';
  }

  // Mobile sticky bar: Call + Text (CONTENT_RULES rule 3, both to the one agency
  // number, never a prefilled text body) + Get a Quote. Built from nodes, no
  // innerHTML. app.js never loads on /intake/, so there is no intake branch.
  // The chat adds a fourth item (renderChatWidget) when it is enabled.
  function initStickyMobileCTA() {
    if (!isMobileLayout()) return;
    const svg = (d) => {
      const NS = 'http://www.w3.org/2000/svg';
      const el = document.createElementNS(NS, 'svg');
      [['width', '16'], ['height', '16'], ['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'],
        ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']].forEach(([k, v]) => el.setAttribute(k, v));
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      el.appendChild(path);
      return el;
    };
    const link = (href, cls, icon, label) => {
      const a = document.createElement('a');
      a.href = href;
      a.className = cls;
      if (icon) a.appendChild(svg(icon));
      a.appendChild(document.createTextNode(label));
      return a;
    };
    const PHONE_D = 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z';
    const CHAT_D = 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z';
    const bar = document.createElement('div');
    bar.id = 'stickyMobileCTA';
    bar.className = 'sticky-cta';
    bar.append(
      link('tel:' + CONFIG.phoneRaw, 'sticky-cta__link', PHONE_D, 'Call'),
      link('sms:' + CONFIG.phoneRaw, 'sticky-cta__link', CHAT_D, 'Text'),
      link(stickyQuoteHref(), 'sticky-cta__link sticky-cta__link--primary', null, 'Get a Quote'),
    );
    quickContactRegion().appendChild(bar);
    // While the bar shows, the page gets bottom padding equal to the bar's real
    // height (safe-area inset included), so the end of the page can scroll
    // above it, and the same clearance for keyboard focus (A11Y-15).
    // Above the breakpoint (a tablet turned to landscape, a window made wider)
    // leadgen.css hides the bar, so it reserves nothing there.
    let shown = false;
    const clear = () => {
      const h = shown && isMobileLayout() ? (bar.offsetHeight || 64) : 0; // 64: the bar's height when layout is unknown
      document.body.style.paddingBottom = h ? h + 'px' : '';
      setBottomClearance('stickyBar', h ? h + 8 : 0);
    };
    window.addEventListener('scroll', () => {
      const shouldShow = window.scrollY > FLOAT_REVEAL_Y;
      if (shouldShow && !shown) { bar.classList.add('sticky-cta--visible'); shown = true; clear(); }
      else if (!shouldShow && shown) { bar.classList.remove('sticky-cta--visible'); shown = false; clear(); }
    }, { passive: true });
    window.addEventListener('resize', clear, { passive: true });
  }

  // ═══════════════════════════════════════════════
  // 5. EXIT INTENT POPUP
  // ═══════════════════════════════════════════════
  function initExitIntent() {
    if (window.innerWidth < 768) return;
    if (window.location.pathname.startsWith('/intake')) return;
    try { if (sessionStorage.getItem('twa_exit_shown')) return; } catch (e) { /* private browsing */ }
    if (getCookie('twa_exit_dismissed')) return;
    try { if (localStorage.getItem('twa_intake_submitted')) return; } catch(e) {}
    let shown = false;
    document.addEventListener('mouseout', (e) => {
      if (shown) return;
      if (e.clientY < 10 && e.relatedTarget === null) {
        shown = true;
        try { sessionStorage.setItem('twa_exit_shown', '1'); } catch (e) { /* private browsing */ }
        showExitPopup();
      }
    });
  }

  function showExitPopup() {
    // Focus goes back where it was when the popup closes (A11Y-09).
    const returnFocusTo = document.activeElement;
    const overlay = createElement('div', { id: 'exitOverlay', class: 'exit-overlay' }, `
      <div class="exit-popup">
        <button id="exitClose" class="exit-popup__close" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <h3 class="exit-popup__title">Before you go...</h3>
        <p class="exit-popup__desc">Get a free insurance quote — no obligation, no spam. A licensed agent will follow up within one business day.</p>
        <a href="/intake/?src=exit-intent" id="exitCta" class="exit-popup__submit" style="display:block;text-align:center;text-decoration:none;">Get My Quote</a>
        <button id="exitDismiss" style="background:none;border:none;color:var(--slate,#64748b);font-size:13px;cursor:pointer;padding:8px;margin-top:4px;width:100%;text-align:center;">No thanks</button>
      </div>
    `);

    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Before you go');
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('exit-overlay--visible'));

    // Focus trap
    const focusable = overlay.querySelectorAll('a, button');
    const firstFocusable = focusable[0];
    const lastFocusable = focusable[focusable.length - 1];
    if (firstFocusable) firstFocusable.focus();

    let closed = false;
    function closeExit() {
      if (closed) return;
      closed = true;
      overlay.classList.remove('exit-overlay--visible');
      setCookie('twa_exit_dismissed', true, 1);
      document.removeEventListener('keydown', onKeyDown);
      if (returnFocusTo && returnFocusTo !== document.body && returnFocusTo.isConnected && typeof returnFocusTo.focus === 'function') {
        returnFocusTo.focus({ preventScroll: true });
      } else if (overlay.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      setTimeout(() => { overlay.remove(); }, 300);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') { closeExit(); return; }
      if (e.key === 'Tab') {
        if (e.shiftKey) { if (document.activeElement === firstFocusable) { e.preventDefault(); lastFocusable.focus(); } }
        else { if (document.activeElement === lastFocusable) { e.preventDefault(); firstFocusable.focus(); } }
      }
    }
    $('#exitClose').addEventListener('click', closeExit);
    $('#exitDismiss').addEventListener('click', closeExit);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeExit(); });
    document.addEventListener('keydown', onKeyDown);

    $('#exitCta').addEventListener('click', () => {
      track('exit_intent_clicked', { category: 'conversion', page_path: window.location.pathname });
    });

    track('exit_intent_shown', { category: 'engagement', page_path: window.location.pathname });
  }

  // ═══════════════════════════════════════════════
  // 6. CLICK TRACKING (calls, texts, emails, CTAs)
  // ═══════════════════════════════════════════════
  function initClickTracking() {
    $$('a[href^="tel:"]').forEach(el => {
      el.addEventListener('click', () => {
        track('phone_click', { category: 'conversion', page_path: window.location.pathname, link_text: el.textContent.trim().slice(0, 30), position: getElementPosition(el) });
        fireConversion('phone_call', { source: window.location.pathname });
      });
    });
    $$('a[href^="sms:"]').forEach(el => {
      el.addEventListener('click', () => {
        track('lead_phone_text', { category: 'conversion', page_path: window.location.pathname });
      });
    });
    $$('a[href^="mailto:"]').forEach(el => {
      el.addEventListener('click', () => {
        track('lead_email_click', { category: 'conversion', page_path: window.location.pathname });
      });
    });
    // CTA click tracking with position context (Phase 2)
    $$('a[href*="/intake"], .btn--primary, .btn-primary').forEach(el => {
      el.addEventListener('click', () => {
        track('cta_click', {
          category: 'engagement',
          cta_text: el.textContent.trim().slice(0, 50),
          page_path: window.location.pathname,
          destination: el.getAttribute('href') || '',
          position: getElementPosition(el),
          // Same keys as ab_exposure, only on a button an A/B test owns.
          ...(el.dataset.abExperiment ? { test_name: el.dataset.abExperiment, variant: el.dataset.abVariant } : {}),
        });
      });
    });
  }

  // Determine element position on page (hero, body, footer, sidebar)
  function getElementPosition(el) {
    const rect = el.getBoundingClientRect();
    const scrollY = window.scrollY + rect.top;
    const pageHeight = document.body.scrollHeight;
    if (scrollY < 600) return 'hero';
    if (scrollY > pageHeight - 500) return 'footer';
    // Check if it's in a CTA banner
    if (el.closest('.cta-banner')) return 'cta_banner';
    if (el.closest('.inline-quote-section')) return 'inline_form';
    return 'body';
  }

  // (Sections 7-8, initQuoteWizard/initMainQuoteForm, deleted 2026-08-14:
  //  no page anywhere in src/ or build/ hosts #quoteWizard or #quoteForm.)

  // ═══════════════════════════════════════════════
  // 9. CONTACT FORM
  // ═══════════════════════════════════════════════
  function initContactForm() {
    const form = $('#contactForm');
    if (!form) return;

    const phoneInput = form.querySelector('[name="phone"]');
    if (phoneInput) {
      // The site's one phone rule (window.TWA, prepended to this file at build):
      // a leading country-code 1 is dropped, a longer entry is never cut.
      phoneInput.addEventListener('input', () => {
        phoneInput.value = window.TWA.formatPhone(phoneInput.value);
      });
    }

    // A page that marks its form data-own-submit runs its own submit pipeline
    // (contact.html: visible Turnstile widget, rate limit, page-specific DOM).
    // Binding here too double-POSTs every lead — preventDefault in one listener
    // does not stop the other.
    if (form.hasAttribute('data-own-submit')) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      form.querySelectorAll('.field-error').forEach(el => el.remove());
      let hasError = false;
      function showError(field, msg) {
        hasError = true;
        const el = form.querySelector(`[name="${field}"]`);
        if (el) { const errId = 'err-' + field + '-' + Date.now(); el.style.borderColor = 'var(--error)'; el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', errId); el.insertAdjacentHTML('afterend', `<p id="${errId}" class="field-error" role="alert">${msg}</p>`); }
      }
      const data = Object.fromEntries(new FormData(form));
      form.querySelectorAll('input, textarea, select').forEach(el => { el.style.borderColor = ''; el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
      if (!data.firstName || !data.firstName.trim()) showError('firstName', 'First name is required');
      if (!data.lastName || !data.lastName.trim()) showError('lastName', 'Last name is required');
      if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) showError('email', 'Please enter a valid email address');
      if (!window.TWA.isValidPhone(data.phone || '')) showError('phone', 'Please enter a valid 10-digit phone number');
      if (hasError) return;

      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.textContent = 'Sending...'; btn.disabled = true; }
      const result = await submitLead(data, 'contact-form');
      if (result && result.ok === false) {
        if (btn) { btn.textContent = 'Send Message'; btn.disabled = false; }
        track('form_error', { category: 'conversion', form_id: 'contactForm', source: 'contact-form', error: result.error || 'unknown', page_path: window.location.pathname });
        form.insertAdjacentHTML('afterbegin', '<p style="color:var(--error);font-size:var(--text-sm);margin-bottom:var(--space-md);">Something went wrong. Please try again or call us at ' + CONFIG.phone + '.</p>');
        return;
      }
      form.innerHTML = '<div style="text-align:center;padding:var(--space-2xl) 0;"><p style="font-weight:600;color:var(--navy);font-size:var(--text-xl);">Message sent!</p><p style="color:var(--slate);margin-top:8px;">We\'ll respond within 1 business day.</p></div>';
    });
  }

  // ═══════════════════════════════════════════════
  // 10. ANALYTICS INIT (GTM is the single owner of GA4 + Meta Pixel loading)
  // ═══════════════════════════════════════════════
  // GTM (GTM-MCQG9SN3) loads via shared-templates.js in <head>.
  // GTM owns: GA4 tag (G-0LQ0W8VBR7), Meta Pixel (33110648475215550), pageviews.
  // This file only: pushes structured events to dataLayer, calls fbq() for conversions.
  function initAnalytics() {
    window.dataLayer = window.dataLayer || [];
    // Provide gtag helper for event dispatch (GTM loads the gtag.js library)
    if (!window.gtag) {
      window.gtag = function() { dataLayer.push(arguments); };
    }

    // Capture attribution (Phase 3)
    captureAttribution();

    // Push page context (Phase 5: reporting foundation)
    const attr = getAttribution();
    dataLayer.push({
      event: 'page_context',
      page_type: detectPageType(),
      page_path: window.location.pathname,
      page_referrer: document.referrer || 'direct',
      device_type: window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop',
      utm: attr,
      first_touch: attr.first_touch,
      last_touch: attr.last_touch,
      landing_page: attr.landing_page,
      visitor_id: getVisitorId(),
      user_properties: { twa_vid: { value: getVisitorId() } },
    });
  }

  // ═══════════════════════════════════════════════
  // 12. CARRIER STRIP (no scroll reveals)
  // ═══════════════════════════════════════════════
  // There is no fade-up-on-scroll: every section paints with the page, also for
  // link previews, print, anchor jumps and screenshot tools (VIS-06, PERF-04).
  //
  // The carrier strip is a static, wrapped list in the markup. Motion is an
  // enhancement this function adds only after it has shown the Pause button, so
  // the strip never moves without a visible way to stop it (WCAG 2.2.2), and it
  // stays still for anyone who asks for reduced motion (also if they switch the
  // setting on later). The aria-hidden second copy only makes the loop seamless.
  function initCarrierStrip() {
    const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    $$('.carriers').forEach(function(strip) {
      const btn = strip.querySelector('.carriers__toggle');
      const track = strip.querySelector('.carriers__track');
      if (!btn || !track) return;
      const label = btn.firstChild; // the visible "Pause" / "Play" text node
      function setPaused(paused) {
        strip.classList.toggle('carriers--paused', paused);
        if (label && label.nodeType === 3) label.nodeValue = paused ? 'Play' : 'Pause';
      }
      function apply() {
        const still = !!(reduce && reduce.matches);
        btn.hidden = still;
        strip.classList.toggle('carriers--animated', !still);
      }
      btn.addEventListener('click', function() { setPaused(!strip.classList.contains('carriers--paused')); });
      setPaused(false);
      apply();
      if (reduce) {
        if (reduce.addEventListener) reduce.addEventListener('change', apply);
        else if (reduce.addListener) reduce.addListener(apply);
      }
    });
  }

  // ═══════════════════════════════════════════════
  // 13. ENGAGEMENT ANALYTICS
  // ═══════════════════════════════════════════════
  function initEngagementTracking() {

    // Scroll depth (25/50/75/100%)
    const scrollThresholds = [25, 50, 75, 100];
    const scrollFired = new Set();
    window.addEventListener('scroll', () => {
      const scrollable = document.body.scrollHeight - window.innerHeight;
      if (scrollable < 200) return; // skip scroll tracking on short pages
      const pct = Math.round((window.scrollY / scrollable) * 100);
      for (const t of scrollThresholds) {
        if (pct >= t && !scrollFired.has(t)) {
          scrollFired.add(t);
          track('scroll_depth', { category: 'engagement', threshold: t, page_path: window.location.pathname });
        }
      }
    }, { passive: true });

    // Time on page (15s/30s/60s/120s/300s)
    const timeThresholds = [15, 30, 60, 120, 300];
    const timeFired = new Set();
    const pageStart = Date.now();
    setInterval(() => {
      const elapsed = Math.round((Date.now() - pageStart) / 1000);
      for (const t of timeThresholds) {
        if (elapsed >= t && !timeFired.has(t)) {
          timeFired.add(t);
          track('time_on_page', { category: 'engagement', threshold: t, page_path: window.location.pathname });
        }
      }
    }, 5000);

    // Blog CTA tracking (Phase 2)
    if (detectPageType() === 'blog_post') {
      $$('.cta-banner a, .product-content a[href*="/intake"]').forEach(el => {
        el.addEventListener('click', () => {
          const slug = window.location.pathname.replace('/blog/', '').replace('.html', '');
          track('blog_cta_click', { category: 'engagement', blog_slug: slug, cta_text: el.textContent.trim().slice(0, 50), destination: el.getAttribute('href') || '' });
        });
      });
    }

    // CTA visibility tracking via IntersectionObserver
    const ctaVisibleFired = new Set();
    const ctaObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const id = el.id || el.textContent.trim().slice(0, 30);
        if (ctaVisibleFired.has(id)) return;
        ctaVisibleFired.add(id);
        track('cta_visible', {
          category: 'engagement',
          cta_text: el.textContent.trim().slice(0, 50),
          page_path: window.location.pathname,
          position: getElementPosition(el),
        });
      });
    }, { threshold: 0.5 });
    $$('.cta-banner, .btn--primary, .btn-primary, a[href*="/intake"]').forEach(el => ctaObserver.observe(el));
  }

  // ═══════════════════════════════════════════════
  // 14. TESTIMONIAL CAROUSEL
  // ═══════════════════════════════════════════════
  // The cards are built from the data-testimonials JSON, which is DATA: every
  // value is HTML-escaped before it reaches innerHTML (sage-server BL-54). It
  // was concatenated raw, so <div data-testimonials='[{"text":"<img src=x
  // onerror=...>"}]'> anywhere on a page ran script under the site's
  // 'unsafe-inline' CSP. The blog guard also refuses every data-* attribute
  // but data-copy-link inside a post (scripts/lib/blog-html-guard.js).
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function renderStars(rating) {
    return '<span style="color:#B7791F;font-size:14px;">' + '&#9733;'.repeat(Math.min(rating || 5, 5)) + '</span>';
  }

  function renderTestimonialCard(t) {
    const products = (t.product_lines || t.products || []).slice(0, 2).map(function(p) {
      var label = String(p);
      return '<span style="display:inline-block;font-size:10px;padding:2px 8px;background:#eff6ff;color:#1e3a8a;border-radius:4px;font-weight:500;">' + escapeHtml((label.charAt(0).toUpperCase() + label.slice(1)).replace(/_/g, ' ')) + '</span>';
    }).join(' ');
    return '<div class="twa-testimonial-card" style="background:var(--white,#fff);border-radius:12px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,.06);min-width:280px;flex:1;">' +
      '<div style="margin-bottom:8px;">' + renderStars(t.rating) + '</div>' +
      '<p style="font-size:14px;color:var(--charcoal,#1e293b);line-height:1.7;margin-bottom:12px;font-style:italic;font-weight:300;">"' + escapeHtml(t.text) + '"</p>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;">' +
      '<span style="font-size:13px;font-weight:600;color:var(--navy,#173358);">' + escapeHtml(t.name) + '</span>' +
      (products ? '<div style="display:flex;gap:4px;">' + products + '</div>' : '') +
      '</div></div>';
  }

  function initTestimonialCarousel(selector, opts) {
    var containers = $$(selector);
    if (!containers.length) return;
    var options = opts || {};
    var filter = options.filter || null;
    var mode = options.mode || 'carousel';
    var autoAdvance = options.autoAdvance !== false;

    containers.forEach(function(container) {
      var dataAttr = container.getAttribute('data-testimonials');
      var items;
      try { items = dataAttr ? JSON.parse(dataAttr) : null; } catch(e) { items = null; }
      if (!items || !items.length) return;

      if (filter) {
        items = items.filter(function(t) {
          var lines = t.product_lines || [];
          var prods = t.products || [];
          return lines.indexOf(filter) !== -1 || prods.indexOf(filter) !== -1;
        });
      }
      if (!items.length) return;

      if (mode === 'grid') {
        container.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px;">' +
          items.map(renderTestimonialCard).join('') + '</div>';
        return;
      }

      if (mode === 'single') {
        container.innerHTML = renderTestimonialCard(items[0]);
        return;
      }

      // Carousel mode
      var perPage = window.innerWidth < 768 ? 1 : 3;
      var page = 0;
      var totalPages = Math.ceil(items.length / perPage);

      function renderCarouselPage() {
        var start = page * perPage;
        var pageItems = items.slice(start, start + perPage);
        var cardsHtml = pageItems.map(renderTestimonialCard).join('');
        container.querySelector('.twa-carousel-track').innerHTML = cardsHtml;
      }

      container.innerHTML =
        '<div style="position:relative;">' +
        '<div class="twa-carousel-track" style="display:flex;gap:16px;transition:opacity .3s;"></div>' +
        (totalPages > 1 ? '<div style="display:flex;justify-content:center;align-items:center;gap:16px;margin-top:16px;">' +
        '<button class="twa-carousel-prev" aria-label="Previous" style="background:none;border:1px solid var(--border,#e2e8f0);border-radius:50%;width:36px;height:36px;cursor:pointer;font-size:16px;color:var(--slate,#64748b);">&#8249;</button>' +
        '<span class="twa-carousel-dots" style="display:flex;gap:6px;"></span>' +
        '<button class="twa-carousel-next" aria-label="Next" style="background:none;border:1px solid var(--border,#e2e8f0);border-radius:50%;width:36px;height:36px;cursor:pointer;font-size:16px;color:var(--slate,#64748b);">&#8250;</button>' +
        '</div>' : '') +
        '</div>';

      renderCarouselPage();

      function updateDots() {
        var dotsEl = container.querySelector('.twa-carousel-dots');
        if (!dotsEl) return;
        dotsEl.innerHTML = '';
        for (var i = 0; i < totalPages; i++) {
          var dot = document.createElement('span');
          dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:' + (i === page ? 'var(--blue,#1a6fb5)' : 'var(--border,#e2e8f0)') + ';transition:background .2s;';
          dotsEl.appendChild(dot);
        }
      }
      updateDots();

      var prevBtn = container.querySelector('.twa-carousel-prev');
      var nextBtn = container.querySelector('.twa-carousel-next');
      if (prevBtn) prevBtn.addEventListener('click', function() { page = (page - 1 + totalPages) % totalPages; renderCarouselPage(); updateDots(); });
      if (nextBtn) nextBtn.addEventListener('click', function() { page = (page + 1) % totalPages; renderCarouselPage(); updateDots(); });

      var timer = null;
      if (autoAdvance && totalPages > 1) {
        timer = setInterval(function() { page = (page + 1) % totalPages; renderCarouselPage(); updateDots(); }, 8000);
      }
      document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden' && timer) { clearInterval(timer); timer = null; }
        else if (document.visibilityState === 'visible' && autoAdvance && totalPages > 1 && !timer) {
          timer = setInterval(function() { page = (page + 1) % totalPages; renderCarouselPage(); updateDots(); }, 8000);
        }
      });
    });
  }

  // Expose globally for inline use
  window.initTestimonialCarousel = initTestimonialCarousel;

  // ═══════════════════════════════════════════════
  // 15. LIVE CHAT WIDGET (AI Chatbot with Streaming)
  // ═══════════════════════════════════════════════
  // Published business hours live in src/js/business-hours.js (window.TWA_HOURS, the
  // one hours constant: Mon-Fri 9:00 AM-5:00 PM, America/New_York). The build
  // prepends it to this file. Without it, nothing is treated as after hours.
  function isAfterHours() {
    return !!(window.TWA_HOURS && window.TWA_HOURS.isAfterHours());
  }

  function initChatWidget() {
    const path = window.location.pathname;
    if (path.startsWith('/intake') || path.startsWith('/portal') || path.startsWith('/partner') || path.startsWith('/admin')) return;

    var SAGE_API = 'https://sage.thewayagency.com';

    // Check kill switch status before rendering — hide bubble if chat is disabled
    var statusController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var statusTimeout = setTimeout(function() { if (statusController) statusController.abort(); }, 3000);
    fetch(SAGE_API + '/api/status', statusController ? { signal: statusController.signal } : {})
      .then(function(r) { clearTimeout(statusTimeout); return r.json(); })
      .then(function(data) { if (data && data.chatEnabled === false) return; renderChatWidget(); })
      .catch(function() { clearTimeout(statusTimeout); /* fail closed — do not render chat */ });

    function renderChatWidget() {

    var chatSessionId = localStorage.getItem('twa_chat_sid') || '';
    var chatMessages = [];
    var chatResumeData = null; // populated from /api/chat/resume
    // BL-26: SAGE says in each reply whether this chat session passed the human
    // check. A token is skipped only on the word of a reply received on this
    // page, for the same session id, in the last 20 minutes; never from
    // storage (SAGE may have replaced a day-old session id). SAGE itself
    // skips the check for a session it already verified, so a token sent to
    // a verified session costs nothing.
    var chatVerifiedFor = null; // { sessionId, at }
    function sessionConfirmedVerified() {
      return !!chatVerifiedFor && chatVerifiedFor.sessionId === chatSessionId && (Date.now() - chatVerifiedFor.at) < 20 * 60 * 1000;
    }
    function noteVerified(chunk) {
      if (typeof chunk.verified !== 'boolean') return;
      chatVerifiedFor = chunk.verified ? { sessionId: chunk.sessionId || chatSessionId, at: Date.now() } : null;
    }
    try { localStorage.removeItem('twa_chat_verified'); } catch (e) { /* storage blocked; nothing kept there any more */ }
    // Set when the Turnstile script could not load (blocked): the page stops
    // waiting for it on every message.
    var chatTurnstileBlocked = false;
    var isSending = false;
    var isOpen = false;
    var hasOpened = false;

    // Restore message history from localStorage
    try {
      var saved = localStorage.getItem('twa_chat_messages');
      if (saved) chatMessages = JSON.parse(saved);
    } catch(e) {}

    // If we have a sessionId but no messages (e.g. cache cleared), try server resume
    if (chatSessionId && chatMessages.length === 0) {
      fetch(SAGE_API + '/api/chat/resume/' + chatSessionId)
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(data) {
          if (data && data.messages && data.messages.length > 0) {
            chatMessages = data.messages;
            chatResumeData = data;
            saveState();
          }
        }).catch(function() {});
    }

    function saveState() {
      try {
        localStorage.setItem('twa_chat_sid', chatSessionId);
        localStorage.setItem('twa_chat_messages', JSON.stringify(chatMessages));
      } catch(e) {}
    }

    // Detect product from URL
    function detectProduct() {
      var p = location.pathname.toLowerCase();
      if (p.includes('/auto')) return 'auto';
      if (p.includes('/home') || p.includes('/homeowner')) return 'home';
      if (p.includes('/commercial') || p.includes('/business')) return 'commercial';
      if (p.includes('/life')) return 'life';
      if (p.includes('/health')) return 'health';
      if (p.includes('/renters')) return 'renters';
      return '';
    }

    // Agent name lookup
    var AGENT_NAMES = {
      'sheilia-royal': 'Sheilia Royal',
      'audrey-lillpop': 'Audrey Lillpop',
      'kelly-mccallister': 'Kelly McCallister',
      'jill-boone': 'Jill Boone'
    };

    // ─── Styles (all inline via <style> tag) ─────
    var style = document.createElement('style');
    style.textContent = [
      '.twa-cb-bubble{position:fixed;bottom:calc(20px + env(safe-area-inset-bottom, 0px));right:20px;z-index:1002;width:56px;height:56px;border-radius:50%;background:#173358;color:#fff;--focus-ring:#fff;border:none;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;transition:transform .2s;-webkit-tap-highlight-color:transparent}',
      '.twa-cb-bubble:hover{transform:scale(1.08)}',
      // Phones: the chat lives in the sticky bar, so the bubble never floats over
      // the page (DES-15, UX-12, VIS-07). Where it cannot dock (a template
      // without the bar's stylesheet, or a window narrowed after load), the
      // bubble shows only once the page has scrolled past the first viewport,
      // like the bar. Above the breakpoint the bar is hidden and the bubble is
      // the one launcher.
      '@media(max-width:' + FLOAT_MOBILE_MAX + 'px){.twa-cb-bubble{display:none}html.twa-cb-reveal:not(.twa-cb-docked) .twa-cb-bubble{display:flex}}',
      // Focus rings that read on light and dark page sections alike.
      '.twa-cb-bubble:focus-visible,.twa-cb-teaser:focus-visible{outline:2px solid #fff;outline-offset:0;box-shadow:0 0 0 5px #1a6fb5}',
      '.twa-cb-panel button:focus-visible{outline:2px solid #1a6fb5;outline-offset:2px}',
      '.twa-cb-header button:focus-visible{outline-color:#fff}',
      '.twa-cb-msgs:focus-visible{outline:2px solid #1a6fb5;outline-offset:-2px}',
      '.twa-cb-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
      // After-hours teaser: wide, tall, pointer screens only, above the bubble (see below).
      '.twa-cb-teaser{position:fixed;bottom:calc(88px + env(safe-area-inset-bottom, 0px));right:20px;z-index:1002;background:#173358;color:#fff;border:none;padding:10px 16px;border-radius:20px;font-family:Montserrat,Arial,sans-serif;font-size:13px;font-weight:500;line-height:1.4;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer;opacity:0;transform:translateY(10px);transition:opacity .3s ease,transform .3s ease}',
      '.twa-cb-teaser.is-shown{opacity:1;transform:translateY(0)}',
      '@media(max-width:' + FLOAT_MOBILE_MAX + 'px),(max-height:' + FLOAT_SHORT_MAX + 'px),(hover:none) and (pointer:coarse){.twa-cb-teaser{display:none}}',
      '@media(prefers-reduced-motion:reduce){.twa-cb-teaser,.twa-cb-bubble{transition:none}}',
      '.twa-cb-panel{position:fixed;bottom:86px;right:20px;z-index:1003;width:360px;height:480px;max-width:calc(100% - 40px);max-height:calc(100vh - 106px);max-height:calc(100dvh - 106px);background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.18);display:none;flex-direction:column;overflow:hidden}',
      '.twa-cb-panel.open{display:flex}',
      // Full screen (and modal, see openChat) on a phone or a short viewport.
      '@media(max-width:' + FLOAT_MOBILE_MAX + 'px),(max-height:' + FLOAT_SHORT_MAX + 'px){.twa-cb-panel.open{position:fixed;top:0;left:0;right:0;bottom:0;width:100%;height:100%;max-width:100%;max-height:none;border-radius:0;z-index:1003}.twa-cb-input{padding-bottom:env(safe-area-inset-bottom, 0px)}.twa-cb-action-btn{padding:14px 20px;font-size:15px;min-height:48px}.twa-cb-powered{display:none}}',
      '@media(max-height:' + FLOAT_SHORT_MAX + 'px){.twa-cb-header{padding:8px 16px;font-size:14px}.twa-cb-msg{padding:6px 10px;font-size:13px}.twa-cb-input input{padding:8px 14px}}',
      '.twa-cb-header{background:linear-gradient(135deg,#173358,#1a4a7a);color:#fff;--focus-ring:#fff;padding:14px 16px;font-weight:600;font-size:15px;display:flex;justify-content:space-between;align-items:center;flex-shrink:0}',
      // Focus ring (A11Y-05): the header sets --focus-ring to white for the site ring (components.css);
      // the bubble floats over light and dark sections alike, so its white ring sits inset, inside the navy circle.
      '.twa-cb-bubble:focus-visible{outline-offset:-6px}',
      '.twa-cb-close{background:none;border:none;color:#fff;cursor:pointer;font-size:22px;padding:10px;line-height:1;min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}',
      '.twa-cb-msgs{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:8px;-webkit-overflow-scrolling:touch}',
      '.twa-cb-msg{max-width:85%;padding:10px 14px;border-radius:12px;font-size:14px;line-height:1.5;word-wrap:break-word;white-space:pre-wrap}',
      '.twa-cb-msg.bot{align-self:flex-start;background:#f1f5f9;color:#1e293b;border-bottom-left-radius:4px}',
      '.twa-cb-msg.user{align-self:flex-end;background:#1a6fb5;color:#fff;border-bottom-right-radius:4px}',
      '.twa-cb-msg.error{align-self:flex-start;background:#fef2f2;color:#dc2626;border:1px solid #fecaca;font-size:13px}',
      '.twa-cb-typing{align-self:flex-start;padding:10px 14px;display:flex;gap:4px;align-items:center}',
      '.twa-cb-typing span{width:6px;height:6px;background:#94a3b8;border-radius:50%;animation:twaCbBounce .6s infinite alternate}',
      '.twa-cb-typing span:nth-child(2){animation-delay:.2s}',
      '.twa-cb-typing span:nth-child(3){animation-delay:.4s}',
      '@keyframes twaCbBounce{from{transform:translateY(0)}to{transform:translateY(-6px)}}',
      '.twa-cb-input{display:flex;border-top:1px solid #e2e8f0;flex-shrink:0}',
      '.twa-cb-input input{flex:1;border:none;padding:12px 14px;font-size:16px;background:transparent}',
      '.twa-cb-input input:focus-visible{outline:2px solid #173358;outline-offset:-3px}',
      '.twa-cb-input button{background:none;border:none;padding:0 14px;cursor:pointer;color:#1a6fb5;font-size:18px}',
      '.twa-cb-input button:disabled{color:#cbd5e1;cursor:not-allowed}',
      '.twa-cb-actions{display:flex;flex-direction:column;gap:8px;margin-top:8px;align-self:flex-start;max-width:85%}',
      '.twa-cb-action-btn{padding:10px 16px;border-radius:8px;border:none;font-size:13px;font-weight:600;cursor:pointer;text-align:center;transition:background .15s}',
      '.twa-cb-action-btn.primary{background:#1a6fb5;color:#fff}',
      '.twa-cb-action-btn.primary:hover{background:#173358}',
      '.twa-cb-action-btn.secondary{background:#f1f5f9;color:#173358;border:1px solid #e2e8f0}',
      '.twa-cb-action-btn.secondary:hover{background:#e2e8f0}',
      '.twa-cb-action-btn:disabled{opacity:.6;cursor:not-allowed}',
      '.twa-cb-powered{text-align:center;font-size:12px;color:#64748b;padding:4px 0 8px;flex-shrink:0}',
      '.twa-cb-verify{align-self:center;max-width:100%}',
      '.twa-cb-verify-msg{margin:0 0 6px;font-size:13px;color:#475569;text-align:center}',
      '.twa-cb-verify-msg:empty{display:none}',
      '.twa-cb-bubble:active{transform:scale(0.95)}',
      '.twa-cb-input button:active:not(:disabled){color:#173358}',
      '.twa-cb-action-btn:active:not(:disabled){opacity:0.8}'
    ].join('');
    document.head.appendChild(style);

    // ─── Build DOM ───────────────────────────────
    // A11Y-09: every launcher says it opens the chat dialog and whether it is open.
    var bubble = createElement('button', { type: 'button', class: 'twa-cb-bubble', 'aria-label': 'Chat with us', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'twaChatPanel' },
      '<svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>');

    // The panel is a dialog named by its header: non-modal beside the page on
    // wider screens, modal (the page behind it inert) when it fills a phone.
    var panel = document.createElement('div');
    panel.className = 'twa-cb-panel';
    panel.setAttribute('id', 'twaChatPanel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'twaChatTitle');

    var header = document.createElement('div');
    header.className = 'twa-cb-header';
    header.innerHTML = '<span id="twaChatTitle">The Way Agency</span><div style="display:flex;gap:8px;align-items:center;"><button class="twa-cb-new" aria-label="New chat" title="New chat" style="background:rgba(255,255,255,0.2);border:none;color:#fff;border-radius:4px;padding:8px 12px;font-size:12px;cursor:pointer;min-height:44px;display:flex;align-items:center;-webkit-tap-highlight-color:transparent">New</button><button class="twa-cb-close" aria-label="Close chat">&times;</button></div>';

    // The conversation: a log a screen reader can read back, and a scrollable
    // area a keyboard can scroll. Its own live announcements are off because
    // replies stream in word by word; each finished message is announced once
    // through the polite live region below instead (A11Y-09, WCAG 4.1.3).
    var msgsArea = document.createElement('div');
    msgsArea.className = 'twa-cb-msgs';
    msgsArea.setAttribute('role', 'log');
    msgsArea.setAttribute('aria-live', 'off');
    msgsArea.setAttribute('aria-label', 'Conversation');
    msgsArea.setAttribute('tabindex', '0');

    var announcer = document.createElement('div');
    announcer.className = 'twa-cb-sr';
    announcer.setAttribute('role', 'log');
    announcer.setAttribute('aria-live', 'polite');
    announcer.setAttribute('aria-atomic', 'false');

    var inputBar = document.createElement('div');
    inputBar.className = 'twa-cb-input';
    var inputField = document.createElement('input');
    inputField.type = 'text';
    inputField.placeholder = 'Type a message...';
    inputField.setAttribute('aria-label', 'Type a message');
    var sendBtn = document.createElement('button');
    sendBtn.setAttribute('aria-label', 'Send');
    sendBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>';
    inputBar.appendChild(inputField);
    inputBar.appendChild(sendBtn);

    var powered = document.createElement('div');
    powered.className = 'twa-cb-powered';
    powered.innerHTML = '<a href="/privacy" target="_blank" style="color:#64748b;text-decoration:underline;">Privacy Policy</a>';

    panel.appendChild(header);
    panel.appendChild(msgsArea);
    panel.appendChild(inputBar);
    panel.appendChild(powered);
    panel.appendChild(announcer);

    var quickContact = quickContactRegion();
    quickContact.appendChild(panel);
    quickContact.appendChild(bubble);

    // Phones: the chat docks into the sticky bar as a fourth item instead of a
    // bubble over the page (DES-15, UX-12, VIS-07). Only when the bar is styled
    // as a fixed bar: a template without its stylesheet keeps the bubble.
    var dockBtn = null;
    var stickyBar = document.getElementById('stickyMobileCTA');
    if (stickyBar && window.getComputedStyle(stickyBar).position === 'fixed') {
      dockBtn = createElement('button', { type: 'button', class: 'sticky-cta__link sticky-cta__link--chat', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'twaChatPanel' },
        '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg>');
      dockBtn.appendChild(document.createTextNode('Chat'));
      stickyBar.insertBefore(dockBtn, stickyBar.querySelector('.sticky-cta__link--primary'));
      stickyBar.classList.add('sticky-cta--with-chat');
      document.documentElement.classList.add('twa-cb-docked');
    }
    var launchers = dockBtn ? [bubble, dockBtn] : [bubble];

    // The bubble is fixed to the bottom right where it shows: keep keyboard focus
    // clear of it (A11Y-15). 20 px offset + 56 px bubble + 12 px gap.
    function syncBubbleClearance() {
      var hidden = (dockBtn && isMobileLayout()) || window.getComputedStyle(bubble).display === 'none';
      setBottomClearance('chatBubble', hidden ? 0 : 88);
    }
    // Past the first viewport: lets an undocked bubble show on a phone (the CSS
    // above), the same threshold as the sticky bar.
    function syncReveal() {
      document.documentElement.classList.toggle('twa-cb-reveal', window.scrollY > FLOAT_REVEAL_Y);
      syncBubbleClearance();
    }

    // ─── Message rendering ───────────────────────
    function formatChatText(text) {
      // Lightweight markdown: bold, line breaks. Escape HTML first for safety.
      return (text || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
    }

    function addMessageEl(role, text) {
      var el = document.createElement('div');
      el.className = 'twa-cb-msg ' + role;
      if (role === 'assistant') {
        el.innerHTML = formatChatText(text);
      } else {
        el.textContent = text;
      }
      msgsArea.appendChild(el);
      msgsArea.scrollTop = msgsArea.scrollHeight;
      return el;
    }

    function addErrorEl(text) {
      var el = document.createElement('div');
      el.className = 'twa-cb-msg error';
      el.textContent = text;
      msgsArea.appendChild(el);
      msgsArea.scrollTop = msgsArea.scrollHeight;
      announce(text);
    }

    // Says a finished message once, politely, to a screen reader (A11Y-09). The
    // short delay lets a region that has just been shown register first.
    function announce(text) {
      var plain = String(text || '').replace(/\*\*/g, '').trim();
      if (!plain) return;
      setTimeout(function() {
        var line = document.createElement('p');
        line.textContent = plain;
        announcer.appendChild(line);
        while (announcer.childNodes.length > 3) announcer.removeChild(announcer.firstChild);
      }, 120);
    }

    function showTyping() {
      var el = document.createElement('div');
      el.className = 'twa-cb-typing';
      el.id = 'twaCbTyping';
      el.innerHTML = '<span></span><span></span><span></span>';
      msgsArea.appendChild(el);
      msgsArea.scrollTop = msgsArea.scrollHeight;
    }

    function hideTyping() {
      var el = msgsArea.querySelector('#twaCbTyping');
      if (el) el.remove();
    }

    // `restored`: a card redrawn from history (a page load, a resume) is not a
    // new conversion and is not tracked again.
    function addConfirmationCard(actionData, restored) {
      var agentSlug = (actionData && actionData.agent) || '';
      var agentName = AGENT_NAMES[agentSlug] || 'Our team';
      var card = document.createElement('div');
      card.style.cssText = 'margin:8px 0;padding:12px 14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;font-size:13px;color:#166534;line-height:1.5;';
      card.innerHTML = '<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;font-weight:600;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#166534" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/></svg> Info submitted</div>' +
        agentName + ' will reach out within one business day.';
      msgsArea.appendChild(card);
      msgsArea.scrollTop = msgsArea.scrollHeight;
      if (!restored) {
        announce('Info submitted. ' + agentName + ' will reach out within one business day.');
        // BL-26: only a lead SAGE created carries a reference. A request held
        // for a person to confirm (no human check), or one already on file, is
        // not a lead yet and is tracked as its own event.
        if (actionData && actionData.reference) track('chatbot_lead_submitted', { category: 'conversion', agent: agentSlug });
        else track('chatbot_request_received', { category: 'engagement', agent: agentSlug });
      }
    }

    // Restore saved messages into the DOM
    function restoreMessages() {
      chatMessages.forEach(function(m) {
        addMessageEl(m.role, m.text);
        if (m.action) addConfirmationCard(m.action, true);
      });
    }

    // ─── Human check (BL-26) ─────────────────────
    // SAGE makes a lead, pages an agent or emails the visitor only for a chat
    // that passed Cloudflare Turnstile. So a message that carries contact
    // details (an email address or a phone-length run of digits) is sent with
    // a fresh token. The widget only shows itself when Cloudflare needs the
    // visitor to interact (appearance: interaction-only); the script loads only
    // here, never on page load (PERF-02). Nothing blocks the visitor: with no
    // token (no key, script blocked, check failed or timed out) the message is
    // still sent, and SAGE holds the request for a person to call back.
    function looksLikeContact(t) {
      return /[^\s@]+@[^\s@]+\.[^\s@]+/.test(t) || /(?:\d[\s().-]*){7,}/.test(t);
    }

    function loadChatTurnstile() {
      if (window.turnstile) return Promise.resolve(true);
      if (!CONFIG.turnstileSiteKey || chatTurnstileBlocked) return Promise.resolve(false);
      return new Promise(function(resolve) {
        var settled = false;
        function settle(ok) {
          if (settled) return;
          settled = true;
          if (!ok) chatTurnstileBlocked = true; // remembered: no 8 s wait on the next message
          resolve(ok);
        }
        var s = document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]');
        if (!s) {
          s = document.createElement('script');
          s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          s.async = true;
          document.head.appendChild(s);
        }
        s.addEventListener('error', function() { settle(false); });
        var waited = 0;
        (function poll() {
          if (settled) return;
          if (window.turnstile) { settle(true); return; }
          waited += 100;
          if (waited >= 8000) { settle(false); return; }
          setTimeout(poll, 100);
        })();
      });
    }

    function newChatSessionId() {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
      return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    }

    function getChatTurnstileToken() {
      return loadChatTurnstile().then(function(ok) {
        if (!ok || !window.turnstile) return '';
        // The token names this chat session (cData) and the chat (action), and
        // SAGE accepts it only for that session on this site. A brand-new chat
        // gets its id here, before its first message.
        if (!chatSessionId) { chatSessionId = newChatSessionId(); saveState(); }
        return new Promise(function(resolve) {
          var box = document.createElement('div');
          box.className = 'twa-cb-verify';
          var status = document.createElement('p');
          status.className = 'twa-cb-verify-msg';
          status.setAttribute('role', 'status');
          status.setAttribute('aria-live', 'polite');
          box.appendChild(status);
          var widgetEl = document.createElement('div');
          box.appendChild(widgetEl);
          msgsArea.appendChild(box);
          var done = false;
          var widgetId = null;
          var timer = null;
          function finish(token) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try { if (widgetId !== null && widgetId !== undefined) window.turnstile.remove(widgetId); } catch (e) { /* already gone */ }
            box.remove();
            resolve(token || '');
          }
          timer = setTimeout(function() { finish(''); }, 15000);
          try {
            widgetId = window.turnstile.render(widgetEl, {
              sitekey: CONFIG.turnstileSiteKey,
              action: 'chat',
              cData: chatSessionId,
              appearance: 'interaction-only',
              callback: function(token) { finish(token); },
              'error-callback': function() { finish(''); },
              'expired-callback': function() { finish(''); },
              'timeout-callback': function() { finish(''); },
              // The visitor has to click: say so, give them time, show the box.
              'before-interactive-callback': function() {
                clearTimeout(timer);
                timer = setTimeout(function() { finish(''); }, 120000);
                status.textContent = 'One quick check before we send your details.';
                msgsArea.scrollTop = msgsArea.scrollHeight;
              }
            });
          } catch (e) { finish(''); }
        });
      });
    }

    // ─── Streaming chat ──────────────────────────
    async function sendMessage(text) {
      if (!text.trim() || isSending) return;
      isSending = true;
      sendBtn.disabled = true;
      inputField.value = '';

      // Add user message
      chatMessages.push({ role: 'user', text: text });
      addMessageEl('user', text);
      saveState();
      track('chatbot_message_sent', { category: 'engagement' });

      showTyping();

      var botText = '';
      var botEl = null;
      var actionData = null;
      // SAGE's id for the lead a connect_agent hand-off created: only a lead
      // SAGE stored carries one (lead-measurement 3.3.8).
      var leadSubmissionId = '';

      // BL-26: contact details travel with a Turnstile token (see above).
      var cfToken = '';
      if (looksLikeContact(text) && !sessionConfirmedVerified()) {
        cfToken = await getChatTurnstileToken();
        track('chatbot_human_check', { category: 'engagement', result: cfToken ? 'token' : 'none' });
      }

      var chatAbort = new AbortController();
      var chatAbortTimer = setTimeout(function() { chatAbort.abort(); }, 45000);

      try {
        var response = await fetch(SAGE_API + '/api/chat/message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: chatAbort.signal,
          body: JSON.stringify({
            sessionId: chatSessionId,
            message: text,
            page: location.pathname,
            product: detectProduct(),
            // Attribution on every message (idempotent server-side — sage
            // persists it when the bot creates the lead). A chatbot lead used
            // to be attributionally blind despite these helpers living in
            // this very file.
            twa_vid: getVisitorId(),
            _tracking: getTrackingIds(),
            attribution: getAttribution(),
            referrer: document.referrer || 'direct',
            cfToken: cfToken || undefined,
            // A preview build's chat never creates a real lead (CONV-11).
            test_mode: window.TWA_ENV === 'preview' ? true : undefined
          })
        });

        if (!response.ok) {
          throw new Error('HTTP ' + response.status);
        }

        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var buffer = '';

        hideTyping();
        botEl = addMessageEl('bot', '');

        while (true) {
          var result = await reader.read();
          if (result.done) break;

          buffer += decoder.decode(result.value, { stream: true });
          var lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line.startsWith('data: ')) continue;
            var jsonStr = line.slice(6);
            try {
              var chunk = JSON.parse(jsonStr);
              if (chunk.sessionId) {
                chatSessionId = chunk.sessionId;
              }
              if (chunk.text) {
                botText += chunk.text;
                // Hide JSON action block from display as it streams in
                var displayText = botText.replace(/\s*\{"action"\s*:\s*"(?:connect_agent|update_lead)"[\s\S]*$/m, '').trim();
                botEl.innerHTML = formatChatText(displayText);
                msgsArea.scrollTop = msgsArea.scrollHeight;
              }
              if (chunk.done) {
                noteVerified(chunk);
                if (chunk.action === 'connect_agent' && chunk.data) {
                  // The reference marks a lead SAGE created (see addConfirmationCard).
                  actionData = Object.assign({}, chunk.data, { reference: chunk.reference || '' });
                  leadSubmissionId = chunk.submissionId || '';
                  track('chatbot_agent_suggested', { category: 'engagement', agent: chunk.data.agent || '' });
                }
              }
            } catch(pe) { /* skip malformed lines */ }
          }
        }

        // Process any remaining buffer
        if (buffer.trim().startsWith('data: ')) {
          try {
            var lastChunk = JSON.parse(buffer.trim().slice(6));
            if (lastChunk.sessionId) chatSessionId = lastChunk.sessionId;
            if (lastChunk.text) {
              botText += lastChunk.text;
              if (botEl) botEl.innerHTML = formatChatText(botText);
            }
            if (lastChunk.done) noteVerified(lastChunk);
            if (lastChunk.done && lastChunk.action === 'connect_agent' && lastChunk.data) {
              actionData = Object.assign({}, lastChunk.data, { reference: lastChunk.reference || '' });
              leadSubmissionId = lastChunk.submissionId || '';
              track('chatbot_agent_suggested', { category: 'engagement', agent: lastChunk.data.agent || '' });
            }
          } catch(pe2) {}
        }

        if (botText) {
          // Strip the JSON action block from visible text
          botText = botText.replace(/\s*\{"action"\s*:\s*"(?:connect_agent|update_lead)"[\s\S]*?\}\s*$/m, '').trim();
          if (botEl) botEl.innerHTML = formatChatText(botText);
          announce(botText);
          var msgEntry = { role: 'bot', text: botText };
          if (actionData) msgEntry.action = actionData;
          chatMessages.push(msgEntry);
          saveState();
        }

        if (actionData) {
          addConfirmationCard(actionData);
          // The browser's success event, once per lead, after SAGE answered with
          // a stored lead. A restored card (a page load) never reaches here.
          if (leadSubmissionId && window.TWA && window.TWA.pushLeadEvent) {
            // The URL names the line on product pages; elsewhere the page context does.
            var pageLine = (window.TWA_PAGE_CTX || {}).page_line;
            if (pageLine === 'general') pageLine = '';
            window.TWA.pushLeadEvent('lead_submit_success', {
              lead_id: leadSubmissionId,
              form_type: 'chat',
              line_of_business: ({ auto: 'personal', home: 'personal', renters: 'personal', commercial: 'commercial', life: 'life', health: 'health' })[detectProduct()] || pageLine || 'unknown'
            });
          }
        }

      } catch(err) {
        hideTyping();
        if (botText && botEl) {
          // Partial response received before error
          chatMessages.push({ role: 'bot', text: botText });
          saveState();
          announce(botText);
          addErrorEl('Connection lost. Partial response shown above.');
        } else {
          addErrorEl('Connection issue \u2014 please call us at ' + CONFIG.phone);
        }
      } finally {
        clearTimeout(chatAbortTimer);
        isSending = false;
        sendBtn.disabled = false;
        inputField.focus();
      }
    }

    // ─── New chat (reset) ─────────────────────────
    function resetChat() {
      chatSessionId = '';
      chatMessages = [];
      chatVerifiedFor = null;
      localStorage.removeItem('twa_chat_sid');
      localStorage.removeItem('twa_chat_messages');
      msgsArea.innerHTML = '';
      hasOpened = false;
      // Show fresh welcome
      var welcome = afterHours ? afterHoursWelcome : defaultWelcome;
      chatMessages.push({ role: 'bot', text: welcome });
      addMessageEl('bot', welcome);
      announce(welcome);
      saveState();
      inputField.focus();
    }

    header.querySelector('.twa-cb-new').addEventListener('click', function(e) {
      e.stopPropagation();
      resetChat();
    });

    var afterHours = isAfterHours();
    var afterHoursWelcome = 'Hey there! You\u2019ve reached us after hours. I\u2019m an AI assistant \u2014 I can get your info to a licensed agent who will reach out first thing next business day. What can I help you with?';
    var defaultWelcome = 'Hi! I\u2019m an AI assistant for The Way Agency \u2014 I can collect your info and connect you with a licensed agent. What are you looking for today?';

    // ─── Toggle panel ────────────────────────────
    // Opens only from a visitor's click (bubble, docked bar item or teaser): the
    // chat never opens itself and never moves focus on its own (CONV-01).
    // A11Y-09: focus moves into the dialog on open and back to the control that
    // opened it on close; on a phone it is modal and the page behind is inert.
    var openedFrom = null;
    var inerted = [];
    var modal = false;

    function isShown(el) {
      if (!el || !el.isConnected) return false;
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var cs = window.getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      }
      return true;
    }

    function setLaunchersExpanded(open) {
      launchers.forEach(function(l) { l.setAttribute('aria-expanded', open ? 'true' : 'false'); });
    }

    function setPageInert(on) {
      if (on) {
        Array.prototype.forEach.call(document.body.children, function(el) {
          if (el === panel || el.inert || el.hasAttribute('inert')) return;
          el.inert = true;
          el.setAttribute('inert', '');
          inerted.push(el);
        });
      } else {
        inerted.forEach(function(el) { el.inert = false; el.removeAttribute('inert'); });
        inerted = [];
      }
    }

    function openChat(byUser, from) {
      if (isOpen) return;
      isOpen = true;
      openedFrom = from || null;
      withdrawTeaser();
      panel.classList.add('open');
      setLaunchersExpanded(true);
      track('chatbot_opened', { category: 'engagement', afterHours: afterHours, trigger: byUser === true ? 'click' : 'auto' });
      if (!hasOpened) {
        hasOpened = true;
        if (chatMessages.length === 0) {
          var welcome = afterHours ? afterHoursWelcome : defaultWelcome;
          chatMessages.push({ role: 'bot', text: welcome });
          addMessageEl('bot', welcome);
          announce(welcome);
          saveState();
        } else {
          restoreMessages();
          // If we resumed from server and a lead was submitted, show confirmation card
          if (chatResumeData && chatResumeData.agentName) {
            addConfirmationCard({ agentName: chatResumeData.agentName, reference: chatResumeData.reference }, true);
          }
        }
      }
      setModal(isChatFullscreen());
      if (byUser === true) inputField.focus();
    }

    // Where the panel fills the screen (a phone, or a short viewport) it is a
    // modal dialog: the sticky bar hides, the page stops scrolling behind it and
    // goes inert. Elsewhere it sits beside the page, not modal. Re-applied when
    // the viewport changes while it is open (a phone or tablet turned).
    function setModal(on) {
      if (on === modal) return;
      modal = on;
      if (on) {
        if (stickyBar) stickyBar.style.display = 'none';
        document.body.style.overflow = 'hidden';
        panel.setAttribute('aria-modal', 'true');
        setPageInert(true);
      } else {
        setPageInert(false);
        panel.removeAttribute('aria-modal');
        if (stickyBar) stickyBar.style.display = '';
        document.body.style.overflow = '';
        panel.style.height = '';
        panel.style.top = '';
      }
    }

    // True when keyboard focus belongs to the chat: inside the panel, on a
    // launcher, or nowhere in particular (the page body).
    function focusIsChats() {
      var a = document.activeElement;
      return !a || a === document.body || panel.contains(a) || launchers.indexOf(a) !== -1;
    }

    function closeChat() {
      if (!isOpen) return;
      isOpen = false;
      var ownFocus = focusIsChats();
      var hadFocus = panel.contains(document.activeElement);
      setModal(false);
      setLaunchersExpanded(false);
      // Focus goes back to the control that opened the chat, or else to the
      // launcher that shows at this width, never lost to the top of the page.
      // Only when focus was the chat's: a visitor who has moved on to the page
      // keeps their place.
      var back = [openedFrom, dockBtn, bubble].filter(isShown)[0];
      openedFrom = null;
      if (ownFocus) {
        if (back) back.focus({ preventScroll: true });
        else if (hadFocus) document.activeElement.blur();
      }
      panel.classList.remove('open');
    }

    function toggleChat(from) {
      if (isOpen) closeChat();
      else openChat(true, from);
    }

    // ─── Event listeners ─────────────────────────
    launchers.forEach(function(l) { l.addEventListener('click', function() { toggleChat(l); }); });
    header.querySelector('.twa-cb-close').addEventListener('click', closeChat);
    // Escape closes the chat while focus is the chat's (always, when it is
    // modal). With focus out in the page, Escape belongs to the page (a menu,
    // the exit popup) and the side panel stays open.
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && isOpen && (modal || focusIsChats())) closeChat();
    });
    window.addEventListener('resize', function() {
      if (isOpen) {
        setModal(isChatFullscreen());
        // Now modal with focus left out in the (inert) page: bring it in.
        if (modal && !panel.contains(document.activeElement)) inputField.focus({ preventScroll: true });
      }
      syncBubbleClearance();
    }, { passive: true });
    window.addEventListener('scroll', syncReveal, { passive: true });
    syncReveal();

    sendBtn.addEventListener('click', function() { sendMessage(inputField.value); });
    inputField.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage(inputField.value);
      }
    });

    // ─── After-hours teaser ───────────────────────
    // Never auto-opens (CONV-01) and never covers the hero (UX-12, BEN-16,
    // VIS-07): after hours, on wide and tall screens with a mouse only (on a
    // phone the chat is in the sticky bar; a phone on its side or another
    // touch-only screen gets no pill over its content), once per visit, and only after the visitor has scrolled past
    // the hero. Not on a page with a form. It is a <button> (A11Y-09) that opens
    // the chat; it goes after 8 s, at a tap or Escape elsewhere, or when the chat
    // opens. No badge on the bubble: nothing is waiting to be read (VIS-07).
    var hasForm = path === '/contact' || path === '/contact.html'
      || !!document.querySelector('form.inline-quote-form, #contactForm, #applyForm, #giveawayForm');
    var TEASER_KEY = 'twa_cb_teaser_seen';
    var teaser = null;
    var teaserTimer = null;
    var teaserStops = [];
    function teaserSeen() {
      try { return sessionStorage.getItem(TEASER_KEY) === '1'; } catch (e) { return false; }
    }
    // Where keyboard focus goes when the teaser it sits on is withdrawn (A11Y-09):
    // back to what was focused before the teaser, else the chat launcher, never <body>.
    var teaserReturnFocus = null;
    function teaserFocusTarget() {
      var r = teaserReturnFocus;
      teaserReturnFocus = null;
      if (r && r.isConnected && typeof r.focus === 'function' && r !== document.body) return r;
      return bubble;
    }
    function withdrawTeaser() {
      clearTimeout(teaserTimer);
      teaserStops.forEach(function(stop) { stop(); });
      teaserStops = [];
      if (!teaser) return;
      var t = teaser;
      teaser = null;
      t.classList.remove('is-shown');
      if (document.activeElement === t) teaserFocusTarget().focus();
      setTimeout(function() {
        // A tap elsewhere may have left focus on the teaser (a tap on nothing focusable).
        if (document.activeElement === t) teaserFocusTarget().focus();
        t.remove();
      }, 300);
    }
    function listen(target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      teaserStops.push(function() { target.removeEventListener(type, fn, opts); });
    }
    function teaserFits() {
      if (isChatFullscreen()) return false;
      try {
        if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) return false;
      } catch (e) { /* no matchMedia: judge by size alone */ }
      return true;
    }
    function pastHero() {
      if (window.scrollY < FLOAT_REVEAL_Y) return false;
      var hero = document.querySelector('.hero');
      return !hero || hero.getBoundingClientRect().bottom <= 0;
    }
    function showTeaser() {
      if (teaser || isOpen || teaserSeen() || !teaserFits()) return;
      teaserStops.forEach(function(stop) { stop(); });
      teaserStops = [];
      try { sessionStorage.setItem(TEASER_KEY, '1'); } catch (e) { /* storage blocked: once per page instead */ }
      teaser = createElement('button', { type: 'button', class: 'twa-cb-teaser', 'aria-controls': 'twaChatPanel', 'aria-haspopup': 'dialog' });
      teaser.textContent = 'After hours? Chat with us!';
      bubble.parentNode.insertBefore(teaser, bubble);
      var shown = teaser;
      requestAnimationFrame(function() { requestAnimationFrame(function() { shown.classList.add('is-shown'); }); });
      shown.addEventListener('click', function() { openChat(true, bubble); });
      // Hover or focus holds it; leaving starts a short countdown again.
      var hide = function(ms) { clearTimeout(teaserTimer); teaserTimer = setTimeout(withdrawTeaser, ms); };
      shown.addEventListener('mouseenter', function() { clearTimeout(teaserTimer); });
      shown.addEventListener('focus', function(e) {
        clearTimeout(teaserTimer);
        if (e && e.relatedTarget && !shown.contains(e.relatedTarget)) teaserReturnFocus = e.relatedTarget;
      });
      shown.addEventListener('mouseleave', function() { hide(3000); });
      shown.addEventListener('blur', function() { hide(3000); });
      hide(8000);
      // A tap or Escape elsewhere withdraws it. A tap on the teaser or the bubble
      // is the visitor accepting it, not a reason to withdraw it before its click lands.
      listen(window, 'pointerdown', function(e) {
        var t = e && e.target;
        if (t && t.nodeType === 1 && (shown.contains(t) || bubble.contains(t))) return;
        withdrawTeaser();
      }, true);
      listen(document, 'keydown', function(e) { if (e.key === 'Escape') withdrawTeaser(); });
    }
    if (afterHours && chatMessages.length === 0 && !hasForm && !teaserSeen()) {
      var onTeaserScroll = function() { if (pastHero()) showTeaser(); };
      listen(window, 'scroll', onTeaserScroll, { passive: true });
      onTeaserScroll();
    }

    // ─── Virtual keyboard resize handling ────────
    if (window.visualViewport) {
      var vpHandler = function() {
        if (!isOpen || !modal) return;
        var vv = window.visualViewport;
        panel.style.height = vv.height + 'px';
        panel.style.top = vv.offsetTop + 'px';
        msgsArea.scrollTop = msgsArea.scrollHeight;
      };
      window.visualViewport.addEventListener('resize', vpHandler);
      window.visualViewport.addEventListener('scroll', vpHandler);
    }

    } // end renderChatWidget
  }

  // ═══════════════════════════════════════════════
  // 16. CONVERSION BASELINE & MEASUREMENT
  // ═══════════════════════════════════════════════
  /*
   * GA4 Event Schema Reference:
   * - page_engagement: page_type, entry_source, time_to_first_interaction, scroll_at_exit, cta_visible, form_started
   * - intake_funnel: steps[{name,enter_ms,complete_ms}], total_ms, completed, products
   * - ab_exposure: test_name, variant, visitor_id
   * - exit_intent_shown/clicked: page_path
   * - phone_click: page_path, link_text, position
   * - cta_visible: cta_text, page_path, position
   * - scroll_depth: threshold (25/50/75/100)
   * - time_on_page: threshold (15/30/60/120/300)
   * - chat_widget_opened/submitted: type
   * - intake_entry: source, product, city, line
   * - login_attempt: method (magic_link/password)
   * - nav_click: link_text, destination
   */

  function initConversionBaseline() {
    const baseline = {
      page_type: detectPageType(),
      entry_source: (function() {
        const p = new URLSearchParams(location.search);
        return p.get('utm_source') || p.get('src') || (document.referrer ? new URL(document.referrer).hostname : 'direct');
      })(),
      first_interaction_ms: null,
      cta_was_visible: false,
      form_was_started: false,
      max_scroll: 0,
      load_time: Date.now(),
    };

    // Time to first interaction
    function onFirstInteraction() {
      if (!baseline.first_interaction_ms) baseline.first_interaction_ms = Date.now() - baseline.load_time;
      document.removeEventListener('click', onFirstInteraction);
      document.removeEventListener('scroll', onFirstInteraction);
      document.removeEventListener('keydown', onFirstInteraction);
    }
    document.addEventListener('click', onFirstInteraction, { once: true, passive: true });
    document.addEventListener('scroll', onFirstInteraction, { once: true, passive: true });
    document.addEventListener('keydown', onFirstInteraction, { once: true, passive: true });

    // Track max scroll
    window.addEventListener('scroll', function() {
      const pct = Math.round((window.scrollY / Math.max(1, document.body.scrollHeight - window.innerHeight)) * 100);
      if (pct > baseline.max_scroll) baseline.max_scroll = pct;
    }, { passive: true });

    // CTA visibility
    if (FEATURES.intersectionObserver) {
      const obs = new IntersectionObserver(function(entries) {
        entries.forEach(function(e) { if (e.isIntersecting) baseline.cta_was_visible = true; });
      }, { threshold: 0.5 });
      document.querySelectorAll('a[href*="/intake"], .btn--primary').forEach(function(el) { obs.observe(el); });
    }

    // Form started
    document.addEventListener('focusin', function(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        baseline.form_was_started = true;
      }
    }, { passive: true });

    // Push on unload
    function pushBaseline() {
      window.dataLayer = window.dataLayer || [];
      dataLayer.push({
        event: 'page_engagement',
        page_type: baseline.page_type,
        entry_source: baseline.entry_source,
        time_to_first_interaction: baseline.first_interaction_ms,
        scroll_at_exit: baseline.max_scroll,
        cta_visible: baseline.cta_was_visible,
        form_started: baseline.form_was_started,
        time_on_page_sec: Math.round((Date.now() - baseline.load_time) / 1000),
      });
    }
    document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') pushBaseline(); });
    window.addEventListener('pagehide', pushBaseline);
  }

  // Metrics overlay (admin-only, via ?twa_metrics=1)
  function initMetricsOverlay() {
    if (!new URLSearchParams(location.search).has('twa_metrics')) return;
    const overlay = createElement('div', { id: 'twaMetrics' });
    overlay.style.cssText = 'position:fixed;top:60px;right:10px;width:260px;background:rgba(15,23,42,.92);color:#e2e8f0;font-size:11px;padding:12px;border-radius:8px;z-index:9999;font-family:monospace;line-height:1.6;max-height:70vh;overflow-y:auto;';
    overlay.innerHTML = '<div style="font-weight:bold;margin-bottom:6px;color:#38bdf8;">Metrics Overlay</div><div id="twaMetricsBody"></div>';
    document.body.appendChild(overlay);

    setInterval(function() {
      const body = document.getElementById('twaMetricsBody');
      if (!body) return;
      const scrollPct = Math.round((window.scrollY / Math.max(1, document.body.scrollHeight - window.innerHeight)) * 100);
      const navStart = performance.timeOrigin || (performance.timing && performance.timing.navigationStart) || Date.now();
      const timeOnPage = Math.round((Date.now() - navStart) / 1000);
      const visibleCtas = document.querySelectorAll('.btn--primary, a[href*="/intake"]').length;
      const events = (window.dataLayer || []).filter(function(e) { return e.event; }).length;
      body.innerHTML =
        '<div>Page: ' + detectPageType() + '</div>' +
        '<div>Scroll: ' + scrollPct + '%</div>' +
        '<div>Time: ' + timeOnPage + 's</div>' +
        '<div>CTAs on page: ' + visibleCtas + '</div>' +
        '<div>Events fired: ' + events + '</div>' +
        '<div>Lang: ' + (document.documentElement.lang || 'en') + '</div>' +
        '<div>Visitor: ' + (getVisitorId() || '').slice(0, 8) + '...</div>';
    }, 1000);
  }

  // ═══════════════════════════════════════════════
  // FOOTER ACCORDION (mobile)
  // ═══════════════════════════════════════════════
  function initFooterAccordion() {
    // Mobile: each footer heading keeps its heading role and holds a disclosure
    // button (aria-expanded, aria-controls) for its link list; a collapsed list
    // is hidden, so its links leave the tab order (PERF-07). role=button on the
    // h2 itself took the four headings out of the outline (A11Y-13). Desktop:
    // plain headings, lists always open. The button exists only on mobile and is
    // unwrapped again when the window grows past 768 px.
    const headings = $$('.footer__heading');
    if (!headings.length) return;
    headings.forEach(function(heading, i) {
      const list = heading.nextElementSibling;
      if (!list || !list.classList.contains('footer__link-list')) return;
      if (!list.id) list.id = 'footer-list-' + (i + 1);
      let button = null;
      let open = false;
      function sync() {
        const mobile = window.innerWidth <= 768;
        if (mobile && !button) {
          button = document.createElement('button');
          button.type = 'button';
          button.className = 'footer__toggle';
          button.setAttribute('aria-controls', list.id);
          while (heading.firstChild) button.appendChild(heading.firstChild);
          heading.appendChild(button);
          button.addEventListener('click', function() { open = !open; sync(); });
        } else if (!mobile && button) {
          while (button.firstChild) heading.insertBefore(button.firstChild, button);
          heading.removeChild(button);
          button = null;
        }
        if (button) {
          button.setAttribute('aria-expanded', open ? 'true' : 'false');
          list.hidden = !open;
        } else {
          list.hidden = false;
        }
      }
      window.addEventListener('resize', sync, { passive: true });
      sync();
    });
  }

  // ═══════════════════════════════════════════════
  // AGENT CARD (intake page ?agent= param)
  // ═══════════════════════════════════════════════
  var TEAM_DATA = [
    { slug: 'sheilia-royal', name: 'Sheilia Royal', title: 'Agency Principal / Licensed Agent', photo: '', email: 'sheilia@thewayagency.com', phone: '(502) 413-5335 ext 1' },
    { slug: 'audrey-lillpop', name: 'Audrey Lillpop', title: 'Licensed Agent', photo: '/src/assets/images/team/audrey-lillpop.webp', email: 'audrey@thewayagency.com', phone: '(270) 414-4385' },
    { slug: 'kelly-mccallister', name: 'Kelly McCallister', title: 'Client Care Specialist', photo: '/src/assets/images/team/kelly-mccallister.webp', email: 'kelly@thewayagency.com', phone: '(502) 413-5335 ext 3' },
    { slug: 'jill-boone', name: 'Jill Boone', title: 'Licensed Agent', photo: '', email: 'jill@thewayagency.com', phone: '(502) 413-5335 ext 4' },
    { slug: 'luke-royal', name: 'Luke Royal', title: 'Agency Owner', photo: '', email: 'partner@thewayagency.com', phone: '(502) 413-5335' },
  ];

  function initAgentCard() {
    var params = new URLSearchParams(window.location.search);
    var slug = params.get('agent');
    if (!slug) return;

    var agent = TEAM_DATA.find(function(t) { return t.slug === slug; });
    if (!agent) return;

    var card = document.getElementById('agent-card');
    if (!card) return;

    // Avatar
    var avatarEl = document.getElementById('agent-avatar');
    if (agent.photo) {
      avatarEl.innerHTML = '<img src="' + agent.photo + '" alt="' + agent.name + '">';
    } else {
      var initials = agent.name.split(' ').map(function(w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
      avatarEl.innerHTML = '<div class="agent-card__avatar-initials">' + initials + '</div>';
    }

    document.getElementById('agent-name').textContent = agent.name;
    var titleEl = document.getElementById('agent-title');
    if (agent.title) { titleEl.textContent = agent.title; titleEl.style.display = ''; }
    else titleEl.style.display = 'none';

    var contactHtml = '';
    if (agent.phone) contactHtml += '<li><a href="tel:' + agent.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '+1$1') + '"><span style="font-size:13px;opacity:.6">&#128222;</span> ' + agent.phone + '</a></li>';
    if (agent.email) contactHtml += '<li><a href="mailto:' + agent.email + '"><span style="font-size:13px;opacity:.6">&#9993;</span> ' + agent.email + '</a></li>';
    document.getElementById('agent-contact').innerHTML = contactHtml;

    card.classList.remove('hidden');

    // Keep card aligned with form on desktop
    if (window.innerWidth > 1080) {
      var formWrap = document.querySelector('.container');
      function positionCard() {
        if (window.innerWidth <= 1080) { card.style.top = ''; return; }
        var rect = formWrap.getBoundingClientRect();
        card.style.top = Math.max(rect.top - 1, 20) + 'px';
      }
      positionCard();
      window.addEventListener('scroll', positionCard, { passive: true });
      window.addEventListener('resize', positionCard);
    }
  }

  // ═══════════════════════════════════════════════
  // AFTER-HOURS HELP BUTTON
  // ═══════════════════════════════════════════════
  function initAfterHoursHelp() {
    var el = document.getElementById('intake-help-float');
    if (!el) return;

    function update() {
      if (isAfterHours()) {
        el.removeAttribute('href');
        el.style.cursor = 'pointer';
        el.onclick = function(e) {
          e.preventDefault();
          var bubble = document.querySelector('.twa-cb-bubble');
          if (bubble) bubble.click();
        };
        el.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> After hours? Chat with us';
      } else {
        el.href = 'tel:+15024135335';
        el.onclick = null;
        el.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg> Need help? Call us';
      }
    }

    update();
    setInterval(update, 60000); // re-check every minute
  }

  // ═══════════════════════════════════════════════
  // INITIALIZE
  // ═══════════════════════════════════════════════
  // Runs when app.js runs (it is deferred, so the DOM is parsed), not at
  // DOMContentLoaded: DCL also waits for every other deferred or module script
  // (Cloudflare's edge-injected beacon, formerly Turnstile on every page), and a slow
  // one held the menu, forms, sticky bar and chat hostage (PERF-02).
  function init() {
    initABTests();
    initNav();
    initFAQ();
    initCopyLink();
    initInlineForms();
    initFormStartTracking();
    initStickyMobileCTA();
    initExitIntent();
    initClickTracking();
    initContactForm();
    initAnalytics();
    initCarrierStrip();
    initEngagementTracking();
    initChatWidget();
    initAgentCard();
    initAfterHoursHelp();
    initConversionBaseline();
    initMetricsOverlay();
    initFooterAccordion();
    initTestimonialCarousel('[data-testimonials]', {});
    // Auto-init carousels with mode attribute
    $$('[data-testimonial-mode]').forEach(function(el) {
      initTestimonialCarousel('[data-testimonial-mode="' + el.getAttribute('data-testimonial-mode') + '"]', {
        mode: el.getAttribute('data-testimonial-mode'),
        filter: el.getAttribute('data-testimonial-filter') || null,
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

})();
