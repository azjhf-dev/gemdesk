# One-week plan

- Day 1: scaffold, MCP server, queue, bridge, mock extension, tests. (done)
- Day 2: roles (planner, researcher, reviewer, worker) as prompt templates; result schema with files and summary; job logs. (done)
- Day 3: content script for Gemini.app, selectors in one JSON file, stream-end detection. (done: implemented and tested against a saved HTML fixture; live validation on a throwaway account still pending)
- Day 4: parallel tabs, pacing, retry, rate-limit and challenge detection that stops instead of retrying. (done, tested with a scripted extension; multi-tab routing in background.js not yet exercised in a real browser)
- Day 5: Docker MCP gateway recipe plus Tailscale HTTPS doc, so Gemini.app can reach terminal, git and file tools. (done: docs/GATEWAY.md + gateway/gateway.example.yaml, docs and config only, nothing deployed; config validation added with strict mode)
- Day 6: harness configs for Antigravity, Claude Code, OpenCode, Cursor. Review-then-handoff example. (done: harnesses/ config snippets per documented formats, not yet run inside the real harnesses; docs/HANDOFF.md walkthrough; chain test)
- Day 7: scheduled jobs, packaging, docs, honest benchmark of quality and cost versus plain Antigravity. (done: interval scheduler gated by allowSchedule + desk_schedules tool, npm packaging (files/engines/repository, npm pack verified), docs/BENCHMARK.md with measured pipeline overhead and stated limits)
