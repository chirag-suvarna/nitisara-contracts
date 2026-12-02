/** Pure parsing for the SLA handover's nine-blank paragraph. No draft text is generated here. */

export const SLA_BLANK_IDS = [
  "user_city",
  "service_description",
  "exclusions",
  "onsite",
  "fee_amount",
  "fee_unit",
  "payment_days",
  "initial_term_months",
  "termination_notice_days",
] as const;

export type SlaBlankId = (typeof SLA_BLANK_IDS)[number];
export type SlaRole = "provider" | "customer";
export type AnswerMethod = "typed" | "chip" | "not_sure";
export type Provenance = "stated" | "proposed" | "open";
export type FeeUnit = "month" | "year" | "milestone";
export type OpenTerm = "exclusions" | "onsite" | "fee_unit" | "payment_days" | "initial_term_months" | "termination_notice_days";

export type BlankAnswer = { raw: string; method: AnswerMethod };
export type ParsedSlot<T> = {
  raw: string;
  method: AnswerMethod;
  provenance: Provenance;
  value: T | null;
  proposedValue?: T;
};

export type ParsedParagraph = {
  slots: {
    user_city: ParsedSlot<string>;
    service_description: ParsedSlot<string>;
    exclusions: ParsedSlot<string>;
    onsite: ParsedSlot<boolean>;
    fee_amount: ParsedSlot<number>;
    fee_unit: ParsedSlot<FeeUnit>;
    payment_days: ParsedSlot<number>;
    initial_term_months: ParsedSlot<number | "until_terminated">;
    termination_notice_days: ParsedSlot<number>;
  };
  feeMultiplier: number | null;
  normalizedFeeAmount: number | null;
  openTerms: OpenTerm[];
  unreadable: SlaBlankId[];
};

export type ParagraphParseResult =
  | { ok: true; paragraph: ParsedParagraph }
  | { ok: false; field: SlaBlankId | null; error: "invalid_input" | "incomplete" | "invalid_amount" };

const OPEN_TERM_IDS = ["exclusions", "payment_days", "initial_term_months", "termination_notice_days"] as const;
const OPEN_TERM_SET = new Set<string>(OPEN_TERM_IDS);
const ALL_OPEN_IDS = ["exclusions", "onsite", "fee_unit", "payment_days", "initial_term_months", "termination_notice_days"] as const;
const ID_SET = new Set<string>(SLA_BLANK_IDS);

function record(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const keys = Object.getOwnPropertyNames(value);
  if (keys.some((key) => key === "__proto__" || key === "constructor" || key === "prototype")) return null;
  return value as Record<string, unknown>;
}

/** Mirrors the prototype's amount grammar; rejects non-finite and unsafe results. */
export function parseINR(value: string): number | null {
  const text = value.toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "");
  const match = /^(\d+(?:\.\d+)?)(k|thousand|l|lac|lacs|lakh|lakhs|cr|crore|crores)?$/.exec(text);
  if (!match) return null;
  const multiplier: Record<string, number> = {
    k: 1_000, thousand: 1_000,
    l: 100_000, lac: 100_000, lacs: 100_000, lakh: 100_000, lakhs: 100_000,
    cr: 10_000_000, crore: 10_000_000, crores: 10_000_000,
  };
  const amount = Math.round(Number(match[1]) * (multiplier[match[2] ?? ""] ?? 1));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

/** Reads the first number and converts weeks or months into days. */
export function numDays(value: string): number | null {
  const match = /(\d+)\s*(day|month|week)?/i.exec(value);
  if (!match) return null;
  const number = Number(match[1]);
  const days = /month/i.test(match[2] ?? "") ? number * 30 : /week/i.test(match[2] ?? "") ? number * 7 : number;
  return Number.isSafeInteger(days) ? days : null;
}

/** Reads the first number and converts years into months. */
export function numMonths(value: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*(year|yr|month)?/i.exec(value);
  if (!match) return null;
  const number = Number(match[1]);
  const months = Math.round(/year|yr/i.test(match[2] ?? "") ? number * 12 : number);
  return Number.isSafeInteger(months) ? months : null;
}

export function termRead(value: string): number | "until_terminated" | null {
  if (/^until (?:ended|terminated) by notice$/i.test(value.trim())) return "until_terminated";
  return numMonths(value);
}

/** The factor converts a quarterly or weekly price into a yearly price. */
export function unitRead(value: string): { unit: FeeUnit; factor: number } | null {
  const text = value.toLowerCase();
  if (/month/.test(text)) return { unit: "month", factor: 1 };
  if (/year|annual/.test(text)) return { unit: "year", factor: 1 };
  if (/quarter/.test(text)) return { unit: "year", factor: 4 };
  if (/week/.test(text)) return { unit: "year", factor: 52 };
  if (/milestone|project|phase|stage|deliverable|piece|video|post|item/.test(text)) {
    return { unit: "milestone", factor: 1 };
  }
  return null;
}

/** Whether work happens at the customer's premises. Unknown wording stays open. */
export function onsiteRead(value: string, role: SlaRole): boolean | null {
  const text = value.toLowerCase();
  if (/^online$/.test(text)) return false;
  if (role === "provider") {
    if (/\b(?:both|hybrid)\b/.test(text) || (
      /\b(?:our|my|provider)\b/.test(text) &&
      /\b(?:on[\s-]?site|their|client|customer)\b/.test(text) &&
      /\band\b/.test(text)
    )) return true;
    if (/\b(?:their|client|customer)\b/.test(text)) return true;
    if (/\b(?:our|my|provider)\b/.test(text)) return false;
    // Word boundaries avoid treating "website" as work at the customer's site.
    if (/\b(?:site|both|hybrid)\b/.test(text)) return true;
    if (/own place/.test(text)) return false;
  } else {
    if (/\b(?:our|my|customer)\b/.test(text)) return true;
    if (/\b(?:their|client|provider)\b/.test(text)) return false;
    if (/\b(?:site|both|hybrid)\b/.test(text)) return true;
    if (/own place/.test(text)) return true;
  }
  return null;
}

