import assert from "node:assert/strict";
import test from "node:test";

import { recentLogin } from "../../src/lib/auth/recent";

test("recent login accepts a fresh supported authentication method", () => {
  const now = 1_700_000_000_000;
  assert.equal(recentLogin([{ method: "otp", timestamp: now / 1000 - 600 }], now), true);
  assert.equal(recentLogin([{ method: "oauth", timestamp: now / 1000 - 60 }], now), true);
  assert.equal(recentLogin([{ method: "password", timestamp: now / 1000 }], now), true);
  assert.equal(recentLogin([{ method: "refresh_token", timestamp: now / 1000 - 60 }, { method: "otp", timestamp: now / 1000 - 30 }], now), true);
});

test("recent login rejects old, future, malformed, and unsupported methods", () => {
  const now = 1_700_000_000_000;
  assert.equal(recentLogin([{ method: "otp", timestamp: now / 1000 - 601 }], now), false);
  assert.equal(recentLogin([{ method: "oauth", timestamp: now / 1000 + 1 }], now), false);
  assert.equal(recentLogin([{ method: "refresh_token", timestamp: now / 1000 }], now), false);
  assert.equal(recentLogin([{ method: "otp", timestamp: "1700000000" }], now), false);
  assert.equal(recentLogin([{ method: "otp", timestamp: now / 1000 - 0.5 }], now), false);
  assert.equal(recentLogin(["otp"], now), false);
  assert.equal(recentLogin([{ timestamp: now / 1000 }], now), false);
  assert.equal(recentLogin([{ method: "otp" }], now), false);
  assert.equal(recentLogin([null], now), false);
  assert.equal(recentLogin(null, now), false);
});
