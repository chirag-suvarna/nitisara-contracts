import assert from "node:assert/strict";
import test from "node:test";

import { API_BODY_LIMIT_BYTES, API_RATE_LIMIT, rateLimitHeaders, readLimitedJson, retryAfterSeconds } from "../../src/lib/http/limits";

test("rate limit and body limit stay at the published values", () => {
  assert.equal(API_RATE_LIMIT, 60);
  assert.equal(API_BODY_LIMIT_BYTES, 64 * 1024);
  const headers = rateLimitHeaders({ limit: 60, remaining: 59, reset: 10 });
  assert.equal(headers.get("X-RateLimit-Limit"), "60");
  assert.equal(headers.get("X-RateLimit-Remaining"), "59");
  assert.equal(headers.get("X-RateLimit-Reset"), "10");
  assert.equal(retryAfterSeconds(2500, 1000), 2);
});

test("json under the cap parses", async () => {
  const body = JSON.stringify({ ok: true });
  const request = new Request("https://example.invalid/api", {
    method: "POST",
    headers: { "content-length": String(body.length), "content-type": "application/json" },
    body,
  });
  assert.deepEqual(await readLimitedJson(request), { ok: true });
});
