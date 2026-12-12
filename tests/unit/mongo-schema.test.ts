import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { BSON, Double, Int32, Long } from "mongodb";
import type { Db, Document } from "mongodb";

import {
  applyMongoSchemaMigration,
  MONGO_CANONICAL_INDEX_INVENTORY,
  MONGO_REQUIRED_INDEXES,
  MONGO_SCHEMA_V3_COLLECTIONS,
  MONGO_SCHEMA_V3_VALIDATORS,
  MONGO_SCHEMA_VERSION,
  mongoIndexesAreCurrent,
  mongoIndexesAreCompatible,
  mongoCollectionIndexesAreCanonical,
  canonicalMongoIndexDefinition,
  mongoSchemaErrorCode,
  mongoSchemaVersionIsCurrent,
  mongoValidatorsAreEqual,
} from "../../src/lib/mongo/schema";

function requiredIndexSnapshot(): Record<string, Document[]> {
  const collections = [...new Set(MONGO_REQUIRED_INDEXES.map(({ collection }) => collection))];
  const snapshot: Record<string, Document[]> = Object.fromEntries(collections.map((collection) => [
    collection,
    [{ name: "_id_", key: { _id: 1 } }],
  ]));
  for (const index of MONGO_REQUIRED_INDEXES) {
    snapshot[index.collection]!.push({ key: index.key, ...index.options });
  }
  return snapshot;
}
import "../support/mongo-schema-crash-recovery";
import { assertFailoverNetworkInspection } from "../support/mongo-schema-multimember-failover";

test("three-container preflight accepts only an isolated labeled bridge and attached runner", () => {
  const networkName = "nitisara-qualification";
  const network = {
    Driver: "bridge",
    Internal: true,
    Labels: { "codex.task": "nitisara-schema-v3-three-container-failover" },
    IPAM: { Config: [{ Subnet: "172.30.0.0/24" }] },
  };
  const runner = {
    HostConfig: { NetworkMode: networkName },
    NetworkSettings: { Networks: { [networkName]: { IPAddress: "172.30.0.2" } } },
  };

  assert.doesNotThrow(() => assertFailoverNetworkInspection(networkName, network, runner, "172.30.0.0/24"));
  assert.doesNotThrow(() => assertFailoverNetworkInspection(networkName, network, runner));
  assert.throws(() => assertFailoverNetworkInspection(networkName, { ...network, Driver: "host" }, runner), /Docker bridge networking/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, { ...network, Internal: false }, runner), /must be internal/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, { ...network, Labels: { "codex.task": "other" } }, runner), /task label/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, {
    ...network,
    IPAM: { Config: [{ Subnet: "fd00::/64" }] },
  }, runner), /IPv4 subnet/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, network, runner, "172.31.0.0/24"), /must match NITISARA_MONGO_FAILOVER_SUBNET/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, network, {
    ...runner,
    NetworkSettings: { Networks: { ...runner.NetworkSettings.Networks, bridge: { IPAddress: "172.17.0.2" } } },
  }), /only the private qualification bridge/);
  assert.throws(() => assertFailoverNetworkInspection(networkName, network, {
    ...runner,
    HostConfig: { NetworkMode: networkName, PortBindings: { "27017/tcp": [{ HostIp: "0.0.0.0", HostPort: "27017" }] } },
  }), /must not publish host ports/);
});

test("canonical schema v3 validators are complete and preserve fixed application identifiers", () => {
  assert.equal(MONGO_SCHEMA_VERSION, 3);
  assert.equal(MONGO_SCHEMA_V3_COLLECTIONS.length, 15);
  assert.deepEqual(MONGO_SCHEMA_V3_COLLECTIONS, [...MONGO_SCHEMA_V3_COLLECTIONS].sort());
  assert.deepEqual(Object.keys(MONGO_SCHEMA_V3_VALIDATORS).sort(), [...MONGO_SCHEMA_V3_COLLECTIONS]);
  assert.deepEqual(MONGO_SCHEMA_V3_VALIDATORS.staffAccess.$jsonSchema.properties?._id, { enum: ["staff-access"] });
  assert.deepEqual(MONGO_SCHEMA_V3_VALIDATORS.productSettings.$jsonSchema.properties?._id, { enum: ["active-product-release"] });
});

test("canonical Mongo validators ignore key order and numeric BSON wrappers but preserve rule types and array order", () => {
  const expected = {
    $jsonSchema: {
      bsonType: "object",
      properties: {
        nested: { bsonType: "string", maxLength: 80 },
        values: { bsonType: ["int", "long"] },
      },
    },
  };
  const reordered = {
    properties: {
      values: { bsonType: ["int", "long"] },
      nested: { maxLength: new Int32(80), bsonType: "string" },
    },
    bsonType: "object",
  };
  assert.equal(mongoValidatorsAreEqual(expected, { $jsonSchema: reordered }), true);
  assert.equal(mongoValidatorsAreEqual(expected, {
    $jsonSchema: { ...reordered, properties: { ...reordered.properties, nested: { ...reordered.properties.nested, bsonType: "int" } } },
  }), false);
  assert.equal(mongoValidatorsAreEqual(expected, {
    $jsonSchema: { ...reordered, properties: { ...reordered.properties, values: { bsonType: ["long", "int"] } } },
  }), false);
  assert.equal(mongoValidatorsAreEqual(expected, {
    $jsonSchema: { ...reordered, properties: { ...reordered.properties, nested: { ...reordered.properties.nested, maxLength: 81 } } },
  }), false);
  assert.equal(mongoValidatorsAreEqual({ at: new Date("2030-01-02T03:04:05.000Z") }, { at: new Date("2030-01-02T03:04:05.000Z") }), true);
  assert.equal(mongoValidatorsAreEqual({ at: new Date("2030-01-02T03:04:05.000Z") }, { at: "2030-01-02T03:04:05.000Z" }), false);
  assert.equal(mongoValidatorsAreEqual(
    { minimum: Long.fromString("9007199254740993") },
    { minimum: Long.fromString("9007199254740992") },
  ), false);
  assert.equal(mongoValidatorsAreEqual({ value: Number.POSITIVE_INFINITY }, { value: Number.NEGATIVE_INFINITY }), false);
});

