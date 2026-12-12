import assert from "node:assert/strict";
import test from "node:test";

import {
  apiGateDecision,
  classifyApiPath,
  readinessMethodResponse,
  shouldRefreshSupabaseSession,
} from "../../src/lib/http/api-gate";

const outside = { secFetchSite: null, origin: null, host: "127.0.0.1:3000", protocol: "http:" };
const app = { secFetchSite: "same-origin", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000", protocol: "http:" };

test("public and inbound routes stay reachable, inner routes do not", () => {
  assert.equal(classifyApiPath("/api/health"), "public");
  assert.equal(classifyApiPath("/api/v1/billing/quote"), "public");
  assert.equal(classifyApiPath("/api/v1/billing/webhook/stripe"), "inbound");
  assert.equal(classifyApiPath("/api/v1/email"), "inbound");
  assert.equal(classifyApiPath("/api/cron"), "inbound");
  assert.equal(classifyApiPath("/api/v1/profile"), "internal");
  assert.equal(classifyApiPath("/api/v1/billing/webhook/../profile"), "internal");
  assert.equal(apiGateDecision("/api/v1/contracts", outside), "deny");
  assert.equal(apiGateDecision("/api/v1/contracts", app), "allow");
  assert.equal(apiGateDecision("/api/v1/sla-intake", { secFetchSite: "cross-site", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000", protocol: "http:" }), "deny");
  assert.equal(apiGateDecision("/api/v1/billing/quote", outside), "allow");
  assert.equal(apiGateDecision("/api/v1/billing/webhook/razorpay", outside), "allow");
});

test("readiness stays internal while a local container probe can pass the origin gate", () => {
  const localProbe = {
    secFetchSite: null,
    origin: "http://127.0.0.1:3000",
    host: "127.0.0.1:3000",
    protocol: "http:",
  };
  assert.equal(classifyApiPath("/api/ready"), "internal");
  assert.equal(apiGateDecision("/api/ready", localProbe), "allow");
  assert.equal(apiGateDecision("/api/ready", outside), "deny");
  assert.equal(shouldRefreshSupabaseSession("/api/ready"), false);
  assert.equal(shouldRefreshSupabaseSession("/api/%72eady"), false);
  assert.equal(shouldRefreshSupabaseSession("/api/v1/contracts"), true);
  assert.equal(readinessMethodResponse("/api/ready", "GET"), null);
  assert.equal(readinessMethodResponse("/api/v1/contracts", "HEAD"), null);
  for (const path of ["/api/ready", "/api/%72eady"]) {
    for (const method of ["HEAD", "POST", "OPTIONS"]) {
      const response = readinessMethodResponse(path, method);
      assert.equal(response?.status, 405, `${method} ${path}`);
      assert.equal(response?.headers.get("allow"), "GET");
      assert.equal(response?.headers.get("cache-control"), "no-store");
    }
  }
});

test("encoded internal paths retain their same-origin gate", () => {
  for (const path of ["/api/%67raphql", "/api/%2567raphql", "/%61pi/graphql", "/api/v1%2Fcontracts", "/api/v1/%E0%A4%A"]) {
    assert.equal(classifyApiPath(path), "internal", path);
    assert.equal(apiGateDecision(path, outside), "deny", path);
    assert.equal(apiGateDecision(path, app), "allow", path);
  }
});

test("encoded public and inbound paths keep their route class", () => {
  assert.equal(classifyApiPath("/api/%68ealth"), "public");
  assert.equal(classifyApiPath("/api/v1/billing/webhook/%2572azorpay"), "inbound");
  assert.equal(apiGateDecision("/api/v1/billing/webhook/%2572azorpay", outside), "allow");
});

test("internal route classification wins over decoded public aliases and alternate separators", () => {
  const paths = [
    "/api/v1/secret%2F..%2F..%2Fhealth",
    "//api/v1/contracts",
    "/api//v1/contracts",
    "/\\api/v1/contracts",
    "/api\\v1/contracts",
    "/api/v1/contracts%3Fignored",
    "/api/v1/contracts%23ignored",
    "/API/V1/contracts",
    "/api/unknown",
  ];
  for (const path of paths) {
    assert.equal(classifyApiPath(path), "internal", path);
    assert.equal(apiGateDecision(path, outside), "deny", path);
  }
});

test("origin fallback requires the request scheme as well as the host", () => {
  const path = "/api/v1/contracts";
  assert.equal(apiGateDecision(path, {
    secFetchSite: null,
    origin: "https://127.0.0.1:3000",
    host: "127.0.0.1:3000",
    protocol: "https:",
  }), "allow");
  assert.equal(apiGateDecision(path, {
    secFetchSite: null,
    origin: "http://app.example.invalid",
    host: "app.example.invalid",
    protocol: "https:",
  }), "deny");
});
