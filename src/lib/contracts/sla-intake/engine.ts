import packData from "./pack-data.json";
import { compileCondition } from "./condition";

/** Deterministic port of buildpack/tools/engine.py and the supplied rule pack. */
type Role = "provider" | "customer";
type Category = "it_support" | "saas" | "software" | "bpo" | "facility" | "logistics" | "agency" | "consulting" | "staffing";
type Entity = "proprietorship" | "partnership" | "company" | "llp" | "trust_society";
type Severity = "Critical" | "Serious" | "Notable";
type Tier = "A" | "B" | "C" | null;
type SlotState = "confirmed" | "contradicted" | "unknown" | "n/a";

type PackVariant = {
  role: Role | "any";
  group: "other_side" | "own_duty";
  severity: Severity;
  tier: Tier;
  ranking_value: string | number | null;
  title: string;
  wording: { if?: string; and?: string; then?: string; duty?: string };
  addenda: readonly { when: string; text: string }[];
  conduct_slot: string | null;
};
type PackRisk = { id: string; trigger: string; variants: readonly PackVariant[] };
type ConductSlot = {
  options: readonly { value: string; state: Exclude<SlotState, "n/a"> }[];
  confirmed_clause: string;
  contradicted_clause: string;
};
type Pack = {
  pack_version: string;
  risks: readonly PackRisk[];
  conduct_slots: Readonly<Record<string, ConductSlot>>;
  constants: { rbi_bank_rate_percent: number; msme_rate_percent: number; gst_rate_percent: number };
};
const PACK = packData as unknown as Pack;
export type SlaRulePack = Pack;
export const DEFAULT_SLA_RULE_PACK: SlaRulePack = PACK;

export type SlaEngineAnswers = {
  role: Role;
  user_name: string;
  other_name: string;
  email?: string;
  category: Category;
  service_description: string;
  fee_amount: number;
  user_city: string;
  exclusions?: string;
  effective_date?: string;
  initial_term_months?: number;
  initial_term_open_ended?: boolean;
  fee_unit?: "month" | "year" | "milestone";
  milestones_per_year?: number;
  service_location?: "customer_premises" | "provider_premises" | "remote" | "hybrid";
  billing_frequency?: "monthly" | "quarterly" | "milestone" | "one_time";
  billing_timing?: "after_period" | "in_advance" | "on_milestone" | "upfront";
  payment_days?: number;
  uptime_target?: "none" | "99" | "99.5" | "99.9";
  support_channels?: "email_phone" | "email_only" | "phone_only" | "email_portal" | "whatsapp_only";
  termination_notice_days?: number;
  onsite?: boolean;
  personal_data?: "no" | "contact_only" | "yes";
  court_city?: string;
  user_entity_answer?: Entity;
  firm_registered?: "yes" | "no" | "not_sure";
  provider_msme?: "yes" | "no" | "not_sure";
  their_paper?: "no" | "yes_arbitration" | "yes_no_arbitration" | "not_sure";
  customer_type?: "none" | "bank_nbfc" | "insurer" | "sebi" | "telecom" | "government" | "abroad" | "consumer";
  sensitive_categories?: readonly ("none" | "bank_card" | "health" | "biometrics" | "passwords" | "children" | "abroad")[];
  security_asked?: boolean;
  group_answer?: "no" | "pay" | "receive_direct";
  guards?: boolean;
  subcontractors?: boolean;
  core_activity?: boolean;
  provider_gst_registered?: boolean;
  scope_state?: "specific" | "vague";
  open_terms?: readonly string[];
  provenance?: Readonly<Record<string, "stated" | "proposed" | "open">>;
  completion_acceptance_criteria?: "written_approval" | "on_delivery" | "go_live" | "not_discussed";
  third_party_cost_allocation?: "included" | "billed_extra" | "not_discussed";
};

