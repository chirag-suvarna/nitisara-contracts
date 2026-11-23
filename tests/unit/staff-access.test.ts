import assert from "node:assert/strict";
import test from "node:test";

import { isAdminEmail } from "../../src/lib/contracts/admins";
import {
  bootstrapStaffEmailList,
  readStaffAccessUpdate,
  readStaffEmailList,
  staffCanReview,
  staffIsAdmin,
  staffAccessUpdateError,
} from "../../src/lib/contracts/staff-access";

const revision = "00000000-0000-4000-8000-000000000001";

test("staff email lists normalize addresses and keep administrators separate from reviewers", () => {
  const admins = readStaffEmailList([" Admin@Example.com ", "admin@example.com"]);
  const lawyers = readStaffEmailList(["reviewer@example.com"]);
  assert.deepEqual(admins, ["admin@example.com"]);
  assert.deepEqual(lawyers, ["reviewer@example.com"]);
  assert.equal(isAdminEmail("ADMIN@example.com", admins ?? []), true);
  assert.equal(isAdminEmail("reviewer@example.com", admins ?? []), false);
  const access = { admins: admins ?? [], lawyers: lawyers ?? [] };
  assert.equal(staffIsAdmin("reviewer@example.com", access), false);
  assert.equal(staffCanReview("reviewer@example.com", access), true);
  assert.equal(staffCanReview("admin@example.com", access), true);
  assert.equal(staffCanReview("member@example.com", access), false);
  assert.deepEqual(bootstrapStaffEmailList(" bad, Admin@Example.com,admin@example.com"), ["admin@example.com"]);
});

test("staff access updates reject malformed, oversized, or mass-assigned input", () => {
  assert.equal(readStaffAccessUpdate({ admins: ["not-an-email"], lawyers: [], revision }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [12], revision }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [], revision: "old" }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [], revision, isAdmin: true }), null);
  assert.equal(readStaffEmailList(Array.from({ length: 101 }, (_, index) => `person${index}@example.com`)), null);
});

test("only an existing admin can update lists and cannot remove their own access or the last admin", () => {
  const current = { admins: ["owner@example.com", "other@example.com"], lawyers: ["reviewer@example.com"] };
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: ["other@example.com"], lawyers: [] }), "cannot_remove_self");
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: [], lawyers: [] }), "last_admin");
  assert.equal(staffAccessUpdateError("outsider@example.com", current, { admins: current.admins, lawyers: [] }), "forbidden");
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: current.admins, lawyers: ["new@example.com"] }), null);
});
