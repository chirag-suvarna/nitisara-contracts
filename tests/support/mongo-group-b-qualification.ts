import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Int32 } from "mongodb";
import type { Db, Document, MongoClient } from "mongodb";
import {
  groupBMongoTargetExpectation,
  verifyMongoTargetIdentity,
} from "../../scripts/mongo-target-verification";

import { BILLING_PROVIDERS } from "../../src/lib/billing/types";
import { SUBSCRIPTION_STATES } from "../../src/lib/billing/subscription-terms";
import {
  MONGO_SCHEMA_V3_COLLECTIONS,
  MONGO_SCHEMA_V3_VALIDATORS,
  MONGO_SCHEMA_VERSION,
  MONGO_SCHEMA_VALIDATION_ACTION,
  MONGO_SCHEMA_VALIDATION_LEVEL,
  mongoIndexesAreCurrent,
  mongoSchemaVersionIsCurrent,
  mongoValidatorsAreEqual,
} from "../../src/lib/mongo/schema";
import {
  claimContractOperation,
  contractIdempotencyHash,
  contractRequestDigest,
  readContractOperation,
  transitionContractOperation,
} from "../../src/lib/mongo/contract-operations";
import {
  claimProviderWebhookEvent,
  completeProviderWebhookEvent,
} from "../../src/lib/mongo/webhook-events";

export const GROUP_B_INSERT_COLLECTIONS = [
  "profiles", "accountDeletions", "contracts", "plans", "promos", "templates",
  "billingCheckouts", "billingSubscriptions", "billingPaymentStates", "billingWebhookEvents",
  "contractOperations", "staffAccess",
] as const;

export type GroupBInsertCollection = (typeof GROUP_B_INSERT_COLLECTIONS)[number];
export type GroupBAction = "FIND" | "INSERT" | "UPDATE" | "REMOVE" | "LIST_INDEXES";
type GroupBCollection = keyof typeof MONGO_SCHEMA_V3_VALIDATORS;
type FixtureContext = { runId: string; ownerId: string };

export const GROUP_B_BUSINESS_COLLECTIONS = [
  "profiles", "accountDeletions", "contracts", "plans", "promos", "templates",
  "billingCheckouts", "billingSubscriptions", "billingPaymentStates", "billingWebhookEvents",
  "contractOperations", "productReleases", "productSettings", "staffAccess",
] as const;

export type GroupBBusinessCollection = (typeof GROUP_B_BUSINESS_COLLECTIONS)[number];
export type GroupBBusinessFixtures = Record<GroupBBusinessCollection, Document>;

export type GroupBTarget = {
  runId: string;
  database: string;
  replicaSet: string;
  memberAddress: string;
  adminUri: string;
  migratorUri: string;
  runtimeUri: string;
  adminUser: string;
  migratorUser: string;
  runtimeUser: string;
};

const ACTIONS_BY_COLLECTION = {
  schemaMigrations: ["FIND"],
  profiles: ["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"],
  accountDeletions: ["FIND", "INSERT", "UPDATE", "LIST_INDEXES"],
  contracts: ["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"],
  plans: ["FIND", "INSERT", "UPDATE", "REMOVE"],
  promos: ["FIND", "INSERT", "UPDATE", "REMOVE"],
  templates: ["FIND", "INSERT", "REMOVE", "LIST_INDEXES"],
  billingCheckouts: ["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"],
  billingSubscriptions: ["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"],
  billingPaymentStates: ["FIND", "INSERT", "UPDATE"],
  billingWebhookEvents: ["FIND", "INSERT", "UPDATE", "LIST_INDEXES"],
  contractOperations: ["FIND", "INSERT", "UPDATE", "LIST_INDEXES"],
  productReleases: ["FIND"],
  productSettings: ["FIND"],
  staffAccess: ["FIND", "INSERT", "UPDATE"],
} as const satisfies Record<GroupBCollection, readonly GroupBAction[]>;

export const GROUP_B_PRIVILEGE_MATRIX = Object.entries(ACTIONS_BY_COLLECTION).flatMap(([collection, actions]) =>
  actions.map((action) => ({ collection: collection as GroupBCollection, action })),
);

export const GROUP_B_OWNERSHIP_MARKER_COLLECTION = "nitisaraGroupBRunOwnership";
const GROUP_B_OWNERSHIP_MARKER_ID = "group-b-run-owner";

