import { agents, events, secrets, trigger } from "@adi/sdk";

if (!trigger.hasPayload()) {
  console.log("[sentry-webhook] empty payload (manual test fire) — nothing to process");
  process.exit(0);
}

const rawBytes = await trigger.rawPayload();
const headers = await trigger.headers();

const secretVar = trigger.extra("client_secret_env", "SENTRY_CLIENT_SECRET")!;
const clientSecret = await secrets.get(secretVar);
const signature = headers["sentry-hook-signature"];

if (clientSecret) {
  if (!signature?.trim()) {
    console.error("[sentry-webhook] missing Sentry-Hook-Signature header");
    process.exit(1);
  }
  if (!trigger.verifyHmac({ secret: clientSecret, signature, payload: rawBytes })) {
    console.error("[sentry-webhook] invalid Sentry-Hook-Signature");
    process.exit(1);
  }
} else {
  console.warn(
    `[sentry-webhook] ${secretVar} is not set — skipping Sentry-Hook-Signature verification`,
  );
}

let payload: Record<string, any>;
try {
  payload = JSON.parse(new TextDecoder().decode(rawBytes));
} catch (err) {
  console.error(`[sentry-webhook] payload is not valid JSON: ${err}`);
  process.exit(1);
}

const rawResource = (headers["sentry-hook-resource"] || "webhook").toLowerCase();
const resource = rawResource.replace(/[^a-z0-9_-]+/g, "_") || "webhook";
const rawAction =
  typeof payload.action === "string" ? payload.action.toLowerCase() : "event";
const action = rawAction.replace(/[^a-z0-9_-]+/g, "_") || "event";

const data = payload.data ?? {};
const issue = data.issue;
const event = data.event;
const metricAlert = data.metric_alert;
const errorObj = data.error;

const title: string =
  issue?.title ??
  event?.title ??
  data.description_title ??
  metricAlert?.title ??
  errorObj?.title ??
  "(untitled)";
const url: string =
  issue?.permalink ??
  event?.web_url ??
  data.web_url ??
  errorObj?.web_url ??
  issue?.url ??
  event?.url ??
  "";
const level: string = issue?.level ?? event?.level ?? errorObj?.level ?? "";
const culprit: string = issue?.culprit ?? event?.culprit ?? errorObj?.culprit ?? "";
const shortId: string = issue?.shortId ?? "";
const issueId: string = String(issue?.id ?? event?.issue_id ?? errorObj?.issue_id ?? "");
const sentryProject: string =
  issue?.project?.slug ?? event?.project?.slug ?? "";
const triggeredRule: string = data.triggered_rule ?? "";

console.log(
  `[sentry-webhook] ${resource}.${action}${shortId ? ` ${shortId}` : ""}: ${title}${url ? ` (${url})` : ""}`,
);

const summary = {
  resource,
  action,
  title,
  ...(shortId ? { short_id: shortId } : {}),
  ...(issueId ? { issue_id: issueId } : {}),
  ...(sentryProject ? { sentry_project: sentryProject } : {}),
  ...(level ? { level } : {}),
  ...(culprit ? { culprit } : {}),
  ...(triggeredRule ? { triggered_rule: triggeredRule } : {}),
  ...(url ? { url } : {}),
  ...(headers["sentry-hook-timestamp"]
    ? { timestamp: headers["sentry-hook-timestamp"] }
    : {}),
  ...(headers["request-id"] ? { request_id: headers["request-id"] } : {}),
};

if (trigger.extraBool("emit_events", true)) {
  const eventName = `sentry.${resource}.${action}`;
  try {
    await events.emit(eventName, summary);
  } catch (err) {
    console.error(`[sentry-webhook] failed to emit ${eventName}: ${err}`);
  }
}

const agent = trigger.extra("agent");
const actionsRaw = trigger.extra("actions", "created,triggered")!;
const allowedActions =
  actionsRaw === "*"
    ? null
    : new Set(
        actionsRaw
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      );

if (agent && (!allowedActions || allowedActions.has(action))) {
  const lines = [
    `Sentry ${resource} (${action}): ${title}`,
    shortId ? `Issue: ${shortId}` : issueId ? `Issue ID: ${issueId}` : "",
    sentryProject ? `Sentry project: ${sentryProject}` : "",
    level ? `Level: ${level}` : "",
    culprit ? `Culprit: ${culprit}` : "",
    triggeredRule ? `Alert rule: ${triggeredRule}` : "",
    url ? `URL: ${url}` : "",
    "",
    "Use the sentry MCP server to inspect the full stack trace, breadcrumbs, and recent releases, then summarize the root cause and suggested fix.",
  ].filter((line, idx, arr) => line !== "" || (idx > 0 && idx < arr.length - 1));

  try {
    await agents.run(agent, { message: lines.join("\n") });
  } catch (err) {
    console.error(`[sentry-webhook] failed to launch agent ${agent}: ${err}`);
    process.exit(1);
  }
}
