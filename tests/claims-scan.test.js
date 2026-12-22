/**
 * Retracted claims stay retracted (claims-and-credentials spec, section 5, PR-1).
 *
 * The scanner's hard rules (scripts/lib/claims-scan.js) are unambiguous phrases
 * the site retracted: a 1998 founding or tenure figure, carrier counts, a
 * Medicare carrier count, an AARP endorsement, an automatic "Reviewed by" box,
 * storefront wording, the Tennessee licence overstatement, and claims-role
 * copy. Every rule is pinned with a phrase it must catch and honest text it
 * must leave alone; the real sources are then scanned.
 *
 * These tests read sources, fixtures in a temporary directory, and generator
 * output. They never run scripts/build.js or read build/: build-gate-wiring.test.js
 * builds in parallel, and a suite that reads build/ races it.
 */
'use strict';
const { escHtml } = require('../scripts/lib/html-safety');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { RULES, scanText, scanSources, sourceFiles } = require('../scripts/lib/claims-scan');

const ROOT = path.join(__dirname, '..');

// Phrases a later release removes. A source finding passes only if it matches
// an entry here, no more often than `max`. Delete an entry when its release
// lands. An entry that no longer matches anything passes, so keeping or
// dropping a held commit never breaks this test.
const PENDING = [
  { rule: 'claims-role', file: 'src/pages/about/claims.html', match: 'a person picks up', max: 1, until: 'TRUST-13 / D12, claims PR-5' },
  { rule: 'office', file: 'src/intake.html', match: 'A local agent serving', max: 1, until: 'LOCAL-06 intake subtitle, held for owner decision D19' },
  { rule: 'stock-phrase', file: 'data/content-health.json', match: 'not just', max: 1, until: 'health copy waits for the licensed health signer (PR #63); VIS-03 site review 2026-12' },
  { rule: 'stock-phrase', file: 'scripts/builders/pages.js', match: 'not just', max: 1, until: 'the product template keeps its health-page pull-line (healthHold) until the licensed health signer reviews health copy (PR #63); VIS-03' },
  { rule: 'stock-phrase', file: 'scripts/builders/pages.js', match: 'someone in your corner', max: 1, until: 'healthHold pull-line, as above' },
  { rule: 'stock-phrase', file: 'scripts/builders/pages.js', match: 'No pressure, no jargon', max: 1, until: 'healthHold form subtext, as above' },
  { rule: 'place-name', file: 'scripts/builders/llms.js', match: 'Mt Washington', max: 2, until: 'the llms files wait on owner decision D1 (site review 2026-12); COPY-18' },
  { rule: 'place-name', file: 'data/landing-pages.json', match: 'Mt Washington', max: 1, until: 'the Bullitt County Medicare FAQ answer waits for the licensed health signer (PR #63); COPY-18' },
  { rule: 'superlative', file: 'data/seo.json', match: 'top-rated', max: 1, until: 'the /health/ description: health copy waits for the licensed health signer (PR #63); COPY-08 site review 2026-12' },
  { rule: 'superlative', file: 'data/content-health.json', match: 'among the most affordable', max: 1, until: 'the supplemental health cost line: health copy waits for the licensed health signer (PR #63); COPY-08 site review 2026-12' },
  { rule: 'local-agent', file: 'src/intake.html', match: 'local agent', max: 1, until: 'LOCAL-06 intake subtitle, held for owner decision D19' },
  { rule: 'local-agent', file: 'src/pages/happy-birthday.html', match: 'local agents', max: 1, until: 'RW-D10 birthday-page CTA copy (site review 2026-12 follow-up)' },
];

function hard(findings) { return findings.filter((f) => f.severity === 'hard'); }
function rulesHit(text, file) { return [...new Set(hard(scanText(text, file)).map((f) => f.rule))].sort(); }