export function buildGroupBOwnershipMarker(target: GroupBTarget, nonce: string): Document {
  if (!/^[A-Za-z0-9_-]{32,64}$/u.test(nonce)) throw new Error("group_b_cleanup_owner_marker_invalid");
  return {
    _id: GROUP_B_OWNERSHIP_MARKER_ID,
    markerVersion: 1,
    runId: target.runId,
    database: target.database,
    replicaSet: target.replicaSet,
    memberAddress: target.memberAddress,
    adminUser: target.adminUser,
    nonce,
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function fixtureId(context: FixtureContext, suffix: string): string {
  return `${context.runId}-${suffix}`;
}

function provider(): (typeof BILLING_PROVIDERS)[number] {
  const first = BILLING_PROVIDERS[0];
  if (!first) throw new Error("group_b_provider_fixture_unavailable");
  return first;
}

function subscriptionState(): (typeof SUBSCRIPTION_STATES)[number] {
  const first = SUBSCRIPTION_STATES[0];
  if (!first) throw new Error("group_b_subscription_fixture_unavailable");
  return first;
}

export function buildGroupBFixtures(context: FixtureContext): Record<GroupBInsertCollection, Document> {
  const checkoutId = fixtureId(context, "checkout");
  const providerName = provider();
  const now = new Date("2030-01-02T03:04:05.000Z");
  const iso = now.toISOString();
  const hash = (suffix: string) => sha256(`${context.runId}:${suffix}`);

  return {
    profiles: {
      _id: context.ownerId, email: `${context.ownerId}@example.invalid`, first: "Test", last: "Owner",
      phone: "", dob: "", plan: "starter", acct: "active", memberSince: iso, lastActive: iso,
      subState: "none", paidThrough: "", prevPlan: "",
    },
    accountDeletions: { _id: context.ownerId, queued: true, requestedAt: now },
    contracts: {
      _id: fixtureId(context, "contract"), userId: context.ownerId, title: "Qualification contract",
      templateId: "service-agreement", templateName: "Service Agreement", createdAt: iso,
      pa: "Provider", pb: "Customer", date: "2030-01-02", term: "One year", amount: "100",
      city: "Pune", extra: "", notes: "", opts: { conf: false, term: false, disp: false }, custom: {},
      sections: [], review: { status: "none", requestedAt: "", reviewedAt: "", draft: [], reviewed: [], note: "" },
      fileStored: false,
    },
    plans: {
      _id: fixtureId(context, "plan"), name: "Qualification plan", price: 1, period: "monthly", limit: "1",
      desc: "Local qualification fixture", tag: "", tagColor: "", features: ["local fixture"], builtin: false,
    },
    promos: {
      _id: fixtureId(context, "promo"), type: "percent", value: 10, desc: "Local qualification fixture",
      active: true, uses: new Int32(0), startsAt: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
      scope: "all", scopePlans: [], maxUses: new Int32(100),
    },
    templates: {
      _id: fixtureId(context, "template"), userId: context.ownerId, name: "Qualification template",
      intro: "A local qualification template.", clauses: ["First clause."], createdAt: iso,
    },
    billingCheckouts: {
      _id: checkoutId, userId: context.ownerId, provider: providerName, cycle: "monthly", currency: "INR",
      amountMinor: new Int32(100), createdAt: iso, status: "pending",
    },
    billingSubscriptions: {
      _id: fixtureId(context, "subscription"), userId: context.ownerId, provider: providerName,
      cycle: "monthly", currency: "INR", amountMinor: new Int32(100), planId: "starter",
      createdAt: iso, current: true, status: subscriptionState(),
    },
    billingPaymentStates: { _id: checkoutId, revision: new Int32(1) },
    billingWebhookEvents: {
      _id: `${providerName}:${fixtureId(context, "event")}`, provider: providerName,
      eventId: fixtureId(context, "event"), receivedAt: now, expiresAt: new Date("2030-07-02T03:04:05.000Z"),
      state: "processing", attemptCount: new Int32(1),
    },
    contractOperations: {
      _id: fixtureId(context, "operation"), userId: context.ownerId, keyHash: hash("key"), requestDigest: hash("request"),
      state: "CREATED", createdAt: now, updatedAt: now, attemptCount: new Int32(0),
    },
    staffAccess: {
      _id: "staff-access", admins: [], lawyers: [], revision: "00000000-0000-4000-8000-000000000001",
      updatedAt: iso, updatedBy: "qualification@example.invalid",
    },
  };
}

export function buildGroupBBusinessFixtures(context: FixtureContext): GroupBBusinessFixtures {
  const fixtures = buildGroupBFixtures(context);
  const sourceDigest = sha256(`${context.runId}:product-release`);
  const releaseId = fixtureId(context, "product-release");
  return {
    ...fixtures,
    productReleases: {
      _id: releaseId,
      sourceDigest,
      packVersion: "group-b-fixture",
      status: "draft",
      signedOffBy: null,
      sourceFiles: { "synthetic/group-b-fixture.json": sourceDigest },
      catalog: [{ _id: "synthetic-catalogue" }],
      plans: [{ _id: "fixture-one" }, { _id: "fixture-two" }, { _id: "fixture-three" }],
      promos: [],
      slaRulePack: { fixture: true },
      slaDraftTemplate: "Synthetic authorization fixture only. ".repeat(4),
    },
    productSettings: { _id: "active-product-release", releaseId, sourceDigest },
  };
}

export async function seedGroupBProductFixtures(db: Db, fixtures: GroupBBusinessFixtures): Promise<void> {
  for (const collection of ["productReleases", "productSettings"] as const) {
    await db.collection(collection).replaceOne({ _id: fixtures[collection]._id }, fixtures[collection], { upsert: true });
  }
}

export async function reseedGroupBBusinessFixtures(db: Db, fixtures: GroupBBusinessFixtures): Promise<void> {
  for (const collection of GROUP_B_BUSINESS_COLLECTIONS) {
    await db.collection(collection).replaceOne({ _id: fixtures[collection]._id }, fixtures[collection], { upsert: true });
  }
}

function parseTargetUri(uriValue: string, expected: { database: string; replicaSet: string }): { host: string; port: string; user: string } {
  try {
    const uri = new URL(uriValue);
    const queryNames = [...uri.searchParams.keys()].sort();
    if (uri.protocol !== "mongodb:" || uri.hostname !== "127.0.0.1" || !/^[1-9][0-9]{0,4}$/u.test(uri.port)
      || Number(uri.port) > 65_535 || uri.pathname !== `/${expected.database}`
      || uri.searchParams.get("authSource") !== expected.database
      || uri.searchParams.get("replicaSet") !== expected.replicaSet
      || queryNames.length !== 2 || queryNames[0] !== "authSource" || queryNames[1] !== "replicaSet"
      || !uri.username || !uri.password || uri.hash !== "") {
      throw new Error("group_b_target_identity_invalid");
    }
    return { host: uri.hostname, port: uri.port, user: decodeURIComponent(uri.username) };
  } catch {
    throw new Error("group_b_target_identity_invalid");
  }
}

export function readGroupBTarget(environment: NodeJS.ProcessEnv | Record<string, string | undefined>): GroupBTarget {
  const runId = environment.NITISARA_GROUP_B_RUN_ID ?? "";
  if (!/^[a-z0-9]{8,16}$/u.test(runId)) throw new Error("group_b_run_id_invalid");
  if (environment.MONGODB_URI !== undefined || environment.MONGODB_DB !== undefined) {
    throw new Error("group_b_runtime_environment_conflict");
  }
  const database = `nitisara-group-b-${runId}`;
  const replicaSet = `nitisaraGroupB${runId}`;
  const adminUri = environment.NITISARA_GROUP_B_ADMIN_URI;
  const migratorUri = environment.NITISARA_GROUP_B_MIGRATOR_URI;
  const runtimeUri = environment.NITISARA_GROUP_B_RUNTIME_URI;
  if (!adminUri || !migratorUri || !runtimeUri) throw new Error("group_b_local_target_configuration_required");
  const identities = [adminUri, migratorUri, runtimeUri].map((uri) => parseTargetUri(uri, { database, replicaSet }));
  if (identities.some((identity) => identity.host !== identities[0]?.host || identity.port !== identities[0]?.port)
    || new Set(identities.map((identity) => identity.user)).size !== 3) {
    throw new Error("group_b_local_identity_separation_invalid");
  }
  return {
    runId, database, replicaSet, memberAddress: `${identities[0]!.host}:${identities[0]!.port}`, adminUri, migratorUri, runtimeUri,
    adminUser: identities[0]!.user, migratorUser: identities[1]!.user, runtimeUser: identities[2]!.user,
  };
}

function numericErrorCode(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const value = (error as { code: unknown }).code;
  return typeof value === "number" ? value : null;
}

function categoryForError(code: number | null): string {
  if (code === 13) return "authorization";
  if (code === 121) return "validation";
  if (code === 11000 || code === 11001) return "duplicate-key";
  return "other";
}

function sanitizedValidationDetails(value: unknown, depth = 0): unknown {
  if (depth > 3 || value === null || typeof value !== "object") return null;
  if (Array.isArray(value)) return value.slice(0, 12).map((item) => sanitizedValidationDetails(item, depth + 1));
  const source = value as Record<string, unknown>;
  const allowed = ["operatorName", "propertyName", "consideredType", "missingProperties", "schemaRulesNotSatisfied", "itemsNotSatisfied", "index"];
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    if (!Object.hasOwn(source, key)) continue;
    const item = source[key];
    if (typeof item === "string") {
      if (key === "propertyName" && /^[A-Za-z_$][A-Za-z0-9_$.-]{0,99}$/u.test(item)) result[key] = item;
      else if (key === "operatorName" && /^\$?[A-Za-z][A-Za-z0-9]{0,39}$/u.test(item)) result[key] = item;
      else if (key === "consideredType" && /^(?:missing|object|array|string|bool|date|int|long|double|decimal|null|binData|objectId|regex|timestamp|javascript|javascriptWithScope|minKey|maxKey)$/u.test(item)) result[key] = item;
    }
    else if (Array.isArray(item)) result[key] = item.slice(0, 12).map((entry) => {
      if (typeof entry !== "string") return sanitizedValidationDetails(entry, depth + 1);
      return /^[A-Za-z_$][A-Za-z0-9_$.-]{0,99}$/u.test(entry) ? entry : "[redacted]";
    });
    else if (item !== null && typeof item === "object") result[key] = sanitizedValidationDetails(item, depth + 1);
  }
  return result;
}

function matchingValidatorRule(collection: GroupBCollection, details: unknown): string | null {
  const root = MONGO_SCHEMA_V3_VALIDATORS[collection].$jsonSchema as Record<string, unknown>;
  const stack: unknown[] = Array.isArray(details) ? [...details] : [details];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === null || typeof current !== "object") continue;
    const row = current as Record<string, unknown>;
    const property = typeof row.propertyName === "string" ? row.propertyName : null;
    const operator = typeof row.operatorName === "string" ? row.operatorName : null;
    if (property && operator) {
      const propertySchemas: unknown[] = [root];
      while (propertySchemas.length > 0) {
        const value = propertySchemas.pop();
        if (value === null || typeof value !== "object") continue;
        const schema = value as Record<string, unknown>;
        const properties = schema.properties;
        if (properties !== null && typeof properties === "object" && Object.hasOwn(properties, property)) {
          const definition = (properties as Record<string, unknown>)[property];
          const hasRule = definition !== null && typeof definition === "object" && Object.hasOwn(definition, operator);
          return `${property}.${operator}:${hasRule ? "canonical-rule-present" : "path-needs-review"}`;
        }
        if (properties !== null && typeof properties === "object") propertySchemas.push(...Object.values(properties));
        for (const key of ["items", "additionalProperties", "not"]) {
          const nested = schema[key];
          if (nested !== null && typeof nested === "object") propertySchemas.push(nested);
        }
        for (const key of ["oneOf", "anyOf", "allOf"]) {
          const nested = schema[key];
          if (Array.isArray(nested)) propertySchemas.push(...nested.slice(0, 12));
        }
      }
      return `${property}.${operator}:path-needs-review`;
    }
    for (const key of ["schemaRulesNotSatisfied", "itemsNotSatisfied"]) {
      const nested = row[key];
      if (Array.isArray(nested)) stack.push(...nested.slice(0, 12));
    }
  }
  return null;
}

