import assert from "node:assert/strict";
import test from "node:test";

import { layoutPdf } from "../../src/lib/contracts/pdf";
import { readSlaDraftInput } from "../../src/lib/contracts/sla-intake/draft-input";
import { buildSlaDraftPdf } from "../../src/lib/contracts/sla-intake/review-pdf";
import { slaDraftPreviewModel } from "../../src/lib/contracts/sla-intake/preview-model";
import { renderSlaDraft } from "../../src/lib/contracts/sla-intake/render";
import { evaluateSlaRiskSubmission, readSlaRiskSubmission } from "../../src/lib/contracts/sla-intake/submission";
import { buildSlaIntakeReviewSections } from "../../src/lib/contracts/sla-intake/review-sections";
import { verifyRecordCard } from "../../src/lib/contracts/sla-intake/verify";
import { SLA_BILLING_OPTIONS, SLA_SUPPORT_OPTIONS } from "../../src/lib/contracts/sla-intake/service-levels";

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
    draftTerms: { serviceHours: "24 hours a day, every day" },
    milestonesPerYear: null,
    customerType: "none",
    confirmedScope: true,
    acceptedStandards: true,
    ...overrides,
  };
}

test("SLA PDF contains the populated agreement, intake summary, and preliminary risk appendix", () => {
  const source = intake();
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.input.userEmail, "");
  assert.equal(built.input.userCity, "Pune");
  assert.equal(built.input.terms.serviceHours.value, "24 hours a day, every day");
  assert.match(verifyRecordCard(built.input.userMessages, built.input.recordCard).part_a ?? "", /12 social media posts/);
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected a valid draft" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  const risks = evaluateSlaRiskSubmission(source);
  assert.ok(risks && !risks.reviewRequired);
  if (!risks || risks.reviewRequired) return;
  assert.ok(risks.freeThree.every((risk) => ["High", "Medium", "Low"].includes(risk.level)));
  assert.ok(risks.otherRisks?.every((risk) => risk.text.length > 0 && ["High", "Medium", "Low"].includes(risk.level)));
  const sections = [...draft.sections, ...buildSlaIntakeReviewSections(built.input, source, [...risks.freeThree, ...risks.otherRisks])];
  const model = slaDraftPreviewModel(sections);
  const pages = layoutPdf(model);
  const previewText = pages.flat().flatMap((instruction) => instruction.kind === "text" ? [instruction.text] : []).join(" ");
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(sections));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.match(previewText, /PRELIMINARY SERVICE LEVEL AGREEMENT/);
  assert.match(pdf, /PRELIMINARY SERVICE LEVEL AGREEMENT/);
  assert.match(pdf, /Page 1 of/);
  assert.equal(pages.flat().filter((instruction) => instruction.kind === "line").length, 0);
  assert.doesNotMatch(pdf, /RISK REVIEW/);
  assert.match(pdf, /Northstar Studio/);
  assert.match(pdf, /Example Retail Pvt Ltd/);
  assert.match(pdf, /provide 12 social media posts/i);
  assert.match(pdf, /provide 4 reels each month/i);
  assert.match(pdf, /Advertising spend/);
  assert.match(pdf, /delivered remotely/);
  assert.match(pdf, /24 hours a day, every day/);
  assert.match(pdf, /email and phone/);
  assert.match(pdf, /INR 75,000 per month/);
  assert.match(draft.text, /This Agreement does not set a response or resolution time/);
  assert.doesNotMatch(pdf, /support is available|uptime commitment|reply within|fix within/i);
  assert.match(pdf, /60 days/);
  assert.match(pdf, /Pune/);
  assert.match(previewText, /Intake details \(informational, not contract terms\)/);
  assert.match(previewText, /Work category: Agency/);
  assert.match(previewText, /Customer type: None of these/);
  assert.match(previewText, /Your role: Service Provider/);
  assert.match(previewText, /City you work from: Pune/);
  assert.match(previewText, /Service location: Remotely/);
  assert.match(previewText, /Support channel: Email and phone/);
  assert.match(previewText, /Billing: Monthly, after each month/);
  assert.match(previewText, /Payment due: 30 days after invoice/);
  assert.match(previewText, /Initial term: 12 months/);
  assert.match(previewText, /Termination notice: 60 days/);
  assert.match(previewText, /Dispute court city: Pune/);
  assert.doesNotMatch(previewText, /support hours|P1 response|P2 response|uptime commitment/i);
  assert.match(previewText, /Personal data handled: No personal data/);
  assert.match(previewText, /Freelancers or subcontractors for main work: No/);
  assert.match(previewText, /Deposit or bank guarantee requested: No/);
  assert.match(previewText, /Your Udyam registration: No/);
  assert.match(previewText, /Preliminary risk review \(not part of the agreement\)/);
  assert.match(previewText, /A claim by Example Retail Pvt Ltd can reach your personal assets/);
  assert.match(pdf, /not legal advice/i);
  assert.doesNotMatch(pdf, /\{\{|\}\}/);
});

