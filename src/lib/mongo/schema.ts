import { isDeepStrictEqual } from "node:util";

import type { CreateIndexesOptions, Db, Document } from "mongodb";

import { SUBSCRIPTION_STATES } from "@/lib/billing/subscription-terms";
import { BILLING_PROVIDERS } from "@/lib/billing/types";
import { LIMITS } from "@/lib/contracts/input";
import { CLAUSE_FIELD_TYPES } from "@/lib/contracts/types";

function rows(db: Db, name: string) {
  return db.collection(name);
}

export function mongoSchemaErrorCode(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === "number") return code;
    if (typeof code === "object" && code !== null && "_bsontype" in code && "value" in code) {
      const bsonCode = code as { _bsontype: unknown; value: unknown };
      if (bsonCode._bsontype === "Int32" && typeof bsonCode.value === "number") return bsonCode.value;
    }
  }
  return null;
}

function mongoSchemaVersion(value: unknown): number | null {
  if (typeof value === "number") return Number.isSafeInteger(value) ? value : null;
  if (typeof value !== "object" || value === null || !("_bsontype" in value)) return null;

  const bsonValue = value as { _bsontype: unknown; value?: unknown; toNumber?: () => number };
  if (bsonValue._bsontype === "Int32" && typeof bsonValue.value === "number") {
    return Number.isSafeInteger(bsonValue.value) ? bsonValue.value : null;
  }
  if (bsonValue._bsontype === "Long" && typeof bsonValue.toNumber === "function") {
    const number = bsonValue.toNumber();
    return Number.isSafeInteger(number) ? number : null;
  }
  return null;
}

function normalizeValidatorBsonNumbers(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeValidatorBsonNumbers);
  if (typeof value === "number" && !Number.isFinite(value)) {
    return { $nitisaraNumber: Number.isNaN(value) ? "NaN" : value > 0 ? "+Infinity" : "-Infinity" };
  }
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return value;

  if ("_bsontype" in value) {
    const bsonValue = value as { _bsontype: unknown; value?: unknown; toNumber?: () => number };
    if ((bsonValue._bsontype === "Int32" || bsonValue._bsontype === "Double") && typeof bsonValue.value === "number") {
      return normalizeValidatorBsonNumbers(bsonValue.value);
    }
    if (bsonValue._bsontype === "Long" && typeof bsonValue.toNumber === "function") {
      const number = bsonValue.toNumber();
      if (Number.isSafeInteger(number)) return number;
      return { $nitisaraBsonType: "Long", value: String(bsonValue) };
    }
    const type = typeof bsonValue._bsontype === "string" ? bsonValue._bsontype : "unknown";
    const text = typeof (value as { toString?: unknown }).toString === "function"
      ? (value as { toString(): string }).toString()
      : "";
    return { $nitisaraBsonType: type, value: text };
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [key, normalizeValidatorBsonNumbers(nested)]),
  );
}

function sortValidatorObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValidatorObjectKeys);
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return { $nitisaraBsonType: "date", value: value.toISOString() };
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, sortValidatorObjectKeys((value as Document)[key])]),
  );
}

export function canonicalMongoValidatorJson(value: unknown): string {
  return JSON.stringify(sortValidatorObjectKeys(normalizeValidatorBsonNumbers(value)));
}

export function mongoValidatorsAreEqual(left: unknown, right: unknown): boolean {
  return canonicalMongoValidatorJson(left) === canonicalMongoValidatorJson(right);
}

const stringField = { bsonType: "string" };
const numberField = { bsonType: ["int", "long", "double"] };
const sectionSchema = {
  bsonType: "object",
  required: ["h", "p"],
  additionalProperties: false,
  properties: { h: { bsonType: "string", maxLength: 4000 }, p: { bsonType: "string", maxLength: 4000 } },
};

