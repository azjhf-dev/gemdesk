// Day 1 skeleton: connect to the local bridge and relay jobs to the content script.
// The content script does the page work (see content.js, still a stub).
let ws;
async function connect() {
  const { token, port = 8765 } = await chrome.storage.local.get(['token', 'port']);
  if (!token) return setTimeout(connect, 5000);
  ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`);
  ws.onmessage = async ev => {
    const m = JSON.parse(ev.data);
    if (m.type !== 'run') return;
    const [tab] = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
    if (!tab) return ws.send(JSON.stringify({ type: 'error', jobId: m.jobId, error: 'no Gemini tab open' }));
    chrome.tabs.sendMessage(tab.id, m, reply => {
      ws.send(JSON.stringify(reply || { type: 'error', jobId: m.jobId, error: 'content script did not answer' }));
    });
  };
  ws.onclose = () => setTimeout(connect, 3000);
}
connect();
