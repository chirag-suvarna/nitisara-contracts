import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { Double, Int32, Long } from "mongodb";
import type { Db } from "mongodb";

import {
  canonicalJson,
  createStagingDataManifest,
  createStagingBackupIntegrityManifest,
  digestDocuments,
  parseStagingDataManifest,
  StagingManifestDiagnosticError,
  stableDocumentJson,
  verifyStagingBackupIntegrityManifest,
} from "../../scripts/staging-data-manifest";
import {
  initializeStagingConfiguration,
  parseStagingEnvironment,
  renderStagingEnvironment,
  stagingMongoUri,
  validateStagingConfiguration,
} from "../../scripts/staging-config";
import { resolveMongoMigrationTarget } from "../../scripts/mongo-migration-target";
import { localStagingMongoTargetExpectation } from "../../scripts/mongo-target-verification";
import { parseStagingProviderEnvironment, readStagingIntegrationEnvironment } from "../../scripts/staging-integration-config";
import {
  canonicalMongoIndexDefinition,
  MONGO_CANONICAL_INDEX_INVENTORY,
  MONGO_APPROVED_INDEX_EXTENSIONS,
  MONGO_REQUIRED_INDEXES,
  MONGO_SCHEMA_V3_COLLECTIONS,
  MONGO_SCHEMA_V3_VALIDATORS,
  MONGO_SCHEMA_VERSION,
  MONGO_SCHEMA_VALIDATION_ACTION,
  MONGO_SCHEMA_VALIDATION_LEVEL,
  canonicalMongoValidatorJson,
} from "../../src/lib/mongo/schema";

const credentials = {
  rootPassword: "a".repeat(64),
  appPassword: "b".repeat(64),
  migratorPassword: "c".repeat(64),
  keyFile: Buffer.alloc(128, 7).toString("base64"),
  readinessToken: Buffer.alloc(32, 9).toString("base64url"),
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalApprovedIndexes() {
  return MONGO_CANONICAL_INDEX_INVENTORY;
}

function canonicalRestoreBundle(): { manifest: Record<string, unknown>; validators: string } {
  const validatorIdentity = {
    schemaVersion: MONGO_SCHEMA_VERSION,
    collections: MONGO_SCHEMA_V3_COLLECTIONS,
    validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
    validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
    validators: MONGO_SCHEMA_V3_VALIDATORS,
  };
  const identity = { ...validatorIdentity, approvedIndexes: canonicalApprovedIndexes() };
  const canonicalValidators = canonicalMongoValidatorJson(validatorIdentity);
  const validators = `globalThis.NITISARA_RESTORE_EXPECTATION = ${canonicalJson(identity)};\n`;
  return {
    validators,
    manifest: {
      manifestFormatVersion: 3,
      indexEncodingVersion: 1,
      schemaVersion: MONGO_SCHEMA_VERSION,
      schemaAppliedAt: "2026-12-10T00:00:00.000Z",
      canonicalValidatorsSha256: sha256(canonicalValidators),
      canonicalIndexesSha256: sha256(canonicalJson(canonicalApprovedIndexes())),
      restoreExpectationSha256: sha256(validators),
      collections: MONGO_SCHEMA_V3_COLLECTIONS.map((name) => {
        const validator = MONGO_SCHEMA_V3_VALIDATORS[name];
        const canonicalValidator = canonicalMongoValidatorJson(validator);
        return {
          name,
          count: 1,
          documentsSha256: sha256(`documents:${name}`),
          indexes: MONGO_CANONICAL_INDEX_INVENTORY.filter((index) => index.collection === name),
          validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
          validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
          validator: canonicalValidator,
          canonicalValidatorSha256: sha256(canonicalValidator),
        };
      }),
    },
  };
}

test("staging Mongo URIs are restricted to the isolated loopback replica set", () => {
  const uri = new URL(stagingMongoUri("nitisara_staging_app", credentials.appPassword));
  assert.equal(uri.hostname, "127.0.0.1");
  assert.equal(uri.port, "27128");
  assert.equal(uri.pathname, "/nitisara-staging");
  assert.equal(uri.searchParams.get("authSource"), "nitisara-staging");
  assert.equal(uri.searchParams.get("replicaSet"), "rs0");
});

test("standalone Mongo migration requires an explicit local staging target and dedicated migrator identity", () => {
  const migratorUri = stagingMongoUri("nitisara_staging_migrator", credentials.migratorPassword);
  const valid = {
    MONGO_MIGRATION_TARGET: "local-staging",
    STAGING_MONGO_MIGRATOR_URI: migratorUri,
    STAGING_MONGO_DB: "nitisara-staging",
  };
  assert.deepEqual(resolveMongoMigrationTarget(valid), {
    uri: migratorUri,
    database: "nitisara-staging",
    target: "local-staging",
    identity: localStagingMongoTargetExpectation("nitisara_staging_migrator"),
  });

  const privateSentinelUri = "mongodb://runtime-secret-token-for-test@example.invalid/nitisara-production";
  assert.throws(() => resolveMongoMigrationTarget({}), /mongo_migration_target_required/u);
  assert.throws(() => resolveMongoMigrationTarget({ MONGODB_URI: privateSentinelUri }), /mongo_migration_target_required/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, STAGING_MONGO_MIGRATOR_URI: undefined }), /mongo_migration_staging_migrator_uri_required/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, STAGING_MONGO_DB: undefined }), /mongo_migration_staging_database_required/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGODB_URI: privateSentinelUri }), /mongo_migration_runtime_target_conflict/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGODB_DB: "nitisara-production" }), /mongo_migration_runtime_target_conflict/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGODB_URI: "" }), /mongo_migration_runtime_target_conflict/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGODB_DB: "" }), /mongo_migration_runtime_target_conflict/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGO_MIGRATION_TARGET: "production" }), /mongo_migration_production_disabled/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, MONGO_MIGRATION_TARGET: "staging" }), /mongo_migration_target_unknown/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, STAGING_MONGO_DB: "nitisara-production" }), /mongo_migration_target_identity_invalid/u);
  assert.throws(() => resolveMongoMigrationTarget({ ...valid, STAGING_MONGO_MIGRATOR_URI: privateSentinelUri }), /mongo_migration_target_identity_invalid/u);
  assert.doesNotMatch(
    String(assert.throws(() => resolveMongoMigrationTarget({ ...valid, STAGING_MONGO_MIGRATOR_URI: privateSentinelUri }))),
    /runtime-secret-token-for-test|production\.example/i,
  );
});