async function runSuccessfulProbe(
  sequence: number,
  collection: GroupBCollection,
  action: GroupBAction,
  fixtureBuilder: string,
  operation: () => Promise<void>,
): Promise<void> {
  try {
    await operation();
    process.stdout.write(`${JSON.stringify({
      sequence, collection, operationType: action, fixtureBuilder,
      mongoErrorCode: null, errorCategory: "none", errInfoDetails: null, matchingValidatorRule: null,
      result: "PASS",
    })}\n`);
  } catch (error) {
    const code = numericErrorCode(error);
    const details = typeof error === "object" && error !== null && "errInfo" in error
      ? (error as { errInfo?: { details?: unknown } }).errInfo?.details
      : undefined;
    process.stderr.write(`${JSON.stringify({
      sequence, collection, operationType: action, fixtureBuilder, mongoErrorCode: code,
      errorCategory: categoryForError(code),
      errInfoDetails: sanitizedValidationDetails(details),
      matchingValidatorRule: code === 121 ? matchingValidatorRule(collection, details) : null,
    })}\n`);
    throw new Error(`group_b_operation_failed:${sequence}:${collection}:${action}:${categoryForError(code)}`);
  }
}

async function runExpectedAuthorizationDenial(
  sequence: number,
  collection: string,
  operationType: string,
  fixtureBuilder: string,
  operation: () => Promise<unknown>,
): Promise<void> {
  try {
    await operation();
  } catch (error) {
    const code = numericErrorCode(error);
    if (code === 13) {
      process.stdout.write(`${JSON.stringify({
        sequence, collection, operationType, fixtureBuilder, mongoErrorCode: code,
        errorCategory: "authorization", errInfoDetails: null, matchingValidatorRule: null,
        result: "EXPECTED_DENIAL",
      })}\n`);
      return;
    }
    process.stderr.write(`${JSON.stringify({
      sequence, collection, operationType, fixtureBuilder, mongoErrorCode: code,
      errorCategory: categoryForError(code), errInfoDetails: null, matchingValidatorRule: null,
      result: "UNEXPECTED_DENIAL",
    })}\n`);
    throw new Error(`group_b_negative_case_failed:${sequence}:${collection}:${operationType}`);
  }
  process.stderr.write(`${JSON.stringify({
    sequence, collection, operationType, fixtureBuilder, mongoErrorCode: null,
    errorCategory: "none", errInfoDetails: null, matchingValidatorRule: null,
    result: "UNEXPECTEDLY_ALLOWED",
  })}\n`);
  throw new Error(`group_b_unauthorized_operation_allowed:${sequence}:${collection}:${operationType}`);
}