describe('claims scan: every hard rule catches its retracted phrase', () => {
  const page = 'src/pages/index.html';
  const cases = [
    ['tenure-1998', 'Independent agency · Serving Davidson County since 1998', page],
    ['tenure-1998', 'an independent insurance agency, founded 1998, licensed in Kentucky', 'src/blog/example-post.md'],
    ['tenure-1998', 'The Way Agency is an independent insurance agency founded in 1998.', 'src/pages/terms.html'],
    ['tenure-duration', 'handled claims in Daviess County for more than twenty-five years', 'data/landing-pages.json'],
    ['tenure-duration', 'Licensed in KY, IN &amp; TN | 20 years experience | Last reviewed: March 2026', 'scripts/builders/pages.js'],
    ['carrier-count', 'Medicare from 40+ top-rated carriers.', 'data/landing-pages.json'],
    ['carrier-count', '<span class="trust-label">40+ Carriers</span>', 'src/portal.html'],
    ['carrier-count', 'font-weight:600;">30+</td>', 'src/pages/about/index.html'],
    ['carrier-count', 'font-weight:500;">Rated Carriers</p>', 'src/pages/about/index.html'],
    ['carrier-count', 'The Way Agency compares rates across a dozen carriers', 'data/content-life.json'],
    ['medicare-count', 'Home, auto, commercial, farm, Medicare from 40+ top-rated carriers.', 'data/landing-pages.json'],
    ['aarp', 'A leading small business insurer recommended by AARP', 'data/carriers.json'],
    ['review-credit', '<p>Reviewed by</p><p>Sheilia Royal</p>', 'scripts/builders/pages.js'],
    ['review-credit', 'Last reviewed: March 2026', 'src/pages/about/team.html'],
    ['office', '<h3>Owensboro Office</h3>', 'src/pages/contact.html'],
    ['office', 'whether they call, email, or stop by.', 'data/landing-pages.json'],
    ['office', 'just across the Ohio River from our office in Owensboro, Kentucky', 'src/blog/example-post.md'],
    ['office', 'Evansville is just across the river from our Owensboro office.', 'src/blog/example-post.md'],
    ['office', 'Visit us in Owensboro, KY.', 'data/seo.json'],
    ['office', 'Come by our walk-in office downtown.', page],
    ['office', "subtitle.textContent = 'A local agent serving ' + city;", 'src/intake.html'],
    ['local-agent', '<h1 class="hero__title">Local agents who shop several insurance companies for you</h1>', page],
    ['local-agent', 'Talk to one of our local agents today.', 'scripts/builders/pages.js'],
    ['local-agent', '"cta": "A local agent will call you back."', 'data/landing-pages.json'],
    ['licensing', 'Each agent is licensed in Kentucky, Indiana, and Tennessee.', 'src/pages/about/team.html'],
    ['licensing', 'Our agents are licensed across three states.', page],
    ['licensing', 'Each agent is licensed in Kentucky, Indiana, Ohio, and Tennessee.', 'src/pages/about/team.html'],
    ['licensing', 'Our agents are licensed across four states.', page],
    ['claims-role', 'Before anything else, give us a call.', 'src/pages/about/claims.html'],
    ['claims-role', 'When you need to file a claim, we fight for you.', page],
    ['claims-role', 'we help you navigate the claims process and push back on the carrier when needed.', 'scripts/builders/pages.js'],
    ['claims-role', 'Call us first and we will help you report your claim.', 'src/pages/about/claims.html'],
    ['claims-role', 'claims under $2,000–$3,000 above your deductible are often not worth filing.', 'data/content-personal.json'],
    ['claims-role', 'We advocate for you throughout the claims process to ensure fair settlement.', 'data/knowledge-base.json'],
    // COPY-08, AEO-11 (site review 2026-12-08)
    ['superlative', 'We represent top-rated carriers to make sure both boxes are checked.', 'data/content-personal.json'],
    ['superlative', 'Personal insurance from top-rated carriers: home, auto, renters', 'data/seo.json'],
    ['superlative', 'Best-in-class compensation at a fast-growing agency', 'src/pages/about/careers.html'],
    ['superlative', 'we can compare rates and coverage from dozens of companies', 'data/knowledge-base.json'],
    // facts round 2: savings and ranking language with no source
    ['superlative', 'Because motorcycle rates vary dramatically between carriers, shopping across our carriers often yields significant savings.', 'data/content-personal.json'],
    ['superlative', 'making it one of the most affordable and impactful insurance products available.', 'data/content-personal.json'],
    ['superlative', 'Roofing comp rates are among the highest of any trade, so each employee should be classed', 'data/landing-pages.json'],
    ['superlative', 'builders risk is one of the most cost-effective protections on any construction project.', 'data/content-commercial.json'],
    ['superlative', 'which is one of the best values in insurance for the amount of protection it provides.', 'data/knowledge-base.json'],
    // integration review round 1: rankings of a trade or a place, "(high rates)", "down significantly"
    ['superlative', 'Roofing is one of the highest-risk trades in insurance due to fall hazards', 'data/landing-pages.json'],
    ['superlative', 'Mount Washington (Mt. Washington) is one of the fastest-growing communities in Bullitt County', 'data/landing-pages.json'],
    ['superlative', 'drives one of the fastest population-growth rates in Tennessee.', 'data/landing-pages.json'],
    ['superlative', 'Carmel has grown into one of the most affluent communities in Indiana.', 'data/landing-pages.json'],
    ['superlative', 'Louisville is one of the most diverse insurance markets in the state.', 'data/landing-pages.json'],
    ['superlative', '"Workers compensation (high rates)"', 'data/landing-pages.json'],
    ['superlative', 'Higher deductibles ($5,000 to $10,000) can bring premiums down significantly.', 'data/content-commercial.json'],
    // integration review round 2: rankings with "higher" or "elevated", and the channel-parity claim
    ['superlative', 'Kentucky has one of the higher uninsured-driver rates in the region, which makes UM/UIM especially important.', 'data/landing-pages.json'],
    ['superlative', "we recommend higher limits given Kentucky's elevated uninsured-driver rate.", 'data/landing-pages.json'],
    ['superlative', 'Kentucky has an elevated uninsured driver rate.', 'data/landing-pages.json'],
    ['superlative', 'an umbrella policy is one of the highest-value purchases in insurance.', 'data/content-personal.json'],
    ['superlative', 'Jet skis have some of the highest accident rates of any watercraft type', 'data/content-personal.json'],
    ['channel-parity', 'Same carrier, same premium: the carrier sets the premium, and it is the same whether you buy through us or, where the carrier sells direct, from the carrier.', 'src/pages/about/index.html'],
    ['channel-parity', 'No. The carrier sets the premium, and it is the same whether you buy through us or, where the carrier sells direct, from the carrier.', 'src/pages/index.html'],
    ['channel-parity', 'For the carriers we represent, you pay the same premium whether you buy direct from the carrier or through The Way Agency.', 'data/knowledge-base.json'],
    ['channel-parity', 'For the same policy from the same carrier, you pay the same premium whether you buy it direct or through us.', 'src/pages/index.html'],
    ['channel-parity', 'Whether you buy direct or through an agent, you pay the same premium.', 'data/knowledge-base.json'],
    // integration review round 3: the same rankings in another word order, and a flat "No." under "Does it cost more?"
    ['superlative', "We recommend uninsured motorist coverage, given the state's high rate of uninsured drivers.", 'data/landing-pages.json'],
    ['superlative', "we recommend significantly higher limits given Kentucky's above-average rate of uninsured drivers", 'data/landing-pages.json'],
    ['superlative', 'Kentucky has a higher-than-average uninsured-driver rate.', 'data/landing-pages.json'],
    ['superlative', '<a href="/insurance/mt-washington-ky">Mt. Washington</a> is the fastest-growing community in the county', 'data/landing-pages.json'],
    ['superlative', "Fishers sits just northeast of Indianapolis and is one of Indiana's fastest-growing cities.", 'data/landing-pages.json'],
    ['superlative', 'The fastest growing part of the county is along KY-44.', 'data/landing-pages.json'],
    ['channel-parity', '<button class="faq-item__question" aria-expanded="false">\n  Does it cost more to use an independent agent?\n  <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/></svg>\n</button>\n<div class="faq-item__answer">\n  <div class="faq-item__answer-inner">\n    <p>No. The carrier sets the premium, and we add no fee for our help.</p>', 'src/pages/index.html'],
    ['channel-parity', '"name": "Does it cost more to use an independent agent?",\n  "acceptedAnswer": {\n    "@type": "Answer",\n    "text": "No. The carrier sets the premium, and we add no fee for our help."', 'src/pages/index.html'],
    ['channel-parity', '"question": "Does it cost more to use an independent insurance agent?",\n      "answer": "No. Independent agents are paid by the carriers."', 'data/knowledge-base.json'],
    ['channel-parity', '### Will I pay more if I buy through an agent?\n\nNo. The carrier sets the price.', 'src/blog/example-post.md'],
    ['rate-filing', 'rates are filed with the state and don\'t vary by distribution channel.', 'src/blog/example-post.md'],
    ['rate-filing', 'No. Insurance rates are set by the carriers and filed with the state.', 'data/knowledge-base.json'],
    ['savings-figure', 'A newer roof alone can save 15–25% on premium with many carriers.', 'data/content-personal.json'],
    ['savings-figure', 'Discounts typically range from 5 to 25 percent depending on the carrier', 'data/landing-pages.json'],
    ['savings-figure', 'we regularly see 30–40% price differences between carriers', 'data/content-commercial.json'],
    ['savings-figure', 'your credit score can swing your premium by 30–50%.', 'data/content-personal.json'],
    ['savings-figure', 'often earns a multi-vehicle or multi-policy discount of 5–15%.', 'data/content-personal.json'],
    ['savings-figure', 'often 40–60% less than a standard auto policy', 'data/content-personal.json'],
    ['comparative-dig', 'we can often find coverage that generalist agencies cannot.', 'scripts/builders/pages.js'],
    ['comparative-dig', 'something a single-carrier agent simply cannot do.', 'data/content-personal.json'],
    ['comparative-dig', 'overcharges when reviewing policies written by single-carrier agents', 'data/content-personal.json'],
    ['same-premium', '<td>Same premium</td><td>Same premium</td>', 'src/pages/about/index.html'],
    // review round 1: the unscoped home FAQ answer, lower case, in its JSON-LD and visible copy
    ['same-premium', 'No. Insurance rates are set by the carriers, not the agent. You pay the same premium whether you buy direct or through us.', 'src/pages/index.html'],
    ['same-premium', 'You always pay the same price with us.', 'data/knowledge-base.json'],
    // review round 1: words between the verb and the noun, a hedge before the figure
    ['savings-figure', 'By bundling with a single carrier, we cut their total premium by over 20 percent, and the new carrier offered broader coverage', 'src/pages/about/index.html'],
    ['savings-figure', 'We lowered her auto rate by $400 a year.', 'data/landing-pages.json'],
    // COPY-18, AEO-13
    ['place-name', 'Insurance in Mt Washington, KY', 'data/landing-pages.json'],
    // VIS-03, COPY-11
    ['stock-phrase', "We're not just selling insurance.", 'scripts/builders/pages.js'],
    ['stock-phrase', 'More than policies. We build relationships.', 'src/pages/index.html'],
    ['stock-phrase', 'and have someone in your corner when it matters most.', 'scripts/builders/pages.js'],
    ['stock-phrase', 'No pressure, no jargon, just clear answers.', 'scripts/builders/pages.js'],
    // follow-up round (stage 10): commission talk, contract generalisations, "number-one" rankings,
    // and a channel-parity "No." with the channel before the cost verb
    ['commission-talk', 'Most independent agents, including The Way Agency, are compensated by the insurance carrier through commissions, not by charging you fees.', 'data/knowledge-base.json'],
    ['commission-talk', 'We are compensated by the insurance carriers, not by you.', 'src/pages/index.html'],
    ['commission-talk', 'We do this at no extra cost to you, because we are paid by the carrier you choose.', 'data/content-personal.json'],
    ['commission-talk', 'There is no extra cost for using an independent agent, as our compensation is paid by the carriers.', 'src/pages/about/index.html'],
    ['commission-talk', 'For these carriers, agent commissions are built into the premium.', 'data/knowledge-base.json'],
    ['commission-talk', 'We reshop at renewal, even when the new carrier pays a smaller commission.', 'src/pages/about/index.html'],
    ['contract-generalisation', 'Kentucky electrical contractors must carry workers comp. Most project owners and GCs require $1M/$2M GL limits and additional insured status.', 'data/landing-pages.json'],
    ['contract-generalisation', 'Most general contractors require subcontractors to carry at least $1M in GL coverage.', 'data/landing-pages.json'],
    ['contract-generalisation', 'Most commercial projects require $1M/$2M GL, $1M auto, and statutory workers comp.', 'data/landing-pages.json'],
    ['contract-generalisation', 'Many professional licenses in Kentucky require E&O coverage.', 'data/landing-pages.json'],
    ['contract-generalisation', 'Client contracts frequently require $1M professional liability limits.', 'data/landing-pages.json'],
    ['superlative', 'And other drivers failing to see motorcycles remains the number-one cause of motorcycle accidents.', 'data/content-personal.json'],
    ['superlative', 'Small businesses are the number one target for cyberattacks.', 'data/content-commercial.json'],
    ['channel-parity', '### Does working with an agent cost more?\n\nNo. The carrier sets the premium.', 'src/blog/example-post.md'],
    ['channel-parity', 'Does it cost more to buy through an independent agent? No. The carrier sets the premium.', 'data/knowledge-base.json'],
    // follow-up round r1: commission phrasings Hive could write
    ['commission-talk', 'Like most agents, we earn a commission from the carrier.', 'data/knowledge-base.json'],
    ['commission-talk', 'The agent receives a commission when you buy.', 'src/pages/index.html'],
    ['commission-talk', 'Independent agents are paid on commission.', 'data/content-personal.json'],
    ['commission-talk', 'The carrier pays our commission out of the premium.', 'data/knowledge-base.json'],
    ['commission-talk', 'The carrier pays the agency a small commission.', 'data/knowledge-base.json'],
    ['commission-talk', 'We are paid a commission by the carrier.', 'src/pages/about/index.html'],
    // review round 2: only the "through commissions" pattern catches this one
    ['commission-talk', 'We are paid through commissions, so there is no fee.', 'data/knowledge-base.json'],
    ['commission-talk', 'Agents work on commission, so the carrier pays them.', 'data/knowledge-base.json'],
    ['commission-talk', 'Independent agencies get paid commissions by each carrier.', 'data/content-personal.json'],
    // review round 2: close variants of the ranking and channel rules, and claims advocacy
    ['superlative', 'Distracted driving is the number 1 cause of crashes.', 'data/content-personal.json'],
    ['superlative', 'Space heaters are the #1 cause of house fires in winter.', 'data/content-personal.json'],
    ['channel-parity', 'Does it cost more to work with us? No. The carrier sets the premium.', 'data/knowledge-base.json'],
    ['channel-parity', 'Is an independent agent more expensive? No. The carrier sets the premium.', 'data/knowledge-base.json'],
    ['claims-advocacy', 'Our claims advocacy means you are never alone.', 'data/landing-pages.json'],
    ['claims-advocacy', 'Local agent advocacy matters most after a hailstorm.', 'data/landing-pages.json'],
    ['claims-advocacy', 'With a local agent, you have an advocate in your corner.', 'src/pages/index.html'],
    ['claims-advocacy', 'We act as your advocate with the carrier.', 'data/content-personal.json'],
    // review round 3: the agency named as the channel, buying direct, more
    // agency-subject commission phrasings, the agency as "your advocate"
    ['channel-parity', 'Will I pay more if I buy through you? No. The carrier sets it.', 'data/knowledge-base.json'],
    ['channel-parity', 'Is buying from us more expensive? No. The carrier sets it.', 'data/knowledge-base.json'],
    ['channel-parity', 'Do I pay more if I buy direct from the carrier? No. The carrier sets the premium.', 'data/knowledge-base.json'],
    ['channel-parity', 'Is coverage directly from the insurer more expensive? No. The carrier sets it.', 'data/knowledge-base.json'],
    ['channel-parity', 'Does going direct cost more? No. The carrier sets the premium.', 'src/blog/example-post.md'],
    ['commission-talk', 'Agents are paid by commission.', 'data/knowledge-base.json'],
    ['commission-talk', 'The carrier pays agents a commission.', 'data/knowledge-base.json'],
    ['commission-talk', 'We make a commission on each policy.', 'data/knowledge-base.json'],
    ['claims-advocacy', 'Our team is your advocate with the carrier.', 'data/landing-pages.json'],
    ['claims-advocacy', 'Local agents advocate for you after a storm.', 'data/landing-pages.json'],
    ['contract-generalisation', "Most venues require proof of event insurance before they'll let you book the space.", 'data/content-commercial.json'],
    ['contract-generalisation', 'Nearly every event venue (from convention centers to local parks, churches, and private event spaces) requires a certificate of liability insurance.', 'data/content-commercial.json'],
    ['contract-generalisation', 'Additional insured status for the venue (required by most locations)', 'data/content-commercial.json'],
    ['contract-generalisation', 'Many client contracts require proof of E&O coverage before you can start work.', 'data/content-commercial.json'],
    ['contract-generalisation', 'Many client contracts and vendor agreements now require cyber coverage as a condition of doing business.', 'data/content-commercial.json'],
    ['contract-generalisation', 'Most commercial leases and contracts require it.', 'data/products.json'],
    ['contract-generalisation', "General contractors won't let subcontractors (HVAC techs, electricians, plumbers, roofers) on a job site without a certificate of insurance showing at least $1 million per occurrence.", 'data/content-commercial.json'],
    ['contract-generalisation', 'Not required by law for all businesses, but required by most commercial leases, vendor contracts, and government permits.', 'data/products.json'],
  ];
  for (const [rule, text, file] of cases) {
    test(`${rule}: ${text.slice(0, 60)}`, () => {
      assert.ok(rulesHit(text, file).includes(rule), `${rule} did not catch: ${text}`);
    });
  }

  test('every rule has at least one positive case above', () => {
    const covered = new Set(cases.map((c) => c[0]));
    assert.deepEqual(RULES.map((r) => r.id).filter((id) => !covered.has(id)), []);
  });
});

