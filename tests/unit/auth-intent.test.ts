import assert from "node:assert/strict";
import test from "node:test";

import { restoreWorkspaceIntent } from "../../src/lib/auth/sign-in-intent";
import { loadShellProductContent } from "../../src/lib/auth/shell-content";

test("sign-in intent restores Done and marks Review only for advisor access", () => {
  assert.equal(restoreWorkspaceIntent("done", { isAdvisor: false, isAdmin: false }), "done");
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: true, isAdmin: false }), "review");
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: false, isAdmin: false }), null);
  assert.equal(restoreWorkspaceIntent("review", { isAdvisor: true, isAdmin: true }), null);
  assert.equal(restoreWorkspaceIntent("admin", { isAdvisor: true, isAdmin: false }), null);
});

test("anonymous or unavailable sessions load public catalogue data without the account store path", async () => {
  let publicLoads = 0;
  let accountLoads = 0;
  const loadPublic = async () => { publicLoads += 1; return "public"; };
  const loadAccount = async () => { accountLoads += 1; return "account"; };

  assert.equal(await loadShellProductContent(null, loadPublic, loadAccount), "public");
  assert.equal(await loadShellProductContent("unavailable", loadPublic, loadAccount), "public");
  assert.equal(await loadShellProductContent({ id: "test-user", email: "test@example.invalid", recentLogin: false }, loadPublic, loadAccount), "account");
  assert.equal(publicLoads, 2);
  assert.equal(accountLoads, 1);
});
