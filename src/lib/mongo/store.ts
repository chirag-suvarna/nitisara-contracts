import "server-only";

import * as Sentry from "@sentry/nextjs";
import { type ClientSession, type Db, type Document } from "mongodb";

import { applyPrepaidGrant, nextPrepaidGrantAt, prepaidAccessAt } from "@/lib/billing/prepaid-access";
import { FIRST_PURCHASE_PROMO, prepaidPromoPrice } from "@/lib/billing/promo";
import type { PaymentReversal, ReversalReason } from "@/lib/billing/reversal";
import { SUBSCRIPTION_STATES } from "@/lib/billing/subscription-terms";
import { activePlan, ADMIN_GRANT, checkoutPrice, prepaidEnd, SANDBOX_TERM, type PaymentReceipt } from "@/lib/billing/terms";
import { BILLING_PROVIDERS, type BillingCurrency, type BillingProvider, type BillingRedirect } from "@/lib/billing/types";
import { mongoTarget } from "@/lib/config/server-props";
import { activityStatus } from "@/lib/contracts/access";
import { checkoutPlanKey, type CheckoutCycle } from "@/lib/contracts/checkout";
import { generationGate, serverToday } from "@/lib/contracts/flows";
import { LIMITS, mongoSafeCustom, readTemplateContent } from "@/lib/contracts/input";
import { overviewReport, type AdminOverviewData, type OverviewTemplate, type OverviewUser } from "@/lib/contracts/overview";
import { mergePlans, planByKey } from "@/lib/contracts/plans";
import { mergePromos } from "@/lib/contracts/promos";
import { parseProductRelease, readActiveProductReleasePointer, type ProductRelease } from "@/lib/contracts/product-release";
import { developmentProductRelease } from "@/lib/contracts/product-release-source";
import { sessionViewer, type PublicContract, type PublicTemplate, type Viewer } from "@/lib/contracts/records";
import { blankReview, ownerReview } from "@/lib/contracts/review";
import { bootstrapStaffEmailList, readStaffAccessUpdate, readStaffEmailList, staffAccessUpdateError, type StaffAccessLists, type StaffAccessUpdate } from "@/lib/contracts/staff-access";
import { CLAUSE_FIELD_TYPES, type AccountState, type DocOptions, type Plan, type Promo, type ReviewState, type Section, type TemplateContent } from "@/lib/contracts/types";

import { getMongoDb } from "./client";
import { recomputeRecurringAccess } from "./subscription-store";

type Row = { _id: string } & Document;

function rows(db: Db, name: string) {
  return db.collection<Row>(name);
}

const PROFILE_CAP = 2000;
const LIST_CAP = 200;

type StoreDown = { ok: false; error: "store_unavailable" };

let ready: Promise<void> | undefined;

function building(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

function mongoCode(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "number" ? code : null;
  }
  return null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asAcct(value: unknown): AccountState {
  if (value === "active" || value === "suspended" || value === "blocked") return value;
  return "blocked";
}

function profilePlan(doc: Record<string, unknown>, now: number): string {
  return activePlan(
    asString(doc.plan, "free") || "free", asString(doc.subState), asString(doc.paidThrough), now,
    process.env.BILLING_MODE === "sandbox",
  );
}

function asSections(value: unknown): Section[] {
  if (!Array.isArray(value)) return [];
  const sections: Section[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    sections.push({ h: asString(row.h), p: asString(row.p) });
  }
  return sections;
}

function asReview(value: unknown): ReviewState {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const status = row.status;
  const requestedAt = asString(row.requestedAt);
  if (!requestedAt || (status !== "pending" && status !== "reviewed")) return blankReview();
  const sender = row.sender && typeof row.sender === "object" ? row.sender as Record<string, unknown> : null;
  return {
    status,
    requestedAt,
    reviewedAt: asString(row.reviewedAt) || null,
    draft: asSections(row.draft),
    reviewed: asSections(row.reviewed),
    note: asString(row.note),
    ...(sender ? { sender: { first: asString(sender.first), last: asString(sender.last), email: asString(sender.email), phone: asString(sender.phone) } } : {}),
    draftDocument: asString(row.draftDocument) || undefined,
    publishedDocument: asString(row.publishedDocument) || undefined,
    publishedAt: asString(row.publishedAt) || asString(row.reviewedAt) || undefined,
    publishedTitle: asString(row.publishedTitle) || undefined,
    publishedNote: typeof row.publishedNote === "string" ? row.publishedNote : status === "reviewed" ? asString(row.note) : undefined,
  };
}

function reviewForStore(state: ReviewState) {
  return {
    status: state.status,
    requestedAt: state.requestedAt ?? "",
    reviewedAt: state.reviewedAt ?? "",
    draft: state.draft.map((section) => ({ h: section.h, p: section.p })),
    reviewed: state.reviewed.map((section) => ({ h: section.h, p: section.p })),
    note: state.note,
    ...(state.sender ? { sender: state.sender } : {}),
    ...(state.draftDocument ? { draftDocument: state.draftDocument } : {}),
    ...(state.publishedDocument ? { publishedDocument: state.publishedDocument } : {}),
    ...(state.publishedTitle ? { publishedTitle: state.publishedTitle } : {}),
    ...(state.publishedAt ? { publishedAt: state.publishedAt } : {}),
    ...(state.publishedNote !== undefined ? { publishedNote: state.publishedNote } : {}),
  };
}

function asOptions(value: unknown): DocOptions {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    conf: row.conf !== false,
    term: row.term !== false,
    disp: row.disp !== false,
  };
}

function asCustom(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return Object.create(null);
  const out: Record<string, string> = Object.create(null);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    const item = (value as Record<string, unknown>)[key];
    if (typeof item === "string") out[key] = item;
  }
  return mongoSafeCustom(out);
}

function asPlan(doc: Record<string, unknown>): Plan | null {
  const key = asString(doc._id);
  const name = asString(doc.name);
  if (!key || !name || typeof doc.price !== "number") return null;
  const features = Array.isArray(doc.features) ? doc.features.filter((item): item is string => typeof item === "string") : [];
  return {
    key,
    name,
    price: doc.price,
    period: asString(doc.period, "forever"),
    limit: asString(doc.limit),
    desc: asString(doc.desc),
    builtin: false,
    tag: asString(doc.tag),
    tagColor: asString(doc.tagColor, "orange"),
    features,
  };
}

function asPromo(doc: Record<string, unknown>): Promo | null {
  const code = asString(doc._id);
  if (!code || (doc.type !== "percent" && doc.type !== "flat") || typeof doc.value !== "number") return null;
  const scopePlans = Array.isArray(doc.scopePlans)
    ? doc.scopePlans.filter((item): item is string => typeof item === "string")
    : [];
  return {
    code,
    type: doc.type,
    value: doc.value,
    desc: asString(doc.desc),
    active: doc.active !== false,
    uses: typeof doc.uses === "number" ? doc.uses : 0,
    startsAt: asString(doc.startsAt),
    expiresAt: asString(doc.expiresAt),
    scope: asString(doc.scope, "all"),
    scopePlans,
    maxUses: typeof doc.maxUses === "number" ? doc.maxUses : 0,
  };
}

function toContract(doc: Record<string, unknown>, advisor = false): PublicContract {
  const review = asReview(doc.review);
  return {
    id: asString(doc._id),
    title: asString(doc.title),
    templateId: asString(doc.templateId),
    templateName: asString(doc.templateName),
    createdAt: asString(doc.createdAt),
    pa: asString(doc.pa),
    pb: asString(doc.pb),
    date: asString(doc.date),
    term: asString(doc.term),
    amount: asString(doc.amount),
    city: asString(doc.city),
    extra: asString(doc.extra),
    notes: asString(doc.notes),
    opts: asOptions(doc.opts),
    custom: asCustom(doc.custom),
    sections: asSections(doc.sections),
    reviewed: review.reviewed.length > 0 ? review.reviewed : null,
    review: advisor ? review : ownerReview(review),
    reviewRevision: asString(doc.reviewRevision),
    fileStored: doc.fileStored === true,
  };
}

