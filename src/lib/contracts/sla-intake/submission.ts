import { DEFAULT_SLA_RULE_PACK, evaluateSlaEngine, type SlaEngineAnswers, type SlaRisk, type SlaRulePack } from "./engine";
import { readD1Selection, selectQuickTaps, type D1Choice, type SlaCategory } from "./probes";
import { readSlaParagraph, type BlankAnswer, type SlaBlankId, type SlaRole } from "./paragraph";
import { classifyScope, splitPlainScope } from "./scope";
import { detectGuards } from "./guards";
import { readSlaBillingChoice, readSlaSupportChoice } from "./service-levels";

const CATEGORIES: readonly SlaCategory[] = ["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"];
const CUSTOMER_TYPES = ["none", "bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"] as const;
const TAP_IDS = ["P1", "P2", "P3", "P9b", "D1", "P9c", "P8", "P3c", "P7"] as const;
const ENTITY_ANSWERS = ["partnership", "proprietorship", "company", "llp", "trust_society"] as const;
const ENUM_ANSWERS: Readonly<Record<string, readonly string[]>> = {
  P2: ["yes", "no", "not_sure"], P3: ["yes", "no", "not_sure"], P3c: ["yes", "no", "not_sure"],
  P8: ["no", "pay", "receive_direct"],
};

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  if (Object.getOwnPropertyNames(value).some((key) => ["__proto__", "constructor", "prototype"].includes(key))) return null;
  return value as Record<string, unknown>;
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.length <= 160;
}

function validDraftTerms(value: unknown): boolean {
  if (value === undefined) return true;
  const terms = record(value);
  return Boolean(terms && Reflect.ownKeys(terms).length === 1 && Reflect.ownKeys(terms)[0] === "serviceHours" &&
    typeof terms.serviceHours === "string" && terms.serviceHours.length <= 120);
}

function readTaps(value: unknown): Record<string, string | boolean | readonly D1Choice[]> | null {
  const taps = record(value);
  if (!taps || !hasOnlyKeys(taps, TAP_IDS)) return null;
  const output: Record<string, string | boolean | readonly D1Choice[]> = Object.create(null);
  for (const [id, answer] of Object.entries(taps)) {
    if (id === "D1") {
      if (!readD1Selection(answer)) return null;
      output[id] = answer as readonly D1Choice[];
    } else if (id === "P1") {
      if (typeof answer !== "string" || !ENTITY_ANSWERS.includes(answer as (typeof ENTITY_ANSWERS)[number])) return null;
      output[id] = answer;
    } else if (id === "P7" || id === "P9b" || id === "P9c") {
      if (typeof answer !== "boolean") return null;
      output[id] = answer;
    } else {
      if (typeof answer !== "string" || !ENUM_ANSWERS[id]?.includes(answer)) return null;
      output[id] = answer;
    }
  }
  return output;
}

export type SlaIntakeError = "service_too_short" | "place_too_short" | "term_out_of_range";

export type SlaRiskSubmission =
  | { ok: false; error?: SlaIntakeError }
  | { ok: true; reviewRequired: true }
  | { ok: true; reviewRequired: false; answers: SlaEngineAnswers };

