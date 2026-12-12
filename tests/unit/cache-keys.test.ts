import assert from "node:assert/strict";
import test from "node:test";

import { cacheEnvironment, publicProductContentCacheKey } from "../../src/lib/upstash/cache-keys";

test("public product cache keys are versioned and isolated by deployment and project", () => {
  assert.equal(cacheEnvironment("preview", "production"), "preview");
  assert.equal(cacheEnvironment(undefined, "production"), "production");
  assert.equal(cacheEnvironment(undefined, "development"), "development");
  assert.equal(publicProductContentCacheKey("nitisara-prod", "production"),
    "nitisara:v1:production:nitisara-prod:public:product-content");
  assert.notEqual(publicProductContentCacheKey("nitisara-prod", "production"),
    publicProductContentCacheKey("nitisara-prod", "preview"));
});
