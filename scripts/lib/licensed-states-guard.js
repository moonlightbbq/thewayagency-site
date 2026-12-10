'use strict';
/**
 * The licensed-states guard (Y-74 PR-B; Y4 and Y0 review 2026-11-14): every
 * list of US states a built page prints agrees with data/entity.json
 * licensed_states, in BOTH directions:
 *
 *   1. a list that names a state the agency is not licensed in fails
 *      ("Kentucky, Indiana, Ohio, and Tennessee" after OH leaves entity.json);
 *   2. a list made only of licensed states that leaves one of them out fails
 *      ("KY, IN & TN" while OH is licensed: the owner's 11/14 complaint, "OH
 *      hasnt been added to all of the locations where our states are listed");
 *   3. a list of exactly the licensed states in another order than
 *      licensed_states fails ("KY, IN, TN & OH": the owner's order, 11/14, is
 *      KY, IN, OH, TN).
 *
 * And the JSON-LD areaServed of the Accident and Health pages (health/*, and
 * life/disability) names exactly data/entity.json health_licensed_states, never a
 * licensed state without that line (Y0 ruling 11/14: the Ohio agency licence has
 * no Accident and Health line); every other areaServed names licensed states only.
 *
 * A list is two or more state names, or two or more state abbreviations, joined
 * by commas, "and", "&" / "&amp;" or "/", anywhere in the file: text, FAQ
 * answers, JSON-LD and JSON-fed content. A single state is never a list.
 *
 * And every COUNT of states the agency's copy prints ("3 States Licensed",
 * "all four states", "Four States.") equals the number of licensed states
 * (DES-02, BEN-03, 12/08 review). The list check alone never saw a count: the
 * About stat band said "3 States Licensed" for weeks while entity.json listed
 * four, because a numeral next to the word "States" is not a list of state
 * names. Counts are read from the page's visible text (tags, comments, styles
 * and non-JSON-LD scripts removed), so a figure and its label in separate
 * elements still read as "3 States Licensed". On a non-blog page every count
 * must match; in blog text (posts, the listing and the feed) only a count in a
 * licensing or service sentence is checked, so "required in all 50 states"
 * stays a fact about the law. A count that is right for another reason passes
 * only through an explicit COUNT_ALLOW rule (file, count, reason).
 *
 * A list that is right for another reason (a person's own licences, geography,
 * a law that names other states, frozen or published blog text) passes only
 * through an explicit ALLOW rule naming the file, the exact states and why.
 * There is no blanket skip. scripts/build.js runs this over every built text
 * file next to the agency email guard; tests/licensed-states-guard.test.js
 * covers both directions.
 */
const fs = require('fs');
const path = require('path');
const { LEGACY_BLOG_PAGES } = require('./legacy-blog-pages');
const { ACCIDENT_HEALTH_PRODUCTS } = require('./licensed-states');

const US_STATES = Object.freeze({
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
  NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
  OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia',
  WI: 'Wisconsin', WY: 'Wyoming',
});
const BY_NAME = Object.fromEntries(Object.entries(US_STATES).map(([c, n]) => [n.toLowerCase(), c]));
const NAME_ALT = Object.values(US_STATES).sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, '\\s+')).join('|');
const ABBR_ALT = Object.keys(US_STATES).join('|');
const SEP = '(?:\\s*,\\s*(?:and\\s+|&amp;\\s+|&\\s+)?|\\s+and\\s+|\\s*&amp;\\s*|\\s*&\\s*|\\s*\\/\\s*)';
const NAME_LIST = new RegExp(`\\b(?:${NAME_ALT})\\b(?:${SEP}\\b(?:${NAME_ALT})\\b)+`, 'g');
// Abbreviations only in upper case: "in", "or", "me" stay words.
const ABBR_LIST = new RegExp(`\\b(?:${ABBR_ALT})\\b(?:${SEP}\\b(?:${ABBR_ALT})\\b)+`, 'g');
const SEP_RE = new RegExp(SEP);

