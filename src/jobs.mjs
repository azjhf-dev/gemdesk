import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// States: queued -> running -> done | error | cancelled
export class JobStore extends EventEmitter {
  constructor(dataDir, log = null) {
    super();
    this.dir = dataDir;
    this.log = log;  // optional JobLog for append-only per-job audit logs
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'jobs.json');
    this.jobs = new Map();
    if (existsSync(this.file)) {
      for (const j of JSON.parse(readFileSync(this.file, 'utf8'))) {
        // A job that was running when we died cannot be resumed: mark it.
        if (j.state === 'running') { j.state = 'error'; j.error = 'server restarted while running'; }
        this.jobs.set(j.id, j);
      }
    }
  }
  persist() { writeFileSync(this.file, JSON.stringify([...this.jobs.values()], null, 2)); }
  create({ prompt, renderedPrompt, role = 'worker', title }) {
    const job = {
      id: randomUUID().slice(0, 8), prompt, renderedPrompt: renderedPrompt || prompt, role,
      title: title || prompt.slice(0, 60),
      state: 'queued', createdAt: Date.now(), progress: [], result: null, structured: null, error: null
    };
    this.jobs.set(job.id, job);
    this.persist();
    if (this.log) this.log.write(job.id, 'created', { role: job.role, title: job.title });
    this.emit('created', job);
    return job;
  }
  get(id) { return this.jobs.get(id); }
  list(state) { return [...this.jobs.values()].filter(j => !state || j.state === state); }
  update(id, patch) {
    const j = this.jobs.get(id);
    if (!j) return null;
    Object.assign(j, patch);
    this.persist();
    if (this.log) this.log.write(id, 'update', { state: patch.state, error: patch.error });
    this.emit('updated', j);
    return j;
  }
  note(id, text) {
    const j = this.jobs.get(id);
    if (!j) return;
    j.progress.push({ t: Date.now(), text });
    if (j.progress.length > 200) j.progress.shift();
    this.persist();
    if (this.log) this.log.write(id, 'progress', { text });
  }
}
