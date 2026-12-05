// Pipeline-overhead benchmark: N jobs through the real queue/bridge with the
// mock extension. Measures gemdesk's own overhead only, never Gemini latency.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../src/server.mjs';
import { mockExtension } from '../src/mock-extension.mjs';

const N = Number(process.argv[2] || 20);
const { store, bridge, token } = start({ bridgePort: 0, bridgeHost: '127.0.0.1', dataDir: mkdtempSync(join(tmpdir(), 'gd-bench-')), maxConcurrentJobs: 2, minSecondsBetweenJobs: 0, jobTimeoutSeconds: 60 });
await bridge.ready;
const ws = await mockExtension({ port: bridge.port, token, delayMs: 50 });
const t0 = performance.now();
const ids = Array.from({ length: N }, (_, i) => store.create({ prompt: `bench ${i}`, role: 'worker' }).id);
while (store.list('done').length < N) await new Promise(r => setTimeout(r, 5));
const total = performance.now() - t0;
console.log(JSON.stringify({ jobs: N, totalMs: Math.round(total), msPerJob: Math.round(total / N), mockReplyDelayMs: 50, maxConcurrentJobs: 2, note: 'gemdesk pipeline overhead only; mock extension replies after 50ms' }));
ws.close(); bridge.close(); process.exit(0);
