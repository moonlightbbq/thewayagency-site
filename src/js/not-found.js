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

  // Words that say something only next to another word: "/privacy-policy" is
  // about privacy, not about every page that mentions a policy, and "/apply" on
  // its own could be a quote or a job. They count only on a page that another
  // word of the missing path already matched.
  var WEAK = {};
  'policy plan apply cover coverage'.split(' ').forEach(function (w) { WEAK[w] = 1; });

  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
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

  function decode(pathname) {
    var p = String(pathname || '');
    try { p = decodeURIComponent(p); } catch (e) { /* keep it encoded */ }
    return p;
  }

  function pathWords(pathname) {
    return words(decode(pathname).replace(/\.(html?|php|aspx?)$/i, ''));
  }

  // The page a path names in any letter case, with an old file extension or a
  // trailing slash: "/Personal/Auto" names /personal/auto, "/about/team.php"
  // names /about/team.
  function bare(p) {
    p = String(p).replace(/\.(html?|php|aspx?)$/i, '');
    return (p.length > 1 ? p.replace(/\/+$/, '') : p).toLowerCase();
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
    return decode(pathname).toLowerCase().split('/').filter(Boolean);
  }

  /**
   * Best matches for a missing path, strongest first.
   *
   * A page whose URL is the missing path in another letter case or with an
   * old file extension comes first: page URLs are case-sensitive, so
   * "/Personal/Auto" from a typed or pasted link 404s although /personal/auto
   * exists (live check 12/09: 404, while a trailing slash gets a 308). Only the
   * exact path that failed is never offered.
   *
   * Otherwise a word scores once per page: 3 when it is in the page's own slug
   * (last part of its URL) or aliases (other names for the page, like
   * "homeowners") or is a one-letter typo of a slug word (5+ letters), 2 in its
   * title or keywords, 1 in its section folder. A keyword of several
   * words ("washington county") counts only when the path has all of them; an
   * alias too. A
   * page needs one of those slug, typo, title or keyword hits, and MIN_SCORE in
   * all. WEAK words count only on a page another word already matched.
   *
   * When the missing path has a section ("/personal/autoo"), pages in that
   * section are scored on the words after it and get +2; the section word
   * alone counts only 1 elsewhere, and the section's hub (/personal/) is
   * offered as a fallback. A coverage, city or contact page gets +1 when the
   * missing path is not a blog URL. Ties go to the page matching more words,
   * then the shorter URL.
   *
   * Owensboro and Mt. Washington lead every local example: a page about one of
   * them (place "priority" in the JSON) needs one point less to be offered, and
   * the local pages that match are reordered among their own slots so no page
   * about another city (place "other") ranks ahead of a matching priority page.
   * A coverage or hub page is never pushed down by a local post.
   */
  function rank(pathname, list, max) {
    var want = pathWords(pathname);
    if (!want.length || !Array.isArray(list)) return [];
    var here = decode(pathname);
    var hereBare = bare(here);
    var segs = segments(pathname);
    var section = segs.length > 1 ? segs[0] : null;
    var sectionWords = section ? words(section) : [];
    var leafWords = section ? pathWords('/' + segs.slice(1).join('/')) : want;
    var blogRequest = segs[0] === 'blog';
    var front = [], scored = [];
    list.forEach(function (s) {
      if (!s || !safePath(s.url) || typeof s.title !== 'string' || !s.title) return;
      if (s.url === here) return;
      if (bare(s.url) === hereBare) { front.push({ url: s.url, title: s.title }); return; }
      var parts = s.url.toLowerCase().split('/').filter(Boolean);
      var inSection = !!section && parts[0] === section;
      var pool = inSection ? leafWords : want;
      var slug = words(parts.length ? parts[parts.length - 1] : '');
      var folder = words(parts.slice(0, -1).join(' '));
      var title = words(s.title);
      var phraseHit = function (field) {
        var phrases = (Array.isArray(field) ? field : []).map(words).filter(function (ph) { return ph.length; });
        return function (w) {
          return phrases.some(function (ph) {
            return ph.indexOf(w) !== -1 && ph.every(function (x) { return pool.indexOf(x) !== -1; });
          });
        };
      };
      var keyHit = phraseHit(s.keywords), aliasHit = phraseHit(s.aliases);
      var score = 0, hits = 0, strong = false, anchored = false;
      var weak = { score: 0, hits: 0, strong: false };
      pool.forEach(function (w) {
        var add = 0, isStrong = false;
        if (slug.indexOf(w) !== -1 || aliasHit(w)) add = 3;
        else if (w.length >= 5 && slug.some(function (x) { return x.length >= 4 && oneEditApart(w, x); })) add = 3;
        else if (title.indexOf(w) !== -1 || keyHit(w)) add = 2;
        if (add && sectionWords.indexOf(w) !== -1 && leafWords.indexOf(w) === -1) add = 1;
        else if (add) isStrong = true;
        else if (folder.indexOf(w) !== -1) add = 1;
        if (!add) return;
        if (WEAK[w]) { weak.score += add; weak.hits++; weak.strong = weak.strong || isStrong; return; }
        score += add; hits++; anchored = true; strong = strong || isStrong;
      });
      if (anchored) { score += weak.score; hits += weak.hits; strong = strong || weak.strong; }
      if (inSection && parts.length === 1) { strong = true; score = Math.max(score, MIN_SCORE); }
      if (!strong) return;
      if (inSection && parts.length > 1) score += 2;
      if (!blogRequest && parts[0] !== 'blog') score += 1;
      // A priority place needs one point less to be offered; the order still follows the score.
      if (score + (s.place === 'priority' ? 1 : 0) < MIN_SCORE) return;
      scored.push({ url: s.url, title: s.title, score: score, hits: hits, place: s.place });
    });
    scored.sort(function (a, b) {
      return (b.score - a.score) || (b.hits - a.hits) || (a.url.length - b.url.length) || (a.url < b.url ? -1 : 1);
    });
    // Local pages keep their slots; within them, the priority places go first.
    var slots = [], local = [];
    scored.forEach(function (m, i) { if (m.place === 'priority' || m.place === 'other') { slots.push(i); local.push(m); } });
    var ordered = local.filter(function (m) { return m.place === 'priority'; })
      .concat(local.filter(function (m) { return m.place !== 'priority'; }));
    slots.forEach(function (at, k) { scored[at] = ordered[k]; });
    var seen = {};
    return front.concat(scored).filter(function (m) {
      if (seen[m.url]) return false;
      seen[m.url] = 1;
      return true;
    }).slice(0, max || 3).map(function (s) { return { url: s.url, title: s.title }; });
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

  var api = { words: words, pathWords: pathWords, bare: bare, segments: segments, oneEditApart: oneEditApart, safePath: safePath, rank: rank, init: init, MIN_SCORE: MIN_SCORE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root && root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { init(root); });
    else init(root);
  }
})(typeof window !== 'undefined' ? window : this);
