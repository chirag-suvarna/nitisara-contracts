import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import test from "node:test";

import { envText } from "../../src/lib/config/env";
import {
  integrationPlan,
  missingRedisDecision,
  qstashClientProps,
  qstashReceiverProps,
  r2ClientProps,
  redisRestProps,
  sentryNodeOptions,
  supabaseAdminProps,
} from "../../src/lib/config/server-props";
import {
  otpCaptchaOptions,
  turnstileAction,
  turnstileHostname,
  turnstileRemoteIp,
  turnstileSiteKey,
} from "../../src/lib/config/public-props";
import { secretsMatch } from "../../src/lib/cron/secret";
import { API_BODY_LIMIT_BYTES } from "../../src/lib/http/limits";
import { verifyQStashRequest } from "../../src/lib/upstash/qstash-receiver";
import { READY_ENV } from "../fixtures/integration-env";

test("a missing redis token leaves supabase ready and redis absent", () => {
  const env = { ...READY_ENV, UPSTASH_REDIS_REST_TOKEN: "" };
  const plan = integrationPlan(env);
  assert.equal(plan.supabasePublic, true);
  assert.equal(plan.supabaseAdmin, true);
  assert.equal(plan.redis, false);
  assert.equal(redisRestProps(env), null);
});

test("one QStash signing key keeps the client and drops the receiver", () => {
  const env = { ...READY_ENV, QSTASH_NEXT_SIGNING_KEY: undefined };
  assert.deepEqual(qstashClientProps(env), { token: "token-for-test" });
  assert.equal(qstashReceiverProps(env), null);
  assert.equal(integrationPlan(env).qstash, true);
  assert.equal(integrationPlan(env).qstashReceiver, false);
});

test("QStash receiver requires a canonical site origin independently of billing", () => {
  for (const site of [undefined, "http://example.invalid", "https://example.invalid/app", "https://example.invalid?q=1"]) {
    const env = { ...READY_ENV, NEXT_PUBLIC_SITE_URL: site };
    assert.equal(qstashReceiverProps(env), null);
    assert.equal(integrationPlan(env).qstashReceiver, false);
  }
  assert.equal(qstashReceiverProps({ ...READY_ENV, BILLING_MODE: undefined })?.origin, "https://example.invalid");
  assert.equal(qstashReceiverProps({ ...READY_ENV, NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3141" })?.origin, "http://127.0.0.1:3141");
});

test("QStash verifies the configured receiver URL and capped raw body", async () => {
  const props = qstashReceiverProps(READY_ENV);
  assert.ok(props);
  const body = '{ "text": "example" }';
  const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: "Upstash",
    sub: `${props.origin}/api/v1/email`,
    exp: Math.floor(Date.now() / 1000) + 60,
    body: createHash("sha256").update(body).digest("base64url"),
  })).toString("base64url");
  const unsigned = `${header}.${payload}`;
  const signature = `${unsigned}.${createHmac("sha256", props.nextSigningKey).update(unsigned).digest("base64url")}`;
  const request = new Request("http://127.0.0.1:3141/api/v1/email", { method: "POST", body, headers: { "upstash-signature": signature } });

  assert.equal(await verifyQStashRequest(request, "/api/v1/email", props), true);
  assert.equal(await verifyQStashRequest(request, "/api/cron", props), false);
  assert.equal(await verifyQStashRequest(request, "/api/v1/email", { ...props, origin: "https://other.example.invalid" }), false);
  const overLimit = new Request(request.url, {
    method: "POST", body: "x".repeat(API_BODY_LIMIT_BYTES + 1), headers: request.headers,
  });
  assert.equal(await verifyQStashRequest(overLimit, "/api/v1/email", props), false);
  assert.equal(await request.text(), body);
});