const stringField = { bsonType: "string" };
const numberField = { bsonType: ["int", "long", "double"] };
const sectionSchema = {
  bsonType: "object",
  required: ["h", "p"],
  additionalProperties: false,
  properties: { h: { bsonType: "string", maxLength: 4000 }, p: { bsonType: "string", maxLength: 4000 } },
};

const profileSchema: Document = {
  bsonType: "object",
  required: ["_id", "email", "first", "last", "phone", "dob", "plan", "acct", "memberSince", "lastActive", "subState", "paidThrough", "prevPlan"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 80 },
    email: { bsonType: "string", maxLength: 320 },
    first: { bsonType: "string", maxLength: 500 },
    last: { bsonType: "string", maxLength: 500 },
    phone: { bsonType: "string", maxLength: 32 },
    dob: { bsonType: "string", maxLength: 32 },
    plan: { bsonType: "string", maxLength: 40 },
    acct: { enum: ["active", "suspended", "blocked"] },
    memberSince: stringField,
    lastActive: stringField,
    subState: { bsonType: "string", maxLength: 40 },
    paidThrough: { bsonType: "string", maxLength: 40 },
    prevPlan: { bsonType: "string", maxLength: 40 },
    billingLastGrantAt: stringField,
    contractWriteId: { bsonType: "string", maxLength: 80 },
    billingWriteId: stringField,
    adminPlanChangedBy: { bsonType: "string", maxLength: 80 },
    adminPlanChangedAt: stringField,
  },
};

const contractSchema: Document = {
  bsonType: "object",
  required: ["_id", "userId", "title", "templateId", "templateName", "createdAt", "pa", "pb", "date", "term", "amount", "city", "extra", "notes", "opts", "custom", "sections", "review", "fileStored"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 80 },
    userId: { bsonType: "string", maxLength: 80 },
    title: { bsonType: "string", maxLength: 500 },
    templateId: { bsonType: "string", maxLength: 80 },
    templateName: { bsonType: "string", maxLength: 500 },
    createdAt: stringField,
    pa: { bsonType: "string", maxLength: 500 },
    pb: { bsonType: "string", maxLength: 500 },
    date: { bsonType: "string", maxLength: 32 },
    term: { bsonType: "string", maxLength: 500 },
    amount: { bsonType: "string", maxLength: 500 },
    city: { bsonType: "string", maxLength: 500 },
    extra: { bsonType: "string", maxLength: 500 },
    notes: { bsonType: "string", maxLength: 4000 },
    opts: {
      bsonType: "object",
      required: ["conf", "term", "disp"],
      additionalProperties: false,
      properties: { conf: { bsonType: "bool" }, term: { bsonType: "bool" }, disp: { bsonType: "bool" } },
    },
    custom: { bsonType: "object", additionalProperties: { bsonType: "string" } },
    sections: { bsonType: "array", maxItems: LIMITS.contractSections, items: sectionSchema },
    review: {
      bsonType: "object",
      required: ["status", "requestedAt", "reviewedAt", "draft", "reviewed", "note"],
      additionalProperties: false,
      properties: {
        status: { enum: ["none", "pending", "reviewed"] },
        requestedAt: stringField,
        reviewedAt: stringField,
        draft: { bsonType: "array", maxItems: LIMITS.contractSections, items: sectionSchema },
        reviewed: { bsonType: "array", maxItems: LIMITS.contractSections, items: sectionSchema },
        note: { bsonType: "string", maxLength: 4000 },
        draftDocument: { bsonType: "string", maxLength: 60000 },
        publishedDocument: { bsonType: "string", maxLength: 60000 },
        publishedNote: { bsonType: "string", maxLength: 4000 },
        publishedTitle: { bsonType: "string", maxLength: 500 },
        publishedAt: stringField,
        sender: {
          bsonType: "object", required: ["first", "last", "email", "phone"], additionalProperties: false,
          properties: { first: stringField, last: stringField, email: stringField, phone: stringField },
        },
      },
    },
    fileStored: { bsonType: "bool" },
    fileKey: { bsonType: "string", maxLength: 180 },
    reviewRevision: { bsonType: "string", maxLength: LIMITS.id },
  },
};

const planSchema: Document = {
  bsonType: "object",
  required: ["_id", "name", "price", "period", "limit", "desc", "tag", "tagColor", "features", "builtin"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 40 },
    name: { bsonType: "string", maxLength: 500 },
    price: numberField,
    period: { bsonType: "string", maxLength: 40 },
    limit: { bsonType: "string", maxLength: 500 },
    desc: { bsonType: "string", maxLength: 4000 },
    tag: { bsonType: "string", maxLength: 80 },
    tagColor: { bsonType: "string", maxLength: 20 },
    features: { bsonType: "array", maxItems: 24, items: { bsonType: "string", maxLength: 500 } },
    builtin: { bsonType: "bool" },
  },
};

const promoSchema: Document = {
  bsonType: "object",
  required: ["_id", "type", "value", "desc", "active", "uses", "startsAt", "expiresAt", "scope", "scopePlans", "maxUses"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 40 },
    type: { enum: ["percent", "flat"] },
    value: numberField,
    desc: { bsonType: "string", maxLength: 4000 },
    active: { bsonType: "bool" },
    uses: numberField,
    startsAt: { bsonType: "string", maxLength: 32 },
    expiresAt: { bsonType: "string", maxLength: 32 },
    scope: { bsonType: "string", maxLength: 20 },
    scopePlans: { bsonType: "array", maxItems: 20, items: { bsonType: "string", maxLength: 80 } },
    maxUses: numberField,
    billingWriteId: stringField,
  },
};

const templateSchema: Document = {
  bsonType: "object",
  required: ["_id", "userId", "name", "intro", "clauses", "createdAt"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 80 },
    userId: { bsonType: "string", maxLength: 80 },
    name: { bsonType: "string", maxLength: 500 },
    intro: { bsonType: "string", maxLength: 4000 },
    clauses: { bsonType: "array", maxItems: 80, items: { bsonType: "string", maxLength: 4000 } },
    fields: {
      bsonType: "array",
      maxItems: LIMITS.custom,
      items: {
        bsonType: "object",
        required: ["id", "text", "para", "start", "end", "question", "type"],
        additionalProperties: false,
        properties: {
          id: { bsonType: "string", maxLength: LIMITS.id },
          text: { bsonType: "string", maxLength: LIMITS.name },
          question: { bsonType: "string", maxLength: LIMITS.name },
          placeholder: { bsonType: "string", maxLength: LIMITS.name },
          para: { bsonType: "int", minimum: 0, maximum: LIMITS.sections },
          start: { bsonType: "int", minimum: 0, maximum: LIMITS.notes },
          end: { bsonType: "int", minimum: 1, maximum: LIMITS.notes },
          type: { enum: Object.keys(CLAUSE_FIELD_TYPES) },
          required: { bsonType: "bool" },
          options: { bsonType: "array", maxItems: 20, items: { bsonType: "string", maxLength: LIMITS.name } },
        },
      },
    },
    settings: {
      bsonType: "object",
      required: ["cat", "pa", "pb", "amt", "extra"],
      additionalProperties: false,
      properties: Object.fromEntries(
        ["cat", "pa", "pb", "amt", "extra"].map((key) => [key, { bsonType: "string", maxLength: LIMITS.name }]),
      ),
    },
    createdAt: stringField,
  },
};

const checkoutSchema: Document = {
  bsonType: "object",
  required: ["_id", "userId", "provider", "cycle", "currency", "amountMinor", "createdAt", "status"],
  additionalProperties: false,
  properties: {
    _id: stringField,
    userId: stringField,
    provider: { enum: [...BILLING_PROVIDERS] },
    cycle: { enum: ["monthly", "annual"] },
    currency: { enum: ["INR", "USD"] },
    amountMinor: { bsonType: ["int", "long"], minimum: 1 },
    createdAt: stringField,
    status: { enum: ["starting", "pending", "paid", "closed"] },
    reference: stringField,
    url: stringField,
    promoCode: { bsonType: "string", maxLength: 40 },
    reviewAfter: stringField,
    captureUntil: stringField,
    captureAttempted: { bsonType: "bool" },
    receipt: stringField,
    paidAt: stringField,
    paidThrough: stringField,
    grantAt: stringField,
    reversedAt: stringField,
    reversalReason: { enum: ["refund", "dispute", "reversal"] },
    subscriptionId: stringField,
  },
};

