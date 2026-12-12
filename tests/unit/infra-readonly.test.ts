import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { HeadBucketCommand } from "@aws-sdk/client-s3";
import {
  cloudflareR2EndpointHost,
  fetchReadOnlyProbe,
  inspectR2BucketReadOnly,
  isAllowedReadOnlyProbeRequest,
  providerProbeStatuses,
  summarizeSupabaseAuthSettings,
} from "../../scripts/infra-readonly";

const accountId = "0123456789abcdef0123456789abcdef";
const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

test("static infrastructure check never loads dotenv values", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "contractgenerate-infra-static-"));
  const script = fileURLToPath(new URL("../../scripts/check-infra.ts", import.meta.url));
  const tsxCli = fileURLToPath(new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url));

  try {
    await mkdir(path.join(root, "src"));
    await mkdir(path.join(root, "scripts"));
    await writeFile(path.join(root, ".env.example"), "\n");
    await writeFile(path.join(root, ".env.local"), [
      "PROJECT_SLUG=nitisara",
      "MONGODB_DB=nitisara-staging",
      "CLOUDFLARE_R2_BUCKET_NAME=nitisara-staging",
      "\n",
    ].join("\n"));

    const result = spawnSync(process.execPath, [tsxCli, script], {
      cwd: root,
      env: { HOME: tmpdir(), NODE_ENV: "test", PATH: process.env.PATH ?? "" },
      encoding: "utf8",
      timeout: 20_000,
    });
    const output = `${result.stdout}\n${result.stderr}`;

    assert.equal(result.error, undefined);
    assert.match(output, /SKIP store naming: skipped until project and store names are configured/u);
    assert.doesNotMatch(output, /nitisara-staging/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("provider probe results expose independent fail-closed gate statuses", () => {
  assert.deepEqual(providerProbeStatuses({ configuration: "PASS", connectivity: "FAIL" }), {
    configuration: "PASS",
    environmentIdentity: "NOT TESTED",
    credentials: "NOT TESTED",
    connectivity: "FAIL",
    readOnlyMetadata: "NOT TESTED",
    writeQualification: "NOT TESTED",
    cleanup: "NOT APPLICABLE",
  });
});

test("Supabase preflight does not require the optional SMS provider", () => {
  const summary = summarizeSupabaseAuthSettings({
    external: { google: true, azure: true, apple: true },
  });
  assert.deepEqual(summary, {
    valid: true,
    enabledOAuthProviders: ["google", "azure", "apple"],
    missingRequiredOAuthProviders: [],
    smsProviderConfigured: false,
  });

  const incomplete = summarizeSupabaseAuthSettings({
    external: { google: true, azure: false, apple: true },
  });
  assert.equal(incomplete.valid, true);
  assert.deepEqual(incomplete.missingRequiredOAuthProviders, ["azure"]);
  assert.equal(incomplete.smsProviderConfigured, false);

  const smsConfigured = summarizeSupabaseAuthSettings({
    external: { google: true, azure: true, apple: true },
    sms_provider: "twilio",
  });
  assert.equal(smsConfigured.valid, true);
  assert.equal(smsConfigured.smsProviderConfigured, true);
});

test("malformed Supabase Auth settings fail metadata validation without treating SMS as required", () => {
  const absentOAuthFields = summarizeSupabaseAuthSettings({ external: {}, sms_provider: null });
  assert.equal(absentOAuthFields.valid, true);
  assert.deepEqual(absentOAuthFields.missingRequiredOAuthProviders, ["google", "azure", "apple"]);
  assert.equal(absentOAuthFields.smsProviderConfigured, false);

  for (const malformed of [
    null,
    [],
    "settings",
    {},
    { external: [] },
    { external: { google: true, azure: "true", apple: true } },
    { external: { google: true, azure: true, apple: true }, sms_provider: { name: "twilio" } },
  ]) {
    const summary = summarizeSupabaseAuthSettings(malformed);
    assert.equal(summary.valid, false);
    assert.deepEqual(summary.enabledOAuthProviders, []);
    assert.deepEqual(summary.missingRequiredOAuthProviders, ["google", "azure", "apple"]);
    assert.equal(summary.smsProviderConfigured, false);
  }
});

test("live R2 probe performs only a bucket HEAD and labels object permissions untested", async () => {
  const operations: string[] = [];
  const result = await inspectR2BucketReadOnly({
    endpoint,
    bucket: "synthetic-staging-bucket",
    credentialsConfigured: true,
    headBucket: async (command) => {
      assert.ok(command instanceof HeadBucketCommand);
      assert.equal(command.input.Bucket, "synthetic-staging-bucket");
      operations.push(command.constructor.name);
    },
  });

  assert.deepEqual(operations, ["HeadBucketCommand"]);
  assert.equal(result.ok, true);
  assert.equal(result.statuses.configuration, "PASS");
  assert.equal(result.statuses.credentials, "PASS");
  assert.equal(result.statuses.environmentIdentity, "NOT TESTED");
  assert.equal(result.statuses.writeQualification, "NOT TESTED");
  assert.equal(result.statuses.cleanup, "NOT APPLICABLE");
  assert.match(result.detail, /write\/read permissions were not tested/u);
});

test("malformed or non-Cloudflare endpoints fail before the R2 client is called", async () => {
  assert.equal(cloudflareR2EndpointHost(endpoint), `${accountId}.r2.cloudflarestorage.com`);
  assert.equal(cloudflareR2EndpointHost("http://example.invalid"), null);
  assert.equal(cloudflareR2EndpointHost("https://example.invalid"), null);
  let calls = 0;
  const result = await inspectR2BucketReadOnly({
    endpoint: "https://example.invalid",
    bucket: "staging-bucket",
    credentialsConfigured: true,
    headBucket: async () => { calls += 1; },
  });
  assert.equal(result.ok, false);
  assert.equal(result.statuses.configuration, "FAIL");
  assert.equal(result.statuses.connectivity, "NOT TESTED");
  assert.equal(calls, 0);
});

test("infrastructure fetch policy permits only metadata reads and exact non-mutating protocol calls", () => {
  assert.equal(isAllowedReadOnlyProbeRequest("https://project.supabase.co/auth/v1/settings", {
    headers: { apikey: "token-for-test" },
  }), true);
  assert.equal(isAllowedReadOnlyProbeRequest("https://db-region.upstash.io/", {
    method: "POST", body: '["PING"]', headers: { Authorization: "Bearer token-for-test" },
  }), true);
  assert.equal(isAllowedReadOnlyProbeRequest("https://db-region.upstash.io/", {
    method: "POST", body: '["SET","qualification-key","value"]',
  }), false);
  assert.equal(isAllowedReadOnlyProbeRequest("https://api-m.sandbox.paypal.com/v1/oauth2/token", {
    method: "POST", body: "grant_type=client_credentials",
  }), true);
  assert.equal(isAllowedReadOnlyProbeRequest("https://api.stripe.com/v1/webhook_endpoints?limit=100", {
    headers: { Authorization: "Bearer token-for-test" },
  }), true);
  assert.equal(isAllowedReadOnlyProbeRequest("https://api.stripe.com:8443/v1/account", {
    headers: { Authorization: "Bearer token-for-test" },
  }), false);
  assert.equal(isAllowedReadOnlyProbeRequest("https://api.stripe.com/v1/account?next=https://attacker.example", {
    headers: { Authorization: "Bearer token-for-test" },
  }), false);
  for (const [url, method, body] of [
    ["https://api.resend.com/emails", "POST", "{}"],
    ["https://qstash.upstash.io/v2/publish/example.invalid", "POST", "{}"],
    ["https://api.stripe.com/v1/payment_intents", "POST", "amount=1"],
    ["https://r2.example.invalid/bucket/key", "PUT", "synthetic"],
    ["https://api.razorpay.com/v1/payments/pay_example/capture", "POST", "{}"],
    ["https://attacker.example/auth/v1/settings", "GET", ""],
  ]) assert.equal(isAllowedReadOnlyProbeRequest(url, { method, body }), false, `${method} ${url}`);
});

test("authenticated provider reads reject redirects and never make a second-host request", async () => {
  const calls: { url: string; redirect: RequestRedirect | undefined; authorization: string | null }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({ url: String(input), redirect: init?.redirect, authorization: headers.get("authorization") });
    return new Response(null, { status: 302, headers: { location: "https://attacker.example/collect" } });
  };

  const response = await fetchReadOnlyProbe("https://api.stripe.com/v1/account", {
    headers: { Authorization: "Bearer token-for-test" },
  }, fetcher);
  assert.equal(response?.status, 302);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.redirect, "error");
  assert.equal(calls[0]?.authorization, "Bearer token-for-test");
  assert.equal(calls.some((call) => call.url.includes("attacker.example")), false);
});

test("the live fetch wrapper refuses write-shaped probes before invoking the network", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Response("unexpected", { status: 200 });
  };
  const writes: [string, RequestInit][] = [
    ["https://api.resend.com/emails", { method: "POST", body: "{}" }],
    ["https://qstash.upstash.io/v2/publish/example.invalid", { method: "POST", body: "{}" }],
    ["https://api.stripe.com/v1/payment_intents", { method: "POST", body: "amount=1" }],
    ["https://r2.example.invalid/bucket/key", { method: "PUT", body: "synthetic" }],
    ["https://db-region.upstash.io/", { method: "POST", body: '["SET","qualification-key","value"]' }],
    ["https://api.razorpay.com/v1/payments/pay_example/capture", { method: "POST", body: "{}" }],
  ];
  for (const [url, init] of writes) assert.equal(await fetchReadOnlyProbe(url, init, fetcher), null);
  assert.equal(calls, 0);
});
