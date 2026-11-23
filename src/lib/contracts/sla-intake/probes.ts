/** The fixed quick-tap rules from handover/spec/intake.yaml. No CEL or model output is executed here. */

export type SlaRole = "provider" | "customer";
export type SlaCategory =
  | "it_support"
  | "saas"
  | "software"
  | "bpo"
  | "facility"
  | "logistics"
  | "agency"
  | "consulting"
  | "staffing";

export type QuickTapId = "P1" | "P2" | "P3" | "P9b" | "D1" | "P9c" | "P8" | "P3c" | "P7";
export type QuickTapSlot =
  | "user_entity_answer"
  | "firm_registered"
  | "provider_msme"
  | "subcontractors"
  | "personal_data"
  | "sensitive_categories"
  | "core_activity"
  | "group_answer"
  | "security_asked";

export type QuickTapOption = Readonly<{ value: string | boolean; label: string; exclusive?: boolean }>;
export type QuickTapRow = Readonly<{
  id: QuickTapId;
  question: string;
  helper?: string;
  options: readonly QuickTapOption[];
  fills: readonly QuickTapSlot[];
  required: boolean;
  priority: number;
  multi: boolean;
  inlineAfter?: "P1";
}>;

export type QuickTapContext = Readonly<{
  role: SlaRole;
  category: SlaCategory;
  userName: string;
  otherName: string;
  userEntityAnswer?: "partnership" | "proprietorship" | "company" | "llp" | "trust_society";
  /** Slots already established from the user's own words, before these chips are asked. */
  knownSlots?: readonly QuickTapSlot[];
}>;

export type QuickTapSelection = Readonly<{
  /** At most four visible rows, required rows first and then ascending priority. */
  quick: readonly QuickTapRow[];
  /** P2 sits directly under P1 when the user chose partnership; it does not use a row. */
  inline: readonly QuickTapRow[];
  /** Eligible rows displaced by the four-row limit, to ask optionally after the result. */
  afterResult: readonly QuickTapRow[];
}>;

const COMPANY_RE = /(private limited|pvt\.? ?ltd|\bltd\b|\blimited\b|\bopc\b|\bllp\b)/i;
const DATA_CATEGORIES: readonly SlaCategory[] = ["it_support", "saas", "software", "bpo", "staffing", "consulting", "agency"];
const SUBCONTRACT_CATEGORIES: readonly SlaCategory[] = ["software", "agency", "consulting"];
const CORE_ACTIVITY_CATEGORIES: readonly SlaCategory[] = ["staffing", "bpo"];

