/**
 * Claims scanner: the hard rules (claims-and-credentials spec section 3.5).
 *
 * A hard rule is a retracted phrase that no page may print again: a tenure or
 * founding year without evidence, a carrier count, a Medicare carrier count, an
 * AARP endorsement, an automatic "Reviewed by" box, storefront wording, a
 * licence overstatement, or claims-role copy that overpromises. Any match is a
 * finding. PR-3 of the spec adds the "checked" rules (founding years, parity,
 * review counts, rating dates, savings figures) and a build-mode run in
 * validate-build.js; this module is shaped so they slot in as more RULES.
 *
 * Pure and dependency-free (Node 18): CI's safe-build job runs without npm ci.
 * Nothing here reads build/ or writes anything.
 */
'use strict';

const fs = require('fs');
const path = require('path');

// The buying channel named in a "Does it cost more ...? No." question
// (channel-parity): an agent, agency or broker, "independent", buying direct
// from the carrier, or the agency itself ("through us", "from you").
const CHANNEL = String.raw`\b(?:agents?|agenc(?:y|ies)|brokers?|independent|(?:go(?:ing)?|buy(?:ing)?|purchas(?:e|ing)|straight)\s+direct(?:ly)?|direct(?:ly)?\s+(?:from|with|through|to)\s+(?:the\s+)?(?:carriers?|compan(?:y|ies)|insurers?)|direct writers?|through (?:us|you)|with us|use us|from (?:us|you))\b`;
const COST_MORE = String.raw`\b(?:(?:cost|charge|pay)\s+(?:you\s+)?(?:more|extra)|more expensive)\b`;