/** Validates the public intake and derives engine facts only from typed user answers and fixed options. */
export function readSlaRiskSubmission(value: unknown, pack: SlaRulePack = DEFAULT_SLA_RULE_PACK): SlaRiskSubmission {
  const input = record(value);
  if (!input || !hasOnlyKeys(input, ["preChat", "answers", "category", "quickTaps", "standardTerms", "milestonesPerYear", "customerType", "confirmedScope", "acceptedStandards", "draftTerms"])) return { ok: false };
  const preChat = record(input.preChat);
  const answers = record(input.answers);
  const standardTerms = record(input.standardTerms);
  const category = input.category;
  const taps = readTaps(input.quickTaps);
  if (!preChat || !hasOnlyKeys(preChat, ["role", "userName", "otherName"]) ||
      (preChat.role !== "provider" && preChat.role !== "customer") || !validName(preChat.userName) || !validName(preChat.otherName) ||
      !answers || !hasOnlyKeys(answers, ["user_city", "service_description", "exclusions", "onsite", "fee_amount", "fee_unit", "payment_days", "initial_term_months", "termination_notice_days"]) ||
      !standardTerms || !hasOnlyKeys(standardTerms, ["billing", "courtCity", "support"]) ||
      typeof category !== "string" || !CATEGORIES.includes(category as SlaCategory) || !taps ||
      !CUSTOMER_TYPES.includes(input.customerType as (typeof CUSTOMER_TYPES)[number]) || input.confirmedScope !== true || input.acceptedStandards !== true) return { ok: false };
  if (input.customerType === "none" && !validDraftTerms(input.draftTerms)) return { ok: false };

  const role = preChat.role as SlaRole;
  const parsed = readSlaParagraph(answers as Partial<Record<SlaBlankId, BlankAnswer>>, role, true);
  if (!parsed.ok || parsed.paragraph.unreadable.length > 0) return { ok: false };

  const slot = parsed.paragraph.slots;
  if (slot.service_description.raw.trim().length < 2) return { ok: false, error: "service_too_short" };
  if (slot.user_city.raw.trim().length < 2) return { ok: false, error: "place_too_short" };
  const paymentDays = slot.payment_days.value;
  const termMonths = slot.initial_term_months.value;
  const noticeDays = slot.termination_notice_days.value;
  if ((paymentDays !== null && (paymentDays < 0 || paymentDays > 180))
    || (typeof termMonths === "number" && (termMonths < 1 || termMonths > 120))
    || (noticeDays !== null && (noticeDays < 0 || noticeDays > 365))) {
    return { ok: false, error: "term_out_of_range" };
  }
  const milestonesPerYear = input.milestonesPerYear;
  if (milestonesPerYear !== null && (typeof milestonesPerYear !== "number" || !Number.isInteger(milestonesPerYear) || milestonesPerYear < 1 || milestonesPerYear > 52)) return { ok: false };
  if (slot.fee_unit.value === "milestone" && milestonesPerYear === null) return { ok: false };
  const d1 = readD1Selection(taps.D1);
  const quickPlan = selectQuickTaps({
    role,
    category: category as SlaCategory,
    userName: preChat.userName,
    otherName: preChat.otherName,
    ...(typeof taps.P1 === "string" ? { userEntityAnswer: taps.P1 as "partnership" | "proprietorship" | "company" | "llp" | "trust_society" } : {}),
  });
  const visibleTaps = [...quickPlan.quick, ...quickPlan.inline];
  if (visibleTaps.some((row) => !Object.hasOwn(taps, row.id))) return { ok: false };
  if (taps.D1 !== undefined && !d1) return { ok: false };
  const lines = splitPlainScope(slot.service_description.raw);
  const scope = classifyScope(lines, slot.fee_unit.value ?? "month", category);
  // Billing/support choices are code-owned options; free-form values are not treated as an engine fact.
  if (typeof standardTerms.billing !== "string" || typeof standardTerms.support !== "string" || typeof standardTerms.courtCity !== "string") return { ok: false };
  const billing = readSlaBillingChoice(standardTerms.billing);
  const supportChannels = readSlaSupportChoice(standardTerms.support);
  const courtCity = standardTerms.courtCity.trim();
  if (!billing || !supportChannels || courtCity.length < 2 || courtCity.length > 160) return { ok: false };

  const answersForEngine: Record<string, unknown> = {
    role,
    user_name: preChat.userName.trim(),
    other_name: preChat.otherName.trim(),
    category,
    service_description: slot.service_description.raw,
    fee_amount: parsed.paragraph.normalizedFeeAmount ?? slot.fee_amount.value,
    fee_unit: slot.fee_unit.value,
    user_city: slot.user_city.raw.trim(),
    court_city: courtCity,
    exclusions: slot.exclusions.raw,
    initial_term_months: typeof termMonths === "number" ? termMonths : termMonths === "until_terminated" ? 120 : undefined,
    ...(termMonths === "until_terminated" ? { initial_term_open_ended: true } : {}),
    payment_days: slot.payment_days.value ?? undefined,
    termination_notice_days: slot.termination_notice_days.value ?? undefined,
    onsite: slot.onsite.value ?? undefined,
    customer_type: input.customerType,
    billing_frequency: billing.frequency,
    billing_timing: billing.timing,
    support_channels: supportChannels,
    scope_state: scope.state,
    open_terms: parsed.paragraph.openTerms,
    ...(slot.fee_unit.value === "milestone" && milestonesPerYear !== null ? { milestones_per_year: milestonesPerYear } : {}),
  };
  const userEntity = taps.P1;
  if (typeof userEntity === "string") answersForEngine.user_entity_answer = userEntity;
  if (typeof taps.P2 === "string") answersForEngine.firm_registered = taps.P2;
  if (typeof taps.P3 === "string") answersForEngine.provider_msme = taps.P3;
  if (typeof taps.P3c === "string") answersForEngine.provider_msme = taps.P3c;
  if (typeof taps.P8 === "string") answersForEngine.group_answer = taps.P8;
  if (typeof taps.P7 === "boolean") answersForEngine.security_asked = taps.P7;
  if (typeof taps.P9b === "boolean") answersForEngine.subcontractors = taps.P9b;
  if (typeof taps.P9c === "boolean") answersForEngine.core_activity = taps.P9c;
  if (d1) {
    answersForEngine.personal_data = d1.personal_data;
    answersForEngine.sensitive_categories = d1.sensitive_categories;
  }
  const guards = detectGuards(slot.service_description.raw);
  if (guards.state !== "not_established") answersForEngine.guards = guards.state === "yes";
  const validated = evaluateSlaEngine(answersForEngine, {}, {}, pack);
  if (!validated) return { ok: false };
  if (input.customerType !== "none") return { ok: true, reviewRequired: true };
  return { ok: true, reviewRequired: false, answers: answersForEngine as SlaEngineAnswers };
}

export function evaluateSlaRiskSubmission(value: unknown, pack: SlaRulePack = DEFAULT_SLA_RULE_PACK) {
  const submission = readSlaRiskSubmission(value, pack);
  if (!submission.ok) return null;
  if (submission.reviewRequired) return { reviewRequired: true as const, freeThree: [], otherRisks: [] };
  const result = evaluateSlaEngine(submission.answers, {}, {}, pack);
  if (!result) return null;
  const levelForSeverity = (severity: SlaRisk["severity"]): "High" | "Medium" | "Low" =>
    severity === "Critical" ? "High" : severity === "Serious" ? "Medium" : "Low";
  const freeThree = result.free_three.flatMap((id) => {
    const risk = result.ranked.find((item) => item.id === id);
    return risk ? [{ id: risk.id, level: levelForSeverity(risk.severity), title: risk.title, text: risk.text }] : [];
  });
  const featured = new Set(result.free_three);
  const otherRisks = result.ranked.filter((risk) => risk.group === "other_side" && !featured.has(risk.id))
    .map(({ id, severity, title, text }) => ({ id, level: levelForSeverity(severity), title, text }));
  return { reviewRequired: false as const, freeThree, otherRisks };
}