export type SlaFacts = {
  role: Role;
  category: Category;
  user_entity: Entity;
  other_entity: Entity | "unknown";
  provider_entity: Entity | "unknown";
  customer_entity: Entity | "unknown";
  customer_is_company: boolean;
  firm_registered: string;
  annual_fee_value: number;
  fee_model: "fixed" | "milestones";
  billing_frequency: string;
  billing_timing: string;
  payment_days: number;
  initial_term_months: number;
  termination_notice_days: number;
  provider_msme: string;
  personal_data: string;
  sensitive_data: boolean;
  sensitive_list: readonly string[];
  data_abroad: boolean;
  onsite: boolean;
  guards: boolean;
  subcontractors: boolean;
  core_activity: boolean;
  security_asked: boolean;
  group_involved: boolean;
  group_role: string;
  their_arbitration: boolean;
  provider_gst_registered: boolean;
  scope_short: boolean;
  open_terms: readonly string[];
  sl_uptime: boolean;
  chat_only: boolean;
  user_city: string;
  court_city: string;
  court_home: boolean;
  user_state: string;
  breach_notice_hours: number;
  routes_to_review: boolean;
  monthly_fee: number;
  contract_value: number;
  cap_amount: number;
  super_cap_amount: number;
  notice_cost: number;
  walkaway_loss: number;
  credit_exposure: number;
  gst_on_fee: number;
  msme_rate: number;
};

export type SlaRisk = {
  rank: number;
  id: string;
  group: "other_side" | "own_duty";
  tier: Tier;
  severity: Severity;
  ranking_rupees: number;
  slot?: string;
  slot_state?: SlotState;
  title: string;
  text: string;
};
export type SlaEngineResult = {
  facts: SlaFacts;
  values: Readonly<Record<string, string>>;
  ranked: SlaRisk[];
  free_three: string[];
};

const CATEGORIES: readonly Category[] = ["it_support", "saas", "software", "bpo", "facility", "logistics", "agency", "consulting", "staffing"];
const ENTITIES: readonly Entity[] = ["proprietorship", "partnership", "company", "llp", "trust_society"];
const ENUM_FIELDS: Readonly<Record<string, readonly string[]>> = {
  fee_unit: ["month", "year", "milestone"],
  service_location: ["customer_premises", "provider_premises", "remote", "hybrid"],
  billing_frequency: ["monthly", "quarterly", "milestone", "one_time"],
  billing_timing: ["after_period", "in_advance", "on_milestone", "upfront"],
  uptime_target: ["none", "99", "99.5", "99.9"],
  support_channels: ["email_phone", "email_only", "phone_only", "email_portal", "whatsapp_only"],
  personal_data: ["no", "contact_only", "yes"],
  user_entity_answer: ENTITIES,
  firm_registered: ["yes", "no", "not_sure"],
  provider_msme: ["yes", "no", "not_sure"],
  their_paper: ["no", "yes_arbitration", "yes_no_arbitration", "not_sure"],
  customer_type: ["none", "bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"],
  group_answer: ["no", "pay", "receive_direct"],
  scope_state: ["specific", "vague"],
  completion_acceptance_criteria: ["written_approval", "on_delivery", "go_live", "not_discussed"],
  third_party_cost_allocation: ["included", "billed_extra", "not_discussed"],
};
const INTEGER_FIELDS: Readonly<Record<string, readonly [number, number]>> = {
  initial_term_months: [1, 120], milestones_per_year: [1, 52], payment_days: [0, 180], termination_notice_days: [0, 365],
};
const BOOLEAN_FIELDS = ["onsite", "security_asked", "guards", "subcontractors", "core_activity", "provider_gst_registered", "initial_term_open_ended"] as const;
const ALLOWED_KEYS = new Set<string>([
  "role", "user_name", "other_name", "email", "category", "service_description", "fee_amount", "user_city",
  "exclusions", "effective_date", "court_city", "sensitive_categories", "open_terms", "provenance",
  ...Object.keys(ENUM_FIELDS), ...Object.keys(INTEGER_FIELDS), ...BOOLEAN_FIELDS,
]);
const SENSITIVE_CATEGORIES = ["none", "bank_card", "health", "biometrics", "passwords", "children", "abroad"];
const OPEN_TERMS = ["exclusions", "onsite", "fee_unit", "payment_days", "initial_term_months", "termination_notice_days"];

function plainRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const keys = Object.getOwnPropertyNames(value);
  if (keys.some((key) => ["__proto__", "constructor", "prototype"].includes(key))) return null;
  return value as Record<string, unknown>;
}

