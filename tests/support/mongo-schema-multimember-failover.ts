import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { lookup } from "node:dns/promises";
import { connect as connectTcp, isIP } from "node:net";
import { hostname as getSystemHostname } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { MongoClient, ReadConcern, type Db, type Document } from "mongodb";

import { mongoMigrationOptions } from "../../src/lib/mongo/options";
import {
  localMongoFixtureTargetExpectation,
  verifyMongoTargetIdentity,
} from "../../scripts/mongo-target-verification";
import {
  applyMongoSchemaMigration,
  MONGO_REQUIRED_INDEXES,
  mongoIndexesAreCurrent,
  mongoSchemaErrorCode,
} from "../../src/lib/mongo/schema";

const RUN_LOCAL_FAILOVER_TESTS = process.env.NITISARA_RUN_LOCAL_MONGO_FAILOVER_TESTS === "1";
const MONGO_IMAGE = "mongo:8.0@sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4";
const MONGO_IMAGE_ID = "sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4";
const REPLICA_SET_NAME = "nitisaraSchemaV3";
const TASK_LABEL = "nitisara-schema-v3-three-container-failover";
const MONGO_PORT = 27_017;
const EXPECTED_MONGO_VERSION = "8.0.38";
const EXPECTED_FEATURE_COMPATIBILITY_VERSION = "8.0";
const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EXPECTED_COLLECTIONS = [
  "accountDeletions", "billingCheckouts", "billingPaymentStates", "billingSubscriptions",
  "billingWebhookEvents", "contracts", "contractOperations", "plans", "productReleases",
  "productSettings", "profiles", "promos", "schemaMigrations", "staffAccess", "templates",
].sort();

type Member = {
  index: number;
  runId: string;
  containerName: string;
  containerId: string;
  volumeName: string;
  volumeCreateReturned: boolean;
  host: string;
  port: number;
};
type ChildState = { child: ChildProcess; stdout: string; stderr: string };
type ChildExit = { code: number | null; signal: NodeJS.Signals | null };
type TestDocument = Document & { _id: string | number };
type MemberStatus = Document & { name: string; state: number; stateStr: string; health: number };
type ReplicaStatus = Document & { term: unknown; members: MemberStatus[] };
type ContainerInspection = {
  Id: string;
  State: { Running: boolean; StartedAt: string; ExitCode: number };
  Config: { Hostname: string; Labels?: Record<string, string> | null };
  HostConfig: { NetworkMode: string; PortBindings?: Record<string, { HostIp: string; HostPort: string }[] | null> };
  Mounts: { Type: string; Name?: string; Source: string; Destination: string }[];
  NetworkSettings: { Networks: Record<string, { IPAddress: string }> };
};
type NetworkInspection = {
  Driver: string;
  Internal: boolean;
  Labels: Record<string, string> | null;
  IPAM?: { Config?: { Subnet?: string }[] };
};
type VolumeInspection = { Name: string; Driver: string; Labels?: Record<string, string> | null };
type ReplicaSet = {
  runId: string;
  networkName: string;
  runnerContainerName: string;
  members: Member[];
  uri: string;
  client: MongoClient;
};

function failoverFixtureExpectation(replica: ReplicaSet, databaseName: string) {
  const memberAddresses = replica.members.map(({ host }) => host);
  return localMongoFixtureTargetExpectation({
    runId: replica.runId,
    databaseName,
    replicaSetName: REPLICA_SET_NAME,
    seedAddresses: memberAddresses,
    memberAddresses,
  });
}
type PrimarySnapshot = {
  primaryHost: string;
  term: number;
  memberStates: { host: string; state: string; health: number }[];
};

export function assertFailoverNetworkInspection(
  networkName: string,
  network: NetworkInspection,
  runner: Pick<ContainerInspection, "HostConfig" | "NetworkSettings">,
  expectedSubnet?: string,
): void {
  assert.equal(network.Driver, "bridge", "the qualification network must use Docker bridge networking");
  assert.equal(network.Internal, true, "the qualification bridge must be internal");
  assert.equal(network.Labels?.["codex.task"], TASK_LABEL, "the bridge must have the qualification task label");

  const subnets = (network.IPAM?.Config ?? [])
    .map(({ Subnet }) => Subnet)
    .filter((subnet): subnet is string => typeof subnet === "string" && subnet.length > 0);
  assert.ok(subnets.length > 0, "the qualification bridge must have an inspected subnet");
  assert.ok(subnets.some((subnet) => isIP(subnet.split("/")[0] ?? "") === 4), "the qualification bridge must have an IPv4 subnet");
  if (expectedSubnet !== undefined) {
    assert.ok(expectedSubnet.length > 0, "the expected bridge subnet must not be blank");
    assert.ok(subnets.includes(expectedSubnet), "the qualification bridge must match NITISARA_MONGO_FAILOVER_SUBNET");
  }

  assert.deepEqual(Object.keys(runner.NetworkSettings.Networks).sort(), [networkName], "the Node runner must use only the private qualification bridge");
  assert.equal(isIP(runner.NetworkSettings.Networks[networkName]?.IPAddress ?? ""), 4, "the Node runner must have an IPv4 address on the private bridge");
  const publishedPorts = Object.values(runner.HostConfig.PortBindings ?? {}).flatMap((bindings) => bindings ?? []);
  assert.equal(publishedPorts.length, 0, "the Node runner must not publish host ports");
}

let activeReplicaSet: ReplicaSet | null = null;

