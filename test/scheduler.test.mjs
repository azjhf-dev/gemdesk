import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../src/server.mjs';
import { mockExtension } from '../src/mock-extension.mjs';
import { loadConfig, validateConfig } from '../src/config.mjs';

const cfg = extra => ({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 30, ...extra });
const until = async f => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise(r => setTimeout(r, 10)); } throw new Error('timeout'); };

test('scheduler stays off by default even with schedules configured', async () => {
  const { scheduler, bridge } = start(cfg({ schedules: [{ name: 's', prompt: 'p', intervalMinutes: 0.001 }] }));
  await bridge.ready;
  assert.equal(scheduler.entries.length, 0);
  bridge.close();
});

test('allowSchedule fires jobs through the normal queue', async () => {
  const c = cfg({ allowSchedule: true, schedules: [{ name: 'pulse', prompt: 'say hi', role: 'worker', intervalMinutes: 0.002 }] });
  const { store, bridge, token, scheduler } = start(c); await bridge.ready;
  const ws = await mockExtension({ port: bridge.port, token });
  await until(() => scheduler.entries[0].fires >= 2);
  await until(() => store.list('done').length >= 1);
  assert.match(store.list('done')[0].title, /^schedule:pulse/);
  scheduler.stop(); ws.close(); bridge.close();
});

test('unknown schedule role is skipped, valid ones still start', () => {
  const { scheduler, bridge } = start(cfg({ allowSchedule: true, schedules: [
    { name: 'bad', prompt: 'p', role: 'nope', intervalMinutes: 1 },
    { name: 'good', prompt: 'p', role: 'reviewer', intervalMinutes: 5 }
  ]}));
  assert.deepEqual(scheduler.entries.map(e => e.name), ['good']);
  scheduler.stop(); bridge.close();
});

test('config validation covers schedules', () => {
  const base = loadConfig(join(mkdtempSync(join(tmpdir(), 'gd-')), 'absent.json'));
  assert.ok(validateConfig({ ...base, schedules: [{ name: 'x', prompt: 'p', intervalMinutes: 1 }] }).some(i => i.includes('allowSchedule')));
  assert.ok(validateConfig({ ...base, allowSchedule: true, schedules: [{ name: 'x', prompt: 'p', intervalMinutes: 0 }] }).some(i => i.includes('intervalMinutes')));
  assert.ok(validateConfig({ ...base, allowSchedule: true, schedules: 'nope' }).some(i => i.includes('array')));
  assert.deepEqual(validateConfig({ ...base, allowSchedule: true, schedules: [{ name: 'x', prompt: 'p', intervalMinutes: 60 }] }), []);
});
