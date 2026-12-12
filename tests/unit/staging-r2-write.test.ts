import assert from "node:assert/strict";
import test from "node:test";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

import {
  matchesApprovedStagingR2Target,
  conditionalStagingDeleteCommand,
  conditionalStagingPutCommand,
  parseStagingR2Target,
  parseStagingR2WriteEnvironment,
  runStagingR2WriteQualification,
  validateProviderEnvironmentIsolation,
  validateStagingR2WriteInput,
  type R2ObjectMetadata,
  type StagingR2Environment,
  type StagingR2Target,
  type StagingR2WriteClient,
} from "../../scripts/staging-r2-write";

const accountId = "1123456789abcdef0123456789abcdef";
const stagingAccessKey = "stagingKey1234567890";
const stagingSecret = "stagingsecrettokenfortest0123456789ABCD";

function makeEnvironment(overrides: Partial<StagingR2Environment> = {}): StagingR2Environment {
  return {
    STAGING_ENVIRONMENT: "staging",
    STAGING_R2_WRITE_MODE: "qualification",
    CLOUDFLARE_R2_ACCOUNT_ID: accountId,
    CLOUDFLARE_R2_ENDPOINT: `https://${accountId}.r2.cloudflarestorage.com`,
    CLOUDFLARE_R2_BUCKET_NAME: "synthetic-staging-bucket",
    CLOUDFLARE_R2_TEST_PREFIX: "qualification/synthetic",
    CLOUDFLARE_R2_ACCESS_KEY_ID: stagingAccessKey,
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: stagingSecret,
    ...overrides,
  };
}

function makeTarget(overrides: Partial<StagingR2Target> = {}): StagingR2Target {
  return {
    schemaVersion: 1,
    environment: "staging",
    approvalStatus: "approved",
    approval: {
      reference: "test-fixture-approval",
      approvedBy: "test-fixture-owner",
      approvedAt: "2026-01-01T00:00:00Z",
      permissionEvidence: "test-fixture-only",
    },
    accountId,
    endpointHost: `${accountId}.r2.cloudflarestorage.com`,
    bucket: "synthetic-staging-bucket",
    testPrefix: "qualification/synthetic",
    credentialAccessKeyId: stagingAccessKey,
    credentialScope: "bucket-object-read-write",
    ...overrides,
  };
}

function productionReference(): Map<string, string> {
  return new Map([
    ["CLOUDFLARE_R2_ENDPOINT", "https://2123456789abcdef0123456789abcdef.r2.cloudflarestorage.com"],
    ["CLOUDFLARE_R2_BUCKET_NAME", "nitisara-production-fixture"],
    ["CLOUDFLARE_R2_ACCESS_KEY_ID", "productionKey123456"],
    ["CLOUDFLARE_R2_SECRET_ACCESS_KEY", "productionsecrettokenfortest0123456789ABCD"],
  ]);
}

function envText(environment: StagingR2Environment): string {
  return Object.entries(environment).map(([name, value]) => `${name}=${value}`).join("\n");
}

function createFakeClient(options: {
  existing?: R2ObjectMetadata | null;
  cleanupFailure?: boolean;
  metadataRunId?: string;
} = {}): { client: StagingR2WriteClient; operations: string[]; key: () => string | null } {
  const operations: string[] = [];
  const payloads = new Map<string, { bytes: Uint8Array; etag: string; versionId: string | null; runId: string }>();
  let createdKey: string | null = null;
  const client: StagingR2WriteClient = {
    async head(key) {
      operations.push("head");
      if (options.existing && !createdKey) return options.existing;
      const object = payloads.get(key);
      return object ? {
        etag: object.etag,
        contentLength: object.bytes.length,
        contentType: "text/plain; charset=utf-8",
        versionId: object.versionId,
        qualificationRunId: options.metadataRunId ?? object.runId,
      } : null;
    },
    async put(key, payload, _contentType, conditional) {
      operations.push("put");
      assert.equal(conditional.ifNoneMatch, "*");
      assert.ok(conditional.runId.length > 0);
      createdKey = key;
      payloads.set(key, { bytes: Uint8Array.from(payload), etag: '"fixture-etag"', versionId: "fixture-version", runId: conditional.runId });
      return { etag: '"fixture-etag"', versionId: "fixture-version" };
    },
    async get(key) {
      operations.push("get");
      const object = payloads.get(key);
      if (!object) throw new Error("object missing");
      return Uint8Array.from(object.bytes);
    },
    async delete(key, etag, versionId, conditional) {
      operations.push("delete");
      assert.equal(key, createdKey);
      assert.equal(etag, '"fixture-etag"');
      assert.equal(versionId, "fixture-version");
      assert.deepEqual(conditional, { ifMatch: '"fixture-etag"' });
      if (options.cleanupFailure) throw new Error("fixture cleanup failure");
      payloads.delete(key);
    },
    close() { operations.push("close"); },
  };
  return { client, operations, key: () => createdKey };
}