const subscriptionSchema: Document = {
  bsonType: "object",
  required: ["_id", "userId", "provider", "cycle", "currency", "amountMinor", "planId", "createdAt", "status", "current"],
  additionalProperties: false,
  properties: {
    _id: stringField,
    userId: stringField,
    provider: { enum: [...BILLING_PROVIDERS] },
    cycle: { enum: ["monthly", "annual"] },
    currency: { enum: ["INR", "USD"] },
    amountMinor: { bsonType: ["int", "long"], minimum: 1 },
    planId: stringField,
    createdAt: stringField,
    current: { bsonType: "bool" },
    status: { enum: [...SUBSCRIPTION_STATES] },
    lease: stringField,
    leaseUntil: stringField,
    reference: stringField,
    url: stringField,
    subscription: stringField,
    paidThrough: stringField,
  },
};

const paymentStateSchema: Document = {
  bsonType: "object",
  required: ["_id", "revision"],
  additionalProperties: false,
  properties: {
    _id: stringField,
    revision: { bsonType: ["int", "long"], minimum: 1 },
    reversal: {
      bsonType: "object",
      required: ["reason", "amountMinor", "currency", "at"],
      additionalProperties: false,
      properties: {
        reason: { enum: ["refund", "dispute", "reversal"] },
        amountMinor: { bsonType: ["int", "long"], minimum: 1 },
        currency: { enum: ["INR", "USD"] },
        at: stringField,
      },
    },
  },
};

const productReleaseSchema: Document = {
  bsonType: "object",
  required: ["_id", "sourceDigest", "packVersion", "status", "signedOffBy", "sourceFiles", "catalog", "plans", "promos", "slaRulePack", "slaDraftTemplate"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 96 },
    sourceDigest: { bsonType: "string", pattern: "^[a-f0-9]{64}$" },
    packVersion: { bsonType: "string", maxLength: 40 },
    status: { enum: ["draft", "signed_off"] },
    signedOffBy: { bsonType: ["string", "null"], maxLength: 160 },
    sourceFiles: { bsonType: "object", additionalProperties: { bsonType: "string", pattern: "^[a-f0-9]{64}$" } },
    catalog: { bsonType: "array", minItems: 1, maxItems: 1, items: { bsonType: "object" } },
    plans: { bsonType: "array", minItems: 3, maxItems: 20, items: { bsonType: "object" } },
    promos: { bsonType: "array", maxItems: 200, items: { bsonType: "object" } },
    slaRulePack: { bsonType: "object" },
    slaDraftTemplate: { bsonType: "string", minLength: 100, maxLength: 100000 },
  },
};

const productSettingsSchema: Document = {
  bsonType: "object",
  required: ["_id", "releaseId", "sourceDigest"],
  additionalProperties: false,
  properties: {
    _id: { enum: ["active-product-release"] },
    releaseId: { bsonType: "string", maxLength: 96 },
    sourceDigest: { bsonType: "string", pattern: "^[a-f0-9]{64}$" },
  },
};

