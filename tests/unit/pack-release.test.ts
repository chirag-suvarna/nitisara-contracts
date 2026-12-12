import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { matchesPackageManager, supportsNodeRuntime } from "../../scripts/require-node-runtime.mjs";

import {
  assertCompiledPackMatches,
  assertPackVersionAgreement,
  loadAuthoritativePack,
  supportedPackVersion,
  verifyPackChecksums,
} from "../../scripts/compile-rulepack";

test("the generated runtime pack agrees with the current source manifest and supported engine", async () => {
  const generated = await loadAuthoritativePack();
  const current = JSON.parse(await readFile(path.resolve("src/lib/contracts/sla-intake/pack-data.json"), "utf8")) as unknown;

  assert.equal(generated.pack_version, "2.1.0");
  assertCompiledPackMatches(current, generated);
});

test("pack compilation rejects manifest/value version mismatches and unsupported majors", () => {
  assert.equal(assertPackVersionAgreement("2.1.0", "2.1.0"), "2.1.0");
  assert.throws(() => assertPackVersionAgreement("2.1.0", "2.0.0"), /rulepack_manifest_values_version_mismatch/u);
  assert.equal(supportedPackVersion("2.0.7", "test"), "2.0.7");
  assert.throws(() => supportedPackVersion("3.0.0", "test"), /rulepack_engine_version_unsupported/u);
  assert.throws(() => supportedPackVersion("2.1", "test"), /rulepack_test_version_invalid/u);
});

test("source checksums reject changed pack files and unsafe paths", () => {
  const source = "pack-source-fixture";
  const digest = createHash("sha256").update(source).digest("hex");
  const manifest = { sha256: { "values.yaml": digest } };

  assert.doesNotThrow(() => verifyPackChecksums(manifest, new Map([["values.yaml", source]])));
  assert.throws(() => verifyPackChecksums(manifest, new Map([["values.yaml", `${source}-changed`]])), /rulepack_source_checksum_mismatch/u);
  assert.throws(() => verifyPackChecksums({ sha256: { "../outside.yaml": digest } }, new Map()), /rulepack_checksum_entry_invalid/u);
});

test("a stale generated pack version is detected before application build", async () => {
  const generated = await loadAuthoritativePack();
  const stale = { ...generated, pack_version: "1.0.0" };
  assert.throws(() => assertCompiledPackMatches(stale, generated), /compiled_rulepack_version_stale/u);
});

test("Node runtime selection accepts Node 22.18 and newer only", () => {
  assert.equal(supportsNodeRuntime("v22.18.0"), true);
  assert.equal(supportsNodeRuntime("22.18.1"), true);
  assert.equal(supportsNodeRuntime("v22.19.0"), true);
  assert.equal(supportsNodeRuntime("v22.17.99"), false);
  assert.equal(supportsNodeRuntime("v23.0.0"), false);
  assert.equal(supportsNodeRuntime("v26.13.1"), false);
  assert.equal(supportsNodeRuntime("invalid"), false);
});

test("package-manager selection requires the exact pinned pnpm release", () => {
  assert.equal(matchesPackageManager("pnpm/12.23.0 npm/? node/? linux x64", "pnpm@12.23.0"), true);
  assert.equal(matchesPackageManager("pnpm/12.22.0 npm/? node/? linux x64", "pnpm@12.23.0"), false);
  assert.equal(matchesPackageManager("npm/11.2.0 node/v22.18.0 linux x64", "pnpm@12.23.0"), false);
  assert.equal(matchesPackageManager(undefined, "pnpm@12.23.0"), false);
  assert.equal(matchesPackageManager("pnpm/12.23.0", "pnpm@latest"), false);
});
