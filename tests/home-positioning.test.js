/**
 * VIS-05, BEN-02, BEN-11 (site review 2026-12): the home page makes one argument.
 *
 * - BEN-02: the hero H1 is the offer (licensed agents, several insurance companies), not
 *   the agency's name; nobody is called a "local agent" (RW-D10, LOCAL-05). The subtitle
 *   names Owensboro, then Mt Washington, then every licensed state, in the same words as
 *   the Areas heading. "shouldn't be confusing" and "one-size-fits-all" are retired on
 *   home and About; About's H1 states the structure without the agency-role wording that
 *   waits on the owner. "The Way insurance gets done" survives once, as the How-it-works
 *   heading. The comparison is said once in the hero and once in the steps; the licence
 *   sentence keeps its per-agent qualifier (TRUST-03).
 * - VIS-05: the three "why us" blocks (numbered-circle steps, four icon cards, the
 *   About teaser with its Clarity / Trust / Partnership triad) are one How-it-works
 *   section; no icons in circles on home or in About's values; "we fight for you" is
 *   gone; the closing banner offers quote, call and text, with tel paired with sms.
 * - BEN-11: the home page carries About's conduct promise in the agency's own words,
 *   each line traceable to About's "Why 'The Way'" section, which stays on About with
 *   John 14:6. The verse itself stays off home (conduct, not preaching).
 * - Pending owner decisions are left alone: the response-time sentence is unchanged and
 *   the hero buttons (the live hero-cta-v2 test) are untouched.
 *
 * Reads src/ only. Nothing here runs scripts/build.js or reads build/ (node --test runs
 * files in parallel; build-gate-wiring.test.js owns build/).
 *
 *   node --test tests/          (npm test)
 */
'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { findUnpairedTelLinks } = require('../scripts/lib/contact-pairing');
const { licensedStates } = require('../scripts/lib/licensed-states');
const { stateNamesText } = require('../scripts/lib/entity');

const HOME = read('src/pages/index.html');
const ABOUT = read('src/pages/about/index.html');
const CSS = read('src/css/components.css');

const between = (html, startRe, end) => {
  const m = startRe.exec(html);
  assert.ok(m, `no match for ${startRe}`);
  const stop = html.indexOf(end, m.index + m[0].length);
  assert.ok(stop > 0, `no end "${end}" after ${startRe}`);
  return html.slice(m.index, stop);
};
const textOf = (html) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&rsquo;|&#8217;/g, "'").replace(/&ldquo;|&rdquo;|&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
const mainOf = (html) => between(html, /<main id="main">/, '</main>');
const sectionById = (html, id) => between(html, new RegExp(`<section[^>]*id="${id}"[^>]*>`), '</section>');
const sectionLabelled = (html, id) => between(html, new RegExp(`<section[^>]*aria-labelledby="${id}"[^>]*>`), '</section>');
// A CSS rule body, by its exact selector.
const rule = (sel) => {
  const at = CSS.indexOf(`${sel}{`);
  assert.ok(at >= 0, `components.css has no ${sel} rule`);
  return CSS.slice(at + sel.length + 1, CSS.indexOf('}', at));
};