test("staging R2 parser rejects missing, duplicate, malformed and unknown settings", () => {
  const environment = makeEnvironment();
  assert.deepEqual({ ...parseStagingR2WriteEnvironment(envText(environment)) }, environment);
  assert.equal(parseStagingR2WriteEnvironment("STAGING_ENVIRONMENT=production"), null);
  assert.equal(parseStagingR2WriteEnvironment(`${envText(environment)}\nSTAGING_ENVIRONMENT=staging`), null);
  assert.equal(parseStagingR2WriteEnvironment(`${envText(environment)}\nMONGODB_URI=mongodb://example.invalid`), null);
  assert.equal(parseStagingR2WriteEnvironment(`${envText(environment)}\nCLOUDFLARE_R2_SECRET_ACCESS_KEY=\"broken`), null);
});

test("R2 qualification fails closed for missing markers, pending allowlist, production identities, and credential reuse", () => {
  const env = makeEnvironment();
  const target = makeTarget();
  assert.deepEqual(validateStagingR2WriteInput({ environment: env, target, productionR2: productionReference() }), []);

  assert.ok(validateStagingR2WriteInput({ environment: makeEnvironment({ STAGING_ENVIRONMENT: "" }), target, productionR2: productionReference() }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: env, target: makeTarget({ approvalStatus: "pending" }), productionR2: productionReference() }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: env, target: makeTarget({ bucket: "nitisara-production-fixture" }), productionR2: productionReference() }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: makeEnvironment({ CLOUDFLARE_R2_ACCOUNT_ID: "2123456789abcdef0123456789abcdef", CLOUDFLARE_R2_ENDPOINT: "https://2123456789abcdef0123456789abcdef.r2.cloudflarestorage.com" }), target, productionR2: productionReference() }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: makeEnvironment({ CLOUDFLARE_R2_SECRET_ACCESS_KEY: productionReference().get("CLOUDFLARE_R2_SECRET_ACCESS_KEY")! }), target, productionR2: productionReference() }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: env, target, productionR2: null }).length > 0);
  assert.ok(validateStagingR2WriteInput({ environment: makeEnvironment({ CLOUDFLARE_R2_ENDPOINT: "https://example.invalid" }), target, productionR2: productionReference() }).length > 0);
  assert.equal(matchesApprovedStagingR2Target(env, target), true);
  assert.equal(matchesApprovedStagingR2Target(env, makeTarget({ approvalStatus: "pending" })), false);
});

test("pending or mismatched allowlists are rejected before the R2 client is constructed", async () => {
  let clientCreated = false;
  const result = await runStagingR2WriteQualification({
    environment: makeEnvironment(),
    target: makeTarget({ approvalStatus: "pending" }),
    productionR2: productionReference(),
  }, () => {
    clientCreated = true;
    throw new Error("must not create a client");
  });
  assert.equal(result.ok, false);
  assert.equal(result.statuses.connectivity, "NOT TESTED");
  assert.equal(result.statuses.writeQualification, "BLOCKED");
  assert.equal(clientCreated, false);
});

test("approved synthetic workflow uses only the allowlisted prefix and conditional cleanup", async () => {
  const fake = createFakeClient();
  const result = await runStagingR2WriteQualification({
    environment: makeEnvironment(), target: makeTarget(), productionR2: productionReference(),
  }, () => fake.client);
  assert.equal(result.ok, true);
  assert.deepEqual(result.statuses, {
    configuration: "PASS", environmentIdentity: "PASS", credentials: "PASS", connectivity: "PASS",
    writeQualification: "PASS", cleanup: "PASS",
  });
  assert.deepEqual(fake.operations, ["head", "put", "head", "get", "head", "delete", "head", "close"]);
  assert.ok(fake.key()?.startsWith("qualification/synthetic/"));
});