function schemaDb(
  currentVersion: number | Int32 | Long | null,
  options: {
    failIndex?: string;
    failCollection?: string;
    failCollMod?: string;
    preserveValidatorNumbers?: boolean;
    duplicateVersion?: number;
    invalidProfileSubEnd?: boolean | "tooLong";
    missingOnConflict?: string;
    profileValidationLevel?: string;
    profileValidationAction?: string;
  } = {},
) {
  const events: string[] = [];
  const collections: string[] = [];
  const collectionAttempts: { name: string; options: Document }[] = [];
  const commands: Document[] = [];
  const indexes: { collection: string; keys: object; options: Document }[] = [];
  const compatibilityChecks: { filter: Document; options: Document }[] = [];
  const existingCollections = new Set<string>(currentVersion === 1 ? ["profiles"] : []);
  const validators = new Map<string, Document>();
  const migrationRows: { _id: number | Int32 | Long; appliedAt: string }[] = currentVersion === null
    ? []
    : [{ _id: currentVersion, appliedAt: "2026-01-01T00:00:00.000Z" }];
  const db = {
    async createCollection(name: string, collectionOptions: Document) {
      collectionAttempts.push({ name, options: collectionOptions });
      events.push(`collection:${name}`);
      if (options.failCollection === name) throw new Error("collection creation failed");
      if (existingCollections.has(name)) throw { code: 48 };
      existingCollections.add(name);
      validators.set(name, collectionOptions.validator as Document);
      collections.push(name);
    },
    async command(command: { collMod?: string }) {
      commands.push(command);
      events.push(`collMod:${command.collMod ?? "unknown"}`);
      if (options.failCollMod === command.collMod) throw new Error("collMod failed");
      if (command.collMod && "validator" in command) validators.set(command.collMod, command.validator as Document);
    },
    listCollections({ name }: { name: string }) {
      return {
        async next() {
          return existingCollections.has(name) && options.missingOnConflict !== name
            ? {
              name,
              options: {
                validator: options.preserveValidatorNumbers && validators.has(name)
                  ? BSON.deserialize(BSON.serialize(validators.get(name)!), {
                    bsonRegExp: true,
                    promoteLongs: false,
                    promoteValues: false,
                  })
                  : validators.get(name),
                validationLevel: name === "profiles" ? options.profileValidationLevel ?? "strict" : "strict",
                validationAction: name === "profiles" ? options.profileValidationAction ?? "error" : "error",
              },
            }
            : null;
        },
      };
    },
    collection(name: string) {
      const collectionName = name;
      if (name === "schemaMigrations") {
        return {
          async findOne() {
          return migrationRows.at(-1) ?? null;
          },
          async insertOne(row: { _id: number; appliedAt: string }) {
            events.push(`migration:record:${row._id}`, "migration:record");
            if (!migrationRows.some((existing) => Number(existing._id) === row._id)) migrationRows.push(row);
            if (options.duplicateVersion === row._id) throw { code: new Int32(11000) };
          },
        };
      }
      if (name === "profiles") {
        return {
          async findOne(filter: Document, findOptions: Document) {
            compatibilityChecks.push({ filter, options: findOptions });
            return options.invalidProfileSubEnd ? { _id: "historical-profile" } : null;
          },
          async createIndex(keys: object, indexOptions: Document) {
            const indexName = String(indexOptions.name);
            events.push(`index:${indexName}`);
            indexes.push({ collection: name, keys, options: indexOptions });
            if (indexName === options.failIndex) throw new Error("index creation failed");
          },
        };
      }
      return {
        async createIndex(keys: object, indexOptions: Document) {
          const name = String(indexOptions.name);
          events.push(`index:${name}`);
          indexes.push({ collection: collectionName, keys, options: indexOptions });
          if (name === options.failIndex) throw new Error("index creation failed");
        },
      };
    },
  } as unknown as Db;
  return { db, events, collections, collectionAttempts, commands, indexes, migrationRows, validators, options, existingCollections, compatibilityChecks };
}

