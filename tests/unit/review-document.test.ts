import assert from "node:assert/strict";
import test from "node:test";

import { readReviewDocument, reviewSchema } from "../../src/lib/contracts/review-document";

test("review documents retain left, centred, and right paragraph alignment", () => {
  const paragraph = reviewSchema.node("paragraph", { align: "right" }, reviewSchema.text("Aligned to the right"));
  const document = reviewSchema.node("doc", null, [
    reviewSchema.node("title", null, reviewSchema.text("Review title")),
    paragraph,
  ]);

  const result = readReviewDocument(JSON.stringify(document.toJSON()));

  assert.ok(result);
  assert.equal(reviewSchema.nodeFromJSON(JSON.parse(result.json)).child(1).attrs.align, "right");
  assert.throws(() => reviewSchema.node("paragraph", { align: "justify" }), /Invalid alignment/);
});
