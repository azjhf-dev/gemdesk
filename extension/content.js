// gemdesk content script (day 3): runs on gemini.google.com, executes one job
// at a time in the open tab. All selectors live in selectors.json.
//
// The core functions are UI-framework-free and attached to globalThis.Gemdesk
// so the Node test suite can drive them against a saved HTML fixture. The
// chrome.runtime wiring at the bottom only runs inside a real extension.
'use strict';

const Gemdesk = (() => {
  const DEFAULTS = { quietMs: 2500, timeoutMs: 30 * 60 * 1000, progressEveryMs: 5000 };

  function qs(root, selectorList) {
    for (const sel of selectorList) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch { /* a stale selector must not kill the job */ }
    }
    return null;
  }

  function qsa(root, selectorList) {
    for (const sel of selectorList) {
      try {
        const els = [...root.querySelectorAll(sel)];
        if (els.length) return els;
      } catch { /* keep trying the next selector */ }
    }
    return [];
  }

  // Set a contenteditable composer's text the way a paste would, so the app's
  // input listeners notice.
  function setComposerText(el, text) {
    el.focus();
    el.textContent = text;
    const win = el.ownerDocument.defaultView;
    const Ctor = win.InputEvent || win.Event;
    el.dispatchEvent(new Ctor('input', { bubbles: true, inputType: 'insertText', data: text }));
  }

  // innerText reflects what is visible; fall back to textContent where it is
  // not implemented (and for elements detached from layout).
  function textOf(el) {
    if (!el) return '';
    const t = el.innerText;
    return (t == null || t === '' ? el.textContent : t) || '';
  }

  function pageText(doc) { return textOf(doc.body).toLowerCase(); }

  function detectBlock(doc, selectors) {
    if (qs(doc, selectors.challenge)) return 'challenge';
    const text = pageText(doc);
    if ((selectors.rateLimitText || []).some(t => text.includes(t))) return 'rate_limit';
    return null;
  }

  // Submit a prompt. Returns null on success or an error string.
  function submitPrompt(doc, selectors, text) {
    const blocked = detectBlock(doc, selectors);
    if (blocked) return blocked;
    const composer = qs(doc, selectors.composer);
    if (!composer) return 'composer_not_found';
    setComposerText(composer, text);
    const send = qs(doc, selectors.sendButton);
    if (!send) return 'send_button_not_found';
    send.click();
    return null;
  }

  function latestReplyText(doc, selectors) {
    const turns = qsa(doc, selectors.responseTurns);
    if (!turns.length) return '';
    return textOf(turns[turns.length - 1]).trim();
  }
  // (used by callers that know the page only holds one turn, e.g. after a
  // fresh navigation; waitForResponse tracks new turns itself)

  // Presence in the DOM is not enough: Gemini keeps its stop button around
  // hidden. Count only elements that are actually shown.
  function visible(el) {
    if (!el) return false;
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    const win = el.ownerDocument.defaultView;
    const style = win.getComputedStyle ? win.getComputedStyle(el) : null;
    return !style || (style.display !== 'none' && style.visibility !== 'hidden');
  }

  function isStreaming(doc, selectors) {
    return [qs(doc, selectors.stopButton), qs(doc, selectors.streamingIndicator)].some(visible);
  }

  // Resolve with the final reply text once the answer has stopped changing for
  // quietMs and no streaming indicator remains. Rejects with {error} on
  // timeout, challenge or rate limit. Emits onProgress(note) at most every
  // progressEveryMs.
  function waitForResponse(doc, selectors, opts = {}) {
    const { quietMs, timeoutMs, progressEveryMs } = { ...DEFAULTS, ...opts };
    const onProgress = opts.onProgress || (() => {});
    return new Promise((resolve, reject) => {
      const start = Date.now();
      // Only turns that appear after this call count as the answer; the page
      // usually still shows the previous conversation. runJob snapshots the
      // baseline before submitting so a fast first render still counts.
      const baseline = opts.baseline || new Set(qsa(doc, selectors.responseTurns));
      let lastText = '', lastChange = Date.now(), lastProgress = 0, settled = false;
      const finish = (fn, val) => { if (!settled) { settled = true; observer.disconnect(); clearInterval(timer); fn(val); } };
      const tick = () => {
        const blocked = detectBlock(doc, selectors);
        if (blocked) return finish(reject, { error: blocked });
        if (Date.now() - start > timeoutMs) return finish(reject, { error: 'timeout' });
        const fresh = qsa(doc, selectors.responseTurns).filter(t => !baseline.has(t));
        const text = fresh.length ? textOf(fresh[fresh.length - 1]).trim() : '';
        if (text !== lastText) { lastText = text; lastChange = Date.now(); }
        if (Date.now() - lastProgress > progressEveryMs && text) {
          lastProgress = Date.now();
          onProgress(`streaming, ${text.length} chars so far`);
        }
        // Done when an answer exists, nothing is streaming, and the text has
        // been quiet for quietMs.
        if (text && !isStreaming(doc, selectors) && Date.now() - lastChange >= quietMs) {
          finish(resolve, { text });
        }
      };
      const observer = new MutationObserver(tick);
      observer.observe(doc.body || doc.documentElement, { childList: true, subtree: true, characterData: true });
      const timer = setInterval(tick, 250);
      tick();
    });
  }

  // One full job: submit, wait, return the reply. Aborts early via opts.signal
  // (clicks the in-page stop button when there is one).
  async function runJob(doc, selectors, prompt, opts = {}) {
    const baseline = new Set(qsa(doc, selectors.responseTurns));
    const err = submitPrompt(doc, selectors, prompt);
    if (err) return { type: 'error', error: err };
    opts = { ...opts, baseline };
    if (opts.signal) {
      opts.signal.addEventListener('abort', () => {
        const stop = qs(doc, selectors.stopButton);
        if (stop) stop.click();
      }, { once: true });
    }
    try {
      const { text } = await waitForResponse(doc, selectors, opts);
      return { type: 'done', result: text };
    } catch (e) {
      return { type: 'error', error: e.error || String(e) };
    }
  }

  async function loadSelectors(getUrl) {
    if (getUrl) {
      const res = await fetch(getUrl('selectors.json'));
      return res.json();
    }
    // Test path: selectors supplied directly by the harness.
    return globalThis.__GEMDESK_SELECTORS__;
  }

  return { qs, qsa, setComposerText, submitPrompt, latestReplyText, isStreaming, visible, waitForResponse, runJob, loadSelectors, detectBlock, DEFAULTS };
})();

globalThis.Gemdesk = Gemdesk;

// Extension wiring: relay bridge jobs from background.js into the page.
// One job at a time per tab; progress and cancel are passed back through
// chrome.runtime messages so background can forward them to the bridge.
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  const state = { running: false, abort: null };
  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m.type === 'cancel' && state.abort) {
      state.abort.abort();
      reply({ type: 'cancelled', jobId: m.jobId });
      return false;
    }
    if (m.type !== 'run') return false;
    if (state.running) { reply({ type: 'error', jobId: m.jobId, error: 'tab busy' }); return false; }
    state.running = true;
    state.abort = new AbortController();
    (async () => {
      const selectors = await Gemdesk.loadSelectors(chrome.runtime.getURL.bind(chrome.runtime));
      const result = await Gemdesk.runJob(document, selectors, m.prompt, {
        signal: state.abort,
        timeoutMs: (m.timeoutSeconds || 1800) * 1000,
        onProgress: note => chrome.runtime.sendMessage({ type: 'progress', jobId: m.jobId, text: note })
      });
      state.running = false;
      reply({ ...result, jobId: m.jobId });
    })();
    return true; // async reply
  });
}
