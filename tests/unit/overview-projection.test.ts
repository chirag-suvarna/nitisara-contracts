import assert from "node:assert/strict";
import test from "node:test";

import { OVERVIEW_PROFILE_PROJECTION, overviewContractCountPipeline } from "../../src/lib/mongo/overview-projection";

test("admin overview reads only profile fields used to build its rows", () => {
  assert.deepEqual(Object.keys(OVERVIEW_PROFILE_PROJECTION).sort(), [
    "_id", "acct", "email", "first", "last", "lastActive", "memberSince", "paidThrough", "phone", "plan", "prevPlan", "subEnd", "subState",
  ]);
  assert.ok(Object.values(OVERVIEW_PROFILE_PROJECTION).every((value) => value === 1));
});

test("admin overview contract counts use the existing owner index for a covered scan", () => {
  assert.deepEqual(overviewContractCountPipeline(), [
    { $sort: { userId: 1 } },
    { $group: { _id: "$userId", count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
});
