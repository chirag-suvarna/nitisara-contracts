import { safeId } from "./access";
import { CATEGORIES } from "./catalog";
import { isCalendarDate } from "./dates";
import { TAG_COLORS } from "./plans";
import { CLAUSE_FIELD_TYPES, type AccountState, type ClauseField, type DocOptions, type Plan, type Section, type TemplateContent } from "./types";

const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

export const LIMITS = {
  name: 500,
  notes: 4000,
  sections: 80,
  contractSections: 120,
  custom: 40,
  templateText: 50000,
  id: 80,
} as const;

export function plainRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const names = Object.getOwnPropertyNames(value);
  for (const name of names) {
    if (FORBIDDEN.has(name)) return null;
  }
  const out: Record<string, unknown> = Object.create(null);
  for (const name of names) out[name] = (value as Record<string, unknown>)[name];
  return out;
}

function readString(
  data: Record<string, unknown>,
  key: string,
  max: number,
  required: boolean,
): string | null {
  if (!Object.prototype.hasOwnProperty.call(data, key) || data[key] === undefined) {
    return required ? null : "";
  }
  const value = data[key];
  if (typeof value !== "string" || value.length > max) return null;
  return value;
}

function readSections(value: unknown): Section[] | null {
  if (!Array.isArray(value) || value.length > LIMITS.contractSections) return null;
  const sections: Section[] = [];
  for (const item of value) {
    const row = plainRecord(item);
    if (!row) return null;
    const h = readString(row, "h", LIMITS.notes, false);
    const p = readString(row, "p", LIMITS.notes, false);
    if (h === null || p === null) return null;
    sections.push({ h, p });
  }
  return sections;
}

export type GenerateInput = {
  templateId: string;
  title: string;
  pa: string;
  pb: string;
  date: string;
  term: string;
  amount: string;
  city: string;
  extra: string;
  notes: string;
  custom: Record<string, string>;
  opts: DocOptions;
  reviewed: Section[] | null;
  uploaded: TemplateContent | null;
};

export function readGenerateInput(value: unknown): GenerateInput | null {
  const data = plainRecord(value);
  if (!data) return null;
  const templateId = readString(data, "templateId", LIMITS.id, true);
  const title = readString(data, "title", LIMITS.name, false);
  const pa = readString(data, "pa", LIMITS.name, false);
  const pb = readString(data, "pb", LIMITS.name, false);
  const date = readString(data, "date", 32, false);
  const term = readString(data, "term", LIMITS.name, false);
  const amount = readString(data, "amount", LIMITS.name, false);
  const city = readString(data, "city", LIMITS.name, false);
  const extra = readString(data, "extra", LIMITS.name, false);
  const notes = readString(data, "notes", LIMITS.notes, false);
  if (
    templateId === null ||
    title === null ||
    pa === null ||
    pb === null ||
    date === null ||
    (date !== "" && !isCalendarDate(date)) ||
    term === null ||
    amount === null ||
    city === null ||
    extra === null ||
    notes === null
  ) {
    return null;
  }
  const custom: Record<string, string> = Object.create(null);
  if (Object.prototype.hasOwnProperty.call(data, "custom") && data.custom !== undefined) {
    const bag = plainRecord(data.custom);
    if (!bag) return null;
    const keys = Object.getOwnPropertyNames(bag);
    if (keys.length > LIMITS.custom) return null;
    for (const key of keys) {
      if (key.length > LIMITS.id) return null;
      const answer = bag[key];
      if (typeof answer !== "string" || answer.length > LIMITS.name) return null;
      custom[key] = answer;
    }
  }
  const opts: DocOptions = { conf: true, term: true, disp: true };
  if (Object.prototype.hasOwnProperty.call(data, "opts") && data.opts !== undefined) {
    const bag = plainRecord(data.opts);
    if (!bag) return null;
    for (const key of ["conf", "term", "disp"] as const) {
      if (!Object.prototype.hasOwnProperty.call(bag, key) || bag[key] === undefined) continue;
      if (typeof bag[key] !== "boolean") return null;
      opts[key] = bag[key] as boolean;
    }
  }
  let reviewed: Section[] | null = null;
  if (data.reviewed != null) {
    reviewed = readSections(data.reviewed);
    if (!reviewed) return null;
  }
  let uploaded: GenerateInput["uploaded"] = null;
  if (data.uploaded != null) {
    const bag = plainRecord(data.uploaded);
    if (!bag) return null;
    const name = readString(bag, "name", LIMITS.name, true);
    const intro = readString(bag, "intro", LIMITS.notes, true);
    if (name === null || intro === null) return null;
    if (!Array.isArray(bag.clauses) || bag.clauses.length > LIMITS.sections) return null;
    const clauses: string[] = [];
    for (const clause of bag.clauses) {
      if (typeof clause !== "string" || clause.length > LIMITS.notes) return null;
      clauses.push(clause);
    }
    uploaded = readTemplateContent({ name, intro, clauses }, bag);
    if (!uploaded) return null;
  }
  return { templateId, title, pa, pb, date, term, amount, city, extra, notes, custom, opts, reviewed, uploaded };
}

