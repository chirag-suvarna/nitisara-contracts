import { hasCompanyWord, type SlaCategory } from "./probes";
import { DEFAULT_SLA_RULE_PACK, type SlaRulePack } from "./engine";
import { readSlaParagraph, type ParsedSlot, type SlaRole } from "./paragraph";
import { splitPlainScope } from "./scope";
import { readSlaRiskSubmission } from "./submission";
import { readSlaBillingChoice, readSlaSupportChoice } from "./service-levels";
import type { SlaDraftInput, SlaEntity, SlaProvenance } from "./render";

export type SlaDraftTermsInput = {
  serviceHours: string;
};

export type SlaDraftInputResult = { ok: true; input: SlaDraftInput } | { ok: false; issues: string[] };

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  if (Object.getOwnPropertyNames(value).some((key) => ["__proto__", "constructor", "prototype"].includes(key))) return null;
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Reflect.ownKeys(value).every((key) => typeof key === "string" && keys.includes(key));
}

function termValue<T>(slot: ParsedSlot<T>): T | null {
  return slot.value ?? slot.proposedValue ?? null;
}

function entity(value: unknown, name: string): SlaEntity {
  if (value === "partnership" || value === "proprietorship" || value === "company" || value === "llp" || value === "trust_society") return value;
  return hasCompanyWord(name) ? "company" : "unknown";
}

function formalWork(src: string): string {
  const text = src.trim().replace(/^(?:i|we|our business)\s+will\s+/i, "");
  return /^(?:provide|deliver|perform|maintain|support|operate|staff|manage|design|develop|install|transport|process|create|prepare|supply|repair|clean|inspect|handle)\b/i.test(text)
    ? text[0]?.toLowerCase() + text.slice(1)
    : `provide ${text[0]?.toLowerCase()}${text.slice(1)}`;
}

function serviceLocationFromAnswer(raw: string, role: SlaRole): "customer_premises" | "provider_premises" | "remote" | "hybrid" | null {
  const text = raw.toLowerCase().trim();
  if (/\b(?:both|hybrid)\b/.test(text)) return "hybrid";
  if (/\b(?:online|remote(?:ly)?)\b/.test(text)) return "remote";
  if (role === "provider") {
    if (/\b(?:their|client|customer)\b/.test(text)) return "customer_premises";
    if (/\b(?:our|my|provider)\b/.test(text)) return "provider_premises";
  } else {
    if (/\b(?:our|my|customer)\b/.test(text)) return "customer_premises";
    if (/\b(?:their|client|provider)\b/.test(text)) return "provider_premises";
  }
  if (/\bsite\b/.test(text)) return "customer_premises";
  if (/\bown place\b/.test(text)) return role === "provider" ? "provider_premises" : "customer_premises";
  return null;
}

function parseDraftTerms(value: unknown): SlaDraftTermsInput | null {
  const draftTerms = record(value);
  if (!draftTerms || !exactKeys(draftTerms, ["serviceHours"]) ||
      typeof draftTerms.serviceHours !== "string" || draftTerms.serviceHours.trim().length < 2 || draftTerms.serviceHours.length > 120) return null;
  return { serviceHours: draftTerms.serviceHours };
}

