import assert from "node:assert/strict";
import test from "node:test";

import { hasCompanyWord, readD1Selection, selectQuickTaps, type QuickTapContext } from "../../src/lib/contracts/sla-intake/probes";

function ids(rows: readonly { id: string }[]): string[] {
  return rows.map((row) => row.id);
}

const PROVIDER: QuickTapContext = {
  role: "provider",
  category: "consulting",
  userName: "Kiran Creative Studio",
  otherName: "Bluepeak Foods",
};

test("provider quick taps keep required rows first and move the fifth row after the result", () => {
  const selected = selectQuickTaps(PROVIDER);
  assert.deepEqual(ids(selected.quick), ["P1", "P3", "P9b", "D1"]);
  assert.deepEqual(ids(selected.inline), []);
  assert.deepEqual(ids(selected.afterResult), ["P7"]);
  assert.equal(selected.quick.find((row) => row.id === "D1")?.multi, true);
});

test("partnership registration is required inline below P1 without using a row", () => {
  const selected = selectQuickTaps({ ...PROVIDER, userEntityAnswer: "partnership" });
  assert.deepEqual(ids(selected.quick), ["P1", "P3", "P9b", "D1"]);
  assert.deepEqual(ids(selected.inline), ["P2"]);
  assert.equal(selected.inline[0]?.inlineAfter, "P1");
  assert.equal(selected.inline[0]?.required, true);
  assert.deepEqual(ids(selected.afterResult), ["P7"]);
});

test("company names use the reference engine's entity words and make P8 eligible", () => {
  assert.equal(hasCompanyWord("Acme LLP"), true);
  assert.equal(hasCompanyWord("Acme Pvt Ltd"), true);
  assert.equal(hasCompanyWord("Acme Studio"), false);
  const selected = selectQuickTaps({ ...PROVIDER, userName: "Kiran Creative Studio LLP" });
  assert.deepEqual(ids(selected.quick), ["P3", "P9b", "D1", "P8"]);
  assert.deepEqual(ids(selected.afterResult), ["P7"]);
});

test("recipient rows prioritize core activity, then group companies, then vendor Udyam", () => {
  const selected = selectQuickTaps({
    role: "customer", category: "staffing", userName: "Kiran Creative Studio", otherName: "Bluepeak Foods Pvt Ltd",
  });
  assert.deepEqual(ids(selected.quick), ["P1", "D1", "P9c", "P8"]);
  assert.deepEqual(ids(selected.afterResult), ["P3c"]);
  assert.match(selected.afterResult[0]?.question ?? "", /Bluepeak Foods Pvt Ltd/);
  assert.match(selected.afterResult[0]?.helper ?? "", /Not sure/);

  const withRoom = selectQuickTaps({
    role: "customer", category: "staffing", userName: "Kiran Creative Studio LLP", otherName: "Bluepeak Foods Pvt Ltd",
  });
  assert.deepEqual(ids(withRoom.quick), ["D1", "P9c", "P8", "P3c"]);
  assert.deepEqual(ids(withRoom.afterResult), []);
});

test("category and pre-known slots suppress only the matching questions", () => {
  const facility = selectQuickTaps({ ...PROVIDER, category: "facility" });
  assert.deepEqual(ids(facility.quick), ["P1", "P3", "P7"]);

  const known = selectQuickTaps({
    ...PROVIDER,
    knownSlots: ["provider_msme", "personal_data"],
  });
  assert.deepEqual(ids(known.quick), ["P1", "P9b", "D1", "P7"]);
  assert.deepEqual(ids(known.afterResult), []);
  const fullyKnown = selectQuickTaps({
    ...PROVIDER,
    knownSlots: ["provider_msme", "personal_data", "sensitive_categories"],
  });
  assert.deepEqual(ids(fullyKnown.quick), ["P1", "P9b", "P7"]);
});

test("D1 maps exclusive and multiple picks to the two engine fields", () => {
  assert.deepEqual(readD1Selection(["none"]), { personal_data: "no", sensitive_categories: ["none"] });
  assert.deepEqual(readD1Selection(["contact_only"]), { personal_data: "contact_only", sensitive_categories: ["none"] });
  assert.deepEqual(readD1Selection(["personal"]), { personal_data: "yes", sensitive_categories: ["none"] });
  assert.deepEqual(readD1Selection(["personal", "bank_card", "abroad"]), {
    personal_data: "yes", sensitive_categories: ["bank_card", "abroad"],
  });
  assert.deepEqual(readD1Selection(["health", "children"]), {
    personal_data: "yes", sensitive_categories: ["health", "children"],
  });
});

test("D1 rejects empty, duplicate, unknown, and conflicting exclusive picks", () => {
  for (const value of [null, [], ["none", "personal"], ["contact_only", "abroad"], ["none", "none"], ["unknown"], [5]]) {
    assert.equal(readD1Selection(value), null);
  }
});
