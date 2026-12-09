/**
 * 404 page: "Did you mean" (UX-13).
 *
 * The build writes /404-suggestions.json (scripts/generate-404-data.js): every
 * product, city hub, industry, blog post and section hub with its URL, title
 * and keywords. Here the missing path is split into words and matched against
 * that list, so an old blog link, a typo or a guessed URL ("/personal/autoo",
 * "/blog/car-accident") offers the page the visitor most likely wanted.
 *
 * Nothing is shown unless a match is strong enough: the fixed links on the page
 * already cover the common routes, and a weak guess is worse than none.
 * Links are built as DOM nodes; only same-site paths from the JSON are used.
 */
(function (root) {
  'use strict';

  // Words too common on this site to say anything about which page was meant.
  var STOP = {};
  ('a an and are as at be by can do does for from get guide how in insurance is it ' +
   'ky kentucky my need of on or our page the to us vs what when where who why will with you your ' +
   'www html htm php asp aspx index default amp').split(' ').forEach(function (w) { STOP[w] = 1; });

  function stem(w) {
    return (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) ? w.slice(0, -1) : w;
  }

  // Words of a URL path or a title: lower case, split on anything that is not a
  // letter or digit, numbers and stop words dropped, a plural "s" trimmed.
  function words(text) {
    var out = [];
    String(text || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) {
      if (w.length < 2 || /^\d+$/.test(w) || STOP[w]) return;
      w = stem(w);
      if (out.indexOf(w) === -1) out.push(w);
    });
    return out;
  }

  function pathWords(pathname) {
    var p = String(pathname || '');
    try { p = decodeURIComponent(p); } catch (e) { /* keep it encoded */ }
    return words(p.replace(/\.(html?|php|aspx?)$/i, ''));
  }

  // True when a and b differ by one letter added, dropped or changed.
  function oneEditApart(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a.charAt(i) === b.charAt(j)) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  // A same-site page path, nothing else (no "//host", no scheme, no query).
  function safePath(url) {
    return typeof url === 'string' && /^\/(?!\/)[a-z0-9\/_-]*$/i.test(url);
  }

  var MIN_SCORE = 3;

  function segments(pathname) {
    var p = String(pathname || '');
    try { p = decodeURIComponent(p); } catch (e) { /* keep it encoded */ }
    return p.toLowerCase().split('/').filter(Boolean);
  }

  /**
   * Best matches for a missing path, strongest first.
   *
   * A word scores once per page: 3 when it is in the page's own slug (last part
   * of its URL) or is a one-letter typo of a slug word (5+ letters), 2 in its
   * title or keywords, 1 in its section folder. A page needs one of those
   * slug, typo, title or keyword hits, and MIN_SCORE in all.
   *
   * When the missing path has a section ("/personal/autoo"), pages in that
   * section are scored on the words after it and get +2; the section word
   * alone counts only 1 elsewhere, and the section's hub (/personal/) is
   * offered as a fallback. A coverage, city or contact page gets +1 when the
   * missing path is not a blog URL. Ties go to the page matching more words,
   * then the shorter URL.
   */
  function rank(pathname, list, max) {
    var want = pathWords(pathname);
    if (!want.length || !Array.isArray(list)) return [];
    var segs = segments(pathname);
    var section = segs.length > 1 ? segs[0] : null;
    var sectionWords = section ? words(section) : [];
    var leafWords = section ? pathWords('/' + segs.slice(1).join('/')) : want;
    var blogRequest = segs[0] === 'blog';
    var here = '/' + segs.join('/');
    var scored = [];
    list.forEach(function (s) {
      if (!s || !safePath(s.url) || typeof s.title !== 'string' || !s.title) return;
      var parts = s.url.toLowerCase().split('/').filter(Boolean);
      if ('/' + parts.join('/') === here) return;
      var inSection = !!section && parts[0] === section;
      var slug = words(parts.length ? parts[parts.length - 1] : '');
      var folder = words(parts.slice(0, -1).join(' '));
      var title = words(s.title);
      var keys = words((s.keywords || []).join(' '));
      var score = 0, hits = 0, strong = false;
      (inSection ? leafWords : want).forEach(function (w) {
        var add = 0;
        if (slug.indexOf(w) !== -1) add = 3;
        else if (w.length >= 5 && slug.some(function (x) { return x.length >= 4 && oneEditApart(w, x); })) add = 3;
        else if (title.indexOf(w) !== -1 || keys.indexOf(w) !== -1) add = 2;
        if (add && sectionWords.indexOf(w) !== -1 && leafWords.indexOf(w) === -1) add = 1;
        else if (add) strong = true;
        else if (folder.indexOf(w) !== -1) add = 1;
        if (add) { score += add; hits++; }
      });
      if (inSection && parts.length === 1) { strong = true; score = Math.max(score, MIN_SCORE); }
      if (!strong) return;
      if (inSection && parts.length > 1) score += 2;
      if (!blogRequest && parts[0] !== 'blog') score += 1;
      if (score < MIN_SCORE) return;
      scored.push({ url: s.url, title: s.title, score: score, hits: hits });
    });
    scored.sort(function (a, b) {
      return (b.score - a.score) || (b.hits - a.hits) || (a.url.length - b.url.length) || (a.url < b.url ? -1 : 1);
    });
    return scored.slice(0, max || 3).map(function (s) { return { url: s.url, title: s.title }; });
  }

  function show(doc, box, matches) {
    var listEl = box.querySelector('ul');
    if (!listEl || !matches.length) return;
    matches.forEach(function (m) {
      var li = doc.createElement('li');
      var a = doc.createElement('a');
      a.href = m.url;
      a.textContent = m.title;
      li.appendChild(a);
      listEl.appendChild(li);
    });
    box.hidden = false;
  }

  function init(win) {
    var doc = win.document;
    var box = doc.getElementById('nf-suggest');
    if (!box || typeof win.fetch !== 'function') return Promise.resolve([]);
    return win.fetch('/404-suggestions.json', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) {
        var matches = rank(win.location.pathname, list, 3);
        show(doc, box, matches);
        return matches;
      })
      .catch(function () { return []; });
  }

  var api = { words: words, pathWords: pathWords, segments: segments, oneEditApart: oneEditApart, safePath: safePath, rank: rank, init: init, MIN_SCORE: MIN_SCORE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root && root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { init(root); });
    else init(root);
  }
})(typeof window !== 'undefined' ? window : this);