/** Builds a draft only from validated user answers and visible, accepted terms. */
export function readSlaDraftInput(value: unknown, pack: SlaRulePack = DEFAULT_SLA_RULE_PACK): SlaDraftInputResult {
  const risk = readSlaRiskSubmission(value, pack);
  if (!risk.ok || risk.reviewRequired) return { ok: false, issues: ["invalid_intake"] };

  const input = record(value);
  const preChat = input && record(input.preChat);
  const answers = input && record(input.answers);
  const standardTerms = input && record(input.standardTerms);
  const quickTaps = input && record(input.quickTaps);
  const terms = parseDraftTerms(input?.draftTerms);
  if (!input || !preChat || !answers || !standardTerms || !quickTaps || !terms ||
      (preChat.role !== "provider" && preChat.role !== "customer") ||
      typeof preChat.userName !== "string" || typeof preChat.otherName !== "string" ||
      typeof input.category !== "string" || typeof input.customerType !== "string" ||
      typeof standardTerms.billing !== "string" || typeof standardTerms.courtCity !== "string" || typeof standardTerms.support !== "string") {
    return { ok: false, issues: ["draft_terms_incomplete"] };
  }

  const role = preChat.role as SlaRole;
  const paragraph = readSlaParagraph(answers, role, input.acceptedStandards === true);
  if (!paragraph.ok || paragraph.paragraph.unreadable.length) return { ok: false, issues: ["paragraph_unreadable"] };
  const parsed = paragraph.paragraph;
  const openTerms = parsed.openTerms;
  if (openTerms.length) return { ok: false, issues: ["open_terms"] };

  const providerMsmeAnswer = role === "provider" ? quickTaps.P3 : quickTaps.P3c;
  const providerMsmeAnswered = providerMsmeAnswer === "yes" || providerMsmeAnswer === "no" || providerMsmeAnswer === "not_sure";
  const providerMsme = providerMsmeAnswered ? providerMsmeAnswer : "not_sure";

  const billing = readSlaBillingChoice(standardTerms.billing);
  const supportChannels = readSlaSupportChoice(standardTerms.support);
  if (!billing || !supportChannels) return { ok: false, issues: ["support_or_billing_unresolved"] };

  const work = parsed.slots.service_description.raw;
  const deliverables = splitPlainScope(work).map(({ src }) => ({ src, text: formalWork(src), kind: "other" as const }));
  const exclusions = parsed.slots.exclusions.raw.trim();
  const recordCard = {
    category: input.category as SlaCategory,
    deliverables,
    ...(exclusions.toLowerCase() === "nothing specific" ? {} : { exclusions: [{ src: exclusions, text: exclusions }] }),
  };
  const userEntity = entity(quickTaps.P1, preChat.userName);
  const otherEntity = entity(undefined, preChat.otherName);
  const providerEntity = role === "provider" ? userEntity : otherEntity;
  const customerEntity = role === "customer" ? userEntity : otherEntity;
  const feeAmount = parsed.normalizedFeeAmount ?? termValue(parsed.slots.fee_amount);
  const feeUnit = parsed.slots.fee_unit.value;
  const serviceLocation = serviceLocationFromAnswer(parsed.slots.onsite.raw, role);
  const milestonesPerYear = input.milestonesPerYear === null
    ? null
    : typeof input.milestonesPerYear === "number" ? input.milestonesPerYear : null;
  const userCity = parsed.slots.user_city.value;
  const paymentDays = termValue(parsed.slots.payment_days);
  const initialTermMonths = termValue(parsed.slots.initial_term_months);
  const terminationNoticeDays = termValue(parsed.slots.termination_notice_days);
  const courtCity = standardTerms.courtCity.trim();
  if (feeAmount === null || feeUnit === null || userCity === null || paymentDays === null || initialTermMonths === null || terminationNoticeDays === null || courtCity.length < 2 ||
      serviceLocation === null ||
      (feeUnit === "milestone") !== (milestonesPerYear !== null)) {
    return { ok: false, issues: ["draft_terms_incomplete"] };
  }

  return {
    ok: true,
    input: {
      role,
      userName: preChat.userName,
      otherName: preChat.otherName,
      userEmail: "",
      userCity,
      milestonesPerYear,
      category: input.category as SlaCategory,
      providerEntity,
      customerEntity,
      customerType: input.customerType as SlaDraftInput["customerType"],
      userMessages: [work, exclusions],
      recordCard,
      acceptedScope: input.confirmedScope === true,
      acceptedStandards: input.acceptedStandards === true,
      openTerms,
      terms: {
        exclusions: { value: exclusions, provenance: parsed.slots.exclusions.provenance as SlaProvenance },
        effectiveDate: { value: null, provenance: "blank_ok" },
        initialTermMonths: { value: initialTermMonths, provenance: parsed.slots.initial_term_months.provenance as SlaProvenance },
        supportChannels: { value: supportChannels, provenance: "proposed" },
        serviceHours: { value: terms.serviceHours, provenance: "stated" },
        serviceLocation: { value: serviceLocation, provenance: parsed.slots.onsite.provenance as SlaProvenance },
        paymentDays: { value: paymentDays, provenance: parsed.slots.payment_days.provenance as SlaProvenance },
        terminationNoticeDays: { value: terminationNoticeDays, provenance: parsed.slots.termination_notice_days.provenance as SlaProvenance },
        courtCity: { value: courtCity, provenance: "proposed" },
        feeAmount: { value: feeAmount, provenance: parsed.slots.fee_amount.provenance as SlaProvenance },
        feeUnit: { value: feeUnit, provenance: parsed.slots.fee_unit.provenance as SlaProvenance },
        billingFrequency: { value: billing.frequency, provenance: "proposed" },
        billingTiming: { value: billing.timing, provenance: "proposed" },
        providerMsme: { value: providerMsme, provenance: providerMsmeAnswered ? "stated" : "proposed" },
      },
    },
  };
}