export type QuoteInput = { cycle: "monthly" | "annual"; code: string };

export function readQuoteInput(value: unknown): QuoteInput | null {
  const data = plainRecord(value);
  if (!data) return null;
  const cycle = data.cycle;
  if (cycle !== "monthly" && cycle !== "annual") return null;
  const code = readString(data, "code", 40, false);
  if (code === null) return null;
  return { cycle, code };
}

export type AccountPatch = { userId: string; acct: AccountState };

export function readAccountPatch(value: unknown): AccountPatch | null {
  const data = plainRecord(value);
  if (!data || Object.hasOwn(data, "plan")) return null;
  const userId = readString(data, "userId", LIMITS.id, true);
  const acct = data.acct;
  if (userId === null) return null;
  if (acct !== "active" && acct !== "suspended" && acct !== "blocked") return null;
  return { userId, acct };
}

export function readAdminPlanPatch(value: unknown): { userId: string; plan: string } | null {
  const data = plainRecord(value);
  if (!data || Object.hasOwn(data, "acct")) return null;
  const userId = readString(data, "userId", LIMITS.id, true);
  const plan = readString(data, "plan", 40, true);
  return userId && safeId(userId) && plan && safeId(plan) ? { userId, plan } : null;
}

export function readAdminUserDeletion(value: unknown): { userId: string } | null {
  const data = plainRecord(value);
  if (!data || data.confirmation !== "DELETE") return null;
  const userId = readString(data, "userId", LIMITS.id, true);
  return userId && safeId(userId) ? { userId } : null;
}

export type ReviewAction = "request" | "save" | "mark" | "reopen";

export type ReviewInput = {
  action: ReviewAction;
  contractId: string;
  sections: Section[] | null;
  note: string;
  revision?: string;
  document?: string;
};

export function readReviewInput(value: unknown): ReviewInput | null {
  const data = plainRecord(value);
  if (!data) return null;
  const action = data.action;
  if (action !== "request" && action !== "save" && action !== "mark" && action !== "reopen") return null;
  const contractId = readString(data, "contractId", LIMITS.id, true);
  const note = readString(data, "note", LIMITS.notes, false);
  const revision = readString(data, "revision", LIMITS.id, false);
  if (contractId === null || note === null || revision === null) return null;
  if (data.document !== undefined && (
    (action !== "mark" && action !== "save") || typeof data.document !== "string"
    || data.document.length > 60_000 || data.sections !== undefined
  )) return null;
  let sections: Section[] | null = null;
  if (Object.prototype.hasOwnProperty.call(data, "sections") && data.sections !== undefined) {
    sections = readSections(data.sections);
    if (!sections) return null;
  }
  return { action, contractId, sections, note, ...(data.revision === undefined ? {} : { revision }),
    ...(typeof data.document === "string" ? { document: data.document } : {}) };
}

