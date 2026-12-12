import { loadEnvConfig } from "@next/env";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { MongoClient } from "mongodb";

import { envText, siteOrigin } from "../src/lib/config/env";
import { productionReadiness } from "../src/lib/config/production-readiness";
import { isHealthResponse } from "../src/lib/config/health-response";
import { parseProjectStoreName, projectStoreName } from "../src/lib/config/infra-names";
import { sentryCliProjectStatus, sentryManagementMode } from "../src/lib/config/sentry-check";
import { runSentryBeforeProviderChecks } from "../src/lib/config/sentry-check";
import { projectSlug, projectSlugLabel } from "../src/lib/config/slug";
import { stripeWebhookEndpointReady } from "../src/lib/billing/webhook-events";
import { emailSenderDomain } from "../src/lib/email/message";
import { mongoPoolOptions } from "../src/lib/mongo/options";
import { r2BucketName, r2ClientProps, redisRestProps, resendEmailProps } from "../src/lib/config/server-props";
import { supabasePublicProps } from "../src/lib/config/public-props";
import { missingEnvironmentExampleNames } from "./env-contract";
import { runSentryCli } from "./sentry-cli";
import { readStagingIntegrationEnvironment } from "./staging-integration-config";
import { fetchHealthResponse } from "./health-probe";
import {
  fetchReadOnlyProbe,
  inspectR2BucketReadOnly,
  providerProbeStatuses,
  summarizeSupabaseAuthSettings,
  type ProviderProbeStatuses,
} from "./infra-readonly";
import { STAGING_PROVIDER_KEYS } from "./staging-integration-config";

type Check = { service: string; ok: boolean | null; detail: string; statuses?: ProviderProbeStatuses };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function logCheck(check: Check): void {
  const state = check.ok === null ? "SKIP" : check.ok ? "PASS" : "FAIL";
  console.log(`${state} ${check.service}: ${check.detail}`);
  if (check.statuses) console.log(`INFO ${check.service} qualification: ${JSON.stringify(check.statuses)}`);
}

async function fetchOk(url: string, init: RequestInit): Promise<Response | null> {
  return fetchReadOnlyProbe(url, init);
}

function connectionStatus(response: Response | null): ProviderProbeStatuses {
  return providerProbeStatuses({
    configuration: "PASS",
    credentials: response?.ok ? "PASS"
      : response && [401, 403].includes(response.status) ? "FAIL" : "NOT TESTED",
    connectivity: response ? "PASS" : "FAIL",
    readOnlyMetadata: response && !response.ok ? "FAIL" : "NOT TESTED",
  });
}

async function checkSupabase(): Promise<Check> {
  const props = supabasePublicProps(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (!props) return { service: "Supabase Auth", ok: false, detail: "missing public project configuration", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const response = await fetchOk(`${props.url}/auth/v1/settings`, { headers: { apikey: props.publishableKey } });
  if (!response?.ok) return { service: "Supabase Auth", ok: false, detail: "settings endpoint is unreachable or rejected the configured key", statuses: connectionStatus(response) };
  try {
    const auth = summarizeSupabaseAuthSettings(await response.json());
    if (!auth.valid) return {
      service: "Supabase Auth", ok: false, detail: "settings response was invalid",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }),
    };
    const missing = auth.missingRequiredOAuthProviders.map((name) => `${name} OAuth`);
    return {
      service: "Supabase Auth",
      ok: missing.length === 0,
      detail: `settings reachable; enabled OAuth: ${auth.enabledOAuthProviders.join(", ") || "none"}; SMS provider ${auth.smsProviderConfigured ? "configured" : "not configured (optional)"}; email delivery is not verified by this endpoint${missing.length ? `; needs ${missing.join(", ")}` : ""}`,
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "PASS" }),
    };
  } catch {
    return { service: "Supabase Auth", ok: false, detail: "settings response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
  }
}

async function checkRedis(): Promise<Check> {
  const props = redisRestProps(process.env);
  if (!props) return { service: "Upstash Redis", ok: false, detail: "missing REST configuration", statuses: providerProbeStatuses({ configuration: "FAIL", readOnlyMetadata: "NOT APPLICABLE" }) };
  const response = await fetchOk(props.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${props.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["PING"]),
  });
  if (!response?.ok) return { service: "Upstash Redis", ok: false, detail: "PING failed", statuses: { ...connectionStatus(response), readOnlyMetadata: "NOT APPLICABLE" } };
  try {
    const result = record(await response.json());
    const healthy = result?.result === "PONG";
    return {
      service: "Upstash Redis", ok: healthy, detail: healthy ? "PING returned PONG" : "unexpected PING response",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: healthy ? "PASS" : "FAIL", readOnlyMetadata: "NOT APPLICABLE" }),
    };
  } catch {
    return { service: "Upstash Redis", ok: false, detail: "PING response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "FAIL", readOnlyMetadata: "NOT APPLICABLE" }) };
  }
}

