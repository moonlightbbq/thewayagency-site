/**
 * Cloudflare Turnstile on demand (SEO-04, site review 2026-12).
 *
 * Rendering a Turnstile widget downloads Cloudflare's challenge, about 1.8 MB,
 * and the widget pages (/contact, /intake/, the giveaway pages and the careers
 * application) used to render it at page entry. A visitor who only reads the
 * page, or taps Call or Text, paid for it anyway. This module loads api.js the
 * first time the visitor uses the form instead: focus moving into it, a tap or
 * click in it, a key press or input (browser autofill fires input). Each page
 * still renders its own widget, and every submit still waits for a token: a
 * submit that comes before the script calls load() itself and waits for it.
 *
 * window.TWA_TURNSTILE:
 *   load()                         Promise<boolean>: api.js is loaded (window.turnstile
 *                                  exists). One request per page; a failed or blocked
 *                                  load resolves false and the next call tries again.
 *   loadOnFirstUse(roots, onReady) on the first use of any element in roots (an element
 *                                  or an array), load(), then onReady() once loaded.
 *
 * The script tag is the same one src/js/app.js adds for the chat check, so the two
 * share it whichever asks first. Pages load this file with defer and call it from
 * DOMContentLoaded or later (deferred scripts run before DOMContentLoaded fires).
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.TWA_TURNSTILE) return;

  var SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  var TAG = 'script[src^="https://challenges.cloudflare.com/turnstile/"]';
  var WAIT_MS = 10000;
  var pending = null;

  function load() {
    if (window.turnstile) return Promise.resolve(true);
    if (pending) return pending;
    pending = new Promise(function (resolve) {
      var settled = false;
      var s = document.querySelector(TAG);
      function settle(ok) {
        if (settled) return;
        settled = true;
        if (!ok) {
          pending = null; // the next load() asks again
          if (s && s.getAttribute('data-twa-failed') === '1' && s.parentNode) s.parentNode.removeChild(s);
        }
        resolve(ok);
      }
      if (!s) {
        s = document.createElement('script');
        s.src = SRC;
        s.async = true;
        (document.head || document.documentElement).appendChild(s);
      }
      s.addEventListener('load', function () { settle(!!window.turnstile); });
      s.addEventListener('error', function () { s.setAttribute('data-twa-failed', '1'); settle(false); });
      // Backstop: a tag another script added may have loaded before these listeners.
      var waited = 0;
      (function poll() {
        if (settled) return;
        if (window.turnstile) { settle(true); return; }
        if (waited >= WAIT_MS) { settle(false); return; }
        waited += 100;
        setTimeout(poll, 100);
      })();
    });
    return pending;
  }

  var USE_EVENTS = ['focusin', 'pointerdown', 'keydown', 'input'];

  function loadOnFirstUse(roots, onReady) {
    var list = (Array.isArray(roots) ? roots : [roots]).filter(Boolean);
    var fired = false;
    function off() {
      list.forEach(function (root) {
        USE_EVENTS.forEach(function (ev) { root.removeEventListener(ev, go, true); });
      });
    }
    function go() {
      if (fired) return;
      fired = true;
      off();
      load().then(function (ok) { if (ok && typeof onReady === 'function') onReady(); });
    }
    list.forEach(function (root) {
      USE_EVENTS.forEach(function (ev) { root.addEventListener(ev, go, true); });
    });
    return go;
  }

  window.TWA_TURNSTILE = { load: load, loadOnFirstUse: loadOnFirstUse };
})();