test("manifest parser distinguishes format, index encoding, and MongoDB schema versions with safe diagnostics", () => {
  const valid = canonicalRestoreBundle().manifest;
  const accepted = parseStagingDataManifest(valid);
  assert.equal(accepted.manifestFormatVersion, 3);
  assert.equal(accepted.schemaVersion, MONGO_SCHEMA_VERSION);
  assert.equal(accepted.indexEncodingVersion, 1);

  for (const receivedFormat of [2, 4]) {
    const unsupported = { ...valid, manifestFormatVersion: receivedFormat };
    assert.throws(() => parseStagingDataManifest(unsupported), (error: unknown) => {
      assert.ok(error instanceof StagingManifestDiagnosticError);
      assert.equal(error.code, "MANIFEST_FORMAT_UNSUPPORTED");
      assert.ok(error.message.includes(`receivedFormat=${receivedFormat}`));
      assert.ok(error.message.includes("schemaSupported=true"));
      return true;
    });
  }

  assert.throws(() => parseStagingDataManifest({ ...valid, schemaVersion: MONGO_SCHEMA_VERSION - 1 }), (error: unknown) => {
    assert.ok(error instanceof StagingManifestDiagnosticError);
    assert.equal(error.code, "MONGO_SCHEMA_VERSION_UNSUPPORTED");
    assert.ok(error.message.includes("manifestFormatSupported=true"));
    return true;
  });
  const missingIndexEncoding = { ...valid };
  delete missingIndexEncoding.indexEncodingVersion;
  assert.throws(() => parseStagingDataManifest(missingIndexEncoding), (error: unknown) => {
    assert.ok(error instanceof StagingManifestDiagnosticError);
    assert.equal(error.code, "MANIFEST_INDEX_ENCODING_UNSUPPORTED");
    return true;
  });
  assert.throws(() => parseStagingDataManifest({ ...valid, manifestFormatVersion: "token-for-test" }), (error: unknown) => {
    assert.ok(error instanceof StagingManifestDiagnosticError);
    assert.equal(error.code, "MANIFEST_FORMAT_UNSUPPORTED");
    assert.doesNotMatch(error.message, /token-for-test/u);
    return true;
  });
  assert.throws(() => parseStagingDataManifest({ ...valid, collections: [{ document: "private-content" }] }), (error: unknown) => {
    assert.ok(error instanceof StagingManifestDiagnosticError);
    assert.equal(error.code, "MANIFEST_CONTENT_INVALID");
    assert.doesNotMatch(error.message, /private-content/u);
    return true;
  });
});

test("staging environment validates names and never returns a secret value in errors", () => {
  const rendered = renderStagingEnvironment(credentials);
  assert.match(rendered, /STAGING_MONGO_APP_URI="mongodb:/u);
  assert.match(rendered, /STAGING_MONGO_MIGRATOR_URI="mongodb:/u);
  const environment = parseStagingEnvironment(rendered);
  assert.ok(environment);
  assert.deepEqual(validateStagingConfiguration(environment, credentials.keyFile), []);
  environment.STAGING_READINESS_TOKEN = "invalid";
  assert.deepEqual(validateStagingConfiguration(environment, credentials.keyFile), ["STAGING_READINESS_TOKEN"]);
  environment.STAGING_READINESS_TOKEN = credentials.readinessToken;

  environment.STAGING_MONGO_APP_URI = "mongodb://user:secret@production.example/nitisara-production";
  const invalid = validateStagingConfiguration(environment, credentials.keyFile);
  assert.deepEqual(invalid, ["STAGING_MONGO_APP_URI"]);
  assert.doesNotMatch(invalid.join(" "), /secret|production\.example|production/i);
  assert.ok(validateStagingConfiguration({ ...parseStagingEnvironment(rendered), MONGODB_URI: "mongodb://example.invalid" }, credentials.keyFile).includes("MONGODB_URI"));
});

test("staging config generation is private and refuses to overwrite an existing directory", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-staging-config-"));
  try {
    await initializeStagingConfiguration(root);
    const directory = path.join(root, ".staging");
    const envFile = path.join(directory, "staging.env");
    const keyFile = path.join(directory, "mongo-keyfile");
    const [directoryStat, envStat, keyStat, envText, keyText] = await Promise.all([
      stat(directory), stat(envFile), stat(keyFile), readFile(envFile, "utf8"), readFile(keyFile, "utf8"),
    ]);
    assert.equal(directoryStat.mode & 0o077, 0);
    assert.equal(envStat.mode & 0o077, 0);
    assert.equal(keyStat.mode & 0o077, 0);
    const parsed = parseStagingEnvironment(envText);
    assert.ok(parsed);
    assert.match(parsed.STAGING_READINESS_TOKEN ?? "", /^[A-Za-z0-9_-]{43}$/u);
    assert.equal(Buffer.from(parsed.STAGING_READINESS_TOKEN ?? "", "base64url").length, 32);
    assert.deepEqual(validateStagingConfiguration(parsed, keyText), []);

    await writeFile(path.join(directory, "preserve-me"), "existing local data");
    await assert.rejects(initializeStagingConfiguration(root), /refusing to overwrite/);
    assert.equal(await readFile(path.join(directory, "preserve-me"), "utf8"), "existing local data");
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  }
});

test("staging provider file accepts only provider keys and rejects MongoDB or runtime target overrides", () => {
  const parsed = parseStagingProviderEnvironment([
    "NEXT_PUBLIC_SUPABASE_URL=https://staging-project.supabase.co",
    "STRIPE_SECRET_KEY=sk_test_tokenfortest",
    "CLOUDFLARE_R2_BUCKET_NAME=nitisara-staging",
  ].join("\n"));
  assert.ok(parsed);
  assert.deepEqual({ ...parsed }, {
    NEXT_PUBLIC_SUPABASE_URL: "https://staging-project.supabase.co",
    STRIPE_SECRET_KEY: "sk_test_tokenfortest",
    CLOUDFLARE_R2_BUCKET_NAME: "nitisara-staging",
  });
  for (const line of [
    "MONGODB_URI=mongodb://token-for-test@example.invalid/production",
    "NEXT_PUBLIC_SITE_URL=https://example.invalid",
    "PROJECT_SLUG=production",
    "UNKNOWN_SECRET=token-for-test",
  ]) assert.equal(parseStagingProviderEnvironment(line), null, line.split("=", 1)[0]);
});

test("staging provider template labels the required groups and contains no credential values", async () => {
  const template = await readFile(new URL("../../staging.providers.env.example", import.meta.url), "utf8");
  const parsed = parseStagingProviderEnvironment(template);
  assert.ok(parsed);

  const required = [
    "STAGING_ENVIRONMENT",
    "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY",
    "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN",
    "CLOUDFLARE_R2_ENDPOINT", "CLOUDFLARE_R2_ACCESS_KEY_ID",
    "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "CLOUDFLARE_R2_BUCKET_NAME",
  ];
  for (const name of required) assert.ok(Object.hasOwn(parsed, name), `${name} is required in the template`);
  assert.ok(Object.values(parsed).every((value) => value === ""), "template assignments must remain blank");
  assert.match(template, /REQUIRED for staging authentication/u);
  assert.match(template, /OPTIONAL: fill only when enabling/u);
  assert.match(template, /Do not add them to this runtime provider file/u);
  assert.doesNotMatch(template, /(?:sk_(?:live|test)_|whsec_|token-for-test|example\.invalid)/u);
});

test("staging integration target pins MongoDB, origin, slug, and sandbox mode independently of shell env", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-staging-integrations-"));
  try {
    await writeFile(path.join(root, ".gitignore"), ".staging/\n.env.local\n", { mode: 0o600 });
    execFileSync("git", ["init", "-q"], { cwd: root, stdio: "ignore" });
    const directory = path.join(root, ".staging");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(directory, { mode: 0o700 }));
    await writeFile(path.join(directory, "staging.env"), renderStagingEnvironment(credentials), { mode: 0o600 });
    await writeFile(path.join(directory, "mongo-keyfile"), credentials.keyFile, { mode: 0o600 });
    await writeFile(path.join(directory, "providers.env"), [
      "STAGING_ENVIRONMENT=staging",
      "NEXT_PUBLIC_SUPABASE_URL=https://staging-project.supabase.co",
      "STRIPE_SECRET_KEY=sk_test_tokenfortest",
    ].join("\n") + "\n", { mode: 0o600 });
    await writeFile(path.join(root, ".env.local"), [
      "NEXT_PUBLIC_SUPABASE_URL=https://production-project.supabase.co",
      "STRIPE_SECRET_KEY=sk_test_productionfixture",
    ].join("\n") + "\n", { mode: 0o600 });

    const environment = await readStagingIntegrationEnvironment(root);
    const mongo = new URL(environment.MONGODB_URI!);
    assert.equal(mongo.hostname, "127.0.0.1");
    assert.equal(mongo.port, "27128");
    assert.equal(environment.MONGODB_DB, "nitisara-staging");
    assert.equal(environment.NEXT_PUBLIC_SITE_URL, "http://127.0.0.1:3000");
    assert.equal(environment.PROJECT_SLUG, "nitisara");
    assert.equal(environment.BILLING_MODE, "sandbox");
    assert.equal(environment.STRIPE_SECRET_KEY, "sk_test_tokenfortest");
    assert.equal(environment.STAGING_ENVIRONMENT, "staging");
    assert.equal(JSON.stringify(environment).includes("production.example"), false);

    await writeFile(path.join(directory, "providers.env"), [
      "STAGING_ENVIRONMENT=staging",
      "NEXT_PUBLIC_SUPABASE_URL=https://production-project.supabase.co",
      "STRIPE_SECRET_KEY=sk_test_tokenfortest",
    ].join("\n") + "\n", { mode: 0o600 });
    await assert.rejects(readStagingIntegrationEnvironment(root), /reuses Production values/u);

    await writeFile(path.join(directory, "providers.env"), "STRIPE_SECRET_KEY=sk_live_tokenfortest\n", { mode: 0o600 });
    await assert.rejects(readStagingIntegrationEnvironment(root), /test mode/u);
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  }
});

