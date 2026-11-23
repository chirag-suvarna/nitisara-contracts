import assert from "node:assert/strict";
import test from "node:test";

import { clientIp } from "../../src/lib/http/client-ip";

function request(headers: Record<string, string>): Request {
  return new Request("https://example.invalid/api/v1", { headers });
}

test("a blank forwarded hop falls through, and a blank real ip is unknown", () => {
  assert.equal(
    clientIp(request({ "x-forwarded-for": " , 198.51.100.2", "x-real-ip": "192.0.2.1" })),
    "192.0.2.1",
  );
  assert.equal(clientIp(request({ "x-forwarded-for": "   ", "x-real-ip": "192.0.2.1" })), "192.0.2.1");
  assert.equal(clientIp(request({ "x-forwarded-for": ",", "x-real-ip": "  " })), "unknown");
  assert.equal(clientIp(request({ "x-real-ip": "   " })), "unknown");
});
