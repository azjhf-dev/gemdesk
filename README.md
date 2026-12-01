# gemdesk

An MCP server plus a small browser bridge that lets a coding harness (Antigravity, Claude Code, OpenCode, Cursor) hand background jobs to **Gemini.app task mode** and collect the results.

Idea credit: a post on r/AntigravityGoogle describing a "hivemind-gemini-desk" workflow. That author's repo was not public, so this is an independent design built only from the public description. No code was copied.

Status: day 3 of 7. Server, queue, bridge, roles, structured results and logs are tested end to end against a mock extension. The content script is implemented (prompt submit, stream-end detection, challenge/rate-limit detection, cancel) and tested against a saved HTML fixture, but not yet against a live Gemini session.

## How it fits together

    harness --MCP stdio--> gemdesk server --ws (127.0.0.1, token)--> extension --> Gemini.app tab

Tools exposed over MCP: desk_submit, desk_status, desk_result, desk_list, desk_cancel, desk_roles, desk_logs.

## Roles and results

Every job runs under a role (planner, researcher, reviewer, worker). The role wraps the prompt with instructions plus a result contract, so the Gemini tab ends its reply with a fenced json block: outcome (success/partial/failure), a one-paragraph summary, files touched, details and followups. desk_result returns that structure when the model followed the contract, the raw text otherwise. Add your own roles under "roles" in gemdesk.config.json.

Every job also gets an append-only audit log at ~/.gemdesk/logs/<jobId>.jsonl (created, state changes, progress). Read it with desk_logs.

## Try it

    npm install
    npm test
    npm start    # MCP over stdio, bridge on ws://127.0.0.1:8765

Settings are in gemdesk.config.json (defaults in src/config.mjs).

## Read before using it for real

Driving a consumer web app with an extension may break Google's terms and can put the signed-in account at risk. See docs/RISKS.md. Nothing here has been run against a real Google account.

See docs/ARCHITECTURE.md and docs/ROADMAP.md.
