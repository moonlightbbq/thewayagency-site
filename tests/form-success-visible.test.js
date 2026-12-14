/**
 * A form that hides itself after a successful send must leave its confirmation
 * showing. /contact hid #contactForm while #contact-success sat inside it, so
 * from 2026-03-28 a visitor who sent a message saw an empty "Send us a message"
 * area and could think it failed.
 *
 * 1. /contact, driven in jsdom with a stubbed Turnstile and a stubbed 200 ok:true
 *    from SAGE: the confirmation and every ancestor of it are displayed, the
 *    filled form is not, and focus moves to the confirmation heading.
 * 2. Every form whose success path hides an element (contact, both giveaways,
 *    careers apply, the partner referral, intake's quick and full quote and its
 *    agent takeover): the success element is not inside anything that path hides.
 *
 * No network; synthetic values only.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UUID = '0b6f3c2e-1d4a-4e8b-9a7c-5f2e8d1c3b4a';

// The nearest element (the element itself included) that is not displayed.
function hiddenAt(w, el) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.hidden || n.style.display === 'none' || w.getComputedStyle(n).display === 'none') return n;
  }
  return null;
}
const label = (n) => (n ? `<${n.tagName.toLowerCase()}${n.id ? ' id="' + n.id + '"' : ''}>` : 'nothing');

async function sendContact(subject) {
  const scrolled = [];
  const dom = new JSDOM(read('src/pages/contact.html'), {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/contact',
    beforeParse(w) {
      w.dataLayer = [];
      w.fetch = (_u, opts = {}) => {
        if (opts.method === 'POST') {
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, reference: 'QZ123', sessionId: UUID }) });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      // A loaded Turnstile that answers at once.
      w.turnstile = { render(_el, opts) { setTimeout(() => opts.callback('test-token-test-token-test-token'), 0); return 'w1'; }, reset() {} };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      w.scrollTo = () => {};
      w.Element.prototype.scrollIntoView = function () { scrolled.push(this.id); };
    },
  });
  const w = dom.window, d = w.document;
  d.getElementById('c_fname').value = 'Qzfirst';
  d.getElementById('c_lname').value = 'Qzlast';
  d.getElementById('c_email').value = 'qz.visible@example.com';
  d.getElementById('c_phone').value = '(555) 555-0144';
  d.getElementById('subject').value = subject;
  d.getElementById('contactForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await sleep(350);
  return { w, d, scrolled };
}

describe('/contact: the confirmation shows after a successful send', () => {
  for (const subject of ['quote', 'billing']) {
    test(`${subject}: the confirmation and all its ancestors are displayed; the form is not`, async () => {
      const { w, d, scrolled } = await sendContact(subject);
      try {
        const form = d.getElementById('contactForm');
        const success = d.getElementById('contact-success');
        assert.equal(form.style.display, 'none', 'the filled form should be hidden after a send');
        assert.equal(success.style.display, 'block');
        const blocker = hiddenAt(w, success);
        assert.equal(blocker, null, `#contact-success is hidden by ${label(blocker)}`);
        assert.equal(form.contains(success), false, '#contact-success must not sit inside #contactForm');
        assert.match(d.getElementById('contact-success-msg').textContent, /^Thanks, Qzfirst! .* Ref: #QZ123$/);
        assert.equal(d.activeElement && d.activeElement.id, 'contact-success-heading', 'focus moves to the confirmation heading');
        assert.ok(scrolled.includes('contact-success'), 'the confirmation is scrolled into view');
      } finally { w.close(); }
    });
  }

  test('the confirmation is masked from session recordings and its heading reads the thanks line', () => {
    const dom = new JSDOM(read('src/pages/contact.html'));
    const d = dom.window.document;
    // It carries the visitor's first name and SAGE reference (TRUST-12, as /intake/ masks its own).
    assert.equal(d.getElementById('contact-success').getAttribute('data-clarity-mask'), 'True');
    assert.equal(d.getElementById('contact-success-heading').getAttribute('aria-describedby'), 'contact-success-msg');
    dom.window.close();
  });

  test('the error box stays inside the form, so a refused send still shows it next to the fields', () => {
    const dom = new JSDOM(read('src/pages/contact.html'));
    const d = dom.window.document;
    assert.ok(d.getElementById('contactForm').contains(d.getElementById('contact-error')));
    dom.window.close();
  });
});

// Each success path: the elements it hides, and the element it then shows.
const SUCCESS_PATHS = [
  { page: 'src/pages/contact.html', hides: ['#contactForm'], shows: '#contact-success' },
  { page: 'src/pages/snowball-2026.html', hides: ['#giveawayForm', '#sb-form-title'], shows: '#giveaway-success' },
  { page: 'src/pages/boogi-bliss-advent-2026.html', hides: ['#giveawayForm', '#bb-form-title'], shows: '#giveaway-success' },
  { page: 'src/pages/about/careers/apply.html', hides: ['#apply-form-wrapper'], shows: '#apply-success' },
  { page: 'src/partner.html', hides: ['#refer-form'], shows: '#refer-success' },
  { page: 'src/intake.html', hides: ['#step-1', '#step-2', '#step-3', '#step-4', '#progress-wrap', '#time-estimate'], shows: '#step-confirm' },
  { page: 'src/intake.html', hides: ['#step-1', '#step-2', '#step-3', '#step-4', '#step-confirm', '#progress-wrap', '#time-estimate'], shows: '#step-takeover' },
];

describe('every form that hides itself on success leaves its confirmation outside what it hides', () => {
  for (const { page, hides, shows } of SUCCESS_PATHS) {
    test(`${page}: ${shows} is not inside ${hides.join(', ')}`, () => {
      const dom = new JSDOM(read(page));
      const d = dom.window.document;
      try {
        const success = d.querySelector(shows);
        assert.ok(success, `${shows} is missing from ${page}`);
        for (const sel of hides) {
          const hidden = d.querySelector(sel);
          assert.ok(hidden, `${sel} is missing from ${page}`);
          assert.equal(hidden.contains(success), false, `${shows} sits inside ${sel}, which the success path hides`);
        }
      } finally { dom.window.close(); }
    });
  }
});
