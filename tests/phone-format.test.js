/**
 * The site's one phone rule (leads W2, 2026-12-11) and the address autosave
 * timing on /intake/ (leads W1, site half).
 *
 * Phone: every mask used to keep the first 10 digits, so "1 270 555 0142"
 * (typed, pasted, or autofilled as +1) became "(127) 055-5014", a wrong number
 * that still passed validation. Now TWA.formatPhone (src/js/attribution.js)
 * drops a leading country-code 1 from an 11-digit entry, never cuts a longer
 * one, and TWA.isValidPhone refuses an area code or exchange that starts with
 * 0 or 1. The token pages (portal.html, partner.html) carry byte-identical
 * copies of that block, held to the same table here.
 *
 * Address: the home address line autosaves on blur or a Places pick, never on
 * a keystroke, and a save that some other field's timer fires mid-typing sends
 * the address as it stood at the last blur or pick (SAGE kept the first saved
 * fragment).
 *
 * Drives the real src/intake.html and the real app.js bundle in jsdom; every
 * fetch is answered locally (nothing reaches SAGE). Synthetic values only
 * (555 numbers, example.com).
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ATTR = read('src/js/attribution.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── The rule, as a table ────────────────────────────────────────────────────
// [input, formatted, valid]
const TABLE = [
  ['1 (270) 555-0142', '(270) 555-0142', true],
  ['+1 270 555 0142', '(270) 555-0142', true],
  ['+12705550142', '(270) 555-0142', true],
  ['12705550142', '(270) 555-0142', true],
  ['270-555-0142', '(270) 555-0142', true],
  ['(270) 555-0142', '(270) 555-0142', true],
  ['2705550142', '(270) 555-0142', true],
  // Longer entries keep every digit (no silent cut) and are refused.
  ['270555014299', '270555014299', false],
  ['+44 20 7946 0958', '442079460958', false],
  ['27055501423', '27055501423', false],
  // A 1xx or 0xx area code, or a 1xx/0xx exchange, is not a US number.
  ['(127) 055-5014', '1 (270) 555-014', false],
  ['1270555014', '1 (270) 555-014', false],
  ['(027) 555-0142', '(027) 555-0142', false],
  ['(270) 155-0142', '(270) 155-0142', false],
  ['(270) 055-0142', '(270) 055-0142', false],
  ['11234567890', '1 (234) 567-890', false],
  // Partial entries while typing.
  ['', '', false],
  ['1', '1', false],
  ['12', '1 2', false],
  ['1270', '1 270', false],
  ['12705', '1 (270) 5', false],
  ['270', '270', false],
  ['2705', '(270) 5', false],
  ['270555', '(270) 555', false],
  ['2705550', '(270) 555-0', false],
];

function blockOf(src, file) {
  const a = src.indexOf('/* phone-rule:start */');
  const b = src.indexOf('/* phone-rule:end */');
  assert.ok(a !== -1 && b > a, `${file} carries the phone-rule block`);
  return src.slice(a, b + '/* phone-rule:end */'.length);
}
const COPIES = {
  'src/js/attribution.js': blockOf(ATTR, 'src/js/attribution.js'),
  'src/portal.html': blockOf(read('src/portal.html'), 'src/portal.html'),
  'src/partner.html': blockOf(read('src/partner.html'), 'src/partner.html'),
};
const rule = (block) => vm.runInNewContext(`${block}\n;({ formatPhone, isValidPhone })`);