export type ProfileInput = { first: string; last: string; phone: string; dob: string };

export function readProfileInput(value: unknown): ProfileInput | null {
  const data = plainRecord(value);
  if (!data) return null;
  const first = readString(data, "first", LIMITS.name, true);
  const last = readString(data, "last", LIMITS.name, true);
  const phone = readString(data, "phone", 32, false);
  const dob = readString(data, "dob", 32, true);
  if (first === null || last === null || phone === null || dob === null) return null;
  return { first, last, phone, dob };
}

const PLAN_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAG_KEYS = new Set<string>(TAG_COLORS.map((item) => item.key));

function readPrice(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1_000_000_000) return null;
  if (Math.floor(value) !== value) return null;
  return value;
}

export type PlanDraft = {
  key: string;
  name: string;
  price: number;
  period: string;
  limit: string;
  desc: string;
  tag: string;
  tagColor: string;
  features: string[];
};

export function readPlanDraft(value: unknown): PlanDraft | null {
  const data = plainRecord(value);
  if (!data) return null;
  const key = readString(data, "key", 40, true);
  const name = readString(data, "name", LIMITS.name, true);
  const period = readString(data, "period", 40, true);
  const limit = readString(data, "limit", LIMITS.name, true);
  const desc = readString(data, "desc", LIMITS.notes, false);
  const tag = readString(data, "tag", 80, false);
  const tagColor = readString(data, "tagColor", 20, true);
  if (key === null || name === null || period === null || limit === null || desc === null || tag === null || tagColor === null) {
    return null;
  }
  if (!PLAN_KEY.test(key) || name.trim().length === 0 || period.trim().length === 0 || !TAG_KEYS.has(tagColor)) return null;
  const price = readPrice(data.price);
  if (price === null) return null;
  if (!Array.isArray(data.features) || data.features.length > 24) return null;
  const features: string[] = [];
  for (const feature of data.features) {
    if (typeof feature !== "string" || feature.length > LIMITS.name) return null;
    features.push(feature);
  }
  return { key, name: name.trim(), price, period: period.trim(), limit, desc: desc.trim(), tag: tag.trim(), tagColor, features };
}

export type PlanCommand = { action: "save"; draft: PlanDraft } | { action: "delete"; key: string };

export function readPlanCommand(value: unknown): PlanCommand | null {
  const data = plainRecord(value);
  if (!data) return null;
  if (data.action === "delete") {
    const key = readString(data, "key", 40, true);
    if (key === null || !PLAN_KEY.test(key)) return null;
    return { action: "delete", key };
  }
  if (data.action !== undefined && data.action !== "save") return null;
  const draft = readPlanDraft(value);
  if (!draft) return null;
  return { action: "save", draft };
}

export function planFromDraft(draft: PlanDraft): Plan {
  return {
    key: draft.key,
    name: draft.name,
    price: draft.price,
    period: draft.period,
    limit: draft.limit,
    desc: draft.desc,
    builtin: false,
    tag: draft.tag,
    tagColor: draft.tagColor,
    features: draft.features.slice(),
  };
}

export type PromoWrite = {
  code: string;
  type: string;
  value: string;
  desc: string;
  startsAt: string;
  expiresAt: string;
  scope: string;
  scopePlans: string[];
  maxUses: string;
  active: boolean | null;
};

function readLooseNumber(data: Record<string, unknown>, key: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(data, key) || data[key] === undefined) return "";
  const value = data[key];
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.length <= 24) return value;
  return null;
}

function readIdList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const keys: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > LIMITS.id || item.includes("$") || item.includes(".")) return null;
    keys.push(item);
  }
  return keys;
}

