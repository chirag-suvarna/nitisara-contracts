import { readFileSync } from "node:fs";
import { join } from "node:path";

import { loadEnvConfig } from "@next/env";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { MongoClient } from "mongodb";

import { envText } from "../src/lib/config/env";
import { copyObjectIfAbsent, createR2MigrationClient, createR2TargetBucket, existingR2TargetError, inspectR2Target, r2CopySource, reviewedR2TargetError } from "../src/lib/cloudflare/r2-copy";
import {
  hasStoreMigrationOverrides,
  hasOnlyKnownStoreSyncArgs,
  hasUniqueStoreAssignments,
  isStoreSyncTargetAlreadyCurrent,
  isStoreSyncDryRun,
  isStoreSyncMissingTargetReview,
  parseProjectStoreName,
  projectStoreName,
  STORE_MIGRATION_ENV_KEYS,
  storeCopyFailureMessage,
  storeCutoverMessages,
  storeMigrationConfigMatches,
} from "../src/lib/config/infra-names";
import { projectSlug, projectSlugLabel } from "../src/lib/config/slug";
import { mongoMigrationOptions, mongoPoolOptions } from "../src/lib/mongo/options";
import {
  collectionOptionsForMongoImport,
  copyMongoDocuments,
  indexOptionsForMongoImport,
  MongoMigrationDataError,
  supportsMongoMigrationCollections,
  supportsMongoMigrationTopology,
} from "../src/lib/mongo/migration";
import { r2BucketName, r2ClientProps } from "../src/lib/config/server-props";
import { runSentryCli } from "./sentry-cli";

class SyncError extends Error {}
class SentrySyncError extends Error {}

function fail(message: string): never {
  throw new SyncError(message);
}

async function syncSentryName(slug: string): Promise<void> {
  const organization = envText(process.env, "SENTRY_ORG");
  const project = envText(process.env, "SENTRY_PROJECT");
  if (!organization || !project) {
    console.log("SKIP Sentry display name: SENTRY_ORG or SENTRY_PROJECT is not configured");
    return;
  }
  const name = `${projectSlugLabel(slug)} Contracts`;
  const result = await runSentryCli([
    "api", `projects/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/`,
    "--method", "PUT", "--data", JSON.stringify({ name }), "--silent",
  ]);
  if (result.error || result.status !== 0) {
    throw new SentrySyncError();
  }
  console.log(`PASS Sentry project display name set to ${name}`);
}