test("R2 cleanup refuses to delete an object without this run's provenance marker", async () => {
  const fake = createFakeClient({ metadataRunId: "different-run" });
  const result = await runStagingR2WriteQualification({
    environment: makeEnvironment(), target: makeTarget(), productionR2: productionReference(),
  }, () => fake.client);
  assert.equal(result.ok, false);
  assert.equal(result.statuses.writeQualification, "FAIL");
  assert.equal(result.statuses.cleanup, "FAIL");
  assert.ok(result.orphanedKey?.startsWith("qualification/synthetic/"));
  assert.equal(fake.operations.includes("delete"), false);
});

test("AWS SDK object commands are create-only and delete only the matching version and ETag", () => {
  const put = conditionalStagingPutCommand({
    bucket: "synthetic-staging-bucket",
    key: "qualification/synthetic/run.txt",
    payload: Buffer.from("synthetic"),
    contentType: "text/plain",
    runId: "qualification-run-id",
  });
  const remove = conditionalStagingDeleteCommand({
    bucket: "synthetic-staging-bucket",
    key: "qualification/synthetic/run.txt",
    etag: '"run-etag"',
    versionId: "run-version",
  });
  assert.ok(put instanceof PutObjectCommand);
  assert.equal(put.input.IfNoneMatch, "*");
  assert.deepEqual(put.input.Metadata, { "qualification-run": "qualification-run-id" });
  assert.ok(remove instanceof DeleteObjectCommand);
  assert.equal(remove.input.IfMatch, '"run-etag"');
  assert.equal(remove.input.VersionId, "run-version");
});

test("pre-existing key is never overwritten and cleanup failure reports the synthetic key", async () => {
  const occupied = createFakeClient({ existing: {
    etag: '"other-object"', contentLength: 3, contentType: "text/plain", versionId: null, qualificationRunId: null,
  } });
  const refused = await runStagingR2WriteQualification({
    environment: makeEnvironment(), target: makeTarget(), productionR2: productionReference(),
  }, () => occupied.client);
  assert.equal(refused.statuses.writeQualification, "BLOCKED");
  assert.deepEqual(occupied.operations, ["head", "close"]);

  const failingCleanup = createFakeClient({ cleanupFailure: true });
  const orphaned = await runStagingR2WriteQualification({
    environment: makeEnvironment(), target: makeTarget(), productionR2: productionReference(),
  }, () => failingCleanup.client);
  assert.equal(orphaned.ok, false);
  assert.equal(orphaned.statuses.cleanup, "FAIL");
  assert.ok(orphaned.orphanedKey?.startsWith("qualification/synthetic/"));
  assert.equal(failingCleanup.operations.includes("delete"), true);
});

test("provider isolation rejects missing staging markers and any exact Production value reuse", () => {
  const production = new Map([
    ["NEXT_PUBLIC_SUPABASE_URL", "https://production.supabase.co"],
    ["UPSTASH_REDIS_REST_TOKEN", "token-for-test"],
  ]);
  assert.deepEqual(validateProviderEnvironmentIsolation({ STAGING_ENVIRONMENT: "staging", NEXT_PUBLIC_SUPABASE_URL: "https://stage.supabase.co" }, production), {
    ok: true, reason: "pass",
  });
  assert.equal(validateProviderEnvironmentIsolation({ STAGING_ENVIRONMENT: "staging", UPSTASH_REDIS_REST_TOKEN: "token-for-test" }, production).reason, "reused-production-configuration");
  assert.equal(validateProviderEnvironmentIsolation({ NEXT_PUBLIC_SUPABASE_URL: "https://stage.supabase.co" }, production).reason, "missing-staging-marker");
  assert.equal(validateProviderEnvironmentIsolation({ STAGING_ENVIRONMENT: "staging" }, null).reason, "missing-production-reference");
});

test("target JSON parser does not accept a guessed or malformed approval shape", () => {
  assert.equal(parseStagingR2Target({}), null);
  assert.equal(parseStagingR2Target({ ...makeTarget(), schemaVersion: 2 }), null);
  assert.equal(parseStagingR2Target({ ...makeTarget(), productionBucket: "must-not-be-allowlisted" }), null);
  assert.deepEqual(parseStagingR2Target(makeTarget()), makeTarget());
});