const staffAccessSchema: Document = {
  bsonType: "object",
  required: ["_id", "admins", "lawyers", "revision", "updatedAt", "updatedBy"],
  additionalProperties: false,
  properties: {
    _id: { enum: ["staff-access"] },
    admins: { bsonType: "array", maxItems: 100, uniqueItems: true, items: { bsonType: "string", maxLength: 254, pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$" } },
    lawyers: { bsonType: "array", maxItems: 100, uniqueItems: true, items: { bsonType: "string", maxLength: 254, pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$" } },
    revision: { bsonType: "string", pattern: "^[0-9a-fA-F-]{36}$" },
    updatedAt: { bsonType: "string", maxLength: 40 },
    updatedBy: { bsonType: "string", maxLength: 80 },
  },
};

async function ensureCollection(db: Db, name: string, schema: Document): Promise<void> {
  try {
    await db.createCollection(name, {
      validator: { $jsonSchema: schema },
      validationLevel: "strict",
      validationAction: "error",
    });
  } catch (error) {
    if (mongoCode(error) !== 48) throw error;
    await db.command({
      collMod: name,
      validator: { $jsonSchema: schema },
      validationLevel: "strict",
      validationAction: "error",
    });
  }
}

async function applySchema(db: Db): Promise<void> {
  await ensureCollection(db, "profiles", profileSchema);
  await ensureCollection(db, "accountDeletions", {
    bsonType: "object", required: ["_id", "queued", "requestedAt"], additionalProperties: false,
    properties: { _id: { bsonType: "string", maxLength: 80 }, queued: { bsonType: "bool" }, requestedAt: { bsonType: "date" } },
  });
  await rows(db, "accountDeletions").createIndex({ queued: 1, requestedAt: 1 }, { name: "account_deletion_queue" });
  await ensureCollection(db, "contracts", contractSchema);
  await ensureCollection(db, "plans", planSchema);
  await ensureCollection(db, "promos", promoSchema);
  await ensureCollection(db, "templates", templateSchema);
  await ensureCollection(db, "billingCheckouts", checkoutSchema);
  await ensureCollection(db, "billingSubscriptions", subscriptionSchema);
  await ensureCollection(db, "billingPaymentStates", paymentStateSchema);
  await ensureCollection(db, "productReleases", productReleaseSchema);
  await ensureCollection(db, "productSettings", productSettingsSchema);
  await ensureCollection(db, "staffAccess", staffAccessSchema);
  await rows(db, "profiles").createIndex({ email: 1 }, { name: "profiles_email" });
  await rows(db, "contracts").createIndex({ userId: 1, createdAt: -1 }, { name: "contracts_user_created" });
  await rows(db, "contracts").createIndex({ "review.requestedAt": -1 }, { name: "contracts_review_requested" });
  await rows(db, "templates").createIndex({ userId: 1 }, { name: "templates_user" });
  await rows(db, "billingCheckouts").createIndex({ provider: 1, receipt: 1 }, {
    name: "billing_receipt", unique: true, partialFilterExpression: { receipt: { $exists: true } },
  });
  await rows(db, "billingCheckouts").createIndex({ provider: 1, reference: 1 }, {
    name: "billing_reference", unique: true, partialFilterExpression: { reference: { $exists: true } },
  });
  await rows(db, "billingCheckouts").createIndex({ userId: 1, status: 1, createdAt: -1, _id: -1 }, { name: "billing_history" });
  await rows(db, "billingCheckouts").createIndex({ userId: 1, subscriptionId: 1, paidThrough: -1 }, { name: "billing_subscription_receipts" });
  await rows(db, "billingSubscriptions").createIndex({ userId: 1, current: 1 }, {
    name: "billing_current_subscription", unique: true, partialFilterExpression: { current: true },
  });
  await rows(db, "billingSubscriptions").createIndex({ provider: 1, subscription: 1 }, {
    name: "billing_provider_subscription", unique: true, partialFilterExpression: { subscription: { $exists: true } },
  });
  await rows(db, "billingCheckouts").createIndex({ userId: 1, status: 1, grantAt: 1, paidThrough: 1 }, { name: "billing_grants" });
  await rows(db, "billingCheckouts").createIndex({ promoCode: 1, status: 1 }, { name: "billing_promo_reservations" });
  await rows(db, "billingCheckouts").createIndex({ reviewAfter: 1 }, { name: "billing_checkout_review" });
}

async function ensureSchema(db: Db): Promise<void> {
  if (!ready) {
    ready = applySchema(db).catch((error: unknown) => {
      ready = undefined;
      throw error;
    });
  }
  await ready;
}

let storeRefusedUntil = 0;

export async function withDb<T>(work: (db: Db) => Promise<T>): Promise<T | StoreDown> {
  if (building()) return { ok: false, error: "store_unavailable" };
  const target = mongoTarget(process.env);
  if (!target.uri || !target.database) return { ok: false, error: "store_unavailable" };
  if (process.env.NODE_ENV !== "production" && Date.now() < storeRefusedUntil) {
    return { ok: false, error: "store_unavailable" };
  }
  try {
    const db = await getMongoDb();
    if (!db) return { ok: false, error: "store_unavailable" };
    await ensureSchema(db);
    storeRefusedUntil = 0;
    return await work(db);
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    if (process.env.NODE_ENV !== "production") {
      storeRefusedUntil = Date.now() + 15_000;
      console.error(`store_unavailable ${name}`);
    }
    Sentry.captureException(new Error("store_unavailable"));
    return { ok: false, error: "store_unavailable" };
  }
}

export type StaffAccess = StaffAccessLists & {
  revision: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

function emptyStaffAccess(): StaffAccess {
  return { admins: [], lawyers: [], revision: "", updatedAt: null, updatedBy: null };
}

function staffAccessFromDocument(value: unknown): StaffAccess | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const validated = readStaffAccessUpdate({ admins: row.admins, lawyers: row.lawyers, revision: row.revision });
  if (!validated || typeof row.updatedAt !== "string" || typeof row.updatedBy !== "string") return null;
  return { ...validated, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
}

export async function loadStaffAccess(): Promise<{ ok: true; access: StaffAccess } | StoreDown> {
  return withDb(async (db) => {
    const collection = rows(db, "staffAccess");
    let doc = await collection.findOne({ _id: "staff-access" });
    if (!doc) {
      const admins = bootstrapStaffEmailList(process.env.ADMIN_EMAILS);
      const lawyers = bootstrapStaffEmailList(process.env.LAWYER_EMAILS);
      if (admins.length) {
        const now = new Date().toISOString();
        await collection.updateOne({ _id: "staff-access" }, { $setOnInsert: {
          admins, lawyers, revision: crypto.randomUUID(), updatedAt: now, updatedBy: "environment-bootstrap",
        } }, { upsert: true });
        doc = await collection.findOne({ _id: "staff-access" });
      }
    }
    if (!doc) return { ok: true as const, access: emptyStaffAccess() };
    const access = staffAccessFromDocument(doc);
    return access ? { ok: true as const, access } : { ok: false as const, error: "store_unavailable" as const };
  });
}

export async function saveStaffAccess(
  update: StaffAccessUpdate,
  actorEmail: string | null | undefined,
  actorId: string,
): Promise<{ ok: true; access: StaffAccess } | StoreDown | { ok: false; error: "access_conflict" | "forbidden" | "last_admin" | "cannot_remove_self" | "invalid_document" }> {
  return withDb(async (db) => {
    const collection = rows(db, "staffAccess");
    const currentDocument = await collection.findOne({ _id: "staff-access" });
    const current = staffAccessFromDocument(currentDocument);
    if (!current) return { ok: false as const, error: "store_unavailable" as const };
    const denied = staffAccessUpdateError(actorEmail, current, update);
    if (denied) return { ok: false as const, error: denied };
    if (current.revision !== update.revision) return { ok: false as const, error: "access_conflict" as const };
    const revision = crypto.randomUUID();
    try {
      const saved = await collection.findOneAndUpdate(
        { _id: "staff-access", revision: update.revision },
        { $set: { admins: update.admins, lawyers: update.lawyers, revision, updatedAt: new Date().toISOString(), updatedBy: actorId } },
        { returnDocument: "after" },
      );
      if (!saved) return { ok: false as const, error: "access_conflict" as const };
      const access = staffAccessFromDocument(saved);
      return access ? { ok: true as const, access } : { ok: false as const, error: "invalid_document" as const };
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
  });
}

export type ActiveProductReleaseResult =
  | { ok: true; release: ProductRelease }
  | { ok: false; error: "store_unavailable" | "product_content_unavailable" };

async function readActiveProductRelease(db: Db, session?: ClientSession): Promise<ProductRelease | null> {
  const options = session ? { session } : {};
  const rawPointer = await rows(db, "productSettings").findOne({ _id: "active-product-release" }, options);
  const pointer = readActiveProductReleasePointer(rawPointer);
  if (!pointer) return null;
  const rawRelease = await rows(db, "productReleases").findOne({ _id: pointer.releaseId }, options);
  const release = parseProductRelease(rawRelease);
  if (!release || release.sourceDigest !== pointer.sourceDigest) return null;
  return release;
}

async function activeProductRelease(db: Db, session?: ClientSession): Promise<ProductRelease | null> {
  const release = await readActiveProductRelease(db, session);
  return release ?? (process.env.NODE_ENV === "production" ? null : developmentProductRelease());
}

/** Production UI and risk decisions are served from the active, digest-checked MongoDB release. */
export async function loadActiveProductRelease(): Promise<ActiveProductReleaseResult> {
  if (building()) return { ok: true, release: developmentProductRelease() };
  const result = await withDb(async (db) => {
    const release = await activeProductRelease(db);
    return release ? { ok: true as const, release } : { ok: false as const, error: "product_content_unavailable" as const };
  });
  if (result.ok) return result;
  if (result.error === "store_unavailable" && !storeConfigured() && process.env.NODE_ENV !== "production") {
    return { ok: true, release: developmentProductRelease() };
  }
  return result;
}

function mergedPlansForRelease(stored: readonly Plan[], release: ProductRelease): Plan[] {
  return mergePlans(stored, release.plans);
}

function mergedPromosForRelease(stored: readonly Promo[], release: ProductRelease): Promo[] {
  return mergePromos(stored, release.promos);
}

async function developmentBillingCatalog() {
  const release = developmentProductRelease();
  return { ok: true as const, stored: false, release, catalog: release.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
    plans: mergedPlansForRelease([], release), promos: mergedPromosForRelease([], release) };
}

function viewerFromProfile(user: { id: string; email: string }, doc: Record<string, unknown>, contracts: number, now: Date): Viewer {
  const first = asString(doc.first);
  const last = asString(doc.last);
  const dob = asString(doc.dob);
  const lastActive = asString(doc.lastActive);
  return {
    ...sessionViewer(user),
    first,
    last,
    phone: asString(doc.phone),
    dob,
    plan: profilePlan(doc, now.getTime()),
    acct: asAcct(doc.acct),
    memberSince: asString(doc.memberSince),
    contracts,
    profileComplete: Boolean(first.trim() && last.trim() && dob.trim()),
    subState: asString(doc.subState),
    paidThrough: asString(doc.paidThrough),
    prevPlan: asString(doc.prevPlan),
    lastActive,
    status: activityStatus(lastActive, now),
  };
}

type BillingDraft = {
  _id: string;
  userId: string;
  provider: BillingProvider;
  cycle: CheckoutCycle;
  currency: BillingCurrency;
  amountMinor: number;
};

export type BillingOrder = BillingDraft & {
  subscriptionId?: string;
  createdAt: string;
  status: "starting" | "pending" | "paid" | "closed";
  reference?: string;
  url?: string;
  promoCode?: string;
  reviewAfter?: string;
  captureUntil?: string;
  captureAttempted?: boolean;
  paidThrough?: string;
  receipt?: string;
  paidAt?: string;
  grantAt?: string;
  reversedAt?: string;
  reversalReason?: ReversalReason;
};

function publicReceipt(order: BillingOrder): PaymentReceipt {
  const { _id, provider, cycle, currency, amountMinor, createdAt, paidAt, reversedAt, reversalReason } = order;
  return {
    id: _id, provider, cycle, currency, amountMinor, createdAt, paidAt: paidAt ?? null,
    ...(reversedAt && reversalReason ? { reversal: { at: reversedAt, reason: reversalReason } } : {}),
  };
}

export function listPaymentReceipts(userId: string, before: string | null) {
  return withDb(async (db) => {
    const pageSize = 20;
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const owner = { userId, status: "paid" as const };
    const cursor = before ? await orders.findOne({ ...owner, _id: before }) : null;
    if (before && !cursor) return { ok: true as const, receipts: [], next: null };
    const range = cursor ? { $or: [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
    ] } : {};
    const page = await orders.find({ ...owner, ...range }).sort({ createdAt: -1, _id: -1 }).limit(pageSize + 1).toArray();
    const visible = page.slice(0, pageSize);
    return {
      ok: true as const, receipts: visible.map(publicReceipt),
      next: page.length > pageSize ? visible[pageSize - 1]._id : null,
    };
  });
}

export function readPaymentReceipt(userId: string, id: string) {
  return withDb(async (db) => {
    const order = await db.collection<BillingOrder>("billingCheckouts").findOne({ _id: id, userId, status: "paid" });
    return {
      ok: true as const,
      payment: order?.receipt ? { receipt: publicReceipt(order), reference: order.receipt } : null,
    };
  });
}

const BILLING_OPEN = ["starting", "pending"] as const;
const BILLING_TRANSACTION = {
  readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
} as const;

export function lockBillingProfile(db: Db, session: ClientSession, userId: string) {
  return rows(db, "profiles").findOneAndUpdate(
    { _id: userId }, { $set: { billingWriteId: crypto.randomUUID() } }, { session, returnDocument: "after" },
  );
}

type BillingPaymentState = {
  _id: string;
  revision: number;
  reversal?: Omit<PaymentReversal, "provider" | "receipt"> & { at: string };
};

export async function lockBillingPayment(db: Db, session: ClientSession, provider: BillingProvider, receipt: string): Promise<BillingPaymentState> {
  const state = await db.collection<BillingPaymentState>("billingPaymentStates").findOneAndUpdate(
    { _id: `${provider}:${receipt}` }, { $inc: { revision: 1 } }, { session, upsert: true, returnDocument: "after" },
  );
  if (!state) throw new Error("store_unavailable");
  return state;
}

export function reverseBillingPayment(proof: PaymentReversal, now: Date) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const { provider, receipt, currency, amountMinor, reason } = proof;
    const state = await lockBillingPayment(db, session, provider, receipt);
    const order = await orders.findOne({ provider, receipt, status: "paid" }, { session });
    if (order && (order.currency !== currency || order.amountMinor !== amountMinor)) {
      return { ok: true as const, reversed: false };
    }
    const previous = state.reversal;
    const known = previous?.currency === currency && previous.amountMinor === amountMinor;
    const reversal = known ? previous : { currency, amountMinor, reason, at: now.toISOString() };
    if (!known) await db.collection<BillingPaymentState>("billingPaymentStates").updateOne(
      { _id: state._id }, { $set: { reversal } }, { session },
    );
    if (!order || order.reversedAt) return { ok: true as const, reversed: Boolean(order?.reversedAt) };

    await orders.updateOne({ _id: order._id }, { $set: { reversedAt: reversal.at, reversalReason: reversal.reason } }, { session });
    if (order.subscriptionId) {
      await recomputeRecurringAccess(db, session, order.userId, now, order.subscriptionId);
      return { ok: true as const, reversed: true };
    }
    const profile = await lockBillingProfile(db, session, order.userId);
    if (profile?.subState === SANDBOX_TERM) {
      const retained = orders.find({
        userId: order.userId, status: "paid",
        subscriptionId: { $exists: false }, reversedAt: { $exists: false }, paidThrough: { $exists: true },
      }, { session }).sort({ grantAt: 1, paidThrough: 1, _id: 1 });
      let access = { plan: "free", paidThrough: "" };
      for await (const grant of retained) access = applyPrepaidGrant(access, grant);
      await rows(db, "profiles").updateOne({ _id: order.userId }, { $set: prepaidAccessAt(access, now) }, { session });
    }
    return { ok: true as const, reversed: true };
  }, BILLING_TRANSACTION)));
}

function promoDocument(promo: Promo) {
  const { code, ...definition } = promo;
  return { _id: code, ...definition };
}

function countPromoReservations(db: Db, session: ClientSession, promoCode: string) {
  return db.collection<BillingOrder>("billingCheckouts").countDocuments({ promoCode, status: { $in: BILLING_OPEN } }, { session });
}

export function prepareBillingOrder(
  draft: Omit<BillingDraft, "amountMinor"> & { promoCode: string; expectedAmountMinor?: number }, now: Date,
) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const { promoCode, expectedAmountMinor, ...identity } = draft;
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const profile = await lockBillingProfile(db, session, draft.userId);
    if (!profile || ![profile.first, profile.last, profile.dob].every((part) => asString(part).trim())) {
      return { ok: false as const, error: "profile_required" as const };
    }
    if (asAcct(profile.acct) !== "active") return { ok: false as const, error: "account_inactive" as const };
    const existing = await orders.findOne({ _id: draft._id, userId: draft.userId }, { session });
    if (existing) return { ok: true as const, order: existing };
    if (profilePlan(profile, now.getTime()) !== "free" && profile.subState !== SANDBOX_TERM) {
      return { ok: false as const, error: "forbidden" as const };
    }
    if (await rows(db, "billingSubscriptions").findOne({ userId: draft.userId, current: true }, { session })) {
      return { ok: false as const, error: "subscription_active" as const };
    }
    const firstPurchase = promoCode === FIRST_PURCHASE_PROMO;
    const open = { userId: draft.userId, status: { $in: BILLING_OPEN } };
    if (await orders.findOne(firstPurchase ? open : { ...open, promoCode: FIRST_PURCHASE_PROMO }, { session })) {
      return { ok: false as const, error: "first_purchase_pending" as const };
    }
    if (firstPurchase && await orders.findOne({ userId: draft.userId, status: "paid" }, { session })) {
      return { ok: false as const, error: "first_purchase_used" as const };
    }

    const release = await activeProductRelease(db, session);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    const basePlans = mergedPlansForRelease(await storedPlans(db, session), release);
    const plan = planByKey(basePlans, checkoutPlanKey(draft.cycle));
    if (!plan || !Number.isSafeInteger(plan.price * 100) || plan.price <= 0) {
      return { ok: false as const, error: "store_unavailable" as const };
    }
    let amountMinor = checkoutPrice(draft.cycle, Math.round(plan.price * 100));
    if (promoCode) {
      const fallback = release.promos.find((promo) => promo.code === promoCode);
      const promos = rows(db, "promos");
      const stored = await promos.findOneAndUpdate(
        { _id: promoCode },
        {
          $set: { billingWriteId: crypto.randomUUID() },
          ...(fallback ? { $setOnInsert: promoDocument(fallback) } : {}),
        },
        { session, returnDocument: "after", upsert: Boolean(fallback) },
      );
      const promo = stored && asPromo(stored);
      const reserved = promo?.maxUses ? await countPromoReservations(db, session, promoCode) : 0;
      const discounted = prepaidPromoPrice(draft.cycle, draft.currency, promo, serverToday(now), reserved, amountMinor);
      if (!discounted.ok) return { ok: false as const, error: "invalid_promo" as const, message: discounted.reason };
      amountMinor = discounted.amountMinor;
    }
    if ((promoCode || expectedAmountMinor !== undefined) && expectedAmountMinor !== amountMinor) {
      return { ok: false as const, error: "price_changed" as const };
    }
    const order: BillingOrder = {
      ...identity, amountMinor, status: "starting", createdAt: now.toISOString(),
      reviewAfter: new Date(now.getTime() + 10 * 60_000).toISOString(),
      ...(promoCode ? { promoCode } : {}),
    };
    await orders.insertOne(order, { session });
    return { ok: true as const, order };
  }, BILLING_TRANSACTION)));
}

