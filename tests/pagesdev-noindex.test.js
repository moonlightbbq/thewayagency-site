/**
 * TECH-03 (fallback): the production pages.dev host serves a full copy of the
 * site, and crawlers indexed it. _headers asks them not to, with a rule scoped
 * to that one host. The header must never reach www or the apex, so no path
 * rule (one that starts with "/") may carry X-Robots-Tag.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const HOST_RULE = 'https://thewayagency-site.pages.dev/*';

// Split _headers into { rule, headers[] } blocks. A rule line starts in column
// 0; its header lines are indented. Comments and blank lines are skipped.
function blocks(text) {
  const out = [];
  let cur = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (/^\s/.test(line)) {
      assert.ok(cur, `header line before any rule: ${line}`);
      cur.headers.push(line.trim());
    } else {
      cur = { rule: line.trim(), headers: [] };
      out.push(cur);
    }
  }
  return out;
}

describe('pages.dev copy is not indexable (TECH-03 fallback)', () => {
  const HEADERS = fs.readFileSync(path.join(__dirname, '..', '_headers'), 'utf8');
  const all = blocks(HEADERS);
  const carriers = all.filter((b) => b.headers.some((h) => /^x-robots-tag\s*:/i.test(h)));

  test('the production pages.dev host rule sends X-Robots-Tag: noindex', () => {
    const b = all.filter((x) => x.rule === HOST_RULE);
    assert.equal(b.length, 1, `exactly one "${HOST_RULE}" rule`);
    assert.deepEqual(b[0].headers, ['X-Robots-Tag: noindex']);
  });

  test('no other rule sends X-Robots-Tag, so www and the apex stay indexable', () => {
    assert.deepEqual(carriers.map((b) => b.rule), [HOST_RULE]);
  });

  test('every other rule is a path rule (no second host-scoped block)', () => {
    const hostRules = all.filter((b) => !b.rule.startsWith('/')).map((b) => b.rule);
    assert.deepEqual(hostRules, [HOST_RULE]);
  });

  test('the parser sees the site-wide block, so an empty parse cannot pass', () => {
    const site = all.find((b) => b.rule === '/*');
    assert.ok(site && site.headers.length >= 5, 'the /* block and its headers are parsed');
  });
});
