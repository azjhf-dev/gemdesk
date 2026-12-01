import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const here = dirname(fileURLToPath(import.meta.url));
const fixtureHtml = readFileSync(join(here, 'fixtures', 'gemini-app.html'), 'utf8');
const selectors = JSON.parse(readFileSync(join(here, '..', 'extension', 'selectors.json'), 'utf8'));
const contentJs = readFileSync(join(here, '..', 'extension', 'content.js'), 'utf8');

// Load the fixture into jsdom and eval content.js inside it, the same way the
// extension injects it into the real page. Returns { window, document, Gemdesk }.
async function loadPage(html = fixtureHtml) {
  const dom = new JSDOM(html, { url: 'https://gemini.google.com/app', runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.__GEMDESK_SELECTORS__ = selectors;
  dom.window.eval(contentJs);
  return { window: dom.window, document: dom.window.document, Gemdesk: dom.window.Gemdesk };
}

test('every selector group matches the fixture (except challenge markers, which must not)', () => {
  return loadPage().then(({ document: doc, Gemdesk }) => {
    for (const key of ['composer', 'sendButton', 'stopButton', 'responseTurns']) {
      assert.ok(Gemdesk.qs(doc, selectors[key]) || Gemdesk.qsa(doc, selectors[key]).length, `selectors.${key} matches nothing in the fixture`);
    }
    assert.equal(Gemdesk.qs(doc, selectors.challenge), null, 'healthy fixture must not look like a challenge page');
  });
});

test('submitPrompt fills the composer and clicks send', async () => {
  const { document: doc, Gemdesk } = await loadPage();
  let sent = false;
  Gemdesk.qs(doc, selectors.sendButton).addEventListener('click', () => { sent = true; });
  const err = Gemdesk.submitPrompt(doc, selectors, 'summarize this repo');
  assert.equal(err, null);
  assert.equal(sent, true);
  assert.match(Gemdesk.qs(doc, selectors.composer).textContent, /summarize this repo/);
});

test('waitForResponse resolves after streaming ends and the text goes quiet', async () => {
  const { window, document: doc, Gemdesk } = await loadPage();
  const stop = Gemdesk.qs(doc, selectors.stopButton);
  const history = doc.querySelector('.chat-history');
  const progress = [];
  // Simulate the app: send shows the stop button, then chunks stream in,
  // then the stop button hides when the answer is complete.
  Gemdesk.qs(doc, selectors.sendButton).addEventListener('click', () => {
    stop.style.display = '';
    const turn = window.document.createElement('model-response');
    const body = window.document.createElement('message-content');
    turn.appendChild(body);
    history.appendChild(turn);
    const chunks = ['{"outcome":"partial"', ',"summary":"half', ' done"}'];
    let i = 0;
    const drip = setInterval(() => {
      if (i < chunks.length) { body.textContent += chunks[i++]; return; }
      clearInterval(drip);
      stop.style.display = 'none'; // stream over
    }, 60);
  });
  const done = Gemdesk.runJob(doc, selectors, 'plan something', {
    quietMs: 200, timeoutMs: 8000, progressEveryMs: 30,
    onProgress: n => progress.push(n)
  });
  const result = await done;
  assert.equal(result.type, 'done');
  assert.match(result.result, /half done/);
  assert.ok(progress.length >= 1, 'progress notes were emitted');
});

test('a captcha in the page fails the job as a challenge, no retry', async () => {
  const { window, document: doc, Gemdesk } = await loadPage();
  const iframe = window.document.createElement('iframe');
  iframe.src = 'https://www.google.com/recaptcha/api2/anchor';
  doc.body.appendChild(iframe);
  const result = await Gemdesk.runJob(doc, selectors, 'anything', { quietMs: 100, timeoutMs: 3000 });
  assert.equal(result.type, 'error');
  assert.equal(result.error, 'challenge');
});

test('rate-limit text in the page fails the job as rate_limit', async () => {
  const { window, document: doc, Gemdesk } = await loadPage();
  const banner = window.document.createElement('div');
  banner.textContent = 'Unusual traffic from your computer network';
  doc.body.appendChild(banner);
  const result = await Gemdesk.runJob(doc, selectors, 'anything', { quietMs: 100, timeoutMs: 3000 });
  assert.equal(result.type, 'error');
  assert.equal(result.error, 'rate_limit');
});

test('waitForResponse times out when no answer ever appears', async () => {
  const { document: doc, Gemdesk } = await loadPage();
  Gemdesk.submitPrompt(doc, selectors, 'hello?');
  await assert.rejects(
    Gemdesk.waitForResponse(doc, selectors, { quietMs: 150, timeoutMs: 900 }),
    e => e.error === 'timeout'
  );
});

test('abort clicks the in-page stop button', async () => {
  const { document: doc, Gemdesk } = await loadPage();
  const stop = Gemdesk.qs(doc, selectors.stopButton);
  stop.style.display = '';
  let stopped = false;
  stop.addEventListener('click', () => { stopped = true; });
  const controller = new AbortController();
  const job = Gemdesk.runJob(doc, selectors, 'long task', { quietMs: 100, timeoutMs: 5000, signal: controller.signal });
  controller.abort();
  assert.equal(stopped, true);
  await job; // settles as timeout/error later; the assertion above is what matters
}, { timeout: 10000 });