export function readBillingOrder(userId: string, id: string) {
  return withDb(async (db) => {
    const order = await db.collection<BillingOrder>("billingCheckouts").findOne({ _id: id, userId });
    return { ok: true as const, order };
  });
}

export function readBillingOrderByReference(provider: BillingProvider, reference: string) {
  return withDb(async (db) => {
    const order = await db.collection<BillingOrder>("billingCheckouts").findOne({ provider, reference });
    return { ok: true as const, order };
  });
}

export function storeBillingRedirect(draft: BillingOrder, redirect: BillingRedirect, now: Date) {
  return withDb(async (db) => {
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const { _id, userId, provider } = draft;
    const reviewMinutes = provider === "stripe" ? 24 * 60 : provider === "razorpay" ? 35 : 60;
    const reviewAfter = new Date(now.getTime() + reviewMinutes * 60_000).toISOString();
    const captureUntil = provider === "paypal" ? { captureUntil: reviewAfter } : {};
    const order = await orders.findOneAndUpdate(
      { _id, userId, status: "starting" },
      { $set: { ...redirect, status: "pending", reviewAfter, ...captureUntil } },
      { returnDocument: "after" },
    );
    return { ok: true as const, order: order ?? await orders.findOne({ _id, userId }) };
  });
}

export function closeBillingOrder(userId: string, id: string, reference: string) {
  return withDb(async (db) => {
    const result = await db.collection<BillingOrder>("billingCheckouts").updateOne(
      { _id: id, userId, reference, status: "pending" }, { $set: { status: "closed" } },
    );
    return { ok: true as const, closed: result.matchedCount === 1 };
  });
}

