import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { MongoClient, type Db, type Document } from "mongodb";

import {
  localMongoFixtureTargetExpectation,
  verifyMongoTargetIdentity,
} from "../../scripts/mongo-target-verification";
import { applyMongoSchemaMigration, mongoIndexesAreCurrent } from "../../src/lib/mongo/schema";

const RUN_LOCAL_CRASH_TESTS = process.env.NITISARA_RUN_LOCAL_MONGO_CRASH_TESTS === "1";
const MONGO_IMAGE = "mongo:8.0@sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4";
const MONGO_IMAGE_ID = "sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4";
const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXPECTED_COLLECTIONS = [
  "accountDeletions", "billingCheckouts", "billingPaymentStates", "billingSubscriptions",
  "billingWebhookEvents", "contracts", "contractOperations", "plans", "productReleases",
  "productSettings", "profiles", "promos", "schemaMigrations", "staffAccess", "templates",
].sort();

type ChildState = { child: ChildProcess; stdout: string; stderr: string };
type ChildExit = { code: number | null; signal: NodeJS.Signals | null };
type VersionDocument = Document & { _id: number };
type SyntheticProfile = Document & { _id: string; subEnd?: string | null };
type SyntheticOperation = Document & { _id: string };
type DisposableMongo = {
  client: MongoClient;
  containerName: string;
  dataPath: string;
  port: number;
  root: string;
  uri: string;
  runId: string;
  memberAddress: string;
};

function crashFixtureExpectation(mongo: DisposableMongo, databaseName: string) {
  return localMongoFixtureTargetExpectation({
    runId: mongo.runId,
    databaseName,
    replicaSetName: "rs0",
    seedAddresses: [mongo.memberAddress],
    memberAddresses: [mongo.memberAddress],
  });
}

function docker(args: string[]): string {
  return execFileSync("docker", args, {
    cwd: REPOSITORY_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  }).trim();
}

async function unusedLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("local_mongo_test_port_unavailable");
  const { port } = address;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function eventually<T>(label: string, operation: () => Promise<T | null | false>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const result = await operation();
      if (result !== null && result !== false) return result as T;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label}_timed_out`, { cause: lastError });
}

async function connectEventually(uri: string): Promise<MongoClient> {
  return eventually("local_mongo_connection", async () => {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 1_000, connectTimeoutMS: 1_000 });
    try {
      await client.connect();
      return client;
    } catch {
      await client.close().catch(() => undefined);
      return null;
    }
  });
}

async function waitForWritablePrimary(client: MongoClient): Promise<void> {
  await eventually("local_mongo_primary", async () => {
    const hello = await client.db("admin").command({ hello: 1 });
    return hello.isWritablePrimary === true;
  });
}

function inspectContainer(name: string): {
  Id: string;
  State: { Running: boolean; StartedAt: string; ExitCode: number };
  HostConfig: { NetworkMode: string };
  Mounts: { Source: string; Destination: string }[];
  Config: { Cmd: string[] };
} {
  return JSON.parse(docker(["inspect", "--format", "{{json .}}", name])) as {
    Id: string;
    State: { Running: boolean; StartedAt: string; ExitCode: number };
    HostConfig: { NetworkMode: string };
    Mounts: { Source: string; Destination: string }[];
    Config: { Cmd: string[] };
  };
}

async function startDisposableMongo() {
  assert.equal(docker(["image", "inspect", "--format", "{{.Id}}", MONGO_IMAGE]), MONGO_IMAGE_ID);
  const port = await unusedLoopbackPort();
  const token = randomUUID().replaceAll("-", "").slice(0, 12);
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-schema-v3-crash-"));
  const dataPath = path.join(root, "data");
  const containerName = `nitisara-schema-v3-crash-${token}`;
  const uri = `mongodb://127.0.0.1:${port}/?replicaSet=rs0`;
  await mkdir(dataPath);

  try {
    docker([
      "run", "--pull=never", "--detach", "--name", containerName, "--network", "host",
      "--mount", `type=bind,source=${dataPath},target=/data/db`, MONGO_IMAGE,
      "mongod", "--replSet", "rs0", "--bind_ip", "127.0.0.1", "--port", String(port),
      "--setParameter", "enableTestCommands=1",
    ]);

    const container = inspectContainer(containerName);
    assert.equal(container.HostConfig.NetworkMode, "host");
    assert.ok(container.Mounts.some((mount) => mount.Source === dataPath && mount.Destination === "/data/db"));
    assert.ok(container.Config.Cmd?.includes("127.0.0.1"));

    const direct = await connectEventually(`mongodb://127.0.0.1:${port}/?directConnection=true`);
    try {
      await direct.db("admin").command({
        replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: `127.0.0.1:${port}` }] },
      });
    } finally {
      await direct.close();
    }

    const client = await connectEventually(uri);
    await waitForWritablePrimary(client);
    const build = await client.db("admin").command({ buildInfo: 1 });
    const compatibility = await client.db("admin").command({ getParameter: 1, featureCompatibilityVersion: 1 });
    assert.equal(build.version, "8.0.38");
    assert.equal((compatibility.featureCompatibilityVersion as Document).version, "8.0");

    return {
      client,
      containerName,
      dataPath,
      port,
      root,
      uri,
      runId: token,
      memberAddress: "127.0.0.1:" + port,
    } satisfies DisposableMongo;
  } catch (error) {
    try { docker(["rm", "--force", containerName]); } catch { /* only this task-created name */ }
    await removeTaskRoot(root);
    throw error;
  }
}

