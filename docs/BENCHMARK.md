# Honest benchmark: gemdesk vs plain Antigravity (day 7)

Written to state what is actually measured and what is not. Nothing here has
run against a live Gemini account, so there is **no quality comparison** and
**no real-world latency number**. Anyone who gives you one without live runs
is guessing.

## What was measured (Dec 5, this machine, mock extension)

20 jobs through the full pipeline (MCP-adjacent queue, bridge, pacing off,
mock extension replying after 50ms, maxConcurrentJobs 2):

- Total wall time: 522ms, ~26ms/job. The concurrency floor alone is
  20 x 50ms / 2 = 500ms, so **gemdesk's own overhead is about 1ms per job**.
  Reproduce with `node scripts/bench.mjs`.

Conclusion: the pipeline adds nothing measurable. All real latency lives in
the Gemini tab, which we have not timed live.

## What limits throughput by design

- minSecondsBetweenJobs (default 20) spaces every job start: at most 3 starts/minute.
- maxConcurrentJobs (default 2) caps parallel Gemini tabs.
- A challenge or rate-limit page pauses all dispatch until a human resumes.

So the honest ceiling is ~3 background jobs started per minute, and in
practice far fewer, because each Gemini task runs for minutes. This is a
feature: it is what keeps the account under the radar.

## Cost comparison (published prices only, no measurement)

- **Plain Antigravity**: the model runs inside the IDE against your existing
  Google AI plan quota. No extra moving parts, no web automation, no account
  risk beyond normal use.
- **gemdesk**: needs a signed-in Gemini.app session (consumer or Workspace
  plan with Gemini access) plus a Chrome with the extension always open.
  Marginal cash cost is zero on top of a plan you already pay for; the real
  costs are the account-suspension risk (docs/RISKS.md), the browser that
  must stay open, and turnaround measured in minutes per job, not seconds.

## When gemdesk wins anyway

Not speed, and not quality (unproven). It wins on **parallelism of attention**:
long, self-contained research or review jobs run in background tabs while the
harness model keeps editing. The review-then-handoff pattern (docs/HANDOFF.md)
exists so a slow, occasionally-wrong background worker still nets out useful.

## Limits of this benchmark

- No live Gemini timing, no quality scoring, no A/B against Antigravity's
  own subagents. All three need a live account, which is awaiting the user's
  decision on a throwaway Workspace account.
- The 50ms mock reply is arbitrary; it exists to keep the concurrency math
  readable, not to model Gemini.
