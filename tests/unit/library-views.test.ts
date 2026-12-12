import assert from "node:assert/strict";
import test from "node:test";

import type { ContractListItem } from "../../src/lib/contracts/records";
import { filterTemplates } from "../../src/lib/contracts/catalog";
import { filterDoneContracts, filterReviewContracts } from "../../src/components/product/library-filters";
import { CONTRACT_LIST_PROJECTION, contractListItemFromRow } from "../../src/lib/mongo/contract-list";

function makeContract(input: {
  id: string;
  title: string;
  createdAt: string;
  status: "none" | "pending" | "reviewed";
  sender: { first: string; last: string; email: string; phone: string };
  pa: string;
  pb: string;
}): ContractListItem {
  return {
    id: input.id,
    title: input.title,
    templateId: input.id,
    templateName: input.title,
    createdAt: input.createdAt,
    pa: input.pa,
    pb: input.pb,
    city: "Mumbai",
    extra: "Local reference",
    review: {
      status: input.status,
      requestedAt: input.status === "none" ? null : input.createdAt,
      reviewedAt: input.status === "reviewed" ? input.createdAt : null,
      sender: input.sender,
      ...(input.status === "reviewed" ? { publishedAt: input.createdAt } : {}),
    },
    hasReviewed: input.status === "reviewed",
  };
}

const contracts = [
  makeContract({
    id: "contract-pending",
    title: "Software Services Agreement",
    createdAt: "2026-11-03T10:00:00.000Z",
    status: "pending",
    sender: { first: "Amira", last: "Noor", email: "amira@example.invalid", phone: "+91 90000 00001" },
    pa: "Amira Studio",
    pb: "Northwind Labs",
  }),
  makeContract({
    id: "contract-reviewed",
    title: "Consulting Agreement",
    createdAt: "2026-11-05T10:00:00.000Z",
    status: "reviewed",
    sender: { first: "Zara", last: "Khan", email: "zara@example.invalid", phone: "+91 90000 00002" },
    pa: "Zara Works",
    pb: "Cedar Systems",
  }),
  makeContract({
    id: "contract-saved",
    title: "Rental Agreement",
    createdAt: "2026-11-07T10:00:00.000Z",
    status: "none",
    sender: { first: "Nila", last: "Ray", email: "nila@example.invalid", phone: "+91 90000 00003" },
    pa: "Nila",
    pb: "Mira",
  }),
];

test("template recommendations preserve the curated order while Most generated sorts by use", () => {
  const base = {
    id: "first",
    name: "First agreement",
    cat: "Business",
    desc: "A contract",
    pages: 1,
    mins: 5,
    uses: 2,
    tag: "new",
    added: 4,
    color: "#176d68",
    bg: "#e9f5f1",
    extra: "Subject",
    extraPh: "Describe it",
    amt: "Amount",
    pa: "Party A",
    pb: "Party B",
    intro: "Intro",
    clauses: ["Clause"],
  };
  const templates = [
    { ...base, id: "first", name: "First agreement", uses: 2 },
    { ...base, id: "second", name: "Second agreement", uses: 12 },
  ];

  assert.deepEqual(filterTemplates(templates, { sort: "recommended" }).map(({ id }) => id), ["first", "second"]);
  assert.deepEqual(filterTemplates(templates, { sort: "popular" }).map(({ id }) => id), ["second", "first"]);
});

test("Done contracts search across contract details and sort without mutating the saved list", () => {
  const newest = filterDoneContracts(contracts, "northwind labs", "newest");
  assert.deepEqual(newest.map(({ id }) => id), ["contract-pending"]);

  assert.deepEqual(filterDoneContracts(contracts, "", "az").map(({ title }) => title), [
    "Consulting Agreement", "Rental Agreement", "Software Services Agreement",
  ]);
  assert.deepEqual(filterDoneContracts(contracts, "", "awaiting").map(({ id }) => id), [
    "contract-pending", "contract-reviewed", "contract-saved",
  ]);
  assert.deepEqual(contracts.map(({ id }) => id), ["contract-pending", "contract-reviewed", "contract-saved"]);
});

test("Review inbox searches sender details, filters status, and sorts pending submissions first", () => {
  const queue = filterReviewContracts(contracts, "amira@example.invalid", "all", "pending");
  assert.deepEqual(queue.map(({ id }) => id), ["contract-pending"]);

  assert.deepEqual(filterReviewContracts(contracts, "", "reviewed", "pending").map(({ id }) => id), ["contract-reviewed"]);
  assert.deepEqual(filterReviewContracts(contracts, "", "all", "pending").map(({ id }) => id), [
    "contract-pending", "contract-reviewed",
  ]);
  assert.deepEqual(filterReviewContracts(contracts, "northwind", "all", "newest").map(({ id }) => id), ["contract-pending"]);
});

test("contract list rows stay compact and omit saved document contents", () => {
  assert.deepEqual(Object.keys(CONTRACT_LIST_PROJECTION).sort(), [
    "_id", "city", "createdAt", "extra", "pa", "pb", "review.publishedAt", "review.requestedAt",
    "review.reviewedAt", "review.sender", "review.status", "templateId", "templateName", "title",
  ]);
  const item = contractListItemFromRow({
    _id: "contract-1", title: "Agreement", templateId: "nda", templateName: "NDA", createdAt: "2026-11-01",
    pa: "A", pb: "B", city: "Mumbai", extra: "reference",
    notes: "must not be projected", custom: { private: "must not be projected" }, sections: [{ h: "Private", p: "Document wording" }],
    review: { status: "reviewed", requestedAt: "2026-10-01", reviewedAt: "2026-11-01", publishedAt: "2026-11-01", reviewed: [{ h: "Private", p: "Document wording" }] },
  });
  assert.equal(item.hasReviewed, true);
  assert.equal(item.review.status, "reviewed");
  assert.equal("sections" in item, false);
  assert.equal("custom" in item, false);
  assert.equal("notes" in item, false);
  assert.equal("reviewed" in item.review, false);
});
