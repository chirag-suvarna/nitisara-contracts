import { verifyRecordCard } from "./verify";
import { SLA_TEMPLATE } from "./template";

export type SlaProvenance = "stated" | "proposed" | "open" | "blank_ok";
export type SlaTerm<T> = { value: T; provenance: SlaProvenance };
export type SlaEntity = "company" | "llp" | "partnership" | "proprietorship" | "trust_society" | "unknown";

export type SlaDraftInput = {
  role: "provider" | "customer";
  userName: string;
  otherName: string;
  userEmail: string;
  userCity: string;
  milestonesPerYear: number | null;
  category: "it_support" | "saas" | "software" | "bpo" | "facility" | "logistics" | "agency" | "consulting" | "staffing";
  providerEntity: SlaEntity;
  customerEntity: SlaEntity;
  customerType: "none" | "bank_nbfc" | "insurer" | "sebi" | "telecom" | "government" | "abroad" | "consumer";
  userMessages: readonly string[];
  recordCard: unknown;
  acceptedScope: boolean;
  acceptedStandards: boolean;
  openTerms: readonly string[];
  terms: {
    exclusions: SlaTerm<string>;
    effectiveDate: SlaTerm<string | null>;
    initialTermMonths: SlaTerm<number | "until_terminated">;
    supportChannels: SlaTerm<"email_phone" | "email_only" | "phone_only" | "email_portal" | "whatsapp_only">;
    serviceHours: SlaTerm<string>;
    serviceLocation: SlaTerm<"customer_premises" | "provider_premises" | "remote" | "hybrid">;
    paymentDays: SlaTerm<number>;
    terminationNoticeDays: SlaTerm<number>;
    courtCity: SlaTerm<string>;
    feeAmount: SlaTerm<number>;
    feeUnit: SlaTerm<"month" | "year" | "milestone">;
    billingFrequency: SlaTerm<"monthly" | "quarterly" | "milestone" | "one_time">;
    billingTiming: SlaTerm<"after_period" | "in_advance" | "on_milestone" | "upfront">;
    providerMsme: SlaTerm<"yes" | "no" | "not_sure">;
  };
};

export type SlaDraftSection = { h: string; p: string };
export type SlaDraftResult =
  | { ok: true; text: string; sections: SlaDraftSection[]; metadata: {
      templateVersion: "1.0.0";
      advocateReviewed: false;
      provenance: Record<string, SlaProvenance>;
      sourceWarnings: string[];
    } }
  | { ok: false; issues: string[] };

const ENTITY_DESCRIPTION: Readonly<Record<SlaEntity, string>> = {
  company: "a company",
  llp: "a limited liability partnership",
  partnership: "a partnership firm, acting through the partner who signs below",
  proprietorship: "a sole proprietorship carried on by the person who signs below as its proprietor",
  trust_society: "a trust or society, acting through the person who signs below",
  unknown: "",
};
const SUPPORT_CHANNELS = {
  email_phone: "email and phone",
  email_only: "email only",
  phone_only: "phone only",
  email_portal: "ticket portal and email",
  whatsapp_only: "WhatsApp",
} as const;
const MH_CITIES = new Set(["mumbai", "navi mumbai", "pune", "thane", "nagpur", "nashik", "aurangabad", "kolhapur", "solapur"]);
const CATEGORY = new Set(["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"]);
const ENTITY = new Set(Object.keys(ENTITY_DESCRIPTION));
const CUSTOMER_TYPE = new Set(["none", "bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"]);
const SERVICE_LOCATION = new Set(["customer_premises", "provider_premises", "remote", "hybrid"]);
const TERM_KEYS = ["exclusions", "effectiveDate", "initialTermMonths", "supportChannels", "serviceHours", "serviceLocation", "paymentDays", "terminationNoticeDays", "courtCity", "feeAmount", "feeUnit", "billingFrequency", "billingTiming", "providerMsme"] as const;
const SOURCE = new Set<SlaProvenance>(["stated", "proposed", "open", "blank_ok"]);
const SIGNING_BLANK = "................................";