test("a changed risk answer changes the PDF appendix and the expandable risk results", () => {
  const withoutGuarantee = intake();
  const withGuarantee = intake({ quickTaps: { ...intake().quickTaps as Record<string, unknown>, P7: true } });
  const unchangedRisk = evaluateSlaRiskSubmission(withoutGuarantee);
  const changedRisk = evaluateSlaRiskSubmission(withGuarantee);
  assert.ok(unchangedRisk && changedRisk && !unchangedRisk.reviewRequired && !changedRisk.reviewRequired);
  if (!unchangedRisk || !changedRisk || unchangedRisk.reviewRequired || changedRisk.reviewRequired) return;
  const findRisk = (result: typeof changedRisk, id: string) => [...result.freeThree, ...result.otherRisks].find((risk) => risk.id === id);
  assert.equal(findRisk(unchangedRisk, "RL2-09"), undefined);
  const guaranteeRisk = findRisk(changedRisk, "RL2-09");
  assert.ok(guaranteeRisk);
  if (!guaranteeRisk) return;

  const built = readSlaDraftInput(withGuarantee);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const sections = [...draft.sections, ...buildSlaIntakeReviewSections(built.input, withGuarantee, [...changedRisk.freeThree, ...changedRisk.otherRisks])];
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(sections));
  const pages = layoutPdf(slaDraftPreviewModel(sections));
  const previewText = pages.flat().flatMap((instruction) => instruction.kind === "text" ? [instruction.text] : []).join(" ");
  assert.match(previewText, /Deposit or bank guarantee requested: Yes/);
  assert.ok(previewText.includes(guaranteeRisk.title));
  assert.ok(pdf.includes("bank guarantee"));
});

test("category and Udyam answers change the SLA clauses rendered into the PDF", () => {
  const cases = [
    { category: "software", hours: "within 4 hours" },
    { category: "facility", hours: "within 24 hours" },
  ];
  for (const { category, hours } of cases) {
    const source = intake({
      category,
      ...(category === "facility" ? { quickTaps: { P1: "proprietorship", P3: "no", P8: "no", P7: false } } : {}),
    });
    const built = readSlaDraftInput(source);
    assert.equal(built.ok, true, category);
    if (!built.ok) return;
    const draft = renderSlaDraft(built.input);
    assert.equal(draft.ok, true, category);
    if (!draft.ok) return;
    const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
    assert.ok(pdf.includes(hours), `${category} did not update the breach-notice clause`);
  }

  const registered = intake({ quickTaps: { ...intake().quickTaps as Record<string, unknown>, P3: "yes" } });
  const built = readSlaDraftInput(registered);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
  assert.match(draft.text, /registered as a micro or small enterprise/);
  assert.ok(pdf.includes("Udyam"));
  assert.doesNotMatch(draft.text, /simple interest at 18 percent/);
});

test("SLA PDF uses the modal work city separately from the dispute court city", () => {
  const source = intake({
    answers: {
      ...intake().answers as Record<string, unknown>,
      user_city: { raw: "Bengaluru", method: "typed" },
    },
    standardTerms: { billing: "Monthly, after each month", courtCity: "Chennai", support: "Email and phone" },
  });
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true, built.ok ? "expected valid distinct-city answers" : JSON.stringify(built.issues));
  if (!built.ok) return;
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected rendered distinct-city answers" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
  assert.ok(pdf.includes("based in Bengaluru"));
  assert.ok(pdf.includes("courts at Chennai"));
});