function fixtureForRead(collection: GroupBCollection, fixtures: Record<GroupBInsertCollection, Document>, ownerId: string): Document {
  const fixture = fixtures[collection as GroupBInsertCollection];
  if (!fixture) return {};
  if (collection === "contracts" || collection === "templates" || collection === "billingCheckouts" || collection === "billingSubscriptions" || collection === "contractOperations") {
    return { _id: fixture._id, userId: ownerId };
  }
  return { _id: fixture._id };
}

type UpdateSpec = { method: "updateOne" | "findOneAndUpdate" | "replaceOne"; upsert: boolean };

const UPDATE_SPECS: Record<string, UpdateSpec> = {
  profiles: { method: "updateOne", upsert: true },
  accountDeletions: { method: "updateOne", upsert: true },
  contracts: { method: "updateOne", upsert: false },
  plans: { method: "replaceOne", upsert: true },
  promos: { method: "updateOne", upsert: true },
  billingCheckouts: { method: "updateOne", upsert: true },
  billingSubscriptions: { method: "updateOne", upsert: true },
  billingPaymentStates: { method: "updateOne", upsert: true },
  billingWebhookEvents: { method: "findOneAndUpdate", upsert: true },
  contractOperations: { method: "findOneAndUpdate", upsert: true },
  staffAccess: { method: "findOneAndUpdate", upsert: false },
};

