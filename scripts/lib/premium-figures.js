/**
 * Unsourced price figures in P&C copy (BEN-14, site review 2026-12-08).
 *
 * The product pages used to print premium ranges ("$200-$500 per year"),
 * savings percentages ("save 15-25%") and loss-cost claims ("can easily reach
 * $100,000") with no source, date or state. A figure like that may come back
 * only with its source, date and Kentucky scope, so these patterns flag any
 * text that carries one. tests/ky-facts.test.js runs them over every field the
 * P&C pages render from (content-personal.json, content-commercial.json and
 * the personal and commercial items of products.json) and over the built
 * pages' meta, Open Graph, Twitter and JSON-LD descriptions.
 *
 * Also caught: a period written as a word ("$400-$700 annually"), a premium
 * multiplier ("roughly doubles your premium"), an average or typical loss
 * ("the average dog bite claim exceeds $50,000") and a percentage spelled
 * out ("10 to 25 percent").
 *
 * Statute amounts are not premiums: "$25,000 for bodily injury", "$500 a
 * week" of PIP and "$100 to $1,000 per offense" do not match.
 *
 * Dependency-free (Node 18).
 */
'use strict';

// A percentage written as "%" or as the word "percent".
const PCT = String.raw`(?:\s*%|\s+percent\b)`;
// A period a premium is quoted for: "per year", "a month", "/vehicle", "annually".
const PERIOD = String.raw`(?:(?:per|a|\/|each)\s*(?:year|month|day|vehicle|event)\b|annually|yearly|monthly)`;

const RULES = [
  ['a premium per period', new RegExp(String.raw`\$\s?\d[\d,.]*(?:\s*(?:–|-|to)\s*\$?\s?\d[\d,.]*)?\+?\s*${PERIOD}`, 'i')],
  ['a percentage range', new RegExp(String.raw`\d+(?:\.\d+)?${PCT}?\s*(?:–|-|to)\s*\d+(?:\.\d+)?${PCT}`, 'i')],
  ['a savings percentage', new RegExp(String.raw`(?:discount|save|saves|savings|cut|reduce|lower)[^.]{0,40}\d+${PCT}`, 'i')],
  ['a premium multiplier', /\b(?:doubles?|doubling|triples?|tripling|halves|halve|halving)\b[^.]{0,20}\b(?:premiums?|rates?|costs?)\b/i],
  ['a loss-cost figure', /\bcan (?:easily )?(?:cost|run|reach|exceed|generate)[^.]{0,25}\$\d/i],
  ['an average or typical loss', /\b(?:average|typical|typically)\b[^.]{0,40}\b(?:claims?|loss(?:es)?|bills?|costs?|settlements?|verdicts?|judgments?)\b[^.]{0,20}\$\d/i],
  ['a dollar cost', /\b(?:costs?|premiums?|runs?)\b[^.]{0,30}\$\d/i],
  ['an open-ended dollar amount', /\$\d[\d,.]*\+/],
];

/** The kinds of price figure in one string ([] when none). */
function premiumFigureProblems(text) {
  if (typeof text !== 'string') return [];
  return RULES.filter(([, re]) => re.test(text)).map(([what]) => what);
}

/** Every string in a JSON value, with its path: [[path, text], ...]. */
function stringsOf(value, where) {
  const out = [];
  (function walk(v, p) {
    if (typeof v === 'string') out.push([p, v]);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`);
  })(value, where);
  return out;
}

/** "<path>: <kind>" for every price figure in a JSON value. */
function premiumFigureProblemsIn(value, where) {
  const problems = [];
  for (const [p, text] of stringsOf(value, where)) for (const what of premiumFigureProblems(text)) problems.push(`${p}: ${what}`);
  return problems;
}

/**
 * The descriptions a built page publishes: meta description, og:description,
 * twitter:description and every JSON-LD "description" string.
 */
function builtDescriptions(html) {
  const out = [];
  const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i')) || [])[1];
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = attr(m[0], 'name') || attr(m[0], 'property');
    if (key && /^(?:description|og:description|twitter:description)$/i.test(key)) out.push([key, attr(m[0], 'content') || '']);
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let node;
    try { node = JSON.parse(m[1]); } catch { continue; }
    for (const [p, text] of stringsOf(node, 'ld')) if (/\.description$/.test(p)) out.push([p, text]);
  }
  return out;
}

module.exports = { RULES, premiumFigureProblems, premiumFigureProblemsIn, builtDescriptions };
