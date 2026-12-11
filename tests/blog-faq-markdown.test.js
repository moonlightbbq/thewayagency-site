/**
 * Blog FAQ answers render their markdown (site review 2026-12, follow-up).
 *
 * An FAQ answer used to print as escaped text, so a link written in the
 * markdown showed as "[contact page](/about/)" and bold as "**text**". The
 * answer now renders links, bold and italic as the body does; the FAQPage
 * JSON-LD and the review-credit printed text get the plain words; and
 * scripts/validate-build.js fails a built blog page that still prints raw
 * markdown link or bold markup.
 */
'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { faqInlineHtml, faqPlainText, extractFAQs, generateBlogPost, markdownToHtml } = require('../scripts/generate-blog');
const { blogHtmlProblems } = require('../scripts/lib/blog-html-guard');

const ROOT = path.join(__dirname, '..');
const meta = { title: 'SYNTHETIC', slug: 'test-faq', description: 'SYNTHETIC', date: '2026-01-07' };

describe('FAQ answer markdown', () => {
  test('a link renders as a link with the extensionless site path', () => {
    assert.equal(faqInlineHtml('See our [contact page](/about/contact.html) today.'),
      'See our <a href="/about/contact">contact page</a> today.');
  });

  test('bold and italic render; HTML in the answer stays text', () => {
    assert.equal(faqInlineHtml('**Yes.** It is *optional* <b>x</b> & "y"'),
      '<strong>Yes.</strong> It is <em>optional</em> &lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;');
  });

  test('a script-scheme link target is refused', () => {
    assert.match(faqInlineHtml('[x](javascript:alert(1))'), /^<a href="#">x<\/a>/);
  });

  test('the plain text drops the markup and keeps the words', () => {
    assert.equal(faqPlainText('**Yes.** See our [contact page](/about/) or *call*.'), 'Yes. See our contact page or call.');
  });

  test('the page shows the link and the JSON-LD carries plain text', () => {
    const body = '## Intro\n\nText.\n\n### FAQ: How do I reach you?\n\nUse our [contact page](/about/contact.html) or **call**.\n';
    const faqs = extractFAQs(body);
    const html = generateBlogPost(meta, markdownToHtml('## Intro\n\nText.'), faqs);
    assert.match(html, /<div class="faq-item__answer">\s*<p>Use our <a href="\/about\/contact">contact page<\/a> or <strong>call<\/strong>\.<\/p>/);
    assert.match(html, /"text": "Use our contact page or call\."/);
    assert.doesNotMatch(html, /\]\(\/about/);
    assert.deepEqual(blogHtmlProblems(html, 'blog/test-faq.html'), []);
  });
});

describe('the build refuses raw markdown on a blog page', () => {
  test('validate-build.js checks the visible text of every built blog page', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'validate-build.js'), 'utf8');
    assert.match(src, /Blog raw markdown: blog\/\$\{name\} prints/);
  });

  test('no post FAQ answer prints raw markdown once rendered', () => {
    const dir = path.join(ROOT, 'src', 'blog');
    const offenders = [];
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      for (const f of extractFAQs(fs.readFileSync(path.join(dir, name), 'utf8'))) {
        const shown = faqInlineHtml(f.answer).replace(/<[^>]*>/g, '');
        if (/\]\(|\*\*/.test(shown)) offenders.push(`${name}: ${f.question}`);
      }
    }
    assert.deepEqual(offenders, []);
  });
});
