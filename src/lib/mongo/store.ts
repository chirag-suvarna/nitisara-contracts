import "server-only";

import { createHash } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { type ClientSession, type Db, type Document } from "mongodb";

import { applyPrepaidGrant, nextPrepaidGrantAt, prepaidAccessAt } from "@/lib/billing/prepaid-access";
import { FIRST_PURCHASE_PROMO, prepaidPromoPrice } from "@/lib/billing/promo";
import type { PaymentReversal, ReversalReason } from "@/lib/billing/reversal";
import { activePlan, ADMIN_GRANT, checkoutPrice, prepaidEnd, SANDBOX_TERM, type PaymentReceipt } from "@/lib/billing/terms";
import { type BillingCurrency, type BillingProvider, type BillingRedirect } from "@/lib/billing/types";
import { mongoTarget } from "@/lib/config/server-props";
import { activityStatus } from "@/lib/contracts/access";
import { checkoutPlanKey, type CheckoutCycle } from "@/lib/contracts/checkout";
import { generationGate, serverToday } from "@/lib/contracts/flows";
import { mongoSafeCustom, readTemplateContent } from "@/lib/contracts/input";
import { type AdminOverviewData, type OverviewTemplate, type OverviewUser } from "@/lib/contracts/overview";
import { addOverviewUser, createOverviewAccumulator, finishOverviewAccumulator } from "@/lib/contracts/overview-stream";
import { mergePlans, planByKey } from "@/lib/contracts/plans";
import { mergePromos } from "@/lib/contracts/promos";
import { catalogFixtureSource, type CatalogFixtureSource } from "@/lib/contracts/catalog-fixtures";
import { parseProductRelease, readActiveProductReleasePointer, type ProductRelease } from "@/lib/contracts/product-release";
import { developmentProductRelease } from "@/lib/contracts/product-release-source";
import { sessionViewer, type ContractListItem, type PublicContract, type PublicTemplate, type Viewer } from "@/lib/contracts/records";
import { blankReview, ownerReview } from "@/lib/contracts/review";
import { bootstrapStaffEmailList, readStaffAccessUpdate, readStaffEmailList, staffAccessUpdateError, type StaffAccessLists, type StaffAccessUpdate } from "@/lib/contracts/staff-access";
import { type AccountState, type DocOptions, type Plan, type Promo, type ReviewState, type Section, type TemplateContent } from "@/lib/contracts/types";

import { getMongoDb } from "./client";
import { OVERVIEW_PROFILE_PROJECTION, overviewContractCountPipeline } from "./overview-projection";
import { CONTRACT_LIST_PROJECTION, contractListItemFromRow } from "./contract-list";
import { mongoSchemaVersionIsCurrent } from "./schema";
import { MONGO_API_QUERY_MAX_TIME_MS, MONGO_OVERVIEW_QUERY_MAX_TIME_MS } from "./options";
import { invalidatePublicProductContentCache } from "@/lib/upstash/app-cache";
import {
  claimProviderWebhookEvent as claimProviderWebhookEventIn,
  completeProviderWebhookEvent as completeProviderWebhookEventIn,
  failProviderWebhookEvent as failProviderWebhookEventIn,
} from "./webhook-events";
import {
  classifyContractTransactionFailure,
  claimContractOperation as claimContractOperationIn,
  readContractOperation as readContractOperationIn,
  recoverStaleContractOperations,
  releaseContractOperation as releaseContractOperationIn,
  transitionContractOperation as transitionContractOperationIn,
  CONTRACT_OPERATION_RETENTION_MS,
  type ContractOperation,
  type ContractOperationClaim,
  type ContractOperationState,
} from "./contract-operations";
import {
  advisorContractsScope,
  adminUsersScope,
  encodePageCursor,
  ownerContractsScope,
  ownerPaymentsScope,
  ownerTemplatesScope,
  pageInfo,
  type PageRequest,
} from "./pagination";
import { recomputeRecurringAccess } from "./subscription-store";

type Row = { _id: string } & Document;

function rows(db: Db, name: string) {
  return db.collection<Row>(name);
}

type StoreDown = { ok: false; error: "store_unavailable" };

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


let storeRefusedUntil = 0;
let schemaCheckTarget = "";
let schemaCheck: Promise<boolean> | null = null;

