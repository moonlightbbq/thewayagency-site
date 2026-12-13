/**
 * sage-server security lap 2026-12, X-023: site code never runs on the host.
 *
 * Site main is writable from the SAGE container (its GITHUB_TOKEN commits here,
 * and it mounts the live checkout read-write), so this repo's build, test and
 * merge scripts are untrusted on the operator's host. The host runs them only
 * through ~/scripts/site-sandbox-run.sh on a worktree copy, and merges only with
 * ~/scripts/site-safe-merge.sh (host-only, gh alone). These checks keep the
 * repo's agent-facing docs from telling an assistant otherwise, and keep the old
 * repo-supplied merge script (which ran here with gh credentials) gone.
 *
 * Every file read happens inside a test, never in a describe body (a throw there
 * prints "not ok" yet exits 0).
 *
 *   node --test tests/agent-docs-host-safety.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// Docs an AI assistant (or a person) follows to build, test or merge.
const AGENT_DOCS = [
  'CLAUDE.md',
  'README.md',
  'docs/CONTENT_RULES.md',
  'legal-archive/README.md',
  'src/blog/README.md',
];

// A command that runs this repo's code: npm scripts, node on a repo script, node --test, npx.
const RUNS_SITE_CODE = /(^|[\s`(>$])(npm\s+(run\s+[\w:.-]+|test\b|t\b|ci\b|install\b|i\b|start\b)|node\s+(--test\b|scripts\/|tests\/|\.\/)|npx\s)/;
const SANDBOX = '~/scripts/site-sandbox-run.sh';

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// Lines that run site code without going through the sandbox wrapper.
function hostRunLines(rel) {
  return read(rel)
    .split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => RUNS_SITE_CODE.test(line) && !line.includes(SANDBOX))
    .map(({ line, n }) => `${rel}:${n}: ${line.trim()}`);
}

test('X-023: agent-facing docs give no command that runs site code on the host (only via site-sandbox-run.sh)', () => {
  const offenders = AGENT_DOCS.filter((rel) => fs.existsSync(path.join(ROOT, rel))).flatMap(hostRunLines);
  assert.deepEqual(offenders, [], 'run build/tests only as `~/scripts/site-sandbox-run.sh <worktree> <command>`');
});

test('X-023: CLAUDE.md routes build/tests through the sandbox and merges only with site-safe-merge.sh', () => {
  const md = read('CLAUDE.md');
  assert.ok(md.includes(SANDBOX), 'CLAUDE.md names ~/scripts/site-sandbox-run.sh');
  assert.ok(md.includes('~/scripts/site-safe-merge.sh'), 'CLAUDE.md names ~/scripts/site-safe-merge.sh');
  // Any mention of the retired merge script or admin.js is a prohibition, never an instruction.
  const mentions = md.split('\n').filter((l) => /gh-safe-merge\.sh|admin\.js/.test(l));
  assert.ok(mentions.length > 0, 'CLAUDE.md says not to use scripts/gh-safe-merge.sh or scripts/admin.js');
  for (const l of mentions) {
    assert.match(l, /\bnever\b/i, `mention must be a prohibition: ${l.trim()}`);
    assert.doesNotMatch(l, /\brun\s+`?scripts\/gh-safe-merge\.sh/i, `no instruction to run the old merge script: ${l.trim()}`);
  }
});

test('X-023: the repo-supplied merge script scripts/gh-safe-merge.sh is gone', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts/gh-safe-merge.sh')), false,
    'scripts/gh-safe-merge.sh must not exist: merge with ~/scripts/site-safe-merge.sh on the host');
});