// Each pattern is global so every occurrence is reported.
const RULES = Object.freeze([
  {
    id: 'tenure-1998',
    why: 'no agency record supports a 1998 founding (TRUST-02)',
    patterns: [/\b(?:since|founded(?: in)?|established(?: in)?)\s+1998\b/gi],
  },
  {
    id: 'tenure-duration',
    why: 'tenure figures match no licence date (TRUST-02, TRUST-06)',
    patterns: [/\bmore than twenty-five years\b/gi, /\b\d+ years experience\b/gi],
    // Job requirements on the careers pages are not tenure claims.
    skipFile: (rel) => /^src\/pages\/about\/careers(?:\.html|\/)/.test(rel),
  },
  {
    id: 'carrier-count',
    why: 'carrier counts are not computed from verified appointments (TRUST-05)',
    patterns: [
      /\b\d+\+\s*(?:top-rated\s+)?(?:carriers|insurers|insurance companies)\b/gi,
      />\s*30\+\s*</g,
      />\s*Rated Carriers\s*</gi,
      /\ba dozen carriers\b/gi,
    ],
  },
  {
    id: 'medicare-count',
    why: 'Medicare is never paired with a carrier count (TRUST-01, TRUST-05)',
    patterns: [/\bMedicare from \d+/gi],
  },
  {
    id: 'aarp',
    why: 'no AARP endorsement applies to the agency or its commercial carriers (TRUST-05)',
    patterns: [/\bAARP\b/g],
    skipFile: (rel) => isBlogMarkdown(rel),
  },
  {
    id: 'review-credit',
    why: 'a review credit prints only from a signed SAGE approval (TRUST-06)',
    patterns: [/\bReviewed by\b/g, /\bLast reviewed\b/gi],
    // The blog renderer and its credit library implement the signed gate; the
    // blog README documents it. Blog posts themselves are decided by that gate.
    skipFile: (rel) => rel === 'scripts/generate-blog.js'
      || rel === 'scripts/lib/review-credit.js'
      || rel === 'src/blog/README.md'
      || isBlogMarkdown(rel),
  },
  {
    id: 'office',
    why: 'no storefront: PO Box 187 is mail only (LOCAL-06)',
    patterns: [
      /\bOwensboro Office\b/g,
      /\bstop by\b/gi,
      // "no walk-in office" is the honest mail-only wording, not a storefront claim.
      /(?<!\bno )\bwalk-?in (?:office|location|visits?)\b/gi,
      /\bvisit (?:us|our office)\b/gi,
      /\bour office in\b/gi,
      /\bour [A-Z][a-z]+ office\b/g,
      /\bA local agent serving\b/g,
    ],
  },
  {
    id: 'local-agent',
    why: 'nobody is called a local agent: one producer is a Tennessee resident, and IN, OH and TN have no staff (RW-D10, LOCAL-05)',
    patterns: [/\blocal agents?\b/gi],
    // carriers.json describes a carrier's own agent network (Allstate's "Local agents"), and the
    // content backlog is an unpublished planning queue. A blog post may describe a competitor's
    // local agents, so blog posts get a warning only.
    skipFile: (rel) => rel === 'data/carriers.json' || rel === 'data/content-backlog.json',
    softFile: (rel) => isBlogMarkdown(rel),
  },
  {
    id: 'licensing',
    why: 'two of the four agents hold no Tennessee or Ohio licence (TRUST-03)',
    patterns: [/\bEach agent is licensed in (?:Kentucky|Indiana|Ohio|Tennessee)(?:,? (?:and )?(?:Kentucky|Indiana|Ohio|Tennessee))+\b/g, /\blicensed across (?:three|four) states\b/gi],
  },
  {
    id: 'claims-role',
    why: 'claims copy overpromises the agency\'s role (TRUST-13); a warning only in blog posts',
    patterns: [
      /\bBefore anything else\b/g,
      /\ba person picks up\b/gi,
      /\bwe fight for you\b/gi,
      /\bpush back on the carrier\b/gi,
      /\bWe work for you, not the insurance company\b/g,
      /\bhandled fairly\b/gi,
      /\blowball\b/gi,
      // COPY-09: putting the agency ahead of safety and prompt notice, and
      // dollar thresholds for not filing, can cost a policyholder a claim.
      /\bcall us first\b/gi,
      /\bnot worth filing\b/gi,
      /\bensure (?:a )?fair settlement\b/gi,
    ],
    softFile: (rel) => isBlogMarkdown(rel),
  },
  {
    id: 'claims-advocacy',
    why: '"claims advocacy" and "an advocate in your corner" overpromise the agency\'s claims role (site review 2026-12 follow-up): say we help you report the claim and follow up with the carrier; a warning only in blog posts, the frozen blog pages and the topic research Hive writes into data/content-backlog.json',
    patterns: [
      /\bclaims? advocacy\b/gi,
      /\bagent advocacy\b/gi,
      /\badvocate in your corner\b/gi,
      // Review round 3: "advocate for you" and "is your advocate" only with the
      // agency (we, our team, an agent, an agency, a broker) as the subject and
      // no "you" in between, so "He is your advocate in court" or "a patient
      // advocate is your advocate at the hospital" passes.
      /\b(?:we|our (?:team|agents?|agency|office)|agents?|agenc(?:y|ies)|brokers?)\b(?:(?!\byou\b)[^.!?]){0,30}?\b(?:advocates? (?:for you|on your behalf)|(?:act|acts|serve|serves) as your advocate|(?:be|is|are) your advocate)\b/gi,
    ],
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel) || rel === 'data/content-backlog.json',
  },
  {
    id: 'superlative',
    why: 'superlatives and vague carrier counts have no named source or date (COPY-08, AEO-11, TRUST-05); name the carriers from data/carriers.json instead; a warning only in blog posts',
    patterns: [
      /\btop[- ]rated\b/gi,
      /\bbest[- ]in[- ]class\b/gi,
      /\bdozens of (?:carriers|companies|insurance companies|insurers)\b/gi,
      // Unsourced savings and ranking language (site review 2026-12, facts round 2):
      // "often yields significant savings", "one of the most affordable and impactful",
      // "among the highest of any trade".
      /\b(?:significant|substantial|big|huge|major) savings\b/gi,
      /\b(?:one of|among) the (?:most (?:affordable|impactful|cost-effective)|best values?)\b/gi,
      /\bamong the (?:highest|lowest|cheapest) (?:of|in) (?:any|all)\b/gi,
      /\b(?:highest|lowest|cheapest) of any (?:trade|industry|line|carrier)\b/gi,
      // Integration review round 1: unsourced rankings of a trade or a place
      // ("one of the highest-risk trades", "one of the fastest-growing
      // communities", "one of the most affluent"), "(high rates)" in a coverage
      // list, and "bring premiums down significantly".
      /\b(?:one|some) of the (?:(?:highest|lowest)[- ]risk|riskiest|most dangerous)\b/gi,
      /\b(?:one|some) of the fastest[- ](?:growing|population[- ]growth)\b/gi,
      /\b(?:one|some) of the most (?:affluent|diverse|dangerous)\b/gi,
      /\(high rates\)/gi,
      /\b(?:premiums?|rates?|costs?) down significantly\b/gi,
      // Integration review round 2: "one of the higher uninsured-driver rates in
      // the region", "Kentucky's elevated uninsured-driver rate", "one of the
      // highest-value purchases", "some of the highest accident rates".
      /\b(?:one|some) of the (?:higher|highest|lower|lowest)\b/gi,
      /\belevated\s+(?:[\w-]+\s+){0,2}rates?\b/gi,
      // Integration review round 3: the same rankings in another word order
      // ("the state's high rate of uninsured drivers", "Kentucky's above-average
      // rate of uninsured drivers", "the fastest-growing community in the
      // county", "one of Indiana's fastest-growing cities").
      /\b(?:high|higher|above[- ]average|higher[- ]than[- ]average|elevated|significant)\s+(?:rates?|share|percentage|numbers?)\s+of\s+uninsured\b/gi,
      /\b(?:high|higher|above[- ]average|higher[- ]than[- ]average)\s+uninsured[- ](?:drivers?|motorists?)\s+rates?\b/gi,
      /\b(?:[Tt]he|[A-Z][a-z]+(?:'s|’s))\s+fastest[- ]growing\b/g,
      // Follow-up round: "remains the number-one cause of motorcycle accidents",
      // "the number one target for cyberattacks".
      // Review round 2: "number 1" and "#1" too.
      /(?:\bnumber[- ](?:one|1)|#1)\s+(?:cause|reason|target)s?\b/gi,
    ],
    // internal-links.json notes quote a post's retracted wording to explain a held link.
    skipFile: (rel) => rel === 'data/internal-links.json',
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel),
  },
  {
    id: 'savings-figure',
    why: 'savings and discount percentages have no source, date or scope (COPY-08, AEO-11, TRUST-10): say the amount varies by carrier and offer to quote it both ways; a warning only in blog posts',
    patterns: [
      /\b(?:save|saves|saving|savings of)\s+(?:you\s+)?(?:up to\s+|about\s+|roughly\s+|around\s+)?\d+(?:\s*(?:–|-|to)\s*\d+)?\s*(?:%|percent)/gi,
      /\bdiscounts?\s+(?:of\s+|typically range from\s+|range from\s+|ranging from\s+)(?:up to\s+)?\d+(?:\s*(?:–|-|to)\s*\d+)?\s*(?:%|percent)/gi,
      /\b\d+(?:\s*(?:–|-|to)\s*\d+)?\s*(?:%|percent)\s+(?:discount|price differences?|less than|cheaper|savings)\b/gi,
      // "cut their total premium by over 20 percent", "lowered your rate by $400":
      // any form of the verb, up to three words before the noun, a hedge before the figure.
      /\b(?:swing|cut|reduc|lower|drop|sav)\w*\s+(?:\w+\s+){0,3}(?:premium|rate|cost|bill)s?\s+by\s+(?:(?:over|up to|about|around|roughly|nearly|almost|more than)\s+)?\$?\d+/gi,
    ],
    skipFile: (rel) => rel === 'data/internal-links.json',
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel),
  },
  {
    id: 'rate-filing',
    why: 'premiums are not "filed with the state" for every placement (surplus lines are not), so the premium line says the carrier sets it, as the home FAQ does (integration review round 1); a failure in blog posts too',
    patterns: [/\bfiled with the state\b/gi],
  },
  {
    id: 'channel-parity',
    why: 'a premium is not the same through every channel for every carrier (some price their agency and direct business separately), so no page says it is "the same whether you buy" through us or direct, or answers "Does it cost more?" with a flat "No."; say the carrier sets the premium and we add no fee (integration review rounds 2 and 3); a failure in blog posts too',
    patterns: [
      /\bsame\b[^.!?<]{0,40}\bwhether you buy\b/gi,
      /\bwhether you buy\b[^.!?<]{0,80}\bsame (?:premium|price|rate)\b/gi,
      /\bSame carrier, same premium\b/gi,
      // Integration review round 3: a flat "No." under "Does it cost more ...?"
      // says the same thing (never more than any other channel). Matches the
      // question and its answer across HTML markup, FAQPage JSON-LD and the
      // knowledge-base JSON, where only tags, keys and punctuation sit between them.
      // Follow-up round: only when the question names the buying channel (an
      // agent, agency, broker, "independent", "direct" or "through us"), before
      // or after the cost verb, so an honest "Does an umbrella cost more than
      // higher auto limits? No." never fails a Hive publish. The channel and the
      // cost verb sit on one line, and a colon ends the channel-first span, so a
      // heading ("## Independent advice") or a lead-in ("Ask your agent:") above
      // an honest cost question does not count as the question naming a channel.
      // Review round 2: "with us", "use us" and "more expensive" too.
      // Review round 3: "direct" counts only as a buying phrase ("buy direct",
      // "direct from the carrier", "direct writer"), so "Does flood insurance cost
      // more if you live directly on the river? No." passes; "through you",
      // "from us" and "from you" name the agency as the channel too.
      new RegExp(String.raw`(?:${CHANNEL}[^.?!<"\n:]{0,80}?${COST_MORE}[^?<\n]{0,120}|${COST_MORE}[^?<\n]{0,120}?${CHANNEL}[^?<\n]{0,120})\?(?:\s|<[^>]*>|"[@\w]*"?|[{}:,#*])*No\.\s`, 'gi'),
    ],
  },
  {
    id: 'comparative-dig',
    why: 'digs at captive or single-carrier agents are unsupported comparative claims (COPY-08); say what we do instead; a warning only in blog posts',
    patterns: [
      // "a captive agent cannot offer <another company's program>" is the definition, not a dig.
      /\b(?:single-carrier|generalist) (?:agents?|agenc(?:y|ies))\b[^.]{0,40}?\bcannot\b/gi,
      /\bpolicies written by single-carrier agents\b/gi,
    ],
    softFile: (rel) => isBlogMarkdown(rel),
  },
  {
    id: 'commission-talk',
    why: 'the site does not explain how the agency is paid (no commission talk, site review 2026-12 follow-up): say "We add no fee for our help. The carrier sets the premium." as the knowledge base does; a warning only in blog posts, the frozen blog pages and the topic research Hive writes into data/content-backlog.json',
    patterns: [
      /\bthrough (?:agent |carrier )?commissions?\b/gi,
      /\bcompensated by (?:the )?(?:insurance )?(?:carriers?|companies|insurers?)\b/gi,
      /\b(?:we|agents?|independent agents?) (?:are|get) paid by (?:the )?(?:insurance )?(?:carriers?|companies|insurers?)\b/gi,
      /\bour compensation (?:is|comes)\b/gi,
      /\bcommissions? (?:are|is) built into\b/gi,
      /\bpays? (?:us |the agent |the agency )?(?:a )?(?:smaller|larger|bigger|higher|lower) commissions?\b/gi,
      // Review round 2: the agency (we, an agent, an agency, a broker) is the
      // subject, and no "you" sits between it and the verb, so copy about a
      // policyholder who is paid on commission ("If you are paid on commission,
      // a disability policy ...", "a salesperson who gets commissions") passes.
      /\b(?:we|agents?|agenc(?:y|ies)|brokers?)\b(?:(?!\byou\b)[^.!?]){0,30}?\b(?:earn|earns|earned|receive|receives|received|get|gets|got|make|makes|made|work|works|(?:(?:are|is|get|gets|were|was|be)\s+)?paid)\s+(?:on\s+|by\s+|a\s+|our\s+|their\s+)?commissions?\b/gi,
      /\bpays?\s+(?:us|our|(?:the\s+|an?\s+)?(?:agents?|agenc(?:y|ies)|brokers?))\b[^.]{0,20}\bcommissions?\b/gi,
    ],
    // Review round 3: Hive writes topic research into data/content-backlog.json
    // (it does not render), so a hard failure there could block Hive's own commit.
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel) || rel === 'data/content-backlog.json',
  },
  {
    id: 'contract-generalisation',
    why: 'an unsourced "Most project owners require $1M/$2M" or "Many professional licenses require E&O" generalisation reads as a rule (site review 2026-12 follow-up): state the Kentucky rule the repo sources (workers comp for employers with 1+ employees) and say we set limits to match what your contracts require; a failure in the hub, industry and commercial product data, a warning elsewhere (blog posts, other data) until that copy is cleaned up',
    patterns: [
      // Review round 2: a carrier's underwriting rule ("Most carriers require
      // $300,000 underlying auto limits before they write an umbrella") is not a
      // contract generalisation, so no word before "require" names an insurer.
      /\b(?:Most|Many)\s+(?:(?!(?:carriers?|insurers?|underwriters?|insurance)\b)[\w&/-]+\s+){0,4}?requires?\b[^.!?"]{0,80}?\$\s?\d/gi,
      /\b(?:Most|Many)\s+(?:professional\s+)?licen[cs]es\b[^.!?"]{0,60}?\brequire\b/gi,
      /\b(?:contracts?|project owners|GCs|general contractors|licen[cs]es)\s+(?:frequently|typically|usually|often|commonly)\s+require\b/gi,
      // Review round 3: "Most venues require proof of event insurance", "Nearly
      // every event venue ... requires a certificate", "(required by most
      // locations)": the venue contract decides, so say "your venue may ask".
      /\b(?:Most|Nearly every|Almost every|Virtually every)\s+(?:event\s+)?(?:venues?|locations|event spaces?)\b[^.!?"]{0,100}?\brequires?\b/gi,
      /\brequired by (?:most|nearly all|almost all) (?:event\s+)?(?:venues|locations|event spaces)\b/gi,
      // Stage 10 review r3: "Many client contracts (and vendor agreements) now
      // require E&O / cyber coverage": the contract in hand decides.
      /\b(?:Most|Many)\s+(?:[\w-]+\s+){0,3}?(?:contracts|agreements|leases)\b[^.!?"]{0,60}?\brequire\b/gi,
      /\brequired by (?:most|many|nearly all|almost all)\s+(?:[\w-]+\s+){0,2}(?:leases|contracts|agreements)\b/gi,
      // Polish review r2: a flat "general contractors won't let subs on site
      // without ... at least $1 million" states the contract's limit as a rule.
      /\b(?:landlords|general contractors|GCs|project owners)\b[^.!?"]{0,160}?\bat least \$\s?\d/gi,
    ],
    softFile: (rel) => !/^data\/(?:landing-pages|content-commercial|products)\.json$/.test(rel),
  },
  {
    id: 'same-premium',
    why: '"same premium" is true only for the same carrier\'s policy (COPY-08): scope it in the same sentence ("for the carriers we represent", "the same policy"); the channel claim is the channel-parity rule',
    patterns: [
      // Any case, unless the same sentence scopes it to the carrier or the policy.
      // "Two policies at the same price can differ" compares policies, not channels.
      /(?<!(?:same carrier|same policy|carriers we represent)[^.!?<]{0,200})(?<!\bat the )\bsame (?:premium|price)\b(?![^.!?<]{0,200}(?:same carrier|same policy|carriers we represent))/gi,
      /\balways the same (?:premium|price)\b/gi,
    ],
    softFile: (rel) => isBlogMarkdown(rel),
  },
  {
    id: 'stock-phrase',
    why: 'stock lines repeated across the site read as generated copy (VIS-03, COPY-11): say the specific thing instead; a warning only in blog posts',
    patterns: [
      /\bnot just\b/gi,
      /\bMore than (?:[a-z]+ ){0,2}[a-z]+\. We\b/g,
      /\bsomeone in your corner\b/gi,
      /\bNo pressure, no jargon\b/gi,
    ],
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel),
  },
  {
    id: 'place-name',
    why: 'one short form for the second priority market (COPY-18, AEO-13, DES-16): "Mt. Washington", with the official "Mount Washington" in the hub title, first sentence and schema; a warning only in blog posts',
    patterns: [/\bMt Washington\b/g],
    softFile: (rel) => isBlogMarkdown(rel) || isFrozenBlogPage(rel),
  },
]);

function isBlogMarkdown(rel) {
  return /^src\/blog\/[^/]+\.md$/.test(rel);
}

// The frozen hand-made blog pages (byte-pinned in scripts/lib/legacy-blog-pages.js):
// the COPY-08 rules warn there, like a markdown post, until their own clean-up.
function isFrozenBlogPage(rel) {
  return /^src\/pages\/blog\/[^/]+\.html$/.test(rel);
}

/**
 * Findings for one text. rel is the repository-relative path (forward
 * slashes); it decides per-rule exclusions and soft (warning-only) rules.
 * @returns {{rule: string, severity: 'hard'|'soft', file: string, line: number, match: string}[]}
 */
function scanText(text, rel = '') {
  const findings = [];
  const src = String(text);
  for (const rule of RULES) {
    if (rule.skipFile && rule.skipFile(rel)) continue;
    const severity = rule.softFile && rule.softFile(rel) ? 'soft' : 'hard';
    for (const re of rule.patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(src)) !== null) {
        const line = src.slice(0, m.index).split('\n').length;
        findings.push({ rule: rule.id, severity, file: rel, line, match: m[0] });
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  }
  return findings;
}

/** The repository files the source-mode scan reads (spec section 3.5, item 1). */
function sourceFiles(root) {
  const out = [];
  const add = (rel) => { if (fs.existsSync(path.join(root, rel))) out.push(rel); };
  const walk = (relDir, keep) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel, keep);
      else if (keep(rel)) out.push(rel);
    }
  };
  walk('src/pages', (rel) => /\.html$/.test(rel));
  add('src/intake.html');
  add('src/portal.html');
  add('src/partner.html');
  walk('data', (rel) => /^data\/[^/]+\.json$/.test(rel) && rel !== 'data/content-calendar.json');
  walk('scripts/builders', (rel) => /\.js$/.test(rel));
  add('scripts/shared-templates.js');
  add('scripts/generate-blog.js');
  // Review round 3: the 404 suggestions print their titles as link text.
  add('scripts/generate-404-data.js');
  walk('src/blog', (rel) => isBlogMarkdown(rel));
  return out.sort();
}

/** Every finding over the source-mode files under root. */
function scanSources(root) {
  const findings = [];
  for (const rel of sourceFiles(root)) {
    findings.push(...scanText(fs.readFileSync(path.join(root, rel), 'utf8'), rel));
  }
  return findings;
}

module.exports = { RULES, scanText, scanSources, sourceFiles };
