import assert from "node:assert/strict";
import test from "node:test";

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
    "pack_version: 1.0.0\nsigned_off_by: null\n",
    { "sla/clauses.yaml": "a".repeat(64) },
  );
  assert.ok(release);
  assert.equal(parseProductRelease(release)?.sourceDigest, release.sourceDigest);
  assert.equal(parseProductRelease({ ...release, catalog: [] }), null);
  assert.equal(parseProductRelease({ ...release, sourceDigest: "b".repeat(64) }), null);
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
