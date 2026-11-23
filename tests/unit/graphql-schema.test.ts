import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_PROJECT_SLUG } from "../../src/lib/config/slug";
import { prepareGraphql, runGraphql, SERVICE_VERSION } from "../../src/lib/graphql/schema";

test("the status query returns the service name and version", async () => {
  const prepared = prepareGraphql({ query: "{ service { name version } }" });
  assert.ok(prepared);
  const result = await runGraphql(prepared.query);
  assert.equal(result.errors, undefined);
  const data = result.data as { service: { name: string; version: string } } | null;
  assert.equal(data?.service.name, DEFAULT_PROJECT_SLUG);
  assert.equal(data?.service.version, SERVICE_VERSION);
});

test("a typename query prepares", () => {
  assert.ok(prepareGraphql({ query: "{ __typename }" }));
});

test("an object of variables is kept and executed with the query", async () => {
  const prepared = prepareGraphql({ query: "{ service { name } }", variables: { unused: true } });
  assert.ok(prepared);
  assert.deepEqual(prepared.variables, { unused: true });
  const result = await runGraphql(prepared.query, prepared.variables);
  assert.equal(result.errors, undefined);
  const data = result.data as { service: { name: string } } | null;
  assert.equal(data?.service.name, DEFAULT_PROJECT_SLUG);
});
