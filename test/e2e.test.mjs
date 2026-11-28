import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../src/server.mjs';
import { mockExtension } from '../src/mock-extension.mjs';

const cfg = () => ({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 30 });
const until = async f => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('timeout'); };

test('job runs end to end through the bridge', async () => {
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  const ws = await mockExtension({ port: bridge.port, token });
  const job = store.create({ prompt: 'review this diff', role: 'reviewer' });
  await until(() => store.get(job.id).state === 'done');
  assert.match(store.get(job.id).result, /review this diff/);
  ws.close(); bridge.close();
});

test('bad token is rejected', async () => {
  const { bridge } = start(cfg()); await bridge.ready;
  const { default: WebSocket } = await import('ws');
  const ws = new WebSocket(`ws://127.0.0.1:${bridge.port}/?token=nope`);
  const code = await new Promise(r => ws.on('close', c => r(c)));
  assert.equal(code, 4401);
  bridge.close();
});

test('queued job waits until extension connects', async () => {
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  const job = store.create({ prompt: 'x' });
  assert.equal(store.get(job.id).state, 'queued');
  const ws = await mockExtension({ port: bridge.port, token });
  await until(() => store.get(job.id).state === 'done');
  ws.close(); bridge.close();
});