export async function runGroupBPrivilegeMatrix(db: Db, runId: string, ownerId: string): Promise<void> {
  const actionCounts = Object.fromEntries(
    (["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"] as const)
      .map((action) => [action, GROUP_B_PRIVILEGE_MATRIX.filter((tuple) => tuple.action === action).length]),
  );
  assert.deepEqual(actionCounts, { FIND: 15, INSERT: 12, UPDATE: 11, REMOVE: 7, LIST_INDEXES: 8 });
  assert.equal(GROUP_B_PRIVILEGE_MATRIX.length, 53);
  const context = { runId, ownerId };
  const fixtures = buildGroupBFixtures(context);
  let sequence = 0;

  for (const collection of GROUP_B_INSERT_COLLECTIONS) {
    sequence += 1;
    await runSuccessfulProbe(sequence, collection, "INSERT", `buildGroupBFixtures.${collection}`, async () => {
      await db.collection(collection).insertOne(fixtures[collection]);
    });
  }

  for (const tuple of GROUP_B_PRIVILEGE_MATRIX.filter(({ action }) => action !== "INSERT")) {
    sequence += 1;
    const name = tuple.collection;
    const fixture = fixtures[name as GroupBInsertCollection];
    const builder = fixture ? `buildGroupBFixtures.${name}` : "none";
    const collection = db.collection(name);

    if (tuple.action === "FIND") {
      await runSuccessfulProbe(sequence, name, tuple.action, builder, async () => {
        await collection.findOne(fixtureForRead(name, fixtures, ownerId), { projection: { _id: 1 } });
      });
      continue;
    }

    if (tuple.action === "UPDATE") {
      const spec = UPDATE_SPECS[name];
      if (!spec) throw new Error(`group_b_update_spec_missing:${name}`);
      if (name === "staffAccess") {
        await runSuccessfulProbe(sequence, name, tuple.action, builder, async () => {
          await collection.findOneAndUpdate(
            { _id: "staff-access" },
            { $set: { updatedAt: "2026-01-02T03:04:06.000Z" } },
            { returnDocument: "after" },
          );
        });
        continue;
      }
      if (spec.upsert) {
        const upsertContext = { runId: `${runId}-upsert`, ownerId: `upsert-${ownerId}` };
        const upsertFixture = buildGroupBFixtures(upsertContext)[name as GroupBInsertCollection];
        const id = upsertFixture._id;
        if (typeof id !== "string") throw new Error(`group_b_update_fixture_id_invalid:${name}`);
        const insertFields = { ...upsertFixture };
        delete insertFields._id;
        await runSuccessfulProbe(sequence, name, tuple.action, builder, async () => {
          let upserted = false;
          if (spec.method === "replaceOne") {
            const document = { ...upsertFixture, _id: id };
            upserted = (await collection.replaceOne({ _id: id }, document, { upsert: true })).upsertedCount === 1;
          } else if (spec.method === "findOneAndUpdate") {
            upserted = (await collection.findOneAndUpdate(
              { _id: id },
              { $setOnInsert: insertFields },
              { upsert: true, returnDocument: "after" },
            )) !== null;
          } else {
            await collection.updateOne({ _id: id }, { $setOnInsert: insertFields }, { upsert: true });
            upserted = (await collection.findOne({ _id: id }, { projection: { _id: 1 } })) !== null;
          }
          assert.equal(upserted, true, "source-shaped update upsert must insert one valid fixture");
        });
        continue;
      }
      await runSuccessfulProbe(sequence, name, tuple.action, builder, async () => {
        const filter = fixtureForRead(name, fixtures, ownerId);
        const result = await collection.updateOne(filter, { $set: { notes: "updated by local qualification" } });
        assert.equal(result.matchedCount, 1);
      });
      continue;
    }

    if (tuple.action === "REMOVE") {
      await runSuccessfulProbe(sequence, name, tuple.action, builder, async () => {
        const result = await collection.deleteOne(fixtureForRead(name, fixtures, ownerId));
        assert.equal(result.deletedCount, 1);
      });
      continue;
    }

    await runSuccessfulProbe(sequence, name, tuple.action, "none", async () => {
      await collection.listIndexes().toArray();
    });
  }
}

