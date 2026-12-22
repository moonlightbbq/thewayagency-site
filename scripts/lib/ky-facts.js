/**
 * Kentucky facts: the "If you live in Kentucky" block on the P&C product pages
 * (COPY-13, BEN-14; October CONT-01) and the answer-first opening of a hub
 * (AEO-08): a short direct answer, an "Updated <date>" line and a small table
 * of the rules (Kentucky's, and federal where labelled) with what each means
 * in that place.
 *
 * Everything comes from data, none of it from this file:
 *   - data/ky-facts.json: sources (statute or agency page, cite, URL), facts
 *     (one sentence each, every one citing at least one source with an
 *     optional pinpoint such as "(1)(a)"), the facts each product page shows,
 *     and the short rule rows a hub table may use;
 *   - data/landing-pages.json: a hub's optional `answer_first` (answer text,
 *     updated date, optional reviewer, and table rows that pick a rule and add
 *     the local note).
 *
 * validate() returns { errors, warnings }. tests/ky-facts.test.js asserts both
 * are empty for the committed data, so CI holds every rule. build.js (which
 * Cloudflare Pages runs, and which SAGE's data pushes reach without CI) runs it
 * before any page is written: it refuses the build on an ERROR and only prints
 * a WARNING, so a harmless content edit never halts a deploy.
 *
 * Errors (the page would publish something unsourced, mislabelled, out of
 * scope, falsely reviewed or broken):
 *   - a sentence with no source, an unknown source, a malformed pinpoint, or a
 *     source that is not https on a primary-source host (Kentucky statutes and
 *     agencies, the eCFR, FEMA);
 *   - a hub rule whose scope (kentucky or federal) does not match its
 *     sources' hosts (the table labels each rule by its scope);
 *   - Medicare, Medicaid or kynect wording, "top-rated", a founding year;
 *   - a block on a /health/ or /life/ page, a Kentucky table on another
 *     state's hub;
 *   - a date that is not a real past ISO date;
 *   - a reviewer without a date and a sign-off record, or not a
 *     data/team.json member (held for licensed review: none today);
 *   - empty text, a hub rule with no coverage name.
 * Warnings (editorial and hygiene: the page still renders correctly):
 *   - em dash, exclamation mark, hype phrase;
 *   - an unused fact or hub rule, a fact listed twice, an unknown fact or rule
 *     id (the renderers skip it), a page that is not a product page;
 *   - answer length (35-80 words, 2-3 sentences), a fact over 70 words, a
 *     table over 6 rows, an ask_where that does not start with "where".
 * The renderers skip an unknown fact or rule id instead of throwing, which is
 * what lets those stay warnings.
 *
 * Output encoding: text through escHtml, links through safeUrl (html-safety.js).
 * Dependency-free (Node 18).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { escHtml: esc, safeUrl } = require('./html-safety');

const DATA_FILE = path.join(__dirname, '..', '..', 'data', 'ky-facts.json');

// Hosts a source may live on: Kentucky statutes and agencies, the federal
// eCFR and FEMA (flood). Anything else is not a primary source here.
const KENTUCKY_HOSTS = [/^apps\.legislature\.ky\.gov$/, /^([a-z0-9-]+\.)*ky\.gov$/];
const FEDERAL_HOSTS = [/^www\.ecfr\.gov$/, /^(www|msc)\.fema\.gov$/];
const SOURCE_HOSTS = [...KENTUCKY_HOSTS, ...FEDERAL_HOSTS];
// A hub rule's scope: whose rule it is, which hosts its sources live on, and
// how the table labels it.
const SCOPES = {
  kentucky: { hosts: KENTUCKY_HOSTS, title: 'Kentucky' },
  federal: { hosts: FEDERAL_HOSTS, title: 'federal', label: 'Federal rule' },
};

// level: 'error' refuses the build; 'warning' is printed (and fails CI).
const BANNED = [
  { re: /—|&mdash;|\s--\s/, why: 'an em dash', level: 'warning' },
  { re: /!/, why: 'an exclamation mark', level: 'warning' },
  { re: /\btop[- ]rated\b/i, why: '"top-rated" (AEO-11, TRUST-05)', level: 'error' },
  { re: /\bmedicare\b|\bmedicaid\b|\bkynect\b/i, why: 'Medicare/Medicaid/kynect wording (licensed health signer only)', level: 'error' },
  { re: /\b(?:since|founded in)\s+(?:19|20)\d\d\b/i, why: 'a founding year (TRUST-02)', level: 'error' },
  { re: /\b(?:unlock|elevate|seamless|peace of mind|tailored solutions|navigate the complexities)\b/i, why: 'a banned hype phrase', level: 'warning' },
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const PIN = /^(?:\((?:\w+)\)(?:\(\w+\))*)(?:, \((?:\w+)\)(?:\(\w+\))*)*$/;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function load(file = DATA_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function isRealDate(iso) {
  if (!ISO.test(String(iso || ''))) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

/** "2026-12-09" -> "December 9, 2026". */
function longDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** One source reference -> { cite, url }: "KRS 304.39-110" + "(1)(a)". */
function cite(data, ref) {
  const s = data.sources[ref.src];
  return { cite: ref.pin ? `${s.cite}${ref.pin}` : s.cite, url: s.url };
}

