import assert from "node:assert/strict";
import test from "node:test";

import { integrationPlan } from "../../src/lib/config/server-props";
import { PROJECT_SLUG_MAX, projectSlug, projectSlugLabel } from "../../src/lib/config/slug";

const rejected = [
  " ",
  " Status",
  "Status",
  "status app",
  "status/app",
  "status:app",
  "status_app",
  "-status",
  "status-",
  "status--app",
  "a".repeat(PROJECT_SLUG_MAX + 1),
];

test("illegal slugs fail closed and are not echoed", () => {
  assert.equal(PROJECT_SLUG_MAX, 40);
  for (const value of rejected) {
    assert.equal(projectSlug(value), null);
    assert.equal(projectSlugLabel(value), "unavailable");
  }
  assert.equal(projectSlug("a".repeat(PROJECT_SLUG_MAX)), "a".repeat(PROJECT_SLUG_MAX));
  assert.equal(projectSlug("a-b"), "a-b");

  const plan = integrationPlan({ PROJECT_SLUG: "Bad Slug" });
  assert.equal(plan.slug, null);
  const encoded = JSON.stringify(plan);
  assert.equal(encoded.includes("Bad"), false);
  assert.equal(encoded.includes('"slug":null'), true);
});
