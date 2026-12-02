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

const TRANSIENT = new Set(['tab busy', 'composer_not_found', 'send_button_not_found', 'no Gemini tab open', 'content script did not answer']);

export class Bridge {
  constructor({ port, host, token, store, config }) {
    this.store = store; this.config = config; this.token = token;
    this.client = null; this.busy = new Set(); this.lastStart = 0;
    this.paused = null; // { reason, jobId, at } set when a challenge or rate limit is seen
    this.timers = new Map(); this.attempts = new Map();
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
    if (m.type === 'done') { this.busy.delete(job.id); clearTimeout(this.timers.get(job.id)); const { structured, raw } = parseResult(m.result); this.store.update(job.id, { state: 'done', result: raw, structured, finishedAt: Date.now() }); this.pump(); }
    if (m.type === 'error') this.onError(job, String(m.error));
  }
  // Challenges and rate limits trip a breaker: the job fails, every queued job
  // stays queued, and nothing is sent until desk_resume. Transient errors are
  // retried a few times with backoff. Everything else fails the job.
  onError(job, error) {
    this.busy.delete(job.id); clearTimeout(this.timers.get(job.id)); this.timers.delete(job.id);
    if (error === 'challenge' || error === 'rate_limit') {
      this.paused = { reason: error, jobId: job.id, at: Date.now() };
      this.store.update(job.id, { state: 'error', error, finishedAt: Date.now() });
      return;
    }
    const n = (this.attempts.get(job.id) || 0) + 1;
    const transient = TRANSIENT.has(error);
    if (transient && n <= (this.config.maxRetries ?? 2)) {
      this.attempts.set(job.id, n);
      const delay = (this.config.retryBackoffSeconds ?? 30) * 1000 * 2 ** (n - 1);
      this.store.note(job.id, `retry ${n} in ${Math.round(delay / 1000)}s after: ${error}`);
      this.store.update(job.id, { state: 'queued', retryAt: Date.now() + delay });
      setTimeout(() => this.pump(), delay).unref();
      return;
    }
    this.store.update(job.id, { state: 'error', error, finishedAt: Date.now() });
    this.pump();
  }
  resume() { this.paused = null; this.pump(); }
  pump() {
    if (!this.client || this.paused) return;
    if (this.pumping) clearTimeout(this.pumping);
    this.pumping = null;
    const now = Date.now();
    if (this.busy.size >= this.config.maxConcurrentJobs) return;
    // Pace every start, not just concurrent ones.
    const wait = this.lastStart + this.config.minSecondsBetweenJobs * 1000 - now;
    if (wait > 0) { this.pumping = setTimeout(() => this.pump(), wait); this.pumping.unref(); return; }
    const queued = this.store.list('queued');
    const job = queued.find(j => !j.retryAt || j.retryAt <= now);
    if (!job) {
      // Jobs waiting out a retry backoff: make sure we wake up for them.
      const next = Math.min(...queued.map(j => j.retryAt || Infinity));
      if (next < Infinity) { this.pumping = setTimeout(() => this.pump(), Math.max(next - now, 0) + 5); this.pumping.unref(); }
      return;
    }
    this.busy.add(job.id); this.lastStart = now;
    this.store.update(job.id, { state: 'running', startedAt: now, retryAt: null });
    this.client.send(JSON.stringify({ type: 'run', jobId: job.id, prompt: job.renderedPrompt || job.prompt, role: job.role, timeoutSeconds: this.config.jobTimeoutSeconds }));
    const t = setTimeout(() => {
      if (this.busy.has(job.id)) { this.busy.delete(job.id); this.store.update(job.id, { state: 'error', error: 'timeout' }); this.pump(); }
    }, this.config.jobTimeoutSeconds * 1000); t.unref();
    this.timers.set(job.id, t);
    this.pump(); // schedules the next start after the pacing gap
  }
  cancel(id) {
    this.busy.delete(id);
    if (this.client) this.client.send(JSON.stringify({ type: 'cancel', jobId: id }));
  }
  close() { for (const c of this.wss.clients) c.terminate(); this.wss.close(); }
}