/** Every state list in `text`: [{ codes: ['IN','KY'], order: ['KY','IN'], text }], codes sorted and unique, order as written. */
function findStateLists(text) {
  const out = [];
  for (const [re, kind] of [[NAME_LIST, 'name'], [ABBR_LIST, 'abbr']]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const codes = m[0].split(SEP_RE).map((t) => (kind === 'name' ? BY_NAME[t.replace(/\s+/g, ' ').trim().toLowerCase()] : t.trim()));
      out.push({ codes: [...new Set(codes)].sort(), order: [...new Set(codes)], text: m[0].replace(/\s+/g, ' ') });
    }
  }
  return out;
}

// The frozen hand-made pages as built. blog/index.html is the GENERATED listing
// (generate-blog.js overwrites the hand page), so it has its own rule below.
const FROZEN_BLOG = Object.freeze(Object.keys(LEGACY_BLOG_PAGES).filter((n) => n !== 'index.html').map((n) => `blog/${n}`));
const PUBLISHED_POST_REASON = 'published blog post text (dated, reviewed content); its state wording is updated in the Y-84 live clean-up batches, each on the owner\'s OK';

/**
 * The explicit exceptions: { file, codes ('IN,KY' sorted), reason }. A rule
 * allows that exact list in that exact file, nothing else.
 */
const ALLOW = Object.freeze([
  { file: 'blog/earthquake-insurance.html', codes: 'KY,TN', reason: 'frozen hand-made blog page (byte-pinned): its own text' },
  { file: 'about/team.html', codes: 'IN,KY', reason: 'a team member\'s own licensed states (visible card and JSON-LD)' },
  { file: 'about/team.html', codes: 'IN,KY,TN', reason: 'Y0 ruling option (a): the two Ohio-licensed people\'s JSON-LD descriptions are unchanged (visible text only); flagged for the owner on the preview' },
  { file: 'about/careers/employee-benefits-leader.html', codes: 'IN,KY,TN', reason: 'the Employee Benefits role is health business (group health): the states with an Accident and Health line (data/entity.json health_licensed_states), and its licence requirement; Y-74 rework, flagged for the owner on the preview' },
  { file: 'forrest-frank-2026.html', codes: 'IN,KY,TN', reason: 'the ended sweepstakes page: unchanged by Y0 ruling (its official rules named the eligible states)' },
  { file: 'snowball-2026.html', codes: 'IN,KY,TN', reason: 'sweepstakes eligibility in the official rules (owner choice 11/24: same states as the Forrest Frank giveaway), not a licensing claim' },
  ...['blog/community-involvement-2026.html', 'blog/community-spotlight-local-businesses.html', 'blog/how-independent-agents-save-money.html',
    'blog/how-to-read-declarations-page.html', 'blog/independent-vs-kentucky-farm-bureau-bullitt-county.html', 'blog/small-business-insurance-evansville-in.html',
    'blog/understanding-auto-insurance-coverage-options.html', 'blog/feed.xml']
    .map((file) => ({ file, codes: 'IN,KY,TN', reason: PUBLISHED_POST_REASON })),
  { file: 'blog/index.html', codes: 'IN,KY,TN', reason: 'the blog listing carries a published post\'s excerpt (Y-84)' },
  { file: 'blog/small-business-insurance-evansville-in.html', codes: 'IN,KY', reason: 'geography: a business working on both sides of the Ohio River' },
  { file: 'blog/kentucky-auto-insurance-guide.html', codes: 'IN,KY', reason: PUBLISHED_POST_REASON },
  { file: 'blog/understanding-auto-insurance-coverage-options.html', codes: 'IN,TN', reason: PUBLISHED_POST_REASON },
  { file: 'insurance/evansville-in.html', codes: 'IN,KY', reason: 'geography: the Tri-State hub (commuters and businesses across the Indiana and Kentucky line)' },
  { file: 'insurance/henderson-ky.html', codes: 'IN,KY', reason: 'geography: the Tri-State hub (businesses working in both Kentucky and Indiana)' },
  { file: 'insurance/memphis-tn.html', codes: 'AR,MS,TN', reason: 'geography: Memphis sits where Tennessee, Arkansas and Mississippi meet' },
  { file: 'insurance/fort-wayne-in.html', codes: 'MI,OH', reason: 'geography: specialist practices serving parts of Ohio and Michigan (a provider network fact, not a licensing claim)' },
  { file: 'life/disability.html', codes: 'CA,HI,NJ,NY,RI', reason: 'law: the states with their own short-term disability programs' },
  { file: 'life/disability.html', codes: 'CA,NJ,NY', reason: 'law: the states with their own short-term disability programs' },
]);