async function hasCurrentSchema(db: Db, targetKey: string): Promise<boolean> {
  if (schemaCheckTarget === targetKey && schemaCheck) return schemaCheck;
  schemaCheckTarget = targetKey;
  const check = db.collection<{ _id: number }>("schemaMigrations").findOne({}, { sort: { _id: -1 } })
    .then((row) => mongoSchemaVersionIsCurrent(row?._id));
  schemaCheck = check.catch((error: unknown) => {
    if (schemaCheck === check || schemaCheckTarget === targetKey) {
      schemaCheckTarget = "";
      schemaCheck = null;
    }
    throw error;
  });
  const current = await schemaCheck;
  if (!current && schemaCheckTarget === targetKey) {
    schemaCheckTarget = "";
    schemaCheck = null;
  }
  return current;
}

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
    const targetKey = createHash("sha256").update(target.uri).update("\0").update(target.database).digest("hex");
    if (!await hasCurrentSchema(db, targetKey)) return { ok: false, error: "store_unavailable" };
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

export async function readContractOperationForUser(userId: string, keyHash: string): Promise<ContractOperation | null | StoreDown> {
  return withDb((db) => readContractOperationIn(db, userId, keyHash));
}

export async function claimContractOperationForUser(
  userId: string,
  keyHash: string,
  requestDigest: string,
  now: Date,
): Promise<ContractOperationClaim | StoreDown> {
  return withDb((db) => claimContractOperationIn(db, userId, keyHash, requestDigest, now));
}

export async function transitionContractOperationForUser(input: {
  id: string;
  userId: string;
  leaseId: string;
  from: ContractOperationState;
  to: ContractOperationState;
  now: Date;
  fileKey?: string;
  clearFileKey?: boolean;
  error?: string;
}): Promise<{ ok: true; updated: boolean } | StoreDown> {
  return withDb(async (db) => ({ ok: true as const, updated: await transitionContractOperationIn(db, input) }));
}

export async function releaseContractOperationForUser(input: {
  id: string;
  userId: string;
  leaseId: string;
  state: ContractOperationState;
  error: string;
  now: Date;
}): Promise<{ ok: true; updated: boolean } | StoreDown> {
  return withDb(async (db) => ({ ok: true as const, updated: await releaseContractOperationIn(db, input) }));
}

export async function sweepContractOperations(now = new Date()): Promise<
  { ok: true; examined: number; committed: number; failed: number; reconciliationRequired: number } | StoreDown
