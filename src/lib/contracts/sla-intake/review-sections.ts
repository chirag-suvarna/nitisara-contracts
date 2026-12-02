import type { SlaEngineAnswers, SlaRulePack } from "./engine";
import { readSlaRiskSubmission } from "./submission";
import type { SlaDraftInput, SlaDraftSection } from "./render";

export type SlaDraftRiskNote = { id: string; level: "High" | "Medium" | "Low"; title: string; text: string };

const CATEGORY_LABELS: Readonly<Record<SlaDraftInput["category"], string>> = {
  it_support: "IT support",
  saas: "SaaS",
  software: "Software",
  bpo: "Business process outsourcing",
  facility: "Facility services",
  logistics: "Logistics",
  agency: "Agency",
  consulting: "Consulting",
  staffing: "Staffing",
};

const CUSTOMER_TYPE_LABELS: Readonly<Record<SlaDraftInput["customerType"], string>> = {
  none: "None of these",
  bank_nbfc: "Bank or NBFC",
  insurer: "Insurer",
  sebi: "SEBI-regulated customer",
  telecom: "Telecom provider",
  government: "Government customer",
  abroad: "Customer outside India",
  consumer: "Consumer-facing service",
};

const ENTITY_LABELS: Readonly<Record<SlaDraftInput["providerEntity"], string>> = {
  company: "Company",
  llp: "LLP",
  partnership: "Partnership firm",
  proprietorship: "Sole proprietorship",
  trust_society: "Trust or society",
  unknown: "Not specified",
};

const SUPPORT_LABELS: Readonly<Record<SlaDraftInput["terms"]["supportChannels"]["value"], string>> = {
  email_phone: "Email and phone",
  email_only: "Email only",
  phone_only: "Phone only",
  email_portal: "Ticket portal and email",
  whatsapp_only: "WhatsApp",
};

const LOCATION_LABELS: Readonly<Record<SlaDraftInput["terms"]["serviceLocation"]["value"], string>> = {
  customer_premises: "At the Customer's premises",
  provider_premises: "At the Service Provider's premises",
  remote: "Remotely",
  hybrid: "At the relevant premises and remotely",
};

const FEE_UNIT_LABELS: Readonly<Record<SlaDraftInput["terms"]["feeUnit"]["value"], string>> = {
  month: "month",
  year: "year",
  milestone: "milestone",
};

const SENSITIVE_LABELS: Readonly<Record<NonNullable<SlaEngineAnswers["sensitive_categories"]>[number], string>> = {
  none: "None",
  bank_card: "Bank or card details",
  health: "Health records",
  biometrics: "Biometrics",
  passwords: "Passwords",
  children: "Children's data",
  abroad: "Data may leave India",
};

function yesNoMaybe(value: string | undefined): string | null {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  if (value === "not_sure") return "Not sure";
  return null;
}

function riskAnswerLines(answers: SlaEngineAnswers): string[] {
  const lines: string[] = [];
  if (answers.user_entity_answer) lines.push(`Business structure: ${ENTITY_LABELS[answers.user_entity_answer]}`);
  const firmRegistered = yesNoMaybe(answers.firm_registered);
  if (firmRegistered) lines.push(`Partnership registration: ${firmRegistered}`);
  const msmeStatus = yesNoMaybe(answers.provider_msme);
  if (msmeStatus) {
    lines.push(`${answers.role === "provider" ? "Your" : "Other party's"} Udyam registration: ${msmeStatus}`);
  }
  if (answers.personal_data) {
    const dataLabel = answers.personal_data === "yes" ? "Yes, personal data" : answers.personal_data === "contact_only" ? "Business contact details only" : "No personal data";
    lines.push(`Personal data handled: ${dataLabel}`);
  }
  if (answers.sensitive_categories?.length) {
    lines.push(`Sensitive data or transfer answers: ${answers.sensitive_categories.map((item) => SENSITIVE_LABELS[item]).join(", ")}`);
  }
  if (answers.subcontractors !== undefined) lines.push(`Freelancers or subcontractors for main work: ${answers.subcontractors ? "Yes" : "No"}`);
  if (answers.core_activity !== undefined) lines.push(`Work is core to your business: ${answers.core_activity ? "Yes" : "No"}`);
  if (answers.group_answer) {
    const groupLabel = answers.group_answer === "no" ? "No" : answers.group_answer === "pay" ? "Yes, a group company will pay" : "Yes, a group company will receive or direct the work";
    lines.push(`Other company in either group: ${groupLabel}`);
  }
  if (answers.security_asked !== undefined) lines.push(`Deposit or bank guarantee requested: ${answers.security_asked ? "Yes" : "No"}`);
  return lines;
}

