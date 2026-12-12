import assert from "node:assert/strict";
import test from "node:test";

import { SECURITY_HEADERS } from "../../src/lib/http/security-headers";

test("global headers prevent MIME sniffing, framing, referrer leakage, and unused device access", () => {
  assert.equal(SECURITY_HEADERS["X-Content-Type-Options"], "nosniff");
  assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
  assert.equal(SECURITY_HEADERS["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.equal(SECURITY_HEADERS["Permissions-Policy"], "camera=(), microphone=(), geolocation=()");
});
