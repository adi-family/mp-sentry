import { createHmac, timingSafeEqual } from "node:crypto";

const payloadFile = process.env.ADI_PAYLOAD_FILE;
const headersFile = process.env.ADI_HEADERS_FILE;

const rawBytes = payloadFile
  ? new Uint8Array(await Bun.file(payloadFile).arrayBuffer())
  : new TextEncoder().encode(process.env.ADI_PAYLOAD ?? "");

if (rawBytes.length === 0 && !headersFile) {
  console.log("[sentry-webhook] empty payload (manual test fire) — nothing to process");
  process.exit(0);
}

const rawHeaders: Record<string, string> = headersFile
  ? JSON.parse(await Bun.file(headersFile).text())
  : {};
const headers: Record<string, string> = {};
for (const [key, value] of Object.entries(rawHeaders)) {
  headers[key.toLowerCase()] = value;
}

const secretVar = (process.env.ADI_CLIENT_SECRET_ENV || "SENTRY_CLIENT_SECRET").trim();
const clientSecret = secretVar ? process.env[secretVar] : undefined;
const signature = headers["sentry-hook-signature"]?.trim().toLowerCase();

if (clientSecret) {
  if (!signature) {
    console.error("[sentry-webhook] missing Sentry-Hook-Signature header");
    process.exit(1);
  }
  const expected = createHmac("sha256", clientSecret).update(rawBytes).digest("hex");
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    console.error("[sentry-webhook] invalid Sentry-Hook-Signature");
    process.exit(1);
  }
} else {
  console.warn(
    `[sentry-webhook] ${secretVar} is not set — skipping Sentry-Hook-Signature verification`,
  );
}

const rawText = new TextDecoder().decode(rawBytes);
let payload: Record<string, any>;
try {
  payload = JSON.parse(rawText);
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

const emitEvents =
  (process.env.ADI_EMIT_EVENTS ?? "true").trim().toLowerCase() !== "false";
if (emitEvents) {
  const eventName = `sentry.${resource}.${action}`;
  const proc = Bun.spawnSync(
    ["adi-mono", "events", "emit", eventName, "--payload", JSON.stringify(summary)],
    { stdout: "inherit", stderr: "inherit" },
  );
  if (proc.exitCode !== 0) {
    console.error(
      `[sentry-webhook] failed to emit ${eventName} (exit ${proc.exitCode})`,
    );
  }
}

const agent = (process.env.ADI_AGENT ?? "").trim();
const actionsRaw = (process.env.ADI_ACTIONS ?? "created,triggered").trim();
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

  const proc = Bun.spawnSync(
    ["adi-mono", "agents", "run", agent, "--message", lines.join("\n")],
    { stdout: "inherit", stderr: "inherit" },
  );
  if (proc.exitCode !== 0) {
    console.error(
      `[sentry-webhook] failed to launch agent ${agent} (exit ${proc.exitCode})`,
    );
    process.exit(proc.exitCode || 1);
  }
}