test("every billing and support choice shown in the SLA modal produces a populated draft", () => {
  for (const billing of SLA_BILLING_OPTIONS) {
    for (const support of SLA_SUPPORT_OPTIONS) {
      const source = intake({ standardTerms: { billing, courtCity: "Pune", support } });
      const built = readSlaDraftInput(source);
      assert.equal(built.ok, true, `${billing} / ${support}: ${built.ok ? "" : built.issues.join(", ")}`);
      if (!built.ok) continue;
      const draft = renderSlaDraft(built.input);
      assert.equal(draft.ok, true, `${billing} / ${support}: ${draft.ok ? "" : draft.issues.join(", ")}`);
      if (!draft.ok) continue;
      const billingText = billing === "On milestones" ? "on the agreed milestones"
        : billing === "One-time, upfront" ? "once, upfront"
          : billing === "Monthly, after each month" ? "monthly, after each month"
            : billing === "Monthly, in advance" ? "monthly in advance"
              : billing === "Quarterly, in advance" ? "quarterly in advance" : "quarterly, after each quarter";
      assert.ok(draft.text.includes(`invoiced ${billingText}`), `${billing} did not appear in rendered draft`);
      const supportText = support === "Email and phone" ? "email and phone"
        : support === "Email only" ? "email only"
          : support === "Phone only" ? "phone only" : "ticket portal and email";
      assert.ok(draft.text.includes(`report problems through ${supportText}`), `${support} did not appear in rendered draft`);
    }
  }
});

test("the mockup's open-ended term produces an open-ended clause and conservative risk horizon", () => {
  const source = intake({
    answers: {
      ...intake().answers as Record<string, unknown>,
      initial_term_months: { raw: "Until ended by notice", method: "chip" },
    },
  });
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true, built.ok ? "expected an open-ended draft input" : JSON.stringify(built.issues));
  if (!built.ok) return;
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected open-ended clause wording" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  assert.match(draft.text, /continues until either party ends it under clause 6/);
  const risk = readSlaRiskSubmission(source);
  assert.ok(risk.ok && !risk.reviewRequired);
  if (!risk.ok || risk.reviewRequired) return;
  assert.equal(risk.answers.initial_term_months, 120);
  assert.equal(risk.answers.initial_term_open_ended, true);
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
  assert.match(pdf, /continues until either party ends it under clause 6/);
  assert.match(pdf, /Northstar Studio/);
});

