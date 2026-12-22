/**
 * Answer-first industry and carrier pages (AI-answer plan A5): the answer comes
 * first, no Kentucky rule is stated without the licensed sign-off, and a
 * carrier fact names the carrier page it was read on.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const landingData = require('../data/landing-pages.json');
const carriers = require('../data/carriers.json');
const kyFacts = require('../data/ky-facts.json');
const products = require('../data/products.json');
const { generateIndustryPage, generateCarrierPage } = require(path.join('..', 'scripts', 'builders', 'pages.js'));

const ctx = {
  office: { phone: '(502) 413-5335', phone_raw: '5024135335', email: 'x@example.com', address: {} },
  products, landingData, carriers, team: { members: [] }, internalLinks: require('../data/internal-links.json'),
  renderNav: () => '', renderFooter: () => '', renderScripts: () => '',
};
const main = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const words = (html) => main(html).replace(/<[^>]+>/g, ' ').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/\s+/g, ' ');

const industries = landingData.industries.filter((i) => i.answer);
const profiled = Object.values(carriers).filter(Array.isArray).flat().filter((c) => c.profile);

describe('answer-first industry pages', () => {
  test('the two pages AI assistants send people to are answer-first', () => {
    assert.deepEqual(industries.map((i) => i.slug).sort(), ['electrical-contractors', 'roofing-contractors']);
  });

  for (const ind of industries) {
    test(`${ind.slug}: the answer is the first heading, and every section prints`, () => {
      const html = generateIndustryPage(ind, ctx);
      const t = words(html);
      assert.equal(main(html).match(/<h2>([^<]*)<\/h2>/)[1], ind.answer.question);
      for (const s of [ind.answer.text, ind.contracts, ind.example, ...ind.coverage_notes.map((n) => n.text), ...ind.faqs.map((f) => f.answer)]) {
        assert.ok(t.includes(s), s.slice(0, 60));
      }
      assert.match(t, /This example is made up\./);
      assert.doesNotMatch(html, /undefined|\[object Object\]/);
      assert.deepEqual(ind.coverage_notes.map((n) => n.name), ind.typical_coverage);
    });

    test(`${ind.slug}: states no Kentucky rule itself; links only to pages with a signed Kentucky block`, () => {
      const copy = JSON.stringify(ind);
      assert.equal(ind.ky_notes, undefined);
      assert.doesNotMatch(copy, /\bKRS\b|Kentucky (?:law )?requires|\$\d/);
      for (const l of ind.ky_links) {
        const [page, hash] = l.url.split('#');
        assert.ok(kyFacts.pages[page], page);
        assert.equal(hash, 'ky-block-title');
      }
    });
  }
});

describe('sourced carrier profiles', () => {
  test('Steadily has one', () => assert.deepEqual(profiled.map((c) => c.slug), ['steadily']));

  for (const c of profiled) {
    test(`${c.slug}: every fact links the carrier's own site, dated, with no unsourced strengths`, () => {
      const html = generateCarrierPage(c, 'personal', ctx);
      const t = words(html);
      assert.equal(main(html).match(/<h2>([^<]*)<\/h2>/)[1], c.profile.answer.question);
      assert.match(c.profile.read_on, /^\d{4}-\d{2}-\d{2}$/);
      for (const f of [...c.profile.facts, ...c.profile.links]) {
        assert.equal(new URL(f.url).hostname, 'www.steadily.com');
        assert.ok(html.includes(`href="${f.url}"`), f.url);
        assert.ok(t.includes(f.text), f.text);
      }
      assert.doesNotMatch(t, /Why we recommend/);
      assert.match(t, /We're an independent agency, not Steadily\./);
      assert.match(html, /\/intake\/\?product=dwelling_fire/);
      assert.doesNotMatch(html, /undefined|\[object Object\]/);
    });
  }

  test('a carrier without a profile keeps its page', () => {
    const geico = Object.values(carriers).filter(Array.isArray).flat().find((c) => c.slug === 'geico');
    const t = words(generateCarrierPage(geico, 'personal', ctx));
    assert.match(t, /Why we recommend/);
    assert.doesNotMatch(t, /says it covers/);
  });
});