function sourceLinks(data, refs, where) {
  return refs.map((ref) => {
    const c = cite(data, ref);
    return `<a href="${safeUrl(c.url, where)}">${esc(c.cite)}</a>`;
  }).join('; ');
}

/**
 * The "Reviewed by" line's person, or null: none until a licensed sign-off is
 * recorded (reviewer, date and signoff_ref all set).
 */
function reviewer(review, team) {
  if (!review || !review.reviewer || !isRealDate(review.reviewed_on) || !review.signoff_ref) return null;
  const m = ((team && team.team) || []).find((x) => x.slug === review.reviewer);
  return m ? { name: m.name, title: m.title || '', on: review.reviewed_on } : null;
}

/**
 * The block's heading and the place its closing line points to: the page's
 * own (ky-facts.json pages[x].heading and .ask_where, e.g. a landlord's rental
 * property) or the line's default (where you live; where your business operates).
 */
function blockWording(page, pagePath) {
  const business = pagePath.startsWith('/commercial/');
  return {
    heading: page.heading || (business ? 'If your business is in Kentucky' : 'If you live in Kentucky'),
    askWhere: page.ask_where || (business ? 'where your business operates' : 'where you live'),
  };
}

/**
 * The "If you live in Kentucky" block for one product page, or '' when the
 * page has none. The closing line says the STATE rules are Kentucky's (a page
 * may also cite a federal rule, such as 49 CFR 387.9 on commercial auto) and
 * names no other state: a partial state list fails the licensed-states guard
 * (scripts/lib/licensed-states-guard.js), and the licensed-state list itself
 * is the owner's (entity.json).
 */
function renderProductBlock(data, pagePath, { team = null } = {}) {
  const page = data && data.pages && data.pages[pagePath];
  if (!page || !Array.isArray(page.facts) || page.facts.length === 0) return '';
  const where = `ky-facts.json ${pagePath}`;
  const facts = page.facts.map((id) => data.facts && data.facts[id]).filter((f) => f && f.text);
  if (facts.length === 0) return '';
  const items = facts.map((f) => `          <li class="ky-block__item">${esc(f.text)} <span class="ky-block__src">Source: ${sourceLinks(data, f.sources, where)}</span></li>`).join('\n');
  const note = page.note
    ? `\n        <p class="ky-block__note">${esc(page.note.text)} <span class="ky-block__src">Source: ${sourceLinks(data, page.note.sources, where)}</span></p>`
    : '';
  const { heading, askWhere } = blockWording(page, pagePath);
  const others = `\n        <p class="ky-block__other">The state rules above are Kentucky's. The other states we're licensed in set their own, so ask us about the rules ${esc(askWhere)}.</p>`;
  const rev = reviewer(data.review, team);
  const reviewed = rev ? ` Reviewed by ${esc(rev.name)}${rev.title ? `, ${esc(rev.title)}` : ''}, on <time datetime="${esc(rev.on)}">${esc(longDate(rev.on))}</time>.` : '';
  return `
      <section class="ky-block" aria-labelledby="ky-block-title">
        <h2 id="ky-block-title">${esc(heading)}</h2>
        <ul class="ky-block__list">
${items}
        </ul>${note}${others}
        <p class="ky-block__checked">Sources checked <time datetime="${esc(data.checked_on)}">${esc(longDate(data.checked_on))}</time>.${reviewed}</p>
      </section>`;
}

