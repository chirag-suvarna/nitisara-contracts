import assert from "node:assert/strict";
import test from "node:test";

import { isHealthResponse } from "../../src/lib/config/health-response";

test("application health requires the expected JSON service identity", () => {
  assert.equal(isHealthResponse({ ok: true, service: "nitisara" }, "nitisara"), true);
  assert.equal(isHealthResponse({ ok: true, service: "contractgenerate" }, "nitisara"), false);
  assert.equal(isHealthResponse({ ok: false, service: "nitisara" }, "nitisara"), false);
  assert.equal(isHealthResponse({ title: "Nitisara" }, "nitisara"), false);
  assert.equal(isHealthResponse(null, "nitisara"), false);
  assert.equal(isHealthResponse({ ok: true, service: "nitisara" }, null), false);
});