export function markPayPalCaptureAttempt(order: BillingOrder, now: Date) {
  return withDb(async (db) => {
    const result = await db.collection<BillingOrder>("billingCheckouts").updateOne(
      {
        _id: order._id, userId: order.userId, provider: "paypal", reference: order.reference, status: "pending",
        $or: [{ captureUntil: { $gt: now.toISOString() } }, { captureUntil: { $exists: false } }],
      },
      { $set: { captureAttempted: true } },
    );
    return { ok: true as const, allowed: result.matchedCount === 1 };
  });
}

export function closeUnstartedBillingOrder(order: BillingOrder, now: Date) {
  return withDb(async (db) => {
    const current = now.toISOString();
    const result = await db.collection<BillingOrder>("billingCheckouts").updateOne(
      {
        _id: order._id, userId: order.userId, provider: order.provider,
        $or: [
          { status: "starting", reviewAfter: { $lte: current } },
          { status: "pending", provider: "paypal", captureUntil: { $lte: current }, captureAttempted: { $ne: true } },
        ],
      },
      { $set: { status: "closed" } },
    );
    return { ok: true as const, closed: result.matchedCount === 1 };
  });
}

export function readDuePrepaidOrders(
  providers: readonly BillingProvider[], now: Date, selection?: { userId?: string; promoCode?: string },
) {
  return withDb(async (db) => {
    const scopes = [
      ...(selection?.userId ? [{ userId: selection.userId }] : []),
      ...(selection?.promoCode ? [{ promoCode: selection.promoCode }] : []),
    ];
    const query = {
      provider: { $in: providers }, status: { $in: BILLING_OPEN }, reviewAfter: { $lte: now.toISOString() },
      ...(scopes.length ? { $or: scopes } : {}),
    };
    const due = await db.collection<BillingOrder>("billingCheckouts").find(query).sort({ reviewAfter: 1 }).limit(8).toArray();
    return { ok: true as const, due };
  });
}

export function claimPrepaidOrderReview(order: BillingOrder, now: Date) {
  return withDb(async (db) => {
    const result = await db.collection<BillingOrder>("billingCheckouts").updateOne(
      { _id: order._id, status: order.status, reviewAfter: order.reviewAfter },
      { $set: { reviewAfter: new Date(now.getTime() + 15 * 60_000).toISOString() } },
    );
    return { ok: true as const, claimed: result.matchedCount === 1 };
  });
}

async function redeemBillingPromo(db: Db, session: ClientSession, promoCode: string) {
  const result = await rows(db, "promos").updateOne({ _id: promoCode }, { $inc: { uses: 1 } }, { session });
  if (!result.matchedCount) throw new Error("store_unavailable");
}

export function activateBillingOrder(order: BillingOrder, receipt: string, now: Date) {
  return withDb((db) => db.client.withSession((session) => session.withTransaction(async () => {
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const profiles = rows(db, "profiles");
    const identity = { _id: order._id, userId: order.userId, reference: order.reference };
    const current = await orders.findOne(identity, { session });
    if (current?.status === "paid" && current.receipt === receipt) {
      return { ok: true as const, paidThrough: current.paidThrough ?? "", reversed: Boolean(current.reversedAt) };
    }
    if (current?.status !== "pending") return { ok: false as const, error: "checkout_closed" as const };
    const state = await lockBillingPayment(db, session, current.provider, receipt);
    const profile = await lockBillingProfile(db, session, order.userId);
    if (!profile) return { ok: false as const, error: "profile_required" as const };
    const payment = { status: "paid" as const, receipt, paidAt: now.toISOString() };
    const reversal = state.reversal;
    if (reversal?.currency === current.currency && reversal.amountMinor === current.amountMinor) {
      await orders.updateOne(identity, { $set: { ...payment, reversedAt: reversal.at, reversalReason: reversal.reason } }, { session });
      if (current.promoCode) await redeemBillingPromo(db, session, current.promoCode);
      return { ok: true as const, paidThrough: "", reversed: true };
    }
    const grantAt = nextPrepaidGrantAt(asString(profile.billingLastGrantAt), now);
    const paidThrough = prepaidEnd(current.cycle, new Date(grantAt), profile.subState === SANDBOX_TERM ? asString(profile.paidThrough) : "");
    await orders.updateOne(identity, { $set: { ...payment, paidThrough, grantAt } }, { session });
    if (current.promoCode) await redeemBillingPromo(db, session, current.promoCode);
    await profiles.updateOne({ _id: order.userId }, { $set: {
      plan: checkoutPlanKey(current.cycle), subState: SANDBOX_TERM, paidThrough, billingLastGrantAt: grantAt,
    } }, { session });
    return { ok: true as const, paidThrough, reversed: false };
  }, BILLING_TRANSACTION)));
}

export function storeConfigured(): boolean {
  if (building()) return false;
  const target = mongoTarget(process.env);
  return Boolean(target.uri && target.database);
}

export async function readViewer(user: { id: string; email: string }, now: Date): Promise<
  { ok: true; viewer: Viewer; found: boolean } | StoreDown
> {
  return withDb(async (db) => {
    const profiles = rows(db, "profiles");
    const existing = await profiles.findOne({ _id: user.id });
    if (!existing) return { ok: true as const, viewer: sessionViewer(user), found: false };
    const stamp = now.toISOString();
    const updated = await profiles.findOneAndUpdate(
      { _id: user.id },
      { $set: { email: user.email, lastActive: stamp } },
      { returnDocument: "after" },
    );
    const doc = (updated ?? existing) as Record<string, unknown>;
    const contracts = await rows(db, "contracts").countDocuments({ userId: user.id });
    return { ok: true as const, viewer: viewerFromProfile(user, doc, contracts, now), found: true };
  });
}