async function checkMongo(): Promise<Check> {
  const uri = envText(process.env, "MONGODB_URI");
  const database = envText(process.env, "MONGODB_DB");
  if (!uri || !database) return { service: "MongoDB", ok: false, detail: "missing connection or database name", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const client = new MongoClient(uri, mongoPoolOptions());
  let pinged = false;
  let topologyRead = false;
  try {
    await client.connect();
    await client.db(database).command({ ping: 1 });
    pinged = true;
    const hello = await client.db("admin").command({ hello: 1 }) as { setName?: unknown; msg?: unknown };
    topologyRead = true;
    const transactional = typeof hello.setName === "string" || hello.msg === "isdbgrid";
    return {
      service: "MongoDB",
      ok: transactional,
      detail: transactional ? "connected; replica set or sharded topology supports transactions" : "connected, but topology does not support required transactions",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "PASS" }),
    };
  } catch {
    return {
      service: "MongoDB", ok: false, detail: "connection or ping failed",
      statuses: providerProbeStatuses({
        configuration: "PASS", credentials: pinged ? "PASS" : "NOT TESTED",
        connectivity: pinged ? "PASS" : "FAIL", readOnlyMetadata: topologyRead ? "PASS" : "NOT TESTED",
      }),
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function checkR2(): Promise<Check> {
  const props = r2ClientProps(process.env);
  const bucket = r2BucketName(process.env);
  const holder: { client: S3Client | null } = { client: null };
  const result = await inspectR2BucketReadOnly({
    endpoint: props?.endpoint ?? "",
    bucket: bucket ?? "",
    credentialsConfigured: Boolean(props?.credentials.accessKeyId && props.credentials.secretAccessKey),
    headBucket: async (command) => {
      if (!props) throw new Error("R2 configuration unavailable");
      holder.client ??= new S3Client(props);
      return holder.client.send(command);
    },
  });
  holder.client?.destroy();
  return { service: "R2", ok: result.ok, detail: result.detail, statuses: result.statuses };
}

async function checkResend(): Promise<Check> {
  const props = resendEmailProps(process.env);
  if (!props) return { service: "Resend", ok: false, detail: "missing API key, sender, or template ID", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const response = await fetchOk("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${props.apiKey}` } });
  if (!response?.ok) return { service: "Resend", ok: false, detail: "domain lookup failed", statuses: connectionStatus(response) };
  try {
    const payload = record(await response.json());
    const data: unknown[] = Array.isArray(payload?.data) ? payload.data : [];
    const senderDomain = emailSenderDomain(props.from);
    if (!senderDomain) return { service: "Resend", ok: false, detail: "configured sender address is invalid", statuses: providerProbeStatuses({ configuration: "FAIL", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
    const verified = data.some((item) => {
      const domain = record(item);
      return typeof domain?.name === "string" && domain.name.toLowerCase() === senderDomain && domain.status === "verified";
    });
    if (!verified) return { service: "Resend", ok: false, detail: "sender domain is not verified for this API key", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };

    const templateResponse = await fetchOk(`https://api.resend.com/templates/${encodeURIComponent(props.templateId)}`, {
      headers: { Authorization: `Bearer ${props.apiKey}` },
    });
    if (!templateResponse?.ok) return { service: "Resend", ok: false, detail: "template lookup failed", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: templateResponse ? "PASS" : "FAIL", readOnlyMetadata: "FAIL" }) };
    const template = record(await templateResponse.json());
    const variableRows: unknown[] = Array.isArray(template?.variables) ? template.variables : [];
    const variables = variableRows.map(record).map((item) => item?.key);
    const required = ["SUBJECT", "EYEBROW", "TITLE", "MESSAGE", "APP_NAME", "APP_URL"];
    const ready = template?.id === props.templateId
      && template.status === "published"
      && template.from === props.from
      && required.every((name) => variables.includes(name));
    return {
      service: "Resend",
      ok: ready,
      detail: ready
        ? "sender domain is verified; configured template is published with the required variables"
        : "sender domain is verified, but the configured template is unpublished or its sender/variables do not match",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: ready ? "PASS" : "FAIL" }),
    };
  } catch {
    return { service: "Resend", ok: false, detail: "domain or template response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
  }
}

async function checkStripe(): Promise<Check> {
  const key = envText(process.env, "STRIPE_SECRET_KEY");
  if (!key) return { service: "Stripe sandbox", ok: false, detail: "missing API key", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const headers = { Authorization: `Bearer ${key}` };
  const response = await fetchOk("https://api.stripe.com/v1/account", { headers });
  if (!response?.ok) return { service: "Stripe sandbox", ok: false, detail: "account API rejected the key or is unreachable", statuses: connectionStatus(response) };
  const origin = siteOrigin(process.env);
  if (!origin) return {
    service: "Stripe sandbox", ok: null, detail: "credentials accepted; webhook target cannot be checked without NEXT_PUBLIC_SITE_URL",
    statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS" }),
  };
  const endpointsResponse = await fetchOk("https://api.stripe.com/v1/webhook_endpoints?limit=100", { headers });
  if (!endpointsResponse?.ok) return {
    service: "Stripe sandbox", ok: false, detail: "webhook endpoint lookup failed",
    statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: endpointsResponse ? "PASS" : "FAIL", readOnlyMetadata: "FAIL" }),
  };
  try {
    const payload = record(await endpointsResponse.json());
    const endpoints: unknown[] = Array.isArray(payload?.data) ? payload.data : [];
    const expectedUrl = `${origin}/api/v1/billing/webhook/stripe`;
    const endpoint = endpoints.find((item) => stripeWebhookEndpointReady(item, expectedUrl));
    return {
      service: "Stripe sandbox", ok: Boolean(endpoint),
      detail: endpoint ? "credentials accepted; test-mode webhook version and events match" : "credentials accepted but the test-mode app webhook URL, API version, or required events do not match",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: endpoint ? "PASS" : "FAIL" }),
    };
  } catch {
    return { service: "Stripe sandbox", ok: false, detail: "webhook endpoint response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
  }
}

async function checkRazorpay(): Promise<Check> {
  const key = envText(process.env, "RAZORPAY_KEY_ID");
  const secret = envText(process.env, "RAZORPAY_KEY_SECRET");
  if (!key || !secret) return { service: "Razorpay sandbox", ok: false, detail: "missing API credentials", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const authorization = `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
  const response = await fetchOk("https://api.razorpay.com/v1/plans?count=1", { headers: { Authorization: authorization, Accept: "application/json" } });
  return {
    service: "Razorpay sandbox",
    ok: response?.ok ? null : false,
    detail: response?.ok
      ? "plans API accepted the credentials; merchant webhook registration must be checked in the Razorpay Dashboard"
      : "plans API rejected the credentials or is unreachable",
    statuses: response?.ok
      ? providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "PASS" })
      : connectionStatus(response),
  };
}

async function checkPayPal(): Promise<Check> {
  const id = envText(process.env, "PAYPAL_CLIENT_ID");
  const secret = envText(process.env, "PAYPAL_CLIENT_SECRET");
  if (!id || !secret) return { service: "PayPal sandbox", ok: false, detail: "missing API credentials", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const authorization = `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
  const response = await fetchOk("https://api-m.sandbox.paypal.com/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!response?.ok) return { service: "PayPal sandbox", ok: false, detail: "sandbox token request rejected the credentials or is unreachable", statuses: connectionStatus(response) };
  try {
    const token = record(await response.json())?.access_token;
    if (typeof token !== "string" || token.length === 0) return {
      service: "PayPal sandbox", ok: false, detail: "sandbox token response was invalid",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }),
    };
    const webhookId = envText(process.env, "PAYPAL_WEBHOOK_ID");
    const origin = siteOrigin(process.env);
    if (!webhookId || !origin) return {
      service: "PayPal sandbox", ok: null, detail: "credentials accepted; webhook target cannot be checked without webhook ID and app origin",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS" }),
    };
    const webhookResponse = await fetchOk(`https://api-m.sandbox.paypal.com/v1/notifications/webhooks/${encodeURIComponent(webhookId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!webhookResponse?.ok) return {
      service: "PayPal sandbox", ok: false, detail: "webhook lookup failed",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: webhookResponse ? "PASS" : "FAIL", readOnlyMetadata: "FAIL" }),
    };
    const webhook = record(await webhookResponse.json());
    const events: unknown[] = Array.isArray(webhook?.event_types) ? webhook.event_types : [];
    const target = `${origin}/api/v1/billing/webhook/paypal`;
    const required = ["CHECKOUT.ORDER.APPROVED", "CHECKOUT.PAYMENT-APPROVAL.REVERSED", "PAYMENT.CAPTURE.COMPLETED", "PAYMENT.CAPTURE.DENIED", "PAYMENT.CAPTURE.DECLINED", "BILLING.SUBSCRIPTION.ACTIVATED", "BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.EXPIRED", "BILLING.SUBSCRIPTION.SUSPENDED", "BILLING.SUBSCRIPTION.PAYMENT.FAILED", "PAYMENT.SALE.COMPLETED", "CUSTOMER.DISPUTE.RESOLVED", "PAYMENT.SALE.REFUNDED", "PAYMENT.SALE.REVERSED", "PAYMENT.CAPTURE.REFUNDED", "PAYMENT.CAPTURE.REVERSED"];
    const names = events.map(record).map((event) => event?.name);
    const configured = webhook?.url === target && required.every((event) => names.includes(event));
    return {
      service: "PayPal sandbox", ok: configured,
      detail: configured ? "credentials accepted; webhook URL and event subscriptions match" : "credentials accepted but webhook URL or required event subscriptions do not match",
      statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: configured ? "PASS" : "FAIL" }),
    };
  } catch {
    return { service: "PayPal sandbox", ok: false, detail: "sandbox token response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
  }
}

async function checkSentry(): Promise<Check> {
  const token = envText(process.env, "SENTRY_AUTH_TOKEN");
  const organization = envText(process.env, "SENTRY_ORG");
  const project = envText(process.env, "SENTRY_PROJECT");
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) return { service: "Sentry", ok: false, detail: "PROJECT_SLUG is invalid", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const expectedName = `${projectSlugLabel(slug)} Contracts`;
  const managementMode = sentryManagementMode(token, organization, project);
  if (managementMode === "api" && token && organization && project) {
    const url = `https://sentry.io/api/0/projects/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/`;
    const response = await fetchOk(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response?.ok) return { service: "Sentry", ok: false, detail: "configured project API token was rejected or the project is unreachable", statuses: connectionStatus(response) };
    try {
      const ready = record(await response.json())?.name === expectedName;
      return {
        service: "Sentry", ok: ready,
        detail: ready ? "project API accepted credentials and display name matches PROJECT_SLUG" : "project is reachable but its display name does not match PROJECT_SLUG",
        statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: ready ? "PASS" : "FAIL" }),
      };
    } catch {
      return { service: "Sentry", ok: false, detail: "project response was invalid", statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: "FAIL" }) };
    }
  }
  if (managementMode === "cli" && organization && project) {
    try {
      const result = await runSentryCli(["project", "view", `${organization}/${project}`, "--fresh", "--json", "--fields", "slug,name"]);
      if (result.error || result.status !== 0) throw new Error("Sentry CLI verification failed");
      const payload: unknown = JSON.parse(result.stdout ?? "");
      const projects: unknown[] = Array.isArray(payload) ? payload : [payload];
      const match = projects.map(record).find((item) => item?.slug === project);
      const status = sentryCliProjectStatus(match?.name, expectedName);
      return {
        service: "Sentry", ...status,
        statuses: providerProbeStatuses({ configuration: "PASS", credentials: "PASS", connectivity: "PASS", readOnlyMetadata: status.ok ? "PASS" : "FAIL" }),
      };
    } catch {
      // CLI verification is indeterminate without a usable local login; the API token path remains available in CI.
    }
  }
  if (token) return { service: "Sentry", ok: false, detail: "SENTRY_ORG and SENTRY_PROJECT are required to verify the configured API token", statuses: providerProbeStatuses({ configuration: "FAIL" }) };
  const configured = Boolean(envText(process.env, "SENTRY_DSN") && envText(process.env, "NEXT_PUBLIC_SENTRY_DSN"));
  return {
    service: "Sentry", ok: configured ? null : false,
    detail: configured ? "DSNs are configured; no authenticated project identity was available" : "Sentry project identity or management authentication is unavailable",
    statuses: providerProbeStatuses({ configuration: configured ? "PASS" : "FAIL" }),
  };
}

