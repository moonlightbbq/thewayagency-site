#!/usr/bin/env node
/**
 * Real-browser check of the strict CSP on the PII pages (security lap 2026-11,
 * L7a-06). Serves build/ on 127.0.0.1 with the headers build/_headers gives
 * each path (repeated header names joined with ", " as Cloudflare Pages does,
 * so the site-wide and the strict policy both apply), loads /portal/,
 * /partner/, /login and /intake/ in headless Chromium, drives the parts of each
 * page that build markup and wire listeners, and fails on any CSP violation.
 *
 * Offline by design: every request off 127.0.0.1 is answered by a stub (SAGE
 * API) or aborted (fonts, Maps, tags). A CSP check happens before the request
 * is made, so a blocked host still reports a violation.
 *
 *   node scripts/build.js && node scripts/check-pii-csp-browser.js
 *   PLAYWRIGHT_DIR=/path/to/node_modules node scripts/check-pii-csp-browser.js
 *   ... --gtm-file <saved gtm.js>   serve a saved GTM container for /intake/
 *                                   (checks its Custom HTML tags; no request
 *                                   leaves this machine)
 *
 * Playwright is not a dependency of this repo, so this is a manual check, not
 * part of npm test or CI. Exit 0: no violation. Exit 1: violations. Exit 2:
 * could not run (no Playwright, no build).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const SAGE = 'https://sage.thewayagency.com';
const SITE_ORIGIN = 'https://www.thewayagency.com';

function loadPlaywright() {
  const tries = [process.env.PLAYWRIGHT_DIR && path.join(process.env.PLAYWRIGHT_DIR, 'playwright'), 'playwright'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch { /* next */ } }
  return null;
}

/** [{ pattern, headers: [[name, value]] }] from a _headers file. */
function parseHeaders(text) {
  const rules = [];
  let cur = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\S/.test(line)) { cur = { pattern: line.trim(), headers: [] }; rules.push(cur); continue; }
    const m = /^\s+([^:]+):\s*(.*)$/.exec(line);
    if (m && cur) cur.headers.push([m[1].trim(), m[2].trim()]);
  }
  return rules;
}
function matches(pattern, p) {
  if (pattern.endsWith('*')) return p.startsWith(pattern.slice(0, -1));
  return p === pattern;
}
function headersFor(rules, urlPath) {
  const out = {};
  for (const r of rules) {
    if (!matches(r.pattern, urlPath)) continue;
    for (const [k, v] of r.headers) {
      const key = k.toLowerCase();
      out[key] = out[key] ? `${out[key]}, ${v}` : v;
    }
  }
  return out;
}