test("blank strings are absent and a space is present", () => {
  assert.equal(envText({ TOKEN: "" }, "TOKEN"), null);
  assert.equal(envText({}, "TOKEN"), null);
  assert.equal(envText({ TOKEN: " " }, "TOKEN"), " ");
  const spaced = { ...READY_ENV, UPSTASH_REDIS_REST_TOKEN: " " };
  assert.equal(redisRestProps(spaced)?.token, " ");
  const blank = { ...READY_ENV, NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" };
  assert.equal(supabaseAdminProps(blank), null);
  assert.equal(integrationPlan(blank).supabasePublic, false);
  assert.equal(integrationPlan(blank).supabaseAdmin, false);
});

test("sentry development uses a sample rate of 1 and omits a blank environment", () => {
  const env = { ...READY_ENV, NODE_ENV: "development", SENTRY_ENVIRONMENT: "", SENTRY_RELEASE: "" };
  const options = sentryNodeOptions(env);
  assert.equal(options?.tracesSampleRate, 1);
  assert.equal(options?.environment, undefined);
  assert.equal(options?.release, undefined);
  assert.equal("environment" in (options ?? {}), false);
  assert.equal(integrationPlan(env).tracesSampleRate, 1);
  assert.equal(integrationPlan(env).rateLimit, "skip");
});

test("production localhost is refused and development localhost is kept", () => {
  assert.equal(turnstileHostname("http://localhost", "production"), null);
  assert.equal(turnstileHostname("http://127.0.0.1", "production"), null);
  assert.equal(turnstileHostname("http://[::1]/", "production"), null);
  assert.equal(turnstileHostname("http://localhost", "development"), "localhost");
  assert.equal(turnstileHostname("not a url", "development"), null);
  assert.equal(turnstileHostname("", "production"), null);
  const local = { ...READY_ENV, NEXT_PUBLIC_SITE_URL: "http://localhost" };
  assert.equal(integrationPlan(local).turnstileHost, null);
});

test("r2 requires every credential and uses region auto", () => {
  assert.equal(r2ClientProps({ ...READY_ENV, CLOUDFLARE_R2_SECRET_ACCESS_KEY: "" }), null);
  assert.deepEqual(r2ClientProps(READY_ENV), {
    region: "auto",
    endpoint: "https://example.invalid",
    credentials: { accessKeyId: "access-key", secretAccessKey: "secret-access-key" },
  });
  assert.equal(integrationPlan({ ...READY_ENV, CLOUDFLARE_R2_BUCKET_NAME: "" }).r2Bucket, false);
});

test("turnstile action and remote ip fail closed", () => {
  assert.equal(turnstileAction("bad action"), null);
  assert.equal(turnstileAction("status"), "status");
  assert.equal(turnstileAction("a".repeat(33)), null);
  assert.equal(turnstileAction("a".repeat(32)), "a".repeat(32));
  assert.equal(turnstileSiteKey("site-key", "bad action"), null);
  assert.equal(turnstileSiteKey("", "status"), null);
  assert.equal(turnstileSiteKey("site-key", "status"), "site-key");
  assert.equal(turnstileRemoteIp("unknown"), false);
  assert.equal(turnstileRemoteIp("203.0.113.1"), true);
  assert.equal(turnstileRemoteIp("::1"), true);
  assert.equal(turnstileRemoteIp("1.2.3"), false);
});

test("OTP requires a fresh Turnstile token or an unconfigured nonproduction environment", () => {
  assert.equal(otpCaptchaOptions(null, null, "production"), "unavailable");
  assert.deepEqual(otpCaptchaOptions(null, null, "test"), {});
  assert.deepEqual(otpCaptchaOptions(null, null, "development"), {});
  assert.equal(otpCaptchaOptions("site-key", null, "production"), "required");
  assert.equal(otpCaptchaOptions("site-key", "", "development"), "required");
  assert.equal(otpCaptchaOptions("site-key", "x".repeat(2049), "production"), "required");
  assert.deepEqual(otpCaptchaOptions("site-key", "token-for-test", "production"), { captchaToken: "token-for-test" });
});

test("node env test skips the limiter and unequal secrets do not match", () => {
  const decision = missingRedisDecision("test");
  assert.equal(decision.action, "skip");
  if (decision.action === "skip") {
    assert.equal(decision.limit, 60);
    assert.equal(decision.remaining, 60);
    assert.equal(decision.reset, 0);
  }
  assert.equal(secretsMatch("token-for-test", "token-for-other"), false);
  assert.equal(secretsMatch("short", "token-for-test"), false);
  assert.equal(secretsMatch("", ""), true);
});
