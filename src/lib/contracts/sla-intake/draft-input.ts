import { hasCompanyWord, type SlaCategory } from "./probes";
import { DEFAULT_SLA_RULE_PACK, type SlaRulePack } from "./engine";
import { readSlaParagraph, type ParsedSlot, type SlaRole } from "./paragraph";
import { splitPlainScope } from "./scope";
import { readSlaRiskSubmission } from "./submission";
import type { SlaDraftInput, SlaEntity, SlaProvenance } from "./render";

export type SlaDraftTermsInput = {
  supportHours: string;
  serviceHours: string;
  responseTimes: { p1Response: string; p1Resolution: string; p2Response: string; p2Resolution: string };
  uptimeTarget: "none" | "99" | "99.5" | "99.9";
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

function parseDraftTerms(value: unknown): SlaDraftTermsInput | null {
  const draftTerms = record(value);
  if (!draftTerms || !exactKeys(draftTerms, ["supportHours", "serviceHours", "responseTimes", "uptimeTarget"])) return null;
  const responseTimes = record(draftTerms.responseTimes);
  if (!responseTimes || !exactKeys(responseTimes, ["p1Response", "p1Resolution", "p2Response", "p2Resolution"])) return null;
  const texts = [draftTerms.supportHours, draftTerms.serviceHours, responseTimes.p1Response, responseTimes.p1Resolution, responseTimes.p2Response, responseTimes.p2Resolution];
  if (!texts.every((item) => typeof item === "string" && item.trim().length >= 2 && item.length <= 120)) return null;
  if (draftTerms.uptimeTarget !== "none" && draftTerms.uptimeTarget !== "99" && draftTerms.uptimeTarget !== "99.5" && draftTerms.uptimeTarget !== "99.9") return null;
  return {
    supportHours: draftTerms.supportHours as string,
    serviceHours: draftTerms.serviceHours as string,
    responseTimes: {
      p1Response: responseTimes.p1Response as string,
      p1Resolution: responseTimes.p1Resolution as string,
      p2Response: responseTimes.p2Response as string,
      p2Resolution: responseTimes.p2Resolution as string,
    },
    uptimeTarget: draftTerms.uptimeTarget,
  };
}

/** Builds a draft only from validated user answers and visible, accepted terms. */
export function readSlaDraftInput(value: unknown, pack: SlaRulePack = DEFAULT_SLA_RULE_PACK): SlaDraftInputResult {
  const risk = readSlaRiskSubmission(value, pack);
  if (!risk.ok) return { ok: false, issues: ["invalid_intake"] };
  if (risk.reviewRequired) return { ok: false, issues: ["advisor_required"] };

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
  if (providerMsmeAnswer !== "yes" && providerMsmeAnswer !== "no") return { ok: false, issues: ["provider_msme_unresolved"] };

  const billingText = standardTerms.billing;
  const billingFrequency = /quarter/i.test(billingText) ? "quarterly" : "monthly";
  const billingTiming = /in advance/i.test(billingText) ? "in_advance" : "after_period";
  const supportChannels = standardTerms.support === "Email and phone" ? "email_phone"
    : standardTerms.support === "Email and a ticket portal" ? "email_portal"
      : standardTerms.support === "WhatsApp only" ? "whatsapp_only" : null;
  if (!supportChannels) return { ok: false, issues: ["support_channel_unresolved"] };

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
  const userCity = parsed.slots.user_city.value;
  const paymentDays = termValue(parsed.slots.payment_days);
  const initialTermMonths = termValue(parsed.slots.initial_term_months);
  const terminationNoticeDays = termValue(parsed.slots.termination_notice_days);
  const courtCity = standardTerms.courtCity.trim();
  if (feeAmount === null || feeUnit === null || userCity === null || paymentDays === null || initialTermMonths === null || terminationNoticeDays === null || courtCity.length < 2) {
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
        supportHours: { value: terms.supportHours, provenance: "stated" },
        serviceHours: { value: terms.serviceHours, provenance: "stated" },
        paymentDays: { value: paymentDays, provenance: parsed.slots.payment_days.provenance as SlaProvenance },
        terminationNoticeDays: { value: terminationNoticeDays, provenance: parsed.slots.termination_notice_days.provenance as SlaProvenance },
        courtCity: { value: courtCity, provenance: "proposed" },
        uptimeTarget: { value: terms.uptimeTarget, provenance: "proposed" },
        responseTimes: { value: terms.responseTimes, provenance: "stated" },
        feeAmount: { value: feeAmount, provenance: parsed.slots.fee_amount.provenance as SlaProvenance },
        feeUnit: { value: feeUnit, provenance: parsed.slots.fee_unit.provenance as SlaProvenance },
        billingFrequency: { value: billingFrequency, provenance: "proposed" },
        billingTiming: { value: billingTiming, provenance: "proposed" },
        providerMsme: { value: providerMsmeAnswer, provenance: "stated" },
      },
    },
  };
}
