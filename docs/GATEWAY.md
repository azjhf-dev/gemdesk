# Day 5: giving Gemini.app a way back into the dev machine (recipe, docs only)

Gemini.app task mode can read the web, but it cannot run your tests, read your
repo, or push a branch. The natural fix is an MCP endpoint it can call back
into: a small set of tools (terminal, filesystem, GitHub) running on the dev
machine, exposed over HTTPS only on your tailnet.

**This directory is a recipe, not a deployment. Nothing here has been run, and
no port has been opened on any machine.** The risk notes at the bottom matter
more than the config.

## Shape

    Gemini.app task  --HTTPS (tailnet only)-->  tailscale serve  -->  127.0.0.1:8080 MCP gateway  -->  docker containers (filesystem, github, terminal)

Three rules the whole design hangs on:

1. The gateway binds to loopback only. It never listens on a LAN or public interface.
2. The only way in is `tailscale serve` (tailnet-only HTTPS). Never `tailscale funnel` (public internet).
3. Every tool is read-mostly and directory-scoped. The filesystem server sees one
   workspace folder, not your home directory.

## Step 1: the gateway

The example uses Docker's MCP Toolkit (`docker mcp gateway run`, part of recent
Docker Desktop) because it runs each server in its own container with no network
by default. Any MCP-to-HTTP proxy works; the security properties above are what
matter, not the brand.

See `gateway/gateway.example.yaml` for the server list and per-server scoping.
Equivalent command line:

    docker mcp gateway run \
      --transport streaming \
      --port 8080 \
      --servers filesystem,github

Notes per server:

- **filesystem**: mount exactly one workspace directory (e.g. `~/work/agent-sandbox`),
  read-write if Gemini should produce files, read-only otherwise. Never mount `$HOME`
  or `/`. Point it at a scratch repo, not your real one, until you trust the loop.
- **github**: give it a fine-grained token limited to the one repo it should touch,
  with the smallest permissions that do the job. Not your normal PAT.
- **terminal/shell**: the most dangerous tool in the list. If you enable it at all,
  run it in a container with no network and a throwaway filesystem, and expect
  anything in that container to be fair game. Leaving it off is a reasonable
  default; filesystem + github cover most "background subagent" work.

## Step 2: HTTPS on the tailnet only

On the dev machine, with Tailscale running:

    tailscale serve --bg --https 443 http://127.0.0.1:8080

That puts a valid HTTPS cert on `https://<machine>.<tailnet>.ts.net` reachable
only from devices on your tailnet. Gemini.app cannot join your tailnet, so the
honest version of this recipe needs a relay: a small always-on tailnet device
(a VPS, a home server) that holds the gateway and is reachable wherever the
browser session runs. If the Gemini session is on the same machine as the
browser, the existing loopback bridge in this repo already covers it and you
do not need any of this.

Check before walking away:

    tailscale serve status        # shows the proxy
    curl http://<lan-ip>:8080     # must fail: gateway is loopback-only
    curl http://127.0.0.1:8080    # should answer locally

Turn it off with `tailscale serve --https 443 off` and stop the gateway container.

## Step 3: hand the endpoint to Gemini

In the Gemini task prompt, reference the tailnet HTTPS URL of the gateway.
Keep the URL out of committed files; it is in `gemdesk.config.json` under
`gateway.url` if you wire it in later, and `validateConfig` will warn if it is
not an https URL.

## Risk notes

- You are building a path from an LLM on the public web to tools on your
  machine. Treat every instruction Gemini sends through it as untrusted input,
  because prompt injection via the pages Gemini reads is a real attack. The
  answer is scoping (one folder, one repo, read-only where possible), not trust.
- Tailscale serve is tailnet-only, but anyone with a device on your tailnet can
  reach the gateway. On a personal tailnet that is your devices; on a shared
  one, think again.
- The terminal tool plus a mounted directory is effectively remote code
  execution on that directory. Only enable it with a container boundary and
  nothing mounted that you cannot lose.
- None of this changes the Gemini.app account risk in docs/RISKS.md. It adds a
  second, separate exposure on the machine side, which is why this day ships
  docs and a config example only.
