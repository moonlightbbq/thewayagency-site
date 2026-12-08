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
  assert.doesNotMatch(ld[1], /baseSalary|\d\s?%|\$\s?\d/);
});

test('the JobPosting says what the role is: 1099, remote, the four states', () => {
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.strictEqual(ld['@type'], 'JobPosting');
  assert.strictEqual(ld.title, 'P&C Insurance Producer');
  assert.strictEqual(ld.employmentType, 'CONTRACTOR');
  assert.strictEqual(ld.jobLocationType, 'TELECOMMUTE');
  assert.deepStrictEqual(ld.applicantLocationRequirements.map((s) => s.name), ['Kentucky', 'Indiana', 'Ohio', 'Tennessee']);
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