/**
 * The explicit exceptions to the count check: { file, count, reason }. A rule
 * allows that exact count in that exact file, nothing else.
 */
const COUNT_ALLOW = Object.freeze([
  ...['blog/community-involvement-2026.html', 'blog/community-spotlight-local-businesses.html', 'blog/small-business-insurance-evansville-in.html']
    .map((file) => ({ file, count: 3, reason: PUBLISHED_POST_REASON })),
]);

const COUNT_WORDS = Object.freeze({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 });
const STATE_COUNT = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d{1,2})(?:\s+|-)(?:U\.?S\.?\s+)?states?\b/gi;
// A blog sentence about the agency's own licences or service area.
const LICENSING_SENTENCE = /\blicensed\b|\bwe (?:serve|work|write|insure|cover)\b|\bserving (?:clients|families|businesses)\b|\bour (?:agency|agents|states)\b/i;

/** The text a reader (or a crawler reading JSON-LD) sees: no tags, comments, styles or scripts other than JSON-LD. */
function visibleText(text, rel) {
  if (!/\.html?$/i.test(rel)) return text;
  return text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

const isBlogText = (rel) => rel.startsWith('blog/');

/**
 * Every count of states in a file's visible text: [{ n, text, sentence }].
 * Code files (.js, .mjs) are not copy and are not read.
 */
function findStateCounts(text, rel = 'page.html') {
  if (/\.m?js$/i.test(rel)) return [];
  const t = visibleText(String(text), rel);
  const out = [];
  STATE_COUNT.lastIndex = 0;
  let m;
  while ((m = STATE_COUNT.exec(t))) {
    const w = m[1].toLowerCase();
    const n = COUNT_WORDS[w] || Number(w);
    const start = Math.max(t.lastIndexOf('. ', m.index) + 1, 0);
    const endDot = t.indexOf('. ', m.index + m[0].length);
    const sentence = t.slice(start, endDot < 0 ? t.length : endDot + 1).trim();
    out.push({ n, text: m[0], sentence });
  }
  return out;
}

/** Count problems in one file: { problems, used } (used: the COUNT_ALLOW rules that let a count through). */
function stateCountProblems(text, rel, licensed, countAllow = COUNT_ALLOW) {
  const want = new Set(licensed).size;
  const problems = [];
  const used = [];
  for (const c of findStateCounts(text, rel)) {
    if (c.n === want) continue;
    if (isBlogText(rel) && !LICENSING_SENTENCE.test(c.sentence)) continue;
    const rule = countAllow.find((r) => r.file === rel && r.count === c.n);
    if (rule) { used.push(rule); continue; }
    problems.push(`${rel}: "${c.text}" counts ${c.n} state${c.n === 1 ? '' : 's'}, but data/entity.json licenses ${want} (${licensed.join(', ')}); render the count from data/entity.json licensed_states (scripts/lib/stat-band.js) instead of typing it`);
  }
  return { problems, used };
}

function allowed(rel, codes, allow) {
  const key = codes.join(',');
  return allow.find((r) => r.file === rel && r.codes === key) || null;
}

/**
 * Problems in one file's text against the licensed states.
 * @param {string} text
 * @param {string} rel  path relative to the build root, with forward slashes
 * @param {string[]} licensed  data/entity.json licensed_states
 * @param {object[]} [allow]  ALLOW by default
 * @returns {{ problems: string[], used: object[] }}
 */
function licensedStateProblems(text, rel, licensed, allow = ALLOW, countAllow = COUNT_ALLOW) {
  const lic = new Set(licensed);
  const want = [...lic].sort().join(',');
  const inOrder = licensed.join(', ');
  const problems = [];
  const used = [];
  for (const l of findStateLists(text)) {
    const outside = l.codes.filter((c) => !lic.has(c));
    const omits = !outside.length && l.codes.length >= 2 && l.codes.join(',') !== want;
    if (!outside.length && !omits) {
      if (l.codes.join(',') === want && l.order.join(', ') !== inOrder) {
        problems.push(`${rel}: "${l.text}" lists the agency's states out of order (data/entity.json order: ${inOrder})`);
      }
      continue;
    }
    const rule = allowed(rel, l.codes, allow);
    if (rule) { used.push(rule); continue; }
    if (outside.length) problems.push(`${rel}: "${l.text}" names ${outside.join(', ')}, which data/entity.json does not license (licensed: ${want})`);
    else problems.push(`${rel}: "${l.text}" lists the agency's states but leaves out ${[...lic].filter((c) => !l.codes.includes(c)).join(', ')} (licensed: ${want})`);
  }
  const counts = stateCountProblems(text, rel, licensed, countAllow);
  problems.push(...counts.problems);
  return { problems, used, usedCounts: counts.used };
}

/** The built pages of the Accident and Health products: health/*, and each ACCIDENT_HEALTH_PRODUCTS page. */
function isAccidentHealthPage(rel) {
  return rel.startsWith('health/') || ACCIDENT_HEALTH_PRODUCTS.some((id) => rel === `life/${id}.html`);
}

/** The State names of every areaServed in the page's JSON-LD: [['KY','IN',...], ...]. */
function areaServedLists(html) {
  const out = [];
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let m;
  const walk = (v) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'areaServed') {
        const states = (Array.isArray(x) ? x : [x]).filter((n) => n && n['@type'] === 'State').map((n) => BY_NAME[String(n.name).toLowerCase()] || `?${n.name}`);
        if (states.length) out.push(states);
      }
      walk(x);
    }
  };
  while ((m = re.exec(html))) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    walk(data);
  }
  return out;
}

