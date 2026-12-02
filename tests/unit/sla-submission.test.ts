import assert from "node:assert/strict";
import test from "node:test";

import { readSlaDraftInput } from "../../src/lib/contracts/sla-intake/draft-input";
import { evaluateSlaRiskSubmission, readSlaRiskSubmission } from "../../src/lib/contracts/sla-intake/submission";

function request(overrides: Record<string, unknown> = {}) {
  return {
    preChat: { role: "provider", userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
    answers: {
      user_city: { raw: "Pune", method: "typed" },
      service_description: { raw: "12 social media posts and 4 reels each month", method: "typed" },
      exclusions: { raw: "Advertising spend", method: "typed" },
      onsite: { raw: "online", method: "chip" },
      fee_amount: { raw: "75000", method: "typed" },
      fee_unit: { raw: "month", method: "chip" },
      payment_days: { raw: "30 days", method: "chip" },
      initial_term_months: { raw: "12 months", method: "chip" },
      termination_notice_days: { raw: "60 days", method: "chip" },
    },
    category: "agency",
    quickTaps: { P1: "proprietorship", P3: "no", P9b: false, D1: ["none"] },
    standardTerms: { billing: "Monthly, after each month", courtCity: "Pune", support: "Email and phone" },
    milestonesPerYear: null,
    customerType: "none",
    confirmedScope: true,
    acceptedStandards: true,
    ...overrides,
  };
}

test("public SLA intake derives a deterministic risk review from validated paragraph answers", () => {
  const result = evaluateSlaRiskSubmission(request());
  assert.ok(result);
  assert.equal(result.reviewRequired, false);
  assert.ok(result.freeThree.length <= 3);
  assert.ok(result.freeThree.every((risk) => risk.id.startsWith("RL2-") && risk.title && risk.text));
  assert.ok(Array.isArray(result.otherRisks));
});

test("SLA risk review does not infer omitted support or service promises", () => {
  const customer = {
    preChat: { role: "customer", userName: "Retail Customer Co", otherName: "Northstar Studio" },
    quickTaps: { P1: "company", P8: "no", P3c: "no", D1: ["none"] },
  };
  const source = request({ ...customer, draftTerms: { serviceHours: "Every day, 24 hours a day" } });
  const parsed = readSlaRiskSubmission(source);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.reviewRequired, false);
  assert.equal("uptime_commitment" in parsed.answers, false);
  const result = evaluateSlaRiskSubmission(source);
  assert.ok(result && !result.reviewRequired);
  if (!result || result.reviewRequired) return;
  const riskIds = [...result.freeThree, ...(result.otherRisks ?? [])].map((risk) => risk.id);
  assert.equal(riskIds.includes("RL2-36"), false);

  const legacyTerms = {
    serviceHours: "Every day, 24 hours a day",
    supportHours: "Monday to Friday, 9 am to 6 pm IST",
    responseTimes: { p1Response: "1 hour", p1Resolution: "4 hours", p2Response: "4 hours", p2Resolution: "2 days" },
    uptimeTarget: "99.9",
  };
  assert.equal(readSlaRiskSubmission(request({ draftTerms: legacyTerms })).ok, false);
  assert.equal(readSlaDraftInput(request({ draftTerms: legacyTerms })).ok, false);
});

test("advisor-required customer types stop before SLA draft input is accepted", () => {
  const source = request({ customerType: "bank_nbfc" });
  const parsed = readSlaRiskSubmission(source);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.reviewRequired, true);

  const result = evaluateSlaRiskSubmission(source);
  assert.ok(result);
  if (!result) return;
  assert.equal(result.reviewRequired, true);
  assert.deepEqual(result.freeThree, []);
  assert.deepEqual(result.otherRisks, []);

  const advisorBeforeDraftTerms = readSlaRiskSubmission(request({
    customerType: "bank_nbfc",
    draftTerms: { supportHours: "old value", serviceHours: "old value", uptimeTarget: "old value" },
  }));
  assert.equal(advisorBeforeDraftTerms.ok, true);
  if (advisorBeforeDraftTerms.ok) assert.equal(advisorBeforeDraftTerms.reviewRequired, true);

  assert.deepEqual(readSlaDraftInput({
    ...source,
    draftTerms: { serviceHours: "24 hours a day, every day" },
  }), { ok: false, issues: ["invalid_intake"] });
});