function stated<T>(raw: string, method: AnswerMethod, value: T): ParsedSlot<T> {
  return { raw, method, provenance: "stated", value };
}

function open<T>(raw: string, method: AnswerMethod, proposedValue?: T, accepted = false): ParsedSlot<T> {
  if (proposedValue !== undefined && accepted) {
    return { raw, method, provenance: "proposed", value: proposedValue, proposedValue };
  }
  return proposedValue === undefined
    ? { raw, method, provenance: "open", value: null }
    : { raw, method, provenance: "open", value: null, proposedValue };
}

function answer(value: unknown): BlankAnswer | null {
  const row = record(value);
  if (!row || Object.keys(row).some((key) => key !== "raw" && key !== "method")) return null;
  if (typeof row.raw !== "string" || typeof row.method !== "string") return null;
  if (row.method !== "typed" && row.method !== "chip" && row.method !== "not_sure") return null;
  return { raw: row.raw, method: row.method };
}

/** Reads a complete paragraph. A failed amount is a blocking validation error. */
export function readSlaParagraph(input: unknown, role: unknown, acceptStandards = false): ParagraphParseResult {
  const data = record(input);
  if (!data || (role !== "provider" && role !== "customer") || typeof acceptStandards !== "boolean" ||
      Object.keys(data).some((key) => !ID_SET.has(key))) {
    return { ok: false, field: null, error: "invalid_input" };
  }
  const values: Partial<Record<SlaBlankId, BlankAnswer>> = {};
  for (const id of SLA_BLANK_IDS) {
    if (!Object.hasOwn(data, id)) return { ok: false, field: id, error: "incomplete" };
    const item = answer(data[id]);
    if (!item || item.raw.length > 600 || (item.method === "not_sure" && !OPEN_TERM_SET.has(id))) {
      return { ok: false, field: id, error: "invalid_input" };
    }
    if (!item.raw.trim()) return { ok: false, field: id, error: "incomplete" };
    values[id] = item;
  }
  const city = values.user_city!;
  const work = values.service_description!;
  const exclusions = values.exclusions!;
  const place = values.onsite!;
  const amount = values.fee_amount!;
  const unit = values.fee_unit!;
  const payment = values.payment_days!;
  const term = values.initial_term_months!;
  const notice = values.termination_notice_days!;
  const amountValue = parseINR(amount.raw);
  if (amountValue === null) return { ok: false, field: "fee_amount", error: "invalid_amount" };

  const unreadable: SlaBlankId[] = [];
  const placeValue = onsiteRead(place.raw, role);
  if (placeValue === null) unreadable.push("onsite");
  const unitValue = unitRead(unit.raw);
  if (!unitValue) unreadable.push("fee_unit");

  const dayTerm = (id: "payment_days" | "termination_notice_days", item: BlankAnswer, proposed: number): ParsedSlot<number> => {
    if (item.method === "not_sure") return open(item.raw, item.method, proposed, acceptStandards);
    const parsed = numDays(item.raw);
    if (parsed === null) {
      unreadable.push(id);
      return open<number>(item.raw, item.method);
    }
    return stated(item.raw, item.method, parsed);
  };
  const initialTerm = (item: BlankAnswer): ParsedSlot<number | "until_terminated"> => {
    if (item.method === "not_sure") return open(item.raw, item.method, 12, acceptStandards);
    const parsed = termRead(item.raw);
    if (parsed === null) {
      unreadable.push("initial_term_months");
      return open<number | "until_terminated">(item.raw, item.method);
    }
    return stated(item.raw, item.method, parsed);
  };
  const slots: ParsedParagraph["slots"] = {
    user_city: stated(city.raw, city.method, city.raw),
    service_description: stated(work.raw, work.method, work.raw),
    exclusions: exclusions.method === "not_sure" ? open<string>(exclusions.raw, exclusions.method) : stated(exclusions.raw, exclusions.method, exclusions.raw),
    onsite: placeValue === null ? open<boolean>(place.raw, place.method) : stated(place.raw, place.method, placeValue),
    fee_amount: stated(amount.raw, amount.method, amountValue),
    fee_unit: unitValue ? stated(unit.raw, unit.method, unitValue.unit) : open<FeeUnit>(unit.raw, unit.method),
    payment_days: dayTerm("payment_days", payment, 30),
    initial_term_months: initialTerm(term),
    termination_notice_days: dayTerm("termination_notice_days", notice, 60),
  };
  const openTerms = ALL_OPEN_IDS.filter((id) => slots[id].provenance === "open");
  const normalizedFeeAmount = unitValue ? amountValue * unitValue.factor : null;
  if (normalizedFeeAmount !== null && !Number.isSafeInteger(normalizedFeeAmount)) {
    return { ok: false, field: "fee_amount", error: "invalid_amount" };
  }
  return {
    ok: true,
    paragraph: {
      slots,
      feeMultiplier: unitValue?.factor ?? null,
      normalizedFeeAmount,
      openTerms,
      unreadable,
    },
  };
}

/** Handover delivery rule; returns the ten-digit Indian number or null. */
export function normalizeWhatsApp(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 64) return null;
  let digits = value.replace(/[\s-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
