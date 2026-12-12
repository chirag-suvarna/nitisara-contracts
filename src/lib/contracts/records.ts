import type { AccountState, ContractTemplate, DocOptions, Plan, ReviewState, ReviewStatus, Section, TemplateContent } from "./types";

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

export type ContractListItem = Pick<PublicContract,
  "id" | "title" | "templateId" | "templateName" | "createdAt" | "pa" | "pb" | "city" | "extra"
> & {
  review: Pick<ReviewState, "requestedAt" | "reviewedAt" | "sender" | "publishedAt"> & { status: ReviewStatus };
  hasReviewed: boolean;
};

export function contractListItem(contract: PublicContract): ContractListItem {
  return {
    id: contract.id,
    title: contract.title,
    templateId: contract.templateId,
    templateName: contract.templateName,
    createdAt: contract.createdAt,
    pa: contract.pa,
    pb: contract.pb,
    city: contract.city,
    extra: contract.extra,
    review: {
      status: contract.review.status,
      requestedAt: contract.review.requestedAt,
      reviewedAt: contract.review.reviewedAt,
      ...(contract.review.sender ? { sender: contract.review.sender } : {}),
      ...(contract.review.publishedAt ? { publishedAt: contract.review.publishedAt } : {}),
    },
    hasReviewed: contract.review.status === "reviewed",
  };
}

export type PublicTemplate = TemplateContent & {
  id: string;
  createdAt: string;
};

export type CollectionPageInfo = {
  hasNextPage: boolean;
  nextCursor: string | null;
  limit: number;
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
