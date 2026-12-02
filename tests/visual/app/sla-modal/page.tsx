"use client";

import { useState } from "react";

import { SlaIntakeDialog, type SlaIntakeSubmission } from "@/components/product/sla-intake-dialog";
import { readSlaDraftInput } from "@/lib/contracts/sla-intake/draft-input";
import { renderSlaDraft } from "@/lib/contracts/sla-intake/render";
import { evaluateSlaRiskSubmission } from "@/lib/contracts/sla-intake/submission";
import { buildSlaIntakeReviewSections } from "@/lib/contracts/sla-intake/review-sections";
import { buildSlaDraftPdf } from "@/lib/contracts/sla-intake/review-pdf";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function createLocalPreview(submission: SlaIntakeSubmission) {
  const source = {
    preChat: submission.preChat,
    answers: submission.answers,
    category: submission.category,
    quickTaps: submission.quickTaps,
    standardTerms: {
      billing: submission.standardTerms.billing.value,
      courtCity: submission.standardTerms.courtCity.value,
      support: submission.standardTerms.support.value,
    },
    draftTerms: submission.draftTerms,
    milestonesPerYear: submission.milestonesPerYear,
    customerType: submission.customerType,
    confirmedScope: submission.confirmedScope,
    acceptedStandards: submission.acceptedStandards,
  };
  const risk = evaluateSlaRiskSubmission(source);
  if (!risk) throw new Error("intake_validation_failed");
  if (risk.reviewRequired) return risk;
  const parsed = readSlaDraftInput(source);
  if (!parsed.ok) throw new Error(`draft_input_failed:${parsed.issues.join(",")}`);
  const draft = renderSlaDraft(parsed.input);
  if (!draft.ok) throw new Error(`draft_render_failed:${draft.issues.join(",")}`);
  const sections = [
    ...draft.sections,
    ...buildSlaIntakeReviewSections(parsed.input, source, [...risk.freeThree, ...risk.otherRisks]),
  ];
  return {
    ...risk,
    draftSections: sections,
    draftPdfBase64: toBase64(buildSlaDraftPdf(sections)),
  };
}

export default function SlaModalFixture() {
  const [open, setOpen] = useState(true);
  return <SlaIntakeDialog open={open} onClose={() => setOpen(false)} onSubmit={createLocalPreview} />;
}
