import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { Int32, MongoClient } from "mongodb";

import { applyMongoSchemaMigration, MONGO_SCHEMA_VERSION, mongoSchemaVersionIsCurrent } from "../../src/lib/mongo/schema";
import { mongoMigrationOptions } from "../../src/lib/mongo/options";
import {
  buildGroupBFixtures,
  buildGroupBBusinessFixtures,
  buildGroupBOwnershipMarker,
  dropGroupBDatabaseIfOwned,
  GROUP_B_OWNERSHIP_MARKER_COLLECTION,
  GROUP_B_INSERT_COLLECTIONS,
  GROUP_B_BUSINESS_COLLECTIONS,
  GROUP_B_PRIVILEGE_MATRIX,
  readGroupBTarget,
  runGroupBNegativeAuthorization,
  runGroupBPrivilegeMatrix,
  runGroupBSourceOperationProbes,
  seedGroupBProductFixtures,
  verifyGroupBCanonicalSchema,
  verifyGroupBClients,
} from "../support/mongo-group-b-qualification";

const enabled = process.env.NITISARA_RUN_GROUP_B === "1";

test("Group B fixtures are deterministic, complete, and preserve validator-required identifiers and BSON types", () => {
  const context = { runId: "localrun12", ownerId: "group-b-owner-localrun12" };
  const first = buildGroupBFixtures(context);
  const second = buildGroupBFixtures(context);
  assert.deepEqual(Object.keys(first).sort(), [...GROUP_B_INSERT_COLLECTIONS].sort());
  assert.deepEqual(first, second);
  assert.equal(first.profiles._id, context.ownerId);
  assert.equal(first.accountDeletions._id, context.ownerId);
  assert.equal(first.contracts.userId, context.ownerId);
  assert.equal(first.templates.userId, context.ownerId);
  assert.equal(first.staffAccess._id, "staff-access");
  assert.ok(first.billingCheckouts.amountMinor instanceof Int32);
  assert.ok(first.billingPaymentStates.revision instanceof Int32);
  assert.ok(first.billingWebhookEvents.receivedAt instanceof Date);
  assert.ok(first.contractOperations.createdAt instanceof Date);
  assert.match(String(first.contractOperations.keyHash), /^[a-f0-9]{64}$/u);

  const business = buildGroupBBusinessFixtures(context);
  assert.deepEqual(Object.keys(business).sort(), [...GROUP_B_BUSINESS_COLLECTIONS].sort());
  assert.match(String(business.productReleases.sourceDigest), /^[a-f0-9]{64}$/u);
  assert.ok(String(business.productReleases.slaDraftTemplate).length >= 100);
  assert.equal(business.productSettings._id, "active-product-release");
});

test("Group B privilege proposal has the exact 53 collection/action tuples", () => {
  const counts = Object.fromEntries(
    (["FIND", "INSERT", "UPDATE", "REMOVE", "LIST_INDEXES"] as const)
      .map((action) => [action, GROUP_B_PRIVILEGE_MATRIX.filter((row) => row.action === action).length]),
  );
  assert.deepEqual(counts, { FIND: 15, INSERT: 12, UPDATE: 11, REMOVE: 7, LIST_INDEXES: 8 });
  assert.equal(GROUP_B_PRIVILEGE_MATRIX.length, 53);
  assert.equal(GROUP_B_BUSINESS_COLLECTIONS.length, 14);
});