export async function saveProfile(
  user: { id: string; email: string },
  profile: { first: string; last: string; phone: string; dob: string },
  now: Date,
): Promise<{ ok: true; viewer: Viewer } | StoreDown | { ok: false; error: "invalid_document" }> {
  return withDb(async (db) => {
    const stamp = now.toISOString();
    try {
      await rows(db, "profiles").updateOne(
        { _id: user.id },
        {
          $set: {
            email: user.email,
            first: profile.first,
            last: profile.last,
            phone: profile.phone,
            dob: profile.dob,
            lastActive: stamp,
          },
          $setOnInsert: {
            plan: "free",
            acct: "active",
            memberSince: stamp,
            subState: "",
            paidThrough: "",
            prevPlan: "",
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
    const contracts = await rows(db, "contracts").countDocuments({ userId: user.id });
    const doc = await rows(db, "profiles").findOne({ _id: user.id });
    const viewer = doc
      ? viewerFromProfile(user, doc as Record<string, unknown>, contracts, now)
      : sessionViewer(user);
    return { ok: true as const, viewer };
  });
}

export async function setAccount(
  userId: string,
  acct: AccountState,
): Promise<{ ok: true } | StoreDown | { ok: false; error: "not_found" | "invalid_document" }> {
  return withDb(async (db) => {
    try {
      const result = await rows(db, "profiles").updateOne({ _id: userId }, { $set: { acct } });
      if (result.matchedCount === 0) return { ok: false as const, error: "not_found" as const };
      return { ok: true as const };
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
  });
}

export function setAccountPlan(userId: string, planKey: string, adminId: string, now: Date): Promise<
  { ok: true; plan: string } | StoreDown | { ok: false; error: "not_found" | "open_billing" | "invalid_document" }
> {
  return withDb(async (db) => {
    try {
      return await db.client.withSession((session) => session.withTransaction(async () => {
        const profile = await lockBillingProfile(db, session, userId);
        if (!profile || await rows(db, "accountDeletions").findOne({ _id: userId }, { session })) {
          return { ok: false as const, error: "not_found" as const };
        }
        const release = await activeProductRelease(db, session);
        if (!release || !planByKey(mergedPlansForRelease(await storedPlans(db, session), release), planKey)) {
          return { ok: false as const, error: "not_found" as const };
        }
        if (profilePlan(profile, now.getTime()) === planKey) return { ok: true as const, plan: planKey };
        const paidThrough = Date.parse(asString(profile.paidThrough));
        if (paidThrough > now.getTime()
          || await rows(db, "billingSubscriptions").findOne({ userId, $or: [
            { current: true }, { paidThrough: { $gt: now.toISOString() } },
          ] }, { session })
          || await rows(db, "billingCheckouts").findOne({ userId, status: { $in: BILLING_OPEN } }, { session })) {
          return { ok: false as const, error: "open_billing" as const };
        }
        await rows(db, "profiles").updateOne({ _id: userId }, { $set: {
          plan: planKey, subState: planKey === "free" ? "" : ADMIN_GRANT, paidThrough: "", prevPlan: "",
          adminPlanChangedBy: adminId, adminPlanChangedAt: now.toISOString(),
        } }, { session });
        return { ok: true as const, plan: planKey };
      }, BILLING_TRANSACTION));
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false, error: "invalid_document" };
      throw error;
    }
  });
}

async function storedPlans(db: Db, session?: ClientSession): Promise<Plan[]> {
  const docs = await rows(db, "plans").find({}, session ? { session } : {}).limit(200).toArray();
  const plans: Plan[] = [];
  for (const doc of docs) {
    const plan = asPlan(doc as Record<string, unknown>);
    if (plan) plans.push(plan);
  }
  return plans;
}

async function storedPromos(db: Db): Promise<Promo[]> {
  const docs = await rows(db, "promos").find({}).limit(200).toArray();
  const promos: Promo[] = [];
  for (const doc of docs) {
    const promo = asPromo(doc as Record<string, unknown>);
    if (promo) promos.push(promo);
  }
  return promos;
}

export async function loadBillingCatalog(): Promise<
  | { ok: true; stored: boolean; reachable?: boolean; release: ProductRelease; catalog: ProductRelease["catalog"][number][]; plans: Plan[]; promos: Promo[] }
  | StoreDown
> {
  if (building()) return developmentBillingCatalog();
  const result = await withDb(async (db) => {
    const persistedRelease = await readActiveProductRelease(db);
    const release = persistedRelease ?? (process.env.NODE_ENV === "production" ? null : developmentProductRelease());
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    return {
      ok: true as const,
      stored: persistedRelease !== null,
      release,
      catalog: release.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
      plans: mergedPlansForRelease(await storedPlans(db), release),
      promos: mergedPromosForRelease(await storedPromos(db), release),
    };
  });
  if (result.ok) return result;
  if (!storeConfigured() && process.env.NODE_ENV !== "production") return developmentBillingCatalog();
  // A configured database that refuses the connection must not blank the local catalogue.
  // Saves stay unavailable; production never uses this seed.
  if (storeConfigured() && process.env.NODE_ENV !== "production") {
    const seed = await developmentBillingCatalog();
    return { ...seed, reachable: false };
  }
  return result;
}

export function loadBillingQuotePromo(code: string) {
  return loadBillingCatalog().then((catalog) => {
    if (!catalog.ok) return catalog;
    const promo = catalog.promos.find((item) => item.code === code);
    return { ok: true as const, stored: catalog.stored, plans: catalog.plans, promos: promo ? [promo] : [] };
  });
}

export type ContractDraft = {
  id: string;
  title: string;
  templateId: string;
  templateName: string;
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
  review: ReviewState;
  fileKey: string | null;
};

export async function insertContract(
  userId: string,
  draft: ContractDraft,
  plans: readonly Plan[],
): Promise<
  { ok: true; contract: PublicContract } | StoreDown | { ok: false; error: "profile_required" | "account_inactive" | "quota" | "invalid_document" }
> {
  return withDb(async (db) => {
    const createdAt = new Date().toISOString();
    const custom = mongoSafeCustom(draft.custom);
    const document = {
      _id: draft.id,
      userId,
      title: draft.title,
      templateId: draft.templateId,
      templateName: draft.templateName,
      createdAt,
      pa: draft.pa,
      pb: draft.pb,
      date: draft.date,
      term: draft.term,
      amount: draft.amount,
      city: draft.city,
      extra: draft.extra,
      notes: draft.notes,
      opts: draft.opts,
      custom,
      sections: draft.sections.map((section) => ({ h: section.h, p: section.p })),
      review: reviewForStore(draft.review),
      fileStored: draft.fileKey !== null,
      ...(draft.fileKey ? { fileKey: draft.fileKey } : {}),
    };
    try {
      return await db.client.withSession((session) => session.withTransaction(async () => {
        // Updating the same profile serializes this user's generation checks.
        const profile = await rows(db, "profiles").findOneAndUpdate(
          { _id: userId },
          { $set: { contractWriteId: draft.id } },
          { session, returnDocument: "after" },
        );
        if (!profile) return { ok: false as const, error: "profile_required" as const };
        const acct = asAcct(profile.acct);
        const complete = Boolean(asString(profile.first).trim() && asString(profile.last).trim() && asString(profile.dob).trim());
        const plan = planByKey(plans, profilePlan(profile, Date.now()));
        const used = await rows(db, "contracts").countDocuments({ userId }, { session });
        const gate = generationGate({ profileComplete: complete, acct, plan, used, storage: "memory" });
        if (gate === "profile_required" || gate === "account_inactive" || gate === "quota") {
          await session.abortTransaction();
          return { ok: false as const, error: gate };
        }
        await rows(db, "contracts").insertOne(document, { session });
        return { ok: true as const, contract: toContract(document) };
      }, {
        readPreference: "primary",
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      }));
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
  });
}

const advisorQueue = { "review.requestedAt": { $gt: "" }, "review.status": { $in: ["pending", "reviewed"] } };
type ContractScope = { userId: string } | { admin: true };

export async function listContracts(scope: ContractScope): Promise<
  { ok: true; contracts: PublicContract[]; truncated: boolean } | StoreDown
> {
  return withDb(async (db) => {
    const admin = "admin" in scope;
    const filter = admin ? advisorQueue : { userId: scope.userId };
    const order = admin ? "review.requestedAt" : "createdAt";
    const docs = await rows(db, "contracts").find(filter).sort({ [order]: -1 }).limit(LIST_CAP + 1).toArray();
    const truncated = docs.length > LIST_CAP;
    return {
      ok: true as const,
      truncated,
      contracts: docs.slice(0, LIST_CAP).map((doc) => toContract(doc as Record<string, unknown>, admin)),
    };
  });
}

export async function readContract(
  id: string,
  scope: ContractScope,
): Promise<{ ok: true; contract: PublicContract; userId: string; fileKey: string | null } | StoreDown | { ok: false; error: "not_found" }> {
  return withDb(async (db) => {
    const filter = "admin" in scope ? { _id: id, ...advisorQueue } : { _id: id, userId: scope.userId };
    const doc = await rows(db, "contracts").findOne(filter);
    if (!doc) return { ok: false as const, error: "not_found" as const };
    const row = doc as Record<string, unknown>;
    return { ok: true as const, contract: toContract(row, "admin" in scope), userId: asString(row.userId), fileKey: asString(row.fileKey) || null };
  });
}

export async function saveContractReview(
  id: string,
  scope: ContractScope,
  revision: string,
  state: ReviewState,
): Promise<{ ok: true; contract: PublicContract } | StoreDown | { ok: false; error: "review_conflict" | "invalid_document" }> {
  return withDb(async (db) => {
    const identity = "admin" in scope ? { _id: id, ...advisorQueue } : { _id: id, userId: scope.userId };
    const filter = { ...identity, reviewRevision: revision || { $exists: false } };
    try {
      const updated = await rows(db, "contracts").findOneAndUpdate(
        filter,
        { $set: { review: reviewForStore(state), reviewRevision: crypto.randomUUID() } },
        { returnDocument: "after" },
      );
      if (!updated) return { ok: false as const, error: "review_conflict" as const };
      return { ok: true as const, contract: toContract(updated as Record<string, unknown>, "admin" in scope) };
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
  });
}

export async function loadPlans(): Promise<{ ok: true; plans: Plan[] } | StoreDown> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    return release ? { ok: true as const, plans: mergedPlansForRelease(await storedPlans(db), release) }
      : { ok: false as const, error: "store_unavailable" as const };
  });
}

export async function savePlan(plan: Plan): Promise<{ ok: true; plans: Plan[] } | StoreDown | { ok: false; error: "invalid_document" }> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    try {
      await rows(db, "plans").replaceOne(
        { _id: plan.key },
        {
          _id: plan.key,
          name: plan.name,
          price: plan.price,
          period: plan.period,
          limit: plan.limit,
          desc: plan.desc,
          tag: plan.tag,
          tagColor: plan.tagColor,
          features: plan.features.slice(),
          builtin: false,
        },
        { upsert: true },
      );
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
    return { ok: true as const, plans: mergedPlansForRelease(await storedPlans(db), release) };
  });
}

export async function deletePlan(key: string): Promise<
  { ok: true; plans: Plan[] } | StoreDown | { ok: false; error: "not_found" }
> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    const result = await rows(db, "plans").deleteOne({ _id: key });
    if (result.deletedCount === 0) return { ok: false as const, error: "not_found" as const };
    return { ok: true as const, plans: mergedPlansForRelease(await storedPlans(db), release) };
  });
}

