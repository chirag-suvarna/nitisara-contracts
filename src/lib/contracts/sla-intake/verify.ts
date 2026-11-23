/** Deterministic v3 record_card validator and port of handover/tools/scope_verify.py. */
export type RecordCardCategory = "it_support" | "saas" | "software" | "bpo" | "facility" | "logistics" | "agency" | "consulting" | "staffing";
export type RecordCardKind = "photo" | "video" | "design" | "copy" | "code" | "people" | "other";
export type RecordCard = {
  category?: RecordCardCategory;
  deliverables: { src: string; text: string; kind: RecordCardKind; people_count?: number }[];
  exclusions?: { src: string; text: string }[];
  legal_question?: boolean;
};
export type CardVerification = { ok: boolean; errors: string[]; warnings: string[]; part_a: string | null };

const CATEGORIES = new Set<string>(["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"]);
const KINDS = new Set<string>(["photo", "video", "design", "copy", "code", "people", "other"]);
const NUMERIC_SLOTS = ["fee_amount", "payment_days", "initial_term_months", "termination_notice_days", "milestones_per_year"] as const;
const BANNED = /liable|liabilit|indemn|terminat|penalt|warrant|damages/i;
const FREQUENCIES: readonly [string, RegExp][] = [
  ["24x7", /24\s?[x/*]\s?7|round the clock|twenty[- ]four hours/],
  ["monthly", /\b(per|a|every|each|har)\s+(month|mnth|mahina|mahine)\b|\bmonthly\b|\bmahina\b|\bmahine\b/],
  ["weekly", /\b(per|a|every|each)\s+week\b|\bweekly\b|\bhafte\b/],
  ["daily", /\b(per|a|every|each)\s+day\b|\bdaily\b|\broz\b/],
  ["quarterly", /\b(per|a|every|each)\s+quarter\b|\bquarterly\b/],
  ["yearly", /\b(per|a|every|each)\s+year\b|\byearly\b|\bannual(ly)?\b|\bsaal\b/],
  ["shift", /\bshifts?\b/],
];

const ONES = new Map<string, number>(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}));
const DESI = new Map<string, number>(Object.entries({
  ek: 1, do: 2, don: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  pach: 5, chhe: 6, che: 6, saha: 6, saat: 7, sat: 7, aath: 8, nau: 9, das: 10,
  daha: 10, barah: 12, bara: 12, pandrah: 15, bees: 20, vis: 20, pachas: 50,
}));
const MULTIPLIERS = new Map<string, number>(Object.entries({
  k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, hajar: 1e3,
  l: 1e5, lakh: 1e5, lac: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7,
}));

type Counter = Map<number, number>;

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function allowedKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Reflect.ownKeys(value).every((key) => typeof key === "string" && allowed.includes(key));
}

/** Runtime validation for the v3 model tool output; model-supplied slots are forbidden. */
export function isRecordCard(value: unknown): value is RecordCard {
  if (!record(value) || !allowedKeys(value, ["category", "deliverables", "exclusions", "legal_question"])) return false;
  if (Object.hasOwn(value, "category") && (typeof value.category !== "string" || !CATEGORIES.has(value.category))) return false;
  if (Object.hasOwn(value, "legal_question") && typeof value.legal_question !== "boolean") return false;
  if (!Object.hasOwn(value, "deliverables") || !Array.isArray(value.deliverables)) return false;
  for (const item of value.deliverables) {
    if (!record(item) || !allowedKeys(item, ["src", "text", "kind", "people_count"])) return false;
    if (typeof item.src !== "string" || typeof item.text !== "string" || typeof item.kind !== "string" || !KINDS.has(item.kind)) return false;
    if (Object.hasOwn(item, "people_count") && (typeof item.people_count !== "number" || !Number.isInteger(item.people_count))) return false;
  }
  if (Object.hasOwn(value, "exclusions")) {
    if (!Array.isArray(value.exclusions)) return false;
    for (const item of value.exclusions) {
      if (!record(item) || !allowedKeys(item, ["src", "text"])) return false;
      if (typeof item.src !== "string" || typeof item.text !== "string") return false;
    }
  }
  return true;
}

function normalized(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function frequency(text: string): string[] {
  const value = normalized(text);
  return FREQUENCIES.filter(([, expression]) => expression.test(value)).map(([name]) => name);
}

function add(counter: Counter, value: number, count = 1): void {
  counter.set(value, (counter.get(value) ?? 0) + count);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function numbers(text: string, lenient = false): Counter {
  const value = normalized(text).replace(/24\s?[x/*]\s?7/g, " ").replace(/(?<=\d),(?=\d)/g, "");
  const out: Counter = new Map();
  for (const match of value.matchAll(/(\d+(?:\.\d+)?)\s*(k|l|lakhs?|lac|cr|crore|thousand|hazaa?r|hajar)?\b/g)) {
    const suffix = match[2] ?? "";
    const multiplier = MULTIPLIERS.get(suffix) ?? MULTIPLIERS.get(suffix.replace(/s$/, "")) ?? 1;
    add(out, round2(Number(match[1]) * multiplier));
  }
  const words = value.match(/[a-z]+/g) ?? [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    let number = ONES.get(word);
    if (number === undefined && lenient) number = DESI.get(word);
    if (number === undefined) continue;
    const next = words[index + 1];
    const nextOne = next ? ONES.get(next) : undefined;
    if (ONES.has(word) && number >= 20 && nextOne !== undefined && nextOne < 10) {
      number += nextOne;
      index += 1;
    }
    if (words[index + 1] === "and" && words[index + 2] === "a" && words[index + 3] === "half") {
      number += 0.5;
      index += 3;
    }
    const suffix = words[index + 1];
    if (suffix && suffix.length > 1 && MULTIPLIERS.has(suffix)) {
      number *= MULTIPLIERS.get(suffix) ?? 1;
      index += 1;
    }
    add(out, round2(number));
  }
  return out;
}

function missing(left: Counter, right: Counter): number[] {
  const result: number[] = [];
  for (const [value, count] of left) {
    for (let index = 0; index < count - (right.get(value) ?? 0); index += 1) result.push(value);
  }
  return result.sort((a, b) => a - b);
}

function sameItems(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item) => right.includes(item));
}

function renderPartA(deliverables: RecordCard["deliverables"]): string {
  return deliverables.map((item, index) => `${index + 1}. The Service Provider shall ${item.text.trim().replace(/\.+$/, "")}.`).join("\n");
}

/**
 * Numeric slots are supplied only by deterministic paragraph parsing, never by record_card.
 * This preserves the reference verifier's V5 check without accepting model-authored slots.
 */
export function verifyRecordCard(
  userMessages: readonly string[],
  card: unknown,
  statedNumericSlots?: unknown,
): CardVerification {
  if (!Array.isArray(userMessages) || !userMessages.every((message) => typeof message === "string") || !isRecordCard(card)) {
    return { ok: false, errors: ["V0: invalid record_card shape or source messages"], warnings: [], part_a: null };
  }
  const corpus = normalized(userMessages.join(" \n "));
  const errors: string[] = [];
  const warnings: string[] = [];
  if (card.deliverables.length === 0) errors.push("V1: no deliverables");
  const accounted: Counter = new Map();
  const items: { kind: "deliverable" | "exclusion"; src: string; text: string }[] = [
    ...card.deliverables.map((item) => ({ kind: "deliverable" as const, src: item.src, text: item.text })),
    ...(card.exclusions ?? []).map((item) => ({ kind: "exclusion" as const, src: item.src, text: item.text })),
  ];
  for (const item of items) {
    const tag = `${item.kind} '${item.text.slice(0, 40)}'`;
    const source = normalized(item.src);
    // A quote must occur in one user message; joining unrelated messages cannot create a new claim.
    if (source.length < 3 || !userMessages.some((message) => normalized(message).includes(source))) {
      errors.push(`V1: ${tag}: src is not the user's words`);
      continue;
    }
    const strictSource = numbers(item.src);
    const lenientSource = numbers(item.src, true);
    const formal = numbers(item.text);
    const invented = missing(formal, lenientSource);
    const dropped = missing(strictSource, formal);
    if (invented.length) errors.push(`V2: ${tag}: number not in the user's words: ${JSON.stringify(invented)}`);
    if (dropped.length) errors.push(`V2: ${tag}: number dropped or changed: ${JSON.stringify(dropped)}`);
    const sourceFrequency = frequency(item.src);
    const formalFrequency = frequency(item.text);
    if (!sameItems(sourceFrequency, formalFrequency)) {
      errors.push(`V3: ${tag}: frequency differs: user ${JSON.stringify(sourceFrequency)}, wording ${JSON.stringify(formalFrequency)}`);
    }
    if (item.kind === "deliverable" && BANNED.test(item.text)) {
      errors.push(`V4: ${tag}: liability, payment or termination wording in Part A`);
    }
    for (const [value, count] of lenientSource) add(accounted, value, count);
  }
  const given = numbers(corpus);
  if (statedNumericSlots !== undefined) {
    if (!record(statedNumericSlots)) {
      errors.push("V5: numeric slots must be an object");
    } else {
      const lenientGiven = numbers(corpus, true);
      const possible = new Set<number>();
      for (const value of lenientGiven.keys()) {
        possible.add(value);
        possible.add(value * 12);
        possible.add(value * 30);
        for (const divisor of lenientGiven.keys()) {
          if (divisor > 1 && divisor <= 52) possible.add(round2(value / divisor));
        }
      }
      for (const key of NUMERIC_SLOTS) {
        if (!Object.hasOwn(statedNumericSlots, key)) continue;
        const raw = statedNumericSlots[key];
        const value = typeof raw === "number" || typeof raw === "string" ? Number(raw) : Number.NaN;
        if (!Number.isFinite(value) || !possible.has(round2(value))) {
          errors.push(`V5: slot ${key}=${String(raw)} is not a number the user gave`);
          continue;
        }
        for (const number of given.keys()) {
          if (value === number || value === number * 12 || value === number * 30
            || [...given.keys()].some((divisor) => divisor !== 0 && round2(number / divisor) === value)) {
            add(accounted, number);
          }
        }
      }
      if (Object.hasOwn(statedNumericSlots, "uptime_target") && statedNumericSlots.uptime_target !== "none") {
        const uptime = statedNumericSlots.uptime_target;
        const value = typeof uptime === "number" || typeof uptime === "string" ? Number(uptime) : Number.NaN;
        if (Number.isFinite(value)) add(accounted, round2(value));
      }
    }
  }
  for (const value of missing(given, accounted)) {
    const fragment = corpus.split(/[,.;\n]/).find((part) => (numbers(part).get(value) ?? 0) > 0) ?? String(value);
    warnings.push(`W1: not on the card: '${fragment.trim().slice(0, 60)}'`);
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings: [...new Set(warnings)].sort(),
    part_a: errors.length === 0 ? renderPartA(card.deliverables) : null,
  };
}
