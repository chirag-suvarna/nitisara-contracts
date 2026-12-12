import type { ContractListItem } from "../../lib/contracts/records";

export type DoneSort = "newest" | "oldest" | "awaiting" | "reviewed" | "az" | "za";
export type ReviewFilter = "all" | "pending" | "reviewed";
export type ReviewSort = "pending" | "newest" | "oldest" | "name-az" | "name-za" | "title-az" | "email-az";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function textCompare(left: string, right: string): number {
  return collator.compare(left, right);
}

function timestamp(value: string | null | undefined): number {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function matchesWords(value: string, query: string): boolean {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const normalized = value.toLocaleLowerCase();
  return words.every((word) => normalized.includes(word));
}

function doneSearchText(contract: ContractListItem): string {
  const status = contract.review.status === "pending"
    ? "awaiting review pending"
    : contract.review.status === "reviewed" ? "reviewed" : "saved draft";
  return [
    contract.title, contract.templateName, contract.templateId, contract.pa, contract.pb,
    contract.city, contract.extra, status, contract.createdAt,
    contract.review.requestedAt, contract.review.reviewedAt,
  ].join(" ");
}

function reviewDate(contract: ContractListItem): string | null {
  return contract.review.status === "reviewed"
    ? contract.review.reviewedAt ?? contract.review.requestedAt
    : contract.review.requestedAt ?? contract.createdAt;
}

function senderName(contract: ContractListItem): string {
  const sender = contract.review.sender;
  return [sender?.first, sender?.last].filter((part) => part?.trim()).join(" ") || contract.pa;
}

function reviewSearchText(contract: ContractListItem): string {
  const sender = contract.review.sender;
  const status = contract.review.status === "pending" ? "awaiting review pending" : "reviewed";
  return [
    contract.title, contract.templateName, contract.pa, contract.pb, contract.extra,
    senderName(contract), sender?.first, sender?.last, sender?.email, sender?.phone,
    contract.createdAt, contract.review.requestedAt, contract.review.reviewedAt, status,
  ].join(" ");
}

export function filterDoneContracts(
  contracts: readonly ContractListItem[],
  query: string,
  sort: DoneSort,
): ContractListItem[] {
  const visible = contracts.filter((contract) => matchesWords(doneSearchText(contract), query));
  return visible.sort((left, right) => {
    if (sort === "az" || sort === "za") {
      const direction = sort === "az" ? 1 : -1;
      return direction * textCompare(left.title, right.title) || textCompare(left.id, right.id);
    }
    if (sort === "awaiting" || sort === "reviewed") {
      const priority = sort === "awaiting"
        ? { pending: 0, reviewed: 1, none: 2 } as const
        : { reviewed: 0, pending: 1, none: 2 } as const;
      const rank = priority[left.review.status] - priority[right.review.status];
      if (rank) return rank;
    }
    const direction = sort === "oldest" ? 1 : -1;
    return direction * (timestamp(left.createdAt) - timestamp(right.createdAt))
      || textCompare(left.title, right.title)
      || textCompare(left.id, right.id);
  });
}

export function filterReviewContracts(
  contracts: readonly ContractListItem[],
  query: string,
  filter: ReviewFilter,
  sort: ReviewSort,
): ContractListItem[] {
  const visible = contracts.filter((contract) =>
    contract.review.status !== "none"
    && (filter === "all" || contract.review.status === filter)
    && matchesWords(reviewSearchText(contract), query));

  return visible.sort((left, right) => {
    if (sort === "name-az" || sort === "name-za") {
      const direction = sort === "name-az" ? 1 : -1;
      return direction * textCompare(senderName(left), senderName(right)) || textCompare(left.id, right.id);
    }
    if (sort === "title-az") return textCompare(left.title, right.title) || textCompare(left.id, right.id);
    if (sort === "email-az") {
      return textCompare(left.review.sender?.email ?? "", right.review.sender?.email ?? "") || textCompare(left.id, right.id);
    }

    const pendingRank = Number(left.review.status !== "pending") - Number(right.review.status !== "pending");
    if (sort === "pending" && pendingRank) return pendingRank;
    const direction = sort === "oldest" ? 1 : -1;
    return direction * (timestamp(reviewDate(left)) - timestamp(reviewDate(right)))
      || textCompare(senderName(left), senderName(right))
      || textCompare(left.id, right.id);
  });
}
