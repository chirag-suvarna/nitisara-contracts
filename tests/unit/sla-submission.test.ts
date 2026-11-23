import assert from "node:assert/strict";
import test from "node:test";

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

test("regulated and non-India customer declarations route away from the free risk review", () => {
  for (const customerType of ["bank_nbfc", "insurer", "government", "abroad", "consumer"]) {
    const result = evaluateSlaRiskSubmission(request({ customerType }));
    assert.deepEqual(result, { reviewRequired: true, freeThree: [], otherRisks: [] }, customerType);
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
});
