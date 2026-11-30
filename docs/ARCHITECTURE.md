# Architecture

- src/server.mjs: MCP server (stdio). Tools are thin wrappers over the job store.
- src/jobs.mjs: job state machine (queued, running, done, error, cancelled), persisted to ~/.gemdesk/jobs.json. Jobs that were running when the server died are marked error, never silently resumed.
- src/roles.mjs: builtin roles (planner, researcher, reviewer, worker) and the prompt template. Config roles merge over builtins.
- src/result-schema.mjs: zod schema for the structured result block (outcome, summary, files, details, followups) plus tolerant extraction from the model's reply.
- src/logs.mjs: append-only per-job JSONL audit logs under dataDir/logs.
- src/bridge.mjs: loopback WebSocket server. One extension client at a time, random token auth, concurrency cap and pacing between job starts, per-job timeout.
- extension/: Manifest V3 extension. Background worker relays jobs to a content script on gemini.google.com. The content script (day 3) types the rendered prompt, waits for the stream to end, and returns the text.
- src/mock-extension.mjs: fake client so the pipeline is testable without a browser or an account.

Later: Docker MCP gateway recipe (terminal, filesystem, GitHub) over Tailscale HTTPS, so Gemini.app can call tools back into the dev machine.
