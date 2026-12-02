import assert from "node:assert/strict";
import test from "node:test";

import { apiGateDecision, classifyApiPath } from "../../src/lib/http/api-gate";

const host = "app.example.invalid:3000";
const sameOrigin = `https://${host}`;
const outside = {
  secFetchSite: "cross-site",
  origin: "https://outside.example.invalid",
  host,
  protocol: "https:",
};

const routes = [
  ["/api/health", "public", "allow"],
  ["/api/v1", "public", "allow"],
  ["/api/v1/billing/quote", "public", "allow"],
  ["/api/cron", "inbound", "allow"],
  ["/api/v1/email", "inbound", "allow"],
  ["/api/v1/billing/webhook/razorpay", "inbound", "allow"],
  ["/api/graphql", "internal", "deny"],
  ["/api/v1/contracts", "internal", "deny"],
] as const;

for (const [path, surface, decision] of routes) {
  test(`${path} stays ${surface} with query strings and trailing slashes`, () => {
    for (const suffix of ["", "?source=test", "/", "/?source=test"]) {
      assert.equal(classifyApiPath(path + suffix), surface, path + suffix);
    }
  });

  test(`${path} returns ${decision} for cross-site callers`, () => {
    assert.equal(apiGateDecision(path, outside), decision);
  });
}

test("webhook paths that normalize to an internal route stay internal", () => {
  for (const dotSegment of ["..", "%2e%2e", ".%2E"]) {
    const path = `/api/v1/billing/webhook/${dotSegment}/profile`;
    assert.equal(classifyApiPath(path), "internal", path);
  }
});

test("without Sec-Fetch-Site, internal requests require matching Origin and Host", () => {
  const path = "/api/v1/contracts";
  const caller = { secFetchSite: null, origin: sameOrigin, host, protocol: "https:" };

  assert.equal(apiGateDecision(path, caller), "allow");
  assert.equal(apiGateDecision(path, { ...caller, origin: "https://app.example.invalid" }), "deny");
  assert.equal(apiGateDecision(path, { ...caller, origin: outside.origin }), "deny");
  assert.equal(apiGateDecision(path, { ...caller, origin: "http://app.example.invalid" }), "deny");
  assert.equal(apiGateDecision(path, { ...caller, origin: null }), "deny");
  assert.equal(apiGateDecision(path, { ...caller, host: null }), "deny");
});

test("cross-site requests to internal routes are denied even with a matching Origin", () => {
  assert.equal(apiGateDecision("/api/graphql", { ...outside, origin: sameOrigin }), "deny");
});
