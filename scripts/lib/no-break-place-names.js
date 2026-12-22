/**
 * "Mt. Washington" never wraps between "Mt." and "Washington" (DES-16 style,
 * site review 2026-12, facts round 2): in running text at phone widths the
 * short form broke as "Owensboro, Mt." / "Washington and ...".
 *
 * The build runs this over every built page's <body> text, so data, hand
 * pages, footers and blog posts all get the same no-break space. Tags and
 * their attributes, <script>, <style>, <textarea> and the <head> (title and
 * meta, which never wrap) are left byte for byte as they were, so JSON-LD,
 * CSP script hashes and the compliance pages' <main> snapshots are untouched.
 */
'use strict';

const SHORT = /\bMt\. Washington\b/g;
const NBSP = 'Mt.&nbsp;Washington';

function noBreakPlaceNames(html) {
  const src = String(html);
  const bodyAt = src.search(/<body\b/i);
  if (bodyAt < 0) return src;
  const body = src.slice(bodyAt).replace(
    /(<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<textarea\b[\s\S]*?<\/textarea\s*>|<!--[\s\S]*?-->|<[^>]*>)|([^<]+)/gi,
    (m, tag, txt) => (tag !== undefined ? tag : txt.replace(SHORT, NBSP)),
  );
  return src.slice(0, bodyAt) + body;
}

module.exports = { noBreakPlaceNames };
