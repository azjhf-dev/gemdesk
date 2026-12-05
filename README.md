# gemdesk

An MCP server plus a small browser bridge that lets a coding harness (Antigravity, Claude Code, OpenCode, Cursor) hand background jobs to **Gemini.app task mode** and collect the results.

Idea credit: a post on r/AntigravityGoogle describing a "hivemind-gemini-desk" workflow. That author's repo was not public, so this is an independent design built only from the public description. No code was copied.

Status: day 7 of 7, feature-complete. Scheduled jobs (config-gated), packaging and an honest benchmark are in (docs/BENCHMARK.md).

Previous status, day 6: harnesses/ has MCP config snippets for Claude Code, Cursor, OpenCode and Antigravity; docs/HANDOFF.md covers review-then-handoff. The content script is implemented (prompt submit, stream-end detection, challenge/rate-limit detection, cancel) and tested against a saved HTML fixture, but not yet against a live Gemini session.

## How it fits together

    harness --MCP stdio--> gemdesk server --ws (127.0.0.1, token)--> extension --> Gemini.app tab

Tools exposed over MCP: desk_submit, desk_status, desk_result, desk_list, desk_cancel, desk_roles, desk_logs, desk_health, desk_resume, desk_schedules.

## Roles and results

Every job runs under a role (planner, researcher, reviewer, worker). The role wraps the prompt with instructions plus a result contract, so the Gemini tab ends its reply with a fenced json block: outcome (success/partial/failure), a one-paragraph summary, files touched, details and followups. desk_result returns that structure when the model followed the contract, the raw text otherwise. Add your own roles under "roles" in gemdesk.config.json.

Every job also gets an append-only audit log at ~/.gemdesk/logs/<jobId>.jsonl (created, state changes, progress). Read it with desk_logs.

## Try it

    npm install
    npm test
    npm start    # MCP over stdio, bridge on ws://127.0.0.1:8765

Settings are in gemdesk.config.json (defaults in src/config.mjs). The config is validated at load: bad types, non-loopback bridge hosts, abusive pacing and non-HTTPS gateway URLs are flagged (strict mode refuses to start).

## Safety behaviour

- maxConcurrentJobs (default 2) caps parallel jobs; each runs in its own open Gemini tab, so open as many tabs as you allow jobs.
- minSecondsBetweenJobs (default 20) spaces every job start.
- Transient errors (tab busy, composer not found, no tab open) retry up to maxRetries (2) with doubling backoff from retryBackoffSeconds (30).
- A captcha or rate-limit page is never retried. It fails the job, pauses all dispatch and leaves queued jobs queued. Check with desk_health, and call desk_resume only after a human has dealt with it.

## Read before using it for real

Driving a consumer web app with an extension may break Google's terms and can put the signed-in account at risk. See docs/RISKS.md. Nothing here has been run against a real Google account.

docs/GATEWAY.md holds a docs-only recipe for giving Gemini.app a call-back path to terminal, filesystem and GitHub tools through a Docker MCP gateway over tailnet-only HTTPS (nothing run, no ports opened).

## Scheduled jobs

Off by default. Set allowSchedule true and list jobs under "schedules" in gemdesk.config.json: { name, prompt, role?, intervalMinutes }. They go through the same queue, pacing and breaker as manual jobs, and validateConfig warns when schedules are set but disabled. List them with desk_schedules.

## Benchmark

docs/BENCHMARK.md is honest about it: pipeline overhead measures about 1ms per job (node scripts/bench.mjs), everything else (Gemini latency, output quality vs plain Antigravity) needs a live account and is not claimed. Cost notes compare published prices only.

## Connect a harness

harnesses/ has ready MCP config snippets for Claude Code, Cursor, OpenCode and Antigravity (see harnesses/README.md). The workflow they are for, review-then-handoff - Gemini plans and reviews, the harness model checks and edits - is in docs/HANDOFF.md.

See docs/ARCHITECTURE.md and docs/ROADMAP.md.
