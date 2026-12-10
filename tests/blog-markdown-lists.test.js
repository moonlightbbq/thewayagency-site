/**
 * A11Y-10 (site review 2026-12; ported from draft BLOG-04, PR #71): numbered
 * lists used to render as bare <li> elements with no list around them (axe
 * "listitem", no numbers on screen, no "list, 6 items" for a screen reader),
 * and a list right under a text line ("Examples:") was put inside that line's
 * <p>. Now every "N. " run is one <ol> and every "- " run one <ul>, set apart
 * from the paragraphs around them.
 *
 * Pure: renders fixtures and src/blog in memory, never writes build/.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const { markdownToHtml, wrapOrderedLists, parseFrontMatter } = require('../scripts/generate-blog');
const { blogHtmlProblems } = require('../scripts/lib/blog-html-guard');

const ROOT = path.join(__dirname, '..');
const BLOG_SRC = path.join(ROOT, 'src', 'blog');

const doc = (html) => new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
/** <li> whose parent is not a <ul> or <ol>, after HTML5 parsing. */
const orphanItems = (html) => [...doc(html).querySelectorAll('li')].filter((li) => !/^(UL|OL)$/.test(li.parentElement.tagName));
/** A list the markup puts inside a <p> (the parser closes the <p> and leaves an empty one). */
const listInParagraph = (html) => /<p>(?:(?!<\/p>)[\s\S])*<(?:ul|ol)[\s>]/.test(html);

const markdownPosts = () => fs.readdirSync(BLOG_SRC).filter((f) => f.endsWith('.md') && f !== 'README.md')
  .map((f) => ({ file: f, ...parseFrontMatter(fs.readFileSync(path.join(BLOG_SRC, f), 'utf8')) }));

describe('A11Y-10: ordered and unordered lists', () => {
  test('a tight numbered list is one <ol> with its items in order, the text around it in paragraphs', () => {
    const html = markdownToHtml('Intro line.\n\n1. **First** step\n2. Second step\n3. Third step\n\nAfter the list.');
    const ols = doc(html).querySelectorAll('ol');
    assert.equal(ols.length, 1);
    assert.deepEqual([...ols[0].children].map((li) => li.textContent), ['First step', 'Second step', 'Third step']);
    assert.equal(ols[0].getAttribute('start'), null);
    assert.ok(html.includes('<strong>First</strong>'));
    assert.equal(orphanItems(html).length, 0);
    assert.ok(!listInParagraph(html));
    assert.match(html, /<p>Intro line\.<\/p>/);
    assert.match(html, /<p>After the list\.<\/p>/);
  });

  test('a loose list (blank lines between items) is still one <ol>; a list from 3 keeps start="3"', () => {
    const loose = markdownToHtml('1. Alpha\n\n2. Beta\n\n3. Gamma\n\nClosing.');
    assert.equal(doc(loose).querySelectorAll('ol').length, 1);
    assert.equal(doc(loose).querySelector('ol').children.length, 3);
    const [ol] = doc(markdownToHtml('3. Third\n4. Fourth')).querySelectorAll('ol');
    assert.equal(ol.getAttribute('start'), '3');
  });

  test('a list directly under a text line (no blank line) is not put inside that line\'s <p>', () => {
    for (const md of ['Here is the process:\n1. One\n2. Two', 'Examples:\n- A customer slips\n- A pipe bursts\n\nMore text.']) {
      const html = markdownToHtml(md);
      assert.ok(!listInParagraph(html), html);
      assert.equal(orphanItems(html).length, 0);
      assert.match(html, /<p>(Here is the process|Examples):<\/p>/);
    }
  });

  test('"- " and "N. " runs stay separate lists, and item text stays escaped', () => {
    const html = markdownToHtml('- one\n- two\n\n1. first\n2. second\n\n- three');
    assert.equal(doc(html).querySelectorAll('ul').length, 2);
    assert.equal(doc(html).querySelectorAll('ol').length, 1);
    assert.equal(orphanItems(html).length, 0);
    const esc = markdownToHtml('1. <script>alert(1)</script>');
    assert.ok(!esc.includes('<script>') && esc.includes('&lt;script&gt;'));
    assert.equal(wrapOrderedLists('Plain line\n\nAnother 1. not a list'), 'Plain line\n\nAnother 1. not a list');
  });

  test('every post in src/blog renders with no orphan <li> and no list inside a <p>; the 16 numbered-list posts get an <ol>', () => {
    let withOl = 0;
    for (const { file, body } of markdownPosts()) {
      const html = markdownToHtml(body);
      assert.equal(orphanItems(html).length, 0, `${file}: orphan <li>`);
      assert.ok(!listInParagraph(html), `${file}: a list inside a <p>`);
      if (/^\d+\. /m.test(body)) { withOl++; assert.ok(/<ol[\s>]/.test(html), `${file}: no <ol>`); }
    }
    assert.ok(withOl >= 10, `${withOl} posts with numbered lists`);
  });

  test('blog.css shows the numbers (base.css resets ul,ol to list-style:none)', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'blog.css'), 'utf8');
    assert.match(css, /\.blog-content ol\{list-style:decimal/);
  });
});

describe('A11Y-10: the blog HTML guard allows the list markup', () => {
  test('an <ol>, with or without start, passes inside a post', () => {
    const page = (inner) => `<!DOCTYPE html><html><head><title>t</title></head><body><main id="main"><article class="blog-content">${inner}</article></main></body></html>`;
    assert.deepEqual(blogHtmlProblems(page(markdownToHtml('1. a\n2. b')), 'blog/fixture.html'), []);
    assert.deepEqual(blogHtmlProblems(page(markdownToHtml('3. c\n4. d')), 'blog/fixture.html'), []);
  });
});