/**
 * areaServed problems in one built page: an Accident and Health page names
 * exactly the health states; any other page names licensed states only.
 */
function areaServedProblems(html, rel, licensed, health) {
  const problems = [];
  const ah = isAccidentHealthPage(rel);
  for (const states of areaServedLists(html)) {
    if (ah) {
      if ([...states].sort().join(',') !== [...health].sort().join(',')) {
        problems.push(`${rel}: areaServed names ${states.join(', ')}, but an Accident and Health page names exactly the health states (data/entity.json health_licensed_states: ${health.join(', ')})`);
      }
    } else {
      const outside = states.filter((c) => !licensed.includes(c));
      if (outside.length) problems.push(`${rel}: areaServed names ${outside.join(', ')}, which data/entity.json does not license`);
    }
  }
  return problems;
}

const TEXT_FILE = /\.(html?|txt|json|xml|js|mjs)$/i;

/** The guard over a built tree. */
function licensedStateProblemsInTree(dir, licensed, allow = ALLOW, { health, countAllow = COUNT_ALLOW } = {}) {
  const problems = [];
  const usedRules = new Set();
  const usedCountRules = new Set();
  let files = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!TEXT_FILE.test(e.name)) continue;
      files++;
      const rel = path.relative(dir, p).split(path.sep).join('/');
      const text = fs.readFileSync(p, 'utf8');
      const r = licensedStateProblems(text, rel, licensed, allow, countAllow);
      problems.push(...r.problems);
      r.usedCounts.forEach((u) => usedCountRules.add(u));
      if (health && /\.html?$/i.test(e.name)) problems.push(...areaServedProblems(text, rel, licensed, health));
      r.used.forEach((u) => usedRules.add(u));
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return { problems, files, usedRules: [...usedRules], usedCountRules: [...usedCountRules] };
}

module.exports = { US_STATES, ALLOW, COUNT_ALLOW, FROZEN_BLOG, findStateLists, findStateCounts, stateCountProblems, visibleText, licensedStateProblems, licensedStateProblemsInTree, isAccidentHealthPage, areaServedLists, areaServedProblems };