export function readPromoWrite(value: unknown): PromoWrite | null {
  const data = plainRecord(value);
  if (!data) return null;
  const code = readString(data, "code", 40, true);
  const type = readString(data, "type", 20, true);
  const desc = readString(data, "desc", LIMITS.notes, false);
  const startsAt = readString(data, "startsAt", 32, false);
  const expiresAt = readString(data, "expiresAt", 32, false);
  const scope = readString(data, "scope", 20, true);
  const valueText = readLooseNumber(data, "value");
  const maxUses = readLooseNumber(data, "maxUses");
  const scopePlans = readIdList(data.scopePlans);
  if (
    code === null ||
    type === null ||
    desc === null ||
    startsAt === null ||
    expiresAt === null ||
    scope === null ||
    valueText === null ||
    maxUses === null ||
    scopePlans === null
  ) {
    return null;
  }
  let active: boolean | null = null;
  if (Object.prototype.hasOwnProperty.call(data, "active") && data.active !== undefined) {
    if (typeof data.active !== "boolean") return null;
    active = data.active;
  }
  return { code, type, value: valueText, desc, startsAt, expiresAt, scope, scopePlans, maxUses, active };
}

export type PromoCommand = { action: "delete"; code: string } | { action: "save"; write: PromoWrite };

export function readPromoCommand(value: unknown): PromoCommand | null {
  const data = plainRecord(value);
  if (!data) return null;
  if (data.action === "delete") {
    const code = readString(data, "code", 40, true);
    if (code === null) return null;
    return { action: "delete", code };
  }
  if (data.action !== undefined && data.action !== "save") return null;
  const write = readPromoWrite(value);
  if (!write) return null;
  return { action: "save", write };
}

export type TemplateWrite = { name: string; text: string; fields?: unknown; settings?: unknown };

export function readTemplateWrite(value: unknown): TemplateWrite | null {
  const data = plainRecord(value);
  if (!data) return null;
  const name = readString(data, "name", LIMITS.name, true);
  const text = readString(data, "text", LIMITS.templateText, true);
  if (name === null || text === null || name.trim().length === 0) return null;
  return { name: name.trim(), text, fields: data.fields, settings: data.settings };
}

export function choiceField(type: ClauseField["type"]): boolean {
  return type === "dropdown" || type === "radio";
}

export function readClauseFields(value: unknown, paragraphs: readonly string[]): ClauseField[] | null {
  if (!Array.isArray(value) || value.length > LIMITS.custom) return null;
  const fields: ClauseField[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    const row = plainRecord(item);
    if (!row) return null;
    const { id, para, start, end, type, required } = row;
    const text = readString(row, "text", LIMITS.name, true);
    const question = readString(row, "question", LIMITS.name, true)?.trim();
    const placeholder = readString(row, "placeholder", LIMITS.name, false);
    if (typeof id !== "string" || !safeId(id) || ids.has(id)
      || typeof type !== "string" || !Object.hasOwn(CLAUSE_FIELD_TYPES, type)
      || typeof para !== "number" || !Number.isInteger(para) || para < 0 || para >= paragraphs.length
      || typeof start !== "number" || !Number.isInteger(start) || start < 0
      || typeof end !== "number" || !Number.isInteger(end) || end <= start || end > paragraphs[para].length
      || !text?.trim() || paragraphs[para].slice(start, end) !== text
      || !question || placeholder === null || (required !== undefined && typeof required !== "boolean")
      || fields.some((field) => field.para === para && start < field.end && end > field.start)) return null;
    const fieldType = type as ClauseField["type"];
    const options: string[] = [];
    if (choiceField(fieldType)) {
      if (!Array.isArray(row.options) || row.options.length < 2 || row.options.length > 20) return null;
      for (const option of row.options) {
        if (typeof option !== "string" || !option.trim() || option.length > LIMITS.name || options.includes(option.trim())) return null;
        options.push(option.trim());
      }
    }
    fields.push({ id, para, start, end, text, question, placeholder, type: fieldType, required: required === true, options });
    ids.add(id);
  }
  return fields;
}

