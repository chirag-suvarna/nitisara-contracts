import assert from "node:assert/strict";
import test from "node:test";

import { clientIp } from "../../src/lib/http/client-ip";

function request(headers: Record<string, string>): Request {
  return new Request("https://example.invalid/api/v1", { headers });
}

test("the first forwarded hop is the client, otherwise the real ip, otherwise unknown", () => {
  assert.equal(clientIp(request({ "x-forwarded-for": " 203.0.113.1, 198.51.100.2" })), "203.0.113.1");
  assert.equal(clientIp(request({ "x-real-ip": " 192.0.2.8 " })), "192.0.2.8");
  assert.equal(clientIp(request({})), "unknown");
});
