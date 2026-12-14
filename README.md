# Sentry

Connect ADI agents and assistants to [Sentry](https://docs.sentry.io/product/sentry-mcp/) through Sentry's official remote Model Context Protocol (MCP) server, and react automatically to incoming Sentry issue and alert webhooks.

| kind | name | what it is |
| --- | --- | --- |
| mcp | `sentry` | Sentry's official Streamable HTTP MCP server (`https://mcp.sentry.dev/mcp`) |
| trigger | `sentry-webhook` | Webhook trigger (`POST /api/hooks/sentry-webhook`) that verifies `Sentry-Hook-Signature`, emits `sentry.<resource>.<action>` ADI events, and optionally launches a triage agent |

## What it does

- **Error triage** — Search and inspect issues, stack traces, event payloads, and frequency trends via MCP.
- **Root-cause analysis** — Pull diagnostics and context to pinpoint bugs faster.
- **Releases & health** — Check release adoption, regressions, and project health.
- **Webhook automation** — Receive Sentry `issue`, `event_alert`, `metric_alert`, and `error` webhooks, verify HMAC-SHA256 signatures, emit `sentry.<resource>.<action>` platform events, and optionally kick off an ADI agent to triage new issues.

## Install it

```sh
adi-mono marketplace install adi/sentry
```

This registers:

1. The `sentry` MCP server definition (`https://mcp.sentry.dev/mcp`, Streamable HTTP transport) in your ADI MCP store.
2. The `sentry-webhook` webhook trigger (installed **disabled** by default).

Attach the MCP server to any ADI agent in **Settings → Agents** or via CLI:

```sh
adi-mono agents save <your-agent> --mcp sentry
```

Verify both elements:

```sh
adi-mono mcp show sentry
adi-mono triggers show sentry-webhook
```

## Configure the webhook trigger

ADI includes a built-in end-to-end encrypted **ADI Relay**, so you do not need to expose a local port or run a separate tunnel.

1. **Register on ADI Relay and enable the trigger** (pick `public-eu`, `public-us`, `enterprise-eu`, `enterprise-us`, or `custom:<url>` — or select it in **Settings → Triggers → `sentry-webhook`**):

```sh
adi-mono triggers save sentry-webhook --enabled true \
  --extra relay=public-eu \
  --extra agent=<your-agent>
```

This prints your public webhook URL (`https://eu.webhooks.withadi.dev/h/<endpoint_id>`).

2. **Create a Sentry Internal Integration** — In Sentry (**Settings → Developer Settings → Custom Integrations → Create New Integration → Internal Integration**), paste that relay URL as the **Webhook URL**, subscribe to the webhooks you want (`issue`, `error`, `event_alert`, `metric_alert`), and copy the **Client Secret**.

3. **Store the Client Secret in ADI** so `sentry-webhook` verifies `Sentry-Hook-Signature` (HMAC-SHA256) on every delivery:

```sh
adi-mono secrets set SENTRY_CLIENT_SECRET "<your-sentry-client-secret>"
```

*(Prefer your own reverse proxy or tunnel? Omit `--extra relay=...` and forward your public endpoint directly to `/api/hooks/sentry-webhook`.)*

### Trigger settings (`[extra]`)

| key | default | description |
| --- | --- | --- |
| `client_secret_env` | `SENTRY_CLIENT_SECRET` | Name of the ADI secret holding your Sentry Internal Integration Client Secret for `Sentry-Hook-Signature` (HMAC-SHA256) verification. |
| `agent` | `""` | Optional ADI agent id to launch when a matching webhook arrives. |
| `actions` | `created,triggered` | Comma-separated Sentry webhook actions that launch `agent` (`*` matches all actions). |
| `emit_events` | `true` | Emit `sentry.<resource>.<action>` events onto the ADI event bus (`adi-mono events emit`). |

## Authentication (MCP)

- **Transport**: Streamable HTTP (`https://mcp.sentry.dev/mcp`)
- **Auth**: OAuth 2.1 — sign in with your Sentry account when prompted. No static auth token required.

## Verify

Once connected and authenticated, try asking your agent:

> "List the top unresolved Sentry issues in my organization."

## Links

- Official MCP documentation: https://docs.sentry.io/product/sentry-mcp/
- Sentry Webhooks documentation: https://docs.sentry.io/organization/integrations/integration-platform/webhooks/
