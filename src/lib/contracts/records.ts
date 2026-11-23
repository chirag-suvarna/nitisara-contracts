import type { AccountState, ContractTemplate, DocOptions, Plan, ReviewState, Section, TemplateContent } from "./types";

export type Viewer = {
  id: string;
  email: string;
  first: string;
  last: string;
  phone: string;
  dob: string;
  plan: string;
  acct: AccountState;
  memberSince: string;
  contracts: number;
  profileComplete: boolean;
  subState: string;
  paidThrough: string;
  prevPlan: string;
  lastActive: string;
  status: "Active" | "Idle";
};

export type PublicContract = {
  id: string;
  title: string;
  templateId: string;
  templateName: string;
  createdAt: string;
  pa: string;
  pb: string;
  date: string;
  term: string;
  amount: string;
  city: string;
  extra: string;
  notes: string;
  opts: DocOptions;
  custom: Record<string, string>;
  sections: Section[];
  reviewed: Section[] | null;
  review: ReviewState;
  reviewRevision?: string;
  fileStored: boolean;
};

export type PublicTemplate = TemplateContent & {
  id: string;
  createdAt: string;
};

export type ServiceState = "off" | "ready" | "unavailable";

export type ShellData = {
  name: string;
  auth: ServiceState;
  store: ServiceState;
  viewer: Viewer | null;
  isAdmin: boolean;
  isAdvisor: boolean;
  authError: boolean;
  plans: Plan[];
  catalog: ContractTemplate[];
  riskReviewAvailable: boolean;
};

export function sessionViewer(session: { id: string; email: string }): Viewer {
  return {
    id: session.id,
    email: session.email,
    first: "",
    last: "",
    phone: "",
    dob: "",
    plan: "free",
    acct: "active",
    memberSince: "",
    contracts: 0,
    profileComplete: false,
    subState: "",
    paidThrough: "",
    prevPlan: "",
    lastActive: "",
    status: "Active",
  };
}
