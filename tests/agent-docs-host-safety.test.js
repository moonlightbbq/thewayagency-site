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
 * Run it only in the sandbox, from the host:
 *   ~/scripts/site-sandbox-run.sh <worktree> node --test tests/agent-docs-host-safety.test.js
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

// A command that runs this repo's code: npm scripts, npm exec/npx, node on a repo script or
// node --test, a shell on a repo script, ./scripts/..., or cd scripts. The leading class takes
// code spans, quotes and bold (`npm test`, "npm run build", **npm test**) as well as spaces.
const RUNS_SITE_CODE = new RegExp(
  "(^|[\\s`'\"*(>$;&|])(" + [
    'npm\\s+(run(-script)?\\s+[\\w:.-]+|test\\b|t\\b|ci\\b|install\\b|i\\b|start\\b|exec\\b|x\\b)',
    'node\\s+(--test\\b|scripts\\/|tests\\/|\\.\\/|[\\w.-]+\\.[cm]?js\\b)',
    'npx\\s',
    '(ba)?sh\\s+(scripts\\/|tests\\/|\\.\\/)',
    '\\.\\/scripts\\/',
    'cd\\s+scripts\\b',
  ].join('|') + ')',
);
const SANDBOX = '~/scripts/site-sandbox-run.sh';
const LEGAL_SNAPSHOT = '~/scripts/site-legal-snapshot.sh';
// One sandboxed command: the wrapper, its worktree argument, then the command up to the end of
// the code span or a shell separator (anything after `&&`, `;`, `|` or a redirect runs on the host).
const SANDBOXED_CMD = /~\/scripts\/site-sandbox-run\.sh\s+\S+[^\S\n]+[^`\n;&|<>]*/g;
// Placeholders such as <worktree> or <page>, whose angle brackets are not redirects.
const PLACEHOLDER = /<[\w.-]+>/g;

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function existingDocs() {
  return AGENT_DOCS.filter((rel) => fs.existsSync(path.join(ROOT, rel)));
}

function numbered(rel) {
  return read(rel).split('\n').map((line, i) => ({ rel, line, n: i + 1 }));
}

const where = ({ rel, n, line }) => `${rel}:${n}: ${line.trim()}`;

// Lines that run site code outside a sandboxed command. Only the command that follows the
// sandbox prefix is exempt, never the rest of the line.
function hostRunLines(rel) {
  return numbered(rel)
    .filter(({ line }) => RUNS_SITE_CODE.test(line.replace(SANDBOXED_CMD, ' ')))
    .map(where);
}

// Lines that send a sandbox run's output (bytes chosen by site code) into a file from the host
// shell: a host redirect follows a symlink the site committed, so it is a host file write.
function writesSandboxOutput(line) {
  const at = line.indexOf('site-sandbox-run.sh');
  if (at < 0) return false;
  const rest = line.slice(at).replace(PLACEHOLDER, '').replace(/\d?>&\d/g, '');
  return />/.test(rest) || /\|\s*(sudo\s+)?(tee|dd|cp|install|sponge)\b/.test(rest);
}

function sandboxOutputWrites(rel) {
  return numbered(rel).filter(({ line }) => writesSandboxOutput(line)).map(where);
}

test('X-023: agent-facing docs give no command that runs site code on the host (only via site-sandbox-run.sh)', () => {
  const offenders = existingDocs().flatMap(hostRunLines);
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
    // "Never run" / "**Never** use" must come before the script name, not just anywhere on the line.
    const at = l.search(/gh-safe-merge\.sh|admin\.js/);
    assert.match(l.slice(0, at), /\bnever\b\**\s+(run|use)\b/i, `mention must be a prohibition: ${l.trim()}`);
    assert.doesNotMatch(l, /\brun\s+`?scripts\/gh-safe-merge\.sh/i, `no instruction to run the old merge script: ${l.trim()}`);
  }
});

test('X-023: no doc writes sandbox output into a file from the host shell; legal snapshots go through site-legal-snapshot.sh', () => {
  const offenders = existingDocs().flatMap(sandboxOutputWrites);
  assert.deepEqual(offenders, [], `save a legal snapshot only with ${LEGAL_SNAPSHOT} <worktree> <version> <page>`);
  for (const rel of ['CLAUDE.md', 'legal-archive/README.md']) {
    assert.ok(read(rel).includes(LEGAL_SNAPSHOT), `${rel} names ${LEGAL_SNAPSHOT}`);
  }
});

test('X-023: the repo-supplied merge script scripts/gh-safe-merge.sh is gone', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts/gh-safe-merge.sh')), false,
    'scripts/gh-safe-merge.sh must not exist: merge with ~/scripts/site-safe-merge.sh on the host');
});

test('X-023: the doc lint catches quoted, bold and indirect host runs, and exempts only the sandboxed command', () => {
  const flagged = (line) => RUNS_SITE_CODE.test(line.replace(SANDBOXED_CMD, ' '));
  for (const line of [
    "run 'npm test' first",
    'run "npm run build" to refresh the sitemap',
    'then **npm test**',
    'npm run-script build',
    'npm exec eslint',
    'bash scripts/deploy.sh',
    'sh ./build.sh',
    './scripts/release.sh',
    'cd scripts && node build.js',
    '`~/scripts/site-sandbox-run.sh <worktree> node scripts/build.js` then `npm test`',
    '~/scripts/site-sandbox-run.sh <worktree> node scripts/build.js && npm test',
  ]) assert.ok(flagged(line), `should flag: ${line}`);
  for (const line of [
    '`~/scripts/site-sandbox-run.sh <worktree> npm test`',
    '~/scripts/site-sandbox-run.sh <worktree> node --test tests/agent-docs-host-safety.test.js',
    '**Never** run any other site script, `npm` script or the test runner on the host directly',
  ]) assert.ok(!flagged(line), `should not flag: ${line}`);
  // The pre-fix legal snapshot step: a host redirect of sandbox output into the worktree.
  assert.ok(writesSandboxOutput("~/scripts/site-sandbox-run.sh <worktree> sh -c 'node scripts/build.js >&2 && cat build/<page>.html' > <worktree>/legal-archive/<version>/<page>.html"));
  assert.ok(writesSandboxOutput('~/scripts/site-sandbox-run.sh <worktree> cat build/privacy.html | tee out.html'));
  assert.ok(!writesSandboxOutput('`~/scripts/site-sandbox-run.sh <worktree> node scripts/build.js`'));
});
