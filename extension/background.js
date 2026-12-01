// Background service worker: connects to the local gemdesk bridge and relays
// jobs to the content script in the Gemini tab. Also forwards progress notes
// and cancel requests in both directions.
let ws;
let currentTabId = null;

async function geminiTab() {
  const [tab] = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
  return tab;
}

async function connect() {
  const { token, port = 8765 } = await chrome.storage.local.get(['token', 'port']);
  if (!token) return setTimeout(connect, 5000);
  ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`);
  ws.onmessage = async ev => {
    const m = JSON.parse(ev.data);
    if (m.type === 'run') {
      const tab = await geminiTab();
      if (!tab) return send({ type: 'error', jobId: m.jobId, error: 'no Gemini tab open' });
      currentTabId = tab.id;
      chrome.tabs.sendMessage(tab.id, m, reply => {
        send(reply || { type: 'error', jobId: m.jobId, error: 'content script did not answer' });
      });
    }
    if (m.type === 'cancel' && currentTabId) {
      chrome.tabs.sendMessage(currentTabId, m, () => void chrome.runtime.lastError);
    }
  };
  ws.onclose = () => setTimeout(connect, 3000);
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

// Progress notes and one-off errors from the content script.
chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.tab && (m.type === 'progress' || m.type === 'error')) send(m);
});

connect();
