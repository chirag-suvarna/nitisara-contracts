import assert from "node:assert/strict";
import test from "node:test";
import type { Document, MongoClient } from "mongodb";

import {
  groupBMongoTargetExpectation,
  localMongoFixtureTargetExpectation,
  localStagingMongoTargetExpectation,
  verifyMongoTargetIdentity,
} from "../../scripts/mongo-target-verification";
import {
  buildGroupBOwnershipMarker,
  dropGroupBDatabaseIfOwned,
  GROUP_B_OWNERSHIP_MARKER_COLLECTION,
  readGroupBTarget,
} from "../support/mongo-group-b-qualification";

const localAddress = "127.0.0.1:27128";

function localHello(overrides: Record<string, unknown> = {}): Document {
  return {
    ok: 1,
    setName: "rs0",
    isWritablePrimary: true,
    me: localAddress,
    primary: localAddress,
    hosts: [localAddress],
    passives: [],
    arbiters: [],
    ...overrides,
  };
}

function identityClient(options: {
  databaseName?: string;
  hello?: Document;
  status?: Document;
  helloError?: Error;
  statusError?: Error;
  commands?: Document[];
} = {}): Pick<MongoClient, "db"> {
  return {
    db(name: string) {
      return {
        databaseName: name === "nitisara-staging" && options.databaseName ? options.databaseName : name,
        async command(command: Document) {
          options.commands?.push(command);
          if (Object.hasOwn(command, "hello")) {
            if (options.helloError) throw options.helloError;
            return options.hello ?? localHello();
          }
          if (Object.hasOwn(command, "connectionStatus")) {
            if (options.statusError) throw options.statusError;
            return options.status ?? {
              ok: 1,
              authInfo: { authenticatedUsers: [{ user: "nitisara_staging_migrator", db: "nitisara-staging" }] },
            };
          }
          throw new Error("unexpected_command");
        },
      };
    },
  } as unknown as Pick<MongoClient, "db">;
}

const localExpectation = localStagingMongoTargetExpectation("nitisara_staging_migrator");

test("Mongo target identity accepts only the expected loopback replica set and exact authenticated principal", async () => {
  const commands: Document[] = [];
  await verifyMongoTargetIdentity(identityClient({ commands }), localExpectation);
  assert.deepEqual(commands.map((command) => Object.keys(command)[0]), ["hello", "connectionStatus"]);
});

test("Mongo target identity rejects wrong database and wrong authenticated principal", async () => {
  await assert.rejects(
    verifyMongoTargetIdentity(identityClient({ databaseName: "nitisara-production" }), localExpectation),
    /mongo_target_database_mismatch/u,
  );
  await assert.rejects(
    verifyMongoTargetIdentity(identityClient({ status: {
      ok: 1,
      authInfo: { authenticatedUsers: [{ user: "another-user", db: "nitisara-staging" }] },
    } }), localExpectation),
    /mongo_target_principal_mismatch/u,
  );
});

test("Mongo target identity rejects set, member, primary, seed, and topology mismatches", async () => {
  for (const hello of [
    localHello({ setName: "wrong-set" }),
    localHello({ primary: "127.0.0.1:27129" }),
    localHello({ me: "127.0.0.1:27129" }),
    localHello({ hosts: [] }),
    localHello({ hosts: [localAddress, "127.0.0.1:27129"] }),
    localHello({ hosts: ["database.example.invalid:27017"] }),
    localHello({ hosts: ["127.0.0.1:27129"], me: "127.0.0.1:27129", primary: "127.0.0.1:27129" }),
  ]) {
    await assert.rejects(
      verifyMongoTargetIdentity(identityClient({ hello }), localExpectation),
      /mongo_target_topology_mismatch/u,
    );
  }
});

test("Mongo target identity reports safe failures for hello, connection identity, and invalid expectations", async () => {
  await assert.rejects(
    verifyMongoTargetIdentity(identityClient({ helloError: new Error("private server detail") }), localExpectation),
    (error: unknown) => error instanceof Error && error.message === "mongo_target_hello_failed" && !error.message.includes("private"),
  );
  await assert.rejects(
    verifyMongoTargetIdentity(identityClient({ statusError: new Error("private auth detail") }), localExpectation),
    (error: unknown) => error instanceof Error && error.message === "mongo_target_connection_identity_check_failed" && !error.message.includes("private"),
  );
  await assert.rejects(
    verifyMongoTargetIdentity(identityClient(), { ...localExpectation, seedAddresses: ["127.0.0.1:27129"] }),
    /mongo_target_expectation_invalid/u,
  );
});