describe('one phone rule (src/js/attribution.js and the token-page copies)', () => {
  test('portal.html and partner.html carry the same block as attribution.js', () => {
    const norm = (b) => b.split('\n').map((l) => l.trim()).join('\n');
    const want = norm(COPIES['src/js/attribution.js']);
    for (const f of ['src/portal.html', 'src/partner.html']) assert.equal(norm(COPIES[f]), want, f);
  });

  for (const [file, block] of Object.entries(COPIES)) {
    test(`${file}: formats and validates every row of the table`, () => {
      const { formatPhone, isValidPhone } = rule(block);
      for (const [input, formatted, valid] of TABLE) {
        assert.equal(formatPhone(input), formatted, `formatPhone(${JSON.stringify(input)})`);
        assert.equal(isValidPhone(input), valid, `isValidPhone(${JSON.stringify(input)})`);
      }
    });
  }

  test('formatting is stable: a formatted value formats to itself', () => {
    const { formatPhone } = rule(COPIES['src/js/attribution.js']);
    for (const [, formatted] of TABLE) assert.equal(formatPhone(formatted), formatted, formatted);
  });

  test('window.TWA exposes the rule', () => {
    const dom = new JSDOM('<!DOCTYPE html><p>x</p>', { runScripts: 'outside-only', url: 'https://www.thewayagency.com/' });
    try {
      dom.window.eval(ATTR);
      assert.equal(dom.window.TWA.formatPhone('+1 270 555 0142'), '(270) 555-0142');
      assert.equal(dom.window.TWA.isValidPhone('(127) 055-5014'), false);
      assert.equal(dom.window.TWA.isValidPhone('1 (270) 555-0142'), true);
    } finally { dom.window.close(); }
  });

  test('no site page or script still cuts a phone to its first 10 digits', () => {
    const files = ['src/intake.html', 'src/portal.html', 'src/partner.html', 'src/js/app.js'];
    for (const f of files) assert.doesNotMatch(read(f), /slice\(\s*6\s*,\s*10\s*\)|replace\(\/\\D\/g,\s*''\)\.slice\(0,\s*10\)/, f);
  });
});

// ── /intake/ ────────────────────────────────────────────────────────────────
const ATTR_TAG = '<script src="/src/js/attribution.js"></script>';
const INTAKE = read('src/intake.html').replace(ATTR_TAG, () => '<script>' + ATTR + '</script>');
const RULES = {
  serviceStates: ['KY', 'IN', 'TN'],
  productLines: { auto: 'personal', homeowners: 'personal', renters: 'personal' },
  stateNames: { KY: 'Kentucky', OH: 'Ohio' }, declineTemplate: "We aren't licensed in {{STATE}}.", stateToken: '{{STATE}}',
};

async function loadIntake() {
  const tracks = [], autocompletes = [];
  const dom = new JSDOM(INTAKE, {
    runScripts: 'dangerously',
    url: 'https://www.thewayagency.com/intake/',
    beforeParse(w) {
      w.google = { maps: { places: { Autocomplete: class {
        constructor(input, opts) { this.input = input; this.opts = opts; this.listeners = {}; this._place = {}; autocompletes.push(this); }
        addListener(ev, fn) { this.listeners[ev] = fn; }
        getPlace() { return this._place; }
      } } } };
      w.fetch = (input, init) => {
        const href = String(input);
        if (href.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(RULES) });
        if (href.includes('/api/intake/track')) { tracks.push(JSON.parse(init.body)); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, sessionId: 's1' }) }); }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
      w.turnstile = { render() { return 'w1'; }, reset() {} };
    },
  });
  const w = dom.window;
  for (let i = 0; i < 50; i++) {
    await sleep(5);
    if (w.serviceStateNames && w.serviceStateNames()) break;
  }
  w.bindIntakeAutocompletes();
  // The 1.5 s autosave debounce runs in 5 ms here (same code path, no waiting).
  const realSetTimeout = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, ms === 1500 ? 5 : ms, ...args);
  const homeAc = () => autocompletes.find((a) => a.input.id === 'i_address');
  return { w, tracks, homeAc };
}

const $ = (w, id) => w.document.getElementById(id);
function fire(w, el, type) { el.dispatchEvent(new w.Event(type, { bubbles: true })); }
// Keystrokes: one input event per character, on the value the mask left.
function typeInto(w, id, text) {
  const el = $(w, id);
  for (const ch of text) { el.value += ch; fire(w, el, 'input'); }
}
// A paste or autofill: the whole value in one input event.
function paste(w, id, text) { const el = $(w, id); el.value = text; fire(w, el, 'input'); }
function fillContact(w, phone = '(555) 555-0123') {
  for (const [id, val] of Object.entries({ i_fname: 'Zz', i_lname: 'Phonetest', i_email: 'zz.phonetest@example.com', i_phone: phone, i_state: 'KY' })) $(w, id).value = val;
  w.eval("selectedProducts = ['renters']");
}
async function continueStep1(w) {
  w.showStep(1);
  await w.nextStep(1);
  return $(w, 'step1-error').textContent;
}

