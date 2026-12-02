export const CLAUSE_FIELD_TYPES = {
  text: "Short text",
  textarea: "Long text",
  number: "Number",
  amount: "Amount (₹)",
  date: "Date",
  email: "Email",
  phone: "Phone",
  dropdown: "Dropdown",
  radio: "Choices",
  yesno: "Yes / No",
} as const;

export type ClauseField = {
  id: string;
  text: string;
  para: number;
  start: number;
  end: number;
  question: string;
  type: keyof typeof CLAUSE_FIELD_TYPES;
  placeholder?: string;
  required?: boolean;
  options?: readonly string[];
};

export type TemplateContent = {
  name: string;
  intro: string;
  clauses: string[];
  fields?: readonly ClauseField[];
  settings?: {
    cat: string;
    pa: string;
    pb: string;
    amt: string;
    extra: string;
  };
};

export type ContractTemplate = {
  id: string;
  name: string;
  cat: string;
  desc: string;
  pages: number;
  mins: number;
  uses: number;
  tag?: string;
  added?: number;
  color: string;
  bg: string;
  extra: string;
  extraPh: string;
  amt: string;
  pa: string;
  pb: string;
  intro: string;
  clauses: readonly string[];
  uploaded?: boolean;
  fields?: readonly ClauseField[];
};

export type DocOptions = {
  conf: boolean;
  term: boolean;
  disp: boolean;
};

export type Section = {
  h: string;
  p: string;
};

export type DocumentModel = {
  tpl: ContractTemplate;
  title: string;
  pa: string;
  pb: string;
  date: string;
  term: string;
  amount: string;
  city: string;
  extra: string;
  notes: string;
  custom?: Readonly<Record<string, string>>;
  savedSections?: readonly Section[];
  reviewedParsed?: readonly Section[];
  opts?: DocOptions;
  showSignatureLines?: boolean;
};

export type PlanPeriod = "forever" | "month" | "year" | string;

export type Plan = {
  key: string;
  name: string;
  price: number;
  period: PlanPeriod;
  limit: string;
  desc: string;
  builtin: boolean;
  tag: string;
  tagColor: string;
  features: readonly string[];
};

export type PromoType = "percent" | "flat";
export type PromoScope = "all" | "include" | "exclude" | string;

export type Promo = {
  code: string;
  builtin?: boolean;
  type: PromoType | string;
  value: number;
  desc: string;
  active: boolean;
  uses: number;
  startsAt: string;
  expiresAt: string;
  scope: PromoScope;
  scopePlans: readonly string[];
  maxUses: number;
};

export type AccountState = "active" | "suspended" | "blocked";

export type UserProfile = {
  id: string;
  first: string;
  last: string;
  email: string;
  phone: string;
  memberSince: string;
  plan: string;
  contracts: number;
  acct: AccountState;
  lastActive: string;
  status: string;
  subState?: string;
  subEnd?: string;
  prevPlan?: string;
  paidThrough?: string;
};

export type Risk = {
  level: "High" | "Medium" | "Low";
  title: string;
  text: string;
};

export type ReviewStatus = "none" | "pending" | "reviewed";

export type ReviewState = {
  status: ReviewStatus;
  requestedAt: string | null;
  reviewedAt: string | null;
  draft: Section[];
  reviewed: Section[];
  note: string;
  sender?: { first: string; last: string; email: string; phone: string };
  draftDocument?: string;
  publishedDocument?: string;
  publishedTitle?: string;
  publishedNote?: string;
  publishedAt?: string;
};

export const DEFAULT_DOC_OPTIONS: DocOptions = {
  conf: true,
  term: true,
  disp: true,
};
