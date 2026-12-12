import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_PROJECT_SLUG } from "../../src/lib/config/slug";
import {
  GRAPHQL_ALIAS_MAX,
  GRAPHQL_DEPTH_MAX,
  GRAPHQL_FIELD_MAX,
  GRAPHQL_TOKEN_MAX,
  prepareGraphql,
  runGraphql,
  SERVICE_VERSION,
} from "../../src/lib/graphql/schema";

test("the status query returns the service name and version", async () => {
  const prepared = prepareGraphql({ query: "{ service { name version } }" });
  assert.ok(prepared);
  assert.equal(prepared.document.loc, undefined, "prepared AST does not retain source text and locations");
  const result = await runGraphql(prepared);
  assert.equal(result.errors, undefined);
  const data = result.data as { service: { name: string; version: string } } | null;
  assert.equal(data?.service.name, DEFAULT_PROJECT_SLUG);
  assert.equal(data?.service.version, SERVICE_VERSION);
});

test("a typename query prepares", () => {
  const prepared = prepareGraphql({ query: "{ __typename }" });
  assert.ok(prepared);
  assert.equal(prepared.document.kind, "Document");
});

test("an object of variables is kept and executed with the query", async () => {
  const prepared = prepareGraphql({ query: "{ service { name } }", variables: { unused: true } });
  assert.ok(prepared);
  assert.deepEqual(prepared.variables, { unused: true });
  const result = await runGraphql(prepared);
  assert.equal(result.errors, undefined);
  const data = result.data as { service: { name: string } } | null;
  assert.equal(data?.service.name, DEFAULT_PROJECT_SLUG);
});

test("query budgets reject excessive fields, aliases, nesting, fragments, and lexical tokens", () => {
  const fields = Array.from({ length: GRAPHQL_FIELD_MAX + 1 }, () => "__typename").join(" ");
  const aliases = Array.from({ length: GRAPHQL_ALIAS_MAX + 1 }, (_, index) => `field${index}: __typename`).join(" ");
  const nested = `${"... on Query {".repeat(GRAPHQL_DEPTH_MAX + 1)} __typename ${"}".repeat(GRAPHQL_DEPTH_MAX + 1)}`;
  const spreadFields = Array.from({ length: Math.floor(GRAPHQL_FIELD_MAX / 2) + 1 }, () => "__typename").join(" ");
  const spread = `fragment A on Query { ${spreadFields} } query { ...A ...A ...A }`;
  const tooManyTokens = `{ ${Array.from({ length: GRAPHQL_TOKEN_MAX }, () => "__typename").join(" ")} }`;

  assert.equal(prepareGraphql({ query: `{ ${fields} }` }), null);
  assert.equal(prepareGraphql({ query: `{ ${aliases} }` }), null);
  assert.equal(prepareGraphql({ query: nested }), null);
  assert.equal(prepareGraphql({ query: spread }), null, "repeated fragment expansion is counted more than once");
  assert.equal(prepareGraphql({ query: tooManyTokens }), null);
});