describe('/intake/ phone box', () => {
  test('"1 (270) 555-0142" typed key by key becomes (270) 555-0142, not (127) 055-5014', async () => {
    const { w } = await loadIntake();
    try {
      typeInto(w, 'i_phone', '1 (270) 555-0142');
      assert.equal($(w, 'i_phone').value, '(270) 555-0142');
      assert.equal(w.isValidPhone($(w, 'i_phone').value), true);
    } finally { w.close(); }
  });

  test('"+1 270 555 0142" pasted or autofilled becomes (270) 555-0142', async () => {
    const { w } = await loadIntake();
    try {
      for (const v of ['+1 270 555 0142', '+12705550142', '1-270-555-0142']) {
        paste(w, 'i_phone', v);
        assert.equal($(w, 'i_phone').value, '(270) 555-0142', v);
      }
    } finally { w.close(); }
  });

  test('a 12-digit paste is refused with the message, not cut, and is never autosaved', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w);
      paste(w, 'i_phone', '270555014299');
      assert.equal($(w, 'i_phone').value.replace(/\D/g, ''), '270555014299', 'every digit kept');
      assert.equal(await continueStep1(w), 'Please enter a valid 10-digit phone number.');
      assert.equal($(w, 'step-2').classList.contains('hidden'), true, 'stays on step 1');
      assert.equal(tracks.filter((t) => t.phone && t.phone.replace(/\D/g, '').startsWith('2705550142')).length, 0, 'no autosave carries the number');
    } finally { w.close(); }
  });

  test('a 1xx area code (the old cut value) or a 0/1 exchange is refused', async () => {
    for (const phone of ['(127) 055-5014', '(027) 555-0142', '(270) 155-0142']) {
      const { w, tracks } = await loadIntake();
      try {
        fillContact(w, phone);
        assert.equal(await continueStep1(w), 'Please enter a valid 10-digit phone number.', phone);
        await w.trackPartial(false);
        assert.equal(tracks.length, 0, `${phone}: no autosave`);
      } finally { w.close(); }
    }
  });

  test('a prefilled +1 number from the inline form arrives formatted', () => {
    const src = read('src/intake.html');
    assert.match(src, /setVal\('i_phone', TWA\.formatPhone\(sanitizePhone\(pre\.phone\)\)\)/);
  });
});

describe('/intake/ home address autosaves on blur or a Places pick only', () => {
  test('keystrokes in the address schedule no save; the blur saves the whole line', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w);
      const el = $(w, 'i_address');
      el.focus();
      typeInto(w, 'i_address', '100 Elm Rd');
      await sleep(60);
      assert.equal(tracks.length, 0, 'no save while typing');
      el.blur();
      await sleep(60);
      assert.equal(tracks.length, 1, 'one save on blur');
      assert.equal(tracks[0].address, '100 Elm Rd');
    } finally { w.close(); }
  });

  test('a save the phone field scheduled does not carry a half-typed address', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w);
      const phone = $(w, 'i_phone');
      phone.focus();
      fire(w, phone, 'input');
      phone.blur();                          // schedules the debounced save
      $(w, 'i_address').focus();
      typeInto(w, 'i_address', '10');        // typing starts before it fires
      await sleep(60);
      assert.ok(tracks.length >= 1, 'the phone field save went out');
      for (const t of tracks) assert.equal(t.address, '', 'the fragment never rides a save');
      typeInto(w, 'i_address', '0 Elm Rd');
      $(w, 'i_address').blur();
      await sleep(60);
      assert.equal(tracks[tracks.length - 1].address, '100 Elm Rd', 'the blur sends the finished line');
    } finally { w.close(); }
  });

  test('a Places pick saves the picked address, not the typed fragment', async () => {
    const { w, tracks, homeAc } = await loadIntake();
    try {
      fillContact(w);
      $(w, 'i_address').focus();
      typeInto(w, 'i_address', '100 El');
      await sleep(60);
      assert.equal(tracks.length, 0);
      const comps = [
        { long_name: '100', short_name: '100', types: ['street_number'] },
        { long_name: 'Elm Road', short_name: 'Elm Rd', types: ['route'] },
        { long_name: 'Louisville', short_name: 'Louisville', types: ['locality', 'political'] },
        { long_name: 'Kentucky', short_name: 'KY', types: ['administrative_area_level_1', 'political'] },
        { long_name: '40202', short_name: '40202', types: ['postal_code'] },
        { long_name: 'United States', short_name: 'US', types: ['country', 'political'] },
      ];
      const ac = homeAc();
      ac._place = { address_components: comps, formatted_address: '100 Elm Rd, Louisville, KY 40202, USA', place_id: 'ChIJ_test_phone_1' };
      ac.listeners.place_changed();
      await sleep(60);
      assert.equal(tracks.length, 1, 'one save on the pick');
      assert.notEqual(tracks[0].address, '100 El');
      assert.match(tracks[0].address, /^100 Elm/);
      assert.equal(tracks[0].zip, '40202');
    } finally { w.close(); }
  });

  test('the exit flush mid-typing sends the last committed address', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w);
      const el = $(w, 'i_address');
      el.focus();
      typeInto(w, 'i_address', '100 Elm Rd');
      el.blur();
      await sleep(60);
      el.focus();
      typeInto(w, 'i_address', ' Apt');
      fire(w, w, 'pagehide');
      await sleep(10);
      assert.equal(tracks[tracks.length - 1].address, '100 Elm Rd');
    } finally { w.close(); }
  });
});