export function readTemplateContent(
  content: Pick<TemplateContent, "name" | "intro" | "clauses">,
  extras: { fields?: unknown; settings?: unknown },
): TemplateContent | null {
  const result: TemplateContent = { ...content };
  if (extras.fields !== undefined) {
    const fields = readClauseFields(extras.fields, [content.intro, ...content.clauses]);
    if (!fields) return null;
    result.fields = fields;
  }
  if (extras.settings !== undefined) {
    const row = plainRecord(extras.settings);
    if (!row || (row.cat !== "Custom" && !CATEGORIES.some((category) => category !== "All" && category === row.cat))) return null;
    const pa = readString(row, "pa", LIMITS.name, false);
    const pb = readString(row, "pb", LIMITS.name, false);
    const amt = readString(row, "amt", LIMITS.name, false);
    const extra = readString(row, "extra", LIMITS.name, false);
    if (pa === null || pb === null || amt === null || extra === null) return null;
    result.settings = { cat: String(row.cat), pa: pa.trim(), pb: pb.trim(), amt: amt.trim(), extra: extra.trim() };
  }
  return result;
}

export function clauseAnswerError(field: ClauseField, input: string): string {
  const value = input.trim();
  if (!value) return field.required ? "Answer this question." : "";
  if (value.length > LIMITS.name) return "Shorten this answer.";
  if (field.type === "date" && !isCalendarDate(value)) return "Enter a valid date.";
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+$/.test(value)) return "Enter a valid email address.";
  if (field.type === "phone" && (!/^\+?[0-9 ().-]+$/.test(value) || value.replace(/\D/g, "").length < 3)) return "Enter a valid phone number.";
  if (field.type === "number" && !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return "Enter a number.";
  if (field.type === "amount" && !/^₹?\s*\d(?:[\d,]*\d)?(?:\.\d{1,2})?$/.test(value)) return "Enter a valid amount.";
  if (field.type === "yesno" && value !== "Yes" && value !== "No") return "Choose Yes or No.";
  if (choiceField(field.type) && !field.options?.includes(value)) return "Choose one of the listed answers.";
  return "";
}

export function invalidClauseAnswers(
  fields: readonly ClauseField[] | undefined,
  answers: Readonly<Record<string, string>>,
): boolean {
  return Boolean(fields?.some((field) => clauseAnswerError(field, answers[field.id] ?? "")));
}

export type FileFormat = "pdf" | "rtf";
export type SavedFileVersion = "original" | "reviewed";
export type FileRequest = { format: FileFormat; input: GenerateInput };
export type SavedFileRequest = { contractId: string; format: FileFormat; version: SavedFileVersion };

/** Undefined means the request uses the inline document shape. */
export function readSavedFileRequest(value: unknown): SavedFileRequest | null | undefined {
  const data = plainRecord(value);
  if (!data || !Object.hasOwn(data, "contractId")) return undefined;
  const { contractId, format, version } = data;
  if (typeof contractId !== "string" || !safeId(contractId)) return null;
  if (format !== "pdf" && format !== "rtf") return null;
  if (version !== "original" && version !== "reviewed") return null;
  return { contractId, format, version };
}

export function readFileRequest(value: unknown): FileRequest | null {
  const data = plainRecord(value);
  if (!data) return null;
  let format: FileFormat = "pdf";
  if (Object.prototype.hasOwnProperty.call(data, "format") && data.format !== undefined) {
    if (data.format !== "pdf" && data.format !== "rtf") return null;
    format = data.format;
  }
  const input = readGenerateInput(value);
  if (!input) return null;
  return { format, input };
}

export function mongoSafeKey(key: string): boolean {
  return key.length > 0 && key.length <= LIMITS.id && !key.startsWith("$") && !key.includes(".");
}

export function mongoSafeCustom(custom: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const key of Object.keys(custom)) {
    if (!mongoSafeKey(key)) continue;
    out[key] = custom[key] ?? "";
  }
  return out;
}
