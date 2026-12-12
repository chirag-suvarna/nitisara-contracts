import type { Document, MongoClient } from "mongodb";

export type MongoTargetKind = "local-staging" | "group-b" | "local-test-fixture";

export type MongoTargetExpectation = {
  kind: MongoTargetKind;
  databaseName: string;
  replicaSetName: string;
  runId: string | null;
  seedAddresses: readonly string[];
  approvedMemberAddresses: readonly string[];
  expectedHosts: readonly string[];
  expectedPassives: readonly string[];
  expectedArbiters: readonly string[];
  expectedPrimary: string | null;
  expectedTopology: { type: "replicaSet"; memberCount: 1 | 3 };
  principal: { username: string | null; database: string | null };
};

export class MongoTargetVerificationError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "MongoTargetVerificationError";
    this.code = code;
  }
}

const LOCAL_STAGING_DATABASE = "nitisara-staging";
const LOCAL_STAGING_REPLICA_SET = "rs0";
const LOCAL_STAGING_ADDRESS = "127.0.0.1:27128";

export function localStagingMongoTargetExpectation(username: string): MongoTargetExpectation {
  return {
    kind: "local-staging",
    databaseName: LOCAL_STAGING_DATABASE,
    replicaSetName: LOCAL_STAGING_REPLICA_SET,
    runId: null,
    seedAddresses: [LOCAL_STAGING_ADDRESS],
    approvedMemberAddresses: [LOCAL_STAGING_ADDRESS],
    expectedHosts: [LOCAL_STAGING_ADDRESS],
    expectedPassives: [],
    expectedArbiters: [],
    expectedPrimary: LOCAL_STAGING_ADDRESS,
    expectedTopology: { type: "replicaSet", memberCount: 1 },
    principal: { username, database: LOCAL_STAGING_DATABASE },
  };
}

export function groupBMongoTargetExpectation(input: {
  runId: string;
  databaseName: string;
  replicaSetName: string;
  memberAddress: string;
  username: string;
}): MongoTargetExpectation {
  return {
    kind: "group-b",
    databaseName: input.databaseName,
    replicaSetName: input.replicaSetName,
    runId: input.runId,
    seedAddresses: [input.memberAddress],
    approvedMemberAddresses: [input.memberAddress],
    expectedHosts: [input.memberAddress],
    expectedPassives: [],
    expectedArbiters: [],
    expectedPrimary: input.memberAddress,
    expectedTopology: { type: "replicaSet", memberCount: 1 },
    principal: { username: input.username, database: input.databaseName },
  };
}

export function localMongoFixtureTargetExpectation(input: {
  runId: string;
  databaseName: string;
  replicaSetName: string;
  seedAddresses: readonly string[];
  memberAddresses: readonly string[];
}): MongoTargetExpectation {
  return {
    kind: "local-test-fixture",
    databaseName: input.databaseName,
    replicaSetName: input.replicaSetName,
    runId: input.runId,
    seedAddresses: [...input.seedAddresses],
    approvedMemberAddresses: [...input.memberAddresses],
    expectedHosts: [...input.memberAddresses],
    expectedPassives: [],
    expectedArbiters: [],
    expectedPrimary: null,
    expectedTopology: { type: "replicaSet", memberCount: input.memberAddresses.length as 1 | 3 },
    principal: { username: null, database: null },
  };
}

function isLoopbackAddress(value: string): boolean {
  const match = /^(127\.0\.0\.1):([1-9][0-9]{0,4})$/u.exec(value);
  return match !== null && Number(match[2]) <= 65_535;
}

function exactList(actual: readonly string[], expected: readonly string[]): boolean {
  if (actual.length !== expected.length || new Set(actual).size !== actual.length) return false;
  const sortedExpected = [...expected].sort();
  return [...actual].sort().every((value, index) => value === sortedExpected[index]);
}

function containsOnlyKnown(actual: readonly string[], approved: readonly string[]): boolean {
  return actual.length > 0 && new Set(actual).size === actual.length
    && actual.every((value) => approved.includes(value));
}

function isLocalTestMemberAddress(value: string, runId: string): boolean {
  return isLoopbackAddress(value)
    || new RegExp("^nitisara-rs3-" + runId + "-member-[0-2]:27017$", "u").test(value);
}

function stringList(value: unknown): readonly string[] | null {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) return null;
  return value as string[];
}

