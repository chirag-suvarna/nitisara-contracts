import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import path from "node:path";

import {
  parseProductRelease,
  productReleaseDigest,
  readActiveProductReleasePointer,
  type ProductReleasePayload,
} from "../../src/lib/contracts/product-release";
import { developmentProductRelease, productReleaseFromManifest } from "../../src/lib/contracts/product-release-source";

function releaseWith(payload: ProductReleasePayload) {
  const sourceDigest = productReleaseDigest(payload);
  return { _id: `${payload.packVersion}-${sourceDigest.slice(0, 16)}`, sourceDigest, ...payload };
}

test("product release source is versioned, checksum-linked, and parsed as a coherent immutable record", () => {
  const release = productReleaseFromManifest(
    "pack_version: 2.1.0\nsigned_off_by: null\n",
    { "sla/clauses.yaml": "a".repeat(64) },
  );
  assert.ok(release);
  assert.equal(parseProductRelease(release)?.sourceDigest, release.sourceDigest);
  assert.equal(parseProductRelease({ ...release, catalog: [] }), null);
  assert.equal(parseProductRelease({ ...release, sourceDigest: "b".repeat(64) }), null);
});

test("a signer name without a verifiable pack signature cannot approve or activate a release", () => {
  assert.equal(productReleaseFromManifest(
    "pack_version: 2.1.0\nsigned_off_by: Independent Advocate\n",
    { "sla/clauses.yaml": "a".repeat(64) },
  ), null);

  const draft = developmentProductRelease();
  const forgedApproval = releaseWith({ ...draft, status: "signed_off", signedOffBy: "Independent Advocate" });
  assert.equal(parseProductRelease(forgedApproval), null);
});

test("the unsigned staging seed refuses before MongoDB initialization or writes", () => {
  const result = spawnSync(process.execPath, [
    path.resolve("node_modules/tsx/dist/cli.mjs"),
    path.resolve("scripts/seed-product-content.ts"),
    "--write",
  ], {
    cwd: process.cwd(),
    env: { NODE_ENV: "production", PROJECT_SLUG: "nitisara-staging", PATH: "/usr/bin:/bin" },
    encoding: "utf8",
    timeout: 15_000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no database connection or write was attempted/u);
  assert.doesNotMatch(result.stdout + result.stderr, /MongoDB details|mongodb(?:\+srv)?:\/\//iu);
});

test("production release parser rejects malformed rule expressions even with a recomputed digest", () => {
  const current = developmentProductRelease();
  const risks = current.slaRulePack.risks.map((risk, index) => index === 0 ? { ...risk, trigger: "(" } : risk);
  const payload: ProductReleasePayload = { ...current, slaRulePack: { ...current.slaRulePack, risks } };
  assert.equal(parseProductRelease(releaseWith(payload)), null);
});

test("active product pointer accepts only the fixed setting key and a content digest", () => {
  assert.deepEqual(readActiveProductReleasePointer({
    _id: "active-product-release", releaseId: "1.0.0-example", sourceDigest: "a".repeat(64),
  }), { _id: "active-product-release", releaseId: "1.0.0-example", sourceDigest: "a".repeat(64) });
  assert.equal(readActiveProductReleasePointer({
    _id: "other-setting", releaseId: "1.0.0-example", sourceDigest: "a".repeat(64),
  }), null);
  assert.equal(readActiveProductReleasePointer({
    _id: "active-product-release", releaseId: "1.0.0-example", sourceDigest: "bad",
  }), null);
});