test("Group B target configuration accepts only distinct identities on one loopback task database", () => {
  const runId = "localrun12";
  const database = `nitisara-group-b-${runId}`;
  const replicaSet = `nitisaraGroupB${runId}`;
  const uri = (user: string) => `mongodb://${user}:${"a".repeat(64)}@127.0.0.1:27028/${database}?authSource=${database}&replicaSet=${replicaSet}`;
  const target = readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  });
  assert.equal(target.database, database);
  assert.equal(target.replicaSet, replicaSet);
  assert.equal(target.memberAddress, "127.0.0.1:27028");
  assert.deepEqual(new Set([target.adminUser, target.migratorUser, target.runtimeUser]).size, 3);
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
    MONGODB_URI: "mongodb://runtime-secret-token-for-test@example.invalid/production",
  }), /group_b_runtime_environment_conflict/u);
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin").replace("127.0.0.1", "example.invalid"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  }), (error: unknown) => error instanceof Error && error.message === "group_b_target_identity_invalid"
    && !error.message.includes("a".repeat(64)));
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin").replace(`authSource=${database}`, `authSource=${database}-other`),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  }), /group_b_target_identity_invalid/u);
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin").replace(`replicaSet=${replicaSet}`, "replicaSet=wrong"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  }), /group_b_target_identity_invalid/u);
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-admin"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  }), /group_b_local_identity_separation_invalid/u);
  assert.throws(() => readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
    MONGODB_DB: "",
  }), /group_b_runtime_environment_conflict/u);
});

test("Group B exact runtime privilege matrix against an isolated local replica set", { skip: !enabled }, async (context) => {
  const target = readGroupBTarget(process.env);
  const options = mongoMigrationOptions();
  const adminClient = new MongoClient(target.adminUri, options);
  const migratorClient = new MongoClient(target.migratorUri, options);
  const runtimeClient = new MongoClient(target.runtimeUri, options);
  let connected = false;
  let ownershipMarkerCreated = false;
  const cleanupNonce = randomBytes(32).toString("base64url");

  try {
    try {
      await Promise.all([adminClient.connect(), migratorClient.connect(), runtimeClient.connect()]);
    } catch {
      throw new Error("group_b_local_connection_failed");
    }
    connected = true;
    await verifyGroupBClients(target, adminClient, migratorClient, runtimeClient);

    const adminDb = adminClient.db(target.database);
    assert.equal(adminDb.databaseName, target.database);
    const existing = await adminDb.listCollections({}, { nameOnly: true }).toArray();
    assert.equal(existing.length, 0, "the unique Group B task database must be empty before the first write");

    await adminDb.createCollection(GROUP_B_OWNERSHIP_MARKER_COLLECTION);
    await adminDb.collection(GROUP_B_OWNERSHIP_MARKER_COLLECTION).insertOne(buildGroupBOwnershipMarker(target, cleanupNonce));
    ownershipMarkerCreated = true;

    const migratorDb = migratorClient.db(target.database);
    await verifyGroupBClients(target, adminClient, migratorClient, runtimeClient);
    assert.equal(await applyMongoSchemaMigration(migratorDb), "applied");
    assert.equal(await applyMongoSchemaMigration(migratorDb), "current");
    const migrationMarker = await migratorDb.collection("schemaMigrations").findOne({}, { sort: { _id: -1 } });
    assert.ok(migrationMarker && mongoSchemaVersionIsCurrent(migrationMarker._id));
    assert.equal(MONGO_SCHEMA_VERSION, 3);
    await verifyGroupBCanonicalSchema(migratorDb, runtimeClient.db(target.database));

    const ownerId = `group-b-owner-${target.runId}`;
    const fixtures = buildGroupBBusinessFixtures({ runId: target.runId, ownerId });
    await seedGroupBProductFixtures(adminDb, fixtures);

    // The helper inserts all twelve individually and stops at the first precise diagnostic.
    // It runs the 53 exact collection/action tuples only after those inserts succeed.
    await runGroupBPrivilegeMatrix(runtimeClient.db(target.database), target.runId, ownerId);
    await runGroupBNegativeAuthorization(
      runtimeClient.db(target.database), runtimeClient, migratorDb, adminDb, fixtures, target.runId,
    );
    await runGroupBSourceOperationProbes(runtimeClient.db(target.database), target.runId, ownerId);
    context.diagnostic("Group B local target identity, schema-v3 validators/indexes, 53 privilege tuples, repository operation probes, and negative authorization cases completed.");
  } finally {
    try {
      if (connected && ownershipMarkerCreated) {
        await dropGroupBDatabaseIfOwned(adminClient, target, cleanupNonce);
      }
    } finally {
      await Promise.allSettled([adminClient.close(), migratorClient.close(), runtimeClient.close()]);
    }
  }
});