async function removeTaskRoot(root: string): Promise<void> {
  try {
    docker([
      "run", "--pull=never", "--rm", "--network", "none", "--entrypoint", "/bin/rm",
      "--mount", `type=bind,source=${root},target=/task`, MONGO_IMAGE, "-rf", "/task/data",
    ]);
  } catch { /* the host-owned empty directory can still be removed directly */ }
  await rm(root, { recursive: true, force: true });
}

function startMigrationChild(mongo: DisposableMongo, databaseName: string, barrier: "none" | "create" | "validator" | "marker3" = "none"): ChildState {
  const source = `
    const { MongoClient } = require("mongodb");
    const { localMongoFixtureTargetExpectation, verifyMongoTargetIdentity } = require("./scripts/mongo-target-verification.ts");
    const { applyMongoSchemaMigration } = require("./src/lib/mongo/schema.ts");
    void (async () => {
      const uri = process.env.NITISARA_TEST_MONGO_URI;
      const databaseName = process.env.NITISARA_TEST_MONGO_DB;
      const barrier = process.env.NITISARA_TEST_MONGO_BARRIER;
      const runId = process.env.NITISARA_TEST_MONGO_RUN_ID;
      const memberAddress = process.env.NITISARA_TEST_MONGO_MEMBER;
      if (!uri || !databaseName || !barrier || !runId || !memberAddress) throw new Error("local_mongo_test_arguments_missing");
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 2000 });
      await client.connect();
      const db = client.db(databaseName);
      const target = localMongoFixtureTargetExpectation({
        runId,
        databaseName,
        replicaSetName: "rs0",
        seedAddresses: [memberAddress],
        memberAddresses: [memberAddress],
      });
      try {
        await verifyMongoTargetIdentity(client, target);
      } catch (error) {
        await client.close().catch(() => undefined);
        throw error;
      }
      const pause = async (label) => { console.log(label); await new Promise(() => {}); };
      if (barrier === "create") {
        const createCollection = db.createCollection.bind(db);
        db.createCollection = async (name, options) => {
          if (name === "schemaMigrations") await pause("BARRIER_BEFORE_DDL");
          return createCollection(name, options);
        };
      }
      if (barrier === "validator") {
        const command = db.command.bind(db);
        db.command = async (request, ...args) => {
          if (request.collMod === "profiles") await pause("BARRIER_VALIDATOR_DDL_PENDING");
          return command(request, ...args);
        };
      }
      if (barrier === "marker3") {
        const collection = db.collection.bind(db);
        db.collection = (name, ...args) => {
          const result = collection(name, ...args);
          if (name === "schemaMigrations") {
            const insertOne = result.insertOne.bind(result);
            result.insertOne = async (document, ...insertArgs) => {
              if (document._id === 3) await pause("BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER");
              return insertOne(document, ...insertArgs);
            };
          }
          return result;
        };
      }
      console.log("MIGRATION_PROCESS_CONNECTED");
      try {
        await applyMongoSchemaMigration(db);
        console.log("MIGRATION_PROCESS_COMPLETED");
        await client.close();
      } catch (error) {
        console.error("MIGRATION_PROCESS_FAILED", error instanceof Error ? error.message : String(error));
        await client.close().catch(() => undefined);
        process.exitCode = 1;
      }
    })().catch((error) => {
      console.error("MIGRATION_PROCESS_FAILED", error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
  `;
  const child = spawn(process.execPath, ["-r", "tsx/cjs", "-e", source], {
    cwd: REPOSITORY_ROOT,
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      NODE_ENV: "test",
      COREPACK_ENABLE_NETWORK: "0",
      MISE_AUTO_INSTALL: "0",
      NITISARA_TEST_MONGO_URI: mongo.uri,
      NITISARA_TEST_MONGO_DB: databaseName,
      NITISARA_TEST_MONGO_RUN_ID: mongo.runId,
      NITISARA_TEST_MONGO_MEMBER: mongo.memberAddress,
      NITISARA_TEST_MONGO_BARRIER: barrier,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const state: ChildState = { child, stdout: "", stderr: "" };
  child.stdout?.on("data", (chunk: Buffer) => { state.stdout += chunk.toString("utf8"); });
  child.stderr?.on("data", (chunk: Buffer) => { state.stderr += chunk.toString("utf8"); });
  return state;
}

function waitForOutput(state: ChildState, marker: string, timeoutMs = 20_000): Promise<void> {
  if (state.stdout.includes(marker)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      state.child.stdout?.off("data", check);
      state.child.off("exit", onExit);
      if (error) reject(error);
      else resolve();
    };
    const check = () => { if (state.stdout.includes(marker)) finish(); };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => finish(new Error(
      `migration_child_exited_before_${marker}: code=${code} signal=${signal} stdout=${state.stdout} stderr=${state.stderr}`,
    ));
    const timer = setTimeout(() => finish(new Error(`migration_child_wait_timed_out:${marker}`)), timeoutMs);
    state.child.stdout?.on("data", check);
    state.child.on("exit", onExit);
    check();
  });
}

