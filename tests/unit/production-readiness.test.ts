import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { productionReadiness } from "../../src/lib/config/production-readiness";
import { STATIC_JS_FILE_LIMIT, STATIC_JS_TOTAL_LIMIT, staticJsReport } from "../../src/lib/perf/static-assets";
import { EMPTY_ENV, READY_ENV } from "../fixtures/integration-env";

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