describe('BEN-02: the hero is the offer', () => {
  const hero = between(HOME, /<section class="hero">/, '</section>');
  const h1 = textOf(between(hero, /<h1 /, '</h1>'));
  const sub = textOf(between(hero, /<p class="hero__subtitle"/, '</p>'));

  test('the H1 says what the agency does, not its name', () => {
    assert.equal(h1, 'Licensed agents who shop several insurance companies for you');
    assert.doesNotMatch(h1, /The Way|Gets Done/i);
  });

  test('nobody is called a local agent (RW-D10, LOCAL-05), and the H1 rests on team.json', () => {
    assert.doesNotMatch(h1, /\blocal agents?\b/i);
    assert.doesNotMatch(sub, /\blocal agents?\b/i);
    // "Licensed agents": every person on the team holds a licence (all hold Kentucky's).
    const team = JSON.parse(read('data/team.json'));
    const people = Array.isArray(team) ? team : (team.team || team.members);
    assert.ok(people.length > 0);
    for (const p of people) assert.ok((p.license_states || []).includes('KY'), `${p.name} holds a KY licence`);
  });

  test('the subtitle names independent, Owensboro, then Mt Washington, then every licensed state, and call or text', () => {
    assert.match(sub, /\bindependent agency\b/);
    const o = sub.indexOf('Owensboro'); const m = sub.indexOf('Mt Washington');
    assert.ok(o > 0 && m > o, 'Owensboro leads, Mt Washington next');
    // The licensed-state wording is the site's usual list (owner decision pending): from data, never typed here,
    // in the Areas heading's style (no serial comma), so the page reads one way.
    const states = stateNamesText(licensedStates(), { oxford: false });
    assert.ok(sub.includes(states), `the subtitle names ${states}`);
    assert.ok(sub.indexOf(states) > m, 'the states come after the two priority towns');
    const areasH2 = textOf(between(HOME, /<h2 id="areas-we-serve-title">/, '</h2>'));
    assert.ok(areasH2.includes(`Owensboro, Mt Washington and across ${states}`), 'same place list as the Areas heading');
    assert.match(sub, /\bCall or text us\b/);
  });

  test('the comparison is said once in the hero and once in the steps, not four times', () => {
    const how = textOf(sectionLabelled(HOME, 'how-it-works-title'));
    const intro = textOf(between(HOME, /<div class="process__intro">/, '</div>'));
    const compare = /\bcompare\b|\bshop(?:s|ping)?\b/gi;
    assert.equal((h1.match(compare) || []).length, 1, 'the H1 says it');
    assert.equal((sub.match(compare) || []).length, 0, 'the subtitle is proof, not a restatement');
    assert.equal((intro.match(compare) || []).length, 0, 'How it works argues something else first');
    assert.equal((how.match(/\bWe compare\b/g) || []).length, 1, 'step 2 says it');
    assert.match(intro, /not tied to one insurance company/);
  });

  test('the licence sentence keeps its per-agent qualifier and team link (TRUST-03)', () => {
    const areas = sectionById(HOME, 'areas-we-serve');
    const states = stateNamesText(licensedStates(), { oxford: false });
    const at = areas.indexOf(`licensed in ${states}.`);
    assert.ok(at > 0, 'the agency licence sentence');
    const next = areas.slice(at, areas.indexOf('</p>', at));
    assert.match(next, /^licensed in [^.]+\. Each agent's licensed states are listed on our <a href="\/about\/team">team page<\/a>\./);
    // In running text the link is underlined, not marked by colour alone (axe link-in-text-block).
    assert.match(areas, /<p class="areas__intro">The Way Agency is an independent insurance agency licensed in/);
    assert.match(rule('.areas__intro a'), /text-decoration:underline/);
    assert.match(rule('.areas__intro a'), /color:var\(--navy\)/, '--blue on the light section is 3:1');
  });

  test('no carrier count, tenure or founding year in the positioning (no new claims)', () => {
    for (const s of [h1, sub]) assert.doesNotMatch(s, /\d+\s*\+|\bsince\b|\byears?\b|\b19\d\d\b|\b20\d\d\b|\bdozen\b|\bevery\b|\bbest\b/i, s);
  });

  test('the hero buttons are the live hero-cta-v2 test, untouched', () => {
    assert.match(hero, /<div class="hero__actions">\s*<a href="\/intake\/\?src=hero" class="btn btn--primary btn--lg" data-ab-test="hero-cta" data-i18n="hero.cta_quote">Get a Quote<\/a>\s*<a href="\/about\/" class="btn btn--outline-white btn--lg" data-i18n="hero.cta_about">Learn About Us<\/a>\s*<\/div>/);
  });

  test('"shouldn\'t be confusing" and "one-size-fits-all" are retired on home and About', () => {
    for (const [name, html] of [['home', HOME], ['about', ABOUT]]) {
      const t = textOf(html);
      assert.doesNotMatch(t, /shouldn'?t\s+be\s+confusing/i, name);
      assert.doesNotMatch(t, /one-size-fits-all/i, name);
    }
    const aboutH1 = textOf(between(ABOUT, /<h1 /, '</h1>'));
    assert.doesNotMatch(aboutH1, /confusing/i);
    assert.equal(aboutH1, 'One independent agency, several insurance companies to choose from');
    // The agency-role wording waits on the owner and E&O (claims spec; KRS 304.9-035): not in a headline.
    assert.doesNotMatch(aboutH1, /works? for you|not one insurer|\blocal agents?\b/i);
    assert.match(textOf(between(ABOUT, /<p class="hero__subtitle"/, '</p>')), /Owensboro, Mt Washington and across/);
  });

  test('"The Way insurance gets done" appears once, as the How-it-works heading', () => {
    const t = textOf(mainOf(HOME));
    assert.equal(t.match(/The Way insurance gets done/gi).length, 1);
    assert.match(HOME, /<h2 id="how-it-works-title">The Way insurance gets done<\/h2>/);
  });

  test('a sentence H1 sets a smaller size than the slogan size and balances its lines', () => {
    const r = rule('.hero__title--sentence');
    assert.match(r, /font-size:clamp\(/);
    assert.match(r, /text-wrap:balance/);
    assert.match(HOME, /<h1 class="hero__title hero__title--sentence"/);
    assert.match(ABOUT, /<h1 class="hero__title hero__title--sentence"/);
  });
});

describe('VIS-05: one argument instead of three "why us" blocks', () => {
  const main = mainOf(HOME);

  test('the stock blocks are gone: numbered circles, icon cards, the About teaser and its triad', () => {
    assert.doesNotMatch(main, /class="steps"|step__number/, 'numbered-circle steps');
    assert.doesNotMatch(main, /Why Choose Us|Why work with an independent agent\?/, 'the four icon cards');
    assert.doesNotMatch(main, /border-radius:50%/, 'no icon in a circle');
    assert.doesNotMatch(main, /More than policies/, 'the About teaser');
    assert.doesNotMatch(main, />\s*(?:Clarity|Trust|Partnership)\s*<\/h3>/, 'the Clarity / Trust / Partnership triad');
    assert.doesNotMatch(main, /onmouseenter|onmouseleave/, 'no inline event handlers');
    assert.doesNotMatch(textOf(main), /\bwe fight for you\b/i, 'TRUST-13');
  });

  test('How it works: one left-aligned section, three steps in an ordered list, numbers set in type', () => {
    const s = sectionLabelled(HOME, 'how-it-works-title');
    assert.match(s, /<ol class="process__steps">/);
    assert.equal((s.match(/<li class="process__step">/g) || []).length, 3);
    assert.equal((s.match(/<h3 class="process__title">/g) || []).length, 3);
    assert.match(s, /href="\/carriers\/"/, 'the companies we quote');
    assert.match(s, /href="\/about\/claims"/, 'the claims page keeps its link from home');
    assert.match(rule('.process'), /grid-template-columns:minmax\(0,5fr\) minmax\(0,7fr\)/);
    assert.match(rule('.process__step::before'), /content:counter\(process,decimal-leading-zero\)/);
    assert.doesNotMatch(rule('.process__step::before'), /border-radius/);
  });

  test('the response-time sentence is unchanged (owner decision pending)', () => {
    const s = sectionLabelled(HOME, 'how-it-works-title');
    // Inline markup (a no-wrap span) may wrap parts of it; the words and punctuation stay the same.
    const flat = s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ');
    assert.ok(flat.includes('We respond within one business day (Mon–Fri, 9:00 AM – 5:00 PM).'));
  });

  test('the section order makes one argument: offer, proof, cover, places, how, standard, reviews, questions, ask', () => {
    const order = [
      '<section class="hero">', '<!--render:proof:strip-->', '<section class="carriers">', 'class="lob-card lob-card--personal"',
      'id="areas-we-serve"', 'aria-labelledby="how-it-works-title"', 'aria-labelledby="standard-title"',
      '<!--render:proof:reviews-->', 'class="faq-list"', '<section class="cta-banner">',
    ].map((needle) => [needle, HOME.indexOf(needle)]);
    for (const [needle, at] of order) assert.ok(at > 0, needle);
    for (let i = 1; i < order.length; i++) assert.ok(order[i][1] > order[i - 1][1], `${order[i - 1][0]} before ${order[i][0]}`);
    assert.equal((main.match(/<section /g) || []).length, 8, 'carriers, cover, areas, how, standard, reviews, FAQ, banner');
  });

  test('the closing banner offers quote, call and text, with tel paired with sms on the agency number', () => {
    const banner = between(HOME, /<section class="cta-banner">/, '</section>');
    assert.match(banner, /href="\/intake\/"/);
    assert.match(banner, /href="tel:\+15024135335"/);
    assert.match(banner, /href="sms:\+15024135335"/);
    assert.deepEqual(findUnpairedTelLinks(banner), []);
    assert.match(banner, /class="cta-banner__actions btn-row"/, 'buttons stack at equal width on phones');
    for (const svg of banner.match(/<svg[^>]*>/g)) assert.match(svg, /aria-hidden="true"/);
  });

  test('About: the values are text under a rule, with no icons in circles', () => {
    const values = between(ABOUT, />Our values<\/h2>/, '</section>');
    assert.doesNotMatch(values, /border-radius:50%|<svg/);
    assert.equal((values.match(/<div class="values-list__item">/g) || []).length, 4);
    assert.match(rule('.values-list__item'), /border-top:2px solid var\(--navy\)/);
  });
});

describe('BEN-11: the conduct promise, from About, on home', () => {
  const standard = sectionLabelled(HOME, 'standard-title');
  const why = sectionById(ABOUT, 'why-the-way');
  const home = textOf(standard);
  const about = textOf(why);

  test('every promise on home is the About page\'s own wording', () => {
    // Each pair: the line on home, and the About sentence it comes from (lightly edited at most).
    const pairs = [
      ['We believe the way you do business matters as much as the business you do.', 'We believe the way you do business matters as much as the business you do.'],
      ['We are not perfect, but we are intentional.', 'We are not perfect, but we are intentional.'],
      ['even if it means a smaller policy', 'even if it means a smaller policy'],
      ['the same care and respect', 'the same care and respect'],
      ['even when no one is watching', 'even when no one is watching'],
    ];
    for (const [onHome, onAbout] of pairs) {
      assert.ok(home.includes(onHome), `home: ${onHome}`);
      assert.ok(about.includes(onAbout), `About still says: ${onAbout}`);
    }
    assert.equal((standard.match(/<li>/g) || []).length, 3);
  });

  test('conduct, not preaching: the verse stays on About, where it explains the name', () => {
    assert.match(about, /John 14:6/);
    assert.doesNotMatch(textOf(HOME), /John 14|I am the way|the Father|\bGod\b|\bfaith\b|\bChrist/i);
    assert.match(standard, /<a href="\/about\/#why-the-way">Why we're called The Way<\/a>/);
    assert.match(ABOUT, /<section class="section section--navy" id="why-the-way">/);
  });

  test('a left-aligned pull quote, not another centred block', () => {
    assert.match(rule('.standard__grid'), /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
    assert.doesNotMatch(CSS.slice(CSS.indexOf('.standard__grid{'), CSS.indexOf('/* ── About: Our values')), /text-align:center/);
    assert.match(standard, /<h2 id="standard-title" class="standard__quote">/);
  });
});

describe('house style in the new home copy', () => {
  const main = mainOf(HOME);
  const hero = between(HOME, /<section class="hero">/, '</section>');
  const copy = textOf(hero) + ' ' + textOf(main);

  test('no em dashes, no exclamation marks, none of the banned phrases', () => {
    assert.doesNotMatch(hero + main, /—|&mdash;|&#8212;/);
    assert.doesNotMatch(copy, /!/);
    assert.doesNotMatch(copy, /\bunlock|\belevate|\bseamless|peace of mind|tailored solutions|navigate the complexities|\bnot just\b/i);
  });

  test('no Mount Washington office and no storefront wording', () => {
    assert.doesNotMatch(copy, /\boffice\b|stop by|visit us|walk-?in/i);
  });
});