function billingInstruction(frequency: string, timing: string): string | null {
  if (frequency === "monthly" && timing === "after_period") return "monthly, after each month";
  if (frequency === "monthly" && timing === "in_advance") return "monthly in advance";
  if (frequency === "quarterly" && timing === "after_period") return "quarterly, after each quarter";
  if (frequency === "quarterly" && timing === "in_advance") return "quarterly in advance";
  if (frequency === "milestone" && timing === "on_milestone") return "on the agreed milestones";
  if (frequency === "one_time" && timing === "upfront") return "once, upfront";
  return null;
}

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function term(value: unknown): value is SlaTerm<unknown> {
  return record(value) && Reflect.ownKeys(value).every((key) => key === "value" || key === "provenance")
    && Object.hasOwn(value, "value") && Object.hasOwn(value, "provenance") && SOURCE.has(value.provenance as SlaProvenance);
}

function validInput(value: unknown): value is SlaDraftInput {
  if (!record(value)) return false;
  const termsInput = value.terms;
  if (!record(termsInput)) return false;
  const strings = ["userName", "otherName", "userEmail", "userCity"] as const;
  if (!strings.every((key) => typeof value[key] === "string")) return false;
  const milestonesPerYear = value.milestonesPerYear;
  if (milestonesPerYear !== null && (typeof milestonesPerYear !== "number" || !Number.isInteger(milestonesPerYear) || milestonesPerYear < 1 || milestonesPerYear > 52)) return false;
  if (value.role !== "provider" && value.role !== "customer") return false;
  if (typeof value.category !== "string" || !CATEGORY.has(value.category)) return false;
  if (typeof value.providerEntity !== "string" || !ENTITY.has(value.providerEntity)) return false;
  if (typeof value.customerEntity !== "string" || !ENTITY.has(value.customerEntity)) return false;
  if (typeof value.customerType !== "string" || !CUSTOMER_TYPE.has(value.customerType)) return false;
  if (value.acceptedScope !== true && value.acceptedScope !== false) return false;
  if (value.acceptedStandards !== true && value.acceptedStandards !== false) return false;
  if (!Array.isArray(value.userMessages) || !value.userMessages.every((item) => typeof item === "string")) return false;
  if (!Array.isArray(value.openTerms) || !value.openTerms.every((item) => typeof item === "string")) return false;
  if (!TERM_KEYS.every((key) => term(termsInput[key]))) return false;
  if (!Reflect.ownKeys(termsInput).every((key) => typeof key === "string" && TERM_KEYS.some((known) => known === key))) return false;
  const terms = termsInput as Record<string, SlaTerm<unknown>>;
  const stringTerms = ["exclusions", "supportChannels", "serviceHours", "serviceLocation", "courtCity", "feeUnit", "billingFrequency", "billingTiming", "providerMsme"];
  if (!stringTerms.every((key) => typeof terms[key].value === "string")) return false;
  if (!["paymentDays", "terminationNoticeDays", "feeAmount"].every((key) => typeof terms[key].value === "number")) return false;
  if (terms.initialTermMonths.value !== "until_terminated" && typeof terms.initialTermMonths.value !== "number") return false;
  if (terms.effectiveDate.value !== null && typeof terms.effectiveDate.value !== "string") return false;
  if (!SERVICE_LOCATION.has(terms.serviceLocation.value as string)) return false;
  if (!Object.hasOwn(SUPPORT_CHANNELS, terms.supportChannels.value as string)) return false;
  if ((terms.feeUnit.value === "milestone") !== (milestonesPerYear !== null)) return false;
  if (!billingInstruction(terms.billingFrequency.value as string, terms.billingTiming.value as string)) return false;
  return true;
}