function billingLabel(frequency: SlaDraftInput["terms"]["billingFrequency"]["value"], timing: SlaDraftInput["terms"]["billingTiming"]["value"]): string {
  if (frequency === "monthly") return timing === "in_advance" ? "Monthly, in advance" : "Monthly, after each month";
  if (frequency === "quarterly") return timing === "in_advance" ? "Quarterly, in advance" : "Quarterly, after each quarter";
  if (frequency === "milestone") return "On milestones";
  return "One-time, upfront";
}

function intakeLines(input: SlaDraftInput): string[] {
  const roleName = input.role === "provider" ? "Service Provider" : "Customer";
  const providerEntity = ENTITY_LABELS[input.providerEntity];
  const customerEntity = ENTITY_LABELS[input.customerEntity];
  const term = input.terms.initialTermMonths.value === "until_terminated"
    ? "Until ended by notice"
    : `${input.terms.initialTermMonths.value} months`;
  const formattedFee = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(input.terms.feeAmount.value);
  const fee = `INR ${formattedFee} per ${FEE_UNIT_LABELS[input.terms.feeUnit.value]}${input.milestonesPerYear === null ? "" : ` (${input.milestonesPerYear} milestones per year)`}`;
  return [
    `Your role: ${roleName}`,
    `Parties: ${input.userName} (${input.role === "provider" ? providerEntity : customerEntity}) and ${input.otherName} (${input.role === "provider" ? customerEntity : providerEntity})`,
    `Work category: ${CATEGORY_LABELS[input.category]}`,
    `Customer type: ${CUSTOMER_TYPE_LABELS[input.customerType]}`,
    `City you work from: ${input.userCity}`,
    `Work: ${input.userMessages[0]}`,
    `Exclusions: ${input.terms.exclusions.value}`,
    `Service location: ${LOCATION_LABELS[input.terms.serviceLocation.value]}`,
    `Service hours: ${input.terms.serviceHours.value}`,
    `Support channel: ${SUPPORT_LABELS[input.terms.supportChannels.value]}`,
    `Fee: ${fee}`,
    `Billing: ${billingLabel(input.terms.billingFrequency.value, input.terms.billingTiming.value)}`,
    `Payment due: ${input.terms.paymentDays.value} days after invoice`,
    `Initial term: ${term}`,
    `Termination notice: ${input.terms.terminationNoticeDays.value} days`,
    `Dispute court city: ${input.terms.courtCity.value}`,
  ];
}

/** Adds a data-driven intake and risk appendix after the agreement pages. */
export function buildSlaIntakeReviewSections(
  input: SlaDraftInput,
  source: unknown,
  risks: readonly SlaDraftRiskNote[],
  pack?: SlaRulePack,
): SlaDraftSection[] {
  const review = readSlaRiskSubmission(source, pack);
  if (!review.ok || review.reviewRequired) return [];
  const sections: SlaDraftSection[] = [
    {
      h: "Intake details (informational, not contract terms)",
      p: [
        "These are the answers used to prepare this preliminary agreement and risk review.",
        ...intakeLines(input),
        "Risk-check answers:",
        ...riskAnswerLines(review.answers),
      ].join("\n"),
    },
    {
      h: "Preliminary risk review (not part of the agreement)",
      p: risks.length ? "These rule-based notes are based on the answers above. This result is preliminary and provisional; eligible follow-up answers can change the ranking. Check before signing." : "No risks were returned for these answers. This is a preliminary automated check, not legal advice.",
    },
  ];
  for (const risk of risks) {
    sections.push({ h: `${risk.level} risk · ${risk.title}`, p: `${risk.text}\nRule: ${risk.id}` });
  }
  return sections;
}
