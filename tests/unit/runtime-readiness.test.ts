import assert from "node:assert/strict";
import test from "node:test";

import { runtimeIsReady, runtimeReadinessGates, type ProductReleaseProbe, type RuntimeReadinessChecks } from "../../src/lib/config/runtime-readiness";

test("product readiness requires configuration, dependencies, approved release, and initialized PDF worker", () => {
  const ready: RuntimeReadinessChecks = {
    configuration: true,
    database: true,
    schema: true,
    indexes: true,
    authentication: true,
    productRelease: true,
    storageConfiguration: true,
    apiConfiguration: true,
    pdfWorker: true,
  };
  assert.equal(runtimeIsReady(ready), true);

  for (const check of Object.keys(ready) as (keyof RuntimeReadinessChecks)[]) {
    assert.equal(runtimeIsReady({ ...ready, [check]: false }), false, `${check} must block readiness`);
  }
});

test("readiness separates liveness, dependencies, pack trust, legal approval, catalogue, and product state", () => {
  const readyDependencies: RuntimeReadinessChecks = {
    configuration: true,
    database: true,
    schema: true,
    indexes: true,
    authentication: true,
    productRelease: true,
    storageConfiguration: true,
    apiConfiguration: true,
    pdfWorker: true,
  };
  const gates = runtimeReadinessGates(readyDependencies, { configurationValid: true, productRelease: "active_pointer_missing" });
  assert.deepEqual(gates.liveness, { status: "PASS", reasonCode: "process_running" });
  assert.deepEqual(gates.dependencies, { status: "PASS", reasonCode: "database_schema_indexes_ready" });
  assert.deepEqual(gates.database, { status: "PASS", reasonCode: "database_reachable" });
  assert.deepEqual(gates.schema, { status: "PASS", reasonCode: "schema_current" });
  assert.deepEqual(gates.indexes, { status: "PASS", reasonCode: "required_indexes_current" });
  assert.deepEqual(gates.packVerification, { status: "BLOCKED", reasonCode: "signature_verifier_unconfigured" });
  assert.deepEqual(gates.legalApproval, { status: "BLOCKED", reasonCode: "legal_approval_not_verified" });
  assert.deepEqual(gates.catalogue, { status: "BLOCKED", reasonCode: "active_release_pointer_missing" });
  assert.deepEqual(gates.storage, { status: "PASS", reasonCode: "private_storage_configuration_present" });
  assert.deepEqual(gates.api, { status: "PASS", reasonCode: "rate_limit_configuration_present" });
  assert.equal(gates.product.status, "BLOCKED");
  assert.deepEqual(gates.product.blockedBy, ["packVerification", "legalApproval", "catalogue"]);
});

test("readiness reports storage and API configuration blockers independently", () => {
  const checks: RuntimeReadinessChecks = {
    configuration: true,
    database: true,
    schema: true,
    indexes: true,
    authentication: true,
    productRelease: true,
    storageConfiguration: false,
    apiConfiguration: false,
    pdfWorker: true,
  };
  const gates = runtimeReadinessGates(checks, { configurationValid: true, productRelease: "release_unsigned_draft" });
  assert.deepEqual(gates.storage, { status: "BLOCKED", reasonCode: "private_storage_configuration_missing" });
  assert.deepEqual(gates.api, { status: "BLOCKED", reasonCode: "rate_limit_configuration_missing" });
  assert.deepEqual(gates.product.blockedBy, ["packVerification", "legalApproval", "catalogue", "storage", "api"]);
});

test("readiness maps catalogue states to stable reasons without exposing database documents", () => {
  const checks: RuntimeReadinessChecks = {
    configuration: false,
    database: true,
    schema: true,
    indexes: true,
    authentication: false,
    productRelease: false,
    storageConfiguration: false,
    apiConfiguration: false,
    pdfWorker: false,
  };
  const cases: Array<[ProductReleaseProbe, string, "FAIL" | "BLOCKED"]> = [
    ["database_unavailable", "catalogue_database_unavailable", "BLOCKED"],
    ["active_pointer_missing", "active_release_pointer_missing", "BLOCKED"],
    ["active_pointer_invalid", "active_release_pointer_invalid", "FAIL"],
    ["release_target_missing", "active_release_target_missing", "BLOCKED"],
    ["release_invalid", "active_release_invalid", "FAIL"],
    ["release_unsigned_draft", "active_release_unsigned_draft", "BLOCKED"],
    ["release_signature_unverified", "active_release_signature_unverified", "BLOCKED"],
  ];
  for (const [productRelease, reasonCode, status] of cases) {
    const gates = runtimeReadinessGates(checks, { configurationValid: false, productRelease });
    assert.deepEqual(gates.catalogue, { status, reasonCode });
    assert.equal(JSON.stringify(gates).includes("mongodb://"), false);
  }
});