/** A hub rule's scope entry; a rule without a known scope is treated as Kentucky's. */
function scopeOf(rule) {
  return SCOPES[rule && rule.scope] || SCOPES.kentucky;
}

/**
 * The table title's subject from the scopes of its rows: "Kentucky rules",
 * "Federal rules" or "Kentucky and federal rules". A federal rule (flood
 * under the NFIP) is never called a Kentucky rule.
 */
function tableTitle(rules) {
  const names = Object.keys(SCOPES).filter((s) => rules.some((r) => scopeOf(r) === SCOPES[s])).map((s) => SCOPES[s].title);
  const subject = names.join(' and ');
  return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} rules`;
}

/**
 * A hub's answer-first opening (AEO-08), or '' when the hub has no
 * `answer_first` data: an H2, the direct answer, the "Updated" line (also read
 * by schema-generator.js for WebPage dateModified and by sitemap.js for
 * lastmod), and, for a Kentucky hub with rows, the rules table.
 */
function renderHubAnswer(place, placeName, data, { team = null } = {}) {
  const a = place && place.answer_first;
  if (!a || !a.answer) return '';
  const where = `landing-pages.json ${place.slug} answer_first`;
  const rev = reviewer({ reviewer: a.reviewed_by, reviewed_on: a.reviewed_on, signoff_ref: a.signoff_ref }, team);
  const reviewed = rev ? ` <span class="hub-answer__sep" aria-hidden="true">·</span> Reviewed by <span class="page-reviewed-by" data-reviewed-on="${esc(rev.on)}">${esc(rev.name)}</span>${rev.title ? `, ${esc(rev.title)}` : ''}` : '';
  // An unknown rule id is skipped, never a TypeError (validate() reports it).
  const hubRules = (data && data.hub_rules) || {};
  const rows = (Array.isArray(a.rows) ? a.rows : []).filter((r) => r && hubRules[r.rule]);
  const table = rows.length ? `
        <h3 id="ky-rules-${esc(place.slug)}" class="hub-answer__table-title">${esc(tableTitle(rows.map((r) => hubRules[r.rule])))} and what they mean in ${esc(placeName)}</h3>
        <table class="ky-table" role="table" aria-labelledby="ky-rules-${esc(place.slug)}">
          <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Coverage</th><th scope="col" role="columnheader">The rule</th><th scope="col" role="columnheader">In ${esc(placeName)}</th></tr></thead>
          <tbody role="rowgroup">