> {
  return withDb(async (db) => ({ ok: true as const, ...await recoverStaleContractOperations(db, now) }));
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
  | { ok: true; release: ProductRelease; source: "database_release" | CatalogFixtureSource }
  | { ok: false; error: "store_unavailable" | "product_content_unavailable" };

function currentCatalogFixtureSource(): CatalogFixtureSource | null {
  return catalogFixtureSource(process.env, process.env.NEXT_PHASE);
}

async function readActiveProductRelease(db: Db, session?: ClientSession): Promise<ProductRelease | null> {
  const options = session ? { session } : {};
  const rawPointer = await rows(db, "productSettings").findOne({ _id: "active-product-release" }, options);
  const pointer = readActiveProductReleasePointer(rawPointer);
  if (!pointer) return null;
  const rawRelease = await rows(db, "productReleases").findOne({ _id: pointer.releaseId }, options);
  const release = parseProductRelease(rawRelease);
  if (!release || release.status !== "signed_off" || release.sourceDigest !== pointer.sourceDigest) return null;
  return release;
}

async function activeProductRelease(db: Db, session?: ClientSession): Promise<ProductRelease | null> {
  const release = await readActiveProductRelease(db, session);
  return release ?? (currentCatalogFixtureSource() ? developmentProductRelease() : null);
}

/** Production UI and risk decisions are served from the active, digest-checked MongoDB release. */
export async function loadActiveProductRelease(): Promise<ActiveProductReleaseResult> {
  const fixtureSource = currentCatalogFixtureSource();
  if (fixtureSource === "build_fixture") return { ok: true, release: developmentProductRelease(), source: fixtureSource };
  const result = await withDb(async (db) => {
    const persisted = await readActiveProductRelease(db);
    if (persisted) return { ok: true as const, release: persisted, source: "database_release" as const };
    if (fixtureSource) return { ok: true as const, release: developmentProductRelease(), source: fixtureSource };
    return { ok: false as const, error: "product_content_unavailable" as const };
  });
  if (result.ok) return result;
  if (result.error === "store_unavailable" && !storeConfigured() && fixtureSource) {
    return { ok: true, release: developmentProductRelease(), source: fixtureSource };
  }
  return result;
}

function mergedPlansForRelease(stored: readonly Plan[], release: ProductRelease): Plan[] {
  return mergePlans(stored, release.plans);
}

function mergedPromosForRelease(stored: readonly Promo[], release: ProductRelease): Promo[] {
  return mergePromos(stored, release.promos);
}

async function developmentBillingCatalog(source: CatalogFixtureSource = "development_fixture") {
  const release = developmentProductRelease();
  return { ok: true as const, stored: false, release, catalog: release.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
    plans: mergedPlansForRelease([], release), promos: mergedPromosForRelease([], release), source };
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

export function listPaymentReceipts(userId: string, before: string | null, page: PageRequest = { limit: 20, cursor: null }) {
  return withDb(async (db) => {
    const pageSize = page.limit;
    const orders = db.collection<BillingOrder>("billingCheckouts");
    const owner = { userId, status: "paid" as const };
    const legacyCursor = before ? await orders.findOne({ ...owner, _id: before }) : null;
    if (before && !legacyCursor) return { ok: true as const, receipts: [], next: null,
      pageInfo: { hasNextPage: false, nextCursor: null, limit: pageSize } };
    const point = page.cursor ?? (legacyCursor ? { sortValue: legacyCursor.createdAt, id: legacyCursor._id } : null);
    const range = point ? { $or: [
      { createdAt: { $lt: point.sortValue } },
      { createdAt: point.sortValue, _id: { $lt: point.id } },
    ] } : {};
    const docs = await orders.find({ ...owner, ...range }, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS })
      .sort({ createdAt: -1, _id: -1 }).limit(pageSize + 1).toArray();
    const visible = docs.slice(0, pageSize);
    const hasNextPage = docs.length > pageSize;
    const last = visible.at(-1);
    const next = hasNextPage ? last?._id ?? null : null;
    return {
      ok: true as const, receipts: visible.map(publicReceipt),
      next,
      pageInfo: {
        hasNextPage,
        nextCursor: hasNextPage && last ? encodePageCursor({ sortValue: last.createdAt, id: last._id }, ownerPaymentsScope(userId)) : null,
        limit: pageSize,
      },
    };
  });
}

export function claimProviderWebhookEvent(provider: BillingProvider, eventId: string, now: Date) {
  return withDb((db) => claimProviderWebhookEventIn(db, provider, eventId, now));
}

export function completeProviderWebhookEvent(provider: BillingProvider, eventId: string, leaseId: string, now: Date) {
  return withDb((db) => completeProviderWebhookEventIn(db, provider, eventId, leaseId, now));
}

export function failProviderWebhookEvent(provider: BillingProvider, eventId: string, leaseId: string, reason: string) {
  return withDb((db) => failProviderWebhookEventIn(db, provider, eventId, leaseId, reason));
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
  | { ok: true; stored: boolean; reachable?: boolean; release: ProductRelease; catalog: ProductRelease["catalog"][number][]; plans: Plan[]; promos: Promo[]; source: "database_release" | CatalogFixtureSource }
  | StoreDown
> {
  const fixtureSource = currentCatalogFixtureSource();
  if (fixtureSource === "build_fixture") return developmentBillingCatalog(fixtureSource);
  const result = await withDb(async (db) => {
    const persistedRelease = await readActiveProductRelease(db);
    if (persistedRelease) {
      return {
        ok: true as const,
        stored: true,
        release: persistedRelease,
        catalog: persistedRelease.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
        plans: mergedPlansForRelease(await storedPlans(db), persistedRelease),
        promos: mergedPromosForRelease(await storedPromos(db), persistedRelease),
        source: "database_release" as const,
      };
    }
    if (!fixtureSource) return { ok: false as const, error: "store_unavailable" as const };
    const release = developmentProductRelease();
    return {
      ok: true as const,
      stored: false,
      release,
      catalog: release.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
      plans: mergedPlansForRelease(await storedPlans(db), release),
      promos: mergedPromosForRelease(await storedPromos(db), release),
      source: fixtureSource,
    };
  });
  if (result.ok) return result;
  if (!storeConfigured() && fixtureSource) return developmentBillingCatalog(fixtureSource);
  // Explicit local fixture mode keeps public UI scenarios deterministic when Mongo is down.
  // The fixture source marker remains attached, and saves still require the database.
  if (storeConfigured() && fixtureSource) {
    const seed = await developmentBillingCatalog(fixtureSource);
    return { ...seed, reachable: false };
  }
  return result;
}

export async function loadPublicProductCatalog(): Promise<
  | { ok: true; stored: boolean; reachable?: boolean; release: ProductRelease; catalog: ProductRelease["catalog"][number][]; plans: Plan[]; source: "database_release" | CatalogFixtureSource }
  | StoreDown
> {
  const fixtureSource = currentCatalogFixtureSource();
  if (fixtureSource === "build_fixture") {
    const seed = await developmentBillingCatalog(fixtureSource);
    return { ok: true, stored: seed.stored, release: seed.release, catalog: seed.catalog, plans: seed.plans, source: fixtureSource };
  }
  const result = await withDb(async (db) => {
    const persistedRelease = await readActiveProductRelease(db);
    if (persistedRelease) {
      return {
        ok: true as const,
        stored: true,
        release: persistedRelease,
        catalog: persistedRelease.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
        plans: mergedPlansForRelease(await storedPlans(db), persistedRelease),
        source: "database_release" as const,
      };
    }
    if (!fixtureSource) return { ok: false as const, error: "store_unavailable" as const };
    const release = developmentProductRelease();
    return {
      ok: true as const,
      stored: false,
      release,
      catalog: release.catalog.map((item) => ({ ...item, clauses: item.clauses.slice() })),
      plans: mergedPlansForRelease(await storedPlans(db), release),
      source: fixtureSource,
    };
  });
  if (result.ok) return result;
  if (!storeConfigured() && fixtureSource) {
    const seed = await developmentBillingCatalog(fixtureSource);
    return { ok: true, stored: seed.stored, release: seed.release, catalog: seed.catalog, plans: seed.plans, source: fixtureSource };
  }
  if (storeConfigured() && fixtureSource) {
    const seed = await developmentBillingCatalog(fixtureSource);
    return { ok: true, stored: seed.stored, reachable: false, release: seed.release, catalog: seed.catalog, plans: seed.plans, source: fixtureSource };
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
  operation?: { id: string; leaseId: string },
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
      const result = await db.client.withSession((session) => session.withTransaction(async () => {
        if (operation) {
          const existing = await rows(db, "contracts").findOne({ _id: draft.id, userId }, { session });
          if (existing) {
            const marked = await rows(db, "contractOperations").updateOne(
              { _id: operation.id, userId, state: "DB_COMMIT_PENDING", leaseId: operation.leaseId },
              {
                $set: { state: "COMMITTED", updatedAt: new Date(), expiresAt: new Date(Date.now() + CONTRACT_OPERATION_RETENTION_MS) },
                $unset: { leaseId: "", leaseUntil: "", lastError: "", nextAttemptAt: "" },
              },
              { session },
            );
            if (marked.matchedCount !== 1) throw new Error("contract_operation_lease_lost");
            return { ok: true as const, contract: toContract(existing) };
          }
        }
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
        if (operation) {
          const committedAt = new Date();
          const marked = await rows(db, "contractOperations").updateOne(
            { _id: operation.id, userId, state: "DB_COMMIT_PENDING", leaseId: operation.leaseId },
            {
              $set: { state: "COMMITTED", updatedAt: committedAt, expiresAt: new Date(committedAt.getTime() + CONTRACT_OPERATION_RETENTION_MS) },
              $unset: { leaseId: "", leaseUntil: "", lastError: "", nextAttemptAt: "" },
            },
            { session },
          );
          if (marked.matchedCount !== 1) throw new Error("contract_operation_lease_lost");
        }
        return { ok: true as const, contract: toContract(document) };
      }, {
        readPreference: "primary",
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
      }));
      return result;
    } catch (error) {
      if (mongoCode(error) === 121) {
        return { ok: false as const, error: "invalid_document" as const };
      }
      if (operation) {
        const outcome = classifyContractTransactionFailure(error);
        await rows(db, "contractOperations").updateOne(
          { _id: operation.id, userId, state: "DB_COMMIT_PENDING", leaseId: operation.leaseId },
          { $set: { lastError: outcome, updatedAt: new Date() } },
        );
      }
      throw error;
    }
  });
}