const PROBES: readonly Omit<QuickTapRow, "question" | "helper">[] = [
  {
    id: "P1", required: true, priority: 1, multi: false, fills: ["user_entity_answer"],
    options: [
      { value: "partnership", label: "Partnership firm" },
      { value: "proprietorship", label: "I own it myself" },
      { value: "company", label: "Company or LLP" },
      { value: "trust_society", label: "Trust or society" },
    ],
  },
  {
    id: "P2", required: true, priority: 2, multi: false, inlineAfter: "P1", fills: ["firm_registered"],
    options: [
      { value: "yes", label: "Registered" },
      { value: "no", label: "Not registered" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  {
    id: "P3", required: true, priority: 3, multi: false, fills: ["provider_msme"],
    options: [
      { value: "yes", label: "Yes" },
      { value: "no", label: "No" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  {
    id: "P9b", required: false, priority: 4, multi: false, fills: ["subcontractors"],
    options: [{ value: true, label: "Yes" }, { value: false, label: "No" }],
  },
  {
    id: "D1", required: false, priority: 5, multi: true, fills: ["personal_data", "sensitive_categories"],
    options: [
      { value: "none", label: "None of these", exclusive: true },
      { value: "contact_only", label: "Only business contact details", exclusive: true },
      { value: "personal", label: "Personal details of customers, staff or users" },
      { value: "bank_card", label: "Bank or card details" },
      { value: "health", label: "Health records" },
      { value: "biometrics", label: "Biometrics" },
      { value: "passwords", label: "Passwords" },
      { value: "children", label: "Children's data" },
      { value: "abroad", label: "Data may leave India" },
    ],
  },
  {
    id: "P9c", required: false, priority: 6, multi: false, fills: ["core_activity"],
    options: [{ value: true, label: "Yes" }, { value: false, label: "No" }],
  },
  {
    id: "P8", required: false, priority: 6.5, multi: false, fills: ["group_answer"],
    options: [
      { value: "no", label: "No" },
      { value: "pay", label: "Yes, it will pay" },
      { value: "receive_direct", label: "Yes, it will receive or direct it" },
    ],
  },
  {
    id: "P3c", required: false, priority: 6.6, multi: false, fills: ["provider_msme"],
    options: [
      { value: "yes", label: "Yes, they are registered" },
      { value: "no", label: "No, they are not registered" },
      { value: "not_sure", label: "Not sure / they have not told us" },
    ],
  },
  {
    id: "P7", required: false, priority: 7, multi: false, fills: ["security_asked"],
    options: [{ value: false, label: "No" }, { value: true, label: "Yes" }],
  },
];

export function hasCompanyWord(name: string): boolean {
  return COMPANY_RE.test(name);
}

function eligible(id: QuickTapId, context: QuickTapContext): boolean {
  switch (id) {
    case "P1": return !hasCompanyWord(context.userName);
    case "P2": return context.userEntityAnswer === "partnership";
    case "P3": return context.role === "provider";
    case "P9b": return context.role === "provider" && SUBCONTRACT_CATEGORIES.includes(context.category);
    case "D1": return DATA_CATEGORIES.includes(context.category);
    case "P9c": return context.role === "customer" && CORE_ACTIVITY_CATEGORIES.includes(context.category);
    case "P8": return hasCompanyWord(context.userName) || hasCompanyWord(context.otherName) || context.userEntityAnswer === "company";
    case "P3c": return context.role === "customer";
    case "P7": return context.role === "provider";
  }
}

function question(id: QuickTapId, context: QuickTapContext): string {
  const otherName = context.otherName.trim() || "the other side";
  switch (id) {
    case "P1": return "Is your business a partnership firm, or one you own yourself?";
    case "P2": return "Is the firm registered with the Registrar of Firms?";
    case "P3": return "Are you registered on Udyam as a micro or small enterprise?";
    case "P9b": return "Will you use freelancers or sub-contractors for any main part of the work?";
    case "D1": return context.role === "provider"
      ? `Will you handle any of these for ${otherName}?`
      : `Will ${otherName} handle any of these for you?`;
    case "P9c": return "Is this work core to your own business?";
    case "P8": return "Will any other company in either group pay for, receive or direct the work?";
    case "P3c": return `Do you know whether ${otherName} is registered under Udyam as a micro or small enterprise?`;
    case "P7": return "Has the customer asked for a deposit or bank guarantee?";
  }
}

/** Selects from fixed rules; caller still validates and stores each answer. */
export function selectQuickTaps(context: QuickTapContext): QuickTapSelection {
  const known = new Set(context.knownSlots ?? []);
  const candidates = PROBES.filter((probe) => eligible(probe.id, context) && !probe.fills.every((slot) => known.has(slot)))
    .map((probe): QuickTapRow => ({
      ...probe,
      question: question(probe.id, context),
      ...(probe.id === "P3c" ? { helper: "Choose No only if you know they are not registered. Otherwise choose Not sure." } : {}),
    }));
  const inline = candidates.filter((probe) => probe.inlineAfter);
  const main = candidates.filter((probe) => !probe.inlineAfter)
    .sort((a, b) => Number(b.required) - Number(a.required) || a.priority - b.priority);
  return { quick: main.slice(0, 4), inline, afterResult: main.slice(4) };
}

export type D1Choice = "none" | "contact_only" | "personal" | "bank_card" | "health" | "biometrics" | "passwords" | "children" | "abroad";
export type SensitiveCategory = "none" | "bank_card" | "health" | "biometrics" | "passwords" | "children" | "abroad";
export type D1Fields = Readonly<{
  personal_data: "no" | "contact_only" | "yes";
  sensitive_categories: readonly SensitiveCategory[];
}>;

const D1_CHOICES: readonly D1Choice[] = ["none", "contact_only", "personal", "bank_card", "health", "biometrics", "passwords", "children", "abroad"];

/** Validates D1's multi-select and maps it to the two engine fields. */
export function readD1Selection(value: unknown): D1Fields | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > D1_CHOICES.length) return null;
  if (!value.every((choice): choice is D1Choice => typeof choice === "string" && D1_CHOICES.includes(choice as D1Choice))) return null;
  const choices = value as D1Choice[];
  if (new Set(choices).size !== choices.length) return null;
  if (choices.includes("none")) return choices.length === 1 ? { personal_data: "no", sensitive_categories: ["none"] } : null;
  if (choices.includes("contact_only")) return choices.length === 1 ? { personal_data: "contact_only", sensitive_categories: ["none"] } : null;
  const sensitive = choices.filter((choice): choice is SensitiveCategory => choice !== "personal");
  return { personal_data: "yes", sensitive_categories: sensitive.length ? sensitive : ["none"] };
}
