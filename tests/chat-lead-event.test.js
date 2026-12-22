/**
 * The chat widget's lead event (lead-measurement 3.3.8, D2).
 *
 * SAGE's final stream event for a connect_agent hand-off carries submissionId
 * only when it stored a lead (a held request has none). The widget pushes
 * lead_submit_success form_type 'chat' once, then; a restored card (a page load)
 * pushes nothing; a preview build's messages carry test_mode.
 *
 *   node --test tests/          (npm test)
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const APP = ['src/js/business-hours.js', 'src/js/attribution.js', 'src/js/app.js'].map(read).join('\n;\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IN_HOURS = '2026-10-06T16:00:00Z';
const UUID = '0b6e1c34-7d52-4a98-b3f0-5c8a9e2d1f77';

async function loadApp({ final, url = 'https://www.thewayagency.com/auto-insurance', storage = {}, preview = false, pageLine } = {}) {
  const posts = [];
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><section class="hero"><h1 class="hero__title">t</h1></section></body></html>', {
    url, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      if (preview) w.TWA_ENV = 'preview';
      if (pageLine) w.TWA_PAGE_CTX = { page_type: 'product', page_line: pageLine, page_market: 'none' };
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      w.TextDecoder = TextDecoder;
      w.fetch = (u, opts = {}) => {
        if (String(u).includes('/api/chat/message')) {
          const body = JSON.parse(opts.body);
          posts.push(body);
          const fin = { sessionId: body.sessionId || 'tst-session', ...final(body), done: true };
          const sse = new TextEncoder().encode(`data: {"text":"Thanks!"}\n\ndata: ${JSON.stringify(fin)}\n\n`);
          let sent = false;
          return Promise.resolve({ ok: true, status: 200, body: { getReader: () => ({ read: () => Promise.resolve(sent ? { done: true } : ((sent = true), { done: false, value: sse })) }) } });
        }
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(String(u).includes('/api/status') ? { chatEnabled: true } : {}) });
      };
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.scrollTo = () => {};
      const D = w.Date;
      w.Date = class extends D {
        constructor(...a) { super(...(a.length ? a : [IN_HOURS])); }
        static now() { return new D(IN_HOURS).getTime(); }
      };
    },
  });
  const w = dom.window;
  w.eval(APP);
  await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r())));
  for (let i = 0; i < 50 && !w.document.querySelector('.twa-cb-bubble'); i++) await sleep(10);
  assert.ok(w.document.querySelector('.twa-cb-bubble'), 'chat bubble did not render');
  w.document.querySelector('.twa-cb-bubble').click();
  return { w, posts };
}
async function say(w, posts, text) {
  const before = posts.length;
  w.document.querySelector('.twa-cb-panel input').value = text;
  w.document.querySelector('.twa-cb-input button').click();
  for (let i = 0; i < 200 && posts.length === before; i++) await sleep(10);
  assert.equal(posts.length, before + 1, 'the message was not sent');
  await sleep(40);
}
const ev = (w, name) => Array.from(w.dataLayer || []).filter((e) => e && e.event === name).map((e) => JSON.parse(JSON.stringify(e)));
const connect = (extra = {}) => () => ({ action: 'connect_agent', data: { agent: 'audrey-lillpop' }, reference: 'AB123', ...extra });

describe('chat lead event', () => {
  test('a stored lead (connect_agent with a submissionId): one lead_submit_success form_type chat, line from the page', async () => {
    const { w, posts } = await loadApp({ final: connect({ submissionId: UUID }) });
    try {
      await say(w, posts, 'I need a quote');
      const e = ev(w, 'lead_submit_success');
      assert.equal(e.length, 1);
      assert.deepEqual(e[0], { event: 'lead_submit_success', lead_id: UUID, form_type: 'chat', line_of_business: 'personal', products: '', market: 'none' });
      assert.equal(ev(w, 'chatbot_lead_submitted').length, 1, 'the existing engagement event is unchanged');
    } finally { w.close(); }
  });

  test('the line: from the URL first, else the page context, else unknown (general is not a line)', async () => {
    const at = (p) => 'https://www.thewayagency.com' + p;
    for (const [url, pageLine, want] of [
      [at('/personal/umbrella'), 'personal', 'personal'],
      [at('/industries/trucking'), 'commercial', 'commercial'],
      [at('/blog/medicare-guide'), 'health', 'health'],
      [at('/auto-insurance'), 'commercial', 'personal'],
      [at('/insurance/owensboro-ky'), 'general', 'unknown'],
      [at('/insurance/owensboro-ky'), undefined, 'unknown'],
    ]) {
      const { w, posts } = await loadApp({ final: connect({ submissionId: UUID }), url, pageLine });
      try {
        await say(w, posts, 'I need a quote');
        assert.deepEqual(ev(w, 'lead_submit_success').map((e) => e.line_of_business), [want], `${url} ${pageLine}`);
      } finally { w.close(); }
    }
  });

  test('a second reply for the same lead does not push again', async () => {
    const { w, posts } = await loadApp({ final: connect({ submissionId: UUID }) });
    try {
      await say(w, posts, 'I need a quote');
      await say(w, posts, 'thanks');
      assert.equal(ev(w, 'lead_submit_success').length, 1);
    } finally { w.close(); }
  });

  test('a held request has no submissionId: no lead event (the confirmation card still shows)', async () => {
    const { w, posts } = await loadApp({ final: connect({ reference: undefined }) });
    try {
      await say(w, posts, 'I need a quote');
      assert.equal(ev(w, 'lead_submit_success').length, 0);
      assert.equal(ev(w, 'chatbot_request_received').length, 1);
    } finally { w.close(); }
  });

  test('a reply with no hand-off pushes nothing', async () => {
    const { w, posts } = await loadApp({ final: () => ({}) });
    try {
      await say(w, posts, 'hello');
      assert.equal(ev(w, 'lead_submit_success').length, 0);
    } finally { w.close(); }
  });

  test('restoring saved messages (a page load) pushes nothing new', async () => {
    const saved = JSON.stringify([
      { role: 'user', text: 'I need a quote' },
      { role: 'bot', text: 'Thanks!', action: { agent: 'audrey-lillpop', reference: 'AB123' } },
    ]);
    const { w } = await loadApp({ final: () => ({}), storage: { twa_chat_sid: 'tst-known', twa_chat_messages: saved } });
    try {
      await sleep(60);
      assert.equal(ev(w, 'lead_submit_success').length, 0);
      assert.equal(ev(w, 'chatbot_lead_submitted').length, 0);
    } finally { w.close(); }
  });

  test('the event holds ids and enums only', async () => {
    const { w, posts } = await loadApp({ final: connect({ submissionId: UUID }) });
    try {
      await say(w, posts, 'Please have someone reach out about my auto policy');
      const flat = JSON.stringify(ev(w, 'lead_submit_success'));
      assert.equal(ev(w, 'lead_submit_success').length, 1);
      assert.doesNotMatch(flat, /reach|policy|@|\d{3}-/);
    } finally { w.close(); }
  });

  test('a preview build sends test_mode on every chat message; production sends none', async () => {
    const p = await loadApp({ final: () => ({}), preview: true });
    const q = await loadApp({ final: () => ({}) });
    try {
      await say(p.w, p.posts, 'hello');
      await say(q.w, q.posts, 'hello');
      assert.equal(p.posts[0].test_mode, true);
      assert.ok(!('test_mode' in q.posts[0]));
    } finally { p.w.close(); q.w.close(); }
  });
});
