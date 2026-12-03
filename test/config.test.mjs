import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, validateConfig } from '../src/config.mjs';

function cfgWith(overrides = {}) {
  return { ...loadConfig(join(mkdtempSync(join(tmpdir(), 'gemdesk-cfg-')), 'absent.json')), ...overrides };
}

test('defaults validate clean', () => {
  assert.deepEqual(validateConfig(cfgWith()), []);
});

test('bad types and ranges are flagged', () => {
  const issues = validateConfig(cfgWith({ maxRetries: 'two', bridgePort: 70000, minSecondsBetweenJobs: -1 }));
  assert.ok(issues.some(i => i.includes('maxRetries')));
  assert.ok(issues.some(i => i.includes('bridgePort')));
  assert.ok(issues.some(i => i.includes('minSecondsBetweenJobs')));
});

test('non-loopback bridge host is refused', () => {
  const issues = validateConfig(cfgWith({ bridgeHost: '0.0.0.0' }));
  assert.ok(issues.some(i => i.includes('loopback')));
});

test('gateway url must be https', () => {
  const bad = cfgWith(); bad.gateway = { enabled: true, url: 'http://x.ts.net' };
  assert.ok(validateConfig(bad).some(i => i.includes('https')));
  const good = cfgWith(); good.gateway = { enabled: true, url: 'https://host.tail1234.ts.net' };
  assert.deepEqual(validateConfig(good), []);
});

test('file config merges, gateway defaults survive, strict throws', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gemdesk-cfg-'));
  const p = join(dir, 'c.json');
  writeFileSync(p, JSON.stringify({ maxRetries: 5, gateway: { enabled: true, url: null } }));
  const cfg = loadConfig(p);
  assert.equal(cfg.maxRetries, 5);
  assert.equal(cfg.gateway.enabled, true);
  assert.equal(cfg.gateway.url, null);
  writeFileSync(p, JSON.stringify({ bridgePort: 0 }));
  assert.throws(() => loadConfig(p, { strict: true }), /bridgePort/);
});