function waitForExit(state: ChildState, timeoutMs = 10_000): Promise<ChildExit | null> {
  if (state.child.exitCode !== null || state.child.signalCode !== null) {
    return Promise.resolve({ code: state.child.exitCode, signal: state.child.signalCode });
  }
  return new Promise((resolve) => {
    const finish = (result: ChildExit | null) => {
      clearTimeout(timer);
      state.child.off("exit", onExit);
      resolve(result);
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => finish({ code, signal });
    const timer = setTimeout(() => finish(null), timeoutMs);
    state.child.once("exit", onExit);
  });
}

async function killChild(state: ChildState): Promise<ChildExit> {
  const exited = waitForExit(state);
  if (state.child.exitCode === null && state.child.signalCode === null) assert.equal(state.child.kill("SIGKILL"), true);
  const result = await exited;
  assert.ok(result, `migration child did not exit: ${state.stderr}`);
  return result;
}

async function migrationVersions(db: Db): Promise<number[]> {
  const versions = await db.collection<VersionDocument>("schemaMigrations").find({}, { projection: { _id: 1 } }).sort({ _id: 1 }).toArray();
  return versions.map(({ _id }) => typeof _id === "number" ? _id : Number((_id as { toString(): string }).toString()));
}

async function makeVersionTwo(mongo: DisposableMongo, databaseName: string, suffix: string, populateContractOperations = false): Promise<void> {
  const db = mongo.client.db(databaseName);
  await verifyMongoTargetIdentity(mongo.client, crashFixtureExpectation(mongo, databaseName));
  assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
  await applyMongoSchemaMigration(db);
  await db.collection<VersionDocument>("schemaMigrations").deleteOne({ _id: 3 });
  await db.collection("contractOperations").drop();
  const profile = (id: string, subEnd?: string | null): SyntheticProfile => ({
    _id: `${suffix}-${id}`,
    email: `${id}@example.invalid`,
    first: "Synthetic",
    last: "Profile",
    phone: "",
    dob: "",
    plan: "free",
    acct: "active",
    memberSince: "2020-01-01T00:00:00.000Z",
    lastActive: "2020-01-01T00:00:00.000Z",
    subState: "none",
    paidThrough: "",
    prevPlan: "",
    ...(subEnd !== undefined ? { subEnd } : {}),
  });
  await db.collection<SyntheticProfile>("profiles").insertMany([
    profile("absent"),
    profile("null", null),
    profile("string", "2030-01-01T00:00:00.000Z"),
  ]);
  if (populateContractOperations) {
    await db.createCollection("contractOperations");
    const now = new Date();
    const future = new Date(now.getTime() + 86_400_000);
    await db.collection<SyntheticOperation>("contractOperations").insertMany(Array.from({ length: 1_000 }, (_, index) => ({
      _id: `${suffix}-operation-${index}`,
      userId: `${suffix}-user-${index}`,
      keyHash: index.toString(16).padStart(64, "0"),
      requestDigest: "a".repeat(64),
      state: "CREATED",
      createdAt: now,
      updatedAt: now,
      attemptCount: 0,
      expiresAt: future,
    })));
  }
}

async function verifyLegacyProfiles(db: Db, suffix: string): Promise<void> {
  const profiles = await db.collection<SyntheticProfile>("profiles").find({ _id: { $in: [`${suffix}-absent`, `${suffix}-null`, `${suffix}-string`] } }).toArray();
  assert.equal(profiles.length, 3);
  const byId = new Map(profiles.map((profile) => [String(profile._id), profile]));
  assert.equal("subEnd" in byId.get(`${suffix}-absent`)!, false);
  assert.equal(byId.get(`${suffix}-null`)?.subEnd, null);
  assert.equal(byId.get(`${suffix}-string`)?.subEnd, "2030-01-01T00:00:00.000Z");
}

async function verifyFinalSchema(db: Db): Promise<void> {
  assert.deepEqual((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name).sort(), EXPECTED_COLLECTIONS);
  assert.deepEqual(await migrationVersions(db), [1, 2, 3]);
  assert.equal(await mongoIndexesAreCurrent(db), true);
  for (const name of EXPECTED_COLLECTIONS) {
    const info = await db.listCollections({ name }, { nameOnly: false }).next();
    const options = info && "options" in info ? info.options : undefined;
    assert.equal(options?.validationLevel, "strict", `${name} validation level`);
    assert.equal(options?.validationAction, "error", `${name} validation action`);
    assert.ok((options?.validator as Document | undefined)?.$jsonSchema, `${name} JSON schema`);
  }
  await assert.rejects(db.collection<SyntheticOperation>("contractOperations").insertOne({ _id: "synthetic-invalid" }));
}

test("opt-in local MongoDB schema-v3 process-crash and server-restart recovery", { skip: RUN_LOCAL_CRASH_TESTS ? false : "set NITISARA_RUN_LOCAL_MONGO_CRASH_TESTS=1 to run disposable MongoDB crash tests" }, async (t) => {
  const mongo = await startDisposableMongo();
  const admin = mongo.client.db("admin");
  const databaseNames: string[] = [];
  const database = (label: string) => {
    const name = `nitisara_schema_v3_${label}_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
    databaseNames.push(name);
    return name;
  };

  try {
    await t.test("hard process termination before first DDL leaves no marker and a fresh process completes migration", async () => {
      const name = database("before_ddl");
      const db = mongo.client.db(name);
      const child = startMigrationChild(mongo, name, "create");
      await waitForOutput(child, "BARRIER_BEFORE_DDL");
      assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
      assert.deepEqual(await killChild(child), { code: null, signal: "SIGKILL" });
      assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
      assert.deepEqual(await migrationVersions(db), []);
      const retry = startMigrationChild(mongo, name);
      await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
      assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
      await verifyFinalSchema(db);
    });

    await t.test("hard process termination after v1 checkpoint and before profile validator DDL resumes safely", async () => {
      const name = database("validator_pending");
      const db = mongo.client.db(name);
      const child = startMigrationChild(mongo, name, "validator");
      await waitForOutput(child, "BARRIER_VALIDATOR_DDL_PENDING");
      assert.deepEqual(await migrationVersions(db), [1]);
      const profileInfo = await db.listCollections({ name: "profiles" }).next();
      assert.ok(profileInfo && "options" in profileInfo && profileInfo.options?.validator);
      assert.deepEqual(await killChild(child), { code: null, signal: "SIGKILL" });
      assert.deepEqual(await migrationVersions(db), [1]);
      const retry = startMigrationChild(mongo, name);
      await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
      assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
      await verifyFinalSchema(db);
    });

    await t.test("hard process termination during a real MongoDB index build leaves v3 unmarked and retry completes", async () => {
      const name = database("active_index_build");
      const db = mongo.client.db(name);
      await makeVersionTwo(mongo, name, "active-index", true);
      await admin.command({ configureFailPoint: "hangAfterStartingIndexBuild", mode: "alwaysOn" });
      let failpointEnabled = true;
      let child: ChildState | undefined;
      try {
        child = startMigrationChild(mongo, name);
        const entered = await admin.command({ waitForFailPoint: "hangAfterStartingIndexBuild", timesEntered: 1, maxTimeMS: 20_000 });
        assert.equal(entered.ok, 1);
        assert.ok(!child.stdout.includes("MIGRATION_PROCESS_COMPLETED"), "migration must remain blocked inside index-build DDL");
        assert.deepEqual(await migrationVersions(db), [1, 2]);
        assert.deepEqual(await killChild(child), { code: null, signal: "SIGKILL" });
        child = undefined;
        await admin.command({ configureFailPoint: "hangAfterStartingIndexBuild", mode: "off" });
        failpointEnabled = false;
        const retry = startMigrationChild(mongo, name);
        await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
        assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
        await verifyFinalSchema(db);
        await verifyLegacyProfiles(db, "active-index");
      } finally {
        if (child) await killChild(child).catch(() => undefined);
        if (failpointEnabled) await admin.command({ configureFailPoint: "hangAfterStartingIndexBuild", mode: "off" }).catch(() => undefined);
      }
    });

    await t.test("hard process termination after v3 DDL and before final marker preserves indexes and retries", async () => {
      const name = database("marker_pending");
      const db = mongo.client.db(name);
      await makeVersionTwo(mongo, name, "marker-pending");
      const child = startMigrationChild(mongo, name, "marker3");
      await waitForOutput(child, "BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER");
      assert.deepEqual(await migrationVersions(db), [1, 2]);
      assert.equal(await mongoIndexesAreCurrent(db), true);
      assert.deepEqual(await killChild(child), { code: null, signal: "SIGKILL" });
      assert.deepEqual(await migrationVersions(db), [1, 2]);
      assert.equal(await mongoIndexesAreCurrent(db), true);
      const retry = startMigrationChild(mongo, name);
      await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
      assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
      await verifyFinalSchema(db);
      await verifyLegacyProfiles(db, "marker-pending");
    });

    for (let repetition = 1; repetition <= 2; repetition += 1) {
      await t.test(`MongoDB SIGKILL and same-volume container restart during index DDL recovers (repeat ${repetition})`, async () => {
        const name = database(`server_restart_${repetition}`);
        const db = mongo.client.db(name);
        const profileSuffix = `restart-${repetition}`;
        await makeVersionTwo(mongo, name, profileSuffix, true);
        const operationCount = await db.collection<SyntheticOperation>("contractOperations").countDocuments({});
        await admin.command({ configureFailPoint: "hangAfterStartingIndexBuild", mode: "alwaysOn" });
        let child: ChildState | undefined = startMigrationChild(mongo, name);
        let failpointEnabled = true;
        let serverStopped = false;
        try {
          const entered = await admin.command({ waitForFailPoint: "hangAfterStartingIndexBuild", timesEntered: 1, maxTimeMS: 20_000 });
          assert.equal(entered.ok, 1);
          assert.ok(!child.stdout.includes("MIGRATION_PROCESS_COMPLETED"), "migration must remain blocked inside index-build DDL");
          assert.deepEqual(await migrationVersions(db), [1, 2]);

          const before = inspectContainer(mongo.containerName);
          docker(["kill", "--signal", "KILL", mongo.containerName]);
          failpointEnabled = false;
          serverStopped = true;
          const stopped = await eventually("mongodb_container_stopped", async () => {
            const current = inspectContainer(mongo.containerName);
            return current.State.Running ? null : current;
          });
          assert.equal(stopped.State.ExitCode, 137, "MongoDB container must have received SIGKILL");
          const childExit = await waitForExit(child, 8_000);
          if (childExit === null) assert.deepEqual(await killChild(child), { code: null, signal: "SIGKILL" });
          else assert.notEqual(childExit.code, 0, `migration unexpectedly completed through server shutdown: ${child.stdout}`);
          child = undefined;

          docker(["start", mongo.containerName]);
          await waitForWritablePrimary(mongo.client);
          serverStopped = false;
          const restarted = inspectContainer(mongo.containerName);
          assert.equal(restarted.Id, before.Id);
          assert.equal(restarted.State.Running, true);
          assert.notEqual(restarted.State.StartedAt, before.State.StartedAt);
          assert.ok(restarted.Mounts.some((mount) => mount.Source === mongo.dataPath && mount.Destination === "/data/db"));
          const build = await admin.command({ buildInfo: 1 });
          assert.equal(build.version, "8.0.38");
          const compatibility = await admin.command({ getParameter: 1, featureCompatibilityVersion: 1 });
          assert.equal((compatibility.featureCompatibilityVersion as Document).version, "8.0");
          assert.deepEqual(await migrationVersions(db), [1, 2]);
          assert.equal(await db.collection<SyntheticOperation>("contractOperations").countDocuments({}), operationCount);
          await verifyLegacyProfiles(db, profileSuffix);

          const retry = startMigrationChild(mongo, name);
          child = retry;
          await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
          assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
          child = undefined;
          await verifyFinalSchema(db);
          await verifyLegacyProfiles(db, profileSuffix);
          assert.equal(await db.collection<SyntheticOperation>("contractOperations").countDocuments({}), operationCount);
        } finally {
          if (child) await killChild(child).catch(() => undefined);
          if (failpointEnabled) await admin.command({ configureFailPoint: "hangAfterStartingIndexBuild", mode: "off" }).catch(() => undefined);
          if (serverStopped) {
            try {
              docker(["start", mongo.containerName]);
              await waitForWritablePrimary(mongo.client);
            } catch { /* outer cleanup removes only this task-created container */ }
          }
        }
      });
    }
  } finally {
    let cleanupError: unknown;
    for (const name of databaseNames) {
      try {
        if (!/^nitisara_schema_v3_[a-z0-9_]+_[a-f0-9]{8}$/u.test(name)) {
          throw new Error("local_mongo_cleanup_database_name_invalid");
        }
        await verifyMongoTargetIdentity(mongo.client, crashFixtureExpectation(mongo, name));
        await mongo.client.db(name).dropDatabase();
      } catch (error) {
        cleanupError ??= error;
      }
    }
    await mongo.client.close().catch(() => undefined);
    try { docker(["rm", "--force", mongo.containerName]); } catch { /* only this task-created name */ }
    await removeTaskRoot(mongo.root);
    if (cleanupError) throw cleanupError;
  }
});