function validatorFingerprint(validators: Map<string, Document>): string {
  const snapshot = Object.fromEntries([...validators].sort(([left], [right]) => left.localeCompare(right)));
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

test("schema migration applies validators and indexes before recording its version", async () => {
  const fixture = schemaDb(null);
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.ok(fixture.collections.includes("schemaMigrations"));
  assert.ok(fixture.collections.includes("contracts"));
  assert.ok(fixture.collections.includes("billingWebhookEvents"));
  assert.ok(fixture.collections.includes("contractOperations"));
  assert.deepEqual([...new Set(fixture.collectionAttempts.map(({ name }) => name))].sort(), [
    "accountDeletions", "billingCheckouts", "billingPaymentStates", "billingSubscriptions", "billingWebhookEvents",
    "contractOperations", "contracts", "plans", "productReleases", "productSettings", "profiles", "promos", "schemaMigrations", "staffAccess", "templates",
  ]);
  for (const { options } of fixture.collectionAttempts) {
    assert.equal(options.validationLevel, "strict");
    assert.equal(options.validationAction, "error");
    assert.equal(typeof (options.validator as Document | undefined)?.$jsonSchema, "object");
  }
  const profileV1 = fixture.collectionAttempts.find(({ name }) => name === "profiles")?.options;
  const profileV2 = fixture.commands.find(({ collMod }) => collMod === "profiles");
  assert.equal((profileV1?.validator as Document).$jsonSchema.properties.subEnd, undefined);
  assert.deepEqual((profileV2?.validator as Document).$jsonSchema.properties.subEnd, { bsonType: ["string", "null"], maxLength: 40 });
  assert.deepEqual((profileV2?.validator as Document).$jsonSchema.properties.paidThrough, { bsonType: "string", maxLength: 40 });
  const contractSchema = (fixture.collectionAttempts.find(({ name }) => name === "contracts")?.options.validator as Document).$jsonSchema;
  assert.ok(contractSchema.required.includes("userId"));
  assert.equal(contractSchema.additionalProperties, false);
  const webhookSchema = (fixture.collectionAttempts.find(({ name }) => name === "billingWebhookEvents")?.options.validator as Document).$jsonSchema;
  assert.ok(webhookSchema.required.includes("provider"));
  assert.ok(webhookSchema.required.includes("eventId"));
  assert.ok(webhookSchema.required.includes("attemptCount"));
  assert.deepEqual(webhookSchema.properties.leaseId, { bsonType: "string", maxLength: 36 });
  assert.deepEqual(webhookSchema.properties.leaseUntil, { bsonType: "date" });
  assert.ok(webhookSchema.required.includes("expiresAt"));
  assert.deepEqual(webhookSchema.properties.state.enum, ["processing", "failed", "completed"]);
  assert.deepEqual(fixture.indexes, [
    { collection: "accountDeletions", keys: { queued: 1, requestedAt: 1 }, options: { name: "account_deletion_queue" } },
    { collection: "profiles", keys: { email: 1 }, options: { name: "profiles_email" } },
    { collection: "profiles", keys: { memberSince: -1, _id: -1 }, options: { name: "profiles_member_since_cursor" } },
    { collection: "contracts", keys: { userId: 1, createdAt: -1 }, options: { name: "contracts_user_created" } },
    { collection: "contracts", keys: { "review.requestedAt": -1 }, options: { name: "contracts_review_requested" } },
    { collection: "templates", keys: { userId: 1 }, options: { name: "templates_user" } },
    { collection: "contracts", keys: { userId: 1, createdAt: -1, _id: -1 }, options: { name: "contracts_user_created_cursor" } },
    { collection: "contracts", keys: { "review.requestedAt": -1, _id: -1 }, options: { name: "contracts_review_cursor" } },
    { collection: "templates", keys: { userId: 1, createdAt: -1, _id: -1 }, options: { name: "templates_user_created_cursor" } },
    { collection: "billingCheckouts", keys: { provider: 1, receipt: 1 }, options: { name: "billing_receipt", unique: true, partialFilterExpression: { receipt: { $exists: true } } } },
    { collection: "billingCheckouts", keys: { provider: 1, reference: 1 }, options: { name: "billing_reference", unique: true, partialFilterExpression: { reference: { $exists: true } } } },
    { collection: "billingCheckouts", keys: { userId: 1, status: 1, createdAt: -1, _id: -1 }, options: { name: "billing_history" } },
    { collection: "billingCheckouts", keys: { userId: 1, subscriptionId: 1, paidThrough: -1 }, options: { name: "billing_subscription_receipts" } },
    { collection: "billingSubscriptions", keys: { userId: 1, current: 1 }, options: { name: "billing_current_subscription", unique: true, partialFilterExpression: { current: true } } },
    { collection: "billingSubscriptions", keys: { provider: 1, subscription: 1 }, options: { name: "billing_provider_subscription", unique: true, partialFilterExpression: { subscription: { $exists: true } } } },
    { collection: "billingCheckouts", keys: { userId: 1, status: 1, grantAt: 1, paidThrough: 1 }, options: { name: "billing_grants" } },
    { collection: "billingCheckouts", keys: { promoCode: 1, status: 1 }, options: { name: "billing_promo_reservations" } },
    { collection: "billingCheckouts", keys: { reviewAfter: 1 }, options: { name: "billing_checkout_review" } },
    { collection: "billingWebhookEvents", keys: { expiresAt: 1 }, options: { name: "billing_webhook_event_ttl", expireAfterSeconds: 0 } },
    { collection: "contractOperations", keys: { userId: 1, keyHash: 1 }, options: { name: "contract_operations_owner_key", unique: true } },
    { collection: "contractOperations", keys: { state: 1, updatedAt: 1, _id: 1 }, options: { name: "contract_operations_recovery" } },
    { collection: "contractOperations", keys: { expiresAt: 1 }, options: { name: "contract_operations_ttl", expireAfterSeconds: 0, sparse: true } },
  ]);
  assert.equal(fixture.migrationRows.at(-1)?._id, MONGO_SCHEMA_VERSION);
  assert.ok(fixture.events.indexOf("migration:record:2") < fixture.events.indexOf("collection:contractOperations"));
  for (const name of MONGO_SCHEMA_V3_COLLECTIONS) {
    assert.ok(mongoValidatorsAreEqual(fixture.validators.get(name), MONGO_SCHEMA_V3_VALIDATORS[name]), `${name} must use its canonical v3 validator after migration`);
  }
  assert.deepEqual(fixture.compatibilityChecks, [{
    filter: {
      $or: [
        { subEnd: { $exists: true, $ne: null, $not: { $type: "string" } } },
        { $expr: { $gt: [{ $strLenCP: { $cond: [{ $eq: [{ $type: "$subEnd" }, "string"] }, "$subEnd", ""] } }, 40] } },
      ],
    },
    options: { projection: { _id: 1 }, maxTimeMS: 30_000 },
  }]);
  assert.equal(fixture.events.at(-1), "migration:record");
});

test("schema migration compares validators decoded with value-preserving BSON options", async () => {
  const fixture = schemaDb(null, { preserveValidatorNumbers: true });

  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  const validator = fixture.validators.get("profiles");
  assert.ok(validator);
  let numericIndex = 0;
  const bsonNumbers = (value: unknown): unknown => {
    if (typeof value === "number") {
      const index = numericIndex++ % 3;
      if (index === 0) return new Int32(value);
      if (index === 1) return new Double(value);
      return Long.fromNumber(value);
    }
    if (Array.isArray(value)) return value.map(bsonNumbers);
    if (typeof value === "object" && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, bsonNumbers(item)]));
    }
    return value;
  };
  fixture.validators.set("profiles", bsonNumbers(validator) as Document);
  fixture.migrationRows.splice(0, fixture.migrationRows.length, { _id: 1, appliedAt: "2026-01-01T00:00:00.000Z" });
  fixture.commands.splice(0);

  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.equal(Number(fixture.migrationRows.at(-1)?._id), MONGO_SCHEMA_VERSION);
  assert.equal(fixture.commands.some(({ collMod }) => collMod === "profiles"), false);
  const normalizedValidator = BSON.deserialize(BSON.serialize(fixture.validators.get("profiles")!), {
    promoteLongs: true,
    promoteValues: true,
  });
  assert.deepEqual(
    ((normalizedValidator as Document).$jsonSchema as Document).properties.subEnd,
    { bsonType: ["string", "null"], maxLength: 40 },
  );
});