function checkStoreNames(): Check {
  const slug = projectSlug(envText(process.env, "PROJECT_SLUG"));
  const database = envText(process.env, "MONGODB_DB");
  const bucket = r2BucketName(process.env);
  if (!slug || !database || !bucket) return { service: "store naming", ok: null, detail: "skipped until project and store names are configured" };
  const databaseParts = parseProjectStoreName(database);
  const bucketParts = parseProjectStoreName(bucket);
  if (!databaseParts || !bucketParts || databaseParts.environment !== bucketParts.environment
    || databaseParts.slug !== slug || bucketParts.slug !== slug || database !== projectStoreName(slug, databaseParts.environment)
    || bucket !== projectStoreName(slug, databaseParts.environment)) {
    return { service: "store naming", ok: false, detail: "MongoDB and R2 must both use <PROJECT_SLUG>-<environment>; unsupported or legacy names need a reviewed manual migration" };
  }
  return { service: "store naming", ok: true, detail: "MongoDB and R2 names match PROJECT_SLUG and environment" };
}

async function main(): Promise<void> {
  const stagingLive = process.argv.includes("--live-staging");
  const live = process.argv.includes("--live") || stagingLive;
  if (stagingLive) {
    const names = await readFile(path.join(process.cwd(), ".env.example"), "utf8");
    for (const [, name] of names.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)) process.env[name] = "";
    for (const name of STAGING_PROVIDER_KEYS) process.env[name] = "";
    Object.assign(process.env, await readStagingIntegrationEnvironment(process.cwd()));
    console.log("INFO staging-only live check uses private local staging settings and read-only provider probes; no message or payment is sent.");
  } else if (live) {
    loadEnvConfig(process.cwd());
  }
  const readiness = productionReadiness(process.env);
  const envExampleMissing = missingEnvironmentExampleNames(process.cwd());
  const storeNames = checkStoreNames();
  logCheck(storeNames);
  if (envExampleMissing.length > 0) {
    logCheck({ service: "environment template", ok: false, detail: `.env.example missing ${envExampleMissing.join(", ")}` });
  } else {
    console.log("PASS source environment references are listed in .env.example");
  }
  for (const group of readiness.groups) {
    if (group.missing.length > 0) logCheck({ service: group.service, ok: false, detail: `missing ${group.missing.join(", ")}` });
  }
  for (const invalid of readiness.invalid) logCheck({ service: "configuration", ok: false, detail: invalid });
  if (readiness.ready) console.log("PASS environment names and formats are complete");
  if (!live) {
    console.log("Static check only. Use pnpm infra:check:live for bounded read-only provider checks.");
    if (!readiness.ready || envExampleMissing.length > 0 || storeNames.ok === false) process.exitCode = 1;
    return;
  }

  const origin = siteOrigin(process.env);
  const providerChecks: (() => Promise<Check>)[] = [checkSupabase, checkRedis, checkMongo, checkR2, checkResend, checkStripe, checkRazorpay, checkPayPal];
  if (origin) providerChecks.push(async () => {
    const response = await fetchHealthResponse(`${origin}/api/health`);
    const contentType = response?.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    let payload: unknown = null;
    if (response?.ok && contentType === "application/json") {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }
    const healthy = isHealthResponse(payload, projectSlug(process.env.PROJECT_SLUG));
    return {
      service: "application health",
      ok: healthy,
      detail: healthy ? "configured origin returned project JSON liveness" : "configured origin did not return the expected project JSON liveness response",
    };
  });
  const checks = await runSentryBeforeProviderChecks(checkSentry, providerChecks);
  for (const check of checks) logCheck(check);
  if (!readiness.ready || envExampleMissing.length > 0 || storeNames.ok === false || checks.some((check) => check.ok === false)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  if (process.argv.includes("--live-staging")) {
    console.error("BLOCKED staging provider check: configuration is missing, malformed, contaminated, or unapproved; no provider calls were made.");
  } else {
    const frame = error instanceof Error ? error.stack?.split("\n").find((line) => /(?:scripts|src)\/[^:()]+\.ts:\d+:\d+/u.test(line)) : undefined;
    const location = frame?.match(/((?:scripts|src)\/[^:()]+\.ts):(\d+):\d+/u);
    const safeLocation = location ? ` at ${location[1]}:${location[2]}` : "";
    console.error(`Infrastructure check failed unexpectedly${safeLocation}; no provider response or secret values were printed.`);
  }
  process.exitCode = 1;
});
