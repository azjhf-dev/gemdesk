import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../src/server.mjs';
import { mockExtension } from '../src/mock-extension.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('every harness config is valid JSON and launches our server entry', () => {
  for (const f of ['claude-code.mcp.json', 'cursor.mcp.json', 'antigravity.mcp_config.json']) {
    const cfg = JSON.parse(readFileSync(join(root, 'harnesses', f), 'utf8'));
    const s = cfg.mcpServers.gemdesk;
    assert.equal(s.command, 'node', f);
    assert.ok(s.args[0].endsWith('gemdesk/src/server.mjs'), f);
  }
  const oc = JSON.parse(readFileSync(join(root, 'harnesses', 'opencode.json'), 'utf8'));
  assert.equal(oc.mcp.gemdesk.type, 'local');
  assert.ok(oc.mcp.gemdesk.command.at(-1).endsWith('gemdesk/src/server.mjs'));
});

test('the server entry the configs point at exists and parses', async () => {
  const entry = join(root, 'src', 'server.mjs');
  assert.ok(existsSync(entry));
  await import(entry); // throws on syntax error
});

const cfg = () => ({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 30 });
const until = async f => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('timeout'); };

test('review-then-handoff: planner output feeds the reviewer job', async () => {
  const replies = [];
  const { store, bridge, token } = start(cfg()); await bridge.ready;
  const ws = await mockExtension({ port: bridge.port, token, reply: p => {
    replies.push(p);
    return 'RESULT\n```json\n{"outcome":"success","summary":"ok","files":[],"details":"d","followups":[]}\n```';
  }});
  // 1. planner job
  const plan = store.create({ prompt: 'break the webhook retry into steps', role: 'planner' });
  await until(() => store.get(plan.id).state === 'done');
  assert.equal(store.get(plan.id).structured.outcome, 'success');
  // 2. reviewer job whose prompt carries the planner's summary
  const review = store.create({ prompt: `Review this plan: ${store.get(plan.id).structured.summary}`, role: 'reviewer' });
  await until(() => store.get(review.id).state === 'done');
  assert.equal(store.get(review.id).structured.outcome, 'success');
  // roles were applied in order, planner first
  assert.match(replies[0], /break the webhook retry/);
  assert.match(replies[1], /Review this plan/);
  assert.notEqual(replies[0], replies[1]);
  ws.close(); bridge.close();
});
