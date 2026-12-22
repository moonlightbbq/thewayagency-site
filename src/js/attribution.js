/**
 * TWA attribution module — shared between app.js (the build prepends this file
 * into the built app.js, so every page that loads app.js gets window.TWA for
 * free, in guaranteed order) and /intake/, which loads it standalone from a
 * <head> script tag WITHOUT defer (intake's giant inline script runs at parse
 * time and needs TWA to exist already).
 *
 * Owns: first/last-touch cookies (twa_ft / twa_lt), the latest external
 * referral cookie (twa_rl, CONV-05), visitor id (twa_vid),
 * ad-platform cookie ids (_fbp/_fbc/_ga), the A/B assignment hash, sha256,
 * enhanced-conversion pushes, and the site's one phone rule (formatPhone /
 * isValidPhone: this is the one script both /intake/ and app.js pages load). Functions are moved verbatim from app.js — keep
 * behavior identical; app.js keeps thin wrappers for its internal call sites.
 */
(function () {
  'use strict';
  if (window.TWA) return; // idempotent — double inclusion is harmless

  var DEBUG = /[?&]twa_debug/.test(window.location.search);
  function _log(event, params) {
    if (DEBUG) console.log('%c[TWA:attr] ' + event, 'color:#0891b2;font-weight:bold', params || '');
  }

  // ─── Cookie helpers ───────────────────────────
  // Secure on https (the live site is https-only behind HSTS); a plain-http
  // local build would otherwise drop the cookie.
  function setCookie(name, value, days) {
    document.cookie = name + '=' + encodeURIComponent(JSON.stringify(value)) + ';path=/;max-age=' + (days * 86400) + ';SameSite=Lax'
      + (window.location.protocol === 'https:' ? ';Secure' : '');
  }
  function getCookie(name) {
    var match = document.cookie.match(new RegExp(name + '=([^;]+)'));
    if (!match) return null;
    try { return JSON.parse(decodeURIComponent(match[1])); } catch (e) { return null; }
  }

  // ─── Visitor id ───────────────────────────────
  function getVisitorId() {
    var id;
    try { id = localStorage.getItem('twa_vid'); } catch (e) {}
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem('twa_vid', id); } catch (e) {}
    }
    return id;
  }

  // ─── GA4 session (lead-measurement 3.3.7) ─────
  // SAGE sends generate_lead from the server, and GA4 files it under the
  // visitor's session only when it carries that session's id and number. They
  // live in the _ga_<stream> cookie. Its layout is observed, not documented, so
  // this reads the two known formats and on ANY surprise reports no session: a
  // lead is never held back, and nothing here throws.
  //   GS2.1.s1727800000$o3$g1$t1727800100$j0$l0$h0   s = session id, o = session number, t = last activity
  //   GS1.1.1727800000.3.1.1727800100.0.0.0          id . number . engaged . last activity
  function parseGaSession(v) {
    v = String(v == null ? '' : v);
    var m = /^GS2\.\d+\.(.+)$/.exec(v);
    if (m) {
      var f = {};
      m[1].split('\x24').forEach(function (p) { if (p) f[p.charAt(0)] = p.slice(1); });
      if (!/^\d{1,20}$/.test(f.s || '')) return null;
      return { sid: f.s, sn: /^\d{1,6}$/.test(f.o || '') ? f.o : '', t: /^\d{1,20}$/.test(f.t || '') ? Number(f.t) : 0 };
    }
    m = /^GS1\.\d+\.(\d{1,20})\.(\d{1,6})\.\d+\.(\d{1,20})/.exec(v);
    return m ? { sid: m[1], sn: m[2], t: Number(m[3]) } : null;
  }
  // (The separator is written \x24: tests inline this file with String.replace, where a dollar sign followed by a quote means something else.)
  // The live stream's cookie when the build names it (window.TWA_GA4_COOKIE_SUFFIX,
  // set on previews so the QA stream is read), else the most recently active _ga_*.
  function getGaSession() {
    var none = { sid: '', sn: '' };
    try {
      var suffix = window.TWA_GA4_COOKIE_SUFFIX;
      var want = typeof suffix === 'string' && /^[A-Za-z0-9]{1,30}$/.test(suffix) ? '_ga_' + suffix : '';
      var best = null;
      String(document.cookie || '').split(';').forEach(function (c) {
        try {
          c = c.replace(/^\s+/, '');
          var i = c.indexOf('=');
          if (i < 0) return;
          var name = c.slice(0, i);
          if (name.indexOf('_ga_') !== 0 || (want && name !== want)) return;
          var p = parseGaSession(decodeURIComponent(c.slice(i + 1)));
          if (p && (!best || p.t > best.t)) best = p;
        } catch (e) { /* one bad cookie never hides the others */ }
      });
      return best ? { sid: best.sid, sn: best.sn } : none;
    } catch (e) { return none; }
  }

  // ─── Ad-platform cookie ids ───────────────────
  function getTrackingIds() {
    function getCookieVal(name) {
      var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      // A malformed value (a stray %) reads as absent: it must never stop a form.
      try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; }
    }
    var session = getGaSession();
    return {
      fbp: getCookieVal('_fbp'),
      fbc: getCookieVal('_fbc') || (function () {
        var fbclid = new URLSearchParams(window.location.search).get('fbclid');
        return fbclid ? 'fb.1.' + Date.now() + '.' + fbclid : '';
      })(),
      ga_client_id: (getCookieVal('_ga') || '').replace(/^GA\d+\.\d+\./, ''),
      ga_session_id: session.sid,
      ga_session_number: session.sn,
    };
  }

  // ─── External referral (CONV-05) ──────────────
  // AI assistants by referrer domain. This is SAGE's AI_HOSTS map
  // (sage-server src/services/attribution.js), copied exactly: SAGE files a
  // lead as ai_assistant from the same list. Change the two together.
  var AI_HOSTS = {
    'chatgpt.com': 'chatgpt',
    'chat.openai.com': 'chatgpt',
    'perplexity.ai': 'perplexity',
    'claude.ai': 'claude',
    'gemini.google.com': 'gemini',
    'copilot.microsoft.com': 'copilot',
    'chat.deepseek.com': 'deepseek',
    'grok.com': 'grok',
  };
  var REFERRAL_COOKIE = 'twa_rl';
  var REFERRAL_DAYS = 30; // the twa_lt lifetime: this is a last touch

  function onDomain(host, domain) {
    return host === domain || host.slice(-(domain.length + 1)) === '.' + domain;
  }
  // Lower-case host of a URL or a host-like value, without 'www.'; '' if none.
  function hostOf(value) {
    var v = String(value || '').trim().toLowerCase();
    if (!v) return '';
    try {
      return new URL(v.indexOf('://') !== -1 ? v : 'https://' + v).hostname.replace(/^www\./, '').replace(/\.$/, '');
    } catch (e) { return ''; }
  }
  // The AI assistant a DOMAIN names ('chatgpt.com', a referrer URL on www.perplexity.ai),
  // else ''. A bare name ('perplexity', 'copilot') is never enough: as a
  // utm_source it may be any campaign's label (same rule as SAGE's aiHostOf).
  function aiSourceOfDomain(value) {
    var v = String(value || '').trim().toLowerCase();
    if (v.indexOf('.') === -1) return '';
    var host = hostOf(v);
    if (!host) return '';
    for (var domain in AI_HOSTS) {
      if (Object.prototype.hasOwnProperty.call(AI_HOSTS, domain) && onDomain(host, domain)) return AI_HOSTS[domain];
    }
    return '';
  }
  // Our own pages (any host on the agency's domain, a Pages preview, or the
  // host serving this page) are navigation, not an acquisition source.
  function isInternalHost(host) {
    var self = String(window.location.hostname || '').toLowerCase().replace(/^www\./, '');
    return host === self || onDomain(host, 'thewayagency.com') || onDomain(host, 'thewayagency-site.pages.dev');
  }

  // Writes twa_rl when this landing came from another site (ref_host) or a
  // domain-style utm_source names an AI assistant (ai_source). A landing with
  // neither (direct, internal navigation, a stripped referrer) leaves the
  // stored referral alone, so clicking through to /intake/ never overwrites
  // it. Only the host is kept: the site's Referrer-Policy sends other sites
  // an origin at most, and no prospect data ever goes in the cookie.
  // Campaign UTMs and click ids stay in twa_ft/twa_lt exactly as before, and
  // SAGE's deriveChannel() ranks them above this referral.
  function captureReferral(params) {
    var refHost = hostOf(document.referrer);
    var external = !!refHost && !isInternalHost(refHost);
    var ai = (external ? aiSourceOfDomain(refHost) : '') || aiSourceOfDomain(params.get('utm_source'));
    if (!external && !ai) return null;
    var rt = {};
    if (external) rt.ref_host = refHost.slice(0, 100);
    if (ai) rt.ai_source = ai;
    setCookie(REFERRAL_COOKIE, rt, REFERRAL_DAYS);
    _log('referral_set', rt);
    return rt;
  }

  // The stored referral as clean strings ({} when none or malformed).
  function getReferral() {
    var c = getCookie(REFERRAL_COOKIE);
    var out = {};
    if (!c || typeof c !== 'object') return out;
    var host = typeof c.ref_host === 'string' ? hostOf(c.ref_host).slice(0, 100) : '';
    var ai = typeof c.ai_source === 'string' && /^[a-z]{1,32}$/.test(c.ai_source) ? c.ai_source : '';
    if (host) out.ref_host = host;
    if (ai) out.ai_source = ai;
    return out;
  }

  // ─── Flyer code (Y-89) ────────────────────────
  // A printed flyer's QR adds ?src=flyer-xx. The site's own buttons also use
  // ?src= (hero, sticky, exit-intent, inline, coverage-review, bday-card), so:
  //   - a flyer code (and a valid ?agent=) counts as a TOUCH and is written to
  //     twa_ft / twa_lt like a UTM (Luke 11/15); a button src never is, so an
  //     in-site click never replaces a visitor's last-touch UTM or click id;
  //   - the flyer code also gets a session cookie (twa_cs), sent as
  //     attribution.campaign_src;
  //   - leadSource() gives the flyer code before any button name, so the lead
  //     SAGE receives is filed under the flyer after any click-through.
  // Only a valid code is kept, checked again on every read. Never written into
  // the page, never sent to an ad platform, never used to route a lead.
  var CAMPAIGN_COOKIE = 'twa_cs';
  var CAMPAIGN_SRC_RE = /^flyer-[a-z0-9]{2,8}$/;
  // A producer's quote-link slug (?agent=), as the team list spells them.
  var AGENT_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  function cleanCampaignSrc(v) { return typeof v === 'string' && CAMPAIGN_SRC_RE.test(v) ? v : ''; }
  function cleanAgent(v) { return typeof v === 'string' && AGENT_RE.test(v) ? v : ''; }

  // No max-age: a session cookie, gone when the browser session ends.
  function setSessionCookie(name, value) {
    document.cookie = name + '=' + encodeURIComponent(JSON.stringify(value)) + ';path=/;SameSite=Lax'
      + (window.location.protocol === 'https:' ? ';Secure' : '');
  }

  // The stored flyer code as a clean string ({} when none or malformed).
  function getCampaign() {
    var c = getCookie(CAMPAIGN_COOKIE);
    var out = {};
    if (!c || typeof c !== 'object') return out;
    var src = cleanCampaignSrc(c.campaign_src);
    if (src) out.campaign_src = src;
    return out;
  }

  // Reads this page's URL: a valid flyer code replaces the stored one (the
  // latest flyer wins); anything else is ignored. Safe to call more than once.
  function captureCampaign(search) {
    var params = new URLSearchParams(search === undefined ? window.location.search : search);
    var src = cleanCampaignSrc(params.get('src'));
    if (src) {
      setSessionCookie(CAMPAIGN_COOKIE, { campaign_src: src });
      _log('campaign_set', { campaign_src: src });
    }
    return getCampaign();
  }

  // The flyer code this visitor came from: this session's, else the last
  // touch's. '' when none. Never the first touch (a flyer weeks ago that a
  // later campaign replaced is not this lead's source).
  function flyerSource() {
    var cs = getCampaign().campaign_src;
    if (cs) return cs;
    var lt = getCookie('twa_lt');
    return lt && typeof lt === 'object' ? cleanCampaignSrc(lt.src) : '';
  }

  // The lead_source a form sends: the flyer code first, then the button or
  // page src the form was opened with (pageSrc), else ''.
  function leadSource(pageSrc) {
    return flyerSource() || (typeof pageSrc === 'string' ? pageSrc : '') || '';
  }

  // The ?agent= this visitor arrived with (last touch, else first), checked
  // again on read. Sent as attribution.agent; a form sends it as the routing
  // `agent` field only when it decides to (intake.html HELD_AGENT_ROUTES).
  function heldAgent() {
    var lt = getCookie('twa_lt') || {};
    var ft = getCookie('twa_ft') || {};
    return cleanAgent(lt.agent) || cleanAgent(ft.agent) || '';
  }

  // ─── Capture attribution from URL ─────────────
  function captureAttribution() {
    var params = new URLSearchParams(window.location.search);
    var utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
    var touchData = {};
    var hasAttribution = false;

    for (var i = 0; i < utmKeys.length; i++) {
      var val = params.get(utmKeys[i]);
      if (val) { touchData[utmKeys[i]] = val; hasAttribution = true; }
    }

    var gclid = params.get('gclid');
    var fbclid = params.get('fbclid');
    if (gclid) { touchData.gclid = gclid; hasAttribution = true; }
    if (fbclid) { touchData.fbclid = fbclid; hasAttribution = true; }

    var src = params.get('src');
    var agent = cleanAgent(params.get('agent'));
    if (src) touchData.src = src;
    if (agent) touchData.agent = agent;
    // Y-89 (Luke 11/15): a flyer code or an agent link is a touch too. A site
    // button's src (hero, sticky, inline...) is not, so in-site navigation never
    // replaces the last touch.
    if (cleanCampaignSrc(src) || agent) hasAttribution = true;

    // The first/last-touch cookies keep this for 365/30 days and ride every
    // SAGE submission: never store identity or a token in them (TRUST-08).
    // Capped at 300 characters: a touch value over 500 is cut by SAGE (CONV-05).
    touchData.landing_page = (window.location.pathname + stripSensitive(window.location.search)).slice(0, 300);
    touchData.date = new Date().toISOString().split('T')[0];

    // First-touch: set once, never overwrite (365-day expiry)
    if (hasAttribution && !getCookie('twa_ft')) {
      setCookie('twa_ft', touchData, 365);
      _log('first_touch_set', touchData);
    }
    // Last-touch: overwrite on every visit with attribution (30-day expiry)
    if (hasAttribution) {
      setCookie('twa_lt', touchData, 30);
      _log('last_touch_set', touchData);
    }
    // Latest external referral: its own cookie, so the touches above resolve
    // exactly as before (CONV-05).
    captureReferral(params);
    // Flyer code: its own session cookie too (Y-89).
    captureCampaign(window.location.search);

    // Session landing page (set once per session via sessionStorage)
    try {
      if (!sessionStorage.getItem('twa_lp')) {
        sessionStorage.setItem('twa_lp', window.location.pathname);
      }
    } catch (e) { /* private browsing */ }

    return touchData;
  }

  // ─── Full attribution for form submission ─────
  // Shape matches sage's attributionSchema (docs/TECHNICAL-REFERENCE.md):
  // flat last-touch-wins fields + the raw first/last touch objects.
  //
  // ref_host / ai_source (CONV-05): the latest external referral (twa_rl), sent
  // where SAGE's deriveChannel() reads it, as the top-level pair and inside
  // last_touch. It is a last touch only, so first_touch is left as stored.
  // Keys are omitted when there is no referral; the flat fields are unchanged.
  function getAttribution() {
    var ft = getCookie('twa_ft') || {};
    var lt = getCookie('twa_lt') || {};
    var rf = getReferral();
    if (rf.ref_host || rf.ai_source) {
      var ltOut = {};
      for (var k in lt) {
        if (Object.prototype.hasOwnProperty.call(lt, k) && k !== 'ref_host' && k !== 'ai_source') ltOut[k] = lt[k];
      }
      if (rf.ref_host) ltOut.ref_host = rf.ref_host;
      if (rf.ai_source) ltOut.ai_source = rf.ai_source;
      lt = ltOut;
    }
    var lp = window.location.pathname;
    try { lp = sessionStorage.getItem('twa_lp') || lp; } catch (e) { /* private browsing */ }
    var out = {
      first_touch: ft,
      last_touch: lt,
      landing_page: lp,
      referrer: document.referrer || 'direct',
      utm_source: lt.utm_source || ft.utm_source || '',
      utm_medium: lt.utm_medium || ft.utm_medium || '',
      utm_campaign: lt.utm_campaign || ft.utm_campaign || '',
      utm_content: lt.utm_content || ft.utm_content || '',
      utm_term: lt.utm_term || ft.utm_term || '',
      gclid: lt.gclid || ft.gclid || '',
      fbclid: lt.fbclid || ft.fbclid || '',
      src: lt.src || ft.src || '',
      agent: lt.agent || ft.agent || '',
    };
    if (rf.ref_host) out.ref_host = rf.ref_host;
    if (rf.ai_source) out.ai_source = rf.ai_source;
    // The session's market, as the head's page context stores it (the first
    // market page, or the page whose quote form was used): SAGE files the
    // lead's market from it.
    out.session_market = sessionMarket();
    var flyer = flyerSource();
    if (flyer) out.campaign_src = flyer;
    var agentHeld = heldAgent();
    out.agent = agentHeld;
    return out;
  }

  // ─── Privacy guard: identity never rides a URL (TRUST-08) ──────────────
  // GA4, Clarity and the Meta Pixel collect the page URL and the referrer.
  // Keep this list identical to the twa-url-scrub list in src/intake.html
  // <head> (tests/pii-url-guard.test.js compares them).
  var SENSITIVE_PARAMS = ['name', 'first_name', 'last_name', 'email', 'phone', 't', 'token'];
  var PREFILL_KEY = 'twa_inline_prefill';
  var PREFILL_MAX_AGE_MS = 30 * 60 * 1000;

  // Drops the sensitive keys and keeps everything else (utm_*, gclid, src...).
  function stripSensitive(search) {
    var p = new URLSearchParams(search || '');
    for (var i = 0; i < SENSITIVE_PARAMS.length; i++) p.delete(SENSITIVE_PARAMS[i]);
    var s = p.toString();
    return s ? '?' + s : '';
  }

  // Inline quote form -> /intake/. Page context goes in the URL; what the
  // visitor typed goes to this tab's sessionStorage only. Never add identity,
  // a SAGE sessionId or utm_* here: attribution already rides the twa_ft and
  // twa_lt cookies and TWA.getAttribution().
  function buildIntakeHandoff(data, pageSearch) {
    var params = new URLSearchParams();
    if (data.product) params.set('product', data.product);
    var line = data.line || data.lineOfBusiness;
    if (line) params.set('line', line);
    if (data.industry) params.set('industry', data.industry);
    if (data.city) params.set('city', data.city);
    if (data.county) params.set('county', data.county);
    if (data.state) params.set('state', data.state);
    // The market of the page the form sits on (lead-measurement 3.3.6): an enum
    // value only, so the wizard's page context can name it. Nothing typed.
    if (data.market !== 'none' && MARKETS.indexOf(data.market) !== -1) params.set('market', data.market);
    var agent = new URLSearchParams(pageSearch || '').get('agent');
    if (agent) params.set('agent', agent);
    params.set('src', data.src || 'inline');
    return {
      url: '/intake/?' + params.toString(),
      prefill: { name: data.name || '', email: data.email || '', phone: data.phone || '' },
    };
  }

  // Writes the hand-off for the next page in this tab. Returns false when
  // storage is blocked: the caller then navigates without a prefill and never
  // falls back to URL parameters.
  function stashPrefill(prefill) {
    try {
      var rec = { v: 1, at: Date.now() };
      for (var k in prefill) {
        if (Object.prototype.hasOwnProperty.call(prefill, k) && prefill[k]) rec[k] = String(prefill[k]).slice(0, 254);
      }
      sessionStorage.setItem(PREFILL_KEY, JSON.stringify(rec));
      return true;
    } catch (e) { return false; }
  }

  // One-shot: returns the stash (or null) and always removes it.
  function takePrefill() {
    var raw = null;
    try { raw = sessionStorage.getItem(PREFILL_KEY); sessionStorage.removeItem(PREFILL_KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      var rec = JSON.parse(raw);
      if (!rec || rec.v !== 1 || typeof rec.at !== 'number' || Date.now() - rec.at > PREFILL_MAX_AGE_MS) return null;
      return rec;
    } catch (e) { return null; }
  }

  // ─── A/B assignment ───────────────────────────
  // Uniform split: hash(visitorId:testName) % variantCount. Weights are NOT
  // supported — a weighted rollout must launch as a NEW test name, because
  // changing the hash→variant mapping mid-test re-buckets returning visitors.
  function hashAssign(visitorId, testName, variantCount) {
    var hash = 0;
    var str = visitorId + ':' + testName;
    for (var i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
    return Math.abs(hash) % variantCount;
  }
  function assignVariant(testName, variantNames) {
    var force = new URLSearchParams(window.location.search).get('force_variant');
    if (force && variantNames.indexOf(force) !== -1) return force;
    return variantNames[hashAssign(getVisitorId(), testName, variantNames.length)];
  }
  function pushExposure(testName, variant) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: 'ab_exposure', test_name: testName, variant: variant, visitor_id: getVisitorId() });
    _log('ab_exposure', { test_name: testName, variant: variant });
  }

  // ─── Lead events (lead-measurement 1.3, 3.3.7) ─
  // Pushed ONLY after SAGE answered ok:true, so a refused or failed submit is
  // never counted. SAGE sends the one generate_lead key event from the server;
  // these are the browser's own, non-key events. Every push carries the full key
  // set (undefined clears the one it does not use), so GTM's persistent data
  // model never carries a stale value into the next event. Only ids and enums:
  // never a name, email, phone, address or free text. Nothing here throws.
  var MARKETS = ['owensboro', 'mt-washington', 'ky-other', 'in', 'tn', 'oh', 'none'];
  var LEAD_EVENTS = ['lead_submit_success', 'service_request_submitted'];
  function sessionMarket() {
    var m = '';
    try { m = sessionStorage.getItem('twa_mkt') || ''; } catch (e) { /* private browsing */ }
    return MARKETS.indexOf(m) !== -1 ? m : 'none';
  }
  // A machine token: lower-case letters, digits, '_', '-' and ',' only.
  function cleanToken(v, max) {
    var s = String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9_,-]/g, '');
    return s.slice(0, max);
  }
  function pushLeadEvent(eventName, p) {
    try {
      if (LEAD_EVENTS.indexOf(eventName) === -1) return false;
      p = p || {};
      var id = /^[A-Za-z0-9-]{1,64}$/.test(String(p.lead_id || '')) ? String(p.lead_id) : '';
      if (id) {
        var k = 'twa_lead_evt:' + eventName + ':' + id;
        try {
          if (sessionStorage.getItem(k)) return false;
          sessionStorage.setItem(k, '1');
        } catch (e) { /* storage blocked: cannot dedupe, push anyway */ }
      }
      var market = MARKETS.indexOf(p.market) !== -1 ? p.market : sessionMarket();
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: eventName,
        lead_id: id,
        form_type: cleanToken(p.form_type, 30),
        line_of_business: cleanToken(p.line_of_business, 20) || 'unknown',
        products: cleanToken(p.products, 100),
        market: market,
        error_code: undefined,
      });
      return true;
    } catch (e) { return false; }
  }
  function pushLeadError(formType, code) {
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'lead_submit_error',
        form_type: cleanToken(formType, 30),
        error_code: cleanToken(code, 40),
        lead_id: undefined, line_of_business: undefined, products: undefined, market: undefined,
      });
    } catch (e) { /* analytics never blocks a form */ }
  }

  // ─── Phone numbers: one rule for every site form ───
  // US numbers only (NANP). A leading 1 is the country code, never part of the
  // area code, and no area code or exchange starts with 0 or 1. The old masks
  // kept the first 10 digits, so "1 270 555 0142" (typed, pasted, or autofilled
  // as +1) became "(127) 055-5014": a wrong number that still passed
  // validation (leads W2, 2026-12-11). Now an 11-digit entry that starts with 1
  // loses the 1, and any other entry longer than 10 digits keeps every digit,
  // so validation refuses it instead of a digit being dropped.
  // The token pages (portal.html, partner.html) load no same-origin script, so
  // each carries a copy of this block, as does the /intake/ resilience stub
  // (for when this script did not load); tests/phone-format.test.js keeps the
  // copies identical.
  /* phone-rule:start */
  function nanpDigits(value) {
    var d = String(value == null ? '' : value).replace(/\D/g, '');
    return d.length === 11 && d.charAt(0) === '1' ? d.slice(1) : d;
  }
  function formatPhone(value) {
    var d = nanpDigits(value);
    if (d.length > 10) return d;
    var cc = '';
    if (d.length > 1 && d.charAt(0) === '1') { cc = '1 '; d = d.slice(1); }
    if (d.length <= 3) return cc + d;
    if (d.length <= 6) return cc + '(' + d.slice(0, 3) + ') ' + d.slice(3);
    return cc + '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
  }
  function isValidPhone(value) {
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(nanpDigits(value));
  }
  /* phone-rule:end */

  // ─── SHA-256 hash helper (for PII) ────────────
  async function sha256(str) {
    if (!str || !window.crypto || !window.crypto.subtle) return '';
    var data = new TextEncoder().encode(str.toLowerCase().trim());
    var hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  // ─── Enhanced conversions (hashed PII) ────────
  // dataLayer only. No Meta advanced matching of any kind (TRUST-12): Meta's
  // Business Tools Terms bar unhashed contact data, and these forms can carry
  // health and Medicare interest.
  async function pushEnhancedConversion(data) {
    if (!data.email && !data.phone) return;
    var hashed = await Promise.all([
      sha256(data.email || ''),
      sha256((data.phone || '').replace(/\D/g, '')),
      sha256(data.firstName || ''),
      sha256(data.lastName || ''),
    ]);
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'enhanced_conversion',
      enhanced_conversion_data: {
        email: hashed[0],
        phone_number: hashed[1],
        first_name: hashed[2],
        last_name: hashed[3],
        address: {
          postal_code: (data.zip || '').trim(),
          region: (data.state || '').trim(),
          country: 'US',
        },
      },
    });
    _log('enhanced_conversion', { email: '***', phone: '***' });
  }

  window.TWA = {
    setCookie: setCookie,
    getCookie: getCookie,
    getVisitorId: getVisitorId,
    getTrackingIds: getTrackingIds,
    captureAttribution: captureAttribution,
    getAttribution: getAttribution,
    getReferral: getReferral,
    getCampaign: getCampaign,
    captureCampaign: captureCampaign,
    flyerSource: flyerSource,
    leadSource: leadSource,
    heldAgent: heldAgent,
    aiSourceOfDomain: aiSourceOfDomain,
    AI_HOSTS: Object.freeze(Object.assign({}, AI_HOSTS)),
    hashAssign: hashAssign,
    assignVariant: assignVariant,
    pushExposure: pushExposure,
    parseGaSession: parseGaSession,
    pushLeadEvent: pushLeadEvent,
    pushLeadError: pushLeadError,
    sha256: sha256,
    pushEnhancedConversion: pushEnhancedConversion,
    SENSITIVE_PARAMS: SENSITIVE_PARAMS.slice(),
    stripSensitive: stripSensitive,
    buildIntakeHandoff: buildIntakeHandoff,
    stashPrefill: stashPrefill,
    takePrefill: takePrefill,
    nanpDigits: nanpDigits,
    formatPhone: formatPhone,
    isValidPhone: isValidPhone,
  };
})();