test("Mongo test-fixture identity accepts only the run-owned loopback or private bridge topology and no authenticated users", async () => {
  const loopbackAddress = "127.0.0.1:29123";
  const loopbackTarget = localMongoFixtureTargetExpectation({
    runId: "a".repeat(12),
    databaseName: "nitisara_schema_v3_before_ddl_12345678",
    replicaSetName: "rs0",
    seedAddresses: [loopbackAddress],
    memberAddresses: [loopbackAddress],
  });
  await verifyMongoTargetIdentity(identityClient({
    hello: localHello({
      setName: "rs0",
      me: loopbackAddress,
      primary: loopbackAddress,
      hosts: [loopbackAddress],
    }),
    status: { ok: 1, authInfo: { authenticatedUsers: [] } },
  }), loopbackTarget);

  const runId = "b".repeat(32);
  const addresses = [0, 1, 2].map((index) => "nitisara-rs3-" + runId + "-member-" + index + ":27017");
  const bridgeTarget = localMongoFixtureTargetExpectation({
    runId,
    databaseName: "nitisara_schema_v3_rs3_primary_loss_12345678",
    replicaSetName: "nitisaraSchemaV3",
    seedAddresses: addresses,
    memberAddresses: addresses,
  });
  await verifyMongoTargetIdentity(identityClient({
    hello: {
      ok: 1,
      setName: "nitisaraSchemaV3",
      isWritablePrimary: true,
      me: addresses[1],
      primary: addresses[1],
      hosts: addresses,
      passives: [],
      arbiters: [],
    },
    status: { ok: 1, authInfo: { authenticatedUsers: [] } },
  }), bridgeTarget);

  await assert.rejects(verifyMongoTargetIdentity(identityClient({
    hello: {
      ok: 1,
      setName: "nitisaraSchemaV3",
      isWritablePrimary: true,
      me: addresses[1],
      primary: addresses[1],
      hosts: [...addresses.slice(0, 2), "database.example.invalid:27017"],
      passives: [],
      arbiters: [],
    },
    status: { ok: 1, authInfo: { authenticatedUsers: [] } },
  }), bridgeTarget), /mongo_target_topology_mismatch/u);
  await assert.rejects(verifyMongoTargetIdentity(identityClient({
    hello: {
      ok: 1,
      setName: "nitisaraSchemaV3",
      isWritablePrimary: true,
      me: addresses[1],
      primary: addresses[1],
      hosts: addresses,
      passives: [],
      arbiters: [],
    },
    status: { ok: 1, authInfo: { authenticatedUsers: [{ user: "unexpected", db: "admin" }] } },
  }), bridgeTarget), /mongo_target_principal_mismatch/u);
});

function groupBTarget() {
  const runId = "localrun12";
  const database = `nitisara-group-b-${runId}`;
  const replicaSet = `nitisaraGroupB${runId}`;
  const uri = (user: string) => `mongodb://${user}:${"a".repeat(64)}@127.0.0.1:27028/${database}?authSource=${database}&replicaSet=${replicaSet}`;
  return readGroupBTarget({
    NITISARA_GROUP_B_RUN_ID: runId,
    NITISARA_GROUP_B_ADMIN_URI: uri("task-admin"),
    NITISARA_GROUP_B_MIGRATOR_URI: uri("task-migrator"),
    NITISARA_GROUP_B_RUNTIME_URI: uri("task-runtime"),
  });
}

function groupBAdminClient(
  target: ReturnType<typeof groupBTarget>,
  marker: Document | null,
  options: { hosts?: string[]; principal?: string } = {},
) {
  let dropped = false;
  const contents = ["sentinel"];
  const hello: Document = {
    ok: 1,
    setName: target.replicaSet,
    isWritablePrimary: true,
    me: target.memberAddress,
    primary: target.memberAddress,
    hosts: options.hosts ?? [target.memberAddress],
    passives: [],
    arbiters: [],
  };
  const client = {
    db(name: string) {
      return {
        databaseName: name,
        async command(command: Document) {
          if (Object.hasOwn(command, "hello")) return hello;
          if (Object.hasOwn(command, "connectionStatus")) {
            return { ok: 1, authInfo: { authenticatedUsers: [{ user: options.principal ?? target.adminUser, db: target.database }] } };
          }
          throw new Error("unexpected_command");
        },
        collection(name: string) {
          assert.equal(name, GROUP_B_OWNERSHIP_MARKER_COLLECTION);
          return { async findOne() { return marker; } };
        },
        async dropDatabase() {
          dropped = true;
          contents.length = 0;
        },
      };
    },
  } as unknown as MongoClient;
  return { client, get dropped() { return dropped; }, contents };
}

test("Group B cleanup drops only the marker-owned database after verifying target identity", async () => {
  const target = groupBTarget();
  const nonce = "n".repeat(43);
  const fake = groupBAdminClient(target, buildGroupBOwnershipMarker(target, nonce));
  await dropGroupBDatabaseIfOwned(fake.client, target, nonce);
  assert.equal(fake.dropped, true);
  assert.deepEqual(fake.contents, []);
});

test("Group B cleanup preserves database contents when the ownership marker or advertised topology is wrong", async () => {
  const target = groupBTarget();
  const nonce = "n".repeat(43);
  const wrongMarker = buildGroupBOwnershipMarker(target, nonce);
  wrongMarker.runId = "different-run";
  const wrongOwner = groupBAdminClient(target, wrongMarker);
  await assert.rejects(dropGroupBDatabaseIfOwned(wrongOwner.client, target, nonce), /group_b_cleanup_owner_marker_mismatch/u);
  assert.equal(wrongOwner.dropped, false);
  assert.deepEqual(wrongOwner.contents, ["sentinel"]);

  const unexpectedMember = groupBAdminClient(target, buildGroupBOwnershipMarker(target, nonce), {
    hosts: [target.memberAddress, "127.0.0.1:27029"],
  });
  await assert.rejects(dropGroupBDatabaseIfOwned(unexpectedMember.client, target, nonce), /mongo_target_topology_mismatch/u);
  assert.equal(unexpectedMember.dropped, false);
  assert.deepEqual(unexpectedMember.contents, ["sentinel"]);
});

test("Group B cleanup rejects a different authenticated administrator before reading or dropping data", async () => {
  const target = groupBTarget();
  const nonce = "n".repeat(43);
  const fake = groupBAdminClient(target, buildGroupBOwnershipMarker(target, nonce), { principal: "other-admin" });
  await assert.rejects(dropGroupBDatabaseIfOwned(fake.client, target, nonce), /mongo_target_principal_mismatch/u);
  assert.equal(fake.dropped, false);
  assert.deepEqual(fake.contents, ["sentinel"]);
});
