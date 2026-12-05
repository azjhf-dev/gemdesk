import { renderPrompt } from './roles.mjs';

// Interval-based scheduled jobs. OFF unless config.allowSchedule is true AND
// config.schedules is a non-empty array of { name, prompt, role?, intervalMinutes }.
// Scheduled jobs go through the same queue, pacing and breaker as manual ones:
// a paused bridge just lets them pile up in 'queued', and validateConfig keeps
// minSecondsBetweenJobs honest, so a schedule can never hammer the web app.
export function startScheduler({ config, store, bridge, roles }) {
  const entries = [];
  if (!config.allowSchedule || !Array.isArray(config.schedules)) return { entries, stop() {} };
  for (const s of config.schedules) {
    const role = s.role || 'worker';
    if (!roles[role]) { console.error(`scheduler: unknown role "${role}" for "${s.name}", skipped`); continue; }
    const entry = { name: s.name, role, intervalMinutes: s.intervalMinutes, lastJobId: null, lastFiredAt: null, fires: 0 };
    entry.timer = setInterval(() => {
      const job = store.create({ prompt: s.prompt, role, title: `schedule:${s.name}`, renderedPrompt: renderPrompt(role, s.prompt, roles) });
      entry.lastJobId = job.id; entry.lastFiredAt = new Date().toISOString(); entry.fires++;
    }, s.intervalMinutes * 60_000);
    entry.timer.unref?.();
    entries.push(entry);
  }
  return {
    entries,
    stop() { for (const e of entries) clearInterval(e.timer); }
  };
}