test("persistent staging uses isolated volumes, current Mongo auth results, and the pinned container package manager", async () => {
  const [compose, proof, restore, stagingScript, health, init, dockerfile, packageSource, localQualification, releaseQualification, finalCheck, mutationRunner, nodeRuntime] = await Promise.all([
    readFile(new URL("../../compose.yaml", import.meta.url), "utf8"),
    readFile(new URL("../../docker/staging/persistence-proof.js", import.meta.url), "utf8"),
    readFile(new URL("../../docker/staging/restore-verify.js", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/staging.sh", import.meta.url), "utf8"),
    readFile(new URL("../../docker/staging/mongo-health.js", import.meta.url), "utf8"),
    readFile(new URL("../../docker/staging/init-replica.js", import.meta.url), "utf8"),
    readFile(new URL("../../Dockerfile", import.meta.url), "utf8"),
    readFile(new URL("../../package.json", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/local-qualification.sh", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/release-qualification.ts", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/final-check.sh", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/test-mutation.sh", import.meta.url), "utf8"),
    readFile(new URL("../../scripts/require-node-runtime.mjs", import.meta.url), "utf8"),
  ]);
  const packageJson = JSON.parse(packageSource) as { scripts?: Record<string, string> };
  assert.match(compose, /name: nitisara-staging-persistent-mongo-data/u);
  assert.match(compose, /name: nitisara-staging-persistent-mongo-keyfile/u);
  assert.doesNotMatch(compose, /name: nitisara-staging-mongo-data\b/u);
  assert.match(proof, /db\.getSiblingDB\(process\.env\.STAGING_MONGO_DB\)/u);
  assert.match(proof, /staging\.getCollection\(checksName\)/u);
  assert.doesNotMatch(proof, /\.collection\(/u);
  assert.match(proof, /survived service restart/u);
  assert.doesNotMatch(proof, /survived MongoDB restart/u);
  assert.match(proof, /schemaMigrations["']\)\.findOne\(\{ _id: 3 \}\)/u);
  assert.match(restore, /staging\.getCollection\("schemaMigrations"\)/u);
  assert.match(restore, /schema=v3/u);
  assert.doesNotMatch(restore, /schema=v2/u);
  assert.doesNotMatch(restore, /\.collection\(/u);
  assert.match(stagingScript, /--tmpfs \/data\/db:rw,noexec,nosuid,size=1024m/u);
  assert.match(stagingScript, /--pull=never/u);
  assert.match(stagingScript, /compose up --pull never -d --wait mongo/u);
  assert.match(stagingScript, /compose run --pull never --rm mongo-init/u);
  assert.match(stagingScript, /--archive="\/staging-backups\/\$archive_partial"/u);
  assert.match(stagingScript, /--bind ".staging\/backups\/\$archive"/u);
  assert.match(stagingScript, /--verify ".staging\/backups\/\$archive"/u);
  assert.ok(stagingScript.indexOf("--verify \".staging/backups/$archive\"") < stagingScript.indexOf("docker run --pull=never"));
  assert.ok(stagingScript.indexOf("--archive=\"/staging-backups/$archive_partial\"") < stagingScript.indexOf("mv --no-clobber"));
  assert.ok(stagingScript.indexOf("mv --no-clobber") < stagingScript.indexOf("--bind \".staging/backups/$archive\""));
  assert.ok(stagingScript.indexOf("--source \".staging/backups/$manifest\"") < stagingScript.indexOf("mongodump"));
  assert.doesNotMatch(stagingScript, /\bnpx\b|pnpm install|npm install/u);
  assert.match(nodeRuntime, /MISE_AUTO_INSTALL=0 mise exec node@22\.18\.0/u);
  assert.match(stagingScript, /consistency=UNESTABLISHED; acceptance=NOT_VERIFIED/u);
  assert.match(stagingScript, /EXTERNAL_DEPENDENCY_REQUIRED, not offline-safe/u);
  assert.match(stagingScript, /Repository-local tsx is missing from node_modules/u);
  assert.match(stagingScript, /Required Docker image .* is not cached locally; this operation will not pull images\./u);
  assert.match(stagingScript, /^verify_restore_target\(\) \{/mu);
  assert.match(stagingScript, /docker image inspect --format '\{\{\.Id\}\}' "\$restore_image"/u);
  assert.match(stagingScript, /docker inspect --format '\{\{\.Image\}\}' "\$restore_target"/u);
  assert.ok(stagingScript.indexOf("verify_restore_target\n  docker exec") < stagingScript.indexOf("mongorestore"));
  assert.match(stagingScript, /destination\.getCollectionNames\(\)\.length !== 0/u);
  assert.match(stagingScript, /restore_started=0/u);
  assert.doesNotMatch(stagingScript, /local stopped=0/u);
  for (const script of [proof, health, init]) assert.match(script, /authResult\.ok === 1/u);
  assert.match(dockerfile, /npm install --global --no-fund --no-audit pnpm@12\.23\.0/u);
  assert.doesNotMatch(dockerfile, /corepack prepare pnpm/u);
  assert.match(compose, /NITISARA_READINESS_TOKEN: \$\{STAGING_READINESS_TOKEN:\?Run pnpm staging:init first\}/u);
  assert.match(compose, /'x-readiness-token': process\.env\.NITISARA_READINESS_TOKEN/u);
  assert.match(compose, /interval: 30s/u);
  assert.match(compose, /timeout: 10s/u);
  assert.doesNotMatch(compose, /loopback-staging-readiness-probe/u);
  assert.match(localQualification, /randomBytes\(32\)\.toString\("base64url"\)/u);
  assert.match(localQualification, /Next\.js is missing from the existing node_modules install/u);
  assert.doesNotMatch(localQualification, /pnpm install/u);
  assert.match(localQualification, /docker run --pull=never/u);
  assert.doesNotMatch(localQualification, /NITISARA_READINESS_TOKEN=loopback-/u);
  assert.match(releaseQualification, /const readinessToken = process\.env\.NITISARA_READINESS_TOKEN/u);
  assert.doesNotMatch(releaseQualification, /loopback-staging-readiness-probe/u);
  assert.equal(packageJson.scripts?.["staging:db-start"], "bash scripts/staging.sh db-start");
  for (const script of [stagingScript, localQualification, finalCheck, mutationRunner]) {
    assert.match(script, /MISE_AUTO_INSTALL=0 mise exec node@22\.18\.0/u);
    assert.match(script, /runtime_prefix=\(env MISE_AUTO_INSTALL=0 mise exec node@22\.18\.0 --\)/u);
  }
});

test("isolated restore diagnostic reports schema v3", async () => {
  const restore = await readFile(new URL("../../docker/staging/restore-verify.js", import.meta.url), "utf8");
  assert.match(restore, /schema=v3/u);
  assert.doesNotMatch(restore, /schema=v2/u);
  assert.match(restore, /\]\.sort\(\);\s*const names = staging\.getCollectionNames\(\)\.sort\(\)/u);
  assert.match(restore, /find\(\{\}\)\.sort\(\{ _id: -1 \}\)\.limit\(1\)\.next\(\)/u);
  assert.match(restore, /versionType === "Long"/u);
  assert.match(restore, /restore_required_index_mismatch/u);
});

test("restore verifier compares every restored validator with the canonical schema v3 definition", async () => {
  const source = await readFile(new URL("../../docker/staging/restore-verify.js", import.meta.url), "utf8");
  const expectedCollections = [...MONGO_SCHEMA_V3_COLLECTIONS];
  type Marker = { _id: unknown; appliedAt?: unknown };
  type Fixture = {
    collectionNames?: string[];
    markers?: Marker[];
    missingIndex?: string;
    wrongIndex?: string;
    wrongIndexOption?: string;
    reorderedIndex?: string;
    duplicateIndex?: boolean;
    missingValidator?: string;
    wrongValidator?: string;
    nestedValidatorChange?: string;
    typeMismatch?: string;
    wrongValidationLevel?: string;
    wrongValidationAction?: string;
    unsupportedCanonicalVersion?: boolean;
    missingExpectedValidator?: string;
    extraIndex?: boolean;
    reorderedExtraIndex?: boolean;
    approvedExtension?: boolean;
  };
  const verify = (fixture: Fixture = {}): string[] => {
    const canonical = structuredClone({
      schemaVersion: 3,
      collections: MONGO_SCHEMA_V3_COLLECTIONS,
      validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
      validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
      approvedIndexes: canonicalApprovedIndexes(),
      validators: MONGO_SCHEMA_V3_VALIDATORS,
    }) as {
      schemaVersion: number;
      validationLevel: string;
      validationAction: string;
      approvedIndexes: Array<Record<string, unknown>>;
      validators: Record<string, Record<string, unknown>>;
    };
    const actualValidators = structuredClone(MONGO_SCHEMA_V3_VALIDATORS) as Record<string, Record<string, unknown>>;
    if (fixture.unsupportedCanonicalVersion) canonical.schemaVersion = 4;
    if (fixture.missingExpectedValidator) delete canonical.validators[fixture.missingExpectedValidator];
    if (fixture.wrongValidator) actualValidators[fixture.wrongValidator] = { $jsonSchema: { bsonType: "object" } };
    if (fixture.nestedValidatorChange) {
      const schema = actualValidators[fixture.nestedValidatorChange]!.$jsonSchema as Record<string, unknown>;
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      properties.title = { ...properties.title, maxLength: 501 };
    }
    if (fixture.typeMismatch) {
      const schema = actualValidators[fixture.typeMismatch]!.$jsonSchema as Record<string, unknown>;
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      properties.acct = { bsonType: "string" };
    }
    const indexesByCollection = new Map<string, Record<string, unknown>[]>(MONGO_SCHEMA_V3_COLLECTIONS.map((name) => [
      name,
      [{ name: "_id_", key: { _id: 1 } }],
    ]));
    for (const requirement of MONGO_REQUIRED_INDEXES) {
      const indexes = indexesByCollection.get(requirement.collection)!;
      indexes.push({ name: requirement.options.name, key: requirement.key, ...requirement.options });
      indexesByCollection.set(requirement.collection, indexes);
    }
    const approvedExtension = canonicalMongoIndexDefinition("contracts", {
      name: "owner_approved_contract_updated", key: { updatedAt: -1 },
    });
    assert.ok(approvedExtension);
    if (fixture.approvedExtension) {
      canonical.approvedIndexes.push(approvedExtension);
      indexesByCollection.get("contracts")!.push({
        name: approvedExtension.name,
        key: { updatedAt: -1 },
      });
    }
    if (fixture.extraIndex || fixture.reorderedExtraIndex) {
      indexesByCollection.get("contracts")!.push({
        name: "unapproved_contract_extra",
        key: fixture.reorderedExtraIndex ? { updatedAt: -1, createdAt: -1 } : { updatedAt: -1 },
      });
    }
    const operationIndexes = indexesByCollection.get("contractOperations")!;
    if (fixture.missingIndex) {
      indexesByCollection.set("contractOperations", operationIndexes.filter((index) => index.name !== fixture.missingIndex));
    }
    if (fixture.wrongIndex) {
      const changed = indexesByCollection.get("contractOperations")!.find((index) => index.name === fixture.wrongIndex)!;
      changed.key = { userId: 1, keyHash: -1 };
    }
    if (fixture.wrongIndexOption) {
      const changed = indexesByCollection.get("contractOperations")!.find((index) => index.name === fixture.wrongIndexOption)!;
      changed.unique = false;
    }
    if (fixture.reorderedIndex) {
      const changed = indexesByCollection.get("contractOperations")!.find((index) => index.name === fixture.reorderedIndex)!;
      changed.key = Object.fromEntries(Object.entries(changed.key as Record<string, unknown>).reverse());
    }
    if (fixture.duplicateIndex) {
      indexesByCollection.get("contractOperations")!.push({
        name: "contract_operations_recovery_duplicate",
        key: { state: 1, updatedAt: 1, _id: 1 },
        unique: true,
      });
    }
    const markers = fixture.markers ?? [{ _id: new Int32(1), appliedAt: "synthetic-v1" }, { _id: Long.fromNumber(3), appliedAt: "synthetic-v3" }];
    const staging = {
      getCollectionNames: () => fixture.collectionNames ?? expectedCollections,
      getCollectionInfos: ({ name }: { name: string }) => fixture.missingValidator === name ? [] : [{
        name,
        options: {
          validationLevel: fixture.wrongValidationLevel === name ? "moderate" : MONGO_SCHEMA_VALIDATION_LEVEL,
          validationAction: fixture.wrongValidationAction === name ? "warn" : MONGO_SCHEMA_VALIDATION_ACTION,
          validator: actualValidators[name],
        },
      }],
      getCollection(name: string) {
        return {
          find() {
            return {
              sort(sort: Record<string, number>) {
                assert.equal(sort._id, -1);
                return {
                  limit(limit: number) {
                    assert.equal(limit, 1);
                    return {
                      next() {
                        const numeric = (value: unknown) => typeof value === "number" ? value : Number(String(value));
                        return [...markers].sort((left, right) => numeric(right._id) - numeric(left._id))[0] ?? null;
                      },
                    };
                  },
                };
              },
            };
          },
          getIndexes: () => indexesByCollection.get(name) ?? [{ name: "_id_", key: { _id: 1 } }],
          countDocuments: () => 0,
        };
      },
    };
    const output: string[] = [];
    runInNewContext(source, {
      db: { getSiblingDB(name: string) { assert.equal(name, "nitisara-staging-restore"); return staging; } },
      print(message: string) { output.push(message); },
      NITISARA_RESTORE_EXPECTATION: canonical,
    });
    return output;
  };

  assert.match(verify()[0]!, /PASS isolated restore: schema=v3 collections=15 validators=15 canonical-indexes=/u);
  assert.match(verify({ markers: [{ _id: new Int32(1) }, { _id: Long.fromNumber(2) }, { _id: Long.fromNumber(3), appliedAt: "latest" }] })[0]!, /schema=v3/u);
  assert.match(verify({ markers: [{ _id: 3, appliedAt: "number" }] })[0]!, /schema=v3/u);
  assert.match(verify()[0]!, /PASS isolated restore/u);
  assert.match(verify()[0]!, /PASS isolated restore/u);

  assert.throws(() => verify({ collectionNames: expectedCollections.filter((name) => name !== "templates") }), /restore_collection_inventory_mismatch/u);
  assert.throws(() => verify({ missingIndex: "contract_operations_ttl" }), /restore_required_index_mismatch:contractOperations:contract_operations_ttl/u);
  assert.throws(() => verify({ wrongIndex: "contract_operations_owner_key" }), /restore_required_index_mismatch:contractOperations:contract_operations_owner_key/u);
  assert.throws(() => verify({ wrongIndexOption: "contract_operations_owner_key" }), /restore_required_index_mismatch:contractOperations:contract_operations_owner_key/u);
  assert.throws(() => verify({ reorderedIndex: "contract_operations_owner_key" }), /restore_required_index_mismatch:contractOperations:contract_operations_owner_key/u);
  assert.throws(() => verify({ duplicateIndex: true }), /restore_unapproved_index:contractOperations/u);
  assert.throws(() => verify({ extraIndex: true }), /restore_unapproved_index:contracts/u);
  assert.throws(() => verify({ reorderedExtraIndex: true }), /restore_unapproved_index:contracts/u);
  assert.match(verify({ approvedExtension: true })[0]!, /PASS isolated restore/u);
  assert.throws(() => verify({ markers: [{ _id: 1, appliedAt: "v1" }, { _id: 3, appliedAt: "v3" }, { _id: 4, appliedAt: "future" }] }), /restore_schema_version_mismatch/u);
  assert.throws(() => verify({ markers: [{ _id: Long.fromNumber(2), appliedAt: "incomplete" }] }), /restore_schema_version_mismatch/u);
  assert.throws(() => verify({ markers: [{ _id: new Double(3), appliedAt: "wrong-bson-type" }] }), /restore_schema_version_mismatch/u);
  assert.throws(() => verify({ missingValidator: "contractOperations" }), /restore_collection_validator_mismatch:contractOperations/u);
  assert.throws(() => verify({ wrongValidator: "profiles" }), /restore_validator_mismatch:profiles/u);
  assert.throws(() => verify({ nestedValidatorChange: "contracts" }), /restore_validator_mismatch:contracts/u);
  assert.throws(() => verify({ typeMismatch: "profiles" }), /restore_validator_mismatch:profiles/u);
  assert.throws(() => verify({ wrongValidationLevel: "templates" }), /restore_validation_level_mismatch:templates/u);
  assert.throws(() => verify({ wrongValidationAction: "staffAccess" }), /restore_validation_action_mismatch:staffAccess/u);
  assert.throws(() => verify({ unsupportedCanonicalVersion: true }), /restore_canonical_schema_version_unsupported/u);
  assert.throws(() => verify({ missingExpectedValidator: "templates" }), /restore_canonical_validator_inventory_mismatch/u);
});

test("canonical restore bundle preserves compound-index field order", () => {
  const ownerKey = canonicalApprovedIndexes().find(({ name }) => name === "contract_operations_owner_key");
  assert.ok(ownerKey);
  assert.deepEqual(ownerKey.key, [["userId", 1], ["keyHash", 1]]);
  assert.notEqual(canonicalJson(ownerKey.key), canonicalJson([...ownerKey.key].reverse()));
  assert.equal(MONGO_APPROVED_INDEX_EXTENSIONS.length, 0);
});

test("staging data manifests bind the source and restore to the canonical schema v3 validators", async () => {
  const indexesByCollection = new Map<string, Record<string, unknown>[]>(MONGO_SCHEMA_V3_COLLECTIONS.map((name) => [
    name,
    [{ name: "_id_", key: { _id: 1 } }],
  ]));
  for (const requirement of MONGO_REQUIRED_INDEXES) {
    const list = indexesByCollection.get(requirement.collection)!;
    list.push({ name: requirement.options.name, key: requirement.key, ...requirement.options });
    indexesByCollection.set(requirement.collection, list);
  }
  const makeDb = (version: number | Long, options: {
    omitLastIndex?: boolean;
    extraIndex?: string;
    reorderedIndex?: string;
    wrongDirection?: string;
    changedTtl?: string;
    duplicateIndex?: string;
    missingValidator?: string;
    wrongValidator?: string;
    nestedValidatorChange?: string;
    typeMismatch?: string;
    wrongValidationLevel?: string;
    wrongValidationAction?: string;
    extraCollection?: string;
  } = {}) => {
    const actualIndexes = new Map([...indexesByCollection].map(([name, indexes]) => [name, structuredClone(indexes)] as const));
    if (options.omitLastIndex) {
      const last = MONGO_REQUIRED_INDEXES.at(-1)!;
      actualIndexes.set(last.collection, (actualIndexes.get(last.collection) ?? []).filter((index) => index.name !== last.options.name));
    }
    if (options.extraIndex) {
      actualIndexes.get(options.extraIndex)!.push({ name: "unapproved_fixture_index", key: { updatedAt: -1 } });
    }
    if (options.reorderedIndex) {
      const index = actualIndexes.get("contracts")!.find((candidate) => candidate.name === options.reorderedIndex)!;
      index.key = Object.fromEntries(Object.entries(index.key as Record<string, unknown>).reverse());
    }
    if (options.wrongDirection) {
      const index = actualIndexes.get("profiles")!.find((candidate) => candidate.name === options.wrongDirection)!;
      index.key = { email: -1 };
    }
    if (options.changedTtl) {
      const index = actualIndexes.get("contractOperations")!.find((candidate) => candidate.name === options.changedTtl)!;
      index.expireAfterSeconds = 1;
    }
    if (options.duplicateIndex) {
      const index = actualIndexes.get("contractOperations")!.find((candidate) => candidate.name === options.duplicateIndex)!;
      actualIndexes.get("contractOperations")!.push({ ...index, name: `${String(index.name)}-duplicate` });
    }
    const validators = structuredClone(MONGO_SCHEMA_V3_VALIDATORS) as Record<string, Record<string, unknown>>;
    if (options.wrongValidator) validators[options.wrongValidator] = { $jsonSchema: { bsonType: "object" } };
    if (options.nestedValidatorChange) {
      const schema = validators[options.nestedValidatorChange]!.$jsonSchema as Record<string, unknown>;
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      properties.title = { ...properties.title, maxLength: 501 };
    }
    if (options.typeMismatch) {
      const schema = validators[options.typeMismatch]!.$jsonSchema as Record<string, unknown>;
      const properties = schema.properties as Record<string, Record<string, unknown>>;
      properties.acct = { bsonType: "string" };
    }
    const emptyCursor = { async *[Symbol.asyncIterator]() {} };
    const db = {
      collection(name: string) {
        return {
          async findOne(_filter: unknown, options: unknown) {
            assert.deepEqual(options, { sort: { _id: -1 } });
            return { _id: version, appliedAt: "synthetic-applied-at" };
          },
          find() { return { sort: () => emptyCursor }; },
          async indexes() { return actualIndexes.get(name) ?? [{ name: "_id_", key: { _id: 1 } }]; },
          listIndexes() { return { toArray: async () => actualIndexes.get(name) ?? [{ name: "_id_", key: { _id: 1 } }] }; },
        };
      },
      listCollections(filter: { name?: string }) {
        return filter.name
          ? {
            next: async () => ({
              options: {
                validationLevel: options.wrongValidationLevel === filter.name ? "moderate" : MONGO_SCHEMA_VALIDATION_LEVEL,
                validationAction: options.wrongValidationAction === filter.name ? "warn" : MONGO_SCHEMA_VALIDATION_ACTION,
                ...(!options.missingValidator || options.missingValidator !== filter.name
                  ? { validator: validators[filter.name!]! }
                  : {}),
              },
            }),
          }
          : { toArray: async () => [
            ...MONGO_SCHEMA_V3_COLLECTIONS.map((name) => ({ name })),
            ...(options.extraCollection ? [{ name: options.extraCollection }] : []),
          ] };
      },
    };
    return db;
  };

  await assert.rejects(createStagingDataManifest(makeDb(4) as unknown as Db), /staging_schema_v3_required/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { omitLastIndex: true }) as unknown as Db), /staging_schema_v3_required_indexes_mismatch/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { extraIndex: "productSettings" }) as unknown as Db), /staging_index_inventory_mismatch:productSettings/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { reorderedIndex: "contracts_user_created_cursor" }) as unknown as Db), /staging_schema_v3_required_indexes_mismatch/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { wrongDirection: "profiles_email" }) as unknown as Db), /staging_schema_v3_required_indexes_mismatch/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { changedTtl: "contract_operations_ttl" }) as unknown as Db), /staging_schema_v3_required_indexes_mismatch/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { duplicateIndex: "contract_operations_recovery" }) as unknown as Db), /staging_schema_v3_required_indexes_mismatch/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { wrongValidator: "profiles" }) as unknown as Db), /staging_validator_mismatch:profiles/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { nestedValidatorChange: "contracts" }) as unknown as Db), /staging_validator_mismatch:contracts/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { typeMismatch: "profiles" }) as unknown as Db), /staging_validator_mismatch:profiles/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { missingValidator: "templates" }) as unknown as Db), /staging_validator_mismatch:templates/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { wrongValidationLevel: "contracts" }) as unknown as Db), /staging_validation_policy_mismatch:contracts/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { wrongValidationAction: "staffAccess" }) as unknown as Db), /staging_validation_policy_mismatch:staffAccess/u);
  await assert.rejects(createStagingDataManifest(makeDb(3, { extraCollection: "unexpected" }) as unknown as Db), /staging_schema_v3_collection_inventory_mismatch/u);

  const sharedIncorrectValidator = makeDb(3, { wrongValidator: "profiles" }) as unknown as Db;
  await assert.rejects(createStagingDataManifest(sharedIncorrectValidator), /staging_validator_mismatch:profiles/u);
  await assert.rejects(createStagingDataManifest(sharedIncorrectValidator), /staging_validator_mismatch:profiles/u);

  const manifest = await createStagingDataManifest(makeDb(3) as unknown as Db);
  assert.equal(manifest.manifestFormatVersion, 3);
  assert.equal(manifest.schemaVersion, 3);
  assert.match(manifest.canonicalValidatorsSha256, /^[a-f0-9]{64}$/u);
  assert.match(manifest.canonicalIndexesSha256, /^[a-f0-9]{64}$/u);
  assert.equal(manifest.canonicalIndexesSha256, sha256(canonicalJson(canonicalApprovedIndexes())));
  assert.match(manifest.restoreExpectationSha256, /^[a-f0-9]{64}$/u);
  assert.equal(manifest.collections.length, 15);
  assert.ok(manifest.collections.every((item) => Array.isArray(item.indexes)
    && canonicalJson(item.indexes) === canonicalJson(MONGO_CANONICAL_INDEX_INVENTORY.filter((index) => index.collection === item.name))));
  assert.deepEqual(parseStagingDataManifest(manifest), manifest);
  assert.ok(manifest.collections.every((item) => /^[a-f0-9]{64}$/u.test(item.canonicalValidatorSha256)));
  const longManifest = await createStagingDataManifest(makeDb(Long.fromNumber(3)) as unknown as Db);
  assert.equal(longManifest.schemaVersion, 3);
});

