/**
 * L7a-02 (security lap 2026-11): the partner Referral Card never carries the
 * partner's access token.
 *
 * Its QR code encoded https://thewayagency.com/partner?token=<access token>, a
 * credential SAGE accepts on its own, on a card meant to be handed out. The
 * card now has no QR code until SAGE returns a non-credential code for the
 * partner (see the comment above loadReferralCard in src/partner.html), and it
 * loads no script from cdn.jsdelivr.net.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const TOKEN = 'tok-card-aaaa';

describe('L7a-02: the referral card holds no credential', () => {
  test('L7a-02: the rendered, printed and downloadable card never contains the access token, and no CDN QR script loads', async () => {
    const writes = [];
    const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'src/partner.html'), 'utf8'), {
      url: 'https://www.thewayagency.com/partner/?token=' + TOKEN,
      runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
      beforeParse(window) {
        window.scrollTo = () => {};
        window.open = () => ({ document: { write: (h) => writes.push(h), close() {} }, print() {} });
        window.fetch = async (u) => ({ ok: true, status: 200, json: async () => (/\/api\/partners\/portal\?token=/.test(String(u))
          ? { partner: { name: 'P', company: 'C' }, producer: null, total_referrals: 0, referrals: null } : {}) });
      },
    });
    const { window } = dom;
    try {
      for (let i = 0; i < 100 && !window.document.getElementById('header-partner-name').textContent; i++) await new Promise((r) => setTimeout(r, 10));
      window.showView('card');
      await new Promise((r) => setTimeout(r, 50));
      const card = window.document.getElementById('ref-card-printable');
      assert.ok(card, 'the card rendered');
      assert.ok(!card.outerHTML.includes(TOKEN), 'the token is not in the card');
      assert.equal(card.querySelectorAll('canvas').length, 0, 'no QR canvas (nothing non-credential to encode yet)');
      const scripts = [...window.document.querySelectorAll('script[src]')].map((s) => s.src);
      assert.ok(!scripts.some((s) => /jsdelivr/.test(s)), `no CDN script: ${scripts.join(', ')}`);
      window.printReferralCard();
      assert.ok(writes.length > 0, 'the print window was written');
      assert.ok(!writes.join('').includes(TOKEN), 'the printed card has no token');
    } finally { window.close(); }
  });

  test('L7a-02: no code path builds a partner-portal URL with the token for the card', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/partner.html'), 'utf8');
    assert.doesNotMatch(src, /partner\?token='\s*\+\s*TOKEN/);
    assert.doesNotMatch(src, /\.src\s*=\s*'https:\/\/cdn\.jsdelivr\.net/);
  });
});
