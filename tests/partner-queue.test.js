/**
 * L7a-08 (security lap 2026-11): the partner page's offline referral queue
 * belongs to one partner link and one tab.
 *
 * The queue used to sit in localStorage under one fixed key with no owner and
 * no expiry: a referral partner A saved while offline was POSTed with partner
 * B's token the next time B opened /partner/ in that browser, and an item SAGE
 * rejected was resent on every visit, forever. Now it lives in sessionStorage
 * under twa_partner_queue_<first 16 hex of sha256(token)>, replays only with
 * that token, and is dropped after one hard 4xx, after 24 h, on logout and when
 * the tab opens another partner's link. The legacy shared key is deleted unsent.
 *
 * The real src/partner.html runs in jsdom with a stub SAGE.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const HTML = () => fs.readFileSync(path.join(ROOT, 'src/partner.html'), 'utf8');
const keyFor = (t) => 'twa_partner_queue_' + crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);
const PAYLOAD = { firstName: 'Test', lastName: 'Client', email: 'client@example.com', products: ['auto'], textOk: true };

/**
 * opts.session / opts.local: storage to seed before the page runs.
 * opts.refer(token, n): status for the n-th POST /refer, or 'network' to throw.
 */
function load(token, opts = {}) {
  const posts = [];
  const vc = new VirtualConsole();
  const dom = new JSDOM(HTML(), {
    url: 'https://www.thewayagency.com/partner/?token=' + encodeURIComponent(token),
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      Object.defineProperty(window, 'crypto', { value: crypto.webcrypto, configurable: true });
      window.TextEncoder = TextEncoder;
      for (const [k, v] of Object.entries(opts.session || {})) window.sessionStorage.setItem(k, v);
      for (const [k, v] of Object.entries(opts.local || {})) window.localStorage.setItem(k, v);
      window.scrollTo = () => {};
      window.fetch = async (u, o) => {
        u = String(u);
        if (/\/api\/partners\/portal\/refer\?token=/.test(u)) {
          const t = new URL(u).searchParams.get('token');
          posts.push({ token: t, body: JSON.parse(o.body) });
          const st = opts.refer ? opts.refer(t, posts.length) : 200;
          if (st === 'network') throw new TypeError('Failed to fetch');
          return { ok: st >= 200 && st < 300, status: st, json: async () => (st < 300 ? { ok: true, reference: 'R-1' } : { error: 'no' }) };
        }
        if (/\/api\/partners\/portal\?token=/.test(u)) {
          return { ok: true, status: 200, json: async () => ({ partner: { name: 'P', company: 'C' }, producer: null, total_referrals: 0, referrals: null }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      };
    },
  });
  return { dom, window: dom.window, document: dom.window.document, posts };
}

const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const item = (owner, ageMs = 0) => ({ payload: PAYLOAD, ts: Date.now() - ageMs, owner });

describe('L7a-08: offline referral queue is bound to one partner token and one tab', () => {
  test('L7a-08: a referral saved offline is queued in sessionStorage under this token\'s key, never in the shared localStorage key', async () => {
    const p = load('tok-a', { refer: () => 'network' });
    try {
      await tick();
      p.document.getElementById('p_fname').value = 'Test';
      p.document.getElementById('p_lname').value = 'Client';
      p.document.getElementById('p_email').value = 'client@example.com';
      p.document.querySelector('.product-opt[data-pid="auto"]').click();
      p.document.getElementById('refer-btn').click();
      await tick(150);
      assert.equal(p.window.localStorage.getItem('twa_partner_queue'), null, 'nothing in the shared localStorage key');
      const q = JSON.parse(p.window.sessionStorage.getItem(keyFor('tok-a')) || '[]');
      assert.equal(q.length, 1, 'queued under twa_partner_queue_<hash of tok-a>');
      assert.equal(q[0].owner, keyFor('tok-a'));
      assert.match(p.document.getElementById('refer-error').textContent, /Saved in this tab/);
    } finally { p.window.close(); }
  });

  test('L7a-08: another partner\'s queued referral is never sent with this token, and is deleted', async () => {
    const legacy = JSON.stringify([{ payload: PAYLOAD, ts: Date.now() }]);
    const p = load('tok-b', { session: { [keyFor('tok-a')]: JSON.stringify([item(keyFor('tok-a'))]) }, local: { twa_partner_queue: legacy } });
    try {
      await tick(150);
      assert.deepEqual(p.posts, [], 'no referral was POSTed with token B');
      assert.equal(p.window.sessionStorage.getItem(keyFor('tok-a')), null, 'partner A\'s queue is cleared when the tab opens B\'s link');
      assert.equal(p.window.localStorage.getItem('twa_partner_queue'), null, 'the legacy unowned queue is deleted unsent');
    } finally { p.window.close(); }
  });

  test('L7a-08: the same token replays its own item once and clears it on success', async () => {
    const p = load('tok-a', { session: { [keyFor('tok-a')]: JSON.stringify([item(keyFor('tok-a'))]) } });
    try {
      await tick(150);
      assert.equal(p.posts.length, 1);
      assert.equal(p.posts[0].token, 'tok-a');
      assert.deepEqual(p.posts[0].body, PAYLOAD);
      assert.equal(p.window.sessionStorage.getItem(keyFor('tok-a')), null);
    } finally { p.window.close(); }
  });

  test('L7a-08: one hard 4xx rejection drops the item; a 5xx or 429 keeps it for later', async () => {
    const k = keyFor('tok-a');
    const p = load('tok-a', {
      session: { [k]: JSON.stringify([item(k), item(k), item(k)]) },
      refer: (_t, n) => [400, 503, 429][n - 1],
    });
    try {
      await tick(150);
      assert.equal(p.posts.length, 3);
      assert.equal(JSON.parse(p.window.sessionStorage.getItem(k)).length, 2, 'the 400 was dropped, the 503 and 429 kept');
    } finally { p.window.close(); }
  });

  test('L7a-08: an item older than 24 h is dropped without being sent', async () => {
    const k = keyFor('tok-a');
    const p = load('tok-a', { session: { [k]: JSON.stringify([item(k, 25 * 60 * 60 * 1000)]) } });
    try {
      await tick(150);
      assert.deepEqual(p.posts, []);
      assert.equal(p.window.sessionStorage.getItem(k), null);
    } finally { p.window.close(); }
  });

  test('L7a-08: the legacy unowned queue is deleted on any /partner/ visit, with or without a token', async () => {
    const legacy = JSON.stringify([{ payload: PAYLOAD, ts: Date.now() }]);
    const p = load('', { local: { twa_partner_queue: legacy } });
    try {
      await tick(150);
      assert.deepEqual(p.posts, []);
      assert.equal(p.window.localStorage.getItem('twa_partner_queue'), null);
    } finally { p.window.close(); }
  });

  test('L7a-08: logout clears this partner\'s queue', async () => {
    const k = keyFor('tok-a');
    const p = load('tok-a', { session: { [k]: JSON.stringify([item(k)]) }, refer: () => 503 });
    try {
      await tick(150);
      assert.equal(JSON.parse(p.window.sessionStorage.getItem(k)).length, 1, 'kept after a 503');
      p.window.logoutPartner();
      await tick();
      assert.equal(p.window.sessionStorage.getItem(k), null);
    } finally { p.window.close(); }
  });
});