test("customer types other than none route to advisor review", () => {
  for (const customerType of ["none", "bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"]) {
    const result = evaluateSlaRiskSubmission(request({ customerType }));
    assert.ok(result, customerType);
    assert.equal(result.reviewRequired, customerType !== "none", customerType);
    if (customerType !== "none") {
      assert.deepEqual(result.freeThree, [], customerType);
      assert.deepEqual(result.otherRisks, [], customerType);
      continue;
    }
    assert.ok(result.freeThree.length > 0, customerType);
    const parsed = readSlaRiskSubmission(request({ customerType }));
    assert.equal(parsed.ok, true, customerType);
    assert.equal(parsed.reviewRequired, false, customerType);
    if (!parsed.ok || parsed.reviewRequired) return;
    assert.equal(parsed.answers.customer_type, customerType);
  }
});

test("every work category routes regulated customers to advisor review", () => {
  const quickTaps = { P1: "proprietorship", P2: "yes", P3: "no", P3c: "no", P7: false, P8: "no", P9b: false, P9c: false, D1: ["none"] };
  for (const category of ["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"]) {
    const result = evaluateSlaRiskSubmission(request({ category, quickTaps, customerType: "bank_nbfc" }));
    assert.ok(result, category);
    assert.equal(result.reviewRequired, true, category);
    assert.deepEqual(result.freeThree, [], category);
  }
});

test("quarterly fees annualize from the stated period and milestone estimates require an entered count", () => {
  const answers = request().answers as Record<string, unknown>;
  const quarter = readSlaRiskSubmission(request({
    answers: { ...answers, fee_unit: { raw: "quarter", method: "typed" } },
  }));
  assert.equal(quarter.ok, true);
  if (quarter.ok && !quarter.reviewRequired) {
    assert.equal(quarter.answers.fee_amount, 300_000);
    assert.equal(quarter.answers.fee_unit, "year");
  }

  const milestoneAnswers = { ...answers, fee_unit: { raw: "milestone", method: "chip" } };
  assert.equal(readSlaRiskSubmission(request({ answers: milestoneAnswers })).ok, false);
  const milestone = readSlaRiskSubmission(request({ answers: milestoneAnswers, milestonesPerYear: 4 }));
  assert.equal(milestone.ok, true);
  if (milestone.ok && !milestone.reviewRequired) {
    assert.equal(milestone.answers.fee_unit, "milestone");
    assert.equal(milestone.answers.milestones_per_year, 4);
  }
});

test("the intake rejects unreadable, incomplete, unapproved, and unsupported answers", () => {
  assert.equal(readSlaRiskSubmission(request({ acceptedStandards: false })).ok, false);
  assert.equal(readSlaRiskSubmission(request({ category: "unknown" })).ok, false);
  assert.equal(readSlaRiskSubmission(request({ quickTaps: { P1: "proprietorship" } })).ok, false);
  assert.equal(readSlaRiskSubmission(request({ standardTerms: { billing: "anything", courtCity: "Pune", support: "Email and phone" } })).ok, false);
  assert.equal(readSlaRiskSubmission(request({ standardTerms: { billing: "Monthly, quarterly, after each month", courtCity: "Pune", support: "Email and phone" } })).ok, false);
  assert.equal(readSlaRiskSubmission(request({ answers: { ...request().answers, fee_amount: { raw: "1e5", method: "typed" } } })).ok, false);
  const answers = request().answers as Record<string, unknown>;
  const late = readSlaRiskSubmission(request({ answers: { ...answers, payment_days: { raw: "200 days", method: "typed" } } }));
  assert.equal(late.ok, false);
  if (!late.ok) assert.equal(late.error, "term_out_of_range");
  const brief = readSlaRiskSubmission(request({ answers: { ...answers, service_description: { raw: "IT help", method: "typed" } }, customerType: "bank_nbfc" }));
  assert.equal(brief.ok, true);
  if (brief.ok) assert.equal(brief.reviewRequired, true);
});
