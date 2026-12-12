import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { coreRuntimeReadiness, optionalIntegrationConfiguration, productionReadiness } from "../../src/lib/config/production-readiness";
import { STATIC_JS_FILE_LIMIT, STATIC_JS_TOTAL_LIMIT, staticJsReport } from "../../src/lib/perf/static-assets";
import { EMPTY_ENV, READY_ENV } from "../fixtures/integration-env";

const vercelConfig = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
  functions?: Record<string, { supportsCancellation?: boolean }>;
};

test("Vercel enables request cancellation only for non-persisting PDF routes", () => {
  assert.deepEqual(vercelConfig.functions, {
    "src/app/api/v1/contracts/file/route.ts": { supportsCancellation: true },
    "src/app/api/v1/sla-intake/route.ts": { supportsCancellation: true },
  });
});

test("production readiness reports a complete sandbox configuration without returning values", () => {
  const result = productionReadiness(READY_ENV);
  assert.equal(result.ready, true);
  assert.deepEqual(result.invalid, []);
  assert.equal(JSON.stringify(result).includes("token-for-test"), false);
  assert.equal(JSON.stringify(result).includes("admin@example.invalid"), false);
});

test("missing configuration is grouped by service and only names are returned", () => {
  const result = productionReadiness(EMPTY_ENV);
  assert.equal(result.ready, false);
  assert.ok(result.groups.some((group) => group.service === "Resend" && group.missing.includes("RESEND_API_KEY")));
  assert.ok(result.groups.some((group) => group.service === "Resend" && group.missing.includes("RESEND_TEMPLATE_ID")));
  assert.ok(result.groups.some((group) => group.service === "Stripe sandbox" && group.missing.includes("STRIPE_SECRET_KEY")));
  assert.equal(JSON.stringify(result).includes("token-for-test"), false);
});

test("invalid origin, non-sandbox billing, and illegal slug block production readiness", () => {
  const result = productionReadiness({
    ...READY_ENV,
    NEXT_PUBLIC_SITE_URL: "http://example.invalid",
    BILLING_MODE: "live",
    PROJECT_SLUG: "Illegal_slug",
  });
  assert.equal(result.ready, false);
  assert.ok(result.invalid.some((value) => value.startsWith("NEXT_PUBLIC_SITE_URL")));
  assert.ok(result.invalid.some((value) => value.startsWith("BILLING_MODE")));
  assert.ok(result.invalid.includes("PROJECT_SLUG"));
});

test("checked-in catalogue fixtures cannot be enabled by a Production runtime", () => {
  const result = productionReadiness({ ...READY_ENV, NODE_ENV: "production", VERCEL_ENV: "production", NITISARA_CATALOG_FIXTURES: "1" });
  assert.equal(result.ready, false);
  assert.ok(result.invalid.includes("NITISARA_CATALOG_FIXTURES (fixture catalogue mode is forbidden in Production)"));
});

test("optional provider credentials do not block core runtime readiness and incomplete features remain unavailable", () => {
  const env: Record<string, string> = { ...READY_ENV };
  for (const name of [
    "RESEND_API_KEY", "RESEND_FROM", "RESEND_TEMPLATE_ID", "SENTRY_DSN", "NEXT_PUBLIC_SENTRY_DSN",
    "CRON_SECRET", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID", "PAYPAL_CLIENT_ID",
    "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID", "PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID",
    "QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY",
  ]) env[name] = "";

  assert.equal(productionReadiness(env).ready, false);
  assert.equal(coreRuntimeReadiness(env).ready, true);
  assert.ok(optionalIntegrationConfiguration(env).every((item) => item.status === "NOT APPLICABLE"));

  const partial = optionalIntegrationConfiguration({ ...env, RESEND_API_KEY: "token-for-test" });
  assert.deepEqual(partial.find((item) => item.service === "Resend"), {
    service: "Resend", status: "FAIL", reasonCode: "optional_configuration_incomplete",
  });
  const configured = optionalIntegrationConfiguration({
    ...env,
    RESEND_API_KEY: "token-for-test", RESEND_FROM: "noreply@example.invalid", RESEND_TEMPLATE_ID: "template-fixture",
  });
  assert.deepEqual(configured.find((item) => item.service === "Resend"), {
    service: "Resend", status: "NOT TESTED", reasonCode: "provider_connectivity_not_tested",
  });
});

test("only explicit loopback staging may use HTTP, and Production still requires HTTPS", () => {
  const loopback = productionReadiness({
    ...READY_ENV,
    NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000",
    NITISARA_LOCAL_STAGING: "1",
    VERCEL_ENV: "preview",
  });
  assert.equal(loopback.invalid.some((value) => value.startsWith("NEXT_PUBLIC_SITE_URL")), false);

  for (const env of [
    { ...READY_ENV, NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000" },
    { ...READY_ENV, NEXT_PUBLIC_SITE_URL: "http://example.invalid", NITISARA_LOCAL_STAGING: "1", VERCEL_ENV: "preview" },
    { ...READY_ENV, NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000", NITISARA_LOCAL_STAGING: "1", VERCEL_ENV: "production" },
  ]) {
    const result = productionReadiness(env);
    assert.ok(result.invalid.some((value) => value.startsWith("NEXT_PUBLIC_SITE_URL")));
  }
});

test("MongoDB database name rejects a connection URI without exposing it", () => {
  const result = productionReadiness({
    ...READY_ENV,
    MONGODB_DB: "mongodb+srv://token-for-test@example.invalid/database",
  });
  assert.equal(result.ready, false);
  assert.ok(result.invalid.includes("MONGODB_DB (must be a database name, not a connection URI)"));
  assert.equal(JSON.stringify(result).includes("token-for-test"), false);
});

test("database-managed staff access is not required as environment config and malformed payment plans block readiness", () => {
  const result = productionReadiness({
    ...READY_ENV,
    ADMIN_EMAILS: " , ",
    PAYPAL_MONTHLY_PLAN_ID: "not-a-plan",
  });
  assert.equal(result.invalid.some((value) => value.startsWith("ADMIN_EMAILS")), false);
  assert.ok(result.invalid.some((value) => value.startsWith("PAYPAL_MONTHLY_PLAN_ID")));
});

test("production build preflight refuses invalid configuration before compilation", () => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/build-preflight.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "http://example.invalid" },
    encoding: "utf8",
    timeout: 15_000,
  });
  const output = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert.match(output, /Production build blocked by incomplete configuration/);
  assert.equal(output.includes("http://example.invalid"), false);
});

test("static JavaScript budgets accept exact limits and reject oversized outputs", () => {
  const exact = staticJsReport([
    { path: "first.js", bytes: STATIC_JS_FILE_LIMIT },
    { path: "second.js", bytes: STATIC_JS_FILE_LIMIT },
    { path: "third.js", bytes: STATIC_JS_TOTAL_LIMIT - STATIC_JS_FILE_LIMIT * 2 },
  ]);
  assert.equal(exact.exceeded.length, 0);
  assert.equal(exact.totalBytes, STATIC_JS_TOTAL_LIMIT);

  const tooLarge = staticJsReport([{ path: "large.js", bytes: STATIC_JS_FILE_LIMIT + 1 }]);
  assert.deepEqual(tooLarge.exceeded, ["large.js exceeds 750 KiB"]);
  assert.deepEqual(staticJsReport([]).exceeded, ["no JavaScript assets found"]);
});