const advisorQueue = { "review.requestedAt": { $gt: "" }, "review.status": { $in: ["pending", "reviewed"] } };
type ContractScope = { userId: string } | { admin: true };

export async function listContracts(scope: ContractScope, page: PageRequest): Promise<
  { ok: true; contracts: ContractListItem[]; truncated: boolean; pageInfo: ReturnType<typeof pageInfo>; pendingCount?: number } | StoreDown
> {
  return withDb(async (db) => {
    const admin = "admin" in scope;
    const filter = admin ? advisorQueue : { userId: scope.userId };
    const order = admin ? "review.requestedAt" : "createdAt";
    const range = page.cursor ? { $or: [
      { [order]: { $lt: page.cursor.sortValue } },
      { [order]: page.cursor.sortValue, _id: { $lt: page.cursor.id } },
    ] } : null;
    const query = range ? { $and: [filter, range] } : filter;
    const docs = await rows(db, "contracts").find(query, { projection: CONTRACT_LIST_PROJECTION })
      .sort({ [order]: -1, _id: -1 }).limit(page.limit + 1).maxTimeMS(MONGO_API_QUERY_MAX_TIME_MS).toArray();
    const hasNextPage = docs.length > page.limit;
    const visible = docs.slice(0, page.limit);
    const last = visible.at(-1);
    const scopeKey = admin ? advisorContractsScope : ownerContractsScope(scope.userId);
    const nextPage = pageInfo(
      page.limit,
      hasNextPage,
      last ? { sortValue: asString((last as Record<string, unknown>)[order]), id: last._id } : null,
      scopeKey,
    );
    const pendingCount = admin && !page.cursor
      ? await rows(db, "contracts").countDocuments({ "review.requestedAt": { $gt: "" }, "review.status": "pending" }, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS })
      : undefined;
    return {
      ok: true as const,
      truncated: hasNextPage,
      pageInfo: nextPage,
      ...(pendingCount === undefined ? {} : { pendingCount }),
      contracts: visible.map(contractListItemFromRow),
    };
  });
}