// ── /contact (app.js contact/callback mask) ─────────────────────────────────
describe('/contact phone box (app.js initContactForm)', () => {
  const APP = ['src/js/business-hours.js', 'src/js/attribution.js', 'src/js/app.js'].map(read).join('\n;\n');
  async function loadForm() {
    const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><main id="main"><form id="contactForm" data-own-submit><input type="tel" name="phone"></form></main><footer class="footer"></footer></body></html>', {
      url: 'https://www.thewayagency.com/contact', runScripts: 'outside-only', pretendToBeVisual: true,
      beforeParse(w) {
        w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
        w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
        w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
        w.scrollTo = () => {};
      },
    });
    const w = dom.window;
    w.eval(APP);
    await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r())));
    return w;
  }

  test('a leading 1 is dropped and a long entry is not cut', async () => {
    const w = await loadForm();
    try {
      const el = w.document.querySelector('#contactForm [name="phone"]');
      for (const ch of '1 (270) 555-0142') { el.value += ch; fire(w, el, 'input'); }
      assert.equal(el.value, '(270) 555-0142');
      el.value = '+1 270 555 0142'; fire(w, el, 'input');
      assert.equal(el.value, '(270) 555-0142');
      el.value = '270555014299'; fire(w, el, 'input');
      assert.equal(el.value, '270555014299');
    } finally { w.close(); }
  });

  test('the contact page refuses a 1xx area code and accepts a +1 number', async () => {
    const CONTACT = read('src/pages/contact.html');
    for (const [phone, ok] of [['(127) 055-5014', false], ['270555014299', false], ['+1 270 555 0142', true]]) {
      const posts = [];
      const dom = new JSDOM(CONTACT, {
        runScripts: 'dangerously', url: 'https://www.thewayagency.com/contact',
        beforeParse(w) {
          w.fetch = (url, opts = {}) => {
            if (opts.method === 'POST' && /\/api\/intake\/lead$/.test(String(url))) {
              posts.push(JSON.parse(opts.body));
              return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, reference: 'R1' }) });
            }
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
          };
          w.turnstile = { render(_el, opts) { setTimeout(() => opts.callback('test-token-test-token-test-token-test-token'), 0); return 'w1'; }, reset() {} };
          w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
          w.scrollTo = () => {};
          w.dataLayer = [];
        },
      });
      const w = dom.window;
      try {
        w.eval(ATTR);  // what the bundled app.js provides on the live page
        const d = w.document;
        d.getElementById('c_fname').value = 'Zz';
        d.getElementById('c_lname').value = 'Phonetest';
        d.getElementById('c_email').value = 'zz.phonetest@example.com';
        d.getElementById('c_phone').value = phone;
        const subj = d.getElementById('subject');
        subj.value = 'callback';
        fire(w, subj, 'change');
        d.getElementById('contactForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
        await sleep(300);
        assert.equal(posts.length, ok ? 1 : 0, phone);
        if (!ok) assert.match(d.body.textContent, /Please enter a valid 10-digit phone number\./, phone);
      } finally { w.close(); }
    }
  });
});
