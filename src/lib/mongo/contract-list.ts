import type { ContractListItem } from "@/lib/contracts/records";
import type { ReviewStatus } from "@/lib/contracts/types";

export const CONTRACT_LIST_PROJECTION = {
  _id: 1,
  title: 1,
  templateId: 1,
  templateName: 1,
  createdAt: 1,
  pa: 1,
  pb: 1,
  city: 1,
  extra: 1,
  "review.status": 1,
  "review.requestedAt": 1,
  "review.reviewedAt": 1,
  "review.publishedAt": 1,
  "review.sender": 1,
} as const;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function contractListItemFromRow(value: unknown): ContractListItem {
  const row = record(value);
  const review = record(row.review);
  const sender = record(review.sender);
  const status: ReviewStatus = review.status === "pending" || review.status === "reviewed" ? review.status : "none";
  const publishedAt = nullableString(review.publishedAt);
  const senderFields = [sender.first, sender.last, sender.email, sender.phone];
  const hasSender = senderFields.every((part) => typeof part === "string");

  return {
    id: string(row._id),
    title: string(row.title),
    templateId: string(row.templateId),
    templateName: string(row.templateName),
    createdAt: string(row.createdAt),
    pa: string(row.pa),
    pb: string(row.pb),
    city: string(row.city),
    extra: string(row.extra),
    review: {
      status,
      requestedAt: nullableString(review.requestedAt),
      reviewedAt: nullableString(review.reviewedAt),
      ...(hasSender ? { sender: {
        first: string(sender.first),
        last: string(sender.last),
        email: string(sender.email),
        phone: string(sender.phone),
      } } : {}),
      ...(publishedAt ? { publishedAt } : {}),
    },
    hasReviewed: status === "reviewed",
  };
}