function safeLine(value: string): string | null {
  const text = value.trim().replace(/\s+/g, " ");
  if (!text || /\{\{|\}\}|`\[(?:IF|ELSE|END IF)|[<>|]|[\u0000-\u001f\u007f]/i.test(text)) return null;
  return text;
}

function dateText(value: string | null): string | null {
  if (value === null) return SIGNING_BLANK;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function toSections(markdown: string): SlaDraftSection[] {
  const sections: SlaDraftSection[] = [];
  let heading = "Notice";
  let lines: string[] = [];
  const flush = () => {
    if (lines.some((line) => line.trim())) sections.push({ h: heading, p: lines.join("\n").trim() });
    lines = [];
  };
  for (const line of markdown.split(/\r?\n/)) {
    const title = /^#{2,3}\s+(.+)$/.exec(line);
    if (title) {
      flush();
      heading = title[1];
      continue;
    }
    if (/^\|\s*:?-{2,}/.test(line)) continue;
    let plain = line.replace(/^>\s?/, "");
    if (plain.startsWith("|") && plain.endsWith("|")) {
      plain = plain.slice(1, -1).split("|").map((cell) => cell.trim()).join("  ·  ");
    }
    lines.push(plain);
  }
  flush();
  return sections;
}

export function renderSlaDraft(value: unknown): SlaDraftResult {
  if (!validInput(value)) return { ok: false, issues: ["invalid_input"] };
  const input = value;
  const issues: string[] = [];
  if (!input.acceptedScope || !input.acceptedStandards) issues.push("card_not_approved");
  if (input.openTerms.length > 0 || TERM_KEYS.some((key) => input.terms[key].provenance === "open")) issues.push("open_terms");
  if (TERM_KEYS.some((key) => key !== "effectiveDate" && input.terms[key].provenance === "blank_ok")) issues.push("invalid_provenance");
  if ((input.terms.effectiveDate.value === null) !== (input.terms.effectiveDate.provenance === "blank_ok")) issues.push("effective_date_unresolved");
  if (["serviceHours", "serviceLocation"].some((key) => input.terms[key as keyof SlaDraftInput["terms"]].provenance !== "stated")) {
    issues.push("service_level_choices_unresolved");
  }
  if (input.terms.exclusions.value.trim() === "" || input.terms.exclusions.value === "nothing_specific") issues.push("exclusions_rendering_unresolved");
  if (!Number.isSafeInteger(input.terms.feeAmount.value) || input.terms.feeAmount.value <= 0) issues.push("fee_amount_unresolved");
  if (input.terms.initialTermMonths.value !== "until_terminated" && (!Number.isInteger(input.terms.initialTermMonths.value) || input.terms.initialTermMonths.value < 1 || input.terms.initialTermMonths.value > 120)) issues.push("initial_term_unresolved");
  if (!Number.isInteger(input.terms.paymentDays.value) || input.terms.paymentDays.value < 0 || input.terms.paymentDays.value > 180
    || (input.terms.providerMsme.value === "yes" && input.terms.paymentDays.value > 45)) issues.push("payment_days_unresolved");
  if (!Number.isInteger(input.terms.terminationNoticeDays.value) || input.terms.terminationNoticeDays.value < 0 || input.terms.terminationNoticeDays.value > 365) issues.push("notice_unresolved");
  if (!Object.hasOwn(SUPPORT_CHANNELS, input.terms.supportChannels.value)) issues.push("support_channels_unresolved");
  if (!["month", "year", "milestone"].includes(input.terms.feeUnit.value)) issues.push("fee_unit_unresolved");
  if (!billingInstruction(input.terms.billingFrequency.value, input.terms.billingTiming.value)) issues.push("billing_terms_unresolved");
  if (!["yes", "no", "not_sure"].includes(input.terms.providerMsme.value)) issues.push("provider_msme_unresolved");
  if (input.userEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.userEmail)) issues.push("email_unresolved");
  const verification = verifyRecordCard(input.userMessages, input.recordCard);
  if (!verification.ok || !verification.part_a) issues.push("scope_not_verified");
  if (verification.ok && input.recordCard && typeof input.recordCard === "object" && "category" in input.recordCard
    && input.recordCard.category !== input.category) issues.push("category_conflict");

  const safeValues = {
    providerName: safeLine(input.role === "provider" ? input.userName : input.otherName),
    customerName: safeLine(input.role === "customer" ? input.userName : input.otherName),
    userCity: safeLine(input.userCity),
    exclusions: safeLine(input.terms.exclusions.value),
    serviceHours: safeLine(input.terms.serviceHours.value),
    courtCity: safeLine(input.terms.courtCity.value),
    services: verification.part_a && verification.part_a.split("\n").every((line) => safeLine(line)) ? verification.part_a : null,
    email: safeLine(input.userEmail.trim() ? input.userEmail : SIGNING_BLANK),
    effectiveDate: dateText(input.terms.effectiveDate.value),
  };
  if (Object.values(safeValues).some((item) => item === null)) issues.push("unsafe_or_missing_text");
  if (issues.length) return { ok: false, issues: [...new Set(issues)] };

  const providerName = safeValues.providerName as string;
  const customerName = safeValues.customerName as string;
  const email = safeValues.email as string;
  const providerEntity = input.providerEntity;
  const customerEntity = input.customerEntity;
  const values: Record<string, string> = {
    provider_name: providerName,
    customer_name: customerName,
    intake_party: input.role === "provider" ? "Service Provider" : "Customer",
    user_city: safeValues.userCity as string,
    provider_entity_description: ENTITY_DESCRIPTION[providerEntity],
    customer_entity_description: ENTITY_DESCRIPTION[customerEntity],
    effective_date: safeValues.effectiveDate as string,
    initial_term_months: String(input.terms.initialTermMonths.value),
    term_duration: input.terms.initialTermMonths.value === "until_terminated"
      ? "continues until either party ends it under clause 6"
      : `continues for ${input.terms.initialTermMonths.value} months, unless it ends earlier under clause 6. It may be extended only if both parties agree in writing`,
    support_channels: SUPPORT_CHANNELS[input.terms.supportChannels.value],
    service_hours: safeValues.serviceHours as string,
    service_location: {
      customer_premises: "at the Customer's premises",
      provider_premises: "at the Service Provider's premises",
      remote: "remotely",
      hybrid: "at the relevant premises and remotely",
    }[input.terms.serviceLocation.value],
    payment_days: String(input.terms.paymentDays.value),
    late_interest_percent: "18",
    breach_notice_hours: ["it_support", "saas", "software"].includes(input.category) ? "4" : "24",
    termination_notice_days: String(input.terms.terminationNoticeDays.value),
    court_city: safeValues.courtCity as string,
    provider_notice_email: input.role === "provider" ? email : SIGNING_BLANK,
    customer_notice_email: input.role === "customer" ? email : SIGNING_BLANK,
    stamp_duty_bearer: "the Customer",
    services_description_legal: safeValues.services as string,
    exclusions_list: safeValues.exclusions as string,
    fee_amount: new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(input.terms.feeAmount.value),
    fee_unit: input.terms.feeUnit.value,
    milestones_per_year_suffix: input.milestonesPerYear === null ? "" : ` (${input.milestonesPerYear} milestones per year)`,
    billing_instruction: billingInstruction(input.terms.billingFrequency.value, input.terms.billingTiming.value) as string,
  };

  let markdown = SLA_TEMPLATE;
  if (providerEntity === "unknown") markdown = markdown.replace(", {{provider_entity_description}}", "");
  if (customerEntity === "unknown") markdown = markdown.replace(", {{customer_entity_description}}", "");
  const conditionalIssues: string[] = [];
  markdown = markdown.replace(/`\[IF ([^\]]+)\]`([\s\S]*?)(?:`\[ELSE\]`([\s\S]*?))?`\[END IF\]`/g, (_whole, expression: string, yes: string, no?: string) => {
    let condition: boolean;
    if (expression === "provider_msme") condition = input.terms.providerMsme.value === "yes";
    else if (expression === "user_state = Maharashtra") condition = MH_CITIES.has(input.userCity.trim().toLowerCase());
    else {
      conditionalIssues.push(`unknown_condition:${expression}`);
      return "";
    }
    return condition ? yes : no ?? "";
  });
  markdown = markdown.replace(/\*\*/g, "").replace(/`/g, "");
  markdown = markdown.replace(/\{\{([a-z0-9_]+)\}\}/g, (_whole, name: string) => {
    if (!Object.hasOwn(values, name)) {
      conditionalIssues.push(`unknown_placeholder:${name}`);
      return "";
    }
    return values[name];
  });
  if (/\{\{|\}\}|`?\[(?:IF|ELSE|END IF)(?:\s|\])/i.test(markdown)) conditionalIssues.push("unresolved_template_syntax");
  if (conditionalIssues.length) return { ok: false, issues: [...new Set(conditionalIssues)] };

  const sections = toSections(markdown);
  const text = sections.map((section) => `${section.h}\n${section.p}`).join("\n\n");
  const provenance: Record<string, SlaProvenance> = {};
  for (const key of TERM_KEYS) provenance[key] = input.terms[key].provenance;
  return { ok: true, text, sections, metadata: {
    templateVersion: "1.0.0",
    advocateReviewed: false,
    provenance,
    sourceWarnings: verification.warnings,
  } };
}