test("offline qualification refuses missing dependencies and Mongo images without installing or pulling", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-offline-qualification-"));
  const bin = path.join(root, "bin");
  const scriptRoot = path.join(root, "scripts");
  const log = { docker: path.join(root, "docker.log"), pnpm: path.join(root, "pnpm.log"), mise: path.join(root, "mise.log") };
  const fakePath = `${bin}:/usr/bin:/bin`;

  async function executable(name: string, contents: string): Promise<void> {
    const destination = path.join(bin, name);
    await writeFile(destination, contents, { mode: 0o700 });
    await chmod(destination, 0o700);
  }

  try {
    await Promise.all([mkdir(bin), mkdir(scriptRoot), mkdir(path.join(root, "node_modules/.bin"), { recursive: true })]);
    await writeFile(path.join(root, "node_modules/.bin/tsx"), "", { mode: 0o700 });
    await chmod(path.join(root, "node_modules/.bin/tsx"), 0o700);
    await writeFile(path.join(root, "package.json"), JSON.stringify({ packageManager: "pnpm@12.23.0" }));
    await writeFile(path.join(scriptRoot, "local-qualification.sh"), await readFile(new URL("../../scripts/local-qualification.sh", import.meta.url), "utf8"));
    await writeFile(path.join(scriptRoot, "staging.sh"), await readFile(new URL("../../scripts/staging.sh", import.meta.url), "utf8"));
    await mkdir(path.join(root, ".staging/backups"), { recursive: true });
    await writeFile(path.join(root, ".staging/backups/nitisara-staging-fixture.archive.gz"), "fixture archive");
    await writeFile(path.join(root, ".staging/backups/nitisara-staging-fixture.manifest.json"), "{}");
    await writeFile(path.join(root, ".staging/backups/nitisara-staging-fixture.validators.js"), "fixture validator bundle");
    await writeFile(path.join(root, ".staging/backups/nitisara-staging-fixture.integrity.json"), "{}");

    await executable("node", `#!/bin/bash
case "\${1:-}" in
  --version) printf 'v22.18.0\\n' ;;
  -e) case "\${2:-}" in *packageManager*) printf '12.23.0' ;; *randomBytes*) printf '%043d' 0 ;; *) exit 2 ;; esac ;;
  -) cat >/dev/null; printf 'PASS config: local MongoDB, loopback origin, external provider values disabled\\n' ;;
  *) exit 2 ;;
esac
`);
    await executable("pnpm", `#!/bin/bash
printf '%s\\n' "$*" >> "$PNPM_LOG"
if [[ "\${1:-}" == --version ]]; then printf '12.23.0\\n'; exit 0; fi
if [[ "\${1:-}" == exec ]]; then exit 0; fi
exit 42
`);
    await executable("docker", `#!/bin/bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case "\${1:-}" in
  info) exit 0 ;;
  image) [[ "\${DOCKER_IMAGE_PRESENT:-0}" == 1 ]] ;;
  compose) [[ " $* " == *" config --quiet "* ]] ;;
  run) exit 99 ;;
  *) exit 0 ;;
esac
`);
    await executable("setsid", "#!/bin/bash\nexit 0\n");
    await executable("mise", `#!/bin/bash
if [[ "\${MISE_AUTO_INSTALL:-}" != "0" ]]; then
  printf 'auto-install-enabled\\n' >> "$MISE_LOG"
  exit 88
fi
printf 'auto-install-disabled\\n' >> "$MISE_LOG"
[[ "\${1:-}" == exec && "\${2:-}" == node@22.18.0 && "\${3:-}" == -- ]] || exit 89
shift 3
exec "$@"
`);

    const local = spawnSync("/bin/bash", [path.join(scriptRoot, "local-qualification.sh")], {
      cwd: root,
      env: { PATH: fakePath, HOME: root, NODE_ENV: "test", DOCKER_LOG: log.docker, PNPM_LOG: log.pnpm, MISE_LOG: log.mise, DOCKER_IMAGE_PRESENT: "1" },
      encoding: "utf8",
      timeout: 20_000,
    });
    assert.equal(local.status, 1, local.stderr);
    assert.match(local.stderr, /Next\.js is missing from the existing node_modules install/u);
    assert.equal(await readFile(log.pnpm, "utf8"), "--version\n");
    assert.match(await readFile(log.mise, "utf8"), /auto-install-disabled/u);
    assert.doesNotMatch(await readFile(log.mise, "utf8"), /auto-install-enabled/u);
    assert.doesNotMatch(await readFile(log.docker, "utf8"), /\brun\b/u);

    await writeFile(log.docker, "");
    await unlink(path.join(root, "node_modules/.bin/tsx"));
    const missingTsx = spawnSync("/bin/bash", [path.join(scriptRoot, "staging.sh"), "restore-check"], {
      cwd: root,
      env: { PATH: fakePath, HOME: root, NODE_ENV: "test", DOCKER_LOG: log.docker, PNPM_LOG: log.pnpm, MISE_LOG: log.mise, DOCKER_IMAGE_PRESENT: "0" },
      encoding: "utf8",
      timeout: 20_000,
    });
    assert.equal(missingTsx.status, 1, missingTsx.stderr);
    assert.match(missingTsx.stderr, /Repository-local tsx is missing from node_modules/u);
    await writeFile(path.join(root, "node_modules/.bin/tsx"), "", { mode: 0o700 });
    await chmod(path.join(root, "node_modules/.bin/tsx"), 0o700);
    await writeFile(log.docker, "");
    const restore = spawnSync("/bin/bash", [path.join(scriptRoot, "staging.sh"), "restore-check"], {
      cwd: root,
      env: { PATH: fakePath, HOME: root, NODE_ENV: "test", DOCKER_LOG: log.docker, PNPM_LOG: log.pnpm, MISE_LOG: log.mise, DOCKER_IMAGE_PRESENT: "0" },
      encoding: "utf8",
      timeout: 20_000,
    });
    assert.equal(restore.status, 1, restore.stderr);
    assert.match(restore.stderr, /not cached locally; this operation will not pull images/u);
    const dockerCalls = await readFile(log.docker, "utf8");
    assert.match(dockerCalls, /image inspect mongo:8\.0@sha256:/u);
    assert.doesNotMatch(dockerCalls, /\brun\b/u);
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  }
});

