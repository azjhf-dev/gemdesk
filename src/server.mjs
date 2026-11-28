#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadConfig } from './config.mjs';
import { JobStore } from './jobs.mjs';
import { Bridge, loadOrCreateToken } from './bridge.mjs';

export function buildServer({ config, store, bridge }) {
  const server = new McpServer({ name: 'gemdesk', version: '0.1.0' });
  const text = t => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 2) }] });

  server.tool('desk_submit',
    'Queue a background task for a Gemini.app task-mode subagent. Returns a job id immediately.',
    { prompt: z.string().min(1), role: z.enum(['planner', 'researcher', 'reviewer', 'worker']).default('worker'), title: z.string().optional() },
    async args => {
      const job = store.create(args);
      return text({ jobId: job.id, state: job.state, bridgeConnected: bridge.connected });
    });
  server.tool('desk_status', 'Get state and recent progress of a job.', { jobId: z.string() }, async ({ jobId }) => {
    const j = store.get(jobId);
    return j ? text({ id: j.id, state: j.state, title: j.title, progress: j.progress.slice(-5), error: j.error }) : text('unknown job');
  });
  server.tool('desk_result', 'Get the final result of a finished job.', { jobId: z.string() }, async ({ jobId }) => {
    const j = store.get(jobId);
    if (!j) return text('unknown job');
    if (j.state !== 'done') return text({ state: j.state, error: j.error });
    return text(j.result);
  });
  server.tool('desk_list', 'List jobs, optionally filtered by state.', { state: z.enum(['queued', 'running', 'done', 'error', 'cancelled']).optional() }, async ({ state }) =>
    text(store.list(state).map(j => ({ id: j.id, title: j.title, state: j.state }))));
  server.tool('desk_cancel', 'Cancel a queued or running job.', { jobId: z.string() }, async ({ jobId }) => {
    const j = store.get(jobId);
    if (!j) return text('unknown job');
    if (['done', 'error', 'cancelled'].includes(j.state)) return text({ state: j.state });
    store.update(jobId, { state: 'cancelled' });
    bridge.cancel(jobId);
    return text({ state: 'cancelled' });
  });
  return server;
}

export function start(config = loadConfig()) {
  const store = new JobStore(config.dataDir);
  const token = loadOrCreateToken(config.dataDir);
  const bridge = new Bridge({ port: config.bridgePort, host: config.bridgeHost, token, store, config });
  return { config, store, bridge, token };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctx = start();
  const server = buildServer(ctx);
  await server.connect(new StdioServerTransport());
  console.error(`gemdesk bridge on ws://${ctx.config.bridgeHost}:${ctx.config.bridgePort} (token in ${ctx.config.dataDir}/bridge.token)`);
}
