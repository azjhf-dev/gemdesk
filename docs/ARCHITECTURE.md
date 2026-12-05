# Architecture

- src/server.mjs: MCP server (stdio). Tools are thin wrappers over the job store.
- src/jobs.mjs: job state machine (queued, running, done, error, cancelled), persisted to ~/.gemdesk/jobs.json. Jobs that were running when the server died are marked error, never silently resumed.
- src/roles.mjs: builtin roles (planner, researcher, reviewer, worker) and the prompt template. Config roles merge over builtins.
- src/result-schema.mjs: zod schema for the structured result block (outcome, summary, files, details, followups) plus tolerant extraction from the model's reply.
- src/logs.mjs: append-only per-job JSONL audit logs under dataDir/logs.
- src/bridge.mjs (day 4): pacing on every start, concurrency cap, retry with backoff for a fixed set of transient errors, and a circuit breaker (bridge.paused) that stops dispatch on challenge or rate_limit until resume(). MCP tools desk_health and desk_resume expose it.
- src/bridge.mjs: loopback WebSocket server. One extension client at a time, random token auth, concurrency cap and pacing between job starts, per-job timeout.
- extension/: Manifest V3 extension. background.js relays jobs, progress and cancels between the bridge and the content script. content.js types the rendered prompt, watches the response with a MutationObserver, treats the answer as done when no stop/streaming control is visible and the text has been quiet for a moment, and returns only turns that appeared after submission. Challenge and rate-limit markers fail the job instead of retrying. Every selector lives in extension/selectors.json so a Gemini UI change is a one-file fix. The logic is tested in Node against test/fixtures/gemini-app.html (jsdom), not yet against a live signed-in session.
- src/mock-extension.mjs: fake client so the pipeline is testable without a browser or an account.

Day 5: docs/GATEWAY.md + gateway/gateway.example.yaml - a docs-only recipe for a Docker MCP gateway (filesystem, github, optional terminal) reachable only over tailnet HTTPS via tailscale serve, loopback-bound, directory- and repo-scoped. Not deployed. src/config.mjs now validates every setting at load (validateConfig, strict mode in loadConfig), refuses non-loopback bridge hosts and non-HTTPS gateway URLs, and warns on abusive pacing/concurrency.

Day 6: harnesses/ holds MCP config snippets for Claude Code (.mcp.json), Cursor (.cursor/mcp.json), OpenCode (opencode.json local server) and Antigravity (mcp_config.json), all launching node src/server.mjs with GEMDESK_CONFIG. docs/HANDOFF.md documents review-then-handoff: Gemini plans and reviews, the harness model verifies and writes, Gemini stays read-only on the repo.

Day 7: src/scheduler.mjs fires interval jobs from config.schedules only when allowSchedule is true; they enter the same queue, pacing and breaker as manual jobs, unknown roles are skipped. New MCP tool desk_schedules. package.json is publish-ready (files, engines, repository); scripts/bench.mjs measures pipeline overhead (~1ms/job over the concurrency floor). docs/BENCHMARK.md records what is measured and what is not.
