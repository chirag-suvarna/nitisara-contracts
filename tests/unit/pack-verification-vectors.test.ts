import assert from "node:assert/strict";
import test from "node:test";

import {
  REQUIRED_PACK_VECTOR_SCENARIOS,
  runPackVectorSuite,
  type PackVector,
} from "../support/pack-vector-harness";

const vectors: PackVector[] = REQUIRED_PACK_VECTOR_SCENARIOS.map((scenario) => ({
  id: `vector-${scenario}`,
  scenario,
  expected: scenario === "valid_signature" ? "accept" : "reject",
  // Opaque marker only: no signature, key, pack, or cryptographic claim is made by this harness test.
  artifact: { suppliedBy: "future-authorized-vector-set" },
}));

test("pack vector harness accepts the required scenario set and reports only vector identifiers", async () => {
  const result = await runPackVectorSuite(vectors, async (vector) => vector.scenario === "valid_signature");
  assert.deepEqual(result, { valid: true, total: 14, passed: 14, failed: 0, failures: [] });
  assert.equal(JSON.stringify(result).includes("future-authorized-vector-set"), false);
});

test("pack vector harness rejects missing scenarios, duplicate IDs, and incorrect expected decisions", async () => {
  const adapter = () => true;
  const missing = await runPackVectorSuite(vectors.slice(1), adapter);
  assert.equal(missing.valid, false);
  assert.equal(missing.failures[0]?.reasonCode, "invalid_vector");

  const duplicate = await runPackVectorSuite([...vectors, vectors[0]!], adapter);
  assert.equal(duplicate.valid, false);

  const badExpectation = vectors.map((vector) => vector.scenario === "revoked_key" ? { ...vector, expected: "accept" as const } : vector);
  assert.equal((await runPackVectorSuite(badExpectation, adapter)).valid, false);
});

test("pack vector harness records a verifier mismatch without echoing artifact data", async () => {
  const result = await runPackVectorSuite(vectors, (vector) => vector.scenario === "valid_signature" || vector.scenario === "revoked_key");
  assert.equal(result.valid, true);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.failures, [{ id: "vector-revoked_key", reasonCode: "unexpected_verification_result" }]);
});
