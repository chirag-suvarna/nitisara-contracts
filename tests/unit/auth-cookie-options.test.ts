import assert from "node:assert/strict";
import test from "node:test";

import { authCookieOptions } from "../../src/lib/supabase/cookie-options";

test("auth cookies use host-only Lax scope and Secure in production", () => {
  assert.deepEqual(authCookieOptions(true), {
    path: "/",
    sameSite: "lax",
    secure: true,
  });
  assert.equal("domain" in authCookieOptions(true), false);
  assert.equal("httpOnly" in authCookieOptions(true), false);
});

test("local auth cookies remain usable over the credential-free HTTP loopback", () => {
  assert.equal(authCookieOptions(false).secure, false);
});
