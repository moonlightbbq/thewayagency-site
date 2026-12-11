'use strict';
/**
 * Raw markdown on a built blog page (site review 2026-12 follow-up). A visitor
 * never sees "[text](/url)", "**bold**", "__bold__" or "*italic*" printed as
 * text, or a markdown table's "|---|" row (the renderer has no tables): blog
 * FAQ answers used to print them. (A "---" rule is not checked: a
 * spaced dash or a table's "---" cell is honest text, and FAQ answers now end
 * at a rule, scripts/generate-blog.js extractFAQs.) Reads the visible text
 * (scripts, styles, comments and tags removed, entities decoded).
 * scripts/validate-build.js runs it over every built blog page. Dependency-free.
 */

const RAW_MARKDOWN = Object.freeze([
  ['a markdown link', /\[[^\]\n]{1,200}\]\([^)\s]{1,300}\)/],
  ['markdown bold', /\*\*[^*\n]{1,200}\*\*/],
  ['markdown bold', /(?:^|\s)__[^_\n]{1,200}__(?=\s|[.,;:!?)]|$)/],
  ['a markdown table row', /\|\s*:?-{3,}:?\s*\|/],
  ['markdown italic', /(?:^|[\s(])\*(?=[^\s*])[^*\n]{1,200}[^\s*]\*(?=\s|[.,;:!?)]|$)/],
]);

/** The text a reader sees in a built page. */
function visibleText(html) {
  return String(html === undefined || html === null ? '' : html)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

/** One problem string per kind of raw markdown the page prints (the first match of each). */
function rawMarkdownProblems(html, rel = 'blog page') {
  const text = visibleText(html);
  const problems = [];
  for (const [what, re] of RAW_MARKDOWN) {
    const m = re.exec(text);
    if (m) problems.push(`${rel} prints ${what}: "${m[0].trim().slice(0, 80)}"`);
  }
  return problems;
}

module.exports = { rawMarkdownProblems, visibleText, RAW_MARKDOWN };
