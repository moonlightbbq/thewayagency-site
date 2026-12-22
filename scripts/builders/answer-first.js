/**
 * Answer-first sections for industry and carrier pages (AI-answer plan A5).
 *
 * The page opens with the question a reader types and a direct answer, then
 * says what each policy does, what contracts ask for, one labelled example and
 * a few visible questions. All of it is text from data (landing-pages.json
 * industries[], carriers.json profile); an entry without a field renders
 * nothing for it, so the other pages are unchanged.
 *
 * No Kentucky rule is stated here. ky_links points to the product pages whose
 * Kentucky block carries the licensed sign-off (data/ky-facts.json); a rule
 * printed on one of these pages needs its own sign-off first. A carrier fact
 * names the carrier page it was read on, and the date it was read.
 */
const { escHtml: esc, safeUrl } = require('../lib/html-safety');
const { longDate } = require('../lib/ky-facts');

const LIST = 'style="list-style:disc;padding-left:var(--space-xl);margin-bottom:var(--space-xl);"';
// Navy, like the Kentucky block's source links: the default link blue is 3.2:1 on white.
const anchor = (l) => `<a href="${safeUrl(l.url, 'answer-first link')}" style="color:var(--navy);text-decoration:underline;">${esc(l.text)}</a>`;

function renderAnswer(answer) {
  if (!answer) return '';
  return `        <h2>${esc(answer.question)}</h2>
        <p>${esc(answer.text)}</p>

`;
}

function renderCoverageNotes(notes) {
  return `        <ul ${LIST}>
${notes.map((n) => `          <li><strong>${esc(n.name)}.</strong> ${esc(n.text)}</li>`).join('\n')}
        </ul>`;
}

function renderKyLinks(ind) {
  return `        <h2>Kentucky rules</h2>
        <p>${esc(ind.ky_intro)}</p>
        <ul ${LIST}>
${ind.ky_links.map((l) => `          <li>${anchor(l)}</li>`).join('\n')}
        </ul>`;
}

function renderContracts(ind) {
  const contracts = ind.contracts ? `
        <h2>Contracts and certificates</h2>
        <p>${esc(ind.contracts)}</p>
` : '';
  const example = ind.example ? `
        <h2>An example</h2>
        <p>${esc(ind.example)} <em>This example is made up.</em></p>
` : '';
  return contracts + example;
}

/** Questions printed open, as headings: nothing to click before the answer shows. */
function renderFaqs(faqs, heading) {
  if (!Array.isArray(faqs) || faqs.length === 0) return '';
  return `
        <h2>${heading}</h2>
${faqs.map((f) => `        <h3>${esc(f.question)}</h3>
        <p>${esc(f.answer)}</p>`).join('\n')}
`;
}

function renderCarrierProfile(carrier) {
  const p = carrier.profile;
  if (!p) return '';
  const name = esc(carrier.name);
  return `${renderAnswer(p.answer)}        <h2>What ${name} says it covers</h2>
        <ul ${LIST}>
${p.facts.map((f) => `          <li>${esc(f.text)} Source: ${anchor({ text: f.source, url: f.url })}.</li>`).join('\n')}
        </ul>
        <p>We read these on ${name}'s own site on <time datetime="${esc(p.read_on)}">${esc(longDate(p.read_on))}</time>. Coverage and limits can differ by state and property, and the policy itself decides what is covered.</p>
        <p>More from us: ${anchor(p.related)}.</p>

        <h2>${esc(p.ask.heading)}</h2>
        <ul ${LIST}>
${p.ask.items.map((i) => `          <li>${esc(i)}</li>`).join('\n')}
        </ul>
${renderFaqs(p.faqs, 'Questions from landlords')}
        <h2>Already have a ${name} policy?</h2>
        <p>We're an independent agency, not ${name}. These are ${name}'s own pages: ${p.links.map(anchor).join(' and ')}.</p>
`;
}

module.exports = { renderAnswer, renderCoverageNotes, renderKyLinks, renderContracts, renderFaqs, renderCarrierProfile };
