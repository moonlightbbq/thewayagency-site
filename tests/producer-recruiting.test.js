'use strict';
// P&C producer recruiting page (/about/careers/pc-insurance-agent, short link
// /join). Owner decisions 2026-12-08: P&C producers only, licensed or new to
// insurance; independent (1099); anywhere in KY, IN, OH and TN; licensing
// costs reimbursed once hired; a mix of agency leads and the producer's own
// book; pay kept vague (no rates or amounts, ever: producer pay is private).
// Reads source files only; never builds.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = read('src/pages/about/careers/pc-insurance-agent.html');
const apply = read('src/pages/about/careers/apply.html');
const visible = html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');

test('no pay figure anywhere on the page: no percentages, no dollar amounts', () => {
  assert.doesNotMatch(visible, /\d\s?%|\$\s?\d|percent/i);
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(ld);
  assert.doesNotMatch(ld[1].replace('100% remote', ''), /baseSalary|\d\s?%|\$\s?\d/);
});

test('the JobPosting says what the role is: 1099, remote, the four states', () => {
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.strictEqual(ld['@type'], 'JobPosting');
  assert.strictEqual(ld.title, 'P&C Insurance Producer');
  assert.strictEqual(ld.employmentType, 'CONTRACTOR');
  assert.strictEqual(ld.jobLocationType, 'TELECOMMUTE');
  assert.deepStrictEqual(ld.applicantLocationRequirements.map((s) => s.name), ['Kentucky, USA', 'Indiana, USA', 'Ohio, USA', 'Tennessee, USA']);
  assert.match(visible, /Independent \(1099\)/);
  assert.doesNotMatch(visible, /Full-Time|full-time employee|W-2/i);
});

test('licensing is reimbursed once you join (not paid up front)', () => {
  assert.match(visible, /licensing costs reimbursed once you join/i);
  assert.doesNotMatch(visible, /we pay (for )?your licens|free licens/i);
});

test('every apply link preselects the P&C option that the apply form really has', () => {
  const links = html.match(/href="\/about\/careers\/apply[^"]*"/g) || [];
  assert.ok(links.length >= 3);
  for (const l of links) assert.strictEqual(l, 'href="/about/careers/apply?position=P%26C%20Insurance%20Agent"');
  assert.match(apply, /<option value="P&amp;C Insurance Agent">/);
});

test('the short link and the sitemap point at the page', () => {
  assert.match(read('_redirects'), /^\/join \/about\/careers\/pc-insurance-agent 302$/m);
  const { HELD_FOR_OWNER } = require('../scripts/builders/sitemap');
  assert.ok(!HELD_FOR_OWNER.has('/about/careers/pc-insurance-agent'));
});

test('the "Is this you?" quiz: five toggle buttons and a live result', () => {
  assert.strictEqual((html.match(/<button type="button" class="rc-fit__item" aria-pressed="false">/g) || []).length, 5);
  assert.match(html, /<p class="rc-fit__result" id="rc-fit-result" aria-live="polite">/);
});

test('share card exists and is wired in', () => {
  assert.ok(fs.statSync(path.join(ROOT, 'src/assets/images/og-careers-producer-2026.jpg')).size > 10000);
  assert.match(html, /<meta property="og:image" content="https:\/\/www\.thewayagency\.com\/src\/assets\/images\/og-careers-producer-2026\.jpg">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/www\.thewayagency\.com\/src\/assets\/images\/og-careers-producer-2026\.jpg">/);
});

test('every call link has a text link to the same number', () => {
  const tel = (html.match(/href="tel:\+15024135335"/g) || []).length;
  const sms = (html.match(/href="sms:\+15024135335"/g) || []).length;
  assert.ok(tel >= 1 && sms >= tel);
});

// Owner 12/08 on the first draft: "it seems like an ad for sage and a workday
// like we tell them what to do." The page leads with who we are; SAGE is one
// supporting line; no scripted schedule for an independent producer.
test('values first: SAGE is one supporting line, never the headline', () => {
  assert.match(html, /<h1>Do insurance <span>the right way\.<\/span><\/h1>/);
  assert.strictEqual((visible.match(/SAGE/g) || []).length, 1);
  assert.doesNotMatch(visible, /busywork|day in the life/i);
  // No clock times telling a 1099 producer how to spend the day.
  const main = /<main[\s\S]*?<\/main>/.exec(html)[0];
  assert.doesNotMatch(main, /\b\d{1,2}:\d{2}\s?(AM|PM)\b/);
  assert.match(visible, /Will you tell me how to run my day\?/);
  // Who we are comes before what the job pays.
  assert.ok(html.indexOf('id="who"') < html.indexOf('id="pay"'));
  assert.ok(html.indexOf('id="why"') < html.indexOf('id="pay"'));
});

test('the promise card shows the agency logo at its declared size', () => {
  assert.match(html, /<aside class="rc-promise" aria-label="Our promise to every client">\s*<img src="\/src\/assets\/images\/logo-horizontal-2x\.png" alt="The Way Agency" width="203" height="40">/);
});

// The form in front of the page (12/22): a refused application used to show a
// fixed "Something went wrong" and keep its used security token, so the second
// try was refused too; and it promised 5MB when SAGE took far less.
test('apply form: a failed submit shows the reason and asks for a fresh security token', () => {
  const fn = /function submitFailed\(msg\) \{([\s\S]*?)\n    \}/.exec(apply);
  assert.ok(fn);
  assert.match(fn[1], /turnstile\.reset\(turnstileWidgetId\)/);
  assert.match(fn[1], /turnstileToken = null/);
  assert.match(apply, /catch\(err\) \{\s*submitFailed\(\(err && err\.shown\)/);
  assert.strictEqual((apply.match(/submitBtn\.disabled = false/g) || []).length, 1, 'every failure goes through submitFailed');
});

test('apply form: the resume limit it states is the one it enforces', () => {
  assert.match(apply, /MAX_FILE_SIZE = 3 \* 1024 \* 1024/);
  assert.match(apply, /3MB max/);
  assert.doesNotMatch(apply, /5 ?MB/);
});

test('apply form: licence and state are optional, and asked of producers only', () => {
  assert.match(apply, /id="apply-producer-fields" hidden>/);
  assert.match(apply, /if \(isProducerRole\(\)\) \{\s*payload\.licenseStatus/);
  assert.deepStrictEqual([...apply.matchAll(/<option value="(licensed|studying|not_yet|KY|IN|OH|TN|other)">/g)].map((m) => m[1]),
    ['licensed', 'studying', 'not_yet', 'KY', 'IN', 'OH', 'TN', 'other']);
  assert.doesNotMatch(apply, /<select id="apply-(?:license|state)"[^>]*required/);
});
