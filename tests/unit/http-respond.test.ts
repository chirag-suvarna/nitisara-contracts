import assert from "node:assert/strict";
import test from "node:test";

import { jsonResponse } from "../../src/lib/http/respond";

test("JSON sets no-store and the JSON content type", async () => {
  const response = jsonResponse({ ok: true });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("vary"), null);
  assert.equal(response.headers.get("content-encoding"), null);
  assert.deepEqual(await response.json(), { ok: true });
});

test("a caller cache-control value is kept", () => {
  const response = jsonResponse({ ok: true }, { headers: { "Cache-Control": "private" } });
  assert.equal(response.headers.get("cache-control"), "private");
});
