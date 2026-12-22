'use strict';
// BooGi Bliss advent calendar giveaway (/boogi-bliss-advent-2026). The form
// posts to SAGE /api/intake/giveaway with campaign 'boogi-bliss-advent-2026';
// SAGE's GIVEAWAYS entry closes at 2026-12-11T14:00:00Z (9:00 AM ET Fri 12/11),
// and the page hides its form at the same instant. Reads the source page only;
// never builds.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'boogi-bliss-advent-2026.html'), 'utf8');
const assets = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'builders', 'assets.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'app.js'), 'utf8');
const visible = html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '');

test('the page is built as a root page and stays noindex', () => {
  assert.match(assets, /'boogi-bliss-advent-2026\.html'/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.thewayagency\.com\/boogi-bliss-advent-2026">/);
});

test('the form posts the boogi-bliss-advent-2026 campaign to the giveaway endpoint', () => {
  assert.match(html, /<form id="giveawayForm"/);
  assert.match(html, /fetch\('https:\/\/sage\.thewayagency\.com\/api\/intake\/giveaway'/);
  assert.match(html, /campaign: 'boogi-bliss-advent-2026', page: '\/boogi-bliss-advent-2026'/);
  assert.match(html, /conversion_source: 'boogi-bliss-advent-2026'/);
  // Turnstile loads on the first use of the form (SEO-04).
  assert.match(html, /TWA_TURNSTILE\.loadOnFirstUse\(form, initTurnstile\)/);
  // Nothing left over from the page it was copied from.
  assert.doesNotMatch(html, /snowball|_sbTurnstile|sb-count|sb-form-title/i);
});

test('the page uses the site Turnstile key, and the placeholders are filled', () => {
  const page = /var TURNSTILE_KEY = '([^']+)';/.exec(html);
  const site = /turnstileSiteKey: '([^']+)'/.exec(app);
  assert.ok(page && site);
  assert.strictEqual(page[1], site[1]);
  assert.doesNotMatch(html, /__TURNSTILE_SITE_KEY__|<!--NAV-->|<!--FOOTER-->|<!--DOORS-->/);
});

test('the page closes at the same instant as SAGE (9:00 AM ET Fri 2026-12-11)', () => {
  assert.match(html, /var CLOSES_AT = Date\.parse\('2026-12-11T14:00:00Z'\);/);
  const t = Date.parse('2026-12-11T14:00:00Z');
  assert.strictEqual(new Date(t - 1).toLocaleString('en-US', { timeZone: 'America/New_York' }), '12/11/2026, 8:59:59 AM');
  assert.strictEqual(new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York' }), '12/11/2026, 9:00:00 AM');
  assert.match(html, /Entries must be received before 9:00 AM Eastern Time on Friday, December 11, 2026\./);
  assert.match(html, /Entries closed at 9:00 AM Eastern Time on Friday, December 11, 2026\./);
  // Never the 11:59 PM wording of the earlier giveaways.
  assert.doesNotMatch(html, /11:59/);
});

test('the prize, delivery and eligibility agree everywhere', () => {
  assert.match(html, /One \(1\) BooGi Bliss advent calendar: twelve \(12\) scoops of BooGi Bliss handcrafted ice cream, gift-wrapped\./);
  assert.match(html, /delivered by BooGi Bliss to the winner's address in Daviess County, Kentucky on Friday, December 11, 2026/);
  assert.match(html, /Open to individuals 18 years of age or older at the time of entry who can receive delivery of the prize at an address in Daviess County, Kentucky\./);
  assert.match(html, /Employees of The Way Agency and of BooGi Bliss LLC, and their immediate family members, are not eligible to win\./);
  // Daviess County only (owner, 12/08): no state list as eligibility.
  assert.doesNotMatch(visible, /\b(Indiana|Tennessee|Ohio residents)\b/);
  // No price or retail value on the page.
  assert.doesNotMatch(visible, /\$\s?\d|retail value/i);
  // The entrant confirms the delivery area before the form sends.
  assert.match(html, /<input type="checkbox" id="g_eligible" required>/);
  assert.match(html, /if \(!document\.getElementById\('g_eligible'\)\.checked\) \{ showErr\(/);
});

test('twelve doors, each a button that opens to a scoop', () => {
  const doors = html.match(/<li class="bb-door"><button type="button" aria-pressed="false" aria-label="Door (\d+): open to peek at the scoop inside">/g) || [];
  assert.strictEqual(doors.length, 12);
  for (let i = 1; i <= 12; i++) assert.match(html, new RegExp(`<span class="bb-door__front"><b>${i}</b></span>`));
  assert.match(html, /<symbol id="bb-scoop" viewBox="0 0 64 64">/);
  assert.match(html, /b\.setAttribute\('aria-pressed', open \? 'true' : 'false'\);/);
});

test('every call link has a text link to the same number', () => {
  const tel = (html.match(/href="tel:\+15024135335"/g) || []).length;
  const sms = (html.match(/href="sms:\+15024135335"/g) || []).length;
  assert.ok(tel >= 1);
  assert.strictEqual(sms, tel);
  assert.deepStrictEqual(html.match(/href="(?:tel|sms):(?!\+15024135335")[^"]*"/g), null);
});

test('BooGi Bliss logo and the share card exist and are wired in', () => {
  const img = (f) => path.join(__dirname, '..', 'src', 'assets', 'images', f);
  for (const f of ['partners/boogi-bliss-logo.webp', 'partners/boogi-bliss-logo.png', 'og-boogi-bliss-advent-2026.jpg']) {
    assert.ok(fs.statSync(img(f)).size > 1000, f);
  }
  assert.match(html, /<source srcset="\/src\/assets\/images\/partners\/boogi-bliss-logo\.webp" type="image\/webp">/);
  assert.match(html, /<img class="bb-logo" src="\/src\/assets\/images\/partners\/boogi-bliss-logo\.png" alt="BooGi Bliss Hand Crafted Ice Cream"/);
  assert.match(html, /<meta property="og:image" content="https:\/\/www\.thewayagency\.com\/src\/assets\/images\/og-boogi-bliss-advent-2026\.jpg">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/www\.thewayagency\.com\/src\/assets\/images\/og-boogi-bliss-advent-2026\.jpg">/);
});

test('the countdown starts hidden (no-JS visitors never see zeros) and stops at the close', () => {
  assert.match(html, /<div class="bb-count__wrap" id="bb-count" hidden>/);
  assert.match(html, /if \(left <= 0\) \{ showEnded\(\); return false; \}/);
  assert.match(html, /if \(tick\(\)\) \{\n\s*countEl\.hidden = false;/);
});

test('a confirmed entry keeps its confirmation past the close', () => {
  assert.match(html, /function showEnded\(\) \{\n\s*stopCountdown\(\);\n\s*if \(entered\) return;/);
  assert.match(html, /entered = true;\n\s*stopCountdown\(\);/);
});
