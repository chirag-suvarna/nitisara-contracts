import assert from "node:assert/strict";
import test from "node:test";

import {
  isSlaDraftPreviewAvailable,
  isSlaDraftGenerationAvailable,
  isSlaRiskReviewAvailable,
  SLA_DRAFT_GENERATION_ENABLED,
} from "../../src/lib/contracts/sla-intake/availability";
import { developmentProductRelease } from "../../src/lib/contracts/product-release-source";

test("built-in SLA draft generation stays blocked until the handover decisions are resolved", () => {
  assert.equal(SLA_DRAFT_GENERATION_ENABLED, false);
  assert.equal(isSlaDraftGenerationAvailable("service-level-agreement"), false);
  assert.equal(isSlaDraftGenerationAvailable("owner-uploaded-template"), true);
});

test("unsigned SLA drafts can be previewed locally but not generated in production", () => {
  assert.equal(isSlaDraftPreviewAvailable("development"), true);
  assert.equal(isSlaDraftPreviewAvailable("test"), true);
  assert.equal(isSlaDraftPreviewAvailable("production"), false);
  assert.equal(isSlaDraftPreviewAvailable(undefined), false);
});

test("production SLA risk text stays closed until a cryptographic pack verifier is available", () => {
  const release = developmentProductRelease();
  assert.equal(isSlaRiskReviewAvailable("development"), true);
  assert.equal(isSlaRiskReviewAvailable("test"), true);
  assert.equal(isSlaRiskReviewAvailable("production", release), false);
  assert.equal(isSlaRiskReviewAvailable("production", { ...release, status: "signed_off", signedOffBy: "legal-review" }), false);
  assert.equal(isSlaRiskReviewAvailable(undefined), false);
  assert.equal(isSlaRiskReviewAvailable("unexpected"), false);
});
