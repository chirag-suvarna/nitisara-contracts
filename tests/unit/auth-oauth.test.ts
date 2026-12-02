import assert from "node:assert/strict";
import test from "node:test";

import { oauthOptions, providerRedirect } from "../../src/lib/auth/oauth-options";

test("Microsoft OAuth requests email and every provider keeps the callback URL", () => {
  const redirectTo = "https://contracts.example.invalid/auth/callback";
  assert.deepEqual(oauthOptions("azure", redirectTo), { redirectTo, scopes: "email" });
  assert.deepEqual(oauthOptions("google", redirectTo), { redirectTo });
  assert.deepEqual(oauthOptions("apple", redirectTo), { redirectTo });
});

test("a provider redirect leaves the page and an error response stays on the step", () => {
  assert.equal(providerRedirect({ type: "opaqueredirect", ok: false, status: 0, contentType: null }), true);
  assert.equal(providerRedirect({ type: "basic", ok: false, status: 302, contentType: null }), true);
  assert.equal(providerRedirect({ type: "basic", ok: true, status: 200, contentType: "text/html" }), true);
  assert.equal(providerRedirect({ type: "basic", ok: false, status: 400, contentType: "application/json" }), false);
  assert.equal(providerRedirect({ type: "basic", ok: true, status: 200, contentType: "application/json; charset=utf-8" }), false);
  assert.equal(providerRedirect({ type: "error", ok: false, status: 0, contentType: null }), false);
});
