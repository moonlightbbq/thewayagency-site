/**
 * The blog template and index (site review 2026-12, batch "blog"):
 *
 *   VIS-17   the mid-post CTA sits between two sections, never between a
 *            heading and its answer; non-health copy names the topic and
 *            place and pairs Call with Text; health copy is unchanged;
 *   DES-11   one byline block with the author's photo and an Updated date only
 *            for a real update; sentence-case template headings; the hand-made
 *            pages lose the grey CTA box above the banner, label product
 *            cards "Related coverage", and share the byline and heading case;
 *   VIS-16   every published post lands in a category filter; the index leads
 *            with the priority markets' local guides; cards name category,
 *            author and date; twelve show at first.
 *
 * Pure where it can be (renders fixtures and src/blog in memory); the last
 * block reads the build/ that `npm test` makes first (tests/helpers/build-for-tests.js).
 * The list rendering (A11Y-10) is tests/blog-markdown-lists.test.js.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const {
  markdownToHtml, parseFrontMatter, generateBlogPost, generateBlogIndex,
  injectMidPostCTA, midPostCtaOffset, sitePath, sentenceCaseTopic,
} = require('../scripts/generate-blog');
const {
  postCategory, featuredLocalPosts, localPlace, updatedDate, CATEGORIES, lineOfCluster,
} = require('../scripts/lib/blog-taxonomy');
const { LEGACY_BLOG_PAGES, LEGACY_BLOG_CATEGORIES, LEGACY_BLOG_AUTHORS, legacyPageProblem } = require('../scripts/lib/legacy-blog-pages');
const { blogHtmlProblems } = require('../scripts/lib/blog-html-guard');
const { relatedBlockedProblems } = require('../scripts/lib/link-structure-check');

const ROOT = path.join(__dirname, '..');
const BLOG_SRC = path.join(ROOT, 'src', 'blog');
const LEGACY_SRC = path.join(ROOT, 'src', 'pages', 'blog');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const doc = (html) => new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
/** <li> whose parent is not a <ul> or <ol>, after HTML5 parsing. */
const orphanItems = (html) => [...doc(html).querySelectorAll('li')].filter((li) => !/^(UL|OL)$/.test(li.parentElement.tagName));

const markdownPosts = () => fs.readdirSync(BLOG_SRC).filter((f) => f.endsWith('.md') && f !== 'README.md')
  .map((f) => ({ file: f, ...parseFrontMatter(fs.readFileSync(path.join(BLOG_SRC, f), 'utf8')) }));