function validateExpectation(target: MongoTargetExpectation): void {
  const approved = [...target.approvedMemberAddresses];
  const componentAddresses = [
    ...target.expectedHosts,
    ...target.expectedPassives,
    ...target.expectedArbiters,
  ];
  if (target.expectedTopology.type !== "replicaSet"
    || target.expectedTopology.memberCount !== approved.length
    || ![1, 3].includes(approved.length)
    || !containsOnlyKnown(target.seedAddresses, approved)
    || !exactList(componentAddresses, approved)
    || !exactList(target.expectedHosts, approved)
    || target.expectedPassives.length !== 0 || target.expectedArbiters.length !== 0
    || (target.expectedPrimary !== null && !approved.includes(target.expectedPrimary))
    || (target.principal.username === null
      ? target.principal.database !== null
      : !target.principal.username || target.principal.database !== target.databaseName)) {
    throw new MongoTargetVerificationError("mongo_target_expectation_invalid");
  }

  if (target.kind === "local-staging") {
    if (approved.length !== 1 || !isLoopbackAddress(approved[0]!)
      || target.expectedTopology.memberCount !== 1 || target.expectedPrimary !== approved[0]
      || target.runId !== null || target.databaseName !== LOCAL_STAGING_DATABASE
      || target.replicaSetName !== LOCAL_STAGING_REPLICA_SET || approved[0] !== LOCAL_STAGING_ADDRESS
      || target.principal.username !== "nitisara_staging_migrator") {
      throw new MongoTargetVerificationError("mongo_target_expectation_invalid");
    }
  } else if (target.kind === "group-b") {
    if (approved.length !== 1 || !isLoopbackAddress(approved[0]!)
      || target.expectedTopology.memberCount !== 1 || target.expectedPrimary !== approved[0]
      || !target.principal.username || target.principal.database !== target.databaseName) {
      throw new MongoTargetVerificationError("mongo_target_expectation_invalid");
    }
    if (!target.runId || !/^[a-z0-9]{8,16}$/u.test(target.runId)
      || target.databaseName !== ("nitisara-group-b-" + target.runId)
      || target.replicaSetName !== ("nitisaraGroupB" + target.runId)) {
      throw new MongoTargetVerificationError("mongo_target_expectation_invalid");
    }
  } else {
    const addressesAreApproved = approved.every((address) =>
      isLoopbackAddress(address) || isLocalTestMemberAddress(address, target.runId ?? ""));
    const loopbackFixture = approved.length === 1 && isLoopbackAddress(approved[0]!);
    const bridgeFixture = approved.length === 3 && approved.every((address) =>
      new RegExp("^nitisara-rs3-" + target.runId + "-member-[0-2]:27017$", "u").test(address));
    if (!target.runId || !/^(?:[a-f0-9]{12}|[a-f0-9]{32})$/u.test(target.runId)
      || !/^nitisara_schema_v3(?:_rs3)?_[a-z0-9_]+_[a-f0-9]{8}$/u.test(target.databaseName)
      || !addressesAreApproved || target.expectedPrimary !== null
      || target.principal.username !== null || target.principal.database !== null
      || (loopbackFixture && target.replicaSetName !== "rs0")
      || (bridgeFixture && target.replicaSetName !== "nitisaraSchemaV3")
      || (!loopbackFixture && !bridgeFixture)) {
      throw new MongoTargetVerificationError("mongo_target_expectation_invalid");
    }
  }
}

/**
 * Verify a connected client against target facts established before connecting.
 * No endpoint or topology allowlist is derived from the server's hello response.
 */
export async function verifyMongoTargetIdentity(
  client: Pick<MongoClient, "db">,
  target: MongoTargetExpectation,
): Promise<void> {
  validateExpectation(target);

  let selectedDatabase: string;
  try {
    selectedDatabase = client.db(target.databaseName).databaseName;
  } catch {
    throw new MongoTargetVerificationError("mongo_target_database_identity_check_failed");
  }
  if (selectedDatabase !== target.databaseName) {
    throw new MongoTargetVerificationError("mongo_target_database_mismatch");
  }

  let hello: Document;
  try {
    hello = await client.db("admin").command({ hello: 1 });
  } catch {
    throw new MongoTargetVerificationError("mongo_target_hello_failed");
  }
  const hosts = stringList(hello.hosts);
  const passives = hello.passives === undefined ? [] : stringList(hello.passives);
  const arbiters = hello.arbiters === undefined ? [] : stringList(hello.arbiters);
  const members = hosts && passives && arbiters ? [...hosts, ...passives, ...arbiters] : null;
  const expectedPrimaryMatches = target.expectedPrimary === null
    ? typeof hello.primary === "string" && target.approvedMemberAddresses.includes(hello.primary)
    : hello.primary === target.expectedPrimary;
  const expectedMemberMatches = target.expectedPrimary === null
    ? typeof hello.me === "string" && target.approvedMemberAddresses.includes(hello.me)
    : hello.me === target.expectedPrimary;
  if (hello.ok !== 1 || hello.setName !== target.replicaSetName || hello.isWritablePrimary !== true
    || !expectedMemberMatches || !expectedPrimaryMatches
    || !hosts || !passives || !arbiters || !members
    || !exactList(hosts, target.expectedHosts)
    || !exactList(passives, target.expectedPassives)
    || !exactList(arbiters, target.expectedArbiters)
    || members.length !== target.expectedTopology.memberCount
    || !exactList(members, target.approvedMemberAddresses)
    || members.some((member) => !isLoopbackAddress(member))) {
    throw new MongoTargetVerificationError("mongo_target_topology_mismatch");
  }

  let status: Document;
  try {
    status = await client.db("admin").command({ connectionStatus: 1, showPrivileges: false });
  } catch {
    throw new MongoTargetVerificationError("mongo_target_connection_identity_check_failed");
  }
  const authInfo = status.authInfo as { authenticatedUsers?: unknown } | undefined;
  const authenticatedUsers = authInfo?.authenticatedUsers;
  const expectedUserCount = target.principal.username === null ? 0 : 1;
  if (!Array.isArray(authenticatedUsers) || authenticatedUsers.length !== expectedUserCount) {
    throw new MongoTargetVerificationError("mongo_target_principal_mismatch");
  }
  if (target.principal.username !== null) {
    const principal = authenticatedUsers[0] as { user?: unknown; db?: unknown };
    if (principal.user !== target.principal.username || principal.db !== target.principal.database) {
      throw new MongoTargetVerificationError("mongo_target_principal_mismatch");
    }
  }
}
