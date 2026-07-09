# `fin` — Findarwin CLI

AI-native, read-only command line over the Findarwin API. Designed to be driven
by humans **and** agents: every command supports `--json` (a stable, versioned
envelope on stdout; logs go to stderr).

## Install

```bash
cd cli && npm install && npm run build
npm link      # optional: puts `fin` on your PATH
```

## Config

Resolved from env → `~/.findarwin/config.json` (chmod 600) → defaults:

```json
{ "baseUrl": "http://localhost:3001", "token": "<optional>" }
```

Env overrides: `FINDARWIN_URL`, `FINDARWIN_TOKEN`, `CLAUDE_MODEL` (optional).

`fin ask` uses the local **Claude CLI** (`claude -p`) with your Claude
subscription — no API key. Install Claude Code and sign in.

## Commands (read-only)

```bash
fin health                                   # API reachable?
fin networth [--json]                        # net worth + day/week change
fin tx search --from 2026-07-01 --to 2026-07-31 --category Groceries [--json]
fin ask "how much did we spend on groceries this month?"   # AI-native
```

`fin ask` plans typed tool calls, executes them against the API, and answers
strictly from the results — the output lists the **tools used, inputs, row
counts, and caveats** so answers are provenance-backed, not vibes.

## MCP server

`fin mcp` runs a stdio [MCP](https://modelcontextprotocol.io) server that exposes
the same finance tools to agents (Claude Desktop/Code, etc.) — a thin adapter
over the identical registry, so there's one query layer behind the CLI, `fin
ask`, and MCP. Example client config:

```json
{ "mcpServers": { "findarwin": { "command": "fin", "args": ["mcp"],
  "env": { "FINDARWIN_URL": "http://localhost:3001" } } } }
```

Stdout is the MCP protocol channel in this mode; the tools are read-only.

## JSON envelope

```json
{ "schemaVersion": 1, "ok": true, "data": { ... }, "error": null,
  "meta": { "asOf": "2026-07-09T00:00:00.000Z", "source": "get_networth" } }
```

Exit codes: `0` ok, `1` error, `2` usage, `3` API/network.

## Design

- CLI talks to the HTTP API only; the server owns Prisma, validation, and
  (optional) token auth. The typed **finance-tool registry** (`src/tools`) backs
  both the commands and `fin ask`, and will back an MCP adapter later.
- The AI provider is behind a seam (`src/ai.ts`); tests inject a fake, so `fin
  ask` is deterministic and never hits the network in CI.
- M1 is read-only (no mutations, no MCP, no embeddings).
