# Wiring gemdesk into a harness

Every harness runs gemdesk the same way: `node src/server.mjs` over stdio, with
`GEMDESK_CONFIG` pointing at your gemdesk.config.json (optional; defaults are
fine). The browser extension must be loaded in Chrome and signed in, or jobs
stay queued (that is by design, not an error).

Replace `/absolute/path/to/gemdesk` in each file first. None of these have
been run inside the real harnesses yet; they follow each harness's documented
MCP config format. Treat first connection as the test.

## Claude Code

Copy `claude-code.mcp.json` to `<project>/.mcp.json` (project scope, asks for
approval) or run:

    claude mcp add gemdesk -- node /absolute/path/to/gemdesk/src/server.mjs

## Cursor

Copy `cursor.mcp.json` to `<project>/.cursor/mcp.json`, or merge the same
`mcpServers` block into `~/.cursor/mcp.json` for every project.

## OpenCode

Merge `opencode.json` into `<project>/opencode.json` (or `~/.config/opencode/opencode.json`).

## Antigravity

Antigravity reads MCP servers from `mcp_config.json` in its settings (Agent
panel > MCP servers). Merge `antigravity.mcp_config.json` there. Antigravity
is the newest of the four and its MCP UI has moved between versions, so if the
menu is not there, check the current docs; the config shape is the standard
`mcpServers` block.

## After connecting

In the harness, ask it to list the desk tools. You should see desk_submit,
desk_status, desk_result, desk_list, desk_cancel, desk_roles, desk_logs,
desk_health, desk_resume. Then see docs/HANDOFF.md for the workflow this is
built for.