test("schema validators preserve required fields, ownership, enums, and bounded nested data", async () => {
  const fixture = schemaDb(null);
  await applyMongoSchemaMigration(fixture.db);
  assert.equal(validatorFingerprint(fixture.validators), "cddac1bc15660053e7c83b54970e82c0de78fb35fb44e4dc98b34fa1308b4c97");
  const schemaFor = (name: string) => (fixture.validators.get(name)?.$jsonSchema as Document);
  const requiredByCollection: Record<string, string[]> = {
    schemaMigrations: ["_id", "appliedAt"],
    profiles: ["_id", "email", "first", "last", "phone", "dob", "plan", "acct", "memberSince", "lastActive", "subState", "paidThrough", "prevPlan"],
    accountDeletions: ["_id", "queued", "requestedAt"],
    contracts: ["_id", "userId", "title", "templateId", "templateName", "createdAt", "pa", "pb", "date", "term", "amount", "city", "extra", "notes", "opts", "custom", "sections", "review", "fileStored"],
    plans: ["_id", "name", "price", "period", "limit", "desc", "tag", "tagColor", "features", "builtin"],
    promos: ["_id", "type", "value", "desc", "active", "uses", "startsAt", "expiresAt", "scope", "scopePlans", "maxUses"],
    templates: ["_id", "userId", "name", "intro", "clauses", "createdAt"],
    billingCheckouts: ["_id", "userId", "provider", "cycle", "currency", "amountMinor", "createdAt", "status"],
    billingSubscriptions: ["_id", "userId", "provider", "cycle", "currency", "amountMinor", "planId", "createdAt", "status", "current"],
    billingPaymentStates: ["_id", "revision"],
    billingWebhookEvents: ["_id", "provider", "eventId", "receivedAt", "expiresAt", "state", "attemptCount"],
    contractOperations: ["_id", "userId", "keyHash", "requestDigest", "state", "createdAt", "updatedAt", "attemptCount"],
    productReleases: ["_id", "sourceDigest", "packVersion", "status", "signedOffBy", "sourceFiles", "catalog", "plans", "promos", "slaRulePack", "slaDraftTemplate"],
    productSettings: ["_id", "releaseId", "sourceDigest"],
    staffAccess: ["_id", "admins", "lawyers", "revision", "updatedAt", "updatedBy"],
  };
  for (const [collection, required] of Object.entries(requiredByCollection)) {
    const schema = schemaFor(collection);
    assert.deepEqual(schema.required, required, `${collection} required fields`);
    assert.equal(schema.additionalProperties, false, `${collection} rejects undeclared fields`);
  }

  const profile = schemaFor("profiles").properties as Document;
  assert.deepEqual(profile._id, { bsonType: "string", maxLength: 80 });
  assert.deepEqual(profile.email, { bsonType: "string", maxLength: 320 });
  assert.deepEqual(profile.acct, { enum: ["active", "suspended", "blocked"] });
  assert.deepEqual(profile.subEnd, { bsonType: ["string", "null"], maxLength: 40 });
  assert.deepEqual(profile.billingWriteId, { bsonType: "string" });

  const contracts = schemaFor("contracts").properties as Document;
  assert.deepEqual(contracts.userId, { bsonType: "string", maxLength: 80 });
  assert.deepEqual(contracts.sections, {
    bsonType: "array",
    maxItems: 120,
    items: {
      bsonType: "object",
      required: ["h", "p"],
      additionalProperties: false,
      properties: { h: { bsonType: "string", maxLength: 4000 }, p: { bsonType: "string", maxLength: 4000 } },
    },
  });
  assert.deepEqual(contracts.fileStored, { bsonType: "bool" });
  assert.deepEqual((contracts.opts as Document).required, ["conf", "term", "disp"]);
  assert.equal((contracts.review as Document).additionalProperties, false);
  assert.deepEqual(((contracts.review as Document).properties as Document).status, { enum: ["none", "pending", "reviewed"] });
  assert.deepEqual(((contracts.review as Document).properties as Document).draftDocument, { bsonType: "string", maxLength: 60000 });

  const templates = schemaFor("templates").properties as Document;
  const fields = templates.fields as Document;
  assert.deepEqual(fields.maxItems, 40);
  assert.deepEqual(((fields.items as Document).properties as Document).para, { bsonType: "int", minimum: 0, maximum: 80 });
  assert.deepEqual(((fields.items as Document).properties as Document).type, { enum: ["text", "textarea", "number", "amount", "date", "email", "phone", "dropdown", "radio", "yesno"] });
  assert.equal((templates.settings as Document).additionalProperties, false);

  const checkouts = schemaFor("billingCheckouts").properties as Document;
  assert.deepEqual(checkouts.provider, { enum: ["stripe", "razorpay", "paypal"] });
  assert.deepEqual(checkouts.currency, { enum: ["INR", "USD"] });
  assert.deepEqual(checkouts.amountMinor, { bsonType: ["int", "long"], minimum: 1 });
  assert.deepEqual(checkouts.reversalReason, { enum: ["refund", "dispute", "reversal"] });
  const reversal = (schemaFor("billingPaymentStates").properties as Document).reversal as Document;
  assert.deepEqual(reversal.required, ["reason", "amountMinor", "currency", "at"]);
  assert.equal(reversal.additionalProperties, false);

  const webhook = schemaFor("billingWebhookEvents").properties as Document;
  assert.deepEqual(webhook.state, { enum: ["processing", "failed", "completed"] });
  assert.deepEqual(webhook.attemptCount, { bsonType: ["int", "long"], minimum: 1 });
  assert.deepEqual(webhook.expiresAt, { bsonType: "date" });
  assert.deepEqual(webhook.leaseId, { bsonType: "string", maxLength: 36 });

  const contractOperations = schemaFor("contractOperations").properties as Document;
  assert.deepEqual(contractOperations.keyHash, { bsonType: "string", pattern: "^[a-f0-9]{64}$" });
  assert.deepEqual(contractOperations.requestDigest, { bsonType: "string", pattern: "^[a-f0-9]{64}$" });
  assert.deepEqual(contractOperations.state.enum, ["CREATED", "PDF_GENERATING", "PDF_READY", "OBJECT_UPLOAD_PENDING", "OBJECT_UPLOADED", "DB_COMMIT_PENDING", "COMMITTED", "RECONCILIATION_REQUIRED", "FAILED"]);
  assert.deepEqual(contractOperations.fileKey, { bsonType: "string", maxLength: 180 });
  assert.equal(contractOperations.createdAt.bsonType, "date");
  assert.equal(contractOperations.updatedAt.bsonType, "date");

  const releases = schemaFor("productReleases").properties as Document;
  assert.deepEqual(releases.sourceDigest, { bsonType: "string", pattern: "^[a-f0-9]{64}$" });
  assert.deepEqual(releases.status, { enum: ["draft", "signed_off"] });
  assert.deepEqual(releases.slaDraftTemplate, { bsonType: "string", minLength: 100, maxLength: 100000 });
  const staff = schemaFor("staffAccess").properties as Document;
  assert.deepEqual((staff.admins as Document).uniqueItems, true);
  assert.deepEqual(((staff.admins as Document).items as Document).maxLength, 254);
  assert.deepEqual((schemaFor("productSettings").properties as Document)._id, { enum: ["active-product-release"] });
});

