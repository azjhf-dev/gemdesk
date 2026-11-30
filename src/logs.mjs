import { appendFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Append-only per-job logs: one JSON line per lifecycle event in
// dataDir/logs/<jobId>.jsonl. These survive job edits and server restarts,
// so a harness (or a human) can audit what a background agent actually did.
export class JobLog {
  constructor(dataDir) {
    this.dir = join(dataDir, 'logs');
    mkdirSync(this.dir, { recursive: true });
  }
  path(jobId) { return join(this.dir, `${jobId}.jsonl`); }
  write(jobId, event, data = {}) {
    const line = JSON.stringify({ t: new Date().toISOString(), jobId, event, ...data });
    appendFileSync(this.path(jobId), line + '\n');
  }
  // Newest last. limit keeps the tail; events are small, default 50.
  read(jobId, limit = 50) {
    if (!existsSync(this.path(jobId))) return [];
    const lines = readFileSync(this.path(jobId), 'utf8').trim().split('\n').filter(Boolean);
    return lines.slice(-limit).map(l => JSON.parse(l));
  }
}
