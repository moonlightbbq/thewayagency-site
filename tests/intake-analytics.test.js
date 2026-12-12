/**
 * The intake funnel actually dispatches its events.
 *
 * Every intake_* event on this page runs through trackIntake(), which opens with
 * `if (!window.gtag) return;`. GTM is injected into /intake/ at build time and
 * creates window.dataLayer — but it never creates window.gtag. That helper lives
 * in src/js/app.js, which this page deliberately does not load. So for as long as
 * nobody defined it here, the whole funnel — starts, step views, field friction,
 * validation errors, abandonment, completions — fired into nothing in production,
 * silently, while looking fully instrumented in the source.
 *
 * These drive the REAL page rather than re-implementing the dispatcher, for the
 * same reason intake-gate.test.js does: the last version of this bug was invisible
 * precisely because nothing exercised the path a browser takes.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'src', 'intake.html'), 'utf8');

const RULES = {
  serviceStates: ['KY', 'IN', 'TN'],
  productLines: { auto: 'personal', homeowners: 'personal', bop: 'commercial' },
  stateNames: { KY: 'Kentucky', IN: 'Indiana', TN: 'Tennessee' },
  declineTemplate: "We aren't licensed in {{STATE}}.",
  stateToken: '{{STATE}}',
};

async function loadPage() {
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously',
    url: 'https://thewayagency.com/intake/',
    beforeParse(w) {
      w.fetch = (input) => String(input).includes('/api/intake/rules')
        ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(RULES) })
        : Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'scrollIntoView', { value: () => {} });
    },
  });
  const w = dom.window;
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 5));
    if (w.serviceStateNames()) break;
  }
  return w;
}

// trackIntake() pushes plain {event, event_category: 'intake', ...params} objects (lead-measurement 3.3.9).
const intakeEvents = (w) => (w.dataLayer || []).filter((e) => e && !Array.isArray(e) && e.event_category === 'intake');
const eventsIn = (w) => intakeEvents(w).map((e) => e.event);

describe('the intake funnel reaches the dataLayer', () => {
  let w;
  before(async () => { w = await loadPage(); });

  test('the dataLayer exists without app.js or GTM being loaded', () => {
    assert.ok(Array.isArray(w.dataLayer), 'GTM would create this, but the page must not depend on load order');
  });

  // CONV-02 (lead-measurement 3.3.9): trackIntake() used to call gtag('event', ...), which
  // pushes an `arguments` object that GTM's Custom Event triggers never see and the
  // live stream never received. It pushes plain {event: ...} objects now.
  test('events are plain {event} objects, not gtag argument lists', () => {
    const entries = intakeEvents(w);
    assert.ok(entries.length > 0);
    for (const e of entries) {
      assert.equal(Array.isArray(e), false);
      assert.equal(Object.prototype.toString.call(e), '[object Object]');
    }
    assert.ok(!(w.dataLayer || []).some((e) => e && e[0] === 'event'), 'a gtag() argument list reached the dataLayer');
  });

  test('no virtual page_view per step', () => {
    w.showStep(2);
    assert.ok(!(w.dataLayer || []).some((e) => e && (e.event === 'page_view' || e[1] === 'page_view')));
  });

  test('intake_start carries no landing URL and no name=, email= or phone= text, only the referrer host', () => {
    const start = intakeEvents(w).find((e) => e.event === 'intake_start');
    assert.ok(start);
    assert.ok(!('landing_url' in start));
    assert.ok(!('referrer' in start));
    assert.equal(start.referrer_host, 'direct');
    assert.doesNotMatch(JSON.stringify(start), /name=|email=|phone=/);
  });

  test('every intake event names step_number, step_name and error_message, so GTM never reuses a stale one', () => {
    w.trackValidationError(1, 'missing_email');
    const last = intakeEvents(w).pop();
    assert.equal(last.event, 'intake_validation_error');
    for (const k of ['step_number', 'step_name', 'error_message']) assert.ok(k in last, k);
    assert.equal(last.step_number, 1);
    assert.equal(last.error_message, 'missing_email');
  });

  test('intake_start fires on page load', () => {
    assert.ok(eventsIn(w).includes('intake_start'),
      'the denominator of every conversion-rate comparison');
  });

  test('advancing a step reports the step view and the completion', () => {
    w.showStep(2);
    const seen = eventsIn(w);
    assert.ok(seen.includes('intake_step_view'), 'step views are how we see where people stop');
    assert.ok(seen.includes('intake_step_complete'));
  });

  test('a validation failure is reported, not just shown', () => {
    const before = eventsIn(w).length;
    w.trackValidationError(1, 'missing_email');
    const seen = eventsIn(w);
    assert.equal(seen.length, before + 1);
    assert.equal(seen[seen.length - 1], 'intake_validation_error');
  });

  test('abandonment is reported', () => {
    w.trackAbandonment();
    assert.ok(eventsIn(w).includes('intake_abandoned'),
      'without this, 47% of sessions leave no trace in analytics');
    // GTM's funnel tag reads step_number and step_name on every intake event.
    const e = intakeEvents(w).find((x) => x.event === 'intake_abandoned');
    assert.equal(e.step_number, 2);
    assert.equal(e.step_name, 'products');
    assert.equal(e.abandoned_at_step, 2);
    assert.equal(e.abandoned_at_name, 'products');
  });
});
