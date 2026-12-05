#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadConfig } from './config.mjs';
import { JobStore } from './jobs.mjs';
import { Bridge, loadOrCreateToken } from './bridge.mjs';
import { JobLog } from './logs.mjs';
import { resolveRoles, renderPrompt } from './roles.mjs';
import { startScheduler } from './scheduler.mjs';

export function buildServer(ctx) {
  const { config, store, bridge } = ctx;
  const server = new McpServer({ name: 'gemdesk', version: '0.2.0' });
  const roles = resolveRoles(config.roles);
  const text = t => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 2) }] });

  server.tool('desk_submit',
    'Queue a background task for a Gemini.app task-mode subagent. Returns a job id immediately.',
    { prompt: z.string().min(1), role: z.string().default('worker'), title: z.string().optional() },
    async args => {
      if (!roles[args.role]) return text(`unknown role "${args.role}" (available: ${Object.keys(roles).join(', ')})`);
      const job = store.create({ ...args, renderedPrompt: renderPrompt(args.role, args.prompt, roles) });
      return text({ jobId: job.id, state: job.state, role: job.role, bridgeConnected: bridge.connected, paused: bridge.paused });
    });
  server.tool('desk_status', 'Get state and recent progress of a job.', { jobId: z.string() }, async ({ jobId }) => {
    const j = store.get(jobId);
    return j ? text({ id: j.id, state: j.state, title: j.title, progress: j.progress.slice(-5), error: j.error }) : text('unknown job');
  });
  server.tool('desk_result', 'Get the final result of a finished job.', { jobId: z.string() }, async ({ jobId }) => {
    const j = store.get(jobId);
    if (!j) return text('unknown job');
    if (j.state !== 'done') return text({ state: j.state, error: j.error });
    if (j.structured) return text({ ...j.structured, raw: j.result });
    return text({ outcome: 'unstructured', raw: j.result });
  });
  server.tool('desk_health', 'Bridge connection, running jobs, and whether dispatch is paused by a challenge or rate limit.', {}, async () =>
    text({ bridgeConnected: bridge.connected, running: bridge.busy.size, queued: store.list('queued').length, paused: bridge.paused }));
  server.tool('desk_resume', 'Resume dispatch after a pause. Only call this once a human has cleared the challenge or waited out the rate limit.', {}, async () => {
    const was = bridge.paused; bridge.resume(); return text({ resumed: !!was, was });
  });
  server.tool('desk_roles', 'List the available subagent roles and what each one does.', {}, async () =>
    text(Object.entries(roles).map(([name, r]) => ({ name, description: r.description }))));
  server.tool('desk_logs', 'Read the audit log of a job (lifecycle events, newest last).', { jobId: z.string(), limit: z.number().int().min(1).max(500).default(50) }, async ({ jobId, limit }) => {
    if (!store.get(jobId)) return text('unknown job');
    return text(store.log ? store.log.read(jobId, limit) : 'logging disabled');
  });
  server.tool('desk_schedules', 'List configured scheduled jobs (name, role, interval, last fire). Scheduling is off unless allowSchedule is true.', {}, async () =>
    text(ctx.scheduler ? ctx.scheduler.entries.map(e => ({ name: e.name, role: e.role, intervalMinutes: e.intervalMinutes, fires: e.fires, lastFiredAt: e.lastFiredAt })) : []));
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
  const store = new JobStore(config.dataDir, new JobLog(config.dataDir));
  const token = loadOrCreateToken(config.dataDir);
  const bridge = new Bridge({ port: config.bridgePort, host: config.bridgeHost, token, store, config });
  const ctx = { config, store, bridge, token };
  ctx.scheduler = startScheduler({ config, store, bridge, roles: resolveRoles(config.roles) });
  return ctx;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ctx = start();
  const server = buildServer(ctx);
  await server.connect(new StdioServerTransport());
  console.error(`gemdesk bridge on ws://${ctx.config.bridgeHost}:${ctx.config.bridgePort} (token in ${ctx.config.dataDir}/bridge.token)`);
}
