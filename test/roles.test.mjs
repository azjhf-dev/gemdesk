import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../src/server.mjs';
import { mockExtension } from '../src/mock-extension.mjs';
import { resolveRoles, renderPrompt, builtinRoles, RESULT_CONTRACT } from '../src/roles.mjs';
import { parseResult, resultSchema } from '../src/result-schema.mjs';

const cfg = (extra = {}) => ({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 30, ...extra });
const until = async f => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('timeout'); };

test('renderPrompt wraps the task with role instructions and the result contract', () => {
  const roles = resolveRoles();
  const out = renderPrompt('reviewer', 'check this diff', roles);
  assert.match(out, /review subagent/);
  assert.match(out, /check this diff/);
  assert.match(out, /```json/);
  assert.ok(out.includes(RESULT_CONTRACT));
  assert.throws(() => renderPrompt('nope', 'x', roles), /unknown role/);
});

test('custom roles from config merge with and can override builtins', () => {
  const roles = resolveRoles({ dba: { description: 'database work', instructions: 'You are a DBA.' }, worker: { instructions: 'Overridden worker.' } });
  assert.equal(roles.dba.instructions, 'You are a DBA.');
  assert.equal(roles.worker.instructions, 'Overridden worker.');
  assert.equal(roles.planner.instructions, builtinRoles.planner.instructions);
  assert.throws(() => resolveRoles({ bad: { description: 'no instructions' } }), /instructions/);
});

test('parseResult extracts the trailing fenced json block', () => {
  const raw = 'Here is my review.\n\n```json\n{"outcome":"success","summary":"looks fine","files":["a.js"],"followups":["ship it"]}\n```';
  const { structured, raw: r } = parseResult(raw);
  assert.equal(r, raw);
  assert.equal(structured.outcome, 'success');
  assert.deepEqual(structured.files, ['a.js']);
  resultSchema.parse(structured); // validates
});

test('parseResult falls back to whole-reply JSON, then to unstructured', () => {
  assert.equal(parseResult('{"outcome":"failure","summary":"could not"}').structured.outcome, 'failure');
  const free = parseResult('just some prose, no json');
  assert.equal(free.structured, null);
  assert.equal(free.raw, 'just some prose, no json');
  // Invalid schema inside a fence does not parse.
  assert.equal(parseResult('```json\n{"outcome":"maybe"}\n```').structured, null);
});

test('job submitted with a role sends the rendered prompt and parses the structured result', async () => {
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  let seenPrompt = null;
  const reply = p => { seenPrompt = p; return 'done!\n\n```json\n{"outcome":"success","summary":"planned it","followups":["do step 1"]}\n```'; };
  const ws = await mockExtension({ port: bridge.port, token, reply });
  const job = store.create({ prompt: 'plan the refactor', renderedPrompt: renderPrompt('planner', 'plan the refactor', resolveRoles()), role: 'planner' });
  await until(() => store.get(job.id).state === 'done');
  assert.match(seenPrompt, /planning subagent/);   // extension got the rendered prompt
  assert.match(seenPrompt, /plan the refactor/);
  const done = store.get(job.id);
  assert.equal(done.structured.outcome, 'success');
  assert.equal(done.structured.summary, 'planned it');
  ws.close(); bridge.close();
});

test('job log records the lifecycle as JSON lines', async () => {
  const c = cfg();
  const { store, bridge, token } = start(c); await bridge.ready;
  const ws = await mockExtension({ port: bridge.port, token });
  const job = store.create({ prompt: 'log me', role: 'worker' });
  await until(() => store.get(job.id).state === 'done');
  const events = store.log.read(job.id).map(e => e.event);
  assert.deepEqual([...new Set(events)], ['created', 'update', 'progress']);
  const states = store.log.read(job.id).filter(e => e.event === 'update').map(e => e.state);
  assert.deepEqual(states, ['running', 'done']);
  // The file exists on disk where the config's dataDir points.
  const onDisk = readFileSync(store.log.path(job.id), 'utf8').trim().split('\n');
  assert.ok(onDisk.length >= 4);
  ws.close(); bridge.close();
});
