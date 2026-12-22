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
// The copies: the token pages (no same-origin script) and the /intake/
// resilience stub (used when attribution.js did not load).
const COPY_FILES = ['src/js/attribution.js', 'src/portal.html', 'src/partner.html', 'src/intake.html'];
const copyOf = (file) => blockOf(file === 'src/js/attribution.js' ? ATTR : read(file), file);
const COPIES = { 'src/js/attribution.js': copyOf('src/js/attribution.js') };
const rule = (block) => vm.runInNewContext(`${block}\n;({ formatPhone, isValidPhone })`);

describe('one phone rule (src/js/attribution.js and its copies)', () => {
  test('portal.html, partner.html and the intake.html stub carry the same block as attribution.js', () => {
    const norm = (b) => b.split('\n').map((l) => l.trim()).join('\n');
    const want = norm(COPIES['src/js/attribution.js']);
    for (const f of COPY_FILES.slice(1)) assert.equal(norm(copyOf(f)), want, f);
  });

  for (const file of COPY_FILES) {
    test(`${file}: formats and validates every row of the table`, () => {
      const { formatPhone, isValidPhone } = rule(copyOf(file));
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
    // Every page and script under src/ (the careers form slipped past a
    // four-file list): a digits string cut with slice/substring/substr(0, 10),
    // or a mask's last group taken as (6, 10).
    const files = [];
    (function walk(dir) {
      for (const ent of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.posix.join(dir, ent.name);
        if (ent.isDirectory()) walk(rel);
        else if (/\.(html|js)$/.test(ent.name)) files.push(rel);
      }
    })('src');
    assert.ok(files.includes('src/pages/about/careers/apply.html'), 'the walk reaches nested pages');
    const CUT = /replace\(\s*\/\\D\/g\s*,\s*(['"])\1\s*\)\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)|(?:slice|substring)\(\s*6\s*,\s*10\s*\)/;
    const hits = files.filter((f) => CUT.test(read(f)));
    assert.deepEqual(hits, [], 'files that cut a phone to 10 digits');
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

async function loadIntake(html = INTAKE, { before } = {}) {
  const tracks = [], autocompletes = [], requests = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://www.thewayagency.com/intake/',
    beforeParse(w) {
      w.google = { maps: { places: { Autocomplete: class {
        constructor(input, opts) { this.input = input; this.opts = opts; this.listeners = {}; this._place = {}; autocompletes.push(this); }
        addListener(ev, fn) { this.listeners[ev] = fn; }
        getPlace() { return this._place; }
      } } } };
      if (before) before(w);
      w.fetch = (input, init) => {
        const href = String(input);
        requests.push({ href, method: (init && init.method) || 'GET' });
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
  return { w, tracks, homeAc, requests };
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

  // The page's resilience stub must keep the wizard working when attribution.js
  // did not load, or a cached copy from before the phone rule did.
  const WITHOUT_RULE = {
    'attribution.js did not load': read('src/intake.html').replace(ATTR_TAG, ''),
    'a cached attribution.js without the phone rule': read('src/intake.html').replace(ATTR_TAG, () =>
      '<script>' + ATTR + '\n;delete window.TWA.formatPhone; delete window.TWA.isValidPhone; delete window.TWA.nanpDigits;</script>'),
  };
  for (const [label, html] of Object.entries(WITHOUT_RULE)) {
    test(`${label}: the mask, step 1 and the autosave still work`, async () => {
      assert.notEqual(html, read('src/intake.html'), 'the fixture changed the attribution.js tag');
      const { w, tracks } = await loadIntake(html);
      try {
        typeInto(w, 'i_phone', '1 (270) 555-0142');
        assert.equal($(w, 'i_phone').value, '(270) 555-0142', 'the mask ran');
        fillContact(w, $(w, 'i_phone').value);
        let thrown = null, msg;
        try { msg = await continueStep1(w); } catch (e) { thrown = e; }
        assert.equal(thrown, null, `nextStep(1) threw: ${thrown && thrown.message}`);
        assert.equal(msg, 'Please enter your home address.', 'the phone passed; the next check (address) stopped it');
        thrown = null;
        try { await w.trackPartial(false); } catch (e) { thrown = e; }
        assert.equal(thrown, null, `trackPartial threw: ${thrown && thrown.message}`);
        assert.ok(tracks.length >= 1, 'the autosave went out');
        assert.equal(tracks[tracks.length - 1].phone.replace(/\D/g, ''), '2705550142');
        fillContact(w, '(127) 055-5014');
        assert.equal(await continueStep1(w), 'Please enter a valid 10-digit phone number.', 'the stub copy refuses a 1xx area code');
      } finally { w.close(); }
    });
  }

  test('the exit flush never sends a half-typed or refused phone (review r2)', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w, '');                    // email first: the lead is saved with no phone
      await w.trackPartial(false);
      assert.equal(tracks.length, 1);
      assert.equal(tracks[0].phone, '');
      const phone = $(w, 'i_phone');
      phone.focus();
      typeInto(w, 'i_phone', '1270555014');  // one digit short, leading 1
      assert.equal(phone.value, '1 (270) 555-014');
      fire(w, w, 'pagehide');
      Object.defineProperty(w.document, 'visibilityState', { value: 'hidden', configurable: true });
      fire(w, w.document, 'visibilitychange');
      await sleep(20);
      for (const t of tracks) assert.equal(t.phone, '', 'no save carries the half-typed phone');
      for (const t of ['(127) 055-5014', 'zz.phonetest@exa']) {
        if (t.includes('@')) { $(w, 'i_email').value = t; phone.value = ''; } else phone.value = t;
        fire(w, phone, 'input');
        fire(w, w, 'pagehide');
        await sleep(10);
      }
      assert.equal(tracks.length, 1, 'no exit save for a refused phone or email');
      // A valid number still flushes.
      $(w, 'i_email').value = 'zz.phonetest@example.com';
      phone.value = '+1 270 555 0142'; fire(w, phone, 'input');
      fire(w, w, 'pagehide');
      await sleep(10);
      assert.ok(tracks.length >= 2, 'the exit save went out');
      for (const t of tracks.slice(1)) assert.equal(t.phone, '(270) 555-0142');
    } finally { w.close(); }
  });

  test('the red border follows the rule: a +1 number is not marked, 1 plus 9 digits is (review r2)', async () => {
    const { w } = await loadIntake();
    try {
      const el = $(w, 'i_phone');
      const red = () => el.style.borderColor !== '';
      typeInto(w, 'i_phone', '12705550142');
      assert.equal(el.value, '(270) 555-0142');
      assert.equal(red(), false, 'typed with a leading 1');
      paste(w, 'i_phone', '+1 270 555 0142');
      assert.equal(red(), false, 'autofilled as +1');
      el.value = '';
      typeInto(w, 'i_phone', '1270555014');
      assert.equal(el.value, '1 (270) 555-014');
      assert.equal(red(), true, '1 plus 9 digits');
      paste(w, 'i_phone', '270555014299');
      assert.equal(red(), true, '12 digits');
      paste(w, 'i_phone', '');
      assert.equal(red(), false, 'empty');
    } finally { w.close(); }
  });

  test('a draft saved with a refused phone resumes on step 1 with the message, and no submit posts it (review r2)', async () => {
    const draft = {
      fields: { i_fname: 'Zz', i_lname: 'Phonetest', i_email: 'zz.phonetest@example.com', i_phone: '(127) 055-5014', i_state: 'KY', i_address: '100 Elm Rd' },
      products: ['renters'], vehicles: [], step: 2, hoSameAddr: true, savedAt: Date.now() - 60000,
    };
    const { w, requests } = await loadIntake(INTAKE, { before(win) { win.localStorage.setItem('twa_intake_draft', JSON.stringify(draft)); } });
    try {
      $(w, 'draft-resume-btn').click();
      await sleep(20);
      assert.equal(w.eval('currentStep'), 1, 'resumed on step 1');
      assert.equal($(w, 'step1-error').textContent, 'Please enter a valid 10-digit phone number.');
      // On step 2 anyway (any route there): neither submit posts the phone.
      for (const submit of ['submitQuickLead', 'submitShort']) {
        w.showStep(2);
        $(w, 'step1-error').textContent = '';
        await Promise.race([w[submit](), sleep(300)]);
        assert.equal(w.eval('currentStep'), 1, `${submit}: back to step 1`);
        assert.equal($(w, 'step1-error').textContent, 'Please enter a valid 10-digit phone number.', submit);
      }
      await sleep(50);
      const submits = requests.filter((r) => r.method === 'POST' && /\/api\/intake\/?(\?|$)/.test(r.href));
      assert.deepEqual(submits, [], 'no intake submit went out');
    } finally { w.close(); }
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

  test('Enter on an unsuggested entry (place_changed with only a name) saves no fragment (review r4)', async () => {
    const { w, tracks, homeAc } = await loadIntake();
    try {
      fillContact(w);
      const el = $(w, 'i_address');
      el.focus();
      typeInto(w, 'i_address', '100 El');
      const ac = homeAc();
      ac._place = { name: '100 El' };       // Google's stub when no suggestion was chosen
      ac.listeners.place_changed();
      typeInto(w, 'i_address', 'm Rd');
      await sleep(60);
      for (const t of tracks) assert.notEqual(t.address, '100 El', 'the fragment never rides a save');
      el.blur();
      await sleep(60);
      assert.equal(tracks[tracks.length - 1].address, '100 Elm Rd', 'the blur sends the finished line');
    } finally { w.close(); }
  });

  test('an incomplete pick (no house number or zip) saves no fragment (review r4)', async () => {
    const { w, tracks, homeAc } = await loadIntake();
    try {
      fillContact(w);
      const el = $(w, 'i_address');
      el.focus();
      typeInto(w, 'i_address', 'Elm R');
      const ac = homeAc();
      ac._place = { address_components: [
        { long_name: 'Elm Road', short_name: 'Elm Rd', types: ['route'] },
        { long_name: 'Louisville', short_name: 'Louisville', types: ['locality', 'political'] },
        { long_name: 'Kentucky', short_name: 'KY', types: ['administrative_area_level_1', 'political'] },
      ], formatted_address: 'Elm Rd, Louisville, KY, USA' };
      ac.listeners.place_changed();
      typeInto(w, 'i_address', 'd');
      await sleep(60);
      for (const t of tracks) assert.notEqual(t.address, 'Elm R', 'the unverified pick never rides a save');
    } finally { w.close(); }
  });

  test('a tab or app switch mid-typing (the field keeps focus) saves no fragment (review r2)', async () => {
    const { w, tracks } = await loadIntake();
    try {
      fillContact(w);
      await w.trackPartial(false);           // the lead exists (sessionId), address empty
      const el = $(w, 'i_address');
      el.focus();
      typeInto(w, 'i_address', '12');
      // The window loses focus: the browser fires blur on the field, which stays
      // the active element; then the page is hidden.
      w.document.hasFocus = () => false;
      fire(w, el, 'blur');
      assert.equal(w.document.activeElement, el);
      await sleep(60);                       // a scheduled save would have run
      Object.defineProperty(w.document, 'visibilityState', { value: 'hidden', configurable: true });
      fire(w, w.document, 'visibilitychange');
      fire(w, w, 'pagehide');
      await sleep(20);
      assert.ok(tracks.length >= 1);
      for (const t of tracks) assert.equal(t.address, '', 'the fragment never rides a save');
      // Back on the page: the visitor finishes the line and leaves the field.
      delete w.document.hasFocus;
      Object.defineProperty(w.document, 'visibilityState', { value: 'visible', configurable: true });
      fire(w, el, 'focus');
      typeInto(w, 'i_address', '0 Elm Rd');
      el.blur();
      await sleep(60);
      assert.equal(tracks[tracks.length - 1].address, '120 Elm Rd', 'the real blur sends the finished line');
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

// ── /about/careers/apply (job application form) ─────────────────────────────
describe('/about/careers/apply phone box', () => {
  const APPLY = read('src/pages/about/careers/apply.html');
  function loadApply(withRule = true) {
    const posts = [];
    const dom = new JSDOM(APPLY, {
      runScripts: 'dangerously', url: 'https://www.thewayagency.com/about/careers/apply',
      beforeParse(w) {
        if (withRule) w.eval(ATTR);  // what the deferred app.js bundle provides on the live page
        w.fetch = (url, opts = {}) => {
          if (opts.method === 'POST' && /\/api\/careers\/apply$/.test(String(url))) {
            posts.push(JSON.parse(opts.body));
            return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
          }
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
        };
        w.turnstile = { render(_el, opts) { setTimeout(() => opts.callback('test-token-test-token-test-token-test-token'), 0); return 'w1'; }, reset() {} };
        w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
        w.scrollTo = () => {};
        Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
        w.dataLayer = [];
      },
    });
    return { w: dom.window, posts };
  }
  async function submitWith(w, phone) {
    const d = w.document;
    const pos = d.getElementById('apply-position');
    pos.value = [...pos.options].find((o) => o.value).value;
    d.getElementById('apply-fname').value = 'Zz';
    d.getElementById('apply-lname').value = 'Phonetest';
    d.getElementById('apply-email').value = 'zz.phonetest@example.com';
    d.getElementById('apply-phone').value = phone;
    d.getElementById('applyForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
    await sleep(400);
    return d.getElementById('apply-error').textContent;
  }

  test('a leading 1 is dropped and a long entry is not cut', () => {
    const { w } = loadApply();
    try {
      typeInto(w, 'apply-phone', '1 (270) 555-0142');
      assert.equal($(w, 'apply-phone').value, '(270) 555-0142');
      paste(w, 'apply-phone', '+1 270 555 0142');
      assert.equal($(w, 'apply-phone').value, '(270) 555-0142');
      paste(w, 'apply-phone', '270555014299');
      assert.equal($(w, 'apply-phone').value, '270555014299');
    } finally { w.close(); }
  });

  test('submit refuses a 1xx area code or a 12-digit entry and accepts a +1 number', async () => {
    for (const [phone, ok] of [['(127) 055-5014', false], ['270555014299', false], ['+1 270 555 0142', true]]) {
      const { w, posts } = loadApply();
      try {
        const err = await submitWith(w, phone);
        assert.equal(posts.length, ok ? 1 : 0, phone);
        if (!ok) assert.equal(err, 'Please enter a valid 10-digit phone number.', phone);
      } finally { w.close(); }
    }
  });

  test('without app.js the mask never cuts and sage\'s rule still applies', async () => {
    const { w, posts } = loadApply(false);
    try {
      paste(w, 'apply-phone', '+1 270 555 0142');
      assert.equal($(w, 'apply-phone').value, '+1 270 555 0142', 'left as typed');
      await submitWith(w, '+1 270 555 0142');
      assert.equal(posts.length, 1);
    } finally { w.close(); }
  });
});

// ── /portal/ (token page: contact step and autosave) ────────────────────────
describe('/portal/ phone box uses the phone rule', () => {
  function loadPortal(fieldsRequested = ['Phone Number']) {
    const calls = [];
    const dom = new JSDOM(read('src/portal.html'), {
      url: 'https://www.thewayagency.com/portal/?t=tok-phone', runScripts: 'dangerously', pretendToBeVisual: true,
      beforeParse(w) {
        w.fetch = (u, opts = {}) => {
          const url = String(u);
          calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
          const body = /\/api\/portal\/tok-phone$/.test(url) && !opts.method
            ? { mode: 'missing_fields', fields_requested: fieldsRequested, customer: {} }
            : { ok: true };
          return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
        };
        w.scrollTo = () => {};
      },
    });
    return { w: dom.window, calls };
  }
  async function ready(w) {
    for (let i = 0; i < 200 && !w.document.getElementById('f_phone'); i++) await sleep(10);
    assert.ok(w.document.getElementById('f_phone'), 'the contact step rendered');
    await sleep(120);  // the page attaches the phone mask 50 ms after rendering the step
  }
  // The contact step has no code step (tests/portal-no-code-step.test.js): on a
  // phone-only link, Continue alone decides whether the number goes on.
  test('Continue refuses a 1xx number, or 1 plus 9 digits, with the message; it goes on for a +1 number', async () => {
    for (const [typed, ok] of [['(127) 055-5014', false], ['1270555014', false], ['+1 270 555 0142', true]]) {
      const { w } = loadPortal();
      try {
        await ready(w);
        paste(w, 'f_phone', typed);
        w.document.getElementById('btn-contact-continue').click();
        await sleep(30);
        assert.equal(w.eval('STEP'), ok ? 1 : 0, typed);
        assert.equal(w.eval('FORM_DATA.phone || ""'), ok ? '(270) 555-0142' : '', typed);
        if (!ok) assert.equal(w.document.getElementById('status-phone').textContent, 'Enter a valid 10-digit phone number', typed);
      } finally { w.close(); }
    }
  });

  test('a 1xx number is never kept for the autosave, and Continue refuses it', async () => {
    const { w } = loadPortal();
    try {
      await ready(w);
      paste(w, 'f_phone', '(127) 055-5014');
      assert.equal(w.eval('FORM_DATA.phone || ""'), '', 'not kept for /partial');
      w.document.getElementById('btn-contact-continue').click();
      assert.equal(w.eval('STEP'), 0, 'Continue refused it');
      assert.equal(w.eval('FORM_DATA.phone || ""'), '', 'Continue did not save it');
      assert.equal(w.document.getElementById('status-phone').textContent, 'Enter a valid 10-digit phone number');
      paste(w, 'f_phone', '+1 270 555 0142');
      assert.equal(w.eval('FORM_DATA.phone'), '(270) 555-0142', 'a valid number is kept');
    } finally { w.close(); }
  });

  test('one digit too many: dropped from FORM_DATA, a message, and Continue refuses it (review r2)', async () => {
    const { w } = loadPortal(['Phone Number', 'Email Address']);
    try {
      await ready(w);
      const el = w.document.getElementById('f_phone');
      el.focus();
      typeInto(w, 'f_phone', '50255501991');
      assert.equal(el.value, '50255501991');
      assert.equal(w.eval('FORM_DATA.phone || ""'), '', 'the stale 10-digit prefix is not kept');
      assert.equal(w.buildPayload().customer.phone, undefined, 'not on /partial');
      assert.equal(w.document.getElementById('status-phone').textContent, 'Enter a valid 10-digit phone number');
      const status = w.document.getElementById('status-phone');
      for (const typed of ['50255501991', '(127) 055-5014', '1270555014']) {
        paste(w, 'f_phone', typed);
        status.textContent = '';
        w.document.getElementById('btn-contact-continue').click();
        await sleep(20);
        assert.equal(w.eval('STEP'), 0, `${typed}: Continue refused`);
        assert.equal(w.eval('FORM_DATA.phone || ""'), '', typed);
        assert.equal(status.textContent, 'Enter a valid 10-digit phone number', typed);
      }
      paste(w, 'f_phone', '+1 502 555 0199');
      assert.equal(status.textContent, '', 'the message clears once the number is valid');
      w.document.getElementById('btn-contact-continue').click();
      await sleep(20);
      assert.equal(w.eval('FORM_DATA.phone'), '(502) 555-0199');
      assert.equal(w.buildPayload().customer.phone, '(502) 555-0199');
    } finally { w.close(); }
  });

  test('a refused phone gets the message when the visitor leaves the box', async () => {
    const { w } = loadPortal();
    try {
      await ready(w);
      const el = w.document.getElementById('f_phone');
      el.focus();
      typeInto(w, 'f_phone', '1270555014');
      assert.equal(w.document.getElementById('status-phone').textContent, '', 'no message mid-typing');
      el.blur();
      assert.equal(w.document.getElementById('status-phone').textContent, 'Enter a valid 10-digit phone number');
    } finally { w.close(); }
  });

  test('the field check uses the rule', async () => {
    const { w } = loadPortal();
    try {
      await ready(w);
      assert.equal(w.validateField('phone', '(127) 055-5014'), 'Enter a valid 10-digit phone number');
      assert.equal(w.validateField('phone', '(270) 555-0142'), null);
    } finally { w.close(); }
  });
});
