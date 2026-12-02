import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { start } from '../src/server.mjs';

const cfg = (x = {}) => ({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 30, maxRetries: 2, retryBackoffSeconds: 0.05, ...x });
const until = async f => { for (let i = 0; i < 150; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('timeout'); };
// Scripted extension: onRun(msg, ws) decides what to send back.
const ext = (bridge, token, onRun) => new Promise(res => {
  const ws = new WebSocket(`ws://127.0.0.1:${bridge.port}/?token=${token}`);
  ws.on('message', b => { const m = JSON.parse(b); if (m.type === 'run') onRun(m, ws); });
  ws.on('open', () => res(ws));
});
const reply = (ws, m, o) => ws.send(JSON.stringify({ jobId: m.jobId, ...o }));

test('concurrency cap: never more than maxConcurrentJobs running', async () => {
  const { store, bridge, token } = start(cfg({ maxConcurrentJobs: 2 })); await bridge.ready;
  let live = 0, peak = 0;
  const ws = await ext(bridge, token, (m, w) => { live++; peak = Math.max(peak, live); setTimeout(() => { live--; reply(w, m, { type: 'done', result: 'ok' }); }, 80); });
  const ids = [1, 2, 3, 4, 5].map(i => store.create({ prompt: 'p' + i }).id);
  await until(() => ids.every(id => store.get(id).state === 'done'));
  assert.equal(peak, 2);
  ws.close(); bridge.close();
});

test('pacing: job starts are spaced by minSecondsBetweenJobs', async () => {
  const { store, bridge, token } = start(cfg({ minSecondsBetweenJobs: 0.3 })); await bridge.ready;
  const starts = [];
  const ws = await ext(bridge, token, (m, w) => { starts.push(Date.now()); reply(w, m, { type: 'done', result: 'ok' }); });
  [1, 2, 3].forEach(i => store.create({ prompt: 'p' + i }));
  await until(() => starts.length === 3);
  assert.ok(starts[1] - starts[0] >= 280 && starts[2] - starts[1] >= 280, `gaps ${starts[1] - starts[0]}, ${starts[2] - starts[1]}`);
  ws.close(); bridge.close();
});

test('transient error is retried with backoff and then succeeds', async () => {
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  let calls = 0;
  const ws = await ext(bridge, token, (m, w) => { calls++; reply(w, m, calls < 3 ? { type: 'error', error: 'tab busy' } : { type: 'done', result: 'ok' }); });
  const job = store.create({ prompt: 'x' });
  await until(() => store.get(job.id).state === 'done');
  assert.equal(calls, 3);
  ws.close(); bridge.close();
});

test('transient error gives up after maxRetries', async () => {
  const { store, bridge, token } = start(cfg({ maxRetries: 1 })); await bridge.ready;
  let calls = 0;
  const ws = await ext(bridge, token, (m, w) => { calls++; reply(w, m, { type: 'error', error: 'tab busy' }); });
  const job = store.create({ prompt: 'x' });
  await until(() => store.get(job.id).state === 'error');
  assert.equal(calls, 2);
  ws.close(); bridge.close();
});

test('a rate limit pauses dispatch: no retry, queued jobs wait, resume releases them', async () => {
  const { store, bridge, token } = start(cfg({ maxConcurrentJobs: 1 })); await bridge.ready;
  const seen = [];
  const ws = await ext(bridge, token, (m, w) => { seen.push(m.prompt); reply(w, m, seen.length === 1 ? { type: 'error', error: 'rate_limit' } : { type: 'done', result: 'ok' }); });
  const a = store.create({ prompt: 'a' }), b = store.create({ prompt: 'b' });
  await until(() => store.get(a.id).state === 'error');
  assert.equal(store.get(a.id).error, 'rate_limit');
  assert.equal(bridge.paused.reason, 'rate_limit');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(store.get(b.id).state, 'queued', 'queued job must not be sent while paused');
  assert.deepEqual(seen, ['a'], 'rate-limited job is never retried');
  bridge.resume();
  await until(() => store.get(b.id).state === 'done');
  ws.close(); bridge.close();
});

test('a challenge pauses dispatch the same way', async () => {
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  const ws = await ext(bridge, token, (m, w) => reply(w, m, { type: 'error', error: 'challenge' }));
  const a = store.create({ prompt: 'a' });
  await until(() => !!bridge.paused);
  assert.equal(bridge.paused.reason, 'challenge');
  assert.equal(store.get(a.id).state, 'error');
  ws.close(); bridge.close();
});