test("SLA PDF preserves provider-premises delivery and the milestone count", () => {
  const source = intake({
    preChat: { role: "customer", userName: "Example Retail Pvt Ltd", otherName: "Northstar Studio" },
    quickTaps: { P1: "proprietorship", P2: "yes", P3: "no", P3c: "no", P7: false, P8: "no", P9b: false, P9c: false, D1: ["none"] },
    answers: {
      ...intake().answers as Record<string, unknown>,
      service_description: { raw: "Design and deliver a new website", method: "typed" },
      onsite: { raw: "at their own place", method: "chip" },
      fee_unit: { raw: "milestone", method: "chip" },
    },
    milestonesPerYear: 4,
  });
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true, built.ok ? "expected the milestone draft input" : JSON.stringify(built.issues));
  if (!built.ok) return;
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected the milestone draft" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
  assert.match(draft.text, /delivered at the Service Provider's premises/);
  assert.match(pdf, /delivered at the Service Provider's/);
  assert.match(draft.text, /24 hours a day, every day/);
  assert.match(draft.text, /INR 75,000 per milestone \(4 milestones per year\)/);
  assert.match(pdf, /INR 75,000 per milestone/);
  assert.match(pdf, /4 milestones per year/);
});

test("SLA draft wording preserves customer-premises and hybrid delivery answers", () => {
  const cases = [
    { role: "provider" as const, raw: "at their premises", expected: "at the Customer's premises" },
    { role: "provider" as const, raw: "hybrid", expected: "at the relevant premises and remotely" },
  ];
  for (const { role, raw, expected } of cases) {
    const source = intake({
      preChat: { role, userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
      answers: { ...intake().answers as Record<string, unknown>, onsite: { raw, method: "typed" } },
    });
    const built = readSlaDraftInput(source);
    assert.equal(built.ok, true, built.ok ? raw : JSON.stringify(built.issues));
    if (!built.ok) return;
    const draft = renderSlaDraft(built.input);
    assert.equal(draft.ok, true, draft.ok ? raw : JSON.stringify(draft.issues));
    if (!draft.ok) return;
    assert.ok(draft.text.includes(`The Services are delivered ${expected}.`));
  }
});

test("SLA draft keeps literal punctuation in an accepted exclusion", () => {
  const source = intake({
    answers: {
      ...intake().answers as Record<string, unknown>,
      exclusions: { raw: "Support for `ACME` and **Pro**", method: "typed" },
    },
  });
  const built = readSlaDraftInput(source);
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.input.terms.exclusions.value, "Support for `ACME` and **Pro**");
  const draft = renderSlaDraft(built.input);
  assert.equal(draft.ok, true, draft.ok ? "expected a valid draft" : JSON.stringify(draft.issues));
  if (!draft.ok) return;
  assert.match(draft.text, /Support for `ACME` and \*\*Pro\*\*/);
  const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
  assert.match(pdf, /Support for `ACME` and \*\*Pro\*\*/);
  assert.doesNotMatch(pdf, /\{\{|\}\}/);
});

test("only eligible customer types can produce an SLA draft", () => {
  const quickTaps = { P1: "proprietorship", P2: "yes", P3: "no", P3c: "no", P7: false, P8: "no", P9b: false, P9c: false, D1: ["none"] };
  const customerTypes = ["none", "bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"];
  const categories = ["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"];
  for (const customerType of customerTypes) {
    for (const category of categories) {
      const source = intake({ customerType, category, quickTaps });
      const built = readSlaDraftInput(source);
      if (customerType !== "none") {
        assert.deepEqual(built, { ok: false, issues: ["invalid_intake"] }, `${category}/${customerType}`);
        continue;
      }
      assert.equal(built.ok, true, `${category}/${customerType}`);
      if (!built.ok) return;
      assert.equal(built.input.customerType, customerType);
      const draft = renderSlaDraft(built.input);
      assert.equal(draft.ok, true, draft.ok ? `${category}/${customerType}` : `${category}/${customerType} ${JSON.stringify(draft.issues)}`);
      if (!draft.ok) return;
      const pdf = new TextDecoder().decode(buildSlaDraftPdf(draft.sections));
      assert.match(pdf, /PRELIMINARY SERVICE LEVEL AGREEMENT/);
      assert.doesNotMatch(pdf, /outside the free review|No draft was created/);
    }
  }
});

test("SLA draft refuses missing service hours and open terms, and still drafts when MSME status is unknown", () => {
  assert.deepEqual(readSlaDraftInput(intake({ draftTerms: undefined })), { ok: false, issues: ["draft_terms_incomplete"] });
  assert.deepEqual(readSlaDraftInput(intake({ draftTerms: { serviceHours: "" } })), { ok: false, issues: ["draft_terms_incomplete"] });
  assert.deepEqual(readSlaDraftInput(intake({ draftTerms: { serviceHours: "24 hours a day", supportHours: "Mon–Fri" } })), { ok: false, issues: ["invalid_intake"] });
  const uncertain = intake({ quickTaps: { ...intake().quickTaps as Record<string, unknown>, P3: "not_sure" } });
  const uncertainDraft = readSlaDraftInput(uncertain);
  assert.equal(uncertainDraft.ok, true);
  if (!uncertainDraft.ok) return;
  assert.equal(uncertainDraft.input.terms.providerMsme.value, "not_sure");
  const open = intake({ answers: { ...intake().answers as Record<string, unknown>, exclusions: { raw: "Not sure", method: "not_sure" } } });
  assert.deepEqual(readSlaDraftInput(open), { ok: false, issues: ["open_terms"] });
});

test("a short description and a customer deal without an MSME question still produce the PDF", () => {
  const short = intake({
    customerType: "none",
    answers: {
      ...intake().answers as Record<string, unknown>,
      service_description: { raw: "IT help", method: "typed" },
    },
  });
  const shortDraft = readSlaDraftInput(short);
  assert.equal(shortDraft.ok, true, shortDraft.ok ? "expected a short-description draft" : JSON.stringify(shortDraft.issues));
  if (!shortDraft.ok) return;
  const shortRendered = renderSlaDraft(shortDraft.input);
  assert.equal(shortRendered.ok, true, shortRendered.ok ? "expected the short draft text" : JSON.stringify(shortRendered.issues));
  if (!shortRendered.ok) return;
  const shortPdf = new TextDecoder().decode(buildSlaDraftPdf(shortRendered.sections));
  assert.match(shortPdf, /PRELIMINARY SERVICE LEVEL AGREEMENT/);

  const customer = intake({
    preChat: { role: "customer", userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
    category: "bpo",
    customerType: "none",
    quickTaps: { P1: "proprietorship", D1: ["none"], P9c: false, P8: "no" },
  });
  const customerDraft = readSlaDraftInput(customer);
  assert.equal(customerDraft.ok, true, customerDraft.ok ? "expected a customer draft" : JSON.stringify(customerDraft.issues));
  if (!customerDraft.ok) return;
  assert.equal(customerDraft.input.terms.providerMsme.value, "not_sure");
  const rendered = renderSlaDraft(customerDraft.input);
  assert.equal(rendered.ok, true, rendered.ok ? "expected the customer PDF source" : JSON.stringify(rendered.issues));
});