/** Runtime shape check for a versioned pack loaded from the database. */
export function isSlaRulePack(value: unknown): value is SlaRulePack {
  const pack = plainRecord(value);
  if (!pack || Object.keys(pack).some((key) => !["pack_version", "risks", "conduct_slots", "constants"].includes(key))
    || typeof pack.pack_version !== "string" || !/^\d+\.\d+\.\d+$/.test(pack.pack_version)
    || !Array.isArray(pack.risks) || pack.risks.length < 1 || pack.risks.length > 200) return false;
  const constants = plainRecord(pack.constants);
  if (!constants || !["rbi_bank_rate_percent", "msme_rate_percent", "gst_rate_percent"].every((key) =>
    typeof constants[key] === "number" && Number.isFinite(constants[key]))
    || Object.keys(constants).some((key) => !["rbi_bank_rate_percent", "msme_rate_percent", "gst_rate_percent", "default_milestones_per_year"].includes(key))
    || Object.keys(constants).length < 3 || Object.keys(constants).length > 4
    || Number(constants.rbi_bank_rate_percent) < 0 || Number(constants.rbi_bank_rate_percent) > 100
    || Number(constants.msme_rate_percent) < 0 || Number(constants.msme_rate_percent) > 100
    || Number(constants.gst_rate_percent) < 0 || Number(constants.gst_rate_percent) > 100) return false;
  if (Object.hasOwn(constants, "default_milestones_per_year")
    && (!Number.isInteger(constants.default_milestones_per_year) || Number(constants.default_milestones_per_year) < 1
      || Number(constants.default_milestones_per_year) > 52)) return false;
  const slots = plainRecord(pack.conduct_slots);
  if (!slots || Object.keys(slots).length > 100) return false;
  for (const [key, raw] of Object.entries(slots)) {
    const slot = plainRecord(raw);
    if (!/^[a-z][a-z0-9_]{0,79}$/.test(key) || !slot
      || Object.keys(slot).some((name) => !["options", "confirmed_clause", "contradicted_clause"].includes(name))
      || !Array.isArray(slot.options) || slot.options.length > 30
      || typeof slot.confirmed_clause !== "string" || slot.confirmed_clause.length > 4000
      || typeof slot.contradicted_clause !== "string" || slot.contradicted_clause.length > 4000) return false;
    const values = new Set<string>();
    for (const rawOption of slot.options) {
      const option = plainRecord(rawOption);
      if (!option || Object.keys(option).some((name) => !["value", "state"].includes(name))
        || typeof option.value !== "string" || !option.value || option.value.length > 80 || values.has(option.value)
        || !["confirmed", "contradicted", "unknown"].includes(String(option.state))) return false;
      values.add(option.value);
    }
  }
  const ids = new Set<string>();
  for (const rawRisk of pack.risks) {
    const risk = plainRecord(rawRisk);
    if (!risk || Object.keys(risk).some((key) => !["id", "trigger", "variants"].includes(key))
      || typeof risk.id !== "string" || !/^RL2-\d{2}$/.test(risk.id) || ids.has(risk.id)
      || typeof risk.trigger !== "string" || risk.trigger.length < 1 || risk.trigger.length > 2048
      || !Array.isArray(risk.variants) || risk.variants.length < 1 || risk.variants.length > 3) return false;
    ids.add(risk.id);
    try { compileCondition(risk.trigger); } catch { return false; }
    for (const rawVariant of risk.variants) {
      const variant = plainRecord(rawVariant);
      const wording = variant && plainRecord(variant.wording);
      if (!variant || !wording
        || Object.keys(variant).some((key) => !["role", "group", "severity", "tier", "ranking_value", "title", "wording", "addenda", "conduct_slot"].includes(key))
        || Object.keys(wording).some((key) => !["if", "and", "then", "duty"].includes(key))
        || !["provider", "customer", "any"].includes(String(variant.role))
        || !["other_side", "own_duty"].includes(String(variant.group))
        || !["Critical", "Serious", "Notable"].includes(String(variant.severity))
        || !(variant.tier === null || ["A", "B", "C"].includes(String(variant.tier)))
        || !(variant.ranking_value === null || typeof variant.ranking_value === "number" && Number.isFinite(variant.ranking_value)
          || typeof variant.ranking_value === "string" && /^[a-z][a-z0-9_]{0,79}$/.test(variant.ranking_value))
        || typeof variant.title !== "string" || variant.title.length < 1 || variant.title.length > 300
        || !Array.isArray(variant.addenda) || variant.addenda.length > 30
        || !(variant.conduct_slot === null || typeof variant.conduct_slot === "string" && Object.hasOwn(slots, variant.conduct_slot))) return false;
      const dutyWording = typeof wording.duty === "string" && wording.duty.length <= 4000;
      const conditionalWording = [wording.if, wording.and, wording.then].every((item) => typeof item === "string" && item.length <= 4000);
      if (!dutyWording && !conditionalWording) return false;
      for (const rawAddendum of variant.addenda) {
        const addendum = plainRecord(rawAddendum);
        if (!addendum || Object.keys(addendum).some((key) => !["when", "text"].includes(key))
          || typeof addendum.when !== "string" || addendum.when.length < 1 || addendum.when.length > 2048
          || typeof addendum.text !== "string" || addendum.text.length > 4000) return false;
        try { compileCondition(addendum.when); } catch { return false; }
      }
    }
  }
  return true;
}