test("staging backup manifests are deterministic and detect changed document contents", () => {
  const row = { _id: "synthetic-row", terms: { annual: 4, monthly: 1 } };
  assert.equal(canonicalJson({ z: 1, a: { y: 2, b: 3 } }), canonicalJson({ a: { b: 3, y: 2 }, z: 1 }));
  assert.equal(digestDocuments([row]), digestDocuments([{ _id: "synthetic-row", terms: { annual: 4, monthly: 1 } }]));
  assert.notEqual(digestDocuments([row]), digestDocuments([{ ...row, terms: { annual: 5, monthly: 1 } }]));
  assert.match(stableDocumentJson({ _id: "synthetic-row", amount: 125 }), /synthetic-row/u);
});

test("staging dump integrity binds gzip bytes and schema-v3 manifest without qualifying consistency", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-backup-integrity-"));
  const directory = path.join(root, ".staging/backups");
  const archiveValue = ".staging/backups/nitisara-staging-fixture.archive.gz";
  const archivePath = path.join(root, archiveValue);
  const dataManifestPath = path.join(directory, "nitisara-staging-fixture.manifest.json");
  const integrityPath = path.join(directory, "nitisara-staging-fixture.integrity.json");
  const { manifest: dataManifest, validators } = canonicalRestoreBundle();

  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(dataManifestPath, `${JSON.stringify(dataManifest)}\n`, { mode: 0o600 });
    const compressed = gzipSync(Buffer.from("synthetic archive payload"));
    await writeFile(archivePath, compressed, { mode: 0o600 });
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_canonical_validator_bundle_missing_or_invalid/u);
    await writeFile(path.join(directory, "nitisara-staging-fixture.validators.js"), validators, { mode: 0o600 });
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_integrity_manifest_missing_or_invalid/u);

    const created = await createStagingBackupIntegrityManifest(root, archiveValue, "fixture-20261210-1", "2026-12-10T00:00:00.000Z");
    assert.equal(created.archiveBytes, compressed.byteLength);
    assert.equal(created.mongoSchemaVersion, 3);
    assert.equal(created.consistencyState, "UNESTABLISHED");
    assert.equal(created.writeFence, "NOT_APPLIED");
    assert.equal(created.acceptanceState, "NOT_VERIFIED");
    assert.equal((await verifyStagingBackupIntegrityManifest(root, archiveValue)).backupId, "fixture-20261210-1");

    await writeFile(archivePath, gzipSync(Buffer.from("changed archive payload")));
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_archive_(?:size|digest)_mismatch/u);
    await writeFile(archivePath, compressed);
    await writeFile(dataManifestPath, `${JSON.stringify({ ...dataManifest, schemaAppliedAt: "2026-12-11T00:00:00.000Z" })}\n`);
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_data_manifest_digest_mismatch/u);

    await writeFile(dataManifestPath, `${JSON.stringify(dataManifest)}\n`);
    const sidecar = JSON.parse(await readFile(integrityPath, "utf8")) as Record<string, unknown>;
    sidecar.archiveSha256 = "0".repeat(64);
    await writeFile(integrityPath, JSON.stringify(sidecar));
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_archive_digest_mismatch/u);
    sidecar.archiveSha256 = created.archiveSha256;
    sidecar.backupId = "../wrong-id";
    await writeFile(integrityPath, JSON.stringify(sidecar));
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_integrity_manifest_invalid_or_not_accepted/u);
    sidecar.backupId = created.backupId;
    sidecar.archiveName = "nitisara-staging-other.archive.gz";
    await writeFile(integrityPath, JSON.stringify(sidecar));
    await assert.rejects(verifyStagingBackupIntegrityManifest(root, archiveValue), /staging_backup_integrity_manifest_identity_mismatch/u);
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  }
});

