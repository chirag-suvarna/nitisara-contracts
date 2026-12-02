import assert from "node:assert/strict";
import test from "node:test";

import {
  hasStoreMigrationOverrides,
  hasOnlyKnownStoreSyncArgs,
  hasUniqueStoreAssignments,
  isStoreSyncDryRun,
  isStoreSyncMissingTargetReview,
  isStoreSyncTargetAlreadyCurrent,
  parseProjectStoreName,
  projectStoreName,
  storeCopyFailureMessage,
  storeCutoverMessages,
  storeMigrationConfigMatches,
  STORE_MIGRATION_ENV_KEYS,
} from "../../src/lib/config/infra-names";
import { runSentryBeforeProviderChecks, sentryCliProjectStatus } from "../../src/lib/config/sentry-check";

const migrationEnv: Record<typeof STORE_MIGRATION_ENV_KEYS[number], string> = {
  PROJECT_SLUG: "nitisara",
  MONGODB_DB: "legacy-production",
  MONGODB_URI: "mongodb://mongo.example.invalid",
  CLOUDFLARE_R2_BUCKET_NAME: "legacy-production",
  CLOUDFLARE_R2_ENDPOINT: "https://r2.example.invalid",
  CLOUDFLARE_R2_ACCESS_KEY_ID: "token-for-test",
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: "token-for-test",
};

test("store migration reports the manual cutover and separate deployment action", () => {
  assert.deepEqual(storeCutoverMessages(true), [
    "PASS MongoDB and R2 data copied and verified; source stores retained; local configuration unchanged",
    "Before cutover, keep writes stopped. In Cloudflare, verify the target has r2.dev disabled and no public custom domain, and copy any required source R2 bucket-lock rules to the target. Replace temporary migration credentials with a target-bucket-scoped Object Read & Write token; set PROJECT_SLUG, MONGODB_URI, MONGODB_DB, CLOUDFLARE_R2_ENDPOINT, and CLOUDFLARE_R2_BUCKET_NAME to the target settings in .env.local and each deployment, then verify them before resuming writes.",
  ]);
  assert.deepEqual(storeCutoverMessages(false), [
    "PASS MongoDB and R2 names match PROJECT_SLUG for this configured endpoint; no copy is needed",
    "Verify each deployment's PROJECT_SLUG, MongoDB URI/database, and R2 endpoint/bucket before resuming writes.",
  ]);
});

test("store-copy recovery keeps safe verification details and hides provider errors", () => {
  assert.match(storeCopyFailureMessage("MongoDB verification failed for collection contracts"), /MongoDB verification failed for collection contracts/);
  assert.equal(
    storeCopyFailureMessage(),
    "Store copy failed; source stores and .env.local were retained, but target stores may contain partial data. Keep writes stopped, remove only target data verified from this failed copy, and remove the empty R2 target bucket only if you verify this run created it; rerun preflight before retrying.",
  );
});

test("store names follow a valid project slug and environment", () => {
  assert.equal(projectStoreName("nitisara", "production"), "nitisara-production");
  assert.deepEqual(parseProjectStoreName("nitisara-development"), { slug: "nitisara", environment: "development" });
  assert.deepEqual(parseProjectStoreName("nitisara-production"), { slug: "nitisara", environment: "production" });
  assert.equal(projectStoreName("north-star", "production"), "north-star-production");
  assert.deepEqual(parseProjectStoreName("north-star-production"), { slug: "north-star", environment: "production" });
  assert.deepEqual(parseProjectStoreName("nitisara-prod-staging"), { slug: "nitisara-prod", environment: "staging" });
});

test("target preparation is a write step rather than the default dry run", () => {
  assert.equal(isStoreSyncDryRun(false, false, false), true);
  assert.equal(isStoreSyncDryRun(false, false, true), false);
  assert.equal(isStoreSyncDryRun(false, true, false), false);
  assert.equal(isStoreSyncDryRun(true, false, false), false);
});

test("target preparation reports a no-op when source and target names already match", () => {
  assert.equal(isStoreSyncTargetAlreadyCurrent(true, true), true);
  assert.equal(isStoreSyncTargetAlreadyCurrent(true, false), false);
  assert.equal(isStoreSyncTargetAlreadyCurrent(false, true), false);
});

test("store sync accepts only documented flags and keeps the no-argument dry run valid", () => {
  assert.equal(hasOnlyKnownStoreSyncArgs([]), true);
  assert.equal(hasOnlyKnownStoreSyncArgs(["--preflight", "--maintenance-confirmed"]), true);
  assert.equal(hasOnlyKnownStoreSyncArgs(["--preflght"]), false);
  assert.equal(hasOnlyKnownStoreSyncArgs(["unexpected"]), false);
});

test("store review is required for a copy, not for an already-current Sentry sync", () => {
  assert.equal(isStoreSyncMissingTargetReview(true, false, false), true);
  assert.equal(isStoreSyncMissingTargetReview(true, false, true), false);
  assert.equal(isStoreSyncMissingTargetReview(true, true, false), false);
  assert.equal(isStoreSyncMissingTargetReview(false, false, false), false);
});

test("store names reject missing environments and illegal slugs", () => {
  for (const value of ["nitisara", "Nitisara-production", "nitisara--production", "-production", "nitisara-test"]) {
    assert.equal(parseProjectStoreName(value), null);
  }
});

