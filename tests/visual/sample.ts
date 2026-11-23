import { sessionViewer, type PublicContract } from "../../src/lib/contracts/records";
import { blankReview } from "../../src/lib/contracts/review";
import { DEFAULT_DOC_OPTIONS } from "../../src/lib/contracts/types";

export const viewer = {
  ...sessionViewer({ id: "00000000-0000-4000-8000-000000000001", email: "reader@example.invalid" }),
  first: "Test", last: "Reader", plan: "pro", profileComplete: true, contracts: 1,
  memberSince: "2026-01-01", lastActive: "2026-01-05",
};

export const agreement: PublicContract = {
  id: "00000000-0000-4000-8000-000000000002",
  title: "Non-Disclosure Agreement", templateId: "nda", templateName: "Non-Disclosure Agreement",
  createdAt: "2026-01-04T12:00:00Z", pa: "Party One", pb: "Party Two", date: "2026-01-04",
  term: "12 months", amount: "", city: "Mumbai", extra: "", notes: "", custom: {},
  opts: DEFAULT_DOC_OPTIONS, sections: [{ h: "Confidentiality", p: "The parties agree to keep the information private." }],
  review: { ...blankReview(), status: "pending", requestedAt: "2026-01-05T12:00:00Z" },
  reviewed: null, fileStored: false,
};
