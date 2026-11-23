import assert from "node:assert/strict";
import test from "node:test";

import { mongoPoolOptions } from "../../src/lib/mongo/options";

test("the pool matches a single serverless instance", () => {
  assert.deepEqual(mongoPoolOptions(), {
    maxPoolSize: 5,
    minPoolSize: 0,
    maxIdleTimeMS: 20_000,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 10_000,
    socketTimeoutMS: 20_000,
  });
});