describe('VIS-17: the mid-post CTA sits between sections', () => {
  const sections = (n) => {
    let html = '<p class="text-lg">Intro.</p>\n';
    for (let i = 1; i <= n; i++) html += `<h2 id="s${i}">Section ${i}</h2>\n<p>Answer ${i}.</p>\n`;
    return html;
  };
  const CTA = '<div class="blog-inline-cta">';
  const count = (html) => html.split(CTA).length - 1;
  const afterHeading = (html) => /<\/h[1-6]>\s*<div class="blog-inline-cta">/.test(html);

  test('5 H2s: one CTA, directly before the 4th H2, with section 3 whole above it', () => {
    const out = injectMidPostCTA(sections(5), 'personal', '/personal/home');
    assert.equal(count(out), 1);
    assert.ok(!afterHeading(out));
    assert.match(out.slice(out.indexOf(CTA)), /^<div class="blog-inline-cta">[\s\S]*?<\/div>\s*<h2 id="s4">/);
    assert.ok(out.indexOf('<p>Answer 3.</p>') < out.indexOf(CTA));
  });

  test('3 H2s: before the 3rd; fewer than 3: none; a boundary after a bare heading is skipped', () => {
    const three = injectMidPostCTA(sections(3), 'personal', '');
    assert.match(three.slice(three.indexOf(CTA)), /<\/div>\s*<h2 id="s3">/);
    for (const n of [0, 1, 2]) assert.equal(injectMidPostCTA(sections(n), 'personal', ''), sections(n));
    const bare = '<p>i</p><h2>A</h2><p>a</p><h2>B</h2><p>b</p><h2>C</h2><p>c</p><h3>Bare</h3><h2>D</h2><p>d</p><h2>E</h2><p>e</p>';
    assert.equal(midPostCtaOffset(bare), bare.indexOf('<h2>E</h2>'));
  });

  test('every post with 3 or more H2s gets exactly one CTA, at a section boundary, never right after a heading', () => {
    let checked = 0;
    for (const { file, meta, body } of markdownPosts()) {
      const html = markdownToHtml(body);
      const out = injectMidPostCTA(html, meta.category || '', sitePath(meta.related_page));
      if ((html.match(/<h2[\s>]/g) || []).length < 3) { assert.equal(out, html, file); continue; }
      checked++;
      assert.equal(count(out), 1, file);
      assert.ok(!afterHeading(out), `${file}: the CTA follows a heading`);
      assert.match(out.slice(out.indexOf(CTA)), /^<div class="blog-inline-cta">[\s\S]*?<\/div>\s*<h2[\s>]/, `${file}: not at a section boundary`);
    }
    assert.ok(checked > 40, `checked ${checked}`);
  });

  test('a non-health post names its topic and place, and pairs Call with Text to the office', () => {
    const out = injectMidPostCTA(sections(4), 'personal', '/personal/flood', { place: 'Owensboro' });
    assert.match(out, /Questions about flood insurance in Owensboro\?/);
    // The CTA system's button (chrome batch VIS-15): "Get a Free Quote" stays only on held health posts.
    assert.match(out, /href="\/intake\/\?product=flood" class="btn btn--primary">Get a Quote</);
    assert.match(out, /href="sms:\+15024135335"/);
    assert.match(out, /href="tel:\+15024135335"/);
    assert.match(injectMidPostCTA(sections(4), 'commercial', ''), /Questions about business insurance\?/);
    const fromCalendar = injectMidPostCTA(sections(4), 'personal', '', { topicPage: '/personal/flood.html' });
    assert.match(fromCalendar, /Questions about flood insurance\?/, 'the calendar product page names the topic');
    assert.match(fromCalendar, /href="\/intake\/"/, 'without a related_page the quote link keeps no prefill');
    assert.match(injectMidPostCTA(sections(4), 'personal', '', { tags: ['owensboro', 'flood-insurance'], place: 'Owensboro' }), /Questions about flood insurance in Owensboro\?/, 'a tag that names a product');
    assert.match(injectMidPostCTA(sections(4), 'personal', '', { tags: 'community, local' }), /Questions about personal insurance\?/);
  });

  test('a health post asks for a request and says a licensed agent follows up: no free offer, no comparison claim, no call or text link', () => {
    for (const [cat, rel, fmCat] of [['health', '', 'health'], ['health', '/health/group-health', ''], ['life_health', '', 'life_health']]) {
      const out = injectMidPostCTA(sections(4), cat, rel, { frontMatterCategory: fmCat });
      const label = { health: 'health insurance', life_health: 'life and health insurance', '': 'insurance' }[fmCat];
      assert.match(out, new RegExp(`Need help with ${label}\\?`), `${cat} ${rel}`);
      assert.match(out, /Send us your question, and someone from our agency will follow up\./);
      assert.match(out, />Send a Request</);
      assert.doesNotMatch(out, /tel:|sms:|Questions about|[Ff]ree|[Ww]e compare/);
    }
  });

  test('a CTA topic reads as running text: "workers\' compensation", "final expense insurance", acronyms kept', () => {
    assert.equal(sentenceCaseTopic('Workers Compensation'), "workers' compensation");
    assert.equal(sentenceCaseTopic('Final Expense'), 'final expense insurance');
    assert.equal(sentenceCaseTopic('Flood Insurance'), 'flood insurance');
    assert.equal(sentenceCaseTopic('RV Insurance'), 'RV insurance');
    const out = injectMidPostCTA(sections(4), 'commercial', '', { tags: ['workers-compensation'] });
    assert.match(out, /Questions about workers&#39; compensation\?/);
  });
});

describe('DES-11: the post template', () => {
  const BODY = markdownToHtml(`${'word '.repeat(60)}\n\n## One\n\nA.\n\n## Two\n\nB.\n\n## Three\n\nC.\n\n## Four\n\nD.`);
  const TEAM = [{ slug: 'test-author', name: 'Test Author A', title: 'Licensed Test Agent' }];
  const base = { title: 'SYNTHETIC post', slug: 'test-template', description: 'SYNTHETIC', date: '2026-03-27', related_page: '/personal/flood.html' };

  test('the byline: one block, the team member\'s photo, Published and an Updated date only for a later `modified`', () => {
    const html = generateBlogPost({ ...base, author_slug: 'test-author', modified: '2026-05-16' }, BODY, [],
      { team: TEAM, photos: { 'test-author': '/src/assets/images/team/test-author.webp' } });
    const meta = html.match(/<div class="blog-meta blog-meta--post">[\s\S]*?<\/div>/)[0];
    assert.match(meta, /<img class="blog-meta__avatar" src="\/src\/assets\/images\/team\/test-author\.webp" alt=""/);
    assert.match(meta, /Written by <a href="\/about\/team#test-author" class="blog-meta__author">Test Author A<\/a>, Licensed Test Agent, The Way Agency/);
    assert.match(meta, /Published <time datetime="2026-03-27">March 27, 2026<\/time>/);
    assert.match(meta, /Updated <time datetime="2026-05-16">May 16, 2026<\/time>/);
    assert.doesNotMatch(meta, /<span>\|<\/span>/, 'no "|" read out as text');
    assert.doesNotMatch(meta, /color:var\(--cyan\)/, 'no cyan text on white (2.2:1)');
    const same = generateBlogPost({ ...base, modified: '2026-03-27' }, BODY, []);
    assert.doesNotMatch(same, /Updated </);
    assert.doesNotMatch(same, /blog-meta__avatar/, 'the agency byline has no photo');
    assert.deepEqual(blogHtmlProblems(html, 'blog/test-template.html'), []);
  });

  test('updatedDate: a back-posted entry\'s go-live date is not an update', () => {
    assert.equal(updatedDate({ date: '2026-10-17', modified: '2026-12-12' }, { display_date: '2026-10-17', publish_date: '2026-12-12' }), '');
    assert.equal(updatedDate({ date: '2026-03-27', modified: '2026-05-16' }, {}), '2026-05-16');
    assert.equal(updatedDate({ date: '2026-03-27', modified: 'soon' }, {}), '');
    assert.equal(updatedDate({ date: '2026-03-27', modified: '2026-01-01' }, {}), '');
  });

  test('template headings are sentence case; the coverage card names the product; the hero links the post\'s category filter', () => {
    const html = generateBlogPost(base, BODY, [{ question: 'SYNTHETIC?', answer: 'SYNTHETIC.' }]);
    assert.match(html, />Related coverage<\/h2>/);
    assert.match(html, />Frequently asked questions<\/h2>/);
    assert.doesNotMatch(html, /Related Coverage|Related Articles/);
    assert.match(html, /<h3 class="card__title"[^>]*>Flood Insurance<\/h3>/);
    assert.match(html, /<a href="\/blog\/\?category=personal"[^>]*>Personal<\/a>/);
    assert.match(html, /<meta property="article:section" content="personal">/);
  });

  test('"Related coverage" and "Related articles": one section shape, one heading level and size, on generated and hand-made posts', () => {
    const html = generateBlogPost(base, BODY, []);
    assert.match(html, /<section class="post-related">\s*<h2 class="post-related__heading">Related coverage<\/h2>\s*<div class="related-posts">[\s\S]*?<\/div>\s*<\/section>/);
    assert.doesNotMatch(html, /<h2 style="[^"]*">Related/);
    for (const file of Object.keys(LEGACY_BLOG_PAGES)) {
      if (file === 'index.html' || file === 'medicare-enrollment-guide.html') continue;
      const page = fs.readFileSync(path.join(LEGACY_SRC, file), 'utf8');
      assert.match(page, /<section class="post-related">\s*<h2 class="post-related__heading">(Related coverage|Related articles|Keep reading)<\/h2>/, file);
      assert.doesNotMatch(page, /<h2 style="[^"]*">(Related|Keep reading)/, file);
    }
    const css = fs.readFileSync(path.join(ROOT, 'src/css/blog.css'), 'utf8');
    assert.match(css, /\.blog-content \.post-related__heading\{font-size:var\(--text-2xl\);/);
  });

  test('the hand-made pages: no grey CTA box above the banner, product cards labelled "Related coverage" (the Medicare guide waits on the health review)', () => {
    for (const file of Object.keys(LEGACY_BLOG_PAGES)) {
      const html = fs.readFileSync(path.join(LEGACY_SRC, file), 'utf8');
      assert.equal(legacyPageProblem(file, html), null, `${file}: its hash is the frozen one`);
      if (file === 'index.html' || file === 'medicare-enrollment-guide.html') continue;
      assert.doesNotMatch(html, /Ready to get covered\?/, file);
      const article = html.slice(html.indexOf('<article'), html.indexOf('</article>'));
      assert.doesNotMatch(article, /class="btn btn--primary/, `${file}: the banner below is the one quote button`);
      assert.match(html.slice(html.indexOf('</article>')), /<section class="cta-banner">[\s\S]*?href="\/intake\/[^"]*" class="btn btn--primary/, file);
      const h = /<h2[^>]*>(Related [^<]+|Keep reading)<\/h2>\s*<div class="related-posts">([\s\S]*?)\n {6}<\/div>/.exec(html);
      assert.ok(h, `${file}: related block`);
      const hrefs = [...h[2].matchAll(/<a href="([^"]+)" class="card"/g)].map((m) => m[1]);
      const posts = hrefs.filter((x) => x.startsWith('/blog/'));
      const expected = posts.length === hrefs.length ? 'Related articles' : posts.length === 0 ? 'Related coverage' : 'Keep reading';
      assert.equal(h[1], expected, `${file}: ${hrefs.join(', ')}`);
    }
  });

  // Proper nouns and terms that keep their capitals inside a sentence-case heading.
  const KEEP_CASE = new Set(['Kentucky', "Kentucky's", 'New', 'Madrid', 'Seismic', 'Zone', 'PIP', '(MFA)', 'Wi-Fi', 'HO-3', 'DP-3', '(ALE)']);
  /** The capitalised words of a heading that sentence case would lower. */
  const titleCaseWords = (heading) => heading.split(/\s+/).filter((w, i, all) =>
    i > 0 && /^[A-Z]/.test(w) && !/:$/.test(all[i - 1]) && !/^\d+\.$/.test(all[i - 1]) && !KEEP_CASE.has(w.replace(/[?,.:]$/, '')));

  test('the hand-made pages: sentence-case headings and the editorial byline, as on a generated post', () => {
    const team = new Map(readJson('data/team.json').team.map((m) => [m.name, m]));
    for (const file of Object.keys(LEGACY_BLOG_PAGES)) {
      if (file === 'index.html' || file === 'medicare-enrollment-guide.html') continue;
      const html = fs.readFileSync(path.join(LEGACY_SRC, file), 'utf8');
      const article = doc(html.slice(html.indexOf('<article'), html.indexOf('</article>') + '</article>'.length));
      for (const h of article.querySelectorAll('h2:not([class]), h3:not([class])')) {
        assert.deepEqual(titleCaseWords(h.textContent.trim()), [], `${file}: "${h.textContent.trim()}"`);
      }
      assert.match(html, /<h2>Frequently asked questions<\/h2>/, file);

      const meta = article.querySelector('.blog-meta');
      assert.equal(meta.className, 'blog-meta blog-meta--post', file);
      assert.doesNotMatch(meta.innerHTML, /<span>\|<\/span>/, `${file}: no "|" read out as text`);
      const author = meta.querySelector('a.blog-meta__author');
      const member = team.get(author.textContent);
      assert.ok(member, `${file}: ${author.textContent} is on data/team.json`);
      assert.equal(author.getAttribute('href'), `/about/team#${member.slug}`, file);
      const photo = meta.querySelector('img.blog-meta__avatar');
      assert.equal(photo ? photo.getAttribute('src') : '', fs.existsSync(path.join(ROOT, member.photo)) ? member.photo : '', `${file}: the photo shows when its file exists`);
      if (photo) assert.equal(photo.getAttribute('alt'), '', file);
      const time = meta.querySelector('.blog-meta__dates > .blog-meta__date-list > span > time');
      const iso = time.getAttribute('datetime');
      assert.equal(new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), time.textContent, `${file}: datetime ${iso}`);
    }
    assert.deepEqual(titleCaseWords('Step 1: Check for Injuries'), ['Injuries'], 'the check finds title case');
  });

  test('blog.css: the CTA spacing rules outrank the CTA paragraph reset; the date dots never open a wrapped line', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'blog.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
    // [ids, classes + attributes + pseudo-classes, elements] of one selector.
    const specificity = (sel) => {
      const s = sel.replace(/::[a-z-]+/g, '');
      return [(s.match(/#[\w-]+/g) || []).length,
        (s.match(/\.[\w-]+|\[[^\]]*\]|:[a-z-]+/g) || []).length,
        (s.replace(/[#.:][\w-]+|\[[^\]]*\]/g, ' ').match(/(^|[\s>+~])[a-z][a-z0-9]*/g) || []).length];
    };
    const beats = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
    const resets = rules.filter((r) => /\.blog-inline-cta\b[^,]*\bp$/.test(r.sel) && /(^|;)\s*margin\s*:/.test(r.body));
    assert.ok(resets.length >= 1, 'the CTA paragraph reset is there');
    for (const cls of ['blog-inline-cta__text', 'blog-inline-cta__actions']) {
      const spacing = rules.filter((r) => r.sel.endsWith(`.${cls}`) && /margin-top\s*:/.test(r.body));
      assert.equal(spacing.length, 1, cls);
      for (const reset of resets) {
        assert.ok(beats(specificity(spacing[0].sel), specificity(reset.sel)),
          `${spacing[0].sel} (${specificity(spacing[0].sel)}) must outrank ${reset.sel} (${specificity(reset.sel)})`);
      }
    }
    assert.ok(beats(specificity('.a .b > .c'), specificity('.a .b > p')) && !beats(specificity('.a .c'), specificity('.a .b p')), 'the specificity helper');

    const rule = (sel) => (rules.find((r) => r.sel === sel) || { body: '' }).body;
    assert.match(rule('.blog-meta__dates'), /overflow:hidden/);
    const pull = /margin-left:-([\d.]+rem)/.exec(rule('.blog-meta__date-list'));
    const dot = /width:([\d.]+rem)/.exec(rule('.blog-meta__date-list > span::before'));
    assert.ok(pull && dot && pull[1] === dot[1], 'the list is pulled left by exactly one dot');
    assert.ok(!rules.some((r) => /span\s*\+\s*span::before/.test(r.sel) && /blog-meta/.test(r.sel)), 'no "+ span" dot that would open a wrapped line');
    const html = generateBlogPost({ title: 'SYNTHETIC', slug: 'test-dots', description: 'SYNTHETIC', date: '2026-03-27', modified: '2026-05-16' }, markdownToHtml('A.'), []);
    assert.match(html, /<span class="blog-meta__dates"><span class="blog-meta__date-list"><span>Published <time[^>]*>[^<]*<\/time><\/span><span>Updated <time[^>]*>[^<]*<\/time><\/span><span>\d+ min read<\/span><\/span><\/span>/);
  });

  test('relatedBlockedProblems still reads the block under its sentence-case heading', () => {
    const page = '<article><section class="post-related"><h2 class="post-related__heading">Related articles</h2><ul><li><a href="/blog/held-post" class="post-related__link">t</a></li></ul></section></article>';
    const site = new Map([['/blog/a', { rel: 'blog/a.html', html: page }]]);
    assert.deepEqual(relatedBlockedProblems(site, ['held-post']), ['/blog/a: Related Articles links held-post, which internal-links.json blocked_guides holds']);
  });
});

describe('VIS-16: every post in a category, local guides first', () => {
  const cal = readJson('data/content-calendar.json');
  const clusters = readJson('data/content-taxonomy.json').clusters;
  const locations = readJson('data/locations.json');
  const internal = readJson('data/internal-links.json');
  const priorityHubs = Object.entries(locations.hub_tiers).filter(([, t]) => t === 'priority').map(([s]) => s);
  const fmBySlug = new Map(markdownPosts().map((p) => [p.meta.slug, p.meta]));
  const published = [...(cal.existing_posts || []), ...(cal.year1 || [])].filter((p) => p && p.status === 'published');
  const categoryOf = (p) => postCategory(fmBySlug.get(p.slug) || {}, p, { legacy: LEGACY_BLOG_CATEGORIES[`${p.slug}.html`] || '', clusters });

  test('every published post gets a known category; the precedence is front matter, calendar, product page, frozen page, cluster', () => {
    const counts = {};
    for (const p of published) {
      const c = categoryOf(p);
      assert.ok(CATEGORIES.includes(c), `${p.slug}: ${c}`);
      counts[c] = (counts[c] || 0) + 1;
    }
    assert.ok(counts.personal > 25 && counts.commercial > 10, JSON.stringify(counts));
    assert.ok((counts.general || 0) <= 12, `general is a last resort: ${JSON.stringify(counts)}`);
    assert.equal(postCategory({ category: 'commercial' }, { category: 'personal' }), 'commercial');
    assert.equal(postCategory({}, { category: 'life' }), 'life');
    assert.equal(postCategory({ related_page: '/health/group-health.html' }, { related_cluster: 'commercial-workforce' }, { clusters }), 'health');
    assert.equal(postCategory({}, { target_product_page: '/commercial/bonds.html' }), 'commercial');
    assert.equal(postCategory({}, {}, { legacy: 'personal' }), 'personal');
    assert.equal(postCategory({}, { related_cluster: 'industry-trades' }, { clusters }), 'commercial');
    assert.equal(postCategory({ category: 'nonsense' }, {}), 'general');
    assert.equal(lineOfCluster('insurance-basics', clusters), '');
  });

  test('every frozen hand-made post page has a category', () => {
    for (const file of Object.keys(LEGACY_BLOG_PAGES)) {
      if (file === 'index.html') continue;
      assert.ok(CATEGORIES.includes(LEGACY_BLOG_CATEGORIES[file]), file);
    }
  });

  test('the local guides: Owensboro first, never a held or health post, every target a priority hub', () => {
    const entries = published.map((p) => ({ ...p, category: categoryOf(p) }));
    const blocked = new Set(Object.keys(internal.blocked_guides || {}));
    const featured = featuredLocalPosts(entries, { priorityHubs, hubLabels: internal.hub_labels, blocked });
    assert.ok(featured.length >= 2 && featured.length <= 3, featured.map((f) => f.post.slug).join(', '));
    assert.equal(featured[0].post.slug, 'owensboro-flood-risk-neighborhood-fema-zones-2026');
    assert.equal(featured[0].label, 'Owensboro and Daviess County');
    for (const { post } of featured) {
      assert.ok(!blocked.has(post.slug), post.slug);
      assert.notEqual(post.category, 'health');
    }
    assert.equal(featuredLocalPosts([{ slug: 'owensboro-x', category: 'personal', target_location_pages: ['/insurance/owensboro-ky.html', '/insurance/henderson-ky.html'] }], { priorityHubs, hubLabels: internal.hub_labels }).length, 0, 'a non-priority target disqualifies');
  });

  test('localPlace: one priority market or none', () => {
    const opts = { priorityHubs, hubLabels: internal.hub_labels };
    assert.equal(localPlace(['/insurance/owensboro-ky.html'], opts), 'Owensboro');
    assert.equal(localPlace(['/insurance/shepherdsville-ky.html', '/insurance/mt-washington-ky.html'], opts), 'Mt. Washington');
    assert.equal(localPlace(['/insurance/mt-washington-ky.html', '/insurance/owensboro-ky.html'], opts), '', 'two markets: no one place');
    assert.equal(localPlace(['/insurance/owensboro-ky.html', '/insurance/louisville-ky.html'], opts), '');
    assert.equal(localPlace([], opts), '');
  });

  test('the index: featured guides, a pill with its count for every category, every card in one, no "Read article", twelve at a time', () => {
    const entries = [
      { slug: 'test-a', title: 'SYNTHETIC A', description: 'd', publish_date: '2026-05-15', category: 'personal', author: { name: 'Test Author A', photo: '/src/assets/images/team/test-a.webp' }, updated: '2026-05-16' },
      { slug: 'test-b', title: 'SYNTHETIC B', description: 'd', publish_date: '2026-04-01', category: 'commercial', author: null, updated: '' },
      { slug: 'test-c', title: 'SYNTHETIC C', description: 'd', publish_date: '2026-03-01', category: 'general', author: null, updated: '' },
    ];
    const html = generateBlogIndex(entries, { featured: [{ post: entries[0], label: 'Owensboro and Daviess County' }] });
    const d = new JSDOM(html).window.document;
    assert.equal(d.querySelectorAll('.blog-feature').length, 1);
    assert.match(d.querySelector('.blog-feature__place').textContent, /Owensboro/);
    const cards = [...d.querySelectorAll('#blogGrid .blog-card')];
    assert.equal(cards.length, 3);
    for (const c of cards) assert.ok(c.dataset.category, c.getAttribute('href'));
    const pills = [...d.querySelectorAll('.blog-filter__pill')].map((b) => [b.dataset.category, b.textContent.replace(/\s+/g, ' ').trim(), b.getAttribute('aria-pressed')]);
    assert.deepEqual(pills, [['', 'All 3', 'true'], ['personal', 'Personal 1', 'false'], ['commercial', 'Commercial 1', 'false'], ['general', 'General 1', 'false']]);
    assert.doesNotMatch(html, /Read article/i);
    assert.match(cards[0].querySelector('.blog-card__meta').textContent, /Test Author A.*Updated May 2026/);
    assert.ok(cards[0].querySelector('img.blog-card__avatar[alt=""]'));
    assert.ok(d.getElementById('blogMore').hasAttribute('hidden'), 'without JavaScript every card shows and there is no button');
    assert.match(html, /var PAGE = 12;/);
    assert.equal(d.querySelectorAll('h2#blogAllTitle').length, 1, 'a visible "All articles" heading');
  });

  test('the index script: twelve cards, "Show more" adds twelve, a filter shows every match', async () => {
    const entries = Array.from({ length: 30 }, (_, i) => ({ slug: `test-${i}`, title: `SYNTHETIC ${i}`, description: 'd', publish_date: '2026-01-01', category: i % 3 ? 'personal' : 'commercial', author: null, updated: '' }));
    const html = generateBlogIndex(entries, {});
    const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://www.thewayagency.com/blog/' });
    try {
      const d = dom.window.document;
      const visible = () => [...d.querySelectorAll('#blogGrid .blog-card')].filter((c) => !c.hidden).length;
      assert.equal(visible(), 12);
      assert.equal(d.getElementById('blogMore').hidden, false);
      assert.equal(d.getElementById('blogCount').textContent, 'Showing 12 of 30 articles');
      d.getElementById('blogMore').click();
      assert.equal(visible(), 24);
      assert.equal(d.activeElement.getAttribute('href'), '/blog/test-12', 'focus moves to the first new card');
      d.querySelector('.blog-filter__pill[data-category="commercial"]').click();
      assert.equal(visible(), 10);
      assert.equal(d.getElementById('blogMore').hidden, true);
      assert.equal(d.querySelector('.blog-filter__pill[data-category="commercial"]').getAttribute('aria-pressed'), 'true');
    } finally {
      dom.window.close();
    }
  });
});

describe('the built blog (npm test builds build/ first)', () => {
  const BUILT = path.join(ROOT, 'build', 'blog');
  test('every card on the built index is in a category with a pill, and the posts carry no orphan <li>', () => {
    const index = fs.readFileSync(path.join(BUILT, 'index.html'), 'utf8');
    const d = new JSDOM(index).window.document;
    const cards = [...d.querySelectorAll('#blogGrid .blog-card')];
    assert.ok(cards.length > 50, `${cards.length} cards`);
    const pills = new Set([...d.querySelectorAll('.blog-filter__pill')].map((b) => b.dataset.category));
    for (const c of cards) assert.ok(c.dataset.category && pills.has(c.dataset.category), c.getAttribute('href'));
    assert.ok(d.querySelectorAll('.blog-feature').length >= 2);
    for (const f of fs.readdirSync(BUILT).filter((x) => x.endsWith('.html') && x !== 'index.html')) {
      const html = fs.readFileSync(path.join(BUILT, f), 'utf8');
      const article = (html.match(/<article[\s\S]*<\/article>/) || [''])[0];
      assert.equal(orphanItems(article).length, 0, `${f}: orphan <li>`);
    }
  });

  test('every card on the built index names its post\'s byline author (a team member, or the agency)', () => {
    const index = fs.readFileSync(path.join(BUILT, 'index.html'), 'utf8');
    const d = new JSDOM(index).window.document;
    const cards = [...d.querySelectorAll('#blogGrid .blog-card')];
    let members = 0;
    for (const c of cards) {
      const slug = c.getAttribute('href').replace(/^\/blog\//, '');
      const post = fs.readFileSync(path.join(BUILT, `${slug}.html`), 'utf8');
      const by = /Written by (?:<a href="\/about\/team(?:#[a-z0-9-]+)?"[^>]*>([^<]+)<\/a>|(The Way Agency))/.exec(post);
      assert.ok(by, `${slug}: no byline`);
      const name = by[1] || by[2];
      if (by[1]) members++;
      const shown = c.querySelector('.blog-card__meta span').textContent.trim();
      assert.equal(shown, name, `${slug}: the card says ${shown}, the post ${name}`);
    }
    assert.ok(members >= 11, `${members} cards by a team member`);
    for (const file of Object.keys(LEGACY_BLOG_AUTHORS)) assert.ok(LEGACY_BLOG_PAGES[file], file);
  });

  test('no built post asks "Questions about workers compensation?" without the apostrophe', () => {
    for (const f of fs.readdirSync(BUILT).filter((x) => x.endsWith('.html'))) {
      assert.doesNotMatch(fs.readFileSync(path.join(BUILT, f), 'utf8'), /Questions about workers compensation/i, f);
    }
  });
});