/** Validates untrusted answers before any derived fact or rule is evaluated. */
export function readSlaEngineAnswers(value: unknown): SlaEngineAnswers | null {
  const data = plainRecord(value);
  if (!data || Object.keys(data).some((key) => !ALLOWED_KEYS.has(key))) return null;
  if (data.role !== "provider" && data.role !== "customer") return null;
  if (!CATEGORIES.includes(data.category as Category)) return null;
  for (const key of ["user_name", "other_name", "user_city"] as const) {
    if (typeof data[key] !== "string" || data[key].trim().length < 2 || data[key].length > 160) return null;
  }
  if (data.email !== undefined && (typeof data.email !== "string" || data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))) return null;
  if (typeof data.service_description !== "string" || data.service_description.trim().length < 2 || data.service_description.length > 4000) return null;
  if (typeof data.fee_amount !== "number" || !Number.isFinite(data.fee_amount) || data.fee_amount <= 0 || data.fee_amount > 1_000_000_000_000) return null;
  if (data.exclusions !== undefined && (typeof data.exclusions !== "string" || data.exclusions.length > 1000)) return null;
  if (data.court_city !== undefined && (typeof data.court_city !== "string" || data.court_city.trim().length < 2 || data.court_city.length > 160)) return null;
  if (data.effective_date !== undefined && (typeof data.effective_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.effective_date))) return null;
  for (const [key, choices] of Object.entries(ENUM_FIELDS)) {
    if (data[key] !== undefined && (typeof data[key] !== "string" || !choices.includes(data[key]))) return null;
  }
  for (const [key, [min, max]] of Object.entries(INTEGER_FIELDS)) {
    if (data[key] !== undefined && (typeof data[key] !== "number" || !Number.isInteger(data[key]) || data[key] < min || data[key] > max)) return null;
  }
  if ((data.fee_unit === "milestone") !== (data.milestones_per_year !== undefined)) return null;
  for (const key of BOOLEAN_FIELDS) if (data[key] !== undefined && typeof data[key] !== "boolean") return null;
  for (const [key, choices] of [["sensitive_categories", SENSITIVE_CATEGORIES], ["open_terms", OPEN_TERMS]] as const) {
    const values = data[key];
    if (values === undefined) continue;
    if (!Array.isArray(values) || values.length > choices.length || new Set(values).size !== values.length ||
        values.some((item) => typeof item !== "string" || !choices.includes(item))) return null;
  }
  if (data.provenance !== undefined) {
    const marks = plainRecord(data.provenance);
    if (!marks || Object.keys(marks).some((key) => !ALLOWED_KEYS.has(key) || !["stated", "proposed", "open"].includes(String(marks[key])))) return null;
  }
  return data as SlaEngineAnswers;
}

const ENTITY_TEXT: Readonly<Record<Entity, string>> = {
  proprietorship: "sole proprietorship", partnership: "partnership firm", company: "company",
  llp: "limited liability partnership", trust_society: "trust or society",
};
const SENSITIVE_TEXT: Readonly<Record<string, string>> = {
  bank_card: "bank or card details", health: "health records", biometrics: "biometrics",
  passwords: "passwords", children: "children's data",
};
const MAHARASHTRA_CITIES = new Set(["mumbai", "navi mumbai", "pune", "thane", "nagpur", "nashik", "aurangabad", "kolhapur", "solapur"]);
const IT_CATEGORIES = new Set<Category>(["saas", "it_support", "software"]);

