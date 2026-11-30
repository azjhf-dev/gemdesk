import { WebSocketServer } from 'ws';
import { randomBytes } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { parseResult } from './result-schema.mjs';

// Local WebSocket bridge. The browser extension connects here and executes
// jobs inside a Gemini.app tab. Auth is a random token stored in dataDir.
// Binds to loopback only.
export function loadOrCreateToken(dataDir) {
  const p = join(dataDir, 'bridge.token');
  if (existsSync(p)) return readFileSync(p, 'utf8').trim();
  const t = randomBytes(24).toString('hex');
  writeFileSync(p, t, { mode: 0o600 });
  chmodSync(p, 0o600);
  return t;
}

export class Bridge {
  constructor({ port, host, token, store, config }) {
    this.store = store; this.config = config; this.token = token;
    this.client = null; this.busy = new Set(); this.lastStart = 0;
    this.wss = new WebSocketServer({ port, host });
    this.ready = new Promise(r => this.wss.on('listening', r));
    this.wss.on('connection', (ws, req) => this.onConnection(ws, req));
    store.on('created', () => this.pump());
  }
  get port() { return this.wss.address().port; }
  get connected() { return !!this.client; }
  onConnection(ws, req) {
    const url = new URL(req.url, 'http://x');
    if (url.searchParams.get('token') !== this.token) { ws.close(4401, 'bad token'); return; }
    if (this.client) this.client.close(4000, 'replaced');
    this.client = ws;
    ws.on('message', buf => this.onMessage(buf));
    ws.on('close', () => {
      if (this.client === ws) this.client = null;
      for (const id of this.busy) this.store.update(id, { state: 'error', error: 'bridge disconnected' });
      this.busy.clear();
    });
    this.pump();
  }
  onMessage(buf) {
    let m; try { m = JSON.parse(buf.toString()); } catch { return; }
    const job = m.jobId && this.store.get(m.jobId);
    if (!job || job.state === 'cancelled') return;
    if (m.type === 'progress') this.store.note(job.id, String(m.text).slice(0, 500));
    if (m.type === 'done') { this.busy.delete(job.id); const { structured, raw } = parseResult(m.result); this.store.update(job.id, { state: 'done', result: raw, structured, finishedAt: Date.now() }); this.pump(); }
    if (m.type === 'error') { this.busy.delete(job.id); this.store.update(job.id, { state: 'error', error: String(m.error), finishedAt: Date.now() }); this.pump(); }
  }
  pump() {
    if (!this.client) return;
    const wait = this.lastStart + this.config.minSecondsBetweenJobs * 1000 - Date.now();
    if (wait > 0 && this.busy.size > 0) { setTimeout(() => this.pump(), wait).unref(); return; }
    for (const job of this.store.list('queued')) {
      if (this.busy.size >= this.config.maxConcurrentJobs) break;
      this.busy.add(job.id); this.lastStart = Date.now();
      this.store.update(job.id, { state: 'running', startedAt: Date.now() });
      this.client.send(JSON.stringify({ type: 'run', jobId: job.id, prompt: job.renderedPrompt || job.prompt, role: job.role }));
      const t = setTimeout(() => {
        if (this.busy.has(job.id)) { this.busy.delete(job.id); this.store.update(job.id, { state: 'error', error: 'timeout' }); }
      }, this.config.jobTimeoutSeconds * 1000); t.unref();
    }
  }
  cancel(id) {
    this.busy.delete(id);
    if (this.client) this.client.send(JSON.stringify({ type: 'cancel', jobId: id }));
  }
  close() { for (const c of this.wss.clients) c.terminate(); this.wss.close(); }
}
