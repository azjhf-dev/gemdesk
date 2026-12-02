import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

// All settings live here and can be overridden by gemdesk.config.json or env.
const defaults = {
  bridgePort: 8765,
  bridgeHost: '127.0.0.1',
  dataDir: join(homedir(), '.gemdesk'),
  maxConcurrentJobs: 2,       // parallel Gemini tabs. Keep low, see docs/RISKS.md
  minSecondsBetweenJobs: 20,  // pacing so the web app is not hammered
  jobTimeoutSeconds: 1800,
  maxRetries: 2,              // transient errors only; challenges and rate limits are never retried
  retryBackoffSeconds: 30,
  allowSchedule: false
};

export function loadConfig(path = process.env.GEMDESK_CONFIG || 'gemdesk.config.json') {
  let file = {};
  if (existsSync(path)) file = JSON.parse(readFileSync(path, 'utf8'));
  const env = {};
  if (process.env.GEMDESK_PORT) env.bridgePort = Number(process.env.GEMDESK_PORT);
  if (process.env.GEMDESK_DATA_DIR) env.dataDir = process.env.GEMDESK_DATA_DIR;
  return { ...defaults, ...file, ...env };
}