function entityFromName(name: string): Entity | null {
  if (/\bllp\b/i.test(name)) return "llp";
  if (/(private limited|pvt\.? ?ltd|\bltd\b|\blimited\b|\bopc\b)/i.test(name)) return "company";
  return null;
}

/** v3 scope switching is deliberately disabled unless a server-controlled flag enables it. */
export function deriveSlaFacts(a: SlaEngineAnswers, enableV3ScopeState = false): SlaFacts {
  const user_entity = entityFromName(a.user_name) ?? a.user_entity_answer ?? "proprietorship";
  const other_entity = entityFromName(a.other_name) ?? "unknown";
  const provider_entity = a.role === "provider" ? user_entity : other_entity;
  const customer_entity = a.role === "customer" ? user_entity : other_entity;
  const fee_unit = a.fee_unit ?? "month";
  const milestonesPerYear = a.milestones_per_year;
  if (fee_unit === "milestone" && (typeof milestonesPerYear !== "number" || !Number.isInteger(milestonesPerYear)
    || milestonesPerYear < 1 || milestonesPerYear > 52)) {
    throw new RangeError("milestones_per_year must be an integer from 1 to 52 for milestone fees");
  }
  const per_year = fee_unit === "month" ? 12 : fee_unit === "year" ? 1 : milestonesPerYear as number;
  const annual_fee_value = a.fee_amount * per_year;
  const billing_frequency = a.billing_frequency ?? "monthly";
  const billing_timing = a.billing_timing ?? "after_period";
  const payment_days = a.payment_days ?? 30;
  const initial_term_months = a.initial_term_open_ended ? 120 : a.initial_term_months ?? 12;
  const termination_notice_days = a.termination_notice_days ?? 60;
  const sensitive_list = (a.sensitive_categories ?? []).filter((item) => item !== "none" && item !== "abroad");
  const court_city = a.court_city || a.user_city;
  const userCityName = a.user_city.split(",", 1)[0]?.trim().toLowerCase() ?? "";
  const monthly_fee = annual_fee_value / 12;
  const arrears = billing_timing === "after_period"
    ? billing_frequency === "quarterly" ? 3 : 1
    : billing_timing === "on_milestone" && fee_unit === "milestone"
      ? 12 / (milestonesPerYear as number)
      : billing_timing === "on_milestone" ? 1 : 0;
  const notice_cost = monthly_fee * termination_notice_days / 30;
  const cap_amount = monthly_fee * 12;
  return {
    role: a.role,
    category: a.category,
    user_entity,
    other_entity,
    provider_entity,
    customer_entity,
    customer_is_company: customer_entity === "company" || customer_entity === "llp",
    firm_registered: a.firm_registered || "not_asked",
    annual_fee_value,
    fee_model: fee_unit === "milestone" ? "milestones" : "fixed",
    billing_frequency,
    billing_timing,
    payment_days,
    initial_term_months,
    termination_notice_days,
    provider_msme: a.provider_msme ?? "not_sure",
    personal_data: a.personal_data ?? "no",
    sensitive_data: sensitive_list.length > 0,
    sensitive_list,
    data_abroad: (a.sensitive_categories ?? []).includes("abroad"),
    onsite: a.service_location !== undefined
      ? a.service_location === "customer_premises" || a.service_location === "hybrid"
      : a.onsite ?? false,
    guards: a.guards ?? false,
    subcontractors: a.subcontractors ?? false,
    core_activity: a.core_activity ?? false,
    security_asked: a.security_asked ?? false,
    group_involved: (a.group_answer ?? "no") !== "no",
    group_role: a.group_answer === "pay" ? "pay for the work" : a.group_answer === "receive_direct" ? "receive or direct the work" : "be involved",
    their_arbitration: a.their_paper === "yes_arbitration",
    provider_gst_registered: a.provider_gst_registered ?? true,
    scope_short: enableV3ScopeState && a.scope_state ? a.scope_state === "vague" : a.service_description.length < 300,
    open_terms: a.open_terms ?? [],
    sl_uptime: a.uptime_target !== undefined && a.uptime_target !== "none",
    chat_only: a.support_channels === "whatsapp_only",
    user_city: a.user_city,
    court_city,
    court_home: court_city.trim().toLowerCase() === a.user_city.trim().toLowerCase(),
    user_state: MAHARASHTRA_CITIES.has(userCityName) ? "Maharashtra" : "other",
    breach_notice_hours: IT_CATEGORIES.has(a.category) ? 4 : 24,
    routes_to_review: (a.customer_type ?? "none") !== "none",
    monthly_fee,
    contract_value: monthly_fee * initial_term_months,
    cap_amount,
    super_cap_amount: cap_amount * 2,
    notice_cost,
    walkaway_loss: Math.max(0, monthly_fee * (initial_term_months - 2) - notice_cost),
    credit_exposure: monthly_fee * (arrears + (payment_days + 7) / 30),
    gst_on_fee: annual_fee_value * PACK.constants.gst_rate_percent / 100,
    msme_rate: PACK.constants.msme_rate_percent,
  };
}