export async function loadPromos(): Promise<{ ok: true; promos: Promo[] } | StoreDown> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    return release ? { ok: true as const, promos: mergedPromosForRelease(await storedPromos(db), release) }
      : { ok: false as const, error: "store_unavailable" as const };
  });
}

export async function savePromo(promo: Promo): Promise<
  { ok: true; promos: Promo[] } | StoreDown | { ok: false; error: "invalid_document" | "promo_cap_conflict" }
> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    try {
      const saved = await db.client.withSession((session) => session.withTransaction(async () => {
        const promos = rows(db, "promos");
        const current = await promos.findOne({ _id: promo.code }, { session });
        const { _id, uses, ...definition } = promoDocument(promo);
        if (promo.maxUses > 0) {
          const used = current ? asPromo(current)?.uses ?? 0 : uses;
          const reserved = await countPromoReservations(db, session, _id);
          if (used + reserved > promo.maxUses) return false;
        }
        await promos.updateOne({ _id }, { $set: definition, $setOnInsert: { uses } }, { session, upsert: true });
        return true;
      }, BILLING_TRANSACTION));
      if (!saved) return { ok: false as const, error: "promo_cap_conflict" as const };
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
    return { ok: true as const, promos: mergedPromosForRelease(await storedPromos(db), release) };
  });
}

export async function deletePromo(code: string): Promise<
  { ok: true; promos: Promo[] } | StoreDown | { ok: false; error: "not_found" | "promo_in_use" }
> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    const result = await db.client.withSession((session) => session.withTransaction(async () => {
      const promos = rows(db, "promos");
      const current = await promos.findOne({ _id: code }, { session });
      if (!current) return "not_found" as const;
      if ((asPromo(current)?.uses ?? 0) > 0 || await countPromoReservations(db, session, code)) return "promo_in_use" as const;
      await promos.deleteOne({ _id: code }, { session });
      return null;
    }, BILLING_TRANSACTION));
    if (result) return { ok: false as const, error: result };
    return { ok: true as const, promos: mergedPromosForRelease(await storedPromos(db), release) };
  });
}

export async function listTemplates(userId: string): Promise<
  { ok: true; templates: PublicTemplate[]; truncated: boolean } | StoreDown
> {
  return withDb(async (db) => {
    const docs = await rows(db, "templates").find({ userId }).sort({ createdAt: -1 }).limit(LIST_CAP + 1).toArray();
    const truncated = docs.length > LIST_CAP;
    const templates = docs.slice(0, LIST_CAP).map(templateFromRow);
    return { ok: true as const, templates, truncated };
  });
}

function templateFromRow(doc: Row): PublicTemplate {
  const clauses = Array.isArray(doc.clauses) ? doc.clauses.filter((item): item is string => typeof item === "string") : [];
  const content = readTemplateContent(
    { name: asString(doc.name), intro: asString(doc.intro), clauses },
    { fields: doc.fields, settings: doc.settings },
  );
  if (!content) throw new Error("invalid_template_fields");
  return { ...content, id: doc._id, createdAt: asString(doc.createdAt) };
}

export function readTemplate(userId: string, id: string) {
  return withDb(async (db) => {
    const doc = await rows(db, "templates").findOne({ _id: id, userId });
    return { ok: true as const, template: doc ? templateFromRow(doc) : null };
  });
}

export function deleteTemplate(userId: string, id: string) {
  return withDb(async (db) => {
    const result = await rows(db, "templates").deleteOne({ _id: id, userId });
    return { ok: true as const, deleted: result.deletedCount === 1 };
  });
}

export async function saveTemplate(
  userId: string,
  template: TemplateContent,
  now: Date,
): Promise<{ ok: true; template: PublicTemplate } | StoreDown | { ok: false; error: "invalid_document" }> {
  return withDb(async (db) => {
    const document = {
      _id: crypto.randomUUID(),
      userId,
      ...template,
      createdAt: now.toISOString(),
    };
    try {
      await rows(db, "templates").insertOne(document);
    } catch (error) {
      if (mongoCode(error) === 121) return { ok: false as const, error: "invalid_document" as const };
      throw error;
    }
    return {
      ok: true as const,
      template: templateFromRow(document),
    };
  });
}

export async function loadOverview(now: Date): Promise<
  | ({ ok: true } & AdminOverviewData)
  | StoreDown
> {
  return withDb(async (db) => {
    const release = await activeProductRelease(db);
    if (!release) return { ok: false as const, error: "store_unavailable" as const };
    const docs = await rows(db, "profiles").find({}).sort({ _id: 1 }).limit(PROFILE_CAP + 1).toArray();
    const truncated = docs.length > PROFILE_CAP;
    const profiles = docs.slice(0, PROFILE_CAP) as Record<string, unknown>[];
    const ids = profiles.map((doc) => asString(doc._id)).filter((id) => id.length > 0);
    const stats = ids.length > 0
      ? await rows(db, "contracts").aggregate<{
        users: { _id: string; count: number }[];
        templates: OverviewTemplate[];
        categories: OverviewTemplate[];
      }>([
        { $match: { userId: { $in: ids } } },
        {
          $facet: {
            users: [{ $group: { _id: "$userId", count: { $sum: 1 } } }],
            templates: [
              { $group: { _id: "$templateId", name: { $min: "$templateName" }, uses: { $sum: 1 } } },
              { $sort: { uses: -1, _id: 1 } },
              { $limit: 6 },
              { $project: { _id: 0, name: 1, uses: 1 } },
            ],
            categories: [
              { $group: { _id: { $switch: {
                branches: release.catalog.map((item) => ({ case: { $eq: ["$templateId", item.id] }, then: item.cat })),
                default: "Uploaded / custom",
              } }, uses: { $sum: 1 } } },
              { $sort: { uses: -1, _id: 1 } },
              { $project: { _id: 0, name: "$_id", uses: 1 } },
            ],
          },
        },
      ]).next()
      : null;
    const counts = new Map(stats?.users.map((row) => [row._id, row.count]));
    const users: OverviewUser[] = profiles.map((doc) => {
      const id = asString(doc._id);
      return {
        id,
        first: asString(doc.first),
        last: asString(doc.last),
        email: asString(doc.email),
        phone: asString(doc.phone),
        memberSince: asString(doc.memberSince),
        plan: profilePlan(doc, now.getTime()),
        contracts: counts.get(id) ?? 0,
        acct: asAcct(doc.acct),
        lastActive: asString(doc.lastActive),
        status: activityStatus(asString(doc.lastActive), now),
        subState: asString(doc.subState),
        subEnd: asString(doc.subEnd),
        paidThrough: asString(doc.paidThrough),
        prevPlan: asString(doc.prevPlan),
      };
    });
    const plans = mergedPlansForRelease(await storedPlans(db), release);
    const templates = stats?.templates ?? [];
    return { ok: true as const, truncated, users, templates, categories: stats?.categories ?? [],
      measuredAt: now.toISOString(), report: overviewReport(users, now, plans, templates[0]) };
  });
}
