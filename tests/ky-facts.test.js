/**
 * Kentucky facts (COPY-13, BEN-14, AEO-08; site review 2026-12-08).
 *
 *  - data/ky-facts.json passes scripts/lib/ky-facts.js validate(): every
 *    sentence has a primary source on an allowed host, P&C pages only, no
 *    Medicare/Medicaid/kynect, no em dash or hype, real past dates.
 *  - The "If you live in Kentucky" block renders on the twelve P&C pages the
 *    batch covers, each item with its source link, and on no health or life page.
 *  - The two priority hubs open answer-first: a 2-3 sentence answer, an
 *    "Updated <date>" line (WebPage dateModified and sitemap lastmod read it)
 *    and a compact Kentucky rules table.
 *  - No unsourced premium or savings figure anywhere the P&C pages render
 *    from (content-*.json, products.json) or publish (meta, Open Graph,
 *    Twitter and JSON-LD descriptions, the line hubs' cards) (BEN-14).
 *  - validate() splits problems into errors and warnings; the committed data
 *    has neither. scripts/build.js refuses the build on an error and only
 *    prints a warning (real builds in throwaway copies).
 *
 * Synthetic data for the negative cases; the built-site checks read build/,
 * which npm test builds first (tests/helpers/build-for-tests.js).
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ky = require('../scripts/lib/ky-facts');
const { _buildHubNodes } = require('../scripts/builders/schema-generator');
const { pageFacts } = require('../scripts/builders/sitemap');
const { premiumFigureProblems, premiumFigureProblemsIn, builtDescriptions } = require('../scripts/lib/premium-figures');
const { runBuild, copySite, goodRules, startStubSage } = require('./helpers/site-build');

const products = readJson('data/products.json');
const landingData = readJson('data/landing-pages.json');
const team = readJson('data/team.json');
const data = ky.load();
const today = new Date().toISOString().slice(0, 10);

function ctx(overrides = {}) {
  return { ...ky.validationContext({ products, landingData, team, today }), ...overrides };
}
const clone = (x) => JSON.parse(JSON.stringify(x));

const BATCH_PAGES = [
  '/personal/auto', '/personal/home', '/personal/renters', '/personal/condo', '/personal/landlord', '/personal/umbrella',
  '/personal/motorcycle', '/personal/boat', '/commercial/general-liability', '/commercial/commercial-auto',
  '/commercial/workers-compensation', '/commercial/commercial-property',
];
const PRIORITY_HUBS = ['owensboro-ky', 'mt-washington-ky'];

describe('data/ky-facts.json', () => {
  test('passes the validator with no error and no warning', () => {
    assert.deepEqual(ky.validate(data, ctx()), { errors: [], warnings: [] });
  });

  test('covers the twelve P&C product pages of the batch, and no other line', () => {
    assert.deepEqual(Object.keys(data.pages).sort(), [...BATCH_PAGES].sort());
  });

  test('every source is https on a primary-source host, and every statute link is the Legislature\'s', () => {
    for (const [id, s] of Object.entries(data.sources)) {
      const u = new URL(s.url);
      assert.equal(u.protocol, 'https:', id);
      assert.ok(ky.SOURCE_HOSTS.some((re) => re.test(u.hostname)), `${id}: ${u.hostname}`);
      if (/^KRS /.test(s.cite)) assert.match(s.url, /^https:\/\/apps\.legislature\.ky\.gov\/law\/statutes\/statute\.aspx\?id=\d+$/, id);
    }
  });

  test('licensed review: the recorded sign-off covers exactly this wording', () => {
    // Changing a rule, a note, a hub answer or a table row (or who signed)
    // fails here on purpose: get a new review, record it in review.* and the
    // hubs' answer_first, then update SIGNED.
    const SIGNED = {
      review: { reviewer: 'kelly-mccallister', reviewed_on: '2026-12-11', signoff_ref: 'https://github.com/moonlightbbq/thewayagency-site/pull/148#issuecomment-7660706723' },
      sha256: 'b63d825c7e0480915629edc56eb5a4a0c766fd551a9d40ea2664fb2bcae204d3',
    };
    const hubs = PRIORITY_HUBS.map((slug) => landingData.cities.find((c) => c.slug === slug).answer_first);
    const credited = [...landingData.cities, ...(landingData.counties || [])].filter((c) => c.answer_first && c.answer_first.reviewed_by).map((c) => c.slug).sort();
    assert.deepEqual(credited, [...PRIORITY_HUBS].sort(), 'only the hubs in this sign-off name a reviewer');
    assert.deepEqual(data.review, SIGNED.review);
    for (const a of hubs) assert.deepEqual({ reviewer: a.reviewed_by, reviewed_on: a.reviewed_on, signoff_ref: a.signoff_ref }, SIGNED.review);
    const signed = { sources: data.sources, facts: data.facts, pages: data.pages, hub_rules: data.hub_rules, hubs: hubs.map((a) => ({ answer: a.answer, rows: a.rows })) };
    assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(signed)).digest('hex'), SIGNED.sha256, 'the reviewed wording changed: it needs a new licensed review');
  });
});

describe('the validator', () => {
  // [name, mutate, message, level]: an 'error' refuses the build; a 'warning'
  // is printed by the build and fails CI (the committed data has none).
  const cases = [
    ['an em dash', (d) => { d.facts['auto-pip'].text += ' — always.'; }, /em dash/, 'warning'],
    ['Medicare wording', (d) => { d.facts['auto-pip'].text += ' Medicare pays first.'; }, /Medicare/, 'error'],
    ['"top-rated"', (d) => { d.facts['auto-pip'].text += ' We use top-rated carriers.'; }, /top-rated/, 'error'],
    ['a founding year', (d) => { d.facts['auto-pip'].text += ' We have served Kentucky since 2001.'; }, /founding year/, 'error'],
    ['a hype phrase', (d) => { d.facts['auto-pip'].text += ' It brings peace of mind.'; }, /hype phrase/, 'warning'],
    ['a fact with no source', (d) => { d.facts['auto-pip'].sources = []; }, /no source/, 'error'],
    ['an unknown source', (d) => { d.facts['auto-pip'].sources = [{ src: 'blog-post', pin: '' }]; }, /unknown source/, 'error'],
    ['a bad pinpoint', (d) => { d.facts['auto-pip'].sources[0].pin = 'subsection 2'; }, /pinpoint/, 'error'],
    ['a secondary-source host', (d) => { d.sources['krs-304.39-110'].url = 'https://law.justia.com/codes/kentucky/chapter-304/'; }, /primary-source host/, 'error'],
    ['plain http', (d) => { d.sources['krs-304.39-110'].url = 'http://apps.legislature.ky.gov/law/statutes/statute.aspx?id=46758'; }, /https/, 'error'],
    ['a health page', (d) => { d.pages['/health/medicare'] = { facts: ['auto-pip'] }; }, /P&C pages only/, 'error'],
    ['a life page', (d) => { d.pages['/life/term-life'] = { facts: ['auto-pip'] }; }, /P&C pages only/, 'error'],
    ['a page that does not exist', (d) => { d.pages['/personal/spaceship'] = { facts: ['auto-pip'] }; }, /not a \/personal\/ or \/commercial\/ product page/, 'warning'],
    ['an unknown fact', (d) => { d.pages['/personal/auto'].facts.push('nope'); }, /unknown fact/, 'warning'],
    ['a fact listed twice', (d) => { d.pages['/personal/auto'].facts.push('auto-pip'); }, /a fact is listed twice/, 'warning'],
    ['an unused fact', (d) => { d.facts.extra = { text: 'A fact.', sources: [{ src: 'krs-304.39-110', pin: '' }] }; }, /not used/, 'warning'],
    ['a fact over 70 words', (d) => { d.facts['auto-pip'].text += ` ${'more '.repeat(70)}words.`; }, /over 70 words/, 'warning'],
    ['a future checked_on', (d) => { d.checked_on = '2999-01-01'; }, /checked_on/, 'error'],
    ['a reviewer who is not on the team', (d) => { d.review = { reviewer: 'someone-else', reviewed_on: '2026-01-02', signoff_ref: 'x' }; }, /team\.json slug/, 'error'],
    ['a reviewer without a sign-off record', (d) => { d.review = { reviewer: team.team[0].slug, reviewed_on: '2026-01-02', signoff_ref: null }; }, /signoff_ref/, 'error'],
    ['a reviewer with the sign-off key missing', (d) => { d.review = { reviewer: team.team[0].slug, reviewed_on: '2026-01-02' }; }, /signoff_ref/, 'error'],
    ['an unused hub rule', (d) => { d.hub_rules.extra = { coverage: 'Extra', scope: 'kentucky', rule: 'A rule.', sources: [{ src: 'krs-304.39-110', pin: '' }] }; }, /hub_rules\.extra: not used/, 'warning'],
    ['a hub rule with no coverage name', (d) => { d.hub_rules.pip.coverage = ''; }, /hub_rules\.pip: coverage is required/, 'error'],
    ['a federal rule labelled as Kentucky\'s', (d) => { d.hub_rules.flood.scope = 'kentucky'; }, /hub_rules\.flood: a kentucky rule cites www\.fema\.gov/, 'error'],
    ['a Kentucky rule labelled as federal', (d) => { d.hub_rules.pip.scope = 'federal'; }, /hub_rules\.pip: a federal rule cites apps\.legislature\.ky\.gov/, 'error'],
    ['a hub rule with no scope', (d) => { delete d.hub_rules.pip.scope; }, /hub_rules\.pip: scope must be one of kentucky, federal/, 'error'],
    ['a page heading with an em dash', (d) => { d.pages['/personal/landlord'].heading = 'Kentucky — rentals'; }, /heading: contains an em dash/, 'warning'],
    ['an ask_where that does not start with "where"', (d) => { d.pages['/personal/landlord'].ask_where = 'in your state'; }, /ask_where: starts with "where"/, 'warning'],
  ];
  function expectLevel(name, result, re, level) {
    const hit = result[`${level}s`].some((e) => re.test(e));
    assert.ok(hit, `${name}: no ${level} matching ${re} in ${JSON.stringify(result)}`);
    // A warning never blocks a deploy: the same mutation raises no error at all.
    if (level === 'warning') assert.deepEqual(result.errors, [], `${name}: a warning case raised errors`);
    else assert.ok(!result.warnings.some((e) => re.test(e)), `${name}: reported as a warning too`);
  }
  for (const [name, mutate, re, level] of cases) {
    test(`${level}: ${name}`, () => {
      const d = clone(data);
      mutate(d);
      expectLevel(name, ky.validate(d, ctx()), re, level);
    });
  }

  const hubCases = [
    ['an answer that is too long', (h) => { h.answer_first.answer = `${'word '.repeat(90)}end. Two. Three.`; }, /words/, 'warning'],
    ['a one-sentence answer', (h) => { h.answer_first.answer = `The Way Agency serves this place with ${'licensed agents '.repeat(18)}by phone.`; }, /sentences/, 'warning'],
    ['an empty answer', (h) => { h.answer_first.answer = ' '; }, /answer: empty text/, 'error'],
    ['a future updated date', (h) => { h.answer_first.updated = '2999-01-01'; }, /updated/, 'error'],
    ['a non-date updated value', (h) => { h.answer_first.updated = '2026-02-30'; }, /updated/, 'error'],
    ['an unknown table rule', (h) => { h.answer_first.rows[0].rule = 'nope'; }, /unknown rule/, 'warning'],
    ['a Kentucky table on a non-Kentucky hub', (h) => { h.state = 'IN'; }, /Kentucky hubs only/, 'error'],
    ['Medicare in the answer', (h) => { h.answer_first.answer = h.answer_first.answer.replace('life coverage', 'Medicare coverage'); }, /Medicare/, 'error'],
    ['a hub reviewer without a sign-off record', (h) => { Object.assign(h.answer_first, { reviewed_by: team.team[0].slug, reviewed_on: '2026-01-02', signoff_ref: null }); }, /answer_first: a reviewer needs signoff_ref/, 'error'],
    ['a hub reviewer with the sign-off key missing', (h) => { Object.assign(h.answer_first, { reviewed_by: team.team[0].slug, reviewed_on: '2026-01-02' }); delete h.answer_first.signoff_ref; }, /answer_first: a reviewer needs signoff_ref/, 'error'],
    ['a rule listed twice', (h) => { h.answer_first.rows.push({ ...h.answer_first.rows[0] }); }, /listed twice/, 'warning'],
    ['a table over 6 rows', (h) => { h.answer_first.rows.push(...Object.keys(data.hub_rules).filter((id) => !h.answer_first.rows.some((r) => r.rule === id)).map((rule) => ({ rule, local: 'A local note.' }))); while (h.answer_first.rows.length < 7) h.answer_first.rows.push({ rule: 'pip', local: 'x' }); }, /6 rows at most/, 'warning'],
  ];
  for (const [name, mutate, re, level] of hubCases) {
    test(`${level}: hub: ${name}`, () => {
      const ld = clone(landingData);
      mutate(ld.cities.find((c) => c.slug === 'owensboro-ky'));
      expectLevel(name, ky.validate(data, ctx({ landingData: ld })), re, level);
    });
  }
  test('removing a hub table row only warns (the rule becomes unused), it never blocks the build', () => {
    const ld = clone(landingData);
    const h = ld.cities.find((c) => c.slug === 'owensboro-ky');
    h.answer_first.rows = h.answer_first.rows.filter((r) => r.rule !== 'workers-comp');
    const { errors, warnings } = ky.validate(data, ctx({ landingData: ld }));
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, ['hub_rules.workers-comp: not used on any hub table (remove it or place it)']);
  });
});

describe('renderProductBlock', () => {
  test('auto: heading, every item with its statute link, the other-states line and the checked date', () => {
    const html = ky.renderProductBlock(data, '/personal/auto', { team });
    assert.match(html, /<h2 id="ky-block-title">If you live in Kentucky<\/h2>/);
    const items = html.match(/<li class="ky-block__item">[\s\S]*?<\/li>/g);
    assert.equal(items.length, data.pages['/personal/auto'].facts.length);
    for (const li of items) assert.match(li, /Source: <a href="https:\/\/apps\.legislature\.ky\.gov\/law\/statutes\/statute\.aspx\?id=\d+">KRS /);
    assert.match(html, /The state rules above are Kentucky's\. The other states we're licensed in set their own, so ask us about the rules where you live\./);
    assert.match(html, /Sources checked <time datetime="\d{4}-\d{2}-\d{2}">/);
    // The reviewer line follows the recorded sign-off (data.review): named and dated when recorded, absent when not.
    const signer = team.team.find((m) => m.slug === data.review.reviewer);
    assert.equal(html.includes('Reviewed by'), Boolean(signer));
    if (signer) assert.ok(html.includes(`Reviewed by ${signer.name}, ${signer.title}, on <time datetime="${data.review.reviewed_on}">`));
  });
  test('commercial pages address the business', () => {
    const html = ky.renderProductBlock(data, '/commercial/workers-compensation', { team });
    assert.match(html, /<h2 id="ky-block-title">If your business is in Kentucky<\/h2>/);
    assert.match(html, /ask us about the rules where your business operates\./);
  });
  test('the landlord page speaks to where the rental property is', () => {
    const html = ky.renderProductBlock(data, '/personal/landlord', { team });
    assert.match(html, /<h2 id="ky-block-title">If your rental property is in Kentucky<\/h2>/);
    assert.match(html, /ask us about the rules where the property is\./);
    assert.doesNotMatch(html, /where you live/);
  });
  test('commercial auto: the federal rule is cited as federal, and the closing line claims only the state rules for Kentucky', () => {
    const html = ky.renderProductBlock(data, '/commercial/commercial-auto', { team });
    assert.match(html, /Under federal rules,[\s\S]*?href="https:\/\/www\.ecfr\.gov\/current\/title-49\/section-387\.9">49 CFR 387\.9</);
    assert.match(html, /The state rules above are Kentucky's\./);
    assert.doesNotMatch(html, /These are Kentucky rules/);
    // The private-car minimum is qualified for a motor carrier, with the Kentucky carrier rule and its source.
    assert.match(html, /That minimum is not enough for a motor carrier\.[\s\S]*?>KRS 281\.010\(34\)<\/a>; <a [^>]*>KRS 281\.630\(1\), \(3\)\(a\)</);
    assert.match(html, />KRS 281\.655\(4\), \(11\)</);
  });
  test('commercial auto: the motor carrier rules cover private as well as for-hire operators, and the exemptions are cited', () => {
    const html = ky.renderProductBlock(data, '/commercial/commercial-auto', { team });
    // KRS 281.010(34): "in either a private or for-hire capacity".
    assert.match(html, /privately or for hire, so a business hauling its own goods can be one\./);
    assert.doesNotMatch(html, /such as a taxi/);
    assert.match(html, /Some uses are exempt from those certificate and insurance rules, though not from safety rules\.[\s\S]*?href="https:\/\/apps\.legislature\.ky\.gov\/law\/statutes\/statute\.aspx\?id=53171">KRS 281\.605\(2\)\(a\), \(5\)</);
    // Certificate, then the minimums for "those carriers", then the exemptions, then the federal rule.
    const order = ['That minimum is not enough', "Kentucky sets those carriers' minimums", 'Some uses are exempt', 'Under federal rules'].map((t) => html.indexOf(t.replace(/'/g, '&#39;')));
    assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), JSON.stringify(order));
  });
  test('the auto minimums say they are auto liability, so they read right on the umbrella page too', () => {
    for (const p of ['/personal/auto', '/personal/umbrella', '/commercial/commercial-auto']) {
      assert.match(ky.renderProductBlock(data, p, { team }), /Kentucky&#39;s minimum auto liability coverage is \$25,000/, p);
    }
    assert.doesNotMatch(ky.renderProductBlock(data, '/personal/umbrella', { team }), /The minimum liability coverage is/);
  });
  test('auto: the PIP weekly limit for lost wages is stated with its statute', () => {
    const html = ky.renderProductBlock(data, '/personal/auto', { team });
    assert.match(html, /PIP pays at most \$500 a week for lost wages[\s\S]*?July 15, 2026\.[\s\S]*?>KRS 304\.39-130</);
  });
  test('an unknown fact id is skipped, never a TypeError', () => {
    const d = clone(data);
    d.pages['/personal/auto'].facts = ['nope', 'auto-pip'];
    const html = ky.renderProductBlock(d, '/personal/auto', { team });
    assert.equal((html.match(/<li class="ky-block__item">/g) || []).length, 1);
    d.pages['/personal/auto'].facts = ['nope'];
    assert.equal(ky.renderProductBlock(d, '/personal/auto', { team }), '');
  });
  test('a page with no Kentucky facts renders nothing', () => {
    assert.equal(ky.renderProductBlock(data, '/personal/pet', { team }), '');
    assert.equal(ky.renderProductBlock(data, '/health/medicare', { team }), '');
  });
  test('text is encoded, and a reviewer line appears only with a recorded sign-off', () => {
    const d = clone(data);
    d.facts['auto-pip'].text = 'Pays <b>fast</b> & "fully".';
    const m = team.team[0];
    d.review = { reviewer: m.slug, reviewed_on: '2026-12-01', signoff_ref: null };
    assert.doesNotMatch(ky.renderProductBlock(d, '/personal/auto', { team }), /Reviewed by/);
    d.review.signoff_ref = 'PR comment';
    const html = ky.renderProductBlock(d, '/personal/auto', { team });
    assert.match(html, /Pays &lt;b&gt;fast&lt;\/b&gt; &amp; &quot;fully&quot;\./);
    assert.ok(html.includes(`Reviewed by ${m.name}`));
  });
  test('the block names no partial list of states (the licensed-states guard)', () => {
    const { findStateLists } = require('../scripts/lib/licensed-states-guard');
    for (const p of BATCH_PAGES) assert.deepEqual(findStateLists(ky.renderProductBlock(data, p, { team })), [], p);
  });
});

describe('renderHubAnswer', () => {
  const owensboro = landingData.cities.find((c) => c.slug === 'owensboro-ky');
  test('answer, Updated line and the rules table with sources', () => {
    const html = ky.renderHubAnswer(owensboro, owensboro.city, data, { team });
    assert.match(html, /<h2>How we serve Owensboro<\/h2>/);
    assert.ok(html.includes(owensboro.answer_first.answer.replace(/'/g, '&#39;')));
    assert.match(html, new RegExp(`Updated <time class="page-updated" datetime="${owensboro.answer_first.updated}">`));
    assert.equal((html.match(/<tr role="row"><th scope="row"/g) || []).length, owensboro.answer_first.rows.length);
    assert.match(html, /<caption|aria-labelledby="ky-rules-owensboro-ky"/);
    assert.match(html, /href="https:\/\/msc\.fema\.gov\/portal\/home"/);
    const signer = team.team.find((m) => m.slug === owensboro.answer_first.reviewed_by);
    assert.equal(html.includes('Reviewed by'), Boolean(signer));
    if (signer) assert.ok(html.includes(`Reviewed by <span class="page-reviewed-by" data-reviewed-on="${owensboro.answer_first.reviewed_on}">${signer.name}</span>, ${signer.title}</p>`));
  });
  test('the table labels a federal rule as federal, never as a Kentucky rule', () => {
    const html = ky.renderHubAnswer(owensboro, owensboro.city, data, { team });
    assert.match(html, /<h3 id="ky-rules-owensboro-ky" class="hub-answer__table-title">Kentucky and federal rules and what they mean in Owensboro<\/h3>/);
    assert.match(html, /<th scope="col" role="columnheader">The rule<\/th>/);
    assert.doesNotMatch(html, /Kentucky rule</);
    assert.doesNotMatch(html, /data-label="Kentucky rule"/);
    const rows = html.match(/<tr role="row"><th scope="row"[\s\S]*?<\/tr>/g);
    for (const row of rows) {
      const federal = /data-label="Coverage">Flood</.test(row);
      assert.equal(/<span class="ky-table__scope">Federal rule:<\/span>/.test(row), federal, row.slice(0, 120));
    }
    assert.match(html, /These rules were checked against their sources on/);
  });
  test('the table title follows the scopes of its rows', () => {
    const r = data.hub_rules;
    assert.equal(ky.tableTitle([r.pip, r['auto-liability']]), 'Kentucky rules');
    assert.equal(ky.tableTitle([r.flood]), 'Federal rules');
    assert.equal(ky.tableTitle([r.flood, r.pip]), 'Kentucky and federal rules');
    const h = clone(owensboro);
    h.answer_first.rows = h.answer_first.rows.filter((x) => x.rule !== 'flood');
    assert.match(ky.renderHubAnswer(h, h.city, data, { team }), />Kentucky rules and what they mean in Owensboro</);
  });
  test('every hub rule has a scope, and the flood rule is federal', () => {
    for (const [id, rule] of Object.entries(data.hub_rules)) assert.ok(Object.keys(ky.SCOPES).includes(rule.scope), id);
    assert.equal(data.hub_rules.flood.scope, 'federal');
  });
  test('a hub without answer_first renders nothing (data-driven)', () => {
    const other = landingData.cities.find((c) => !c.answer_first);
    assert.equal(ky.renderHubAnswer(other, other.city, data, { team }), '');
  });
  test('a reviewer shows only when set with a date, a sign-off record and on the team', () => {
    const h = clone(owensboro);
    h.answer_first.reviewed_by = 'not-on-team';
    h.answer_first.reviewed_on = '2026-12-01';
    h.answer_first.signoff_ref = 'PR comment';
    assert.doesNotMatch(ky.renderHubAnswer(h, h.city, data, { team }), /Reviewed by/);
    h.answer_first.reviewed_by = team.team[0].slug;
    h.answer_first.signoff_ref = null;
    assert.doesNotMatch(ky.renderHubAnswer(h, h.city, data, { team }), /Reviewed by/);
    h.answer_first.signoff_ref = 'PR comment';
    assert.match(ky.renderHubAnswer(h, h.city, data, { team }), /Reviewed by <span class="page-reviewed-by" data-reviewed-on="2026-12-01">/);
  });
  test('an unknown rule id is skipped, never a TypeError', () => {
    const h = clone(owensboro);
    h.answer_first.rows = [{ rule: 'nope', local: 'x' }, ...h.answer_first.rows];
    const html = ky.renderHubAnswer(h, h.city, data, { team });
    assert.equal((html.match(/<tr role="row"><th scope="row"/g) || []).length, owensboro.answer_first.rows.length);
    h.answer_first.rows = [{ rule: 'nope', local: 'x' }];
    assert.doesNotMatch(ky.renderHubAnswer(h, h.city, data, { team }), /<table/);
  });
  test('both priority hubs show PIP, and every hub rule is used on some hub', () => {
    for (const slug of PRIORITY_HUBS) assert.ok(landingData.cities.find((c) => c.slug === slug).answer_first.rows.some((r) => r.rule === 'pip'), slug);
    const used = new Set(landingData.cities.flatMap((c) => ((c.answer_first && c.answer_first.rows) || []).map((r) => r.rule)));
    assert.deepEqual(Object.keys(data.hub_rules).filter((id) => !used.has(id)), []);
  });
  test('both priority hubs carry answer_first', () => {
    for (const slug of PRIORITY_HUBS) assert.ok(landingData.cities.find((c) => c.slug === slug).answer_first, slug);
  });
});

describe('dates reach the WebPage markup and the sitemap', () => {
  const office = readJson('data/locations.json').offices[0];
  const page = (main) => `<html><head><title>T</title></head><body><h1>H</h1><main>${main}</main></body></html>`;
  const place = { city: 'Owensboro', state: 'KY', slug: 'owensboro-ky' };
  test('WebPage dateModified is the date the page shows, and is absent without one', () => {
    const [withDate] = _buildHubNodes(page('<p>Updated <time class="page-updated" datetime="2026-12-09">December 9, 2026</time></p>'), place, 'city', office);
    assert.equal(withDate.dateModified, '2026-12-09');
    assert.equal(withDate.reviewedBy, undefined);
    const [without] = _buildHubNodes(page('<p>No date here.</p>'), place, 'city', office);
    assert.equal(without.dateModified, undefined);
  });
  test('a shown reviewer becomes reviewedBy', () => {
    const [n] = _buildHubNodes(page('<p>Updated <time class="page-updated" datetime="2026-12-09">x</time> Reviewed by <span class="page-reviewed-by" data-reviewed-on="2026-12-01">A Person</span></p>'), place, 'city', office);
    assert.deepEqual(n.reviewedBy, { '@type': 'Person', name: 'A Person' });
    assert.equal(n.lastReviewed, '2026-12-01', 'the review date, not the Updated date');
    const [undated] = _buildHubNodes(page('<p>Updated <time class="page-updated" datetime="2026-12-09">x</time> Reviewed by <span class="page-reviewed-by">A Person</span></p>'), place, 'city', office);
    assert.equal(undated.lastReviewed, undefined);
    assert.equal(undated.reviewedBy, undefined);
  });
  test('a built hub publishes its recorded review date', () => {
    for (const slug of PRIORITY_HUBS) {
      const a = landingData.cities.find((c) => c.slug === slug).answer_first;
      const html = fs.readFileSync(path.join(ROOT, 'build', 'insurance', `${slug}.html`), 'utf8');
      assert.equal((html.match(/"lastReviewed":\s*"([^"]+)"/) || [])[1], a.reviewed_on, slug);
    }
  });
  test('sitemap pageFacts reads a WebPage dateModified, and an Article date wins', () => {
    const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
    assert.equal(pageFacts(ld({ '@type': 'WebPage', dateModified: '2026-12-09' })).dateModified, '2026-12-09');
    assert.equal(pageFacts(ld({ '@type': 'WebPage', dateModified: '2026-12-09' }) + ld({ '@type': 'Article', dateModified: '2026-11-01' })).dateModified, '2026-11-01');
    assert.equal(pageFacts(ld({ '@type': 'WebPage' })).dateModified, null);
  });
});

describe('no unsourced cost figures in the P&C copy (BEN-14)', () => {
  // Premium per period ("$200-$500 per year"), savings or premium percentages
  // ("save 15-25%"), loss-cost claims ("can easily reach $100,000"), open-ended
  // amounts ("a $3,000+ vet bill"): scripts/lib/premium-figures.js. A figure may
  // return only with its source, date and Kentucky scope.
  test('the patterns catch the figures the review found, and leave statute amounts alone', () => {
    for (const t of [
      'Affordable coverage starting around $15/month.',
      'Typically $15–$30/month.',
      'Policies start at $1M for around $200–$400/year.',
      'Plans available for dogs and cats starting around $30/month.',
      "a surprise $3,000+ vet bill",
      'Bundling can save 15-25% on premiums.',
      'A slip-and-fall can easily reach $100,000.',
      // Review round 2: the two sentences that still rendered on /personal/earthquake and /personal/umbrella ...
      'Choosing a 5% deductible roughly doubles your premium compared to 15%, so the deductible choice is the biggest pricing lever.',
      'Given that the average dog bite liability claim exceeds $50,000, umbrella coverage for pet owners is particularly valuable.',
      // ... the deductible range the earthquake FAQ kept after products.json dropped it ...
      'Earthquake deductibles are percentage-based (typically 5–15% of dwelling coverage).',
      // ... and the gaps: a period as a word, a multiplier, a spelled-out percentage.
      'A low-risk office might pay $400–$700 annually.',
      'Premiums run $1,200 yearly.',
      'Coverage is about $25 monthly.',
      'Violations can double or triple the per-vehicle premium.',
      'A claim like this halves your rates.',
      'Bundling home and auto typically saves 10 to 25 percent.',
      'Bundling saves 10 percent.',
      'The typical water damage claim runs about $12,000.',
    ]) assert.ok(premiumFigureProblems(t).length > 0, t);
    for (const t of [
      'The minimum liability coverage is $25,000 for bodily injury to one person.',
      'PIP pays at most $500 a week for lost wages.',
      'can be fined $100 to $1,000 per offense',
      'Umbrella policies typically provide $1 million to $5 million of coverage.',
      'Policies issued or renewed on or after July 15, 2026 pay at most $500 a week.',
      'On a $300,000 home, a 10% deductible means $30,000 out of pocket before coverage kicks in.',
      "A mod of 1.3 means you're paying 30% more than average.",
      'Dog bite claims can be large, so umbrella coverage is particularly valuable for pet owners.',
      'A lower percentage deductible costs more, so the deductible is the biggest pricing lever.',
      'An umbrella doubles your protection for a small added cost.',
      'The typical policy has a $1,000 deductible.',
    ]) assert.deepEqual(premiumFigureProblems(t), [], t);
  });
  for (const file of ['data/content-personal.json', 'data/content-commercial.json']) {
    test(file, () => {
      assert.deepEqual(premiumFigureProblemsIn(readJson(file), file), []);
    });
  }
  test('data/products.json: every field of the personal and commercial items (summary, meta_description, cost_factors, ...)', () => {
    assert.deepEqual([
      ...premiumFigureProblemsIn(products.personal, 'products.json personal'),
      ...premiumFigureProblemsIn(products.commercial, 'products.json commercial'),
    ], []);
  });
  test('no personal or commercial product keeps an unsourced typical_cost_range, and the template prints none', () => {
    for (const line of ['personal', 'commercial']) {
      for (const p of products[line]) assert.equal(p.typical_cost_range, undefined, `${line} ${p.id}`);
    }
    const src = fs.readFileSync(path.join(ROOT, 'scripts/builders/pages.js'), 'utf8');
    assert.doesNotMatch(src, /typical_cost_range\)/);
  });
  test('the built P&C pages publish no price figure in their meta, Open Graph, Twitter or JSON-LD descriptions, nor on the line hubs\' cards', () => {
    const BUILD = path.join(ROOT, 'build');
    assert.ok(fs.existsSync(path.join(BUILD, 'index.html')), 'run node tests/helpers/build-for-tests.js (npm test does)');
    const problems = [];
    let pages = 0;
    for (const line of ['personal', 'commercial']) {
      for (const p of products[line]) {
        const rel = `${p.url.slice(1)}.html`;
        const file = path.join(BUILD, rel);
        if (!fs.existsSync(file)) continue;
        pages += 1;
        const described = builtDescriptions(fs.readFileSync(file, 'utf8'));
        assert.ok(described.some(([k]) => k === 'description'), `${rel}: meta description`);
        for (const [k, text] of described) for (const what of premiumFigureProblems(text)) problems.push(`${rel} ${k}: ${what}`);
      }
      const hub = fs.readFileSync(path.join(BUILD, line, 'index.html'), 'utf8');
      for (const m of hub.matchAll(/<p class="card__text">([\s\S]*?)<\/p>/g)) for (const what of premiumFigureProblems(m[1])) problems.push(`${line}/index.html card: ${what}`);
    }
    assert.ok(pages >= 12, `only ${pages} P&C pages found in build/`);
    assert.deepEqual(problems, []);
  });
});

describe('scripts/build.js and the Kentucky facts guard (real builds, throwaway copies)', () => {
  test('a Medicare sentence and a hub reviewer without a sign-off fail the build before any page is written', async () => {
    const site = copySite('ky-facts-guard-');
    try {
      const kf = path.join(site.dir, 'data', 'ky-facts.json');
      const d = JSON.parse(fs.readFileSync(kf, 'utf8'));
      d.facts['auto-pip'].text += ' Medicare pays first.';
      fs.writeFileSync(kf, JSON.stringify(d, null, 2));
      const lf = path.join(site.dir, 'data', 'landing-pages.json');
      const ld = JSON.parse(fs.readFileSync(lf, 'utf8'));
      Object.assign(ld.cities.find((c) => c.slug === 'owensboro-ky').answer_first, { reviewed_by: team.team[0].slug, reviewed_on: '2026-01-02', signoff_ref: null });
      fs.writeFileSync(lf, JSON.stringify(ld, null, 2));
      // No SAGE is needed: the guard runs before the build reaches the intake check.
      const { code, out } = await runBuild(site.dir, 'http://127.0.0.1:9');
      assert.notEqual(code, 0, out);
      assert.match(out, /Kentucky facts guard failed \(2 issue\(s\)\)/);
      assert.match(out, /facts\.auto-pip: contains Medicare/);
      assert.match(out, /owensboro-ky\.answer_first: a reviewer needs signoff_ref/);
      assert.ok(!fs.existsSync(path.join(site.dir, 'build', 'personal', 'auto.html')), 'no page was written');
    } finally {
      site.done();
    }
  });
  test('a warning (a hub rule no table uses) is printed and the build completes', async () => {
    const site = copySite('ky-facts-warn-');
    const sage = await startStubSage(() => goodRules(site.dir));
    try {
      const kf = path.join(site.dir, 'data', 'ky-facts.json');
      const d = JSON.parse(fs.readFileSync(kf, 'utf8'));
      d.hub_rules.extra = { coverage: 'Extra', scope: 'kentucky', rule: 'A rule.', sources: [{ src: 'krs-304.39-110', pin: '' }] };
      fs.writeFileSync(kf, JSON.stringify(d, null, 2));
      const { code, out } = await runBuild(site.dir, sage.url);
      assert.match(out, /Kentucky facts: 1 warning\(s\) \(the build goes on; CI fails on them\)/);
      assert.match(out, /hub_rules\.extra: not used on any hub table/);
      assert.doesNotMatch(out, /Kentucky facts guard failed/);
      assert.equal(code, 0, out.slice(-3000));
      assert.ok(fs.existsSync(path.join(site.dir, 'build', 'personal', 'auto.html')), 'the pages were written');
    } finally {
      await sage.close();
      site.done();
    }
  });
  test('scripts/build.js wires the guard with the shared context, throws on errors and only prints warnings', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'build.js'), 'utf8');
    assert.match(src, /const \{ errors: kyErrors, warnings: kyWarnings \} = validateKyFacts\(kyFacts, validationContext\(\{ products, landingData, team \}\)\)/);
    assert.match(src, /if \(kyErrors\.length\) \{[\s\S]*?throw new Error/);
    assert.doesNotMatch(src.slice(src.indexOf('if (kyWarnings.length)'), src.indexOf('if (kyErrors.length)')), /throw/);
    assert.match(src, /throw new Error\(`Kentucky facts guard failed/);
    assert.ok(src.indexOf('Kentucky facts guard failed') < src.indexOf('generateProductPage('), 'the guard runs before the pages are generated');
  });
});

describe('the built site', () => {
  const BUILD = path.join(ROOT, 'build');
  const read = (rel) => fs.readFileSync(path.join(BUILD, rel), 'utf8');
  test('npm test built build/ first', () => {
    assert.ok(fs.existsSync(path.join(BUILD, 'index.html')), 'run node tests/helpers/build-for-tests.js (npm test does)');
  });
  test('each batch page shows the Kentucky block after "Who needs"; health and life pages never do', () => {
    for (const p of BATCH_PAGES) {
      const html = read(`${p.slice(1)}.html`);
      assert.equal((html.match(/class="ky-block"/g) || []).length, 1, p);
      const ky1 = html.indexOf('class="ky-block"');
      const covers = html.search(/<h2>What (?:does|is) [^<]*cover/);
      if (covers > 0) assert.ok(ky1 < covers, `${p}: block before the coverage list`);
    }
    for (const line of ['health', 'life']) {
      for (const p of products[line]) {
        const rel = `${p.url.slice(1)}.html`;
        if (fs.existsSync(path.join(BUILD, rel))) assert.doesNotMatch(read(rel), /class="ky-block"/, p.url);
      }
    }
  });
  test('the priority hubs open answer-first, and their WebPage dateModified and sitemap lastmod match the Updated line', () => {
    const sitemap = read('sitemap.xml');
    for (const slug of PRIORITY_HUBS) {
      const html = read(`insurance/${slug}.html`);
      const main = html.slice(html.indexOf('<main'));
      const answer = main.indexOf('class="hub-answer"');
      const why = main.search(/<h2>Why /);
      assert.ok(answer > 0 && answer < why, `${slug}: the answer comes before the context`);
      const shown = (main.match(/class="page-updated" datetime="(\d{4}-\d{2}-\d{2})"/) || [])[1];
      assert.ok(shown, slug);
      const webPage = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((m) => { try { return JSON.parse(m[1]); } catch { return null; } })
        .find((n) => n && n['@type'] === 'WebPage');
      assert.equal(webPage.dateModified, shown, slug);
      assert.match(sitemap, new RegExp(`<loc>https://www\\.thewayagency\\.com/insurance/${slug}</loc>\\n    <lastmod>${shown}</lastmod>`), slug);
    }
  });
  test('hubs without answer_first are unchanged: no answer block, no dateModified', () => {
    const plain = landingData.cities.find((c) => !c.answer_first);
    const html = read(`insurance/${plain.slug}.html`);
    assert.doesNotMatch(html, /class="hub-answer"/);
    assert.doesNotMatch(html, /"dateModified"/);
  });
});
