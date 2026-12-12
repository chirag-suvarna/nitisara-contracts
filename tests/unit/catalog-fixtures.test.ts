import assert from "node:assert/strict";
import test from "node:test";

import { catalogFixtureSource } from "../../src/lib/contracts/catalog-fixtures";

test("catalogue fixtures require explicit local opt-in and are blocked in Production", () => {
  assert.equal(catalogFixtureSource({ NODE_ENV: "development" }), null);
  assert.equal(catalogFixtureSource({ NODE_ENV: "development", NITISARA_CATALOG_FIXTURES: "1" }), "development_fixture");
  assert.equal(catalogFixtureSource({ NODE_ENV: "test", NITISARA_CATALOG_FIXTURES: "1" }), "development_fixture");
  assert.equal(catalogFixtureSource({ NODE_ENV: "production", NITISARA_CATALOG_FIXTURES: "1" }), null);
  assert.equal(catalogFixtureSource({ NODE_ENV: "development", VERCEL_ENV: "production", NITISARA_CATALOG_FIXTURES: "1" }), null);
});

test("build-time fixture source is identified and is never a runtime Production opt-in", () => {
  assert.equal(catalogFixtureSource({ NODE_ENV: "production", VERCEL_ENV: "production" }, "phase-production-build"), "build_fixture");
  assert.equal(catalogFixtureSource({ NODE_ENV: "production", VERCEL_ENV: "production", NITISARA_CATALOG_FIXTURES: "1" }), null);
});
