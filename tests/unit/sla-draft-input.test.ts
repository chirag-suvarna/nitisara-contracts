import assert from "node:assert/strict";
import test from "node:test";

import { readSlaDraftInput } from "../../src/lib/contracts/sla-intake/draft-input";
import { buildSlaReviewPdf } from "../../src/lib/contracts/sla-intake/review-pdf";
import { renderSlaDraft } from "../../src/lib/contracts/sla-intake/render";
import { evaluateSlaRiskSubmission } from "../../src/lib/contracts/sla-intake/submission";
import { verifyRecordCard } from "../../src/lib/contracts/sla-intake/verify";

function intake(overrides: Record<string, unknown> = {}) {
  return {
    preChat: { role: "provider", userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
    answers: {
      user_city: { raw: "Pune", method: "typed" },
      service_description: { raw: "Provide 12 social media posts and 4 reels each month", method: "typed" },
      exclusions: { raw: "Advertising spend", method: "typed" },
      onsite: { raw: "online", method: "chip" },
      fee_amount: { raw: "75000", method: "typed" },
      fee_unit: { raw: "month", method: "chip" },
      payment_days: { raw: "30 days", method: "chip" },
      initial_term_months: { raw: "12 months", method: "chip" },
      termination_notice_days: { raw: "60 days", method: "chip" },
    },
    category: "agency",
    quickTaps: { P1: "proprietorship", P3: "no", P9b: false, D1: ["none"], P7: false },
    standardTerms: { billing: "Monthly, after each month", courtCity: "Pune", support: "Email and phone" },
    draftTerms: {
      supportHours: "Monday to Friday, 9 am to 6 pm IST",
      serviceHours: "Monday to Friday, 9 am to 6 pm IST",
      responseTimes: { p1Response: "1 hour", p1Resolution: "4 hours", p2Response: "4 business hours", p2Resolution: "2 business days" },
      uptimeTarget: "none",
    },
    milestonesPerYear: null,
    customerType: "none",
    confirmedScope: true,
    acceptedStandards: true,
    ...overrides,
  };
}

test("SLA draft input uses validated answers and renders an unreviewed PDF with the same risks", () => {
  const source = intake();
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.input.userEmail, "");
  assert.equal(built.input.userCity, "Pune");
  assert.equal(built.input.terms.responseTimes.value.p1Resolution, "4 hours");
  assert.match(verifyRecordCard(built.input.userMessages, built.input.recordCard).part_a ?? "", /12 social media posts/);
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected a valid draft" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  const risks = evaluateSlaRiskSubmission(source);
  assert.ok(risks && !risks.reviewRequired);
  if (!risks || risks.reviewRequired) return;
  const pdf = new TextDecoder().decode(buildSlaReviewPdf(draft.sections, risks));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.match(pdf, /PRELIMINARY SLA DRAFT/);
  assert.match(pdf, /RISK REVIEW/);
  assert.match(pdf, /Advertising spend/);
  assert.match(pdf, /4 business hours/);
  assert.match(pdf, /not legal advice/i);
  assert.doesNotMatch(pdf, /\{\{|\}\}/);
});

test("SLA draft refuses missing service levels, open terms, and unconfirmed provider MSME status", () => {
  assert.deepEqual(readSlaDraftInput(intake({ draftTerms: undefined })), { ok: false, issues: ["draft_terms_incomplete"] });
  const uncertain = intake({ quickTaps: { ...intake().quickTaps as Record<string, unknown>, P3: "not_sure" } });
  assert.deepEqual(readSlaDraftInput(uncertain), { ok: false, issues: ["provider_msme_unresolved"] });
  const open = intake({ answers: { ...intake().answers as Record<string, unknown>, exclusions: { raw: "Not sure", method: "not_sure" } } });
  assert.deepEqual(readSlaDraftInput(open), { ok: false, issues: ["open_terms"] });
});