test("an applied schema version is a no-op and a newer version is refused", async () => {
  const current = schemaDb(MONGO_SCHEMA_VERSION);
  assert.equal(await applyMongoSchemaMigration(current.db), "current");
  assert.equal(current.events.length, 0);

  const newer = schemaDb(MONGO_SCHEMA_VERSION + 1);
  await assert.rejects(applyMongoSchemaMigration(newer.db), /mongo_schema_version_newer_than_code/);
  assert.equal(newer.events.length, 0);

  const negative = schemaDb(-1);
  await assert.rejects(applyMongoSchemaMigration(negative.db), /mongo_schema_version_invalid/);
  assert.equal(negative.events.length, 0);
});

test("schema v1 upgrades through v3 for historical profile subscription-end values and contract operations", async () => {
  const fixture = schemaDb(null, { failCollMod: "profiles" });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /collMod failed/);
  assert.equal(Number(fixture.migrationRows.at(-1)?._id), 1);
  assert.equal(((fixture.validators.get("profiles") as Document).$jsonSchema as Document).properties.subEnd, undefined);
  fixture.options.failCollMod = undefined;
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.equal(fixture.migrationRows.at(-1)?._id, MONGO_SCHEMA_VERSION);
  assert.ok(fixture.commands.some(({ collMod }) => collMod === "profiles"));
  assert.ok(fixture.collections.includes("contractOperations"));
  assert.deepEqual(
    ((fixture.validators.get("profiles") as Document).$jsonSchema as Document).properties.subEnd,
    { bsonType: ["string", "null"], maxLength: 40 },
  );
  assert.equal(fixture.events.at(-1), "migration:record");
});

