import assert from "node:assert/strict";
import test from "node:test";

import { envText } from "../../src/lib/config/env";
import {
  resendEmailProps,
  integrationPlan,
  missingRedisDecision,
  RATE_LIMIT_WINDOW,
  sentryNodeOptions,
  SUPABASE_ADMIN_AUTH,
} from "../../src/lib/config/server-props";
import { DEFAULT_PROJECT_SLUG, rateLimitPrefix } from "../../src/lib/config/slug";
import { bearerValue, secretsMatch } from "../../src/lib/cron/secret";
import { cronMonitor } from "../../src/lib/cron/monitor";
import { siteverifyRequestBody } from "../../src/lib/cloudflare/turnstile-request";
import { EMPTY_ENV, EMPTY_PLAN, READY_ENV, READY_PLAN } from "../fixtures/integration-env";
import { samePlan } from "../fixtures/measure-plan";

test("a complete fixture resolves every integration without returning secret values", () => {
  const plan = integrationPlan(READY_ENV);
  assert.equal(samePlan(plan, READY_PLAN), true);
  assert.equal(plan.poolMax, 5);
  assert.equal(plan.tracesSampleRate, 0.1);
  assert.equal(plan.turnstileHost, "example.invalid");
  assert.equal(plan.rateLimit, "unavailable");

  const encoded = JSON.stringify(plan);
  assert.equal(encoded.includes("token-for-test"), false);
  assert.equal(encoded.includes("service-role-key"), false);
  assert.equal(encoded.includes("secret-access-key"), false);
  assert.equal(encoded.includes("publishable-key"), false);
  assert.equal(encoded.includes("mongodb://"), false);
});

test("an empty env keeps the pool size and skips the limiter", () => {
  const plan = integrationPlan(EMPTY_ENV);
  assert.equal(samePlan(plan, EMPTY_PLAN), true);
  assert.equal(plan.turnstileHost, null);
  assert.equal(missingRedisDecision(undefined).action, "skip");
  assert.equal(missingRedisDecision("production").action, "unavailable");
});

test("Turnstile Siteverify body contains only the secret and response token", () => {
  const body = siteverifyRequestBody("token-for-test", "token-for-test");
  assert.deepEqual([...body.entries()], [
    ["secret", "token-for-test"],
    ["response", "token-for-test"],
  ]);
  assert.equal(body.has("remoteip"), false);
});

test("Resend email props require sender and API key without returning other secrets", () => {
  const resend = resendEmailProps(READY_ENV);
  assert.deepEqual(resend, {
    from: "status@example.invalid",
    apiKey: "token-for-test",
    templateId: "00000000-0000-4000-8000-000000000000",
  });
  assert.equal(resendEmailProps({ ...READY_ENV, RESEND_API_KEY: "" }), null);
  assert.equal(resendEmailProps({ ...READY_ENV, RESEND_TEMPLATE_ID: "" }), null);
});

test("sentry node options keep a non-empty environment and the shared rate", () => {
  const options = sentryNodeOptions(READY_ENV);
  assert.deepEqual(options, {
    dsn: "https://example.invalid/1",
    tracesSampleRate: 0.1,
    environment: "test",
    release: "v1",
  });
});

test("admin auth, rate-limit window, cron monitor, and bearer match stay shared", () => {
  assert.equal(SUPABASE_ADMIN_AUTH.persistSession, false);
  assert.equal(SUPABASE_ADMIN_AUTH.autoRefreshToken, false);
  assert.equal(rateLimitPrefix(DEFAULT_PROJECT_SLUG), "contractgenerate:ratelimit");
  assert.equal(RATE_LIMIT_WINDOW, "1 m");
  const monitor = cronMonitor(DEFAULT_PROJECT_SLUG);
  assert.equal(monitor.slug, "contractgenerate-cron");
  assert.equal(monitor.schedule.value, "0 0 * * *");
  assert.equal(monitor.checkinMargin, 5);
  assert.equal(monitor.maxRuntime, 1);
  assert.equal(monitor.timezone, "UTC");
  assert.equal(bearerValue("Bearer token-for-test"), "token-for-test");
  assert.equal(bearerValue("Bearer"), "");
  assert.equal(bearerValue(null), "");
  assert.equal(secretsMatch("token-for-test", "token-for-test"), true);
  assert.equal(envText(READY_ENV, "RESEND_FROM"), "status@example.invalid");
});
