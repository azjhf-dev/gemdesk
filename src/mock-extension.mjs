import WebSocket from 'ws';
// Stand-in for the browser extension. Lets the whole pipeline be tested with
// no Google account and no browser.
export function mockExtension({ port, token, delayMs = 20, reply = p => `MOCK RESULT for: ${p}` }) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/?token=${token}`);
  ws.on('message', buf => {
    const m = JSON.parse(buf.toString());
    if (m.type !== 'run') return;
    ws.send(JSON.stringify({ type: 'progress', jobId: m.jobId, text: 'started' }));
    setTimeout(() => ws.send(JSON.stringify({ type: 'done', jobId: m.jobId, result: reply(m.prompt) })), delayMs);
  });
  return new Promise(res => ws.on('open', () => res(ws)));
}