test("schema retry preserves an already-applied v2 profile validator before its version row", async () => {
  const fixture = schemaDb(null);
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  fixture.migrationRows.splice(0, fixture.migrationRows.length);

  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.equal(fixture.migrationRows.at(-1)?._id, MONGO_SCHEMA_VERSION);
  assert.deepEqual(
    ((fixture.validators.get("profiles") as Document).$jsonSchema as Document).properties.subEnd,
    { bsonType: ["string", "null"], maxLength: 40 },
  );
  assert.equal(fixture.commands.filter(({ collMod }) => collMod === "profiles").length, 1);
});

test("schema v2 upgrades an existing v1 validator and restores strict error validation", async () => {
  const fixture = schemaDb(null);
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  const v1Row = fixture.migrationRows.find(({ _id }) => Number(_id) === 1);
  const v1Validator = fixture.collectionAttempts.find(({ name }) => name === "profiles")?.options.validator;
  assert.ok(v1Row && v1Validator);
  fixture.migrationRows.splice(0, fixture.migrationRows.length, v1Row);
  fixture.validators.set("profiles", v1Validator as Document);
  fixture.options.profileValidationLevel = "moderate";
  fixture.options.profileValidationAction = "warn";
  fixture.commands.splice(0);

  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  const upgrade = fixture.commands.find(({ collMod }) => collMod === "profiles");
  assert.ok(upgrade);
  assert.equal(upgrade.validationLevel, "strict");
  assert.equal(upgrade.validationAction, "error");
  assert.deepEqual(((fixture.validators.get("profiles") as Document).$jsonSchema as Document).properties.subEnd, {
    bsonType: ["string", "null"], maxLength: 40,
  });
  assert.ok(fixture.collections.includes("contractOperations"));
});

test("schema v3 migration adds the idempotent contract operation ledger and bounded recovery indexes", async () => {
  const fixture = schemaDb(2);
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.equal(fixture.migrationRows.at(-1)?._id, 3);
  assert.ok(fixture.collections.includes("contractOperations"));
  assert.deepEqual(fixture.indexes.filter(({ collection }) => collection === "contractOperations"), [
    { collection: "contractOperations", keys: { userId: 1, keyHash: 1 }, options: { name: "contract_operations_owner_key", unique: true } },
    { collection: "contractOperations", keys: { state: 1, updatedAt: 1, _id: 1 }, options: { name: "contract_operations_recovery" } },
    { collection: "contractOperations", keys: { expiresAt: 1 }, options: { name: "contract_operations_ttl", expireAfterSeconds: 0, sparse: true } },
  ]);
});

test("a partial schema migration never records the target version", async () => {
  const fixture = schemaDb(null, { failIndex: "contracts_review_cursor" });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /index creation failed/);
  assert.equal(fixture.migrationRows.length, 0);
  assert.notEqual(fixture.events.at(-1), "migration:record");
});

test("schema migration rejects collection errors other than an existing namespace", async () => {
  const fixture = schemaDb(null, { failCollection: "profiles" });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /collection creation failed/);
  assert.equal(fixture.commands.length, 0);
  assert.equal(fixture.migrationRows.length, 0);
});

test("schema migration fails closed when an existing namespace cannot be inspected", async () => {
  const fixture = schemaDb(null, { missingOnConflict: "profiles" });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /mongo_schema_collection_missing:profiles/);
  assert.equal(fixture.commands.length, 0);
  assert.deepEqual(fixture.migrationRows.map(({ _id }) => Number(_id)), [1]);
});

test("schema migration does not replace an unknown existing validator", async () => {
  const fixture = schemaDb(null);
  fixture.validators.set("profiles", { $jsonSchema: { bsonType: "object", properties: { custom: { bsonType: "string" } } } });
  fixture.existingCollections.add("profiles");
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /mongo_schema_validator_conflict:profiles/);
  assert.equal(fixture.commands.some(({ collMod }) => collMod === "profiles"), false);
  assert.equal(fixture.migrationRows.length, 0);
});

test("schema v2 refuses legacy subEnd values with a non-string, non-null BSON type", async () => {
  const fixture = schemaDb(null, { invalidProfileSubEnd: true });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /mongo_profile_sub_end_legacy_type_conflict/);
  assert.equal(Number(fixture.migrationRows.at(-1)?._id), 1);
  assert.equal(fixture.commands.some(({ collMod }) => collMod === "profiles"), false);
  assert.equal(fixture.compatibilityChecks[0]?.options.maxTimeMS, 30_000);
});

test("schema v2 refuses overlong historical subEnd strings before enabling the validator", async () => {
  const fixture = schemaDb(null, { invalidProfileSubEnd: "tooLong" });
  await assert.rejects(applyMongoSchemaMigration(fixture.db), /mongo_profile_sub_end_legacy_type_conflict/);
  assert.equal(Number(fixture.migrationRows.at(-1)?._id), 1);
  assert.equal(fixture.commands.some(({ collMod }) => collMod === "profiles"), false);
});

test("concurrent schema migration attempts are idempotent and record each version once", async () => {
  const fixture = schemaDb(null);
  const results = await Promise.all([
    applyMongoSchemaMigration(fixture.db),
    applyMongoSchemaMigration(fixture.db),
  ]);
  assert.deepEqual(results, ["applied", "applied"]);
  assert.deepEqual(fixture.migrationRows.map(({ _id }) => Number(_id)).sort(), [1, 2, 3]);
  assert.deepEqual(
    ((fixture.validators.get("profiles") as Document).$jsonSchema as Document).properties.subEnd,
    { bsonType: ["string", "null"], maxLength: 40 },
  );
});