${rows.map((r) => {
    const rule = hubRules[r.rule];
    const label = scopeOf(rule).label;
    const scope = label ? `<span class="ky-table__scope">${esc(label)}:</span> ` : '';
    return `            <tr role="row"><th scope="row" role="rowheader" data-label="Coverage">${esc(rule.coverage)}</th><td role="cell" data-label="The rule">${scope}${esc(rule.rule)} <span class="ky-block__src">Source: ${sourceLinks(data, rule.sources, where)}</span></td><td role="cell" data-label="In ${esc(placeName)}">${esc(r.local)}</td></tr>`;
  }).join('\n')}
          </tbody>
        </table>
        <p class="ky-table__checked">These rules were checked against their sources on <time datetime="${esc(data.checked_on)}">${esc(longDate(data.checked_on))}</time>.</p>` : '';
  return `
        <div class="hub-answer">
          <h2>${esc(a.heading || `How we serve ${placeName}`)}</h2>
          <p class="hub-answer__text">${esc(a.answer)}</p>
          <p class="hub-answer__meta">Updated <time class="page-updated" datetime="${esc(a.updated)}">${esc(longDate(a.updated))}</time>${reviewed}</p>${table}
        </div>`;
}

// `report` is { error(msg), warning(msg) } (see validate()).

function textProblems(where, text, report) {
  if (typeof text !== 'string' || !text.trim()) { report.error(`${where}: empty text`); return; }
  for (const b of BANNED) if (b.re.test(text)) report[b.level](`${where}: contains ${b.why}`);
}

function checkRefs(data, where, refs, report) {
  if (!Array.isArray(refs) || refs.length === 0) { report.error(`${where}: no source (every sentence needs a primary source)`); return; }
  for (const ref of refs) {
    if (!ref || !data.sources || !data.sources[ref.src]) report.error(`${where}: unknown source "${ref && ref.src}"`);
    if (ref && ref.pin && !PIN.test(ref.pin)) report.error(`${where}: pinpoint "${ref.pin}" is not like "(1)(a)" or "(2), (5)"`);
  }
}

/** A hub rule's scope is known and every one of its sources is on that scope's hosts. */
function checkScope(data, where, rule, report) {
  const scope = SCOPES[rule.scope];
  if (!scope) { report.error(`${where}: scope must be one of ${Object.keys(SCOPES).join(', ')} (the table labels each rule by it)`); return; }
  for (const ref of Array.isArray(rule.sources) ? rule.sources : []) {
    const s = ref && data.sources && data.sources[ref.src];
    let host = '';
    try { host = new URL(s.url).hostname; } catch { continue; }
    if (!scope.hosts.some((re) => re.test(host))) report.error(`${where}: a ${rule.scope} rule cites ${host} (source "${ref.src}"); its scope and its sources disagree`);
  }
}

function checkReview(where, reviewerSlug, reviewedOn, signoff, ctx, report) {
  if (Boolean(reviewerSlug) !== Boolean(reviewedOn)) report.error(`${where}: reviewer and reviewed date are set together or not at all`);
  if (reviewerSlug && !ctx.teamSlugs.has(reviewerSlug)) report.error(`${where}: reviewer "${reviewerSlug}" is not a data/team.json slug`);
  if (reviewedOn && (!isRealDate(reviewedOn) || reviewedOn > ctx.today)) report.error(`${where}: reviewed date "${reviewedOn}" is not a past YYYY-MM-DD date`);
  if (reviewerSlug && !signoff) report.error(`${where}: a reviewer needs signoff_ref (the record of the approval: a PR comment URL or email date)`);
}

/**
 * validate()'s context from the site data: build.js and the tests build it the
 * same way. products, landingData and team are the parsed data files.
 */
function validationContext({ products, landingData, team, today }) {
  const urls = (line) => new Set(((products && products[line]) || []).map((p) => p.url));
  return {
    productPages: { personal: urls('personal'), commercial: urls('commercial'), life: urls('life'), health: urls('health') },
    landingData,
    teamSlugs: new Set(((team && team.team) || []).map((m) => m.slug)),
    today: today || new Date().toISOString().slice(0, 10),
  };
}

/**
 * Problems in the Kentucky facts and the hubs' answer_first data:
 * { errors: [...], warnings: [...] } (the two levels are described at the top
 * of this file; build.js refuses the build only on errors).
 * ctx: { productPages: Set of product URLs by line ({ personal, commercial, life, health }),
 *        landingData, teamSlugs: Set, today: 'YYYY-MM-DD' }
 */
function validate(data, ctx) {
  const errors = [];
  const warnings = [];
  const report = { error: (m) => errors.push(m), warning: (m) => warnings.push(m) };
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const c = { ...ctx, today };

  if (!isRealDate(data.checked_on) || data.checked_on > today) report.error('checked_on: must be a past YYYY-MM-DD date');
  const rv = data.review || {};
  checkReview('review', rv.reviewer, rv.reviewed_on, rv.signoff_ref, c, report);

  for (const [id, s] of Object.entries(data.sources || {})) {
    if (!s.cite || !s.title) report.error(`sources.${id}: cite and title are required`);
    let u = null;
    try { u = new URL(s.url); } catch { report.error(`sources.${id}: "${s.url}" is not a URL`); continue; }
    if (u.protocol !== 'https:') report.error(`sources.${id}: must be https`);
    if (!SOURCE_HOSTS.some((re) => re.test(u.hostname))) report.error(`sources.${id}: ${u.hostname} is not a primary-source host`);
    try { safeUrl(s.url, `sources.${id}`); } catch (e) { report.error(e.message); }
  }

  const used = new Set();
  for (const [id, f] of Object.entries(data.facts || {})) {
    textProblems(`facts.${id}`, f.text, report);
    checkRefs(data, `facts.${id}`, f.sources, report);
    if (typeof f.text === 'string' && f.text.split(/\s+/).length > 70) report.warning(`facts.${id}: over 70 words (one plain fact per item)`);
  }

  const allowed = new Set([...(ctx.productPages.personal || []), ...(ctx.productPages.commercial || [])]);
  const notAllowed = new Set([...(ctx.productPages.life || []), ...(ctx.productPages.health || [])]);
  for (const [page, p] of Object.entries(data.pages || {})) {
    if (notAllowed.has(page) || /^\/(?:health|life)\//.test(page)) report.error(`pages.${page}: Kentucky blocks are for P&C pages only (life and health have their own licensed signers)`);
    else if (!allowed.has(page)) report.warning(`pages.${page}: not a /personal/ or /commercial/ product page in products.json`);
    if (!Array.isArray(p.facts) || p.facts.length === 0) report.warning(`pages.${page}: no facts`);
    for (const id of p.facts || []) {
      if (!(data.facts || {})[id]) report.warning(`pages.${page}: unknown fact "${id}" (not rendered)`);
      used.add(id);
    }
    if (new Set(p.facts).size !== (p.facts || []).length) report.warning(`pages.${page}: a fact is listed twice`);
    if (p.note) { textProblems(`pages.${page}.note`, p.note.text, report); checkRefs(data, `pages.${page}.note`, p.note.sources, report); }
    if (p.heading !== undefined) textProblems(`pages.${page}.heading`, p.heading, report);
    if (p.ask_where !== undefined) {
      textProblems(`pages.${page}.ask_where`, p.ask_where, report);
      if (typeof p.ask_where === 'string' && !/^where\b/.test(p.ask_where)) report.warning(`pages.${page}.ask_where: starts with "where" (it ends "ask us about the rules ...")`);
    }
  }
  for (const id of Object.keys(data.facts || {})) if (!used.has(id)) report.warning(`facts.${id}: not used on any page (remove it or place it)`);

  for (const [id, r] of Object.entries(data.hub_rules || {})) {
    if (!r.coverage) report.error(`hub_rules.${id}: coverage is required`);
    textProblems(`hub_rules.${id}.rule`, r.rule, report);
    checkRefs(data, `hub_rules.${id}`, r.sources, report);
    checkScope(data, `hub_rules.${id}`, r, report);
  }

  const usedRules = new Set();
  const hubs = [...((ctx.landingData && ctx.landingData.cities) || []), ...((ctx.landingData && ctx.landingData.counties) || [])];
  for (const h of hubs) {
    const a = h.answer_first;
    if (a === undefined) continue;
    const where = `landing-pages.json ${h.slug}.answer_first`;
    textProblems(`${where}.answer`, a.answer, report);
    if (typeof a.answer === 'string') {
      const words = a.answer.split(/\s+/).filter(Boolean).length;
      // Abbreviations ("Mt.") do not end a sentence.
      const sentences = (a.answer.replace(/\b(?:Mt|St|Ft|Dr|Inc|Co|Jr|Sr)\./g, '').match(/[.?](?=\s|$)/g) || []).length;
      if (words < 35 || words > 80) report.warning(`${where}.answer: ${words} words (a direct answer is 35-80 words)`);
      if (sentences < 2 || sentences > 3) report.warning(`${where}.answer: ${sentences} sentences (2-3)`);
    }
    if (a.heading !== undefined) textProblems(`${where}.heading`, a.heading, report);
    if (!isRealDate(a.updated) || a.updated > today) report.error(`${where}.updated: must be a past YYYY-MM-DD date`);
    checkReview(where, a.reviewed_by, a.reviewed_on, a.signoff_ref, c, report);
    const rows = Array.isArray(a.rows) ? a.rows : [];
    if (rows.length && h.state !== 'KY') report.error(`${where}.rows: the Kentucky rules table is for Kentucky hubs only`);
    if (rows.length > 6) report.warning(`${where}.rows: keep the table compact (6 rows at most)`);
    if (new Set(rows.map((r) => r && r.rule)).size !== rows.length) report.warning(`${where}.rows: a rule is listed twice`);
    for (const [i, r] of rows.entries()) {
      if (!r || !(data.hub_rules || {})[r.rule]) report.warning(`${where}.rows[${i}]: unknown rule "${r && r.rule}" (not rendered)`);
      else usedRules.add(r.rule);
      textProblems(`${where}.rows[${i}].local`, r && r.local, report);
    }
  }
  for (const id of Object.keys(data.hub_rules || {})) if (!usedRules.has(id)) report.warning(`hub_rules.${id}: not used on any hub table (remove it or place it)`);
  return { errors, warnings };
}

module.exports = { DATA_FILE, SOURCE_HOSTS, SCOPES, load, longDate, cite, renderProductBlock, renderHubAnswer, tableTitle, validate, validationContext, isRealDate };
