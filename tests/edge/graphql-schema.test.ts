import assert from "node:assert/strict";
import test from "node:test";

import { GRAPHQL_QUERY_MAX, prepareGraphql } from "../../src/lib/graphql/schema";

test("invalid documents and mutations are refused before execution", () => {
  assert.equal(prepareGraphql(null), null);
  assert.equal(prepareGraphql([]), null);
  assert.equal(prepareGraphql({ query: "{ notAField }" }), null);
  assert.equal(prepareGraphql({ query: "mutation { service { name } }" }), null);
  assert.equal(prepareGraphql({ query: "{ service { name } }", variables: [] }), null);
  assert.equal(prepareGraphql({ query: "" }), null);
  assert.equal(prepareGraphql({ query: "x".repeat(GRAPHQL_QUERY_MAX + 1) }), null);
  assert.equal(prepareGraphql({ query: 1 }), null);
  assert.equal(prepareGraphql({ query: "   " }), null);

  const exact = "{ __typename }" + " ".repeat(GRAPHQL_QUERY_MAX - "{ __typename }".length);
  assert.equal(exact.length, GRAPHQL_QUERY_MAX);
  const prepared = prepareGraphql({ query: exact, variables: null });
  assert.ok(prepared);
  assert.equal(prepared.variables, undefined);
  assert.equal(prepareGraphql({ query: exact + " " }), null);
});
