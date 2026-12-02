import assert from "node:assert/strict";
import test from "node:test";

import { restoreWorkspaceIntent } from "../../src/lib/auth/sign-in-intent";

test("sign-in intent restores Done and marks Review only for advisor access", () => {
  assert.equal(restoreWorkspaceIntent("done", { isAdvisor: false, isAdmin: false }), "done");
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: true, isAdmin: false }), "review");
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: false, isAdmin: false }), null);
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: true, isAdmin: true }), null);
  assert.equal(restoreWorkspaceIntent("admin", { isAdvisor: true, isAdmin: false }), null);
});
