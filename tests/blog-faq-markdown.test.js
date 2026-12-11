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
const { rawMarkdownProblems } = require('../scripts/lib/blog-raw-markdown');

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

describe('an FAQ answer ends at a "---" rule', () => {
  test('the rule and the call to action after it stay in the body', () => {
    const body = '### FAQ: Do I need it?\n\nUsually.\n\n---\n\n**Ready?** [Get a quote](/intake/) or call us.\n';
    assert.deepEqual(extractFAQs(body), [{ question: 'Do I need it?', answer: 'Usually.' }]);
  });

  test('the rule renders as its own block and the call to action after it as a paragraph', () => {
    const html = markdownToHtml('Usually.\n\n---\n\n**Ready?** [Get a quote](/intake/) or call us.');
    assert.match(html, /<p>Usually\.<\/p>\s*<hr>\s*<p><strong>Ready\?<\/strong> <a href="\/intake\/">Get a quote<\/a> or call us\.<\/p>/);
  });
});

describe('the build refuses raw markdown on a blog page', () => {
  const page = (inner) => `<!DOCTYPE html><html><head><script>var x = "[a](/b) **c**";</script><style>a{}</style></head><body><article>${inner}</article></body></html>`;

  test('a clean page passes; markup inside tags, scripts and styles is not text', () => {
    assert.deepEqual(rawMarkdownProblems(page('<p>Use our <a href="/contact">contact page</a> or <strong>call</strong> - it is 5 * 3 = 15.</p><hr><table><tr><td>---</td></tr></table><p>Coverage --- and more.</p>'), 'blog/x.html'), []);
  });

  for (const [what, inner] of [
    ['a markdown link', '<p>See our [contact page](/about/) today.</p>'],
    ['a markdown link', '<p>Text us at [this number](sms:+15025550100).</p>'],
    ['a markdown link', '<p>See [the guide](guide.html#top).</p>'],
    ['markdown bold', '<p>**Yes.** It is.</p>'],
    ['markdown bold', '<p>It is __required__ here.</p>'],
    ['markdown italic', '<p>It is *optional* here.</p>'],
    ['a markdown table row', '<p>| Coverage | Cost | |---|---| | GL | $500 |</p>'],
  ]) {
    test(`it refuses ${what}: ${inner}`, () => {
      const problems = rawMarkdownProblems(page(inner), 'blog/x.html');
      assert.equal(problems.length, 1, problems.join('; '));
      assert.ok(problems[0].startsWith(`blog/x.html prints ${what}`), problems[0]);
    });
  }

  test('validate-build.js runs it over every built blog page', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'validate-build.js'), 'utf8');
    assert.match(src, /require\('\.\/lib\/blog-raw-markdown'\)/);
    assert.ok(src.includes("rawMarkdownProblems(fs.readFileSync(path.join(blogDir, name), 'utf8'), `blog/${name}`)"));
  });

  test('no built blog page prints raw markdown (npm test builds build/ first)', () => {
    const dir = path.join(ROOT, 'build', 'blog');
    const problems = [];
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.html'))) {
      problems.push(...rawMarkdownProblems(fs.readFileSync(path.join(dir, name), 'utf8'), `blog/${name}`));
    }
    assert.deepEqual(problems, []);
  });

  test('no post FAQ answer prints raw markdown once rendered', () => {
    const dir = path.join(ROOT, 'src', 'blog');
    const offenders = [];
    for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      for (const f of extractFAQs(fs.readFileSync(path.join(dir, name), 'utf8'))) {
        const shown = faqInlineHtml(f.answer).replace(/<[^>]*>/g, '');
        if (/\]\(|\*\*|(?:^|\s)-{3,}(?:\s|$)/.test(shown)) offenders.push(`${name}: ${f.question}`);
      }
    }
    assert.deepEqual(offenders, []);
  });
});

describe("a markdown post's card prints the post's own title and description", () => {
  test('the blog index shows the corrected title and none of the retracted calendar wording', () => {
    const index = fs.readFileSync(path.join(ROOT, 'build', 'blog', 'index.html'), 'utf8');
    assert.ok(index.includes('What Bullitt County Drivers Should Know'));
    assert.doesNotMatch(index, /What I-65 Drivers Should Know/);
    assert.doesNotMatch(index, /top-rated/i);
    assert.doesNotMatch(index, /most Kentucky leases require/i);
  });
});
