import assert from "node:assert/strict";
import test from "node:test";
import { jsonResponse } from "../../src/lib/http/respond";

test("compressible JSON stays plain and a caller's status and headers are preserved", async () => {
  const body = { text: "contractgenerate ".repeat(40) };
  const response = jsonResponse(body, {
    status: 429,
    headers: { Vary: "Accept", "Retry-After": "2", "X-RateLimit-Remaining": "0" },
  });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("vary"), "Accept");
  assert.equal(response.headers.get("retry-after"), "2");
  assert.equal(response.headers.get("x-ratelimit-remaining"), "0");
  assert.equal(response.headers.get("content-encoding"), null);
  assert.deepEqual(await response.json(), body);
});
