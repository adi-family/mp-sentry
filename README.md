# Sentry MCP

Connect ADI agents and assistants to [Sentry](https://docs.sentry.io/product/sentry-mcp/) through Sentry's official remote Model Context Protocol (MCP) server. Inspect issues, stack traces, releases, traces, and AI-powered root-cause analysis.

| kind | name | what it is |
| --- | --- | --- |
| mcp | `sentry` | Sentry's official Streamable HTTP MCP server (`https://mcp.sentry.dev/mcp`) |

## What it does

- **Error triage** — Search and inspect issues, stack traces, event payloads, and frequency trends.
- **Root-cause analysis** — Pull diagnostics and context to pinpoint bugs faster.
- **Releases & health** — Check release adoption, regressions, and project health.

## Install it

```sh
adi-mono marketplace install adi/sentry
```

This registers the `sentry` MCP server definition (`https://mcp.sentry.dev/mcp`, Streamable HTTP transport) in your ADI MCP store.

Attach it to any ADI agent in **Settings → Agents** or via CLI:

```sh
adi-mono agents save <your-agent> --mcp sentry
```

Verify the server definition:

```sh
adi-mono mcp show sentry
```

## Authentication

- **Transport**: Streamable HTTP (`https://mcp.sentry.dev/mcp`)
- **Auth**: OAuth 2.1 — sign in with your Sentry account when prompted. No static auth token required.

## Verify

Once connected and authenticated, try asking your agent:

> "List the top unresolved Sentry issues in my organization."

## Links

- Official MCP documentation: https://docs.sentry.io/product/sentry-mcp/