describe('claims scan: honest text passes', () => {
  const cases = [
    ['a restaurant walk-in cooler', 'If your walk-in cooler fails overnight and you lose $5,000 in perishable inventory', 'src/blog/insurance-restaurants-food-service-kentucky.md'],
    ['a third-party founding year', 'Kentucky Farm Bureau has served the Bluegrass since 1943.', 'src/blog/example-post.md'],
    ['a job requirement on the careers pages', 'Lead our Employee Benefits division. 10+ years experience.', 'src/pages/about/careers.html'],
    ['a job requirement on a careers sub-page', 'Requires 5 years experience in commercial lines.', 'src/pages/about/careers/pc-insurance-agent.html'],
    ['the mail-only statement', 'Mail only. We have no walk-in office; we work with clients by phone, text and email.', 'src/pages/contact.html'],
    ['the llms mailing label', '- Mailing address (mail only; no walk-in office): PO Box 187, Owensboro, KY 42302', 'scripts/builders/llms.js'],
    ['agency-level licensing', 'The Way Agency is an independent insurance agency licensed in Kentucky, Indiana, and Tennessee.', 'data/landing-pages.json'],
    ['the new hub eyebrow', 'Independent agency · Licensed in Tennessee', 'scripts/builders/pages.js'],
    ['an AARP mention in a blog post', 'AARP publishes a Medicare guide worth reading.', 'src/blog/example-post.md'],
    ['the signed review gate in the renderer', '<span>Reviewed by ${reviewerLink}</span>', 'scripts/generate-blog.js'],
    ['the blog README describing the gate', '- **"Reviewed by"** is never written here.', 'src/blog/README.md'],
    ['a signed review line in a post', 'Reviewed by Test Reviewer A on December 1, 2025', 'src/blog/example-post.md'],
    ['the claims page first step (COPY-09)', 'Make sure everyone is safe (call 911 if anyone is hurt) and report the loss promptly. During business hours, call or text us.', 'src/pages/about/claims.html'],
    ['the decide-later advice (COPY-09)', 'If you are not sure whether a loss is worth a claim, ask us before deciding.', 'data/content-personal.json'],
    ['the short form with its period', 'Insurance in Mt. Washington, KY', 'data/landing-pages.json'],
    ['the official name', 'Mount Washington (Mt. Washington) is a growing Bullitt County city', 'data/landing-pages.json'],
    ['the roofing hero without a ranking', "Roofing crews work at height, in storm season and on other people's homes.", 'data/landing-pages.json'],
    ['a plain coverage list item', '"Workers compensation"', 'data/landing-pages.json'],
    ['a deductible that lowers the premium', 'Higher deductibles ($5,000 to $10,000) can lower the premium.', 'data/content-commercial.json'],
    ['advice ranked by importance, not a factual ranking', 'Liability is one of the most important coverages on a policy.', 'data/knowledge-base.json'],
    ['a factual "more than" figure', 'More than 15 square miles of Daviess County land sit in flood-prone areas.', 'data/landing-pages.json'],
    ['a neutral carrier phrase', 'We compare coverage from the insurance companies we are appointed with.', 'src/pages/index.html'],
    ['what a captive agent is', 'specialty umbrella carriers that a captive agent cannot offer', 'data/landing-pages.json'],
    ['a deductible percentage', 'Earthquake deductibles are percentage-based (typically 5–15% of dwelling coverage).', 'data/content-personal.json'],
    ['experience-mod arithmetic', 'a 0.90 mod means paying 90% of the premium at a 1.0 mod', 'data/content-commercial.json'],
    ['the premium answer (integration review round 3)', '<button class="faq-item__question">Does it cost more to use an independent agent?</button><div class="faq-item__answer"><p>We add no fee for our help. The carrier sets the premium, and we compare several carriers for you and help you understand your coverage.</p></div>', 'src/pages/index.html'],
    ['the premium answer in FAQPage JSON-LD', '"name": "Does it cost more to use an independent agent?",\n  "acceptedAnswer": {\n    "@type": "Answer",\n    "text": "We add no fee for our help. The carrier sets the premium."', 'src/pages/index.html'],
    ['a flat "No." to a question that is not about cost', '<h3>Does a standard home policy cover flood?</h3><p>No. Flood needs its own policy.</p>', 'data/content-personal.json'],
    ['a cost question answered with what varies', 'Does a teen driver cost more to insure? Yes, usually, and the amount varies by carrier. No two carriers rate a teen the same way.', 'data/content-personal.json'],
    ['a growing city with no ranking (integration review round 3)', '<a href="/insurance/mt-washington-ky">Mt. Washington</a> is a growing city with new construction along KY-44 and KY-480', 'data/landing-pages.json'],
    ['uninsured motorist advice with no rate claim', 'We recommend uninsured and underinsured motorist coverage, because some drivers carry no insurance.', 'data/landing-pages.json'],
    ['a hub line with no growth ranking', 'Fishers sits in southern Hamilton County just northeast of Indianapolis.', 'data/landing-pages.json'],
    ['the plain uninsured-driver line', 'Some Kentucky drivers carry no insurance at all, which is why uninsured and underinsured motorist coverage matters for Owensboro residents.', 'data/landing-pages.json'],
    ['a sourced seismic note', 'Henderson sits within the Wabash Valley seismic zone, which the USGS identifies as having elevated seismic risk relative to most of Kentucky.', 'data/landing-pages.json'],
    ['the umbrella line without a ranking', 'an umbrella policy is worth pricing next to your home and auto liability limits.', 'data/content-personal.json'],
    ['two policies compared at one price', 'Two policies at the same price can have very different exclusion lists.', 'src/pages/index.html'],
    ['a premium change with no figure', 'Moving both to one carrier lowered their total premium, and the new policy added better water backup protection.', 'src/pages/about/index.html'],
    ['a discount with no figure', 'Many carriers discount renters and auto bought together; the amount varies by carrier.', 'data/content-personal.json'],
    ['a held-link note quoting a post', "MKT-04 hub-to-post link held: the post says 'top-rated carriers' and 'save 10-15%'", 'data/internal-links.json'],
    // follow-up round (stage 10)
    ['the no-fee answer', 'We add no fee for our help. The carrier sets the premium.', 'src/pages/index.html'],
    ['commissions as pay an employer group plan leaves out', 'Employer group disability often excludes bonuses and commissions, and benefits are taxable if your employer pays the premium.', 'data/knowledge-base.json'],
    ['a carrier paying a claim', 'The carrier pays the claim directly to you or your contractor.', 'data/content-personal.json'],
    ['the plain claims help line', 'When you have a claim, we help you report it, explain what to expect, and follow up with the carrier for you.', 'data/landing-pages.json'],
    ['the sourced Kentucky workers comp rule', 'Kentucky requires workers comp for electrical contractors with 1+ employees.', 'data/landing-pages.json'],
    ['contract-matched limits', 'We set general liability limits and additional insured status to match what your contracts require.', 'data/landing-pages.json'],
    ['a contract answer with no generalisation', 'It depends on the contracts you bid. General contractors and project owners set the limits they want in the contract, and larger commercial and government projects may ask for higher limits.', 'data/content-commercial.json'],
    ['a venue answer with no limit claim', "Check your venue contract. Hotels, convention centers, wineries, parks, churches and private event spaces may ask for proof of liability insurance and additional insured status before they finalize a booking.", 'data/content-commercial.json'],
    ['a contract minimum stated as "some"', 'Some client contracts set a minimum professional liability limit. We match your limits to what your contracts require.', 'data/landing-pages.json'],
    ['a professional-services note with no licence claim', 'Whether you need E&O depends on your profession and your client contracts, so tell us your license type and what your contracts ask for.', 'data/landing-pages.json'],
    ['the plain motorcycle line', 'And many crashes happen when another driver does not see the motorcycle.', 'data/content-personal.json'],
    ['a cost question about coverage, not the channel, answered "No."', 'Does an umbrella cost more than higher auto limits? No. An umbrella adds a layer above them, and the price varies by carrier.', 'src/blog/example-post.md'],
    ['the same question after a sentence that names an agent', '<p>Ask your agent.</p><h3>Does an umbrella cost more than higher auto limits?</h3><p>No. It adds a layer above them.</p>', 'data/content-personal.json'],
    // follow-up round r1: a heading or a colon lead-in names the channel, the question does not
    ['an honest cost question under a heading that names an agent', '### Questions to ask your agent\n\n**Does an umbrella cost more than higher auto limits?** No. It adds a layer.', 'src/blog/example-post.md'],
    ['an honest deductible question under a heading that says independent', '## Independent advice\n\nDoes a higher deductible cost more? No. It costs less.', 'src/blog/example-post.md'],
    ['an honest cost question after a colon lead-in', 'Ask your agent: does an umbrella cost more than higher auto limits? No. The umbrella sits on top of your auto limits.', 'src/blog/example-post.md'],
    ['a state commissioner, NAIC and workers compensation', 'The Kentucky Commissioner of Insurance and the NAIC Commissioners set the rules, and workers compensation covers employees.', 'data/knowledge-base.json'],
    ['a commission that regulates insurance', 'The state insurance commission reviews complaints.', 'data/knowledge-base.json'],
    // review round 2: policyholders who are paid on commission, carrier underwriting rules
    ['a policyholder paid on commission', 'If you are paid on commission, a disability policy can insure your average earnings.', 'data/knowledge-base.json'],
    ['salespeople who earn commissions', 'Salespeople who earn commissions should insure their average income.', 'data/knowledge-base.json'],
    ['a salesperson who gets commissions', 'Employee dishonesty coverage protects you if a salesperson who gets commissions falsifies orders.', 'data/knowledge-base.json'],
    ['the agency helping a policyholder paid on commission', 'We can help if you are paid on commission: a disability policy can insure your average earnings.', 'data/knowledge-base.json'],
    ['a carrier underwriting rule for an umbrella', 'Most carriers require at least $300,000 in underlying auto liability before they write an umbrella.', 'data/content-commercial.json'],
    ['an umbrella carrier underwriting rule', 'Many umbrella insurers require $500,000 in underlying home liability.', 'data/landing-pages.json'],
    ['a lawyer who advocates in court', 'A public adjuster or a lawyer can advocate in court, which is a different job from ours.', 'data/knowledge-base.json'],
    // review round 3: "direct" that is not a buying channel, third-party advocates
    ['a cost question about living directly on the river', 'Does flood insurance cost more if you live directly on the river? No. Zone matters.', 'data/landing-pages.json'],
    ['a cost question about direct billing', 'Does paying by direct bill cost more? No. The carrier sets the premium.', 'src/blog/example-post.md'],
    ['a lawyer who is your advocate in court', 'He is your advocate in court.', 'data/landing-pages.json'],
    ['an agent pointing you to a lawyer', 'Agents tell you a lawyer is your advocate in court.', 'data/landing-pages.json'],
    ['a patient advocate at the hospital', 'A patient advocate is your advocate at the hospital.', 'data/landing-pages.json'],
    ['a lawyer who advocates for you', 'A lawyer can advocate for you in court.', 'data/landing-pages.json'],
    ['the venue that may ask for proof', 'Your venue may ask for proof of event insurance before you book the space. Venues such as convention centers, parks, churches and private event spaces may ask for a certificate of liability insurance naming them as additional insured, so check your venue contract.', 'data/content-commercial.json'],
    ['independent agents in the home H1', 'Independent agents who shop several insurance companies for you', 'src/pages/index.html'],
    ['a carrier\'s own agent network', '"strengths": ["Multi-policy discounts", "Local agents"]', 'data/carriers.json'],
    ['a local agency (the agency, not a person)', 'A local independent agency for Owensboro families.', 'src/pages/index.html'],
  ];
  for (const [what, text, file] of cases) {
    test(what, () => {
      assert.deepEqual(rulesHit(text, file), [], `flagged: ${text}`);
    });
  }

  test('COPY-08 copy is a warning in blog posts and the frozen blog pages, a failure elsewhere', () => {
    const text = 'We represent top-rated carriers, and bundling can save 5-25%.';
    for (const file of ['src/blog/example-post.md', 'src/pages/blog/bundling-home-auto.html']) {
      assert.deepEqual(scanText(text, file).map((f) => [f.rule, f.severity]), [['superlative', 'soft'], ['savings-figure', 'soft']], file);
    }
    assert.deepEqual(scanText(text, 'data/content-personal.json').map((f) => [f.rule, f.severity]), [['superlative', 'hard'], ['savings-figure', 'hard']]);
  });

  test('a rate-filing claim fails in blog posts too (integration review round 1)', () => {
    const text = 'For the carriers we represent, rates are filed with the state.';
    assert.deepEqual(scanText(text, 'src/blog/example-post.md').map((f) => [f.rule, f.severity]), [['rate-filing', 'hard']]);
  });

  test('a channel-parity claim fails in blog posts too (integration review round 2)', () => {
    const text = 'The carrier sets the premium, and it is the same whether you buy through us or direct.';
    assert.deepEqual(scanText(text, 'src/blog/example-post.md').map((f) => [f.rule, f.severity]), [['channel-parity', 'hard']]);
  });

  test('commission talk is a warning in blog posts, the frozen blog pages and Hive topic research, a failure elsewhere (follow-up round, review round 3)', () => {
    const text = 'We are compensated by the insurance carriers, not by you.';
    for (const file of ['src/blog/example-post.md', 'src/pages/blog/bundling-home-auto.html', 'data/content-backlog.json']) {
      assert.deepEqual(scanText(text, file).map((f) => [f.rule, f.severity]), [['commission-talk', 'soft']], file);
    }
    assert.deepEqual(scanText(text, 'data/knowledge-base.json').map((f) => [f.rule, f.severity]), [['commission-talk', 'hard']]);
  });

  test('a "number one target" ranking only warns in a blog post (follow-up round)', () => {
    const text = '## Why small businesses are the number one target for cyberattacks';
    assert.deepEqual(scanText(text, 'src/blog/cyber-insurance-small-business-essentials.md').map((f) => [f.rule, f.severity]), [['superlative', 'soft']]);
  });

  test('a contract generalisation fails in the hub, industry and commercial product data, warns elsewhere (follow-up round)', () => {
    const text = 'Most general contractors require their subs to carry $1 million combined single limit.';
    for (const file of ['data/landing-pages.json', 'data/content-commercial.json', 'data/products.json']) {
      assert.deepEqual(scanText(text, file).map((f) => [f.rule, f.severity]), [['contract-generalisation', 'hard']], file);
    }
    for (const file of ['data/knowledge-base.json', 'src/blog/example-post.md']) {
      assert.deepEqual(scanText(text, file).map((f) => [f.rule, f.severity]), [['contract-generalisation', 'soft']], file);
    }
  });

  test('claims-advocacy copy is a warning in blog posts, frozen blog pages and Hive topic research, a failure elsewhere (review round 2)', () => {
    const text = 'Local claims advocacy matters after a storm.';
    for (const file of ['src/blog/example-post.md', 'src/pages/blog/bundling-home-auto.html', 'data/content-backlog.json']) {
      assert.deepEqual(scanText(text, file).map((f) => [f.rule, f.severity]), [['claims-advocacy', 'soft']], file);
    }
    assert.deepEqual(scanText(text, 'data/landing-pages.json').map((f) => [f.rule, f.severity]), [['claims-advocacy', 'hard']]);
  });

  test('a competitor\'s local agents in a blog post is a warning, not a failure', () => {
    const text = 'KFB has a physical office in Mt. Washington with named local agents.';
    assert.deepEqual(scanText(text, 'src/blog/example-post.md').map((f) => [f.rule, f.severity]), [['local-agent', 'soft']]);
    assert.deepEqual(scanText(text, 'src/pages/index.html').map((f) => [f.rule, f.severity]), [['local-agent', 'hard']]);
  });

  test('claims-role copy is a warning in blog posts, a failure elsewhere', () => {
    const text = 'Your agent can push back on the carrier for you.';
    assert.deepEqual(scanText(text, 'src/blog/example-post.md').map((f) => [f.rule, f.severity]), [['claims-role', 'soft']]);
    assert.deepEqual(scanText(text, 'src/pages/about/claims.html').map((f) => [f.rule, f.severity]), [['claims-role', 'hard']]);
  });
});