export async function readContract(
  id: string,
  scope: ContractScope,
): Promise<{ ok: true; contract: PublicContract; userId: string; fileKey: string | null } | StoreDown | { ok: false; error: "not_found" }> {
  return withDb(async (db) => {
    const filter = "admin" in scope ? { _id: id, ...advisorQueue } : { _id: id, userId: scope.userId };
    const doc = await rows(db, "contracts").findOne(filter, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS });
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
    await invalidatePublicProductContentCache();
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
    await invalidatePublicProductContentCache();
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

export async function listTemplates(userId: string, page: PageRequest): Promise<
  { ok: true; templates: PublicTemplate[]; truncated: boolean; pageInfo: ReturnType<typeof pageInfo> } | StoreDown
> {
  return withDb(async (db) => {
    const filter = page.cursor ? { $and: [
      { userId },
      { $or: [
        { createdAt: { $lt: page.cursor.sortValue } },
        { createdAt: page.cursor.sortValue, _id: { $lt: page.cursor.id } },
      ] },
    ] } : { userId };
    const docs = await rows(db, "templates").find(filter, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS })
      .sort({ createdAt: -1, _id: -1 }).limit(page.limit + 1).toArray();
    const hasNextPage = docs.length > page.limit;
    const visible = docs.slice(0, page.limit);
    const last = visible.at(-1);
    return {
      ok: true as const,
      templates: visible.map(templateFromRow),
      truncated: hasNextPage,
      pageInfo: pageInfo(
        page.limit,
        hasNextPage,
        last ? { sortValue: asString(last.createdAt), id: last._id } : null,
        ownerTemplatesScope(userId),
      ),
    };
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
    const plans = mergedPlansForRelease(await storedPlans(db), release);
    const contractCollection = rows(db, "contracts");
    const stats = await contractCollection.aggregate<{
      templates: OverviewTemplate[];
      categories: OverviewTemplate[];
    }>([
      { $facet: {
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
      } },
    ], { maxTimeMS: MONGO_OVERVIEW_QUERY_MAX_TIME_MS, allowDiskUse: true }).next();
    const countCursor = contractCollection.aggregate<{ _id: string; count: number }>(overviewContractCountPipeline(), {
      maxTimeMS: MONGO_OVERVIEW_QUERY_MAX_TIME_MS,
      allowDiskUse: true,
    });
    const profileCursor = rows(db, "profiles").find({}, { projection: OVERVIEW_PROFILE_PROJECTION })
      .sort({ _id: 1 }).batchSize(200).maxTimeMS(MONGO_OVERVIEW_QUERY_MAX_TIME_MS);
    const accumulator = createOverviewAccumulator(now, plans);
    try {
      let contractCount = await countCursor.next();
      for await (const value of profileCursor) {
        const doc = value as Record<string, unknown>;
        const id = asString(doc._id);
        while (contractCount && contractCount._id < id) contractCount = await countCursor.next();
        const user: OverviewUser = {
          id,
          first: asString(doc.first),
          last: asString(doc.last),
          email: asString(doc.email),
          phone: asString(doc.phone),
          memberSince: asString(doc.memberSince),
          plan: profilePlan(doc, now.getTime()),
          contracts: contractCount?._id === id ? contractCount.count : 0,
          acct: asAcct(doc.acct),
          lastActive: asString(doc.lastActive),
          status: activityStatus(asString(doc.lastActive), now),
          subState: asString(doc.subState),
          subEnd: asString(doc.subEnd),
          paidThrough: asString(doc.paidThrough),
          prevPlan: asString(doc.prevPlan),
        };
        addOverviewUser(accumulator, user);
        if (contractCount?._id === id) contractCount = await countCursor.next();
      }
    } finally {
      await Promise.all([countCursor.close(), profileCursor.close()]);
    }
    const templates = stats?.templates ?? [];
    return { ok: true as const, ...finishOverviewAccumulator(accumulator, templates[0], templates, stats?.categories ?? []) };
  });
}

export async function listAdminUsers(page: PageRequest, now: Date): Promise<
  { ok: true; users: OverviewUser[]; pageInfo: ReturnType<typeof pageInfo> } | StoreDown
> {
  return withDb(async (db) => {
    const range = page.cursor ? { $or: [
      { memberSince: { $lt: page.cursor.sortValue } },
      { memberSince: page.cursor.sortValue, _id: { $lt: page.cursor.id } },
    ] } : null;
    const query = range ? { $and: [range] } : {};
    const docs = await rows(db, "profiles").find(query, { projection: OVERVIEW_PROFILE_PROJECTION })
      .sort({ memberSince: -1, _id: -1 }).limit(page.limit + 1).maxTimeMS(MONGO_API_QUERY_MAX_TIME_MS).toArray();
    const hasNextPage = docs.length > page.limit;
    const visible = docs.slice(0, page.limit) as Record<string, unknown>[];
    const ids = visible.map((doc) => asString(doc._id)).filter(Boolean);
    const counts = ids.length
      ? await rows(db, "contracts").aggregate<{ _id: string; count: number }>([
        { $match: { userId: { $in: ids } } },
        { $group: { _id: "$userId", count: { $sum: 1 } } },
      ], { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS, allowDiskUse: true }).toArray()
      : [];
    const contractCounts = new Map(counts.map((row) => [row._id, row.count]));
    const users: OverviewUser[] = visible.map((doc) => {
      const id = asString(doc._id);
      return {
        id,
        first: asString(doc.first),
        last: asString(doc.last),
        email: asString(doc.email),
        phone: asString(doc.phone),
        memberSince: asString(doc.memberSince),
        plan: profilePlan(doc, now.getTime()),
        contracts: contractCounts.get(id) ?? 0,
        acct: asAcct(doc.acct),
        lastActive: asString(doc.lastActive),
        status: activityStatus(asString(doc.lastActive), now),
        subState: asString(doc.subState),
        subEnd: asString(doc.subEnd),
        paidThrough: asString(doc.paidThrough),
        prevPlan: asString(doc.prevPlan),
      };
    });
    const last = visible.at(-1);
    return {
      ok: true as const,
      users,
      pageInfo: pageInfo(page.limit, hasNextPage,
        last ? { sortValue: asString(last.memberSince), id: asString(last._id) } : null,
        adminUsersScope),
    };
  });
}
