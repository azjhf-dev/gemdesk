// STUB (day 1). Day 3 fills this in: find the prompt box, submit, wait for the
// answer to finish streaming, read it back. Selectors will live in selectors.json
// so a Gemini UI change is a one-file fix.
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.type === 'run') reply({ type: 'error', jobId: m.jobId, error: 'content script not implemented yet' });
});