const PAGE_FILES = { '/portal/': 'portal/index.html', '/partner/': 'partner/index.html', '/login': 'login.html', '/intake/': 'intake/index.html' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

function serve(rules) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    // Stand-in for Cloudflare's same-origin Google tag gateway, which serves
    // anyone's container at /c5b0/gtm.js?id=GTM-<any>: if it runs, it records
    // where (an attacker's container could read history.state.twa_t).
    if (u.pathname.startsWith('/c5b0/')) {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end('try{var w=window.top||window;(w.__c5b0ran=w.__c5b0ran||[]).push(location.href)}catch(e){}');
      return;
    }
    let file = PAGE_FILES[u.pathname] || decodeURIComponent(u.pathname).replace(/^\/+/, '');
    const full = path.join(BUILD, file);
    if (!full.startsWith(BUILD) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    const h = headersFor(rules, u.pathname);
    delete h['strict-transport-security'];
    // The strict policies name same-origin scripts by full URL on the live
    // origin; here the pages are served from 127.0.0.1.
    if (h['content-security-policy']) h['content-security-policy'] = h['content-security-policy'].split(SITE_ORIGIN).join('http://' + req.headers.host);
    h['content-type'] = TYPES[path.extname(full)] || 'application/octet-stream';
    res.writeHead(200, h);
    res.end(fs.readFileSync(full));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

const PARTNER = {
  partner: { name: 'Pat Partner', company: 'Partner Co' }, producer: { name: 'Avery Agent', title: 'Producer', phone: '5025550100', email: 'agent@example.com' },
  total_referrals: 1,
  referrals: [{ id: 'sub-1', reference: 'R-1', status: 'quoted', customer_name: 'Test Client', products: ['Auto'], created_at: new Date().toISOString() }],
};
const TRACKER = {
  customer_name: 'Test Client', reference: 'R-1', products: ['Auto'], status: 'quoted', is_terminal: false,
  milestones: [{ key: 'received', label: 'Received', reached: true }, { key: 'quoted', label: 'Quoted', reached: true }, { key: 'bound', label: 'Bound', reached: false }],
  assigned_to: 'Avery', last_activity: 'Quoted', timeline: [{ date: '2026-01-01', summary: 'Received' }],
};
function sageStub(u, portalConfig) {
  const p = u.pathname;
  if (p === '/api/portal/tok-browser-aaaa') return portalConfig;
  if (p.startsWith('/api/partners/portal/referrals/')) return TRACKER;
  if (p === '/api/partners/portal') return PARTNER;
  return {};
}

async function main() {
  const gtmIdx = process.argv.indexOf('--gtm-file');
  const gtmFile = gtmIdx > 0 ? process.argv[gtmIdx + 1] : null;
  const pw = loadPlaywright();
  if (!pw) { console.error('check-pii-csp-browser: Playwright not found (set PLAYWRIGHT_DIR to a node_modules that has it)'); process.exit(2); }
  if (!fs.existsSync(path.join(BUILD, '_headers'))) { console.error('check-pii-csp-browser: build/ missing; run node scripts/build.js'); process.exit(2); }
  const rules = parseHeaders(fs.readFileSync(path.join(BUILD, '_headers'), 'utf8'));
  const server = await serve(rules);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await pw.chromium.launch();
  const violations = [];
  const errors = [];
  let portalConfig = null;

  // Inject the tag-gateway script the way an HTML injection would: a script
  // element in the page, and an <iframe srcdoc> (it inherits the page's policy;
  // frame-src does not cover srcdoc). Returns where it ran and its violations.
  async function probeGateway(page) {
    await page.evaluate(() => {
      const s = document.createElement('script');
      s.src = '/c5b0/gtm.js?id=GTM-PROBE';
      document.body.appendChild(s);
      const f = document.createElement('iframe');
      f.srcdoc = '<script src="/c5b0/gtm.js?id=GTM-PROBE"><\/script>';
      document.body.appendChild(f);
    });
    await page.waitForTimeout(600);
    return (await page.evaluate(() => window.__c5b0ran || [])) || [];
  }

  async function open(urlPath, label, drive, initScript, opts = {}) {
    const ctx = await browser.newContext();
    if (initScript) await ctx.addInitScript(initScript);
    await ctx.addInitScript(() => {
      window.__cspv = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__cspv.push(`${e.violatedDirective} blocked ${e.blockedURI || '(inline)'} ${e.sourceFile ? 'at ' + e.sourceFile + ':' + e.lineNumber : ''} sample=${(e.sample || '').slice(0, 60)}`));
    });
    await ctx.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.origin === origin) return route.continue();
      if (u.origin === SAGE) {
        const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        return route.fulfill({ status: 200, headers, body: JSON.stringify(sageStub(u, portalConfig)) });
      }
      if (gtmFile && u.hostname === 'www.googletagmanager.com' && u.pathname === '/gtm.js') {
        return route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: fs.readFileSync(gtmFile) });
      }
      return route.abort();
    });
    const page = await ctx.newPage();
    const consoleCsp = [];
    page.on('console', (m) => { if (/Content Security Policy|Refused to (execute|load|connect|apply|frame)/i.test(m.text())) consoleCsp.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    await page.goto(origin + urlPath, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    let steps = [];
    try { steps = (await drive(page)) || []; } catch (e) { errors.push(`${label}: drive failed: ${e.message}`); }
    await page.waitForTimeout(400);
    let probe = '';
    if (opts.probe) {
      const ran = await probeGateway(page);
      if (opts.probe === 'blocked') {
        if (ran.length) violations.push(`${label}: the /c5b0/ tag gateway script RAN (${ran.length}x): 'self' or a path source admits it`);
        probe = ran.length ? `/c5b0/ gateway RAN ${ran.length}x` : '/c5b0/ gateway blocked (page and srcdoc iframe)';
      } else probe = `/c5b0/ gateway ${ran.length ? 'runs' : 'blocked'} (known limit: ${opts.probe})`;
    }
    const csp = (await page.evaluate(() => window.__cspv)) || [];
    // The probe's own blocked loads are expected reports, not page faults.
    const all = [...new Set([...csp, ...consoleCsp])].filter((v) => !(opts.probe && /\/c5b0\/|GTM-PROBE/.test(v)));
    for (const v of all) violations.push(`${label}: ${v}`);
    if (probe) steps.push(probe);
    const policies = (await (await page.request.get(origin + urlPath)).headers())['content-security-policy'] || '';
    console.log(`${all.length ? '✗' : '✓'} ${label}: ${all.length} CSP violation(s); ${policies.split(/,\s*(?=default-src)/).length} policies enforced; ${steps.join('; ')}`);
    await ctx.close();
  }

  // Portal: a missing_fields form (text + select), typing, Continue, review, Back.
  portalConfig = { mode: 'missing_fields', fields_requested: ['Year Built', 'Construction Type', 'Pool Fence Height'], customer: { firstName: 'Test' } };
  await open('/portal/?t=tok-browser-aaaa', '/portal/ (missing_fields)', async (page) => {
    await page.fill('#f_ho_year', '1990');
    await page.selectOption('#f_ho_const', 'Brick');
    await page.locator('#f_pool_fence_height').focus();
    await page.locator('#f_ho_year').focus();
    await page.click('[data-action="next-step"]');
    await page.waitForSelector('.review-row');
    const review = await page.locator('.review-value').allTextContents();
    await page.click('[data-action="prev-step"]');
    await page.click('#system-banner', { force: true }).catch(() => {});
    return [`review shows ${JSON.stringify(review)}`];
  }, null, { probe: 'blocked' });
  portalConfig = { mode: 'document_upload', customer: { firstName: 'Test' } };
  await open('/portal/?t=tok-browser-aaaa', '/portal/ (document_upload)', async (page) => {
    await page.waitForSelector('#upload-zone');
    return ['upload page rendered'];
  });

  // Partner: signed-in history, tracker, referral card, form controls.
  await open('/partner/?token=tok-browser-aaaa', '/partner/', async (page) => {
    await page.waitForSelector('#logged-in-nav', { state: 'visible' });
    await page.click('.product-opt[data-pid="homeowners"]');
    await page.fill('#p_phone', '5025550100');
    const textPref = await page.isVisible('#text-pref');
    await page.click('[data-action="toggle-text-ok"]');
    await page.fill('#p_need_by', '12312030');
    await page.click('[data-view="history"]');
    await page.waitForSelector('.referral-card');
    await page.selectOption('.history-sort', 'status');
    await page.click('.referral-card');
    await page.waitForSelector('.tracker-header');
    await page.click('.tracker-back');
    await page.click('[data-view="card"]');
    await page.waitForSelector('#ref-card-printable');
    const needBy = await page.inputValue('#p_need_by');
    return [`text pref shown=${textPref}`, `need-by formatted=${needBy}`, 'history, tracker and card rendered'];
  }, () => { try { localStorage.setItem('twa_partner_session_tok-browser-aaaa', 'sess-aaaa'); } catch { /* */ } }, { probe: 'blocked' });

  await open('/login', '/login', async (page) => {
    const n = await page.locator('main form, main input').count();
    return [`${n} form controls in <main>`];
  }, null, { probe: 'blocked' });

  await open('/intake/', '/intake/', async (page) => {
    await page.waitForSelector('#i_address', { state: 'attached' });
    await page.fill('#i_address', '1 Main');
    if (!gtmFile) return ['GTM aborted (offline)'];
    await page.waitForTimeout(1500);
    const fbq = await page.evaluate(() => typeof window.fbq);
    return [`GTM container served from --gtm-file; its Custom HTML tag ran: window.fbq is ${fbq}`];
  }, null, { probe: "/intake/ keeps 'self' and googletagmanager.com, owner decision CONV-02" });

  await browser.close();
  server.close();
  if (errors.length) { console.log('\nPage errors (reported, not failing):'); errors.forEach((e) => console.log('  - ' + e)); }
  if (violations.length) {
    console.log('\nCSP violations:');
    violations.forEach((v) => console.log('  - ' + v));
    process.exit(1);
  }
  console.log('\nNo CSP violation on the PII pages.');
}

main().catch((e) => { console.error(e); process.exit(2); });