test("store assignments ignore comments and multiline quoted values but reject real duplicates", () => {
  for (const quote of ["'", "\"", "`"]) {
    assert.equal(hasUniqueStoreAssignments([
      `NOTES=${quote}Example values:`,
      "and more notes",
      "MONGODB_DB=not-a-real-assignment",
      `and more notes${quote}`,
      "# MONGODB_DB=commented-out",
      "MONGODB_DB=old-production # local",
      "CLOUDFLARE_R2_BUCKET_NAME=old-production",
    ].join("\n")), true);
  }
  assert.equal(hasUniqueStoreAssignments(
    "MONGODB_DB=old-production\nexport MONGODB_DB=old-production\nCLOUDFLARE_R2_BUCKET_NAME=old-production\n",
  ), false);
  assert.equal(hasUniqueStoreAssignments("MONGODB_DB=old-production\n"), false);
  assert.equal(hasUniqueStoreAssignments([
    "MONGODB_DB=old-production",
    "CLOUDFLARE_R2_BUCKET_NAME=old-production",
    'NOTES="never closes',
  ].join("\n")), false);
  assert.equal(hasUniqueStoreAssignments([
    'NOTES="never closes',
    "MONGODB_DB=hidden-in-an-open-quote",
    "CLOUDFLARE_R2_BUCKET_NAME=hidden-in-an-open-quote",
  ].join("\n")), false);
  assert.equal(hasUniqueStoreAssignments([
    'NOTES=the " character is ordinary here',
    "MONGODB_DB=old-production",
    "CLOUDFLARE_R2_BUCKET_NAME=old-production",
  ].join("\n")), true);
});

test("store assignment scanning honors dotenv quote and delimiter forms", () => {
  for (const quote of ["'", "\"", "`"]) {
    assert.equal(hasUniqueStoreAssignments(
    `export  MONGODB_DB = ${quote}old-production${quote} # local\nCLOUDFLARE_R2_BUCKET_NAME :  old-production\n`,
    ), true);
  }
  assert.equal(hasUniqueStoreAssignments(
    "MONGODB_DB=old-production\nCLOUDFLARE_R2_BUCKET_NAME=old-production\nCLOUDFLARE_R2_BUCKET_NAME:old-production\n",
  ), true);
  assert.equal(hasUniqueStoreAssignments(
    "MONGODB_DB=old-production\nexportMONGODB_DB=old-production\nCLOUDFLARE_R2_BUCKET_NAME=old-production\n",
  ), true);
});

test("store assignment scanning tracks escaped quote parity in multiline values", () => {
  const evenBackslashes = [
    "NOTES='closed\\\\'",
    "MONGODB_DB=old-production",
    "CLOUDFLARE_R2_BUCKET_NAME=old-production",
  ].join("\n");
  assert.equal(hasUniqueStoreAssignments(evenBackslashes), true);

  const oddBackslash = [
    "NOTES='open\\'",
    "MONGODB_DB=not-an-assignment",
    "close'",
    "MONGODB_DB=old-production",
    "CLOUDFLARE_R2_BUCKET_NAME=old-production",
  ].join("\n");
  assert.equal(hasUniqueStoreAssignments(oddBackslash), true);

  assert.equal(hasUniqueStoreAssignments([
    'NOTES="value continues',
    '"',
    "MONGODB_DB=old-production",
    "CLOUDFLARE_R2_BUCKET_NAME=old-production",
  ].join("\n")), true);
});

test("migration rejects inherited shell and higher-priority dotenv overrides", () => {
  const files = [{ env: {} }, { env: {} }, { env: { MONGODB_URI: "mongodb://example.invalid" } }];
  assert.equal(hasStoreMigrationOverrides({}, files, 1), false);
  assert.equal(hasStoreMigrationOverrides({ CLOUDFLARE_R2_SECRET_ACCESS_KEY: "token-for-test" }, files, 1), true);
  assert.equal(hasStoreMigrationOverrides({}, [{ env: { CLOUDFLARE_R2_ENDPOINT: "https://example.invalid" } }, ...files], 2), true);
});

test("migration uses the same effective store endpoints and credentials it loaded from .env.local", () => {
  assert.equal(storeMigrationConfigMatches(migrationEnv, { ...migrationEnv }), true);
  assert.equal(storeMigrationConfigMatches(migrationEnv, { ...migrationEnv, MONGODB_URI: "mongodb://example.invalid" }), false);
  assert.equal(storeMigrationConfigMatches(migrationEnv, { ...migrationEnv, CLOUDFLARE_R2_ENDPOINT: "https://example.invalid" }), false);
  assert.equal(storeMigrationConfigMatches(migrationEnv, { ...migrationEnv, CLOUDFLARE_R2_SECRET_ACCESS_KEY: undefined }), false);
});

test("Sentry check completes before any other provider check starts", async () => {
  const events: string[] = [];
  const checks = await runSentryBeforeProviderChecks(async () => {
    events.push("sentry:start");
    await new Promise((resolve) => setTimeout(resolve, 5));
    events.push("sentry:done");
    return "sentry";
  }, [async () => {
    events.push("provider:start");
    return "provider";
  }]);

  assert.deepEqual(events, ["sentry:start", "sentry:done", "provider:start"]);
  assert.deepEqual(checks, ["provider", "sentry"]);
});

test("Sentry CLI distinguishes a missing project from a display-name mismatch", () => {
  assert.deepEqual(sentryCliProjectStatus(undefined, "Nitisara Contracts"), {
    ok: false,
    detail: "authenticated CLI did not return the configured project",
  });
  assert.deepEqual(sentryCliProjectStatus("Old Name", "Nitisara Contracts"), {
    ok: false,
    detail: "project is reachable but its display name does not match PROJECT_SLUG",
  });
  assert.deepEqual(sentryCliProjectStatus("Nitisara Contracts", "Nitisara Contracts"), {
    ok: true,
    detail: "authenticated CLI verified project and display name",
  });
});
