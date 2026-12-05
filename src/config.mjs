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
  allowSchedule: false,
  schedules: [],               // [{ name, prompt, role?, intervalMinutes }], only when allowSchedule is true
  gateway: {
    enabled: false,           // docs/GATEWAY.md recipe only until you wire it up
    url: null                 // tailnet-only HTTPS endpoint, e.g. https://host.tail1234.ts.net
  }
};

const NUMERIC = ['bridgePort', 'maxConcurrentJobs', 'minSecondsBetweenJobs', 'jobTimeoutSeconds', 'maxRetries', 'retryBackoffSeconds'];
const BOOLEAN = ['allowSchedule'];

// Returns a list of human-readable problems with a config object. Empty list
// means the config is fine. Never throws, so callers decide what a bad
// config costs them (warn at startup, fail tests, refuse --strict).
export function validateConfig(cfg) {
  const issues = [];
  for (const key of NUMERIC) {
    if (typeof cfg[key] !== 'number' || !Number.isFinite(cfg[key])) issues.push(`${key} must be a finite number, got ${JSON.stringify(cfg[key])}`);
    else if (cfg[key] < 0) issues.push(`${key} must be >= 0, got ${cfg[key]}`);
  }
  if (cfg.bridgePort != null && (cfg.bridgePort < 1 || cfg.bridgePort > 65535)) issues.push(`bridgePort must be 1-65535, got ${cfg.bridgePort}`);
  for (const key of BOOLEAN) {
    if (typeof cfg[key] !== 'boolean') issues.push(`${key} must be a boolean, got ${JSON.stringify(cfg[key])}`);
  }
  if (cfg.bridgeHost !== '127.0.0.1' && cfg.bridgeHost !== 'localhost') {
    issues.push(`bridgeHost is ${JSON.stringify(cfg.bridgeHost)}; the bridge must stay on loopback (127.0.0.1). Exposing it is never right.`);
  }
  if (cfg.maxConcurrentJobs > 4) issues.push(`maxConcurrentJobs is ${cfg.maxConcurrentJobs}; above 4 you are hammering a consumer web app. See docs/RISKS.md.`);
  if (cfg.minSecondsBetweenJobs < 5) issues.push(`minSecondsBetweenJobs is ${cfg.minSecondsBetweenJobs}; under 5s of pacing looks like abuse.`);
  if (cfg.schedules != null && !Array.isArray(cfg.schedules)) issues.push('schedules must be an array');
  else for (const s of cfg.schedules || []) {
    if (!s || typeof s.name !== 'string' || !s.name) issues.push('each schedule needs a name');
    if (!s || typeof s.prompt !== 'string' || !s.prompt) issues.push(`schedule ${s?.name || '?'} needs a prompt`);
    if (!s || typeof s.intervalMinutes !== 'number' || s.intervalMinutes < 1) issues.push(`schedule ${s?.name || '?'} needs intervalMinutes >= 1`);
  }
  if ((cfg.schedules || []).length && !cfg.allowSchedule) issues.push('schedules are configured but allowSchedule is false; they will never fire');
  const gw = cfg.gateway;
  if (gw && typeof gw === 'object') {
    if (typeof gw.enabled !== 'boolean') issues.push(`gateway.enabled must be a boolean, got ${JSON.stringify(gw.enabled)}`);
    if (gw.url != null && (typeof gw.url !== 'string' || !gw.url.startsWith('https://'))) {
      issues.push(`gateway.url must be an https:// URL (tailnet-only). Refusing http: the gateway path carries tool access to your machine.`);
    }
  }
  return issues;
}

export function loadConfig(path = process.env.GEMDESK_CONFIG || 'gemdesk.config.json', { strict = false } = {}) {
  let file = {};
  if (existsSync(path)) file = JSON.parse(readFileSync(path, 'utf8'));
  const env = {};
  if (process.env.GEMDESK_PORT) env.bridgePort = Number(process.env.GEMDESK_PORT);
  if (process.env.GEMDESK_DATA_DIR) env.dataDir = process.env.GEMDESK_DATA_DIR;
  const cfg = { ...defaults, ...file, ...env, gateway: { ...defaults.gateway, ...(file.gateway || {}) } };
  const issues = validateConfig(cfg);
  if (issues.length && strict) throw new Error(`Invalid gemdesk config:\n- ${issues.join('\n- ')}`);
  if (issues.length) console.error(`gemdesk config warnings:\n- ${issues.join('\n- ')}`);
  return cfg;
}