const profileSchemaV1: Document = {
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

// v1 shipped without this optional field. Older billing data may store either an ISO string or
// null; the application treats both as absent unless the string parses as a date.
const profileSchemaV2: Document = {
  ...profileSchemaV1,
  properties: { ...profileSchemaV1.properties as Document, subEnd: { bsonType: ["string", "null"], maxLength: 40 } },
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

const webhookEventSchema: Document = {
  bsonType: "object",
  required: ["_id", "provider", "eventId", "receivedAt", "expiresAt", "state", "attemptCount"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 180 },
    provider: { enum: [...BILLING_PROVIDERS] },
    eventId: { bsonType: "string", maxLength: 160 },
    receivedAt: { bsonType: "date" },
    expiresAt: { bsonType: "date" },
    state: { enum: ["processing", "failed", "completed"] },
    attemptCount: { bsonType: ["int", "long"], minimum: 1 },
    leaseId: { bsonType: "string", maxLength: 36 },
    leaseUntil: { bsonType: "date" },
    lastError: { bsonType: "string", maxLength: 80 },
    completedAt: { bsonType: "date" },
  },
};

const contractOperationSchema: Document = {
  bsonType: "object",
  required: ["_id", "userId", "keyHash", "requestDigest", "state", "createdAt", "updatedAt", "attemptCount"],
  additionalProperties: false,
  properties: {
    _id: { bsonType: "string", maxLength: 80 },
    userId: { bsonType: "string", maxLength: 80 },
    keyHash: { bsonType: "string", pattern: "^[a-f0-9]{64}$" },
    requestDigest: { bsonType: "string", pattern: "^[a-f0-9]{64}$" },
    state: { enum: ["CREATED", "PDF_GENERATING", "PDF_READY", "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", "DB_COMMIT_PENDING", "COMMITTED", "RECONCILIATION_REQUIRED", "FAILED"] },
    createdAt: { bsonType: "date" },
    updatedAt: { bsonType: "date" },
    attemptCount: { bsonType: ["int", "long"], minimum: 0 },
    leaseId: { bsonType: "string", maxLength: 36 },
    leaseUntil: { bsonType: "date" },
    fileKey: { bsonType: "string", maxLength: 180 },
    lastError: { bsonType: "string", maxLength: 80 },
    nextAttemptAt: { bsonType: "date" },
    expiresAt: { bsonType: "date" },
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

type MongoSchemaCollection =
  | "schemaMigrations"
  | "profiles"
  | "accountDeletions"
  | "contracts"
  | "plans"
  | "promos"
  | "templates"
  | "billingCheckouts"
  | "billingSubscriptions"
  | "billingPaymentStates"
  | "billingWebhookEvents"
  | "contractOperations"
  | "productReleases"
  | "productSettings"
  | "staffAccess";

export const MONGO_SCHEMA_VALIDATION_LEVEL = "strict" as const;
export const MONGO_SCHEMA_VALIDATION_ACTION = "error" as const;

/** The single v3 validator source used by migrations and backup/restore qualification. */
export const MONGO_SCHEMA_V3_VALIDATORS: Readonly<Record<MongoSchemaCollection, Document>> = Object.freeze({
  schemaMigrations: { $jsonSchema: {
    bsonType: "object",
    required: ["_id", "appliedAt"],
    additionalProperties: false,
    properties: { _id: { bsonType: ["int", "long"], minimum: 1 }, appliedAt: { bsonType: "string", maxLength: 40 } },
  } },
  profiles: { $jsonSchema: profileSchemaV2 },
  accountDeletions: { $jsonSchema: {
    bsonType: "object", required: ["_id", "queued", "requestedAt"], additionalProperties: false,
    properties: { _id: { bsonType: "string", maxLength: 80 }, queued: { bsonType: "bool" }, requestedAt: { bsonType: "date" } },
  } },
  contracts: { $jsonSchema: contractSchema },
  plans: { $jsonSchema: planSchema },
  promos: { $jsonSchema: promoSchema },
  templates: { $jsonSchema: templateSchema },
  billingCheckouts: { $jsonSchema: checkoutSchema },
  billingSubscriptions: { $jsonSchema: subscriptionSchema },
  billingPaymentStates: { $jsonSchema: paymentStateSchema },
  billingWebhookEvents: { $jsonSchema: webhookEventSchema },
  contractOperations: { $jsonSchema: contractOperationSchema },
  productReleases: { $jsonSchema: productReleaseSchema },
  productSettings: { $jsonSchema: productSettingsSchema },
  staffAccess: { $jsonSchema: staffAccessSchema },
});

export const MONGO_SCHEMA_V3_COLLECTIONS: readonly MongoSchemaCollection[] = Object.freeze(
  Object.keys(MONGO_SCHEMA_V3_VALIDATORS).sort() as MongoSchemaCollection[],
);

function profileSchemaVersion(validator: unknown): 1 | 2 | null {
  if (mongoValidatorsAreEqual(validator, { $jsonSchema: profileSchemaV1 })) return 1;
  if (mongoValidatorsAreEqual(validator, MONGO_SCHEMA_V3_VALIDATORS.profiles)) return 2;
  return null;
}

async function ensureCollection(db: Db, name: string, schema: Document): Promise<void> {
  const desiredValidator = { $jsonSchema: schema };
  try {
    await db.createCollection(name, {
      validator: desiredValidator,
      validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
      validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
    });
  } catch (error) {
    if (mongoSchemaErrorCode(error) !== 48) throw error;

    const existing = await db.listCollections({ name }, { nameOnly: false }).next();
    if (!existing) throw new Error(`mongo_schema_collection_missing:${name}`);

    const options = existing.options ?? {};
    let effectiveValidator = desiredValidator;
    if (options.validator !== undefined && !mongoValidatorsAreEqual(options.validator, desiredValidator)) {
      const currentProfileVersion = name === "profiles" ? profileSchemaVersion(options.validator) : null;
      const desiredProfileVersion = name === "profiles" && mongoValidatorsAreEqual(desiredValidator, MONGO_SCHEMA_V3_VALIDATORS.profiles) ? 2 : 1;
      if (currentProfileVersion === null) {
        throw new Error(`mongo_schema_validator_conflict:${name}`);
      }
      if (currentProfileVersion > desiredProfileVersion) {
        // A retry can observe the additive v2 validator before the version row is recorded.
        // Preserve the newer known profile schema instead of reverting it to v1.
        effectiveValidator = { $jsonSchema: profileSchemaV2 };
      } else if (currentProfileVersion < desiredProfileVersion) {
        // v1 -> v2 is the only supported validator transition.
        effectiveValidator = desiredValidator;
      }
    }

    if (
      !mongoValidatorsAreEqual(options.validator, effectiveValidator)
      || options.validationLevel !== MONGO_SCHEMA_VALIDATION_LEVEL
      || options.validationAction !== MONGO_SCHEMA_VALIDATION_ACTION
    ) {
      await db.command({
        collMod: name,
        validator: effectiveValidator,
        validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
        validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
      });
    }
  }
}

type MongoIndexRequirement = { collection: string; key: Document; options: CreateIndexesOptions };

export const MONGO_REQUIRED_INDEXES: readonly MongoIndexRequirement[] = [
  { collection: "accountDeletions", key: { queued: 1, requestedAt: 1 }, options: { name: "account_deletion_queue" } },
  { collection: "profiles", key: { email: 1 }, options: { name: "profiles_email" } },
  { collection: "profiles", key: { memberSince: -1, _id: -1 }, options: { name: "profiles_member_since_cursor" } },
  { collection: "contracts", key: { userId: 1, createdAt: -1 }, options: { name: "contracts_user_created" } },
  { collection: "contracts", key: { "review.requestedAt": -1 }, options: { name: "contracts_review_requested" } },
  { collection: "templates", key: { userId: 1 }, options: { name: "templates_user" } },
  { collection: "contracts", key: { userId: 1, createdAt: -1, _id: -1 }, options: { name: "contracts_user_created_cursor" } },
  { collection: "contracts", key: { "review.requestedAt": -1, _id: -1 }, options: { name: "contracts_review_cursor" } },
  { collection: "templates", key: { userId: 1, createdAt: -1, _id: -1 }, options: { name: "templates_user_created_cursor" } },
  { collection: "billingCheckouts", key: { provider: 1, receipt: 1 }, options: {
    name: "billing_receipt", unique: true, partialFilterExpression: { receipt: { $exists: true } },
  } },
  { collection: "billingCheckouts", key: { provider: 1, reference: 1 }, options: {
    name: "billing_reference", unique: true, partialFilterExpression: { reference: { $exists: true } },
  } },
  { collection: "billingCheckouts", key: { userId: 1, status: 1, createdAt: -1, _id: -1 }, options: { name: "billing_history" } },
  { collection: "billingCheckouts", key: { userId: 1, subscriptionId: 1, paidThrough: -1 }, options: { name: "billing_subscription_receipts" } },
  { collection: "billingSubscriptions", key: { userId: 1, current: 1 }, options: {
    name: "billing_current_subscription", unique: true, partialFilterExpression: { current: true },
  } },
  { collection: "billingSubscriptions", key: { provider: 1, subscription: 1 }, options: {
    name: "billing_provider_subscription", unique: true, partialFilterExpression: { subscription: { $exists: true } },
  } },
  { collection: "billingCheckouts", key: { userId: 1, status: 1, grantAt: 1, paidThrough: 1 }, options: { name: "billing_grants" } },
  { collection: "billingCheckouts", key: { promoCode: 1, status: 1 }, options: { name: "billing_promo_reservations" } },
  { collection: "billingCheckouts", key: { reviewAfter: 1 }, options: { name: "billing_checkout_review" } },
  { collection: "billingWebhookEvents", key: { expiresAt: 1 }, options: { name: "billing_webhook_event_ttl", expireAfterSeconds: 0 } },
  { collection: "contractOperations", key: { userId: 1, keyHash: 1 }, options: { name: "contract_operations_owner_key", unique: true } },
  { collection: "contractOperations", key: { state: 1, updatedAt: 1, _id: 1 }, options: { name: "contract_operations_recovery" } },
  { collection: "contractOperations", key: { expiresAt: 1 }, options: { name: "contract_operations_ttl", expireAfterSeconds: 0, sparse: true } },
];

export const MONGO_SUPPORTED_INDEX_OPTIONS = [
  "unique", "sparse", "expireAfterSeconds", "partialFilterExpression", "collation", "hidden",
  "wildcardProjection", "columnstoreProjection", "storageEngine", "weights", "default_language",
  "language_override", "textIndexVersion", "2dsphereIndexVersion", "bits", "min", "max", "bucketSize",
  "prepareUnique", "background",
] as const;

export type CanonicalMongoIndexDefinition = {
  collection: string;
  name: string;
  key: readonly (readonly [string, unknown])[];
  options: Readonly<Record<(typeof MONGO_SUPPORTED_INDEX_OPTIONS)[number], unknown>>;
};

const INDEX_SERVER_METADATA = new Set(["name", "key", "ns", "v"]);
const REQUIRED_INDEX_COLLECTIONS = Object.freeze([...new Set(MONGO_REQUIRED_INDEXES.map(({ collection }) => collection))].sort());

function canonicalIndexOptions(options: Document): Readonly<Record<(typeof MONGO_SUPPORTED_INDEX_OPTIONS)[number], unknown>> {
  return Object.fromEntries(MONGO_SUPPORTED_INDEX_OPTIONS.map((option) => {
    const value = options[option];
    return [option, value === undefined || value === false ? null : normalizeValidatorBsonNumbers(value)];
  })) as Readonly<Record<(typeof MONGO_SUPPORTED_INDEX_OPTIONS)[number], unknown>>;
}

function canonicalExpectedIndex(collection: string, key: Document, options: Document): CanonicalMongoIndexDefinition {
  const name = options.name;
  if (typeof name !== "string") throw new Error("mongo_schema_index_name_missing");
  return {
    collection,
    name,
    key: Object.entries(key).map(([field, direction]) => [field, normalizeValidatorBsonNumbers(direction)] as const),
    options: canonicalIndexOptions(options),
  };
}

/** Includes MongoDB's mandatory _id_ index, declared requirements, and owner-approved extensions. */
export const MONGO_APPROVED_INDEX_EXTENSIONS: readonly MongoIndexRequirement[] = Object.freeze([]);

export const MONGO_CANONICAL_INDEX_INVENTORY: readonly CanonicalMongoIndexDefinition[] = Object.freeze([
  ...MONGO_SCHEMA_V3_COLLECTIONS.map((collection) => canonicalExpectedIndex(collection, { _id: 1 }, { name: "_id_" })),
  ...MONGO_REQUIRED_INDEXES.map(({ collection, key, options }) => canonicalExpectedIndex(collection, key, options as Document)),
  ...MONGO_APPROVED_INDEX_EXTENSIONS.map(({ collection, key, options }) => canonicalExpectedIndex(collection, key, options as Document)),
].sort((left, right) => left.collection.localeCompare(right.collection) || left.name.localeCompare(right.name)));

/** Converts a server index specification to an ordered, content-safe canonical record. */
export function canonicalMongoIndexDefinition(collection: string, index: Document): CanonicalMongoIndexDefinition | null {
  if (typeof index.name !== "string" || typeof index.key !== "object" || index.key === null || Array.isArray(index.key)) return null;
  if (Object.keys(index).some((key) => !INDEX_SERVER_METADATA.has(key)
    && !(MONGO_SUPPORTED_INDEX_OPTIONS as readonly string[]).includes(key))) return null;
  const keyEntries = Object.entries(index.key as Document);
  if (keyEntries.length === 0) return null;
  return {
    collection,
    name: index.name,
    key: keyEntries.map(([field, direction]) => [field, normalizeValidatorBsonNumbers(direction)] as const),
    options: canonicalIndexOptions(index),
  };
}

export function mongoCollectionIndexesAreCanonical(
  collection: string,
  indexes: readonly Document[],
  approvedInventory: readonly CanonicalMongoIndexDefinition[] = MONGO_CANONICAL_INDEX_INVENTORY,
): boolean {
  const expected = approvedInventory.filter((index) => index.collection === collection)
    .sort((left, right) => left.name.localeCompare(right.name));
  const actual = indexes.map((index) => canonicalMongoIndexDefinition(collection, index));
  if (actual.some((index) => index === null) || actual.length !== expected.length) return false;
  const canonicalActual = actual as CanonicalMongoIndexDefinition[];
  if (new Set(expected.map((index) => index.name)).size !== expected.length
    || new Set(canonicalActual.map((index) => index.name)).size !== canonicalActual.length) return false;
  const sortedActual = canonicalActual.sort((left, right) => left.name.localeCompare(right.name));
  return isDeepStrictEqual(sortedActual, expected);
}

export function mongoIndexesAreCompatible(indexesByCollection: Readonly<Record<string, readonly Document[]>>): boolean {
  const actualCollections = Object.keys(indexesByCollection).sort();
  if (!isDeepStrictEqual(actualCollections, REQUIRED_INDEX_COLLECTIONS)) return false;
  return REQUIRED_INDEX_COLLECTIONS.every((collection) =>
    mongoCollectionIndexesAreCanonical(collection, indexesByCollection[collection] ?? []));
}

export async function mongoIndexesAreCurrent(db: Db): Promise<boolean> {
  const snapshots = await Promise.all(REQUIRED_INDEX_COLLECTIONS.map(async (name) => [
    name,
    await rows(db, name).listIndexes().toArray(),
  ] as const));
  return mongoIndexesAreCompatible(Object.fromEntries(snapshots));
}

async function applyMongoSchema(db: Db): Promise<void> {
  for (const [name, validator] of Object.entries(MONGO_SCHEMA_V3_VALIDATORS)) {
    // contractOperations and its indexes are introduced together by schema step v3.
    if (name === "contractOperations") continue;
    const schema = name === "profiles" ? profileSchemaV1 : validator.$jsonSchema as Document;
    await ensureCollection(db, name, schema);
  }
  for (const index of MONGO_REQUIRED_INDEXES) {
    if (index.collection === "contractOperations") continue;
    await rows(db, index.collection).createIndex(index.key, index.options);
  }
}

async function applyContractOperationsSchema(db: Db): Promise<void> {
  await ensureCollection(db, "contractOperations", MONGO_SCHEMA_V3_VALIDATORS.contractOperations.$jsonSchema as Document);
  for (const index of MONGO_REQUIRED_INDEXES) {
    if (index.collection === "contractOperations") await rows(db, index.collection).createIndex(index.key, index.options);
  }
}

async function assertProfileSubEndCompatibility(db: Db): Promise<void> {
  const incompatible = await rows(db, "profiles").findOne(
    {
      $or: [
        { subEnd: { $exists: true, $ne: null, $not: { $type: "string" } } },
        {
          $expr: {
            $gt: [
              {
                $strLenCP: {
                  $cond: [{ $eq: [{ $type: "$subEnd" }, "string"] }, "$subEnd", ""],
                },
              },
              40,
            ],
          },
        },
      ],
    },
    { projection: { _id: 1 }, maxTimeMS: 30_000 },
  );
  if (incompatible) throw new Error("mongo_profile_sub_end_legacy_type_conflict");
}

export const MONGO_SCHEMA_VERSION = 3;

export function mongoSchemaVersionIsCurrent(version: unknown): boolean {
  return mongoSchemaVersion(version) === MONGO_SCHEMA_VERSION;
}

type SchemaMigration = Document & { _id: number; appliedAt: string };

type SchemaStep = { version: number; apply: (db: Db) => Promise<void> };

const SCHEMA_STEPS: readonly SchemaStep[] = [
  { version: 1, apply: applyMongoSchema },
  { version: 2, apply: async (db) => {
    await assertProfileSubEndCompatibility(db);
    await ensureCollection(db, "profiles", profileSchemaV2);
  } },
  { version: 3, apply: applyContractOperationsSchema },
];

function duplicateKey(error: unknown): boolean {
  return mongoSchemaErrorCode(error) === 11000;
}

export async function applyMongoSchemaMigration(db: Db): Promise<"applied" | "current"> {
  const migrations = db.collection<SchemaMigration>("schemaMigrations");
  const latest = await migrations.findOne({}, { sort: { _id: -1 } });
  const currentVersion = latest === null ? 0 : mongoSchemaVersion(latest._id);
  if (currentVersion === null || currentVersion < 0) {
    throw new Error("mongo_schema_version_invalid");
  }
  if (currentVersion > MONGO_SCHEMA_VERSION) {
    throw new Error("mongo_schema_version_newer_than_code");
  }
  if (currentVersion === MONGO_SCHEMA_VERSION) return "current";

  for (const step of SCHEMA_STEPS) {
    if (step.version <= currentVersion) continue;
    await step.apply(db);
    try {
      await migrations.insertOne({ _id: step.version, appliedAt: new Date().toISOString() });
    } catch (error) {
      if (!duplicateKey(error)) throw error;
      const latest = await migrations.findOne({}, { sort: { _id: -1 } });
      const latestVersion = latest === null ? null : mongoSchemaVersion(latest._id);
      if (latestVersion === null || latestVersion < step.version) throw error;
    }
  }
  return "applied";
}