test("staging backup integrity rejects missing, empty, truncated, wrong-schema, and incomplete artifacts", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-backup-failures-"));
  const directory = path.join(root, ".staging/backups");
  const archiveValue = ".staging/backups/nitisara-staging-fixture.archive.gz";
  const archivePath = path.join(root, archiveValue);
  const dataManifestPath = path.join(directory, "nitisara-staging-fixture.manifest.json");
  const { manifest: validManifest, validators } = canonicalRestoreBundle();
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(dataManifestPath, JSON.stringify(validManifest), { mode: 0o600 });
    await writeFile(path.join(directory, "nitisara-staging-fixture.validators.js"), validators, { mode: 0o600 });
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"), /staging_backup_archive_missing_or_incomplete/u);
    await writeFile(archivePath, "", { mode: 0o600 });
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"), /staging_backup_archive_missing_or_incomplete/u);
    await writeFile(archivePath, gzipSync(Buffer.from("truncated gzip fixture")).subarray(0, 8));
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"));
    await writeFile(archivePath, gzipSync(Buffer.from("valid gzip fixture")));
    await writeFile(dataManifestPath, JSON.stringify({ ...validManifest, schemaVersion: 2 }));
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"), /staging_backup_schema_v3_manifest_required/u);
    await writeFile(dataManifestPath, "{}");
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"), /staging_backup_schema_v3_manifest_required/u);
    await writeFile(dataManifestPath, JSON.stringify({ ...validManifest, collections: [] }));
    await assert.rejects(createStagingBackupIntegrityManifest(root, archiveValue, "fixture", "2026-12-10T00:00:00.000Z"), /staging_backup_schema_v3_manifest_required/u);
  } finally {
    const { rm } = await import("node:fs/promises");
    await rm(root, { recursive: true, force: true });
  }
});
