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
  assert.deepEqual(bootstrapStaffEmailList(undefined), []);
  assert.deepEqual(bootstrapStaffEmailList(""), []);
  assert.deepEqual(readStaffAccessUpdate({
    admins: [" Admin@Example.com "], lawyers: [" Lawyer@Example.com "], revision,
  }), { admins: ["admin@example.com"], lawyers: ["lawyer@example.com"], revision });
});

test("staff access updates reject malformed, oversized, or mass-assigned input", () => {
  assert.equal(readStaffAccessUpdate({ admins: ["not-an-email"], lawyers: [], revision }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [12], revision }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [], revision: "old" }), null);
  assert.equal(readStaffAccessUpdate({ admins: [], lawyers: [], revision, isAdmin: true }), null);
  assert.equal(readStaffEmailList(Array.from({ length: 101 }, (_, index) => `person${index}@example.com`)), null);
});

test("staff allowlist validators enforce email boundaries and UUID revision version and variant", () => {
  assert.equal(readStaffEmailList(["owner@x.co"])?.[0], "owner@x.co");
  const maximumEmail = `${"x".repeat(62)}@${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}`;
  assert.equal(maximumEmail.length, 254);
  assert.equal(readStaffEmailList([maximumEmail])?.[0], maximumEmail);
  const overLimitEmail = `${"x".repeat(63)}@${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}`;
  assert.equal(overLimitEmail.length, 255);
  assert.equal(readStaffEmailList([overLimitEmail]), null);
  assert.equal(readStaffEmailList(Array.from({ length: 100 }, (_, index) => `person${index}@example.com`))?.length, 100);

  for (const email of [
    "éowner@example.com",
    "owner@example.comé",
    "owner@-example.com",
    "owner@example-.com",
    "owner@example.c",
    `owner@${"a".repeat(64)}.com`,
  ]) {
    assert.equal(readStaffEmailList([email]), null, email);
  }

  const valid = { admins: [], lawyers: [], revision };
  for (const invalidRevision of [
    `prefix${revision}`,
    `${revision}suffix`,
    "00000000-0000-9000-8000-000000000001",
    "00000000-0000-4000-7000-000000000001",
  ]) {
    assert.equal(readStaffAccessUpdate({ ...valid, revision: invalidRevision }), null, invalidRevision);
  }
  for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35]) {
    const invalidRevision = `${revision.slice(0, index)}g${revision.slice(index + 1)}`;
    assert.equal(readStaffAccessUpdate({ ...valid, revision: invalidRevision }), null, `revision index ${index}`);
  }
  const segments = revision.split("-");
  const tooShort = ["0", "0", "40", "80", "0"];
  const nonHex = ["g".repeat(8), "g".repeat(4), `4${"g".repeat(3)}`, `8${"g".repeat(3)}`, "g".repeat(12)];
  for (const index of segments.keys()) {
    const shortRevision = [...segments];
    shortRevision[index] = tooShort[index];
    assert.equal(readStaffAccessUpdate({ ...valid, revision: shortRevision.join("-") }), null, `short revision segment ${index}`);
    const invalidCharacters = [...segments];
    invalidCharacters[index] = nonHex[index];
    assert.equal(readStaffAccessUpdate({ ...valid, revision: invalidCharacters.join("-") }), null, `non-hex revision segment ${index}`);
  }
});

test("only an existing admin can update lists and cannot remove their own access or the last admin", () => {
  const current = { admins: ["owner@example.com", "other@example.com"], lawyers: ["reviewer@example.com"] };
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: ["other@example.com"], lawyers: [] }), "cannot_remove_self");
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: [], lawyers: [] }), "last_admin");
  assert.equal(staffAccessUpdateError("outsider@example.com", current, { admins: current.admins, lawyers: [] }), "forbidden");
  assert.equal(staffAccessUpdateError("owner@example.com", current, { admins: current.admins, lawyers: ["new@example.com"] }), null);
});