export async function runGroupBSourceOperationProbes(db: Db, runId: string, ownerId: string): Promise<void> {
  const key = `group-b-operation-${runId}`;
  const keyHash = contractIdempotencyHash(ownerId, key);
  if (!keyHash) throw new Error("group_b_source_operation_key_invalid");
  const digest = contractRequestDigest({ title: "qualification contract", runId });
  const now = new Date("2030-01-02T03:04:05.000Z");

  try {
    const claim = await claimContractOperation(db, ownerId, keyHash, digest, now);
    if (claim.kind !== "claimed") throw new Error("group_b_repository_claim_not_created");
    assert.equal(await readContractOperation(db, `other-${ownerId}`, keyHash), null, "contract-operation reads must retain owner scoping");
    let state: "CREATED" | "PDF_GENERATING" | "PDF_READY" | "DB_COMMIT_PENDING" | "COMMITTED" = "CREATED";
    for (const next of ["PDF_GENERATING", "PDF_READY", "DB_COMMIT_PENDING", "COMMITTED"] as const) {
      const updated = await transitionContractOperation(db, {
        id: claim.operation._id,
        userId: ownerId,
        leaseId: claim.leaseId,
        from: state,
        to: next,
        now: new Date(now.getTime() + 1_000),
      });
      assert.equal(updated, true);
      state = next;
    }
    const replay = await claimContractOperation(db, ownerId, keyHash, digest, new Date(now.getTime() + 2_000));
    assert.equal(replay.kind, "committed");
    const conflictingDigest = contractRequestDigest({ title: "changed qualification request", runId });
    const conflict = await claimContractOperation(db, ownerId, keyHash, conflictingDigest, new Date(now.getTime() + 2_000));
    assert.equal(conflict.kind, "conflict");
    process.stdout.write(`${JSON.stringify({
      sequence: 60, phase: "repository-flow", collection: "contractOperations", operationType: "claim-transition-replay",
      fixtureBuilder: "claimContractOperation", mongoErrorCode: null, errorCategory: "none",
      errInfoDetails: null, matchingValidatorRule: null, result: "PASS",
    })}\n`);
  } catch (error) {
    const code = numericErrorCode(error);
    const details = typeof error === "object" && error !== null && "errInfo" in error
      ? (error as { errInfo?: { details?: unknown } }).errInfo?.details
      : undefined;
    process.stderr.write(`${JSON.stringify({
      sequence: 60, phase: "repository-flow", collection: "contractOperations", operationType: "claim-transition-replay",
      fixtureBuilder: "claimContractOperation", mongoErrorCode: code, errorCategory: categoryForError(code),
      errInfoDetails: sanitizedValidationDetails(details),
      matchingValidatorRule: code === 121 ? matchingValidatorRule("contractOperations", details) : null,
    })}\n`);
    throw new Error(`group_b_repository_operation_failed:contractOperations:${categoryForError(code)}`);
  }

  const eventId = `group-b-event-${runId}`;
  const webhookProvider = provider();
  try {
    const first = await claimProviderWebhookEvent(db, webhookProvider, eventId, now);
    assert.equal(first.claimed, true);
    assert.deepEqual(await completeProviderWebhookEvent(db, webhookProvider, eventId, first.leaseId, now), { ok: true, updated: true });
    const duplicate = await claimProviderWebhookEvent(db, webhookProvider, eventId, now);
    assert.equal(duplicate.claimed, false);
    assert.equal("completed" in duplicate && duplicate.completed, true);
    process.stdout.write(`${JSON.stringify({
      sequence: 61, phase: "repository-flow", collection: "billingWebhookEvents", operationType: "claim-complete-replay",
      fixtureBuilder: "claimProviderWebhookEvent", mongoErrorCode: null, errorCategory: "none",
      errInfoDetails: null, matchingValidatorRule: null, result: "PASS",
    })}\n`);
  } catch (error) {
    const code = numericErrorCode(error);
    const details = typeof error === "object" && error !== null && "errInfo" in error
      ? (error as { errInfo?: { details?: unknown } }).errInfo?.details
      : undefined;
    process.stderr.write(`${JSON.stringify({
      sequence: 61, phase: "repository-flow", collection: "billingWebhookEvents", operationType: "claim-complete-replay",
      fixtureBuilder: "claimProviderWebhookEvent", mongoErrorCode: code, errorCategory: categoryForError(code),
      errInfoDetails: sanitizedValidationDetails(details),
      matchingValidatorRule: code === 121 ? matchingValidatorRule("billingWebhookEvents", details) : null,
    })}\n`);
    throw new Error(`group_b_repository_operation_failed:billingWebhookEvents:${categoryForError(code)}`);
  }
}