describe('claims scan: source mode', () => {
  test('scans the paths the spec names and skips the bot-written calendar', () => {
    const files = sourceFiles(ROOT);
    for (const must of ['src/intake.html', 'src/portal.html', 'src/pages/index.html', 'src/pages/about/team.html', 'data/landing-pages.json', 'data/carriers.json', 'scripts/builders/pages.js', 'scripts/builders/llms.js', 'scripts/generate-blog.js', 'scripts/generate-404-data.js']) {
      assert.ok(files.includes(must), `not scanned: ${must}`);
    }
    assert.ok(files.some((f) => /^src\/blog\/.+\.md$/.test(f)), 'blog markdown is scanned');
    assert.ok(!files.includes('data/content-calendar.json'), 'the calendar is bot-written and not scanned');
  });

  test('reads only the root it is given (temporary fixture tree)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claims-scan-'));
    try {
      const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
      put('src/pages/about/index.html', '<p>Since 1998, we have helped families.</p>');
      put('data/landing-pages.json', '{"meta_description": "Medicare from 40+ top-rated carriers."}');
      put('data/content-calendar.json', '{"note": "founded 1998"}');
      put('src/blog/a-post.md', '---\ntitle: A\n---\nOur agents push back on the carrier.\n');
      put('docs/notes.md', 'since 1998');
      const findings = scanSources(dir);
      assert.deepEqual(hard(findings).map((f) => `${f.rule} ${f.file}`).sort(), [
        'carrier-count data/landing-pages.json',
        'medicare-count data/landing-pages.json',
        'superlative data/landing-pages.json',
        'tenure-1998 src/pages/about/index.html',
      ]);
      assert.deepEqual(findings.filter((f) => f.severity === 'soft').map((f) => `${f.rule} ${f.file}`), ['claims-role src/blog/a-post.md']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('the repository has no hard finding outside the pending list', () => {
    const counts = new Map();
    const unexpected = [];
    for (const f of hard(scanSources(ROOT))) {
      const entry = PENDING.find((p) => p.rule === f.rule && p.file === f.file && p.match === f.match);
      if (!entry) { unexpected.push(`${f.rule} ${f.file}:${f.line} "${f.match}"`); continue; }
      counts.set(entry, (counts.get(entry) || 0) + 1);
    }
    const overMax = [...counts].filter(([e, n]) => n > e.max).map(([e, n]) => `${e.file} "${e.match}" x${n} (pending allows ${e.max})`);
    assert.deepEqual(unexpected, [], `retracted claims are back:\n  ${unexpected.join('\n  ')}`);
    assert.deepEqual(overMax, []);
  });
});

describe('the quote form makes no bundle-savings figure claims (TRUST-10)', () => {
  test('src/intake.html has no savings percentages, "typically save" or "Add & Save" copy', () => {
    const html = fs.readFileSync(path.join(ROOT, 'src', 'intake.html'), 'utf8');
    const banned = [
      /typically save/i,
      /Add\s*&(?:amp;)?\s*Save/i,
      /Bundle\s*&(?:amp;)?\s*Save/i,
      /Save more by bundling/i,
      /maximum savings/i,
      /\b(?:save|savings of)\s+(?:up to\s+)?\d+(?:\s*[-–]\s*\d+)?\s*%/i,
      /\d+\s*[-–]\s*\d+%\s+(?:less|cheaper|lower)/i,
      /Save \d+(?:\s*[-–]\s*\d+)?%/i,
    ];
    assert.deepEqual(banned.filter((re) => re.test(html)).map(String), []);
  });

  test('flood and life bundles claim no discount', () => {
    const html = fs.readFileSync(path.join(ROOT, 'src', 'intake.html'), 'utf8');
    const enhancers = html.match(/const CROSS_SELL_ENHANCERS = \{[\s\S]*?\n\};/)[0];
    for (const pid of ['flood', 'life']) {
      const row = enhancers.match(new RegExp(`\\n  ${pid}:\\s+\\[[\\s\\S]*?\\]\\s*,`))[0];
      assert.ok(!/type:\s*'discount'/.test(row), `${pid} still shows a discount badge`);
    }
    const bundleMap = html.match(/const BUNDLE_MAP = \{[\s\S]*?\n\};/)[0];
    assert.match(bundleMap, /flood:\s+\{[^}]*noDiscountClaim: true/);
    assert.match(bundleMap, /life:\s+\{[^}]*noDiscountClaim: true/);
  });
});

describe('generated hubs, product and carrier pages carry no retracted claim', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
  const pages = require('../scripts/builders/pages');
  const locations = read('locations.json');
  const richContent = {};
  for (const f of ['content-personal.json', 'content-commercial.json', 'content-life.json', 'content-health.json']) Object.assign(richContent, read(f));
  const ctx = {
    products: read('products.json'),
    office: locations.offices[0],
    team: read('team.json'),
    knowledgeBase: read('knowledge-base.json'),
    carriers: read('carriers.json'),
    testimonials: read('testimonials.json'),
    testimonialsBlocklist: read('testimonials-blocklist.json'),
    reviews: { rating: '5.0', count: '31' },
    richContent,
    landingData: read('landing-pages.json'),
    seoData: read('seo.json'),
    renderNav: () => '',
    renderFooter: () => '',
    renderScripts: () => '',
  };
  const STATE = { KY: 'Kentucky', IN: 'Indiana', TN: 'Tennessee' };
  const scanHtml = (html, rel) => hard(scanText(html, rel)).map((f) => `${f.rule} "${f.match}"`);
  // The one "Reviewed by" line these pages may print: the licensed sign-off
  // recorded in data (ky-facts.json review on a page with Kentucky facts; a
  // hub's own answer_first), to the letter: name, title and date. It is taken
  // out once before the checks, so any other review line still fails.
  const kyFacts = read('ky-facts.json');
  const { longDate } = require('../scripts/lib/ky-facts');
  const withoutRecordedCredit = (html, { reviewer, reviewed_on: on, signoff_ref: ref }, kind) => {
    const m = ctx.team.team.find((x) => x.slug === reviewer);
    if (!m || !on || !ref) return html;
    const line = kind === 'hub'
      ? `Reviewed by <span class="page-reviewed-by" data-reviewed-on="${on}">${escHtml(m.name)}</span>, ${escHtml(m.title)}</p>`
      : ` Reviewed by ${escHtml(m.name)}, ${escHtml(m.title)}, on <time datetime="${on}">${longDate(on)}</time>.</p>`;
    return html.replace(line, '</p>');
  };

  test('only the recorded sign-off line is allowed: another name, a second line or no record still fails', () => {
    const review = { reviewer: ctx.team.team[0].slug, reviewed_on: '2026-12-01', signoff_ref: 'record' };
    const m = ctx.team.team[0];
    const line = ` Reviewed by ${m.name}, ${m.title}, on <time datetime="2026-12-01">December 1, 2026</time>.</p>`;
    const credited = (html, r) => /Reviewed by/.test(withoutRecordedCredit(html, r, 'product'));
    assert.equal(credited(line, review), false);
    assert.equal(credited(line + line, review), true);
    assert.equal(credited(line.replace(m.name, 'Synthia Testerly'), review), true);
    assert.equal(credited(line.replace(/2026-12-01/, '2026-12-02'), review), true);
    assert.equal(credited(line, { ...review, signoff_ref: null }), true);
  });

  test('every hub eyebrow states the licensed state, with no tenure, count or Medicare count', () => {
    const problems = [];
    for (const city of ctx.landingData.cities) {
      const a = city.answer_first || {};
      const html = withoutRecordedCredit(pages.generateCityPage(city, ctx), { reviewer: a.reviewed_by, reviewed_on: a.reviewed_on, signoff_ref: a.signoff_ref }, 'hub');
      const eyebrow = (html.match(/hero__eyebrow">([^<]*)</) || [])[1];
      if (eyebrow !== `Independent agency · Licensed in ${STATE[city.state]}`) problems.push(`${city.slug}: eyebrow "${eyebrow}"`);
      if (/twenty-five years|\b40\+/.test(html)) problems.push(`${city.slug}: tenure or count`);
      for (const p of scanHtml(html, `build/insurance/${city.slug}.html`)) {
        // The held Bullitt County Medicare FAQ answer (PR #63), printed twice: the FAQ and its FAQPage schema.
        if (city.slug === 'mt-washington-ky' && p === 'place-name "Mt Washington"' && html.includes('We help Mt Washington and Bullitt County clients compare Medicare')) continue;
        problems.push(`${city.slug}: ${p}`);
      }
    }
    for (const county of ctx.landingData.counties || []) {
      const html = pages.generateCountyPage(county, ctx);
      const eyebrow = (html.match(/hero__eyebrow">([^<]*)</) || [])[1];
      if (eyebrow !== `Independent agency · Licensed in ${STATE[county.state]}`) problems.push(`${county.slug}: eyebrow "${eyebrow}"`);
      for (const p of scanHtml(html, `build/insurance/${county.slug}.html`)) problems.push(`${county.slug}: ${p}`);
    }
    assert.deepEqual(problems, []);
  });

  test('product pages: no review box, no cross-line carrier strip, testimonials only from their own product (their own line on health pages)', () => {
    const intermediaries = ['BTIS', 'CRC Group', 'ISC', 'RPS'];
    const blocked = new Set(ctx.testimonialsBlocklist.blocked || []);
    const problems = [];
    for (const [lineKey, lineName] of [['personal', 'Personal Insurance'], ['commercial', 'Commercial Insurance'], ['life', 'Life Insurance'], ['health', 'Health Insurance']]) {
      const lineWanted = ctx.testimonials.testimonials.filter((t) => !blocked.has(t.id)
        && ((t.product_lines || []).includes(lineKey) || ((lineKey === 'life' || lineKey === 'health') && (t.product_lines || []).includes('life_health')))).slice(0, 3);
      for (const product of ctx.products[lineKey] || []) {
        // VIS-03: a product page shows only reviews tagged with its product;
        // health pages keep the line rule until the health copy review (PR #63).
        const wanted = lineKey === 'health' ? lineWanted
          : ctx.testimonials.testimonials.filter((t) => !blocked.has(t.id) && Array.isArray(t.products) && t.products.includes(product.id)).slice(0, 3);
        const page = pages.generateProductPage(product, lineName, lineKey, lineKey, ctx);
        const html = kyFacts.pages[product.url] ? withoutRecordedCredit(page, kyFacts.review, 'product') : page;
        const rel = `build/${lineKey}/${product.slug}.html`;
        if (/Reviewed by|Last reviewed|years experience/.test(html)) problems.push(`${rel}: review box`);
        if ((lineKey === 'life' || lineKey === 'health') && html.includes('carriers__label')) problems.push(`${rel}: P&C carrier strip`);
        for (const name of intermediaries) if (html.includes(`carriers__logo">${name}<`)) problems.push(`${rel}: intermediary ${name} on the strip`);
        const cards = (html.match(/class="testimonial-card"/g) || []).length;
        if (cards !== wanted.length) problems.push(`${rel}: ${cards} testimonial cards, expected ${wanted.length}`);
        // Printed as encoded text (scripts/lib/html-safety.js escHtml, L7b-02).
        for (const t of wanted) if (!html.includes(escHtml(t.text))) problems.push(`${rel}: missing its own-line testimonial ${t.id}`);
        for (const p of scanHtml(html, rel)) {
          if (lineKey === 'health' && p.startsWith('stock-phrase ')) continue; // held health copy (PR #63)
          // The supplemental health cost line, held with the rest of the health copy (PR #63; PENDING above).
          if (lineKey === 'health' && p === 'superlative "among the most affordable"') continue;
          problems.push(`${rel}: ${p}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  test('carrier pages print no undated rating, no AARP, and no card cut at "U."', () => {
    const problems = [];
    for (const line of ['personal', 'commercial']) {
      for (const carrier of ctx.carriers[line]) {
        if (!carrier.description) continue;
        const html = pages.generateCarrierPage(carrier, line, ctx);
        if (/AM Best|A\+\+|\bAARP\b/.test(html)) problems.push(`${carrier.slug}: rating or AARP`);
      }
    }
    const index = pages.generateCarriersIndex(ctx.carriers, ctx);
    if (/AM Best|A\+\+|\bAARP\b/.test(index)) problems.push('index: rating or AARP');
    if (/in the U\.<\/p>/.test(index)) problems.push('index: card cut at "U."');
    for (const p of scanHtml(index, 'build/carriers/index.html')) problems.push(`index: ${p}`);
    assert.deepEqual(problems, []);
  });
});
