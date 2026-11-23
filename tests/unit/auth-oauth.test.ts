import assert from "node:assert/strict";
import test from "node:test";

import { oauthOptions } from "../../src/lib/auth/oauth-options";

test("Microsoft OAuth requests email and every provider keeps the callback URL", () => {
  const redirectTo = "https://contracts.example.invalid/auth/callback";
  assert.deepEqual(oauthOptions("azure", redirectTo), { redirectTo, scopes: "email" });
  assert.deepEqual(oauthOptions("google", redirectTo), { redirectTo });
  assert.deepEqual(oauthOptions("apple", redirectTo), { redirectTo });
});
