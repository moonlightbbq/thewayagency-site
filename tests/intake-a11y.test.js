/**
 * /intake/ accessibility and polish (site review 2026-12: A11Y-02, A11Y-03, A11Y-04,
 * UX-16, DES-08). Drives the real page in jsdom; synthetic values only.
 *
 *   - Coverage tiles are toggle buttons with aria-pressed, inside a fieldset whose
 *     legend is the step heading (keyboard users can pick coverage; the pick stays
 *     required exactly as before).
 *   - Every label on every step, product questions and vehicles included, names a
 *     control; each vehicle is a fieldset with a "Vehicle n" legend.
 *   - Nothing on the page is under 12 px; progress labels are legible in every state.
 *   - The hidden draft toast is visibility:hidden (no sliver, no focusable buttons),
 *     and stacks its buttons under the text at every width.
 *   - Picked states (tiles' toggles, bundle pills) are white on navy (>= 4.5:1), and
 *     no link on the page is dimmed with opacity.
 *   - Icons are line SVGs, never emoji; the buttons are the site's .btn--primary.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'src', 'intake.html'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Emoji and pictographs (the trust bar, product tiles and card icons used them).
const EMOJI = /\p{Extended_Pictographic}/u;

async function loadIntake(query = '', { draft } = {}) {
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', url: 'https://www.thewayagency.com/intake/' + query,
    beforeParse(w) {
      if (draft) w.localStorage.setItem('twa_intake_draft', JSON.stringify(draft));
      w.fetch = (u) => {
        const url = String(u);
        if (url.includes('/api/intake/rules')) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ serviceStates: ['KY', 'IN', 'TN'], stateNames: { KY: 'Kentucky' } }) });
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
    },
  });
  await sleep(50);
  return dom.window;
}
const tiles = (w) => [...w.document.querySelectorAll('.product-opt')];
const tile = (w, pid) => w.document.querySelector(`.product-opt[data-pid="${pid}"]`);

describe('A11Y-02: coverage tiles are keyboard-operable toggle buttons', () => {
  test('every tile is a <button type="button"> with aria-pressed, and a click keeps it in step', async () => {
    const w = await loadIntake();
    try {
      const all = tiles(w);
      assert.ok(all.length >= 30, 'the whole catalogue renders');
      for (const t of all) {
        assert.equal(t.tagName, 'BUTTON', t.dataset.pid);
        assert.equal(t.type, 'button', t.dataset.pid);
        assert.equal(t.getAttribute('aria-pressed'), 'false', t.dataset.pid);
        assert.ok(t.textContent.trim().length > 1, 'the label is the accessible name');
      }
      tile(w, 'auto').click();
      assert.equal(tile(w, 'auto').getAttribute('aria-pressed'), 'true');
      assert.ok(tile(w, 'auto').classList.contains('selected'));
      assert.equal(w.eval('JSON.stringify(selectedProducts)'), '["auto"]');
      tile(w, 'auto').click();
      assert.equal(tile(w, 'auto').getAttribute('aria-pressed'), 'false');
      assert.equal(w.eval('selectedProducts.length'), 0);
    } finally { w.close(); }
  });

  test('a picked tile shows a check, not colour alone', () => {
    assert.match(HTML, /\.product-opt\.selected \.product-check \{ display: flex \}/);
    assert.match(HTML, /class="product-check" aria-hidden="true"/);
  });

  test('a URL preselect and a restored draft set aria-pressed too', async () => {
    let w = await loadIntake('?product=home');
    try { assert.equal(tile(w, 'homeowners').getAttribute('aria-pressed'), 'true'); } finally { w.close(); }
    w = await loadIntake('', { draft: { fields: { i_fname: 'Zz' }, products: ['renters'], vehicles: [], step: 1, savedAt: Date.now() } });
    try {
      w.document.getElementById('draft-resume-btn').click();
      assert.equal(tile(w, 'renters').getAttribute('aria-pressed'), 'true');
    } finally { w.close(); }
  });

  test('the tiles sit in one fieldset whose legend is the step heading; coverage stays required', async () => {
    const w = await loadIntake();
    try {
      const fs2 = w.document.querySelector('#step-2 fieldset.product-fieldset');
      assert.ok(fs2);
      assert.equal(fs2.querySelector('legend').textContent.trim(), 'What coverage do you need?');
      assert.ok(fs2.contains(w.document.getElementById('product-grid')));
      assert.ok(fs2.contains(w.document.getElementById('other-product-grid')));
      // Requiredness unchanged: Get My Quote with nothing picked is refused.
      await w.submitShort();
      assert.equal(w.document.getElementById('step2-error').textContent, 'Please select at least one type of coverage.');
    } finally { w.close(); }
  });

  test('"See all products" reports its state (aria-expanded)', async () => {
    const w = await loadIntake();
    try {
      const b = w.document.getElementById('show-other-btn');
      assert.equal(b.getAttribute('aria-expanded'), 'false');
      b.click();
      assert.equal(b.getAttribute('aria-expanded'), 'true');
    } finally { w.close(); }
  });

  test('the Yes/No address toggles carry aria-pressed', async () => {
    const w = await loadIntake('?twa_form=long');
    try {
      w.eval("selectedProducts = ['homeowners']");
      w.showStep(3);
      await sleep(60); // showStep(>=2) starts the async Maps prefetch: let it settle
      const y = w.document.getElementById('ho-same-y'), n = w.document.getElementById('ho-same-n');
      assert.equal(y.getAttribute('aria-pressed'), 'true');
      assert.equal(n.getAttribute('aria-pressed'), 'false');
      n.click();
      assert.equal(y.getAttribute('aria-pressed'), 'false');
      assert.equal(n.getAttribute('aria-pressed'), 'true');
    } finally { w.close(); }
  });

  test('the progress label of the current step carries aria-current="step"', async () => {
    const w = await loadIntake('?twa_form=long');
    try {
      const cur = () => [...w.document.querySelectorAll('.progress-label[aria-current="step"]')].map((e) => e.dataset.step);
      assert.deepEqual(cur(), ['1']);
      w.showStep(2);
      await sleep(60);
      assert.deepEqual(cur(), ['2']);
    } finally { w.close(); }
  });
});

describe('A11Y-03: every visible label names its field', () => {
  test('all products, step 3 rendered: every <label> has a control, every field has a label', async () => {
    const w = await loadIntake('?twa_form=long');
    try {
      const ids = tiles(w).map((t) => t.dataset.pid);
      w.eval(`selectedProducts = ${JSON.stringify(ids)}`);
      w.showStep(3);
      await sleep(60); // showStep(>=2) starts the async Maps prefetch: let it settle
      w.addVehicle();
      w.eval('setHomeSameAddr(false)');
      const d = w.document;
      for (const l of d.querySelectorAll('label')) {
        assert.ok(l.control, `label "${l.textContent.trim()}" names no control`);
      }
      const fields = [...d.querySelectorAll('.container input:not([type=hidden]), .container select, .container textarea')]
        .filter((el) => el.id !== '_hp_company');
      assert.ok(fields.length > 60, `expected the full question set, got ${fields.length}`);
      for (const el of fields) {
        assert.ok(el.labels.length > 0 || el.getAttribute('aria-label'), `field ${el.id || el.className} has no label`);
      }
    } finally { w.close(); }
  });

  test('each vehicle is a fieldset with a "Vehicle n" legend and labelled inputs', async () => {
    const w = await loadIntake('?twa_form=long');
    try {
      w.eval("selectedProducts = ['auto']");
      w.showStep(3);
      await sleep(60); // showStep(>=2) starts the async Maps prefetch: let it settle
      w.addVehicle();
      const blocks = [...w.document.querySelectorAll('#vehicles-container .vehicle-block')];
      assert.equal(blocks.length, 2);
      blocks.forEach((b, i) => {
        assert.equal(b.tagName, 'FIELDSET');
        assert.equal(b.querySelector('legend').textContent, `Vehicle ${i + 1}`);
        for (const cls of ['vh-year', 'vh-make', 'vh-model']) {
          const input = b.querySelector('.' + cls);
          assert.equal(input.labels.length, 1, cls);
        }
      });
      assert.equal(blocks[1].querySelector('.remove-vehicle').getAttribute('aria-label'), 'Remove vehicle 2');
      // Removing a vehicle renumbers the legends; the vehicle data still reads by class.
      blocks[0].querySelector('.vh-year').value = '2020';
      w.removeVehicle(1);
      assert.equal(w.document.querySelector('#vehicles-container .vehicle-label').textContent, 'Vehicle 1');
    } finally { w.close(); }
  });
});

describe('A11Y-04 / UX-16: microtype, contrast and the hidden toast', () => {
  const css = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>'));

  test('no text under 12 px anywhere on the page (CSS or inline styles)', () => {
    const small = [...HTML.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => parseFloat(m[1]) < 12);
    assert.deepEqual(small.map((m) => m[0]), []);
  });

  test('progress labels: 12 px; upcoming --gray, current --navy, done --green-dark', () => {
    const rule = /\.progress-label \{([^}]*)\}/.exec(css)[1];
    assert.match(rule, /font-size: 12px/);
    assert.match(rule, /color: var\(--gray\)/);
    assert.match(css, /\.progress-label\.active \{ color: var\(--navy\) \}/);
    assert.match(css, /\.progress-label\.done \{ color: var\(--green-dark\) \}/);
  });

  test('the hidden draft toast is visibility:hidden and fully off screen', () => {
    const rule = /\.draft-toast \{([^}]*)\}/.exec(css)[1];
    assert.match(rule, /visibility: hidden/);
    assert.match(rule, /translateY\(calc\(100% \+ 32px\)\)/);
    assert.match(css, /\.draft-toast\.visible \{[^}]*visibility: visible/);
  });

  test('the build injects GTM after the first <body and before the first </head>: neither appears in a comment or script', () => {
    // A comment that said "<body>" once took the GTM noscript (and its "-->") and
    // spilled the rest of the comment onto the page above step 1.
    assert.equal(HTML.match(/<body\b/g).length, 1);
    assert.equal(HTML.match(/<\/head>/g).length, 1);
    assert.ok(HTML.indexOf('</head>') < HTML.indexOf('<body'));
    for (const c of HTML.match(/<!--[\s\S]*?-->/g)) assert.doesNotMatch(c, /<body\b|<\/head>/, c.slice(0, 60));
  });

  test('layout guards: fields under a floated legend clear it; the toast stacks its buttons at every width', () => {
    // The vehicle's remove button is absolutely positioned, so "legend + *" would clear
    // nothing and the field grid would sit beside the full-width legend, off screen.
    assert.match(css, /\.vehicle-label ~ \* \{ clear: both \}/);
    // Beside the text, the uppercase site buttons squeezed "Resume your quote?" onto
    // two lines at 481 px and up: the stack is the base rule, not a phone-only one.
    const toast = /\.draft-toast \{([^}]*)\}/.exec(css)[1];
    assert.match(toast, /flex-direction: column/);
    assert.match(/\.draft-toast-actions \{([^}]*)\}/.exec(css)[1], /width: 100%/);
    assert.match(/\.draft-toast-actions \.btn \{([^}]*)\}/.exec(css)[1], /flex: 1/);
    assert.match(/\.remove-vehicle \{([^}]*)\}/.exec(css)[1], /min-width: 32px; min-height: 32px/);
  });

  // WCAG relative luminance / contrast ratio of two #rrggbb colours.
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const baseCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'css', 'base.css'), 'utf8');
  const colour = (v) => {
    const m = /^var\(--([\w-]+)\)$/.exec(v.trim());
    const hex = m ? new RegExp(`--${m[1]}:\\s*(#[0-9a-fA-F]{6})`).exec(baseCss)[1] : v.trim();
    if (hex.toLowerCase() === '#fff') return '#ffffff';
    assert.match(hex, /^#[0-9a-fA-F]{6}$/, `unresolved colour ${v}`);
    return hex;
  };
  const decl = (sel, prop) => {
    const esc = sel.replace(/[.#]/g, (c) => '\\' + c);
    const body = new RegExp(`\\n\\s*${esc} \\{([^}]*)\\}`).exec(css);
    assert.ok(body, `no rule ${sel}`);
    const d = new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;\\n}]+)`).exec(body[1]);
    assert.ok(d, `${sel} has no ${prop}`);
    return d[1];
  };

  test('picked states are white on a background of 4.5:1 or more (hover too)', () => {
    for (const sel of ['.toggle-btn.active', '.bundle-pill.added']) {
      const fg = colour(decl(sel, 'color')), bg = colour(decl(sel, 'background'));
      assert.ok(ratio(fg, bg) >= 4.5, `${sel}: ${fg} on ${bg} is ${ratio(fg, bg).toFixed(2)}:1`);
    }
    const hover = colour(decl('.bundle-pill.added:hover', 'background'));
    assert.ok(ratio('#ffffff', hover) >= 4.5, `.bundle-pill.added:hover ${hover}`);
  });

  test('no link is dimmed with opacity (it drops the link blue to 2.7:1)', () => {
    const d = new JSDOM(HTML).window.document;
    for (const a of d.querySelectorAll('a[style]')) {
      assert.doesNotMatch(a.getAttribute('style'), /opacity/, a.id || a.textContent.trim());
    }
    for (const m of css.matchAll(/([^{}]*#quick-lead-link[^{}]*)\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[2], /opacity/, m[1].trim());
    }
  });

  test('a bundle pill reports its picked state (aria-pressed) in step with the tile', async () => {
    // The bundle banner shows for a product preselected from the URL.
    const w = await loadIntake('?product=auto');
    try {
      const pill = () => w.document.querySelector('.bundle-pill[data-bpid="homeowners"]');
      assert.ok(pill(), '?product=auto offers a homeowners bundle');
      assert.equal(pill().getAttribute('aria-pressed'), 'false');
      pill().click();
      assert.equal(pill().getAttribute('aria-pressed'), 'true');
      assert.ok(pill().classList.contains('added'));
      assert.equal(tile(w, 'homeowners').getAttribute('aria-pressed'), 'true');
      pill().click();
      assert.equal(pill().getAttribute('aria-pressed'), 'false');
    } finally { w.close(); }
  });

  test('step 1 paints at once: no entrance animation on the first card', () => {
    assert.doesNotMatch(/\.card \{([^}]*)\}/.exec(css)[1], /animation/);
  });
});

describe('DES-08: line icons and the site buttons', () => {
  test('every product tile has a line-icon SVG and no emoji', async () => {
    const w = await loadIntake();
    try {
      const icons = w.eval('INTAKE_ICONS');
      for (const p of w.eval('PRODUCTS')) assert.ok(icons[p.icon], `${p.id}: no icon named ${p.icon}`);
      for (const t of tiles(w)) {
        const svg = t.querySelector('.icon svg');
        assert.ok(svg, t.dataset.pid);
        assert.equal(svg.getAttribute('stroke-width'), '2');
        assert.doesNotMatch(t.textContent, EMOJI, t.dataset.pid);
      }
      assert.doesNotMatch(w.document.querySelector('.intake-trust-bar').textContent, EMOJI);
    } finally { w.close(); }
  });

  test('step-3 card icons are line icons too', async () => {
    const w = await loadIntake('?twa_form=long');
    try {
      w.eval("selectedProducts = ['term_life', 'bop', 'homeowners']");
      w.showStep(3);
      await sleep(60); // showStep(>=2) starts the async Maps prefetch: let it settle
      for (const head of w.document.querySelectorAll('.qcard-head')) {
        assert.ok(head.querySelector('.qcard-icon svg'), head.textContent.trim());
        assert.doesNotMatch(head.textContent, EMOJI);
      }
    } finally { w.close(); }
  });

  test('the wizard and toast buttons use the site .btn--primary / .btn--outline', () => {
    assert.doesNotMatch(HTML, /class="btn btn-(primary|outline)"/);
    for (const id of ['step1-btn', 'submit-btn-short', 'submit-btn', 'draft-resume-btn']) {
      assert.match(HTML, new RegExp(`class="btn btn--primary[^"]*" id="${id}"`), id);
    }
    assert.doesNotMatch(HTML, /\.btn-primary \{/);
  });
});

// Integration round (site review 2026-12-10): the intake tiles use the site's own
// product-to-icon map in data/products.json, and no glyph stands for two products.
describe('DES-08: product icons follow data/products.json', () => {
  // intake product id -> data/products.json product id (bop, farm_ranch and other have no page)
  const SITE_ID = {
    homeowners: 'home', auto: 'auto', umbrella: 'umbrella', renters: 'renters', condo: 'condo',
    term_life: 'term-life', whole_life: 'whole-life', final_expense: 'final-expense', annuities: 'annuities',
    flood: 'flood', motorcycle: 'motorcycle', boat: 'boat', rv: 'rv', earthquake: 'earthquake', pet: 'pet',
    medicare: 'medicare', medicaid: 'medicaid', individual_health: 'individual-health', family_health: 'family-health',
    group_health: 'group-health', supplemental_health: 'supplemental-health', dental_vision: 'dental-vision',
    disability: 'disability', cgl: 'general-liability', commercial_auto: 'commercial-auto',
    workers_comp: 'workers-compensation', cyber: 'cyber', eo: 'professional-liability', bonds: 'bonds',
    builders_risk: 'builders-risk', dwelling_fire: 'dwelling_fire', commercial_property: 'commercial-property',
    special_event: 'special-event',
  };
  const NO_PAGE = ['bop', 'farm_ranch', 'other'];
  const products = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'products.json'), 'utf8'));
  const siteIcon = {};
  for (const list of Object.values(products)) if (Array.isArray(list)) for (const p of list) siteIcon[p.id] = p.icon;

  test('every tile with a product page uses that page\'s icon from products.json', async () => {
    const w = await loadIntake();
    try {
      const icons = w.eval('INTAKE_ICONS');
      for (const p of w.eval('PRODUCTS')) {
        if (NO_PAGE.includes(p.id)) continue;
        assert.ok(SITE_ID[p.id], `${p.id}: map it to its data/products.json id`);
        assert.equal(p.icon, siteIcon[SITE_ID[p.id]], `${p.id}: products.json gives ${SITE_ID[p.id]} "${siteIcon[SITE_ID[p.id]]}"`);
        assert.ok(icons[p.icon], `${p.id}: no glyph drawn for ${p.icon}`);
      }
    } finally { w.close(); }
  });

  test('no glyph is used for two products, in the intake or in products.json', async () => {
    const w = await loadIntake();
    try {
      const PRODUCTS = w.eval('PRODUCTS');
      const seen = new Map();
      for (const p of PRODUCTS) {
        assert.ok(!seen.has(p.icon), `${p.id} reuses ${p.icon} from ${seen.get(p.icon)}`);
        seen.set(p.icon, p.id);
      }
      const icons = w.eval('INTAKE_ICONS');
      const drawn = new Map();
      for (const p of PRODUCTS) {
        const d = icons[p.icon];
        assert.ok(!drawn.has(d), `${p.id} draws the same shape as ${drawn.get(d)}`);
        drawn.set(d, p.id);
      }
      assert.ok(!PRODUCTS.some((p) => p.icon === 'building-2'), 'the Business Information card glyph is no product\'s');
      assert.match(HTML, /qcard\('business', 'Business Information', 'building-2'/);
    } finally { w.close(); }
    const bySite = new Map();
    for (const [id, icon] of Object.entries(siteIcon)) {
      assert.ok(!bySite.has(icon), `products.json: ${id} reuses ${icon} from ${bySite.get(icon)}`);
      bySite.set(icon, id);
    }
  });
});