export async function runGroupBNegativeAuthorization(
  runtimeDb: Db,
  runtimeClient: MongoClient,
  migratorDb: Db,
  adminDb: Db,
  fixtures: GroupBBusinessFixtures,
  runId: string,
  firstSequence = 54,
): Promise<void> {
  let sequence = firstSequence;
  await reseedGroupBBusinessFixtures(adminDb, fixtures);
  for (const collectionName of GROUP_B_BUSINESS_COLLECTIONS) {
    const fixture = fixtures[collectionName];
    const collection = migratorDb.collection(collectionName);
    if (collectionName === "profiles") {
      const profile = await collection.findOne({ _id: fixture._id }, { projection: { _id: 1 } });
      assert.ok(profile, "migrator's profile compatibility read must be scoped to an existing valid fixture");
    } else {
      await runExpectedAuthorizationDenial(sequence++, collectionName, "migrator-find-business-data", `buildGroupBBusinessFixtures.${collectionName}`, () =>
        collection.findOne({ _id: fixture._id }, { projection: { _id: 1 } }));
    }
    await runExpectedAuthorizationDenial(sequence++, collectionName, "migrator-insert-business-data", `buildGroupBBusinessFixtures.${collectionName}`, () =>
      collection.insertOne(fixture));
    await runExpectedAuthorizationDenial(sequence++, collectionName, "migrator-update-business-data", `buildGroupBBusinessFixtures.${collectionName}`, () =>
      collection.replaceOne({ _id: fixture._id }, fixture));
    await runExpectedAuthorizationDenial(sequence++, collectionName, "migrator-remove-business-data", `buildGroupBBusinessFixtures.${collectionName}`, () =>
      collection.deleteOne({ _id: fixture._id }));
  }

  const migrationMarker = await migratorDb.collection("schemaMigrations").findOne({}, { sort: { _id: -1 } });
  assert.ok(migrationMarker, "migrator must be able to read its own schema marker");
  await runExpectedAuthorizationDenial(sequence++, "schemaMigrations", "migrator-update-schema-marker", "schemaMigrations.findOne", () =>
    migratorDb.collection("schemaMigrations").replaceOne({ _id: migrationMarker._id }, migrationMarker));
  await runExpectedAuthorizationDenial(sequence++, "schemaMigrations", "migrator-remove-schema-marker", "schemaMigrations.findOne", () =>
    migratorDb.collection("schemaMigrations").deleteOne({ _id: migrationMarker._id }));

  await runExpectedAuthorizationDenial(sequence++, "schemaMigrations", "runtime-insert-schema-marker", "synthetic-schema-marker", () =>
    runtimeDb.collection("schemaMigrations").insertOne({ _id: new Int32(99), appliedAt: "2030-01-02T03:04:05.000Z" }));
  await runExpectedAuthorizationDenial(sequence++, "schemaMigrations", "runtime-update-schema-marker", "schemaMigrations.findOne", () =>
    runtimeDb.collection("schemaMigrations").replaceOne({ _id: migrationMarker._id }, migrationMarker));
  await runExpectedAuthorizationDenial(sequence++, "schemaMigrations", "runtime-remove-schema-marker", "schemaMigrations.findOne", () =>
    runtimeDb.collection("schemaMigrations").deleteOne({ _id: migrationMarker._id }));

  await runExpectedAuthorizationDenial(sequence++, "contracts", "runtime-create-index", "none", () =>
    runtimeDb.collection("contracts").createIndex({ groupBForbiddenProbe: 1 }, { name: `group_b_forbidden_${runId}` }));
  await runExpectedAuthorizationDenial(sequence++, "contracts", "runtime-collmod", "none", () =>
    runtimeDb.command({ collMod: "contracts", validationAction: "warn" }));
  await runExpectedAuthorizationDenial(sequence++, "groupBForbidden", "runtime-create-collection", "none", () =>
    runtimeDb.createCollection(`group_b_forbidden_${runId}`));
  await runExpectedAuthorizationDenial(sequence++, "contracts", "runtime-drop-collection", "none", () =>
    runtimeDb.dropCollection("contracts"));
  await runExpectedAuthorizationDenial(sequence++, "admin", "runtime-list-databases", "none", () =>
    runtimeClient.db("admin").command({ listDatabases: 1, nameOnly: true }));
  const forbiddenUser = `group-b-forbidden-${runId}`;
  await runExpectedAuthorizationDenial(sequence++, runtimeDb.databaseName, "runtime-create-user", "synthetic-user", () =>
    runtimeDb.command({ createUser: forbiddenUser, pwd: "token-for-test", roles: [] }));
  await runExpectedAuthorizationDenial(sequence++, "nitisara-unapproved", "runtime-cross-database-find", "none", () =>
    runtimeClient.db("nitisara-unapproved").collection("contracts").findOne({ _id: fixtures.contracts._id }));
}

