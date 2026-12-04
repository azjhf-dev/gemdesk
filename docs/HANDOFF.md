# Review-then-handoff: the workflow this repo is built for

The point of gemdesk is not to replace the harness's own model. It is to use
Gemini.app task mode as cheap background labour around it. The safest pattern
is review-then-handoff: Gemini does the legwork, the harness model checks it,
and only the harness touches your files.

## The pattern

1. **plan** (Gemini, planner role): "Break issue #12 into ordered steps with
   files to touch and effort guesses." Returns a structured plan.
2. **review** (your harness model): reads the plan inline, trims it, picks
   step 1. Nothing has touched the repo yet.
3. **execute** (harness model, or Gemini worker role for self-contained
   chunks like "summarise these 40 log lines"): the harness does the edit;
   Gemini handles research or boilerplate in the background while it works.
4. **review** (Gemini, reviewer role): paste the diff, ask for correctness,
   risks, gaps. desk_result returns outcome/summary/followups.
5. **decide** (harness model): applies or ignores the review. The human sees
   the final diff.

Gemini never writes to your repo in this pattern. If a review job comes back
with a challenge or rate-limit error, desk_health shows paused and nothing
else dispatches until you clear it and call desk_resume.

## Example session (Claude Code, but identical anywhere)

    you:     Use desk_submit with role planner: "Break 'add retry to the
             webhook sender' into ordered steps with files and effort."
    claude:  jobId job_01..., state queued (extension connected, not paused)
    ...      (a minute later)
    you:     desk_status job_01...
    claude:  state done
    you:     desk_result job_01...
    claude:  outcome success, summary: 4 steps, files: sender.mjs, queue.mjs...
    you:     Step 1 looks right. Do it.
    ...      (claude edits the file)
    you:     desk_submit role reviewer, prompt: "Review this diff: <diff>".
             While it runs, draft the commit message.
    you:     desk_result of that job - two followups flagged; address the
             first, ignore the second, commit.

## Why not let Gemini edit directly

Through the gateway recipe (docs/GATEWAY.md) it could, but every file write
from a web-driven model is an untrusted input channel into your repo. Keeping
Gemini read-only and the harness in charge of writes keeps the risk where you
can see it.
