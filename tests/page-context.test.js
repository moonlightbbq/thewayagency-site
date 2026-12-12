/**
 * Page context (lead-measurement 3.3.1, Appendix A, CONV-09): what each page is
 * ABOUT, as page_type / page_line / page_market, written into the head at build
 * time. Markets follow owner decision D5 and are never offices.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { pageContextFor, marketFor, marketFromSlug, normalisePath, MARKETS, LINES, PAGE_TYPES } = require('../scripts/lib/page-context');

const is = (p, type, line, market, opts) => assert.deepEqual(pageContextFor(p, opts), { page_type: type, page_line: line, page_market: market }, p);

describe('pageContextFor: Appendix A', () => {
  test('homepage and fixed pages', () => {
    is('/', 'homepage', 'general', 'none');
    is('/contact', 'contact', 'general', 'none');
    is('/intake/', 'quote_form', 'general', 'none');
    is('/terms', 'legal', 'general', 'none');
    is('/privacy', 'legal', 'general', 'none');
    is('/information-security', 'legal', 'general', 'none');
    is('/forrest-frank-2026', 'giveaway', 'general', 'none');
    is('/about/', 'about', 'general', 'none');
    is('/about/team', 'about', 'general', 'none');
    is('/about/careers/intern', 'careers', 'general', 'none');
    is('/portal/', 'portal', 'general', 'none');
    is('/login', 'portal', 'general', 'none');
    is('/something-new', 'other', 'general', 'none');
  });

  test('line hubs, products and industries', () => {
    is('/personal/', 'line_hub', 'personal', 'none');
    is('/health', 'line_hub', 'health', 'none');
    is('/commercial/commercial-auto', 'product', 'commercial', 'none');
    is('/health/medicare', 'product', 'health', 'none');
    is('/industries/roofing-contractors', 'industry', 'commercial', 'none');
    is('/industries/', 'industry', 'commercial', 'none');
    is('/personal/not-a-real-product', 'other', 'general', 'none');
  });

  test('D5 markets: Daviess is owensboro, Bullitt is mt-washington, the other states by state', () => {
    is('/insurance/owensboro-ky', 'geo_hub', 'general', 'owensboro');
    is('/insurance/daviess-county-ky', 'geo_hub', 'general', 'owensboro');
    is('/insurance/mt-washington-ky', 'geo_hub', 'general', 'mt-washington');
    is('/insurance/shepherdsville-ky', 'geo_hub', 'general', 'mt-washington');
    is('/insurance/louisville-ky', 'geo_hub', 'general', 'ky-other');
    is('/insurance/henderson-ky', 'geo_hub', 'general', 'ky-other');
    is('/insurance/evansville-in', 'geo_hub', 'general', 'in');
    is('/insurance/nashville-tn', 'geo_hub', 'general', 'tn');
    is('/insurance/nowhere-ky', 'other', 'general', 'none');
  });

  test('marketFor: Ohio is its own market, an unknown state is none', () => {
    assert.equal(marketFor('KY', 'Daviess County'), 'owensboro');
    assert.equal(marketFor('KY', 'Bullitt County'), 'mt-washington');
    assert.equal(marketFor('KY', 'Jefferson County'), 'ky-other');
    assert.equal(marketFor('ky', 'Jefferson County'), 'ky-other');
    assert.equal(marketFor('IN', 'Hamilton County'), 'in');
    assert.equal(marketFor('TN', 'Hamilton County'), 'tn');
    assert.equal(marketFor('OH', 'Hamilton County'), 'oh');
    assert.equal(marketFor('TX', 'Harris County'), 'none');
    assert.equal(marketFor(undefined, undefined), 'none');
  });

  test('carriers', () => {
    is('/carriers/', 'carriers_index', 'general', 'none');
    const carriers = require('../data/carriers.json');
    const onlyPersonal = carriers.personal.find((c) => !carriers.commercial.some((x) => x.slug === c.slug));
    assert.ok(onlyPersonal);
    is('/carriers/' + onlyPersonal.slug, 'carrier', 'personal', 'none');
  });

  test('blog: front matter first, then the slug; priority markets win; category sets the line', () => {
    is('/blog/', 'blog_index', 'general', 'none');
    is('/blog/mt-washington-auto-insurance', 'blog_post', 'general', 'mt-washington');
    is('/blog/best-auto-insurance-rates-mt-washington-ky', 'blog_post', 'general', 'mt-washington');
    is('/blog/home-insurance-shepherdsville-ky-bullitt-county', 'blog_post', 'general', 'mt-washington');
    is('/blog/ohio-river-flood-risk-henderson-owensboro', 'blog_post', 'general', 'owensboro');
    is('/blog/insurance-tips-indianapolis-homeowners', 'blog_post', 'general', 'in');
    is('/blog/insurance-tips-louisville-homeowners', 'blog_post', 'general', 'ky-other');
    is('/blog/understanding-deductibles', 'blog_post', 'general', 'none');
    // The ohio-river posts are about a river, not the state.
    is('/blog/boating-safety-insurance-ohio-river', 'blog_post', 'general', 'none');
    is('/blog/understanding-deductibles', 'blog_post', 'commercial', 'owensboro', { post: { category: 'commercial', market: 'owensboro' } });
    is('/blog/understanding-deductibles', 'blog_post', 'general', 'none', { post: { category: 'life_health', market: 'nonsense' } });
    is('/blog/medicare-guide', 'blog_post', 'health', 'tn', { post: { category: 'Health', market: 'tn' } });
  });

  test('normalisation: .html, index.html, trailing slash, query, hash, case, a full URL', () => {
    for (const p of ['/insurance/owensboro-ky.html', '/insurance/owensboro-ky/', '/insurance/owensboro-ky/index.html',
      '/Insurance/Owensboro-KY?utm_source=x#top', 'https://www.thewayagency.com/insurance/owensboro-ky', 'insurance/owensboro-ky']) {
      is(p, 'geo_hub', 'general', 'owensboro');
    }
    assert.equal(normalisePath(''), '/');
    assert.equal(normalisePath(null), '/');
    assert.equal(normalisePath('/index.html'), '/');
    assert.equal(normalisePath('//contact//'), '/contact');
    is('/index.html', 'homepage', 'general', 'none');
    is('/contact.html', 'contact', 'general', 'none');
    is('/intake/index.html', 'quote_form', 'general', 'none');
  });

  test('never throws on junk', () => {
    for (const j of [undefined, null, 0, {}, [], '\u0000', '/%E0%A4%A', '/'.repeat(5000), '?????']) {
      const c = pageContextFor(j);
      assert.ok(PAGE_TYPES.includes(c.page_type));
    }
  });

  test('marketFromSlug', () => {
    assert.equal(marketFromSlug('bullitt-county-guide'), 'mt-washington');
    assert.equal(marketFromSlug('daviess-fall-checklist'), 'owensboro');
    assert.equal(marketFromSlug('mount-washington-home'), 'mt-washington');
    assert.equal(marketFromSlug('owensboro-and-louisville'), 'owensboro');
    assert.equal(marketFromSlug('cars'), 'none');
    assert.equal(marketFromSlug(''), 'none');
  });
});

describe('every output is inside the enums, for every route the data names', () => {
  test('data-driven routes', () => {
    const landing = require('../data/landing-pages.json');
    const products = require('../data/products.json');
    const routes = ['/', '/blog/', '/carriers/', '/industries/'];
    landing.cities.forEach((c) => routes.push('/insurance/' + c.slug));
    landing.counties.forEach((c) => routes.push('/insurance/' + c.slug));
    landing.industries.forEach((i) => routes.push('/industries/' + i.slug));
    for (const line of Object.keys(products)) products[line].forEach((p) => routes.push(`/${line}/${p.slug}`));
    assert.ok(routes.length > 60);
    for (const r of routes) {
      const c = pageContextFor(r);
      assert.ok(PAGE_TYPES.includes(c.page_type), `${r} type ${c.page_type}`);
      assert.ok(LINES.includes(c.page_line), `${r} line ${c.page_line}`);
      assert.ok(MARKETS.includes(c.page_market), `${r} market ${c.page_market}`);
      assert.notEqual(c.page_type, 'other', `${r} was not recognised`);
    }
  });

  test('every blog post slug in src/blog and src/pages/blog', () => {
    const slugs = [
      ...fs.readdirSync(path.join(__dirname, '..', 'src', 'blog')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)),
      ...fs.readdirSync(path.join(__dirname, '..', 'src', 'pages', 'blog')).filter((f) => f.endsWith('.html') && f !== 'index.html').map((f) => f.slice(0, -5)),
    ];
    assert.ok(slugs.length > 50);
    for (const s of slugs) {
      const c = pageContextFor('/blog/' + s);
      assert.equal(c.page_type, 'blog_post', s);
      assert.ok(MARKETS.includes(c.page_market), s);
    }
  });
});