test("schema version insert races are accepted only after the winning version is visible", async () => {
  const fixture = schemaDb(null, { duplicateVersion: 1 });
  assert.equal(await applyMongoSchemaMigration(fixture.db), "applied");
  assert.equal(fixture.migrationRows.at(-1)?._id, MONGO_SCHEMA_VERSION);
});

test("runtime schema readiness requires the exact schema version and supports preserved BSON integers", () => {
  assert.equal(mongoSchemaVersionIsCurrent(MONGO_SCHEMA_VERSION), true);
  assert.equal(mongoSchemaVersionIsCurrent(new Int32(MONGO_SCHEMA_VERSION)), true);
  assert.equal(mongoSchemaVersionIsCurrent(Long.fromNumber(MONGO_SCHEMA_VERSION)), true);
  assert.equal(mongoSchemaVersionIsCurrent(null), false);
  assert.equal(mongoSchemaVersionIsCurrent(MONGO_SCHEMA_VERSION + 1), false);
});

test("index readiness rejects missing or behaviorally different required indexes", () => {
  const snapshot = requiredIndexSnapshot();
  assert.equal(mongoIndexesAreCompatible(snapshot), true);

  const missing = structuredClone(snapshot);
  missing.billingWebhookEvents = [];
  assert.equal(mongoIndexesAreCompatible(missing), false);

  const changedUnique = structuredClone(snapshot);
  const receipt = changedUnique.billingCheckouts?.find((index) => index.name === "billing_receipt");
  if (receipt) receipt.unique = false;
  assert.equal(mongoIndexesAreCompatible(changedUnique), false);

  const changedKey = structuredClone(snapshot);
  const ownerIndex = changedKey.contracts?.find((index) => index.name === "contracts_user_created_cursor");
  if (ownerIndex) ownerIndex.key = { userId: 1, createdAt: -1 };
  assert.equal(mongoIndexesAreCompatible(changedKey), false);

  const reordered = structuredClone(snapshot);
  const orderedIndex = reordered.contracts?.find((index) => index.name === "contracts_user_created_cursor");
  if (orderedIndex) orderedIndex.key = { createdAt: -1, userId: 1, _id: -1 };
  assert.equal(mongoIndexesAreCompatible(reordered), false);

  const changedDirection = structuredClone(snapshot);
  const singleField = changedDirection.profiles?.find((index) => index.name === "profiles_email");
  if (singleField) singleField.key = { email: -1 };
  assert.equal(mongoIndexesAreCompatible(changedDirection), false);

  const changedTtl = structuredClone(snapshot);
  const ttl = changedTtl.contractOperations?.find((index) => index.name === "contract_operations_ttl");
  if (ttl) ttl.expireAfterSeconds = 30;
  assert.equal(mongoIndexesAreCompatible(changedTtl), false);

  const changedSparse = structuredClone(snapshot);
  const sparse = changedSparse.contractOperations?.find((index) => index.name === "contract_operations_ttl");
  if (sparse) sparse.sparse = false;
  assert.equal(mongoIndexesAreCompatible(changedSparse), false);

  const changedPartial = structuredClone(snapshot);
  const partial = changedPartial.billingCheckouts?.find((index) => index.name === "billing_receipt");
  if (partial) partial.partialFilterExpression = { receipt: { $exists: false } };
  assert.equal(mongoIndexesAreCompatible(changedPartial), false);

  const changedHidden = structuredClone(snapshot);
  const hidden = changedHidden.contracts?.find((index) => index.name === "contracts_user_created");
  if (hidden) hidden.hidden = true;
  assert.equal(mongoIndexesAreCompatible(changedHidden), false);

  const changedCollation = structuredClone(snapshot);
  const collated = changedCollation.profiles?.find((index) => index.name === "profiles_email");
  if (collated) collated.collation = { locale: "en", strength: 2 };
  assert.equal(mongoIndexesAreCompatible(changedCollation), false);

  const unsupportedOption = structuredClone(snapshot);
  const unsupported = unsupportedOption.contracts?.find((index) => index.name === "contracts_user_created");
  if (unsupported) unsupported.futureMongoOption = true;
  assert.equal(mongoIndexesAreCompatible(unsupportedOption), false);

  const unexpected = structuredClone(snapshot);
  unexpected.contracts?.push({ name: "unapproved_contract_index", key: { updatedAt: -1 } });
  assert.equal(mongoIndexesAreCompatible(unexpected), false);
});

test("index readiness accepts BSON integer metadata returned by value-preserving migration clients", () => {
  const snapshot = requiredIndexSnapshot();
  const doubleSnapshot = requiredIndexSnapshot();
  for (const index of MONGO_REQUIRED_INDEXES) {
    const stored = snapshot[index.collection]!.find((candidate) => candidate.name === index.options.name)!;
    stored.key = Object.fromEntries(Object.entries(index.key).map(([field, direction]) => [field, new Int32(direction as number)]));
    if (typeof index.options.expireAfterSeconds === "number") stored.expireAfterSeconds = new Int32(index.options.expireAfterSeconds);

    const doubleStored = doubleSnapshot[index.collection]!.find((candidate) => candidate.name === index.options.name)!;
    doubleStored.key = Object.fromEntries(Object.entries(index.key).map(([field, direction]) => [field, new Double(direction as number)]));
    if (typeof index.options.expireAfterSeconds === "number") doubleStored.expireAfterSeconds = new Double(index.options.expireAfterSeconds);
  }
  assert.equal(mongoIndexesAreCompatible(snapshot), true);
  assert.equal(mongoIndexesAreCompatible(doubleSnapshot), true);
});