/** Indian grouping with half-up rounding, matching the reference for nonnegative values. */
export function slaInr(value: number): string {
  const rounded = Math.floor(Math.abs(value) + 0.5);
  const digits = String(rounded);
  if (digits.length <= 3) return `${value < 0 && rounded > 0 ? "-" : ""}${digits}`;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${value < 0 && rounded > 0 ? "-" : ""}${head},${digits.slice(-3)}`;
}

function textValues(f: SlaFacts, a: SlaEngineAnswers): Record<string, string> {
  const provider_name = a.role === "provider" ? a.user_name : a.other_name;
  const customer_name = a.role === "customer" ? a.user_name : a.other_name;
  const sensitive = f.sensitive_list.map((item) => SENSITIVE_TEXT[item]);
  const sensitive_data_categories = sensitive.length > 1
    ? `${sensitive.slice(0, -1).join(", ")} and ${sensitive[sensitive.length - 1]}`
    : sensitive[0] ?? "personal data";
  const values: Record<string, string> = {
    provider_name,
    customer_name,
    user_party_name: a.user_name,
    other_party_name: a.other_name,
    court_city: f.court_city,
    user_city: f.user_city,
    initial_term_months: String(f.initial_term_months),
    termination_notice_days: String(f.termination_notice_days),
    user_entity_type: ENTITY_TEXT[f.user_entity],
    sensitive_data_categories,
    group_role: f.group_role,
    msme_rate: f.msme_rate.toFixed(2),
  };
  for (const key of ["contract_value", "cap_amount", "super_cap_amount", "walkaway_loss", "credit_exposure", "gst_on_fee", "annual_fee_value", "monthly_fee", "notice_cost"] as const) {
    values[key] = slaInr(f[key]);
  }
  return values;
}

function fill(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    if (!Object.hasOwn(values, key)) throw new Error(`Undefined SLA wording placeholder: ${key}`);
    return values[key];
  });
}

type CompiledRisk = {
  risk: PackRisk;
  trigger: ReturnType<typeof compileCondition>;
  addenda: ReturnType<typeof compileCondition>[][];
};

const compiledPackCache = new WeakMap<object, CompiledRisk[]>();

function compileRisks(pack: SlaRulePack): CompiledRisk[] {
  const cached = compiledPackCache.get(pack as object);
  if (cached) return cached;
  const compiled = pack.risks.map((risk) => ({
    risk,
    trigger: compileCondition(risk.trigger),
    addenda: risk.variants.map((variant) => variant.addenda.map((row) => compileCondition(row.when))),
  }));
  compiledPackCache.set(pack as object, compiled);
  return compiled;
}

const COMPILED_RISKS = compileRisks(PACK);

const TIER_RANK: Readonly<Record<Exclude<Tier, null>, number>> = { A: 0, B: 1, C: 2 };
const SEVERITY_RANK: Readonly<Record<Severity, number>> = { Critical: 0, Serious: 1, Notable: 2 };

function compareRisks(a: SlaRisk, b: SlaRisk): number {
  const keysA = [a.group === "other_side" ? 0 : 1, a.tier ? TIER_RANK[a.tier] : 3,
    a.slot_state === "contradicted" ? 1 : 0, SEVERITY_RANK[a.severity], -a.ranking_rupees] as const;
  const keysB = [b.group === "other_side" ? 0 : 1, b.tier ? TIER_RANK[b.tier] : 3,
    b.slot_state === "contradicted" ? 1 : 0, SEVERITY_RANK[b.severity], -b.ranking_rupees] as const;
  for (let index = 0; index < keysA.length; index += 1) {
    if (keysA[index] !== keysB[index]) return keysA[index] - keysB[index];
  }
  return a.id.localeCompare(b.id);
}

function render(variant: PackVariant, values: Readonly<Record<string, string>>, facts: SlaFacts,
  state: SlotState, slot: ConductSlot | null, addenda: readonly ((facts: SlaFacts) => boolean)[]): string {
  const wording = variant.wording;
  let text: string;
  if (wording.duty !== undefined) text = wording.duty;
  else {
    if (wording.if === undefined || wording.and === undefined || wording.then === undefined) throw new Error("Incomplete SLA risk wording");
    const middle = slot && state === "confirmed" ? slot.confirmed_clause
      : slot && state === "contradicted" ? slot.contradicted_clause : wording.and;
    text = `${wording.if}, ${middle}, ${wording.then}`;
  }
  variant.addenda.forEach((row, index) => { if (addenda[index](facts)) text += ` ${row.text}`; });
  return fill(text, values);
}

function readSlotAnswers(value: unknown, pack: SlaRulePack): Record<string, string> | null {
  const data = plainRecord(value);
  if (!data) return null;
  const result: Record<string, string> = Object.create(null);
  for (const [key, answer] of Object.entries(data)) {
    const slot = pack.conduct_slots[key];
    if (!slot || typeof answer !== "string" || !slot.options.some((option) => option.value === answer)) return null;
    result[key] = answer;
  }
  return result;
}

/** Returns null for invalid input. The v3 RL2-13 scope change needs an explicit trusted flag. */
export function evaluateSlaEngine(
  answers: unknown,
  slotAnswers: unknown = {},
  options: { enableV3ScopeState?: boolean } = {},
  pack: SlaRulePack = PACK,
): SlaEngineResult | null {
  const a = readSlaEngineAnswers(answers);
  if (!isSlaRulePack(pack)) return null;
  const slots = readSlotAnswers(slotAnswers, pack);
  if (!a || !slots || (options.enableV3ScopeState !== undefined && typeof options.enableV3ScopeState !== "boolean")) return null;
  const facts = deriveSlaFacts(a, options.enableV3ScopeState === true);
  const values = textValues(facts, a);
  const ranked: SlaRisk[] = [];
  for (const item of compileRisks(pack)) {
    if (!item.trigger(facts)) continue;
    const variantIndex = item.risk.variants.findIndex((variant) => variant.role === facts.role || variant.role === "any");
    if (variantIndex < 0) throw new Error(`SLA risk ${item.risk.id} has no wording for ${facts.role}`);
    const variant = item.risk.variants[variantIndex];
    const conduct = variant.conduct_slot ? pack.conduct_slots[variant.conduct_slot] : null;
    const slotAnswer = variant.conduct_slot ? slots[variant.conduct_slot] : undefined;
    const state = slotAnswer && conduct ? conduct.options.find((option) => option.value === slotAnswer)?.state ?? "unknown" : conduct ? "unknown" : "n/a";
    const amount = typeof variant.ranking_value === "string"
      ? facts[variant.ranking_value as keyof SlaFacts] : variant.ranking_value ?? 0;
    if (typeof amount !== "number" || !Number.isFinite(amount)) throw new Error("Invalid SLA ranking value");
    ranked.push({
      rank: 0,
      id: item.risk.id,
      group: variant.group,
      tier: variant.tier,
      severity: variant.severity,
      ranking_rupees: amount,
      ...(conduct && variant.conduct_slot ? { slot: variant.conduct_slot, slot_state: state } : {}),
      title: fill(variant.title, values),
      text: render(variant, values, facts, state, conduct, item.addenda[variantIndex]),
    });
  }
  ranked.sort(compareRisks);
  ranked.forEach((item, index) => { item.rank = index + 1; });
  const free_three = ranked.filter((risk) => risk.group === "other_side").slice(0, 3).map((risk) => risk.id);
  return { facts, values, ranked, free_three };
}

export const SLA_RISK_COUNT = PACK.risks.length;