export async function verifyGroupBClients(
  target: GroupBTarget,
  adminClient: MongoClient,
  migratorClient: MongoClient,
  runtimeClient: MongoClient,
): Promise<void> {
  const clients = [adminClient, migratorClient, runtimeClient];
  const names = [adminClient, migratorClient, runtimeClient].map((_client, index) => [target.adminUser, target.migratorUser, target.runtimeUser][index]);
  assert.equal(new Set(names).size, 3, "admin, migrator and runtime identities must be distinct");
  for (let index = 0; index < clients.length; index += 1) {
    await verifyMongoTargetIdentity(clients[index]!, groupBMongoTargetExpectation({
      runId: target.runId,
      databaseName: target.database,
      replicaSetName: target.replicaSet,
      memberAddress: target.memberAddress,
      username: names[index]!,
    }));
  }
}

export async function dropGroupBDatabaseIfOwned(
  adminClient: MongoClient,
  target: GroupBTarget,
  nonce: string,
): Promise<void> {
  await verifyMongoTargetIdentity(adminClient, groupBMongoTargetExpectation({
    runId: target.runId,
    databaseName: target.database,
    replicaSetName: target.replicaSet,
    memberAddress: target.memberAddress,
    username: target.adminUser,
  }));
  const taskDb = adminClient.db(target.database);
  const marker = await taskDb.collection(GROUP_B_OWNERSHIP_MARKER_COLLECTION).findOne({ _id: GROUP_B_OWNERSHIP_MARKER_ID });
  const expected = buildGroupBOwnershipMarker(target, nonce);
  const expectedKeys = Object.keys(expected).sort();
  if (!marker || !isExactOwnershipMarker(marker, expected, expectedKeys)) {
    throw new Error("group_b_cleanup_owner_marker_mismatch");
  }
  await taskDb.dropDatabase();
}

function isExactOwnershipMarker(actual: Document, expected: Document, expectedKeys: string[]): boolean {
  const actualKeys = Object.keys(actual).sort();
  return JSON.stringify(actualKeys) === JSON.stringify(expectedKeys)
    && expectedKeys.every((key) => actual[key] === expected[key]);
}

export async function verifyGroupBCanonicalSchema(migratorDb: Db, runtimeDb: Db): Promise<void> {
  const names = (await migratorDb.listCollections({}, { nameOnly: true }).toArray())
    .map((item) => item.name)
    .filter((name) => !name.startsWith("system.") && name !== GROUP_B_OWNERSHIP_MARKER_COLLECTION)
    .sort();
  assert.deepEqual(names, [...MONGO_SCHEMA_V3_COLLECTIONS]);

  const marker = await migratorDb.collection("schemaMigrations").findOne({}, { sort: { _id: -1 } });
  assert.ok(marker && mongoSchemaVersionIsCurrent(marker._id), "migrator must leave the canonical schema v3 marker");
  for (const name of MONGO_SCHEMA_V3_COLLECTIONS) {
    const info = await migratorDb.listCollections({ name }, { nameOnly: false }).next();
    assert.ok(info?.options && Object.hasOwn(info.options, "validator"), `canonical validator missing: ${name}`);
    assert.equal(info.options.validationLevel, MONGO_SCHEMA_VALIDATION_LEVEL, `validation level mismatch: ${name}`);
    assert.equal(info.options.validationAction, MONGO_SCHEMA_VALIDATION_ACTION, `validation action mismatch: ${name}`);
    assert.ok(mongoValidatorsAreEqual(info.options.validator, MONGO_SCHEMA_V3_VALIDATORS[name]), `canonical validator mismatch: ${name}`);
  }
  assert.equal(await mongoIndexesAreCurrent(runtimeDb), true, "runtime index inspection must match all required schema-v3 indexes");
}

export function qualificationSchemaVersion(): number {
  return MONGO_SCHEMA_VERSION;
}