test("index readiness rejects a duplicate expected key pattern with conflicting uniqueness", () => {
  const snapshot = requiredIndexSnapshot();
  const recovery = MONGO_REQUIRED_INDEXES.find((index) => index.options.name === "contract_operations_recovery");
  assert.ok(recovery);
  (snapshot.contractOperations ??= []).push({
    key: recovery.key,
    name: "contract_operations_recovery_conflict",
    unique: true,
  });
  assert.equal(mongoIndexesAreCompatible(snapshot), false);
});

test("canonical index inventory includes every system _id index and only explicitly approved extensions", () => {
  const systemIndexes = MONGO_CANONICAL_INDEX_INVENTORY.filter(({ name }) => name === "_id_");
  assert.equal(systemIndexes.length, MONGO_SCHEMA_V3_COLLECTIONS.length);
  assert.deepEqual(new Set(systemIndexes.map(({ collection }) => collection)), new Set(MONGO_SCHEMA_V3_COLLECTIONS));

  const snapshot = requiredIndexSnapshot();
  const extra = { name: "owner_approved_contract_updated", key: { updatedAt: -1 } };
  const canonicalExtra = canonicalMongoIndexDefinition("contracts", extra);
  assert.ok(canonicalExtra);
  const withExtra = [...(snapshot.contracts ?? []), extra];
  assert.equal(mongoCollectionIndexesAreCanonical("contracts", withExtra), false);
  assert.equal(mongoCollectionIndexesAreCanonical("contracts", withExtra, [...MONGO_CANONICAL_INDEX_INVENTORY, canonicalExtra]), true);

  const reorderedExtra = { ...extra, key: { createdAt: -1, updatedAt: -1 } };
  assert.equal(mongoCollectionIndexesAreCanonical("contracts", [...(snapshot.contracts ?? []), reorderedExtra], [
    ...MONGO_CANONICAL_INDEX_INVENTORY,
    { ...canonicalExtra, key: [["updatedAt", -1], ["createdAt", -1]] },
  ]), false);
});

test("live index readiness reads every required collection and fails closed on missing indexes or store errors", async () => {
  const collections = [...new Set(MONGO_REQUIRED_INDEXES.map(({ collection }) => collection))];
  const snapshot: Record<string, Document[]> = Object.fromEntries(collections.map((name) => [
    name,
    [
      { name: "_id_", key: { _id: 1 } },
      ...MONGO_REQUIRED_INDEXES.filter((index) => index.collection === name)
        .map((index) => ({ key: index.key, ...index.options })),
    ],
  ]));
  const fakeDb = (indexes: Readonly<Record<string, readonly Document[]>>): Db => ({
    collection(name: string) {
      return {
        listIndexes() {
          return { toArray: async () => indexes[name] ?? [] };
        },
      };
    },
  } as unknown as Db);

  assert.equal(await mongoIndexesAreCurrent(fakeDb(snapshot)), true);
  assert.deepEqual(new Set(collections), new Set(Object.keys(snapshot)));

  const missing = structuredClone(snapshot);
  missing.contracts = [];
  assert.equal(await mongoIndexesAreCurrent(fakeDb(missing)), false);
  await assert.rejects(mongoIndexesAreCurrent({
    collection() { throw new Error("database unavailable"); },
  } as unknown as Db), /database unavailable/u);
});

test("schema version decoding rejects fractional, unsafe, and malformed BSON values", async () => {
  for (const value of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    Long.fromString("9007199254740993"),
    { _bsontype: "Int32", value: 2.5 },
    { _bsontype: "Long", toNumber: () => Number.NaN },
    { _bsontype: "Long", toNumber: "2" },
    { value: MONGO_SCHEMA_VERSION },
  ]) {
    assert.equal(mongoSchemaVersionIsCurrent(value), false);
    const invalid = schemaDb(value as number | Int32 | Long);
    await assert.rejects(applyMongoSchemaMigration(invalid.db), /mongo_schema_version_invalid/);
    assert.equal(invalid.events.length, 0);
  }
});

test("schema migration resumes from a BSON-preserved version", async () => {
  const current = schemaDb(new Int32(MONGO_SCHEMA_VERSION));
  assert.equal(await applyMongoSchemaMigration(current.db), "current");
  assert.equal(current.events.length, 0);

  const previous = schemaDb(new Int32(1));
  assert.equal(await applyMongoSchemaMigration(previous.db), "applied");
  assert.equal(previous.migrationRows.at(-1)?._id, MONGO_SCHEMA_VERSION);
});

test("migration error-code checks accept BSON Int32 from value-preserving clients", () => {
  assert.equal(mongoSchemaErrorCode({ code: new Int32(48) }), 48);
  assert.equal(mongoSchemaErrorCode({ code: new Int32(11000) }), 11000);
  assert.equal(mongoSchemaErrorCode({ code: 48 }), 48);
  assert.equal(mongoSchemaErrorCode(new Error("failure")), null);
  for (const error of [undefined, null, 48, "48", {}, { code: null }, { code: "48" },
    { code: Long.fromNumber(11000) }, { code: { _bsontype: "Int32", value: "48" } },
    { code: { _bsontype: "Long", value: 11000 } }]) {
    assert.equal(mongoSchemaErrorCode(error), null);
  }
});
