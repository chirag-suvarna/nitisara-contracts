import assert from "node:assert/strict";
import test from "node:test";

import { openOAuthTab, type OAuthTab } from "../../src/lib/auth/oauth-tab";

test("OAuth opens a new tab synchronously and disconnects its opener", () => {
  let requested: { url: string; target: string } | null = null;
  const tab: OAuthTab = {
    closed: false,
    opener: {},
    location: { href: "about:blank", assign() {} },
    close() {},
  };

  const opened = openOAuthTab((url, target) => {
    requested = { url, target };
    return tab;
  });

  assert.equal(opened, tab);
  assert.deepEqual(requested, { url: "about:blank", target: "_blank" });
  assert.equal(tab.opener, null);
});

test("OAuth reports a blocked or already closed popup", () => {
  assert.equal(openOAuthTab(() => null), null);
  assert.equal(openOAuthTab(() => { throw new Error("popup denied"); }), null);

  const tab: OAuthTab = {
    closed: true,
    opener: null,
    location: { href: "about:blank", assign() {} },
    close() {},
  };
  assert.equal(openOAuthTab(() => tab), null);
});
