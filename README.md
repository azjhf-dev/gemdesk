# gemdesk

An MCP server plus a small browser bridge that lets a coding harness (Antigravity, Claude Code, OpenCode, Cursor) hand background jobs to **Gemini.app task mode** and collect the results.

Idea credit: a post on r/AntigravityGoogle describing a "hivemind-gemini-desk" workflow. That author's repo was not public, so this is an independent design built only from the public description. No code was copied.

Status: day 1 of 7. The MCP server, job queue and local bridge work and are tested against a mock extension. The Chrome extension content script is a stub.

## How it fits together

    harness --MCP stdio--> gemdesk server --ws (127.0.0.1, token)--> extension --> Gemini.app tab

Tools exposed over MCP: desk_submit, desk_status, desk_result, desk_list, desk_cancel.

## Try it

    npm install
    npm test
    npm start    # MCP over stdio, bridge on ws://127.0.0.1:8765

Settings are in gemdesk.config.json (defaults in src/config.mjs).

## Read before using it for real

Driving a consumer web app with an extension may break Google's terms and can put the signed-in account at risk. See docs/RISKS.md. Nothing here has been run against a real Google account.

See docs/ARCHITECTURE.md and docs/ROADMAP.md.