function docker(args: string[], timeout = 60_000): string {
  return execFileSync("docker", args, {
    cwd: REPOSITORY_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout,
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
}

async function eventually<T>(label: string, operation: () => Promise<T | null | false>, timeoutMs = 45_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const result = await operation();
      if (result !== null && result !== false) return result as T;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${label}_timed_out`, { cause: lastError });
}

async function connectEventually(uri: string, migrationOptions = false): Promise<MongoClient> {
  return eventually("local_mongo_connection", async () => {
    const options = migrationOptions ? mongoMigrationOptions() : {};
    const client = new MongoClient(uri, {
      ...options,
      serverSelectionTimeoutMS: 1_000,
      connectTimeoutMS: 1_000,
      heartbeatFrequencyMS: 500,
    });
    try {
      await client.connect();
      return client;
    } catch {
      await client.close().catch(() => undefined);
      return null;
    }
  }, 60_000);
}

function inspectContainer(name: string): ContainerInspection {
  return JSON.parse(docker(["inspect", "--format", "{{json .}}", name])) as ContainerInspection;
}

function inspectTaskNetwork(): {
  networkName: string;
  runnerContainerName: string;
  network: NetworkInspection;
  runner: ContainerInspection;
} {
  const networkName = process.env.NITISARA_MONGO_FAILOVER_NETWORK;
  const runnerContainerName = process.env.NITISARA_MONGO_TEST_RUNNER_CONTAINER;
  assert.ok(networkName, "NITISARA_MONGO_FAILOVER_NETWORK must name the owner-created internal bridge");
  assert.ok(runnerContainerName, "NITISARA_MONGO_TEST_RUNNER_CONTAINER must name the isolated Node runner");
  const network = JSON.parse(docker(["network", "inspect", "--format", "{{json .}}", networkName])) as NetworkInspection;
  const runner = inspectContainer(runnerContainerName);
  const expectedSubnet = process.env.NITISARA_MONGO_FAILOVER_SUBNET;
  assert.notEqual(expectedSubnet, "", "NITISARA_MONGO_FAILOVER_SUBNET must be omitted or a non-empty CIDR");
  assertFailoverNetworkInspection(networkName, network, runner, expectedSubnet);
  return { networkName, runnerContainerName, network, runner };
}

function inspectVolume(name: string): VolumeInspection {
  return JSON.parse(docker(["volume", "inspect", "--format", "{{json .}}", name])) as VolumeInspection;
}

function dockerErrorText(error: unknown): string {
  if (typeof error !== "object" || error === null) return String(error);
  const detail = error as { message?: unknown; stderr?: unknown };
  const stderr = Buffer.isBuffer(detail.stderr) ? detail.stderr.toString("utf8") : String(detail.stderr ?? "");
  return `${String(detail.message ?? "")}\n${stderr}`;
}

function createTaskVolume(member: Member): void {
  let volumeExists = false;
  try {
    inspectVolume(member.volumeName);
    volumeExists = true;
  } catch { /* a missing volume is the expected first-run state */ }
  assert.equal(volumeExists, false, `task-owned volume name already exists: ${member.volumeName}`);
  const created = docker([
    "volume", "create",
    "--label", `codex.task=${TASK_LABEL}`,
    "--label", `codex.run=${member.runId}`,
    "--label", `codex.member=${member.index}`,
    member.volumeName,
  ]);
  assert.equal(created, member.volumeName);
  member.volumeCreateReturned = true;
  const inspection = inspectVolume(member.volumeName);
  assert.equal(inspection.Name, member.volumeName);
  assert.equal(inspection.Driver, "local");
  assert.equal(inspection.Labels?.["codex.task"], TASK_LABEL);
  assert.equal(inspection.Labels?.["codex.run"], member.runId);
  assert.equal(inspection.Labels?.["codex.member"], String(member.index));
}

function removeTaskContainer(member: Member): void {
  if (!member.containerId) return;
  let current: ContainerInspection;
  try {
    current = inspectContainer(member.containerName);
  } catch (error) {
    if (/No such (?:object|container):/i.test(dockerErrorText(error))) return;
    throw new Error(`container cleanup inspection failed for ${member.containerName}`, { cause: error });
  }
  if (current.Id !== member.containerId
    || current.Config.Labels?.["codex.task"] !== TASK_LABEL
    || current.Config.Labels?.["codex.run"] !== member.runId
    || current.Config.Labels?.["codex.member"] !== String(member.index)) {
    throw new Error(`container cleanup ownership changed for ${member.containerName}`);
  }
  docker(["rm", "--force", member.containerName]);
}

function removeTaskVolume(member: Member): void {
  if (!member.volumeCreateReturned) return;
  let current: VolumeInspection;
  try {
    current = inspectVolume(member.volumeName);
  } catch (error) {
    if (/no such volume/i.test(dockerErrorText(error))) return;
    throw new Error(`volume cleanup inspection failed for ${member.volumeName}`, { cause: error });
  }
  if (current.Name !== member.volumeName || current.Driver !== "local"
    || current.Labels?.["codex.task"] !== TASK_LABEL
    || current.Labels?.["codex.run"] !== member.runId
    || current.Labels?.["codex.member"] !== String(member.index)) {
    throw new Error(`volume cleanup ownership changed for ${member.volumeName}`);
  }
  docker(["volume", "rm", member.volumeName]);
}

async function cleanupReplicaSet(replica: ReplicaSet): Promise<void> {
  await replica.client.close().catch(() => undefined);
  for (const member of replica.members) {
    try { removeTaskContainer(member); } catch (error) {
      console.error(`MONGO_RS3_CLEANUP_FAILURE container ${member.containerName}: ${error instanceof Error ? error.message : String(error)}`);
    }
    try { removeTaskVolume(member); } catch (error) {
      console.error(`MONGO_RS3_CLEANUP_FAILURE volume ${member.volumeName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

async function startDisposableReplicaSet(): Promise<ReplicaSet> {
  assert.equal(docker(["image", "inspect", "--format", "{{.Id}}", MONGO_IMAGE]), MONGO_IMAGE_ID);
  const { networkName, runnerContainerName } = inspectTaskNetwork();
  const token = randomUUID().replaceAll("-", "");
  const members: Member[] = [];
  let client: MongoClient | undefined;

  try {
    for (let index = 0; index < 3; index += 1) {
      members.push({
        index,
        runId: token,
        containerName: `nitisara-schema-v3-rs3-${token}-member-${index}`,
        containerId: "",
        volumeName: `nitisara-schema-v3-rs3-${token}-data-${index}`,
        volumeCreateReturned: false,
        host: `nitisara-rs3-${token}-member-${index}:${MONGO_PORT}`,
        port: MONGO_PORT,
      });
    }

    for (const member of members) {
      createTaskVolume(member);
      const alias = member.host.slice(0, member.host.indexOf(":"));
      member.containerId = docker([
        "run", "--pull=never", "--detach", "--name", member.containerName,
        "--label", `codex.task=${TASK_LABEL}`,
        "--label", `codex.run=${member.runId}`,
        "--label", `codex.member=${member.index}`,
        "--network", networkName,
        "--network-alias", alias,
        "--mount", `type=volume,source=${member.volumeName},target=/data/db`,
        "--entrypoint", "/bin/bash", MONGO_IMAGE,
        "-lc", `chown -R mongodb:mongodb /data/db && exec gosu mongodb mongod --replSet ${REPLICA_SET_NAME} --bind_ip_all --port ${member.port} --dbpath /data/db --setParameter enableTestCommands=1`,
      ]);
    }

    await Promise.all(members.map((member) => waitForMongod(member)));
    const inspectedMembers = members.map((member) => inspectContainer(member.containerName));
    assert.equal(new Set(inspectedMembers.map(({ Id }) => Id)).size, 3, "MongoDB members must use three distinct containers");
    assert.equal(new Set(members.map(({ volumeName }) => volumeName)).size, 3, "MongoDB members must use three distinct data volumes");
    for (let index = 0; index < members.length; index += 1) {
      const member = members[index]!;
      const inspected = inspectedMembers[index]!;
      assert.equal(inspected.Id, member.containerId);
      assert.equal(inspected.Config.Labels?.["codex.task"], TASK_LABEL);
      assert.equal(inspected.Config.Labels?.["codex.run"], member.runId);
      assert.equal(inspected.HostConfig.NetworkMode, networkName);
      assert.ok(inspected.Mounts.some((mount) => mount.Type === "volume" && mount.Name === member.volumeName && mount.Destination === "/data/db"));
      assert.equal(inspected.State.Running, true);
      assert.equal(Object.values(inspected.HostConfig.PortBindings ?? {}).flatMap((bindings) => bindings ?? []).length, 0, "MongoDB member containers must not publish host ports");
      const bind = docker([
        "exec", member.containerName, "mongosh",
        `mongodb://127.0.0.1:${member.port}/admin?directConnection=true`, "--quiet", "--eval",
        "JSON.stringify(db.adminCommand({ getCmdLineOpts: 1 }).parsed.net)",
      ]);
      const bindOptions = JSON.parse(bind) as { bindIpAll?: boolean; bindIp?: string; port?: number };
      assert.equal(bindOptions.port, member.port);
      assert.ok(
        bindOptions.bindIpAll === true || bindOptions.bindIp === "*",
        `member ${member.index} must listen on its private container interfaces only`,
      );
    }

    for (const source of members) {
      for (const target of members) {
        if (source.index === target.index) continue;
        const reachable = docker([
          "exec", source.containerName, "mongosh",
          `mongodb://${target.host}/admin?directConnection=true&serverSelectionTimeoutMS=5000`,
          "--quiet", "--eval", "db.adminCommand({ ping: 1 }).ok",
        ], 10_000);
        assert.equal(reachable, "1", `member ${source.index} must reach member ${target.index} through the bridge alias`);
      }
    }

    const config = {
      _id: REPLICA_SET_NAME,
      members: members.map((member) => ({ _id: member.index, host: member.host, votes: 1, priority: 1 })),
    };
    docker([
      "exec", members[0]!.containerName, "mongosh",
      `mongodb://127.0.0.1:${members[0]!.port}/admin?directConnection=true`, "--quiet", "--eval",
      `rs.initiate(${JSON.stringify(config)})`,
    ]);

    const uri = `mongodb://${members.map(({ host }) => host).join(",")}/?replicaSet=${REPLICA_SET_NAME}&readPreference=primary`;
    client = await connectEventually(uri, true);
    const replica = { runId: token, networkName, runnerContainerName, members, uri, client };
    await waitForHealthyThree(replica);
    const replicaConfig = await client.db("admin").command({ replSetGetConfig: 1 });
    assert.equal((replicaConfig.config as Document).members instanceof Array
      ? (replicaConfig.config as Document).members.length
      : 0, 3, "the live replica-set config must contain exactly three members");
    for (const member of members) {
      const direct = await connectDirect(member);
      try {
        const build = await direct.db("admin").command({ buildInfo: 1 });
        const compatibility = await direct.db("admin").command({ getParameter: 1, featureCompatibilityVersion: 1 });
        assert.equal(build.version, EXPECTED_MONGO_VERSION);
        assert.equal((compatibility.featureCompatibilityVersion as Document).version, EXPECTED_FEATURE_COMPATIBILITY_VERSION);
        assert.equal((await direct.db("admin").command({ ping: 1 })).ok, 1);
      } finally {
        await direct.close();
      }
    }
    return replica;
  } catch (error) {
    const diagnostics: string[] = [];
    for (const member of members) {
      try { diagnostics.push(`${member.containerName}: ${docker(["logs", "--tail", "40", member.containerName])}`); } catch { /* container may not have started */ }
    }
    if (client) await client.close().catch(() => undefined);
    for (const member of members) {
      try { removeTaskContainer(member); } catch (cleanupError) {
        diagnostics.push(`cleanup container ${member.containerName}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`);
      }
      try { removeTaskVolume(member); } catch (cleanupError) {
        diagnostics.push(`cleanup volume ${member.volumeName}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`);
      }
    }
    throw new Error(`three-container setup failed: ${error instanceof Error ? error.message : String(error)}\n${diagnostics.join("\n")}`, { cause: error });
  }
}

async function connectDirect(member: Member): Promise<MongoClient> {
  const client = new MongoClient(`mongodb://${member.host}/?directConnection=true`, {
    serverSelectionTimeoutMS: 2_000,
    connectTimeoutMS: 2_000,
    readPreference: "secondaryPreferred",
    readConcern: new ReadConcern("majority"),
  });
  await client.connect();
  return client;
}

async function waitForMongod(member: Member): Promise<void> {
  await eventually(`mongod_member_${member.index}_startup`, async () => {
    try {
      const result = docker([
        "exec", member.containerName, "mongosh",
        `mongodb://127.0.0.1:${member.port}/admin?directConnection=true`, "--quiet", "--eval",
        "db.adminCommand({ ping: 1 }).ok",
      ], 2_000);
      return result === "1" ? true : null;
    } catch {
      return null;
    }
  }, 45_000);
}

function assertPinnedQualificationRuntime(): string {
  assert.equal(process.version, "v22.18.0", "the qualification runner must use Node.js 22.18.0");
  const pnpmVersion = execFileSync("pnpm", ["--version"], {
    cwd: REPOSITORY_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, COREPACK_ENABLE_NETWORK: "0", MISE_AUTO_INSTALL: "0" },
  }).trim();
  assert.equal(pnpmVersion, "12.23.0", "the qualification runner must use pnpm 12.23.0");
  return pnpmVersion;
}

async function nodeMongoDetails(member: Member): Promise<{ ping: number; version: string; featureCompatibilityVersion: string }> {
  const client = new MongoClient(`mongodb://${member.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 5_000,
  });
  try {
    await client.connect();
    const admin = client.db("admin");
    const [ping, build, compatibility] = await Promise.all([
      admin.command({ ping: 1 }),
      admin.command({ buildInfo: 1 }),
      admin.command({ getParameter: 1, featureCompatibilityVersion: 1 }),
    ]);
    return {
      ping: Number(ping.ok),
      version: String(build.version),
      featureCompatibilityVersion: String((compatibility.featureCompatibilityVersion as Document).version),
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function runnerTcpConnect(host: string, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = connectTcp({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`runner_tcp_timeout:${host}:${port}`));
    }, 5_000);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function runNetworkPreflight(): Promise<Document> {
  const pnpmVersion = assertPinnedQualificationRuntime();
  assert.equal(docker(["image", "inspect", "--format", "{{.Id}}", MONGO_IMAGE]), MONGO_IMAGE_ID, "the pinned MongoDB image must already be cached");
  const { networkName, runnerContainerName, network, runner } = inspectTaskNetwork();
  const runnerHostnames = new Set([runner.Config.Hostname, runner.Id.slice(0, 12)]);
  assert.ok(runnerHostnames.has(getSystemHostname()), "execute the Node test process inside the inspected runner container");

  const runId = randomUUID().replaceAll("-", "");
  const members: Member[] = Array.from({ length: 3 }, (_, index) => ({
    index,
    runId,
    containerName: `nitisara-schema-v3-preflight-${runId}-member-${index}`,
    containerId: "",
    volumeName: `nitisara-schema-v3-preflight-${runId}-data-${index}`,
    volumeCreateReturned: false,
    host: `nitisara-rs3-${runId}-member-${index}:${MONGO_PORT}`,
    port: MONGO_PORT,
  }));

  try {
    for (const member of members) {
      createTaskVolume(member);
      const alias = member.host.slice(0, member.host.indexOf(":"));
      member.containerId = docker([
        "run", "--pull=never", "--detach", "--name", member.containerName,
        "--label", `codex.task=${TASK_LABEL}`,
        "--label", `codex.run=${member.runId}`,
        "--label", `codex.member=${member.index}`,
        "--network", networkName,
        "--network-alias", alias,
        "--mount", `type=volume,source=${member.volumeName},target=/data/db`,
        "--entrypoint", "/bin/bash", MONGO_IMAGE,
        "-lc", `chown -R mongodb:mongodb /data/db && exec gosu mongodb mongod --bind_ip_all --port ${member.port} --dbpath /data/db --setParameter enableTestCommands=1`,
      ]);
    }

    await Promise.all(members.map((member) => waitForMongod(member)));
    const inspectedMembers = members.map((member) => inspectContainer(member.containerName));
    assert.equal(new Set(inspectedMembers.map(({ Id }) => Id)).size, members.length, "preflight members must use distinct containers");
    assert.equal(new Set(members.map(({ volumeName }) => volumeName)).size, members.length, "preflight members must use distinct persistent volumes");
    const memberAddresses = new Map<number, string>();
    const memberVersions = new Set<string>();
    for (let index = 0; index < members.length; index += 1) {
      const member = members[index]!;
      const inspected = inspectedMembers[index]!;
      assert.equal(inspected.Id, member.containerId);
      assert.equal(inspected.Config.Labels?.["codex.task"], TASK_LABEL);
      assert.equal(inspected.Config.Labels?.["codex.run"], runId);
      assert.equal(inspected.Config.Labels?.["codex.member"], String(member.index));
      assert.equal(inspected.HostConfig.NetworkMode, networkName);
      assert.deepEqual(Object.keys(inspected.NetworkSettings.Networks).sort(), [networkName], "each MongoDB member must use only the private qualification bridge");
      assert.equal(inspected.State.Running, true);
      assert.equal(Object.values(inspected.HostConfig.PortBindings ?? {}).flatMap((bindings) => bindings ?? []).length, 0, "MongoDB members must not publish host ports");
      assert.ok(inspected.Mounts.some((mount) => mount.Type === "volume" && mount.Name === member.volumeName && mount.Destination === "/data/db"));
      const processList = docker(["top", member.containerName, "-eo", "comm"]);
      assert.equal(processList.split("\n").filter((line) => line.trim() === "mongod").length, 1, `member ${member.index} must run exactly one mongod process`);
      const address = inspected.NetworkSettings.Networks[networkName]?.IPAddress;
      assert.equal(isIP(address ?? ""), 4, `member ${member.index} must have an IPv4 address on the private bridge`);
      assert.ok(address);
      memberAddresses.set(member.index, address);

      docker([
        "exec", member.containerName, "/bin/bash", "-lc",
        "for tool in getent timeout mongosh; do command -v \"$tool\" >/dev/null || { echo \"missing_tool:$tool\" >&2; exit 127; }; done",
      ]);
      const listener = JSON.parse(docker([
        "exec", member.containerName, "mongosh",
        `mongodb://127.0.0.1:${member.port}/admin?directConnection=true`, "--quiet", "--eval",
        "JSON.stringify({ net: db.adminCommand({ getCmdLineOpts: 1 }).parsed.net, replication: db.adminCommand({ getCmdLineOpts: 1 }).parsed.replication, ping: db.adminCommand({ ping: 1 }).ok, version: db.adminCommand({ buildInfo: 1 }).version, fcv: db.adminCommand({ getParameter: 1, featureCompatibilityVersion: 1 }).featureCompatibilityVersion.version })",
      ])) as { net: { bindIpAll?: boolean; bindIp?: string; port?: number }; replication?: Document; ping: number; version: string; fcv: string };
      assert.equal(listener.net.port, member.port);
      assert.ok(listener.net.bindIpAll === true || listener.net.bindIp === "*", `member ${member.index} must listen on its private container interface`);
      assert.equal(listener.replication, undefined, "the network preflight must not initialize a replica set");
      assert.equal(listener.ping, 1);
      assert.equal(listener.version, EXPECTED_MONGO_VERSION);
      assert.equal(listener.fcv, EXPECTED_FEATURE_COMPATIBILITY_VERSION);
      memberVersions.add(listener.version);
    }
    assert.equal(memberVersions.size, 1, "all members must report the same MongoDB version");

    for (const source of members) {
      for (const target of members) {
        if (source.index === target.index) continue;
        const targetAlias = target.host.slice(0, target.host.indexOf(":"));
        let resolved: string;
        try {
          resolved = docker(["exec", source.containerName, "getent", "ahostsv4", targetAlias]);
        } catch (error) {
          throw new Error(`member DNS preflight failed member-${source.index} -> member-${target.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
        const resolvedAddresses = new Set(resolved.split("\n").map((line) => line.trim().split(/\s+/)[0]).filter(Boolean));
        const expectedAddress = memberAddresses.get(target.index);
        assert.ok(expectedAddress);
        assert.ok(resolvedAddresses.has(expectedAddress), `member ${source.index} DNS must resolve ${targetAlias} to its inspected bridge address`);
      }
    }

    for (const source of members) {
      for (const target of members) {
        if (source.index === target.index) continue;
        const targetAlias = target.host.slice(0, target.host.indexOf(":"));
        try {
          docker(["exec", source.containerName, "timeout", "6", "bash", "-lc", `exec 3<>/dev/tcp/${targetAlias}/${target.port}`], 8_000);
        } catch (error) {
          throw new Error(`member TCP preflight failed member-${source.index} -> member-${target.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
      }
    }

    const runnerAddress = runner.NetworkSettings.Networks[networkName]?.IPAddress;
    assert.equal(isIP(runnerAddress ?? ""), 4, "the Node runner must have an IPv4 private bridge address");
    assert.ok(runnerAddress);
    const runnerMemberVersions = new Set<string>();
    for (const member of members) {
      const alias = member.host.slice(0, member.host.indexOf(":"));
      let addresses;
      try {
        addresses = await lookup(alias, { all: true, verbatim: true });
      } catch (error) {
        throw new Error(`Node runner DNS preflight failed runner -> member-${member.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      assert.ok(addresses.some(({ address, family }) => family === 4 && address === memberAddresses.get(member.index)), `Node runner DNS must resolve ${alias} to its inspected bridge address`);
      try {
        await runnerTcpConnect(alias, member.port);
      } catch (error) {
        throw new Error(`Node runner TCP preflight failed runner -> member-${member.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      let details: Awaited<ReturnType<typeof nodeMongoDetails>>;
      try {
        details = await nodeMongoDetails(member);
      } catch (error) {
        throw new Error(`Node runner MongoDB handshake failed runner -> member-${member.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      assert.deepEqual(details, {
        ping: 1,
        version: EXPECTED_MONGO_VERSION,
        featureCompatibilityVersion: EXPECTED_FEATURE_COMPATIBILITY_VERSION,
      }, `Node runner MongoDB handshake must pass for member ${member.index}`);
      runnerMemberVersions.add(details.version);
    }
    assert.equal(runnerMemberVersions.size, 1, "the Node runner must observe one consistent MongoDB version");

    for (const source of members) {
      for (const target of members) {
        if (source.index === target.index) continue;
        let reachable: string;
        try {
          reachable = docker([
            "exec", source.containerName, "mongosh",
            `mongodb://${target.host}/admin?directConnection=true&serverSelectionTimeoutMS=5000`,
            "--quiet", "--eval", "db.adminCommand({ ping: 1 }).ok",
          ], 10_000);
        } catch (error) {
          throw new Error(`member MongoDB handshake preflight failed member-${source.index} -> member-${target.index}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
        assert.equal(reachable, "1", `member ${source.index} MongoDB handshake must reach member ${target.index}`);
      }
    }

    return {
      runtime: { node: process.version, pnpm: pnpmVersion },
      networkName,
      networkSubnets: network.IPAM?.Config?.map(({ Subnet }) => Subnet).filter(Boolean) ?? [],
      runnerContainer: { name: runnerContainerName, id: runner.Id, address: runnerAddress },
      members: members.map((member) => ({
        index: member.index,
        name: member.containerName,
        id: member.containerId,
        alias: member.host,
        address: memberAddresses.get(member.index),
        volume: member.volumeName,
      })),
      mongoVersion: EXPECTED_MONGO_VERSION,
      featureCompatibilityVersion: EXPECTED_FEATURE_COMPATIBILITY_VERSION,
      replicaSetInitialized: false,
      migrationsRun: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`INFRASTRUCTURE_PREFLIGHT_BLOCKED: ${message}`, { cause: error });
  } finally {
    const cleanupFailures: string[] = [];
    for (const member of members) {
      try { removeTaskContainer(member); } catch (error) {
        cleanupFailures.push(`container ${member.containerName}: ${error instanceof Error ? error.message : String(error)}`);
      }
      try { removeTaskVolume(member); } catch (error) {
        cleanupFailures.push(`volume ${member.volumeName}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (cleanupFailures.length > 0) {
      throw new Error(`INFRASTRUCTURE_PREFLIGHT_CLEANUP_BLOCKED: ${cleanupFailures.join("; ")}`);
    }
  }
}

async function memberPid(replica: ReplicaSet, member: Member): Promise<number> {
  const inspection = inspectContainer(member.containerName);
  assert.equal(inspection.Id, member.containerId);
  assert.equal(inspection.HostConfig.NetworkMode, replica.networkName);
  const pid = Number(docker(["inspect", "--format", "{{.State.Pid}}", member.containerName]));
  assert.ok(Number.isSafeInteger(pid) && pid > 1, `member-${member.index} must have a live mongod PID`);
  return pid;
}

async function killMember(replica: ReplicaSet, member: Member): Promise<number> {
  const pid = await memberPid(replica, member);
  docker(["kill", "--signal", "KILL", member.containerName]);
  const inspection = inspectContainer(member.containerName);
  assert.equal(inspection.State.Running, false, `member-${member.index} container must stop after SIGKILL`);
  assert.equal(inspection.State.ExitCode, 137, `member-${member.index} container must record SIGKILL exit 137`);
  return pid;
}

async function waitForMemberDown(member: Member): Promise<void> {
  await eventually(`mongod_member_${member.index}_unavailable`, async () => {
    const inspection = inspectContainer(member.containerName);
    return inspection.State.Running ? null : inspection.State.ExitCode === 137;
  }, 15_000);
}

async function restartMember(replica: ReplicaSet, member: Member): Promise<void> {
  const before = inspectContainer(member.containerName);
  assert.equal(before.Id, member.containerId);
  assert.equal(before.HostConfig.NetworkMode, replica.networkName);
  docker(["start", member.containerName]);
  await waitForMongod(member);
}

async function replicaStatus(client: MongoClient): Promise<ReplicaStatus> {
  return await client.db("admin").command({ replSetGetStatus: 1 }) as unknown as ReplicaStatus;
}

function termNumber(value: unknown): number {
  const term = typeof value === "number" ? value : Number(String(value));
  assert.ok(Number.isSafeInteger(term), "replica-set term must be a safe integer");
  return term;
}

async function primarySnapshot(client: MongoClient): Promise<PrimarySnapshot> {
  const status = await replicaStatus(client);
  const primary = status.members.find(({ stateStr }) => stateStr === "PRIMARY");
  if (!primary) throw new Error("local_replica_set_primary_missing");
  return {
    primaryHost: primary.name,
    term: termNumber(status.term),
    memberStates: status.members.map(({ name, stateStr, health }) => ({ host: name, state: stateStr, health })),
  };
}

async function waitForHealthyThree(replica: ReplicaSet): Promise<PrimarySnapshot> {
  return eventually("three_member_replica_set_health", async () => {
    const snapshot = await primarySnapshot(replica.client);
    const healthy = snapshot.memberStates.filter(({ state, health }) => health === 1 && (state === "PRIMARY" || state === "SECONDARY"));
    return healthy.length === 3 && healthy.filter(({ state }) => state === "PRIMARY").length === 1
      && healthy.filter(({ state }) => state === "SECONDARY").length === 2
      ? snapshot
      : null;
  });
}

async function waitForAvailableMajority(replica: ReplicaSet, count = 2): Promise<PrimarySnapshot> {
  return eventually("replica_set_majority_available", async () => {
    const snapshot = await primarySnapshot(replica.client);
    const up = snapshot.memberStates.filter(({ state, health }) => health === 1 && (state === "PRIMARY" || state === "SECONDARY"));
    return up.length === count && up.filter(({ state }) => state === "PRIMARY").length === 1 ? snapshot : null;
  });
}

async function waitForNewPrimary(replica: ReplicaSet, previousHost: string, timeoutMs = 45_000): Promise<PrimarySnapshot> {
  const observerMember = replica.members.find(({ host }) => host !== previousHost);
  assert.ok(observerMember, "an election observer must not be the unavailable previous primary");
  const observer = new MongoClient(`mongodb://${observerMember.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 1_000,
    connectTimeoutMS: 1_000,
    heartbeatFrequencyMS: 500,
  });
  try {
    await observer.connect();
    return await eventually("replica_set_primary_election", async () => {
      const snapshot = await primarySnapshot(observer);
      return snapshot.primaryHost !== previousHost ? snapshot : null;
    }, timeoutMs);
  } finally {
    await observer.close().catch(() => undefined);
  }
}

async function waitForElection(replica: ReplicaSet, before: PrimarySnapshot, timeoutMs = 30_000): Promise<PrimarySnapshot> {
  const observerMember = replica.members.find(({ host }) => host !== before.primaryHost);
  assert.ok(observerMember, "an election observer must not be the previous primary");
  const observer = new MongoClient(`mongodb://${observerMember.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 1_000,
    connectTimeoutMS: 1_000,
    heartbeatFrequencyMS: 500,
  });
  try {
    await observer.connect();
    return await eventually("replica_set_term_advance", async () => {
      const snapshot = await primarySnapshot(observer);
      return snapshot.term > before.term ? snapshot : null;
    }, timeoutMs);
  } finally {
    await observer.close().catch(() => undefined);
  }
}

function memberForHost(replica: ReplicaSet, host: string): Member {
  const member = replica.members.find((candidate) => candidate.host === host);
  assert.ok(member, `no local replica member for ${host}`);
  return member;
}

function memberLabel(replica: ReplicaSet, host: string): string {
  return `member-${memberForHost(replica, host).index}`;
}

function errorSummary(error: unknown): string {
  if (typeof error !== "object" || error === null) return String(error);
  const item = error as { name?: unknown; code?: unknown; codeName?: unknown };
  return `${String(item.name ?? "Error")}:${String(item.codeName ?? item.code ?? "no-code")}`;
}

async function stepDownPrimary(replica: ReplicaSet): Promise<{
  before: PrimarySnapshot;
  after: PrimarySnapshot;
  commandOutcome: string;
}> {
  const before = await primarySnapshot(replica.client);
  const member = memberForHost(replica, before.primaryHost);
  const direct = new MongoClient(`mongodb://${member.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 2_000,
    connectTimeoutMS: 2_000,
  });
  await direct.connect();
  try {
    const command = direct.db("admin").command({ replSetStepDown: 10, force: true })
      .then(() => "returned", (error: unknown) => `rejected:${errorSummary(error)}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const noResponse = new Promise<string>((resolve) => { timer = setTimeout(() => resolve("connection-closed-or-pending"), 2_000); });
    const commandOutcome = await Promise.race([command, noResponse]);
    if (timer) clearTimeout(timer);
    const after = await waitForElection(replica, before, 20_000);
    assert.ok(after.term > before.term, `election term should advance: ${before.term} -> ${after.term}`);
    return { before, after, commandOutcome };
  } finally {
    await direct.close().catch(() => undefined);
  }
}

function createMigrationChild(
  replica: ReplicaSet,
  databaseName: string,
  options: { barrier?: "none" | "validator" | "marker3"; shortMajorityTimeout?: boolean; trace?: boolean } = {},
): ChildState {
  const source = `
    const { MongoClient } = require("mongodb");
    const { localMongoFixtureTargetExpectation, verifyMongoTargetIdentity } = require("./scripts/mongo-target-verification.ts");
    const { mongoMigrationOptions } = require("./src/lib/mongo/options.ts");
    const { applyMongoSchemaMigration } = require("./src/lib/mongo/schema.ts");
    void (async () => {
      const base = mongoMigrationOptions();
      const clientOptions = process.env.NITISARA_TEST_SHORT_WTIMEOUT === "1"
        ? { ...base, writeConcern: { w: "majority", wtimeoutMS: 3000 } }
        : base;
      const uri = process.env.NITISARA_TEST_MONGO_URI;
      const databaseName = process.env.NITISARA_TEST_MONGO_DB;
      const runId = process.env.NITISARA_TEST_MONGO_RUN_ID;
      const memberAddresses = (process.env.NITISARA_TEST_MONGO_MEMBERS ?? "").split(",").filter(Boolean);
      if (!uri || !databaseName || !runId || memberAddresses.length !== 3) throw new Error("local_mongo_test_arguments_missing");
      const client = new MongoClient(uri, clientOptions);
      await client.connect();
      const db = client.db(databaseName);
      const target = localMongoFixtureTargetExpectation({
        runId,
        databaseName,
        replicaSetName: "nitisaraSchemaV3",
        seedAddresses: memberAddresses,
        memberAddresses,
      });
      try {
        await verifyMongoTargetIdentity(client, target);
      } catch (error) {
        await client.close().catch(() => undefined);
        throw error;
      }
      const barrier = process.env.NITISARA_TEST_MONGO_BARRIER;
      if (process.env.NITISARA_TEST_TRACE_MIGRATION === "1") {
        const collection = db.collection.bind(db);
        db.collection = (name, ...args) => {
          const result = collection(name, ...args);
          for (const methodName of ["findOne", "insertOne", "createIndex"]) {
            if (typeof result[methodName] !== "function") continue;
            const original = result[methodName].bind(result);
            result[methodName] = async (...operationArgs) => {
              const label = methodName === "createIndex" ? operationArgs[1]?.name ?? "unnamed" : "";
              console.log("MIGRATION_OP_START " + name + "." + methodName + " " + label);
              try {
                const value = await original(...operationArgs);
                console.log("MIGRATION_OP_DONE " + name + "." + methodName + " " + label);
                return value;
              } catch (error) {
                const code = error && typeof error === "object" && "code" in error ? error.code : "no-code";
                console.log("MIGRATION_OP_FAILED " + name + "." + methodName + " " + label + " " + (error instanceof Error ? error.name : "UnknownError") + ":" + code);
                throw error;
              }
            };
          }
          return result;
        };
        const createCollection = db.createCollection.bind(db);
        db.createCollection = async (name, ...args) => {
          console.log("MIGRATION_OP_START db.createCollection " + name);
          try {
            const value = await createCollection(name, ...args);
            console.log("MIGRATION_OP_DONE db.createCollection " + name);
            return value;
          } catch (error) {
            const code = error && typeof error === "object" && "code" in error ? error.code : "no-code";
            console.log("MIGRATION_OP_FAILED db.createCollection " + name + " " + (error instanceof Error ? error.name : "UnknownError") + ":" + code);
            throw error;
          }
        };
      }
      const pause = async (label) => {
        console.log(label);
        await new Promise((resolve) => process.once("message", resolve));
      };
      if (barrier === "validator") {
        const command = db.command.bind(db);
        db.command = async (request, ...args) => {
          if (request.collMod === "profiles") await pause("BARRIER_VALIDATOR_BEFORE_DISPATCH");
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
              if (Number(document._id) === 3) await pause("BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER");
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
        const code = error && typeof error === "object" && "code" in error ? error.code : "no-code";
        console.error("MIGRATION_PROCESS_FAILED", error instanceof Error ? error.name : "UnknownError", code);
        await client.close().catch(() => undefined);
        process.exitCode = 1;
      }
    })().catch((error) => {
      console.error("MIGRATION_PROCESS_FAILED", error instanceof Error ? error.name : "UnknownError");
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
      NITISARA_TEST_MONGO_URI: replica.uri,
      NITISARA_TEST_MONGO_DB: databaseName,
      NITISARA_TEST_MONGO_RUN_ID: replica.runId,
      NITISARA_TEST_MONGO_MEMBERS: replica.members.map(({ host }) => host).join(","),
      NITISARA_TEST_MONGO_BARRIER: options.barrier ?? "none",
      NITISARA_TEST_SHORT_WTIMEOUT: options.shortMajorityTimeout ? "1" : "0",
      NITISARA_TEST_TRACE_MIGRATION: options.trace ? "1" : "0",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  const state: ChildState = { child, stdout: "", stderr: "" };
  child.stdout?.on("data", (chunk: Buffer) => { state.stdout += chunk.toString("utf8"); });
  child.stderr?.on("data", (chunk: Buffer) => { state.stderr += chunk.toString("utf8"); });
  return state;
}

function waitForOutput(state: ChildState, marker: string, timeoutMs = 30_000): Promise<void> {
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
    const timer = setTimeout(() => finish(new Error(
      `migration_child_wait_timed_out:${marker}:stdout=${state.stdout}:stderr=${state.stderr}`,
    )), timeoutMs);
    state.child.stdout?.on("data", check);
    state.child.once("exit", onExit);
    check();
  });
}

function waitForExit(state: ChildState, timeoutMs = 30_000): Promise<ChildExit | null> {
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
  if (state.child.exitCode === null && state.child.signalCode === null) {
    assert.equal(state.child.kill("SIGKILL"), true);
  }
  const result = await exited;
  assert.ok(result, `migration child did not exit: ${state.stderr}`);
  return result;
}

async function releaseChild(state: ChildState): Promise<void> {
  assert.equal(state.child.connected, true, "migration child must have its test-only IPC channel");
  await new Promise<void>((resolve, reject) => {
    state.child.send("continue", (error) => error ? reject(error) : resolve());
  });
}

async function waitForFailPoint(member: Member, name: string): Promise<void> {
  const direct = new MongoClient(`mongodb://${member.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 2_000,
    connectTimeoutMS: 2_000,
  });
  try {
    await direct.connect();
    const result = await direct.db("admin").command({
      waitForFailPoint: name,
      timesEntered: 1,
      maxTimeMS: 30_000,
    });
    assert.equal(result.ok, 1);
  } finally {
    await direct.close().catch(() => undefined);
  }
}

async function configureFailPoint(member: Member, name: string, mode: "alwaysOn" | "off"): Promise<void> {
  const direct = new MongoClient(`mongodb://${member.host}/admin?directConnection=true`, {
    serverSelectionTimeoutMS: 2_000,
    connectTimeoutMS: 2_000,
  });
  try {
    await direct.connect();
    const result = await direct.db("admin").command({ configureFailPoint: name, mode });
    assert.equal(result.ok, 1);
  } finally {
    await direct.close().catch(() => undefined);
  }
}

async function migrationVersions(db: Db): Promise<number[]> {
  const rows = await db.collection<TestDocument>("schemaMigrations").find({}, { projection: { _id: 1 } }).sort({ _id: 1 }).toArray();
  return rows.map(({ _id }) => typeof _id === "number" ? _id : Number((_id as { toString(): string }).toString()));
}

function syntheticLegacyProfiles(suffix: string): TestDocument[] {
  const profile = (id: string, subEnd?: string | null): TestDocument => ({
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
  return [profile("absent"), profile("null", null), profile("string", "2030-01-01T00:00:00.000Z")];
}

async function makeVersionTwo(replica: ReplicaSet, databaseName: string, suffix: string, operationCount = 0): Promise<void> {
  const db = replica.client.db(databaseName);
  await verifyMongoTargetIdentity(replica.client, failoverFixtureExpectation(replica, databaseName));
  assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
  await applyMongoSchemaMigration(db);
  await db.collection<TestDocument>("schemaMigrations").deleteOne({ _id: 3 });
  await db.collection("contractOperations").drop();
  await db.collection<TestDocument>("profiles").insertMany(syntheticLegacyProfiles(suffix));
  if (operationCount > 0) {
    await db.createCollection("contractOperations");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 86_400_000);
    const batchSize = 2_000;
    for (let start = 0; start < operationCount; start += batchSize) {
      const end = Math.min(start + batchSize, operationCount);
      await db.collection<TestDocument>("contractOperations").insertMany(Array.from({ length: end - start }, (_, offset) => {
        const index = start + offset;
        return {
          _id: `${suffix}-operation-${index}`,
          userId: `${suffix}-user-${index}`,
          keyHash: index.toString(16).padStart(64, "0"),
          requestDigest: "a".repeat(64),
          state: "CREATED",
          createdAt: now,
          updatedAt: now,
          attemptCount: 0,
          expiresAt,
        };
      }));
    }
  }
  assert.deepEqual(await migrationVersions(db), [1, 2]);
}

async function makeVersionOne(replica: ReplicaSet, databaseName: string, suffix: string): Promise<void> {
  const db = replica.client.db(databaseName);
  await verifyMongoTargetIdentity(replica.client, failoverFixtureExpectation(replica, databaseName));
  assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
  await applyMongoSchemaMigration(db);
  await db.collection<TestDocument>("profiles").insertMany(syntheticLegacyProfiles(suffix));
  const info = await db.listCollections({ name: "profiles" }, { nameOnly: false }).next();
  assert.ok(info && "options" in info);
  const validator = structuredClone(info.options?.validator as Document);
  const schema = validator.$jsonSchema as Document;
  delete (schema.properties as Document).subEnd;
  await db.command({
    collMod: "profiles",
    validator,
    validationLevel: "strict",
    validationAction: "error",
  });
  await db.collection<TestDocument>("schemaMigrations").deleteMany({ _id: { $gt: 1 } });
  await db.collection("contractOperations").drop();
  assert.deepEqual(await migrationVersions(db), [1]);
  assert.equal(await hasV2ProfileValidator(db), false);
}

async function verifyLegacyProfiles(db: Db, suffix: string): Promise<void> {
  const profiles = await db.collection<TestDocument>("profiles").find({
    _id: { $in: [`${suffix}-absent`, `${suffix}-null`, `${suffix}-string`] },
  }).toArray();
  assert.equal(profiles.length, 3);
  const byId = new Map(profiles.map((profile) => [String(profile._id), profile]));
  assert.equal("subEnd" in byId.get(`${suffix}-absent`)!, false);
  assert.equal(byId.get(`${suffix}-null`)?.subEnd, null);
  assert.equal(byId.get(`${suffix}-string`)?.subEnd, "2030-01-01T00:00:00.000Z");
}

async function hasV2ProfileValidator(db: Db): Promise<boolean> {
  const info = await db.listCollections({ name: "profiles" }, { nameOnly: false }).next();
  const validator = info && "options" in info ? info.options?.validator as Document | undefined : undefined;
  const schema = validator?.$jsonSchema as Document | undefined;
  const properties = schema?.properties as Document | undefined;
  return Boolean(properties && "subEnd" in properties);
}

async function waitForInFlightProfileCollMod(replica: ReplicaSet, databaseName: string): Promise<Document> {
  return eventually("profile_collmod_entered_and_waiting_for_collection_lock", async () => {
    const result = await replica.client.db("admin").command({ currentOp: 1, $all: true });
    const operations = result.inprog as Document[] | undefined;
    const operation = operations?.find((candidate) => {
      const command = candidate.command as Document | undefined;
      return command?.collMod === "profiles"
        && candidate.ns === `${databaseName}.profiles`
        && candidate.waitingForLock === true;
    });
    return operation ?? null;
  }, 30_000);
}

async function schemaSnapshot(member: Member, databaseName: string): Promise<{
  versions: number[];
  indexesCurrent: boolean;
  collectionNames: string[];
  validators: Record<string, Document>;
}> {
  const direct = await connectDirect(member);
  try {
    const db = direct.db(databaseName, { readPreference: "secondaryPreferred", readConcern: new ReadConcern("majority") });
    const versions = await migrationVersions(db);
    const indexesCurrent = await mongoIndexesAreCurrent(db);
    const infos = await db.listCollections({}, { nameOnly: false }).toArray();
    const validators: Record<string, Document> = {};
    for (const info of infos) {
      const options = "options" in info ? info.options as Document : {};
      validators[info.name] = {
        validator: options.validator as Document,
        validationLevel: options.validationLevel as string,
        validationAction: options.validationAction as string,
      };
      assert.equal(options.validationLevel, "strict", `${member.index}/${info.name} validationLevel`);
      assert.equal(options.validationAction, "error", `${member.index}/${info.name} validationAction`);
      assert.ok((options.validator as Document | undefined)?.$jsonSchema, `${member.index}/${info.name} validator`);
    }
    return { versions, indexesCurrent, collectionNames: infos.map(({ name }) => name).sort(), validators };
  } finally {
    await direct.close();
  }
}

async function verifyAllMembers(
  replica: ReplicaSet,
  databaseName: string,
  expectedVersions: number[],
  legacyProfileSuffix?: string,
  expectedOperationCount?: number,
): Promise<{
  status: PrimarySnapshot;
  snapshots: { member: string; versions: number[]; indexesCurrent: boolean }[];
}> {
  return eventually("all_replica_members_schema_converged", async () => {
    const status = await primarySnapshot(replica.client);
    if (status.memberStates.length !== 3 || status.memberStates.some(({ health, state }) => health !== 1 || (state !== "PRIMARY" && state !== "SECONDARY"))) return null;
    const snapshots = await Promise.all(replica.members.map(async (member) => ({
      member: `member-${member.index}`,
      ...await schemaSnapshot(member, databaseName),
    })));
    if (snapshots.some(({ versions, indexesCurrent, collectionNames }) =>
      JSON.stringify(versions) !== JSON.stringify(expectedVersions)
      || !indexesCurrent
      || JSON.stringify(collectionNames) !== JSON.stringify(EXPECTED_COLLECTIONS))) return null;
    if (legacyProfileSuffix !== undefined || expectedOperationCount !== undefined) {
      await Promise.all(replica.members.map(async (member) => {
        const direct = await connectDirect(member);
        try {
          const db = direct.db(databaseName);
          if (legacyProfileSuffix !== undefined) await verifyLegacyProfiles(db, legacyProfileSuffix);
          if (expectedOperationCount !== undefined) {
            const count = await db.collection("contractOperations").countDocuments({});
            assert.equal(Number(count.toString()), expectedOperationCount, `${member.index} operation ledger rows`);
          }
        } finally {
          await direct.close();
        }
      }));
    }
    const baseline = snapshots[0]!.validators;
    for (const snapshot of snapshots.slice(1)) assert.deepEqual(snapshot.validators, baseline, "validator definitions must converge across members");
    return { status, snapshots: snapshots.map(({ member, versions, indexesCurrent }) => ({ member, versions, indexesCurrent })) };
  });
}

async function verifyAvailableMembers(replica: ReplicaSet, databaseName: string, expectedVersions: number[]): Promise<string[]> {
  return eventually("available_replica_members_schema_converged", async () => {
    const status = await primarySnapshot(replica.client);
    const available = status.memberStates.filter(({ health, state }) => health === 1 && (state === "PRIMARY" || state === "SECONDARY"));
    if (available.length < 2) return null;
    const snapshots = await Promise.all(available.map(async ({ host }) => {
      const member = memberForHost(replica, host);
      return { member, ...await schemaSnapshot(member, databaseName) };
    }));
    if (snapshots.some(({ versions, indexesCurrent }) => JSON.stringify(versions) !== JSON.stringify(expectedVersions) || !indexesCurrent)) return null;
    return snapshots.map(({ member }) => `member-${member.index}`);
  });
}

async function verifyFinalSchema(db: Db): Promise<void> {
  assert.deepEqual((await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name).sort(), EXPECTED_COLLECTIONS);
  assert.deepEqual(await migrationVersions(db), [1, 2, 3]);
  const indexMismatches: Document[] = [];
  for (const expected of MONGO_REQUIRED_INDEXES) {
    const actual = (await db.collection(expected.collection).listIndexes().toArray())
      .find((index) => index.name === expected.options.name);
    if (!actual || !isDeepStrictEqual(actual.key, expected.key)) {
      indexMismatches.push({ collection: expected.collection, name: expected.options.name, expectedKey: expected.key, actual });
      continue;
    }
    for (const option of ["unique", "partialFilterExpression", "expireAfterSeconds", "sparse", "hidden", "collation", "wildcardProjection"] as const) {
      const expectedValue = (expected.options as Document)[option];
      const actualValue = actual[option];
      const expectedHas = expectedValue !== undefined && expectedValue !== false;
      const actualHas = actualValue !== undefined && actualValue !== false;
      if (expectedHas !== actualHas || (expectedHas && !isDeepStrictEqual(actualValue, expectedValue))) {
        indexMismatches.push({ collection: expected.collection, name: expected.options.name, option, expected: expectedValue, actual: actualValue });
      }
    }
  }
  assert.equal(await mongoIndexesAreCurrent(db), true, JSON.stringify(indexMismatches));
  for (const name of EXPECTED_COLLECTIONS) {
    const info = await db.listCollections({ name }, { nameOnly: false }).next();
    const options = info && "options" in info ? info.options : undefined;
    assert.equal(options?.validationLevel, "strict", `${name} validation level`);
    assert.equal(options?.validationAction, "error", `${name} validation action`);
    assert.ok((options?.validator as Document | undefined)?.$jsonSchema, `${name} JSON schema`);
  }
  await assert.rejects(db.collection<TestDocument>("contractOperations").insertOne({ _id: "invalid-synthetic-operation" }), (error: unknown) => mongoSchemaErrorCode(error) === 121);
}

function emitEvidence(scenario: string, details: Document): void {
  const topology = activeReplicaSet ? {
    networkName: activeReplicaSet.networkName,
    runnerContainer: {
      name: activeReplicaSet.runnerContainerName,
      id: inspectContainer(activeReplicaSet.runnerContainerName).Id,
    },
    mongoContainers: activeReplicaSet.members.map(({ index, containerName, containerId, host, volumeName }) => ({
      member: `member-${index}`,
      name: containerName,
      id: containerId,
      address: host,
      volume: volumeName,
    })),
  } : {};
  console.log(`MONGO_RS3_EVIDENCE ${scenario} ${JSON.stringify({ ...topology, ...details })}`);
}

test("opt-in local MongoDB schema-v3 three-member primary failover qualification", {
  skip: RUN_LOCAL_FAILOVER_TESTS ? false : "set NITISARA_RUN_LOCAL_MONGO_FAILOVER_TESTS=1 to run disposable three-member MongoDB failover tests",
}, async (t) => {
  const selectedScenarios = new Set(
    (process.env.NITISARA_LOCAL_MONGO_FAILOVER_SCENARIOS ?? "")
      .split(",")
      .map((scenario) => scenario.trim().toUpperCase())
      .filter(Boolean),
  );
  let replica!: ReplicaSet;
  let activeChildren: ChildState[] = [];
  let databaseNames: string[] = [];
  const scenario = (name: string, operation: () => Promise<void>) => {
    const skip = selectedScenarios.size > 0 && !selectedScenarios.has(name.slice(0, name.indexOf(":")))
      ? "not selected by NITISARA_LOCAL_MONGO_FAILOVER_SCENARIOS"
      : false;
    return t.test(name, { skip }, async () => {
      replica = await startDisposableReplicaSet();
      activeReplicaSet = replica;
      activeChildren = [];
      databaseNames = [];
      try {
        const initial = await waitForHealthyThree(replica);
        emitEvidence("initial", {
          members: initial.memberStates,
          primary: memberLabel(replica, initial.primaryHost),
          term: initial.term,
          image: MONGO_IMAGE_ID,
          serverVersion: "8.0.38",
          featureCompatibilityVersion: "8.0",
          networkNamespace: "private internal user-defined bridge",
          memberProcessCount: 1,
          memberContainers: 3,
          publishedPorts: 0,
          memberCount: 3,
        });
        await operation();
      } finally {
        for (const child of activeChildren) {
          if (child.child.exitCode === null && child.child.signalCode === null) await killChild(child).catch(() => undefined);
        }
        let cleanupError: unknown;
        for (const name of databaseNames) {
          try {
            if (!/^nitisara_schema_v3_rs3_[a-z0-9_]+_[a-f0-9]{8}$/u.test(name)) {
              throw new Error("local_mongo_cleanup_database_name_invalid");
            }
            await verifyMongoTargetIdentity(replica.client, failoverFixtureExpectation(replica, name));
            await replica.client.db(name).dropDatabase();
          } catch (error) {
            cleanupError ??= error;
          }
        }
        await cleanupReplicaSet(replica);
        activeReplicaSet = null;
        if (cleanupError) throw cleanupError;
      }
    });
  };
  const database = (label: string) => {
    const name = `nitisara_schema_v3_rs3_${label}_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
    databaseNames.push(name);
    return name;
  };
  const start = (name: string, options: { barrier?: "none" | "validator" | "marker3"; shortMajorityTimeout?: boolean; trace?: boolean } = {}) => {
    const child = createMigrationChild(replica, name, options);
    activeChildren.push(child);
    return child;
  };

  let preflightPassed = false;
  await t.test("infrastructure preflight: verify isolated bridge DNS, TCP, and MongoDB before replica-set setup", async (preflightTest) => {
    let evidence: Document;
    try {
      evidence = await runNetworkPreflight();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.startsWith("INFRASTRUCTURE_PREFLIGHT_BLOCKED:")) throw error;
      throw new Error(`INFRASTRUCTURE_PREFLIGHT_BLOCKED: ${message}`, { cause: error });
    }
    preflightTest.diagnostic(JSON.stringify(evidence));
    console.log(`MONGO_RS3_PREFLIGHT PASS ${JSON.stringify(evidence)}`);
    preflightPassed = true;
  });
  if (!preflightPassed) {
    t.diagnostic("INFRASTRUCTURE_PREFLIGHT_BLOCKED: no replica set, migration, or failover scenario was started");
    return;
  }

  {
    await scenario("A: stepdown before migration elects a new primary and a fresh process applies v3", async () => {
      const name = database("preflight");
      const db = replica.client.db(name);
      assert.deepEqual(await db.listCollections({}, { nameOnly: true }).toArray(), []);
      const election = await stepDownPrimary(replica);
      const child = start(name);
      await waitForOutput(child, "MIGRATION_PROCESS_COMPLETED");
      const exit = await waitForExit(child);
      assert.deepEqual(exit, { code: 0, signal: null });
      await verifyFinalSchema(db);
      const conflictingIndexName = "codex_test_contract_operations_recovery_conflict";
      await db.collection("contractOperations").createIndex(
        { state: 1, updatedAt: 1, _id: 1 },
        { name: conflictingIndexName, unique: true },
      );
      const conflictingLiveIndexes = await db.collection("contractOperations").listIndexes().toArray();
      assert.equal(conflictingLiveIndexes.some(({ name }) => name === conflictingIndexName), true);
      assert.equal(await mongoIndexesAreCurrent(db), false, "live MongoDB metadata with a conflicting duplicate key pattern must be rejected");
      await db.collection("contractOperations").dropIndex(conflictingIndexName);
      assert.equal(await mongoIndexesAreCurrent(db), true, "required live indexes must be accepted after the conflict is removed");
      const convergence = await verifyAllMembers(replica, name, [1, 2, 3]);
      emitEvidence("A", {
        initialPrimary: memberLabel(replica, election.before.primaryHost),
        electedPrimary: memberLabel(replica, election.after.primaryHost),
        term: [election.before.term, election.after.term],
        stepDownCommand: election.commandOutcome,
        migrationExit: exit,
        conflictingDuplicateIndexRejected: true,
        markerVersions: [1, 2, 3],
        membersConverged: convergence.snapshots.map(({ member }) => member),
      });
    });

    await scenario("B: primary stepdown during index build preserves a retryable state and migration completes", async () => {
      const name = database("index_failover");
      const db = replica.client.db(name);
      const suffix = "index-failover";
      const operationCount = 10_000;
      await makeVersionTwo(replica, name, suffix, operationCount);
      const before = await primarySnapshot(replica.client);
      const oldPrimary = memberForHost(replica, before.primaryHost);
      await configureFailPoint(oldPrimary, "hangAfterStartingIndexBuild", "alwaysOn");
      let failpointEnabled = true;
      let primaryKilled = false;
      let child: ChildState | undefined;
      try {
        child = start(name, { trace: true });
        await waitForFailPoint(oldPrimary, "hangAfterStartingIndexBuild");
        const stepDownClient = new MongoClient(`mongodb://${oldPrimary.host}/admin?directConnection=true`, {
          serverSelectionTimeoutMS: 2_000,
          connectTimeoutMS: 2_000,
        });
        await stepDownClient.connect();
        const stepDownRequest = stepDownClient.db("admin").command({ replSetStepDown: 10, force: true })
          .then(() => "returned", (error: unknown) => `rejected:${errorSummary(error)}`);
        let election: PrimarySnapshot | null = null;
        let stepDownFailure = "";
        try {
          election = await waitForElection(replica, before, 12_000);
        } catch (error) {
          stepDownFailure = error instanceof Error ? error.message : String(error);
        }
        await stepDownClient.close().catch(() => undefined);
        const commandOutcome = await Promise.race([
          stepDownRequest,
          new Promise<string>((resolve) => setTimeout(() => resolve("connection-closed-or-pending"), 1_000)),
        ]);
        let killedPrimaryPid: number | null = null;
        if (election) {
          await configureFailPoint(oldPrimary, "hangAfterStartingIndexBuild", "off");
          failpointEnabled = false;
        } else {
          killedPrimaryPid = await killMember(replica, oldPrimary);
          primaryKilled = true;
          failpointEnabled = false;
          await waitForMemberDown(oldPrimary);
          election = await waitForNewPrimary(replica, before.primaryHost);
        }
        const exit = await waitForExit(child, 15_000);
        let processResult = exit;
        if (processResult === null) processResult = await killChild(child);
        const firstMigrationFailure = child.stderr.trim() || null;
        child = undefined;
        const currentVersions = await migrationVersions(db);
        assert.ok(
          JSON.stringify(currentVersions) === JSON.stringify([1, 2])
          || JSON.stringify(currentVersions) === JSON.stringify([1, 2, 3]),
          `unexpected schema marker sequence after election: ${currentVersions}`,
        );
        if (currentVersions.length === 3) await verifyFinalSchema(db);
        let retryExit: ChildExit | null = null;
        if (currentVersions.length === 2) {
          const retry = start(name, { trace: true });
          await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
          retryExit = await waitForExit(retry);
          assert.deepEqual(retryExit, { code: 0, signal: null });
        }
        await verifyFinalSchema(db);
        if (primaryKilled) {
          await restartMember(replica, oldPrimary);
          primaryKilled = false;
          await waitForHealthyThree(replica);
        }
        const convergence = await verifyAllMembers(replica, name, [1, 2, 3], suffix, operationCount);
        assert.equal(Number((await db.collection("contractOperations").countDocuments({})).toString()), operationCount);
        await verifyLegacyProfiles(db, suffix);
        emitEvidence("B", {
          initialPrimary: memberLabel(replica, before.primaryHost),
          electedPrimary: memberLabel(replica, election.primaryHost),
          term: [before.term, election.term],
          stepDownCommandOutcome: commandOutcome,
          stepDownElectionFailure: stepDownFailure || null,
          primaryProcessKilledDuringIndexBuild: killedPrimaryPid,
          indexBuildFailPoint: "hangAfterStartingIndexBuild entered on primary",
          firstMigrationExit: processResult,
          firstMigrationFailure,
          markerVersionsAfterInterruption: currentVersions,
          retryExit,
          operationRowsPreserved: operationCount,
          membersConverged: convergence.snapshots.map(({ member }) => member),
        });
      } finally {
        if (child) await killChild(child).catch(() => undefined);
        if (failpointEnabled) await configureFailPoint(oldPrimary, "hangAfterStartingIndexBuild", "off").catch(() => undefined);
        if (primaryKilled) await restartMember(replica, oldPrimary).catch(() => undefined);
      }
    });

    await scenario("C: primary mongod SIGKILL after committed v3 DDL but before marker is recovered by a fresh process", async () => {
      const name = database("primary_kill_before_marker");
      const db = replica.client.db(name);
      const suffix = "primary-kill";
      await makeVersionTwo(replica, name, suffix, 2_000);
      const child = start(name, { barrier: "marker3" });
      await waitForOutput(child, "BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER");
      const before = await primarySnapshot(replica.client);
      const beforeKillMembers = await verifyAvailableMembers(replica, name, [1, 2]);
      const primary = memberForHost(replica, before.primaryHost);
      let primaryKilled = false;
      try {
        const primaryPid = await killMember(replica, primary);
        primaryKilled = true;
        await waitForMemberDown(primary);
        const after = await waitForNewPrimary(replica, before.primaryHost);
        const appExit = await killChild(child);
        assert.deepEqual(appExit, { code: null, signal: "SIGKILL" });
        const newPrimaryDb = replica.client.db(name);
        assert.deepEqual(await migrationVersions(newPrimaryDb), [1, 2]);
        assert.equal(await mongoIndexesAreCurrent(newPrimaryDb), true);
        const retry = start(name);
        await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
        const retryExit = await waitForExit(retry);
        assert.deepEqual(retryExit, { code: 0, signal: null });
        await verifyFinalSchema(newPrimaryDb);
        await restartMember(replica, primary);
        primaryKilled = false;
        const restartedPid = await memberPid(replica, primary);
        const allHealthy = await waitForHealthyThree(replica);
        const convergence = await verifyAllMembers(replica, name, [1, 2, 3], suffix);
        await verifyLegacyProfiles(newPrimaryDb, suffix);
        emitEvidence("C", {
          initialPrimary: memberLabel(replica, before.primaryHost),
          electedPrimary: memberLabel(replica, after.primaryHost),
          term: [before.term, after.term],
          killedPrimaryMongodPid: primaryPid,
          restartedPrimaryMemberPid: restartedPid,
          migrationPausedBeforeMarkerExit: appExit,
          markersAfterElection: [1, 2],
          v3IndexesPresentBeforeRetry: true,
          freshMigrationExit: retryExit,
          availableMembersBeforePrimaryRestart: beforeKillMembers,
          threeMembersHealthyAfterRejoin: allHealthy.memberStates.length,
          membersConverged: convergence.snapshots.map(({ member }) => member),
        });
      } finally {
        if (primaryKilled) await restartMember(replica, primary).catch(() => undefined);
      }
    });

    await scenario("D: failover at validator command admission leaves v1 intact and a fresh process applies v2", async () => {
      const name = database("validator_failover");
      const db = replica.client.db(name);
      const child = start(name, { barrier: "validator" });
      await waitForOutput(child, "BARRIER_VALIDATOR_BEFORE_DISPATCH");
      assert.deepEqual(await migrationVersions(db), [1]);
      assert.equal(await hasV2ProfileValidator(db), false);
      const election = await stepDownPrimary(replica);
      const appExit = await killChild(child);
      assert.deepEqual(appExit, { code: null, signal: "SIGKILL" });
      assert.deepEqual(await migrationVersions(db), [1]);
      assert.equal(await hasV2ProfileValidator(db), false);
      const retry = start(name);
      await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
      const retryExit = await waitForExit(retry);
      assert.deepEqual(retryExit, { code: 0, signal: null });
      await verifyFinalSchema(db);
      const convergence = await verifyAllMembers(replica, name, [1, 2, 3]);
      emitEvidence("D", {
        initialPrimary: memberLabel(replica, election.before.primaryHost),
        electedPrimary: memberLabel(replica, election.after.primaryHost),
        term: [election.before.term, election.after.term],
        stepDownCommand: election.commandOutcome,
        interruptionBoundary: "application test barrier before collMod dispatch; no mid-command interruption claimed",
        firstMigrationExit: appExit,
        markerAfterInterruption: [1],
        v2ValidatorBeforeRetry: false,
        freshMigrationExit: retryExit,
        v2ValidatorAfterRetry: await hasV2ProfileValidator(db),
        membersConverged: convergence.snapshots.map(({ member }) => member),
      });
    });

    for (const repeat of [1, 2]) {
      await scenario(`D2: collMod is observed in flight during a collection-lock wait before primary SIGKILL (repeat ${repeat})`, async () => {
        const name = database(`collmod_inflight_${repeat}`);
        const suffix = `collmod-inflight-${repeat}`;
        const db = replica.client.db(name);
        await makeVersionOne(replica, name, suffix);

        const lockClient = await connectEventually(replica.uri);
        const lockSession = lockClient.startSession();
        lockSession.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
        const lockWrite = await lockClient.db(name).collection<TestDocument>("profiles").updateOne(
          { _id: `${suffix}-string` },
          { $set: { lastActive: "2021-01-01T00:00:00.000Z" } },
          { session: lockSession },
        );
        assert.equal(lockWrite.matchedCount, 1);
        assert.equal(lockWrite.modifiedCount, 1);

        const migration = start(name, { trace: true });
        await waitForOutput(migration, "MIGRATION_PROCESS_CONNECTED");
        const inFlight = await waitForInFlightProfileCollMod(replica, name);
        const before = await primarySnapshot(replica.client);
        const primary = memberForHost(replica, before.primaryHost);
        const containerPid = await memberPid(replica, primary);
        const killedContainerPid = await killMember(replica, primary);
        assert.equal(killedContainerPid, containerPid);
        await waitForMemberDown(primary);
        const after = await waitForNewPrimary(replica, before.primaryHost);
        const interruptedExit = await waitForExit(migration, 20_000);
        assert.ok(interruptedExit, `in-flight collMod migration process must exit after primary SIGKILL: ${migration.stdout} ${migration.stderr}`);
        assert.notEqual(interruptedExit.code, 0, "the migration process must report its interrupted command");
        await lockSession.abortTransaction().catch(() => undefined);
        await lockClient.close().catch(() => undefined);

        assert.deepEqual(await migrationVersions(db), [1]);
        assert.equal(await hasV2ProfileValidator(db), false);
        await verifyLegacyProfiles(db, suffix);

        const retry = start(name, { trace: true });
        await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
        const retryExit = await waitForExit(retry);
        assert.deepEqual(retryExit, { code: 0, signal: null });
        await verifyFinalSchema(db);
        await restartMember(replica, primary);
        const healthy = await waitForHealthyThree(replica);
        const convergence = await verifyAllMembers(replica, name, [1, 2, 3], suffix);
        emitEvidence(`D2-${repeat}`, {
          initialPrimary: memberLabel(replica, before.primaryHost),
          electedPrimary: memberLabel(replica, after.primaryHost),
          electionTerm: [before.term, after.term],
          collModInFlight: {
            namespace: inFlight.ns,
            operationId: inFlight.opid,
            command: (inFlight.command as Document)?.collMod,
            waitingForLock: inFlight.waitingForLock,
          },
          lockHeldBySyntheticUncommittedTransaction: true,
          killedMongoContainerId: primary.containerId,
          killedMongoContainerPid: killedContainerPid,
          killedMongoContainerExitCode: 137,
          interruptedMigrationExit: interruptedExit,
          markersAndValidatorBeforeRetry: { versions: [1], v2Validator: false },
          freshMigrationExit: retryExit,
          rejoinedMemberCount: healthy.memberStates.length,
          finalMarkers: [1, 2, 3],
          membersConverged: convergence.snapshots.map(({ member }) => member),
        });
      });
    }

    await scenario("E1: one unavailable secondary still permits majority migration and later convergence", async () => {
      const name = database("one_secondary_down");
      const db = replica.client.db(name);
      const suffix = "one-secondary";
      await makeVersionTwo(replica, name, suffix);
      const before = await waitForHealthyThree(replica);
      const unavailable = memberForHost(replica, before.memberStates.find(({ state }) => state === "SECONDARY")!.host);
      let secondaryKilled = false;
      try {
        const unavailablePid = await killMember(replica, unavailable);
        secondaryKilled = true;
        await waitForMemberDown(unavailable);
        const majorityState = await waitForAvailableMajority(replica, 2);
        assert.equal(majorityState.memberStates.filter(({ state, health }) => health === 1 && (state === "PRIMARY" || state === "SECONDARY")).length, 2);
        const child = start(name);
        await waitForOutput(child, "MIGRATION_PROCESS_COMPLETED");
        const exit = await waitForExit(child);
        assert.deepEqual(exit, { code: 0, signal: null });
        await verifyFinalSchema(db);
        const convergedAvailable = await verifyAvailableMembers(replica, name, [1, 2, 3]);
        await restartMember(replica, unavailable);
        secondaryKilled = false;
        await waitForHealthyThree(replica);
        const all = await verifyAllMembers(replica, name, [1, 2, 3], suffix);
        emitEvidence("E1", {
          unavailableSecondary: `member-${unavailable.index}`,
          killedSecondaryMongodPid: unavailablePid,
          availableDuringMigration: convergedAvailable,
          migrationExit: exit,
          restoredSecondary: `member-${unavailable.index}`,
          finalMembersConverged: all.snapshots.map(({ member }) => member),
        });
      } finally {
        if (secondaryKilled) await restartMember(replica, unavailable).catch(() => undefined);
      }
    });

    await scenario("E2: losing both secondaries fails majority DDL closed and recovery succeeds after rejoin", async () => {
      const name = database("majority_lost");
      const db = replica.client.db(name);
      await makeVersionTwo(replica, name, "majority-lost");
      const before = await waitForHealthyThree(replica);
      const secondaries = before.memberStates.filter(({ state }) => state === "SECONDARY").map(({ host }) => memberForHost(replica, host));
      assert.equal(secondaries.length, 2);
      const killedMembers: Member[] = [];
      try {
        const killedPids: number[] = [];
        for (const secondary of secondaries) {
          killedPids.push(await killMember(replica, secondary));
          killedMembers.push(secondary);
          await waitForMemberDown(secondary);
        }
        const solo = await eventually("single_primary_without_majority", async () => {
          const primary = memberForHost(replica, before.primaryHost);
          const direct = await connectDirect(primary).catch(() => null);
          if (!direct) return null;
          try {
            const snapshot = await primarySnapshot(direct);
            const active = snapshot.memberStates.filter(({ state, health }) => health === 1 && (state === "PRIMARY" || state === "SECONDARY"));
            return active.length === 1 && active[0]?.state === "PRIMARY" ? snapshot : null;
          } finally {
            await direct.close();
          }
        }, 8_000);
        const child = start(name, { shortMajorityTimeout: true });
        const failure = await waitForExit(child, 15_000);
        assert.ok(failure, `migration should fail within the test-only 3s majority timeout: ${child.stdout} ${child.stderr}`);
        assert.notEqual(failure.code, 0, `migration unexpectedly passed without majority: ${child.stdout}`);
        const soloDirect = await connectDirect(memberForHost(replica, solo.primaryHost));
        let markerState: number[];
        try {
          markerState = await migrationVersions(soloDirect.db(name, { readConcern: new ReadConcern("local") }));
        } finally {
          await soloDirect.close();
        }
        assert.ok(!markerState.includes(3), `v3 marker must not exist without majority: ${markerState}`);
        for (const secondary of secondaries) {
          await restartMember(replica, secondary);
          killedMembers.splice(killedMembers.indexOf(secondary), 1);
        }
        await waitForHealthyThree(replica);
        const retry = start(name);
        await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
        const retryExit = await waitForExit(retry);
        assert.deepEqual(retryExit, { code: 0, signal: null });
        await verifyFinalSchema(db);
        const convergence = await verifyAllMembers(replica, name, [1, 2, 3], "majority-lost");
        emitEvidence("E2", {
          initialPrimary: memberLabel(replica, solo.primaryHost),
          availableMembersDuringFailure: solo.memberStates.filter(({ health }) => health === 1).map(({ host }) => memberLabel(replica, host)),
          unavailableSecondaries: secondaries.map(({ index }) => `member-${index}`),
          killedSecondaryMongodPids: killedPids,
          testOnlyMajorityWriteTimeoutMS: 3000,
          failedMigrationExit: failure,
          markersBeforeRecovery: markerState,
          freshMigrationExit: retryExit,
          membersConverged: convergence.snapshots.map(({ member }) => member),
        });
      } finally {
        for (const secondary of killedMembers) await restartMember(replica, secondary).catch(() => undefined);
      }
    });

    await scenario("F: two concurrent migrations resume after election without duplicate markers", async () => {
      const name = database("concurrent_after_election");
      const db = replica.client.db(name);
      await makeVersionTwo(replica, name, "concurrent-election");
      const before = await primarySnapshot(replica.client);
      const first = start(name, { barrier: "marker3" });
      const second = start(name, { barrier: "marker3" });
      await Promise.all([
        waitForOutput(first, "BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER"),
        waitForOutput(second, "BARRIER_V3_DDL_COMPLETE_BEFORE_MARKER"),
      ]);
      assert.deepEqual(await migrationVersions(db), [1, 2]);
      assert.equal(await mongoIndexesAreCurrent(db), true);
      const election = await stepDownPrimary(replica);
      await Promise.all([releaseChild(first), releaseChild(second)]);
      const firstExit = await waitForExit(first, 15_000);
      const secondExit = await waitForExit(second, 15_000);
      const firstResult = firstExit ?? await killChild(first);
      const secondResult = secondExit ?? await killChild(second);
      let current = await migrationVersions(db);
      assert.ok(JSON.stringify(current) === JSON.stringify([1, 2]) || JSON.stringify(current) === JSON.stringify([1, 2, 3]));
      if (current.length === 2) {
        const retry = start(name);
        await waitForOutput(retry, "MIGRATION_PROCESS_COMPLETED");
        assert.deepEqual(await waitForExit(retry), { code: 0, signal: null });
        current = await migrationVersions(db);
      }
      assert.deepEqual(current, [1, 2, 3]);
      await verifyFinalSchema(db);
      const convergence = await verifyAllMembers(replica, name, [1, 2, 3], "concurrent-election");
      emitEvidence("F", {
        initialPrimary: memberLabel(replica, before.primaryHost),
        electedPrimary: memberLabel(replica, election.after.primaryHost),
        term: [election.before.term, election.after.term],
        stepDownCommand: election.commandOutcome,
        concurrentMigrationExits: [firstResult, secondResult],
        markersAfterElection: current,
        membersConverged: convergence.snapshots.map(({ member }) => member),
      });
    });
  }
});