async function preflightMongo(sourceName: string, targetName: string): Promise<void> {
  const uri = envText(process.env, "MONGODB_URI");
  if (!uri) fail("MONGODB_URI is missing");
  const client = new MongoClient(uri, mongoPoolOptions());
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (!supportsMongoMigrationTopology(hello)) fail("sharded MongoDB deployments require a sharding-aware manual migration; no data was copied");
    const source = client.db(sourceName);
    const targetCollections = await client.db(targetName).listCollections({}, { nameOnly: true }).toArray();
    if (targetCollections.length > 0) fail("target MongoDB database is not empty; no data was copied");
    const collections = await source.listCollections({}, { nameOnly: false }).toArray();
    if (!supportsMongoMigrationCollections(collections)) {
      fail("MongoDB source has no supported collections, or includes views, time-series, or system collections; no data was copied");
    }
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function copyMongo(sourceName: string, targetName: string): Promise<void> {
  const uri = envText(process.env, "MONGODB_URI");
  if (!uri) fail("MONGODB_URI is missing");
  const client = new MongoClient(uri, mongoMigrationOptions());
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (!supportsMongoMigrationTopology(hello)) fail("sharded MongoDB deployments require a sharding-aware manual migration; no data was copied");
    const source = client.db(sourceName);
    const target = client.db(targetName);
    const targetCollections = await target.listCollections({}, { nameOnly: true }).toArray();
    if (targetCollections.length > 0) fail("target MongoDB database is not empty; no data was copied");
    const collections = await source.listCollections({}, { nameOnly: false }).toArray();
    if (!supportsMongoMigrationCollections(collections)) {
      fail("MongoDB source has no supported collections, or includes views, time-series, or system collections; no data was copied");
    }

    for (const info of collections) {
      const sourceCollection = source.collection(info.name);
      const { creationOptions, validationOptions } = collectionOptionsForMongoImport(info.options ?? {});
      const targetCollection = await target.createCollection(info.name, creationOptions);
      const counts = await copyMongoDocuments(sourceCollection, targetCollection);
      if (counts.targetCount !== counts.copiedCount) {
        fail(`MongoDB verification failed for collection ${info.name}`);
      }
      if (validationOptions) await target.command({ collMod: info.name, ...validationOptions });
      for (const index of await sourceCollection.listIndexes().toArray()) {
        if (index.name === "_id_") continue;
        const { key, options, prepareUnique } = indexOptionsForMongoImport(index);
        await targetCollection.createIndex(key, options);
        if (prepareUnique) {
          if (typeof options.name !== "string") fail(`MongoDB prepared-unique index on ${info.name} has no name`);
          await target.command({ collMod: info.name, index: { name: options.name, prepareUnique: true } });
        }
      }
    }
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function bucketHasObjects(client: S3Client, bucket: string): Promise<boolean> {
  const result = await client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
  return Boolean(result.Contents?.length || result.IsTruncated);
}

async function preflightR2(source: string, target: string, reviewedTarget: boolean): Promise<boolean> {
  const props = r2ClientProps(process.env);
  if (!props) fail("R2 connection settings are missing");
  const client = createR2MigrationClient(props);
  let targetExists = false;
  try {
    const targetState = await inspectR2Target(
      () => client.send(new HeadBucketCommand({ Bucket: target })),
      () => bucketHasObjects(client, target),
    );
    targetExists = targetState.exists;
    if (targetState.exists) {
      if (!reviewedTarget) fail(existingR2TargetError(targetState.hasObjects));
      const targetError = reviewedR2TargetError(targetState.hasObjects);
      if (targetError) fail(targetError);
    }

    let continuationToken: string | undefined;
    do {
      const page = await client.send(new ListObjectsV2Command({ Bucket: source, ContinuationToken: continuationToken }));
      for (const object of page.Contents ?? []) {
        if (!object.Key || object.Size === undefined || !object.ETag) fail("source R2 listing was incomplete; no stores were changed");
        if (object.Size > 5_000_000_000) fail("an R2 object exceeds the single-copy limit; no stores were changed");
      }
      continuationToken = page.NextContinuationToken;
    } while (continuationToken);
    return targetExists;
  } finally {
    client.destroy();
  }
}

async function ensureR2Target(target: string): Promise<void> {
  const props = r2ClientProps(process.env);
  if (!props) fail("R2 connection settings are missing");
  const client = createR2MigrationClient(props);
  try {
    try {
      await client.send(new HeadBucketCommand({ Bucket: target }));
      fail(existingR2TargetError(await bucketHasObjects(client, target)));
    } catch (error) {
      if (error instanceof SyncError) throw error;
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status !== 404) fail("target R2 bucket cannot be checked; no data was copied");
      // R2-created buckets are private by default; an existing bucket's public-domain settings are unavailable through the S3 API.
      try {
        await createR2TargetBucket(() => client.send(new CreateBucketCommand({ Bucket: target })));
      } catch (error) {
        fail(error instanceof Error ? error.message : "R2 target creation failed; no data was copied");
      }
    }
  } finally {
    client.destroy();
  }
}

async function copyR2(source: string, target: string): Promise<void> {
  const props = r2ClientProps(process.env);
  if (!props) fail("R2 connection settings are missing");
  const client = createR2MigrationClient(props);
  try {
    let continuationToken: string | undefined;
    do {
      const page = await client.send(new ListObjectsV2Command({ Bucket: source, ContinuationToken: continuationToken }));
      for (const object of page.Contents ?? []) {
        if (!object.Key || object.Size === undefined || !object.ETag) fail("source R2 listing was incomplete; no environment values were changed");
        if (object.Size > 5_000_000_000) fail("an R2 object exceeds the single-copy limit; no environment values were changed");
        await client.send(copyObjectIfAbsent({
          Bucket: target,
          Key: object.Key,
          CopySource: r2CopySource(source, object.Key),
          CopySourceIfMatch: object.ETag,
          MetadataDirective: "COPY",
        }));
        const copied = await client.send(new HeadObjectCommand({ Bucket: target, Key: object.Key }));
        if (copied.ContentLength !== object.Size) fail("R2 object verification failed; source objects were retained");
      }
      continuationToken = page.NextContinuationToken;
    } while (continuationToken);
  } finally {
    client.destroy();
  }
}

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  if (!hasOnlyKnownStoreSyncArgs(rawArgs)) fail("unknown store sync option");
  const args = new Set(rawArgs);
  const inheritedEnv = { ...process.env };
  const { loadedEnvFiles } = loadEnvConfig(process.cwd());
  const slug = projectSlug(envText(process.env, "PROJECT_SLUG"));
  const mongoName = envText(process.env, "MONGODB_DB");
  const bucketName = r2BucketName(process.env);
  if (!slug || !mongoName || !bucketName) fail("PROJECT_SLUG, MONGODB_DB, or CLOUDFLARE_R2_BUCKET_NAME is invalid or missing");
  const mongoSource = parseProjectStoreName(mongoName);
  const bucketSource = parseProjectStoreName(bucketName);
  if (!mongoSource || !bucketSource || mongoSource.slug !== bucketSource.slug || mongoSource.environment !== bucketSource.environment) {
    fail("MongoDB and R2 names must use the same <project-slug>-<environment> format before migration");
  }
  const target = projectStoreName(slug, mongoSource.environment);
  const apply = args.has("--apply");
  const preflightOnly = args.has("--preflight");
  const prepareTarget = args.has("--prepare-target");
  const targetReviewed = args.has("--target-reviewed");
  if ([apply, preflightOnly, prepareTarget].filter(Boolean).length > 1) fail("use only one of --apply, --prepare-target, or --preflight");
  if (targetReviewed && !apply) fail("--target-reviewed is valid only with --apply");
  console.log(`Store names: ${mongoName} and ${bucketName} -> ${target}`);
  const namesMatch = mongoName === target && bucketName === target;
  if (namesMatch) {
    const [status, nextStep] = storeCutoverMessages(false);
    console.log(status);
    if (preflightOnly) {
      console.log("No source-to-target copy is needed; provider data was not changed.");
      return;
    }
    if (isStoreSyncTargetAlreadyCurrent(prepareTarget, namesMatch)) {
      console.log("No target R2 bucket needs preparation because MongoDB and R2 names already match; no provider data was changed.");
      return;
    }
    console.log(`Sentry display name: ${projectSlugLabel(slug)} Contracts`);
    if (apply) {
      console.log(nextStep);
      await syncSentryName(slug);
    } else console.log(`Dry run only. Add --apply to sync the Sentry display name. ${nextStep}`);
    return;
  }
  if (isStoreSyncMissingTargetReview(apply, targetReviewed, namesMatch)) {
    fail("--apply requires --target-reviewed after you verify private target access (r2.dev disabled and no public custom domain) and source bucket-lock rules");
  }

  if (isStoreSyncDryRun(apply, preflightOnly, prepareTarget)) {
    console.log(`Sentry display name: ${projectSlugLabel(slug)} Contracts`);
    console.log("Dry run only. Run infra:names:sync:preflight, stop writes, and prepare the target R2 bucket before migrating.");
    return;
  }
  if ((apply || prepareTarget) && !args.has("--maintenance-confirmed")) fail("store migration writes require --maintenance-confirmed because concurrent writes can be missed");
  const envPath = join(process.cwd(), ".env.local");
  const localEnvIndex = loadedEnvFiles.findIndex((file) => file.path === ".env.local");
  if (localEnvIndex < 0) fail(".env.local must be the active source of store configuration before migrating");
  if (hasStoreMigrationOverrides(inheritedEnv, loadedEnvFiles, localEnvIndex)) {
    fail("unset shell or higher-priority environment overrides for the migration configuration before proceeding");
  }
  const localEnv = loadedEnvFiles[localEnvIndex]!.env;
  if (!storeMigrationConfigMatches(localEnv, process.env)
    || localEnv.MONGODB_DB !== mongoName || localEnv.CLOUDFLARE_R2_BUCKET_NAME !== bucketName
    || projectSlug(localEnv.PROJECT_SLUG) !== slug) {
    fail(".env.local must be the effective source of all MongoDB and R2 migration settings before proceeding");
  }
  const envFile = readFileSync(envPath, "utf8");
  if (envFile !== loadedEnvFiles[localEnvIndex]!.contents || !hasUniqueStoreAssignments(envFile)) {
    fail(".env.local must contain the active MongoDB and R2 names; no stores were changed");
  }
  if (STORE_MIGRATION_ENV_KEYS.some((key) => localEnv[key] !== process.env[key])) {
    fail("effective MongoDB and R2 migration settings do not match .env.local; no stores were changed");
  }
  await preflightMongo(mongoName, target);
  const targetExists = await preflightR2(bucketName, target, apply && targetReviewed);
  if (preflightOnly) {
    console.log("PASS MongoDB and R2 migration preflight; no provider data was changed");
    console.log("Stop writes, then run infra:names:sync:prepare-target. Verify r2.dev is disabled, no public custom domain is attached, and target bucket-lock rules are correct before migrating.");
    return;
  }
  if (prepareTarget) {
    await ensureR2Target(target);
    console.log("PASS new private-by-default R2 target bucket created; no objects were copied");
    console.log("In Cloudflare, verify r2.dev is disabled and no public custom domain is attached; review source bucket-lock rules and configure required target rules. Then replace temporary account-level credentials with Object Read & Write credentials scoped to both source and target buckets before running infra:names:sync:migrate.");
    return;
  }
  if (!targetExists) fail("R2 target bucket is missing; run infra:names:sync:prepare-target before --apply");
  // Interrupted copies leave partial targets; recovery requires verified manual cleanup before retry.
  try {
    await copyMongo(mongoName, target);
    await copyR2(bucketName, target);
  } catch (error) {
    const reason = error instanceof SyncError || error instanceof MongoMigrationDataError ? error.message : undefined;
    fail(storeCopyFailureMessage(reason));
  }
  for (const message of storeCutoverMessages(true)) console.log(message);
  await syncSentryName(slug);
}

main().catch((error: unknown) => {
  if (error instanceof SentrySyncError) {
    console.error("Sentry display-name sync failed after the store step completed or was already current. Retry Sentry sync separately; provider errors and secret values were withheld.");
  } else {
    console.error(error instanceof SyncError ? error.message : "Infrastructure naming sync failed; provider errors and secret values were withheld");
  }
  process.exitCode = 1;
});
