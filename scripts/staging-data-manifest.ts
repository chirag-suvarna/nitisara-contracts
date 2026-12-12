import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, lstat, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGunzip } from "node:zlib";

import { BSON, MongoClient, type Db, type Document } from "mongodb";

import {
  canonicalMongoValidatorJson,
  canonicalMongoIndexDefinition,
  MONGO_CANONICAL_INDEX_INVENTORY,
  MONGO_SCHEMA_VERSION,
  MONGO_SCHEMA_V3_COLLECTIONS,
  MONGO_SCHEMA_V3_VALIDATORS,
  MONGO_SCHEMA_VALIDATION_ACTION,
  MONGO_SCHEMA_VALIDATION_LEVEL,
  mongoIndexesAreCurrent,
  mongoCollectionIndexesAreCanonical,
  mongoSchemaVersionIsCurrent,
  mongoValidatorsAreEqual,
  type CanonicalMongoIndexDefinition,
} from "../src/lib/mongo/schema";
import {
  localStagingMongoTargetExpectation,
  verifyMongoTargetIdentity,
} from "./mongo-target-verification";

import {
  checkStagingConfiguration,
  parseStagingEnvironment,
  validateStagingConfiguration,
} from "./staging-config";

type CollectionManifest = {
  name: string;
  count: number;
  documentsSha256: string;
  indexes: CanonicalMongoIndexDefinition[];
  validationLevel: string | null;
  validationAction: string | null;
  validator: string | null;
  canonicalValidatorSha256: string;
};

export type StagingDataManifest = {
  manifestFormatVersion: 3;
  indexEncodingVersion: 1;
  schemaVersion: typeof MONGO_SCHEMA_VERSION;
  schemaAppliedAt: string;
  canonicalValidatorsSha256: string;
  canonicalIndexesSha256: string;
  restoreExpectationSha256: string;
  collections: CollectionManifest[];
};

export type StagingBackupIntegrityManifest = {
  formatVersion: 1;
  backupId: string;
  sourceIdentity: "NOT_RECORDED";
  mongoSchemaVersion: typeof MONGO_SCHEMA_VERSION;
  backupStartedAt: string;
  dumpCompletedAt: string;
  runtimeVersion: string;
  archiveName: string;
  archiveBytes: number;
  archiveSha256: string;
  dataManifestName: string;
  dataManifestSha256: string;
  snapshotMechanism: null;
  writeFence: "NOT_APPLIED";
  consistencyState: "UNESTABLISHED";
  dumpState: "DUMP_COMPLETE";
  acceptanceState: "NOT_VERIFIED";
};

type MigrationDoc = Document & { _id: number; appliedAt?: unknown };

function normalized(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalized);
  const record = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(record).sort().map((key) => [key, normalized(record[key])]));
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalized(value));
}

function sha256Text(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalValidatorIdentity() {
  return {
    schemaVersion: MONGO_SCHEMA_VERSION,
    collections: MONGO_SCHEMA_V3_COLLECTIONS,
    validationLevel: MONGO_SCHEMA_VALIDATION_LEVEL,
    validationAction: MONGO_SCHEMA_VALIDATION_ACTION,
    validators: MONGO_SCHEMA_V3_VALIDATORS,
  };
}

function canonicalSchemaIdentity() {
  return {
    ...canonicalValidatorIdentity(),
    approvedIndexes: MONGO_CANONICAL_INDEX_INVENTORY,
  };
}

function canonicalValidatorsSha256(): string {
  return sha256Text(canonicalMongoValidatorJson(canonicalValidatorIdentity()));
}

function canonicalIndexesSha256(): string {
  return sha256Text(canonicalJson(MONGO_CANONICAL_INDEX_INVENTORY));
}

function restoreExpectationScript(): string {
  return `globalThis.NITISARA_RESTORE_EXPECTATION = ${canonicalJson(canonicalSchemaIdentity())};\n`;
}

function restoreExpectationSha256(): string {
  return sha256Text(restoreExpectationScript());
}

export function stableDocumentJson(document: unknown): string {
  return BSON.EJSON.stringify(document, { relaxed: false });
}

export function digestDocuments(documents: Iterable<unknown>): string {
  const hash = createHash("sha256");
  for (const document of documents) hash.update(stableDocumentJson(document)).update("\n");
  return hash.digest("hex");
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isStagingDataManifest(value: unknown): value is StagingDataManifest {
  const root = record(value);
  if (!root || root.manifestFormatVersion !== 3 || root.indexEncodingVersion !== 1 || root.schemaVersion !== MONGO_SCHEMA_VERSION
    || typeof root.schemaAppliedAt !== "string" || !Array.isArray(root.collections)
    || root.collections.length !== MONGO_SCHEMA_V3_COLLECTIONS.length
    || root.canonicalValidatorsSha256 !== canonicalValidatorsSha256()
    || root.canonicalIndexesSha256 !== canonicalIndexesSha256()
    || root.restoreExpectationSha256 !== restoreExpectationSha256()) return false;
  const validCollections = root.collections.every((entry) => {
    const item = record(entry);
    const expectedValidator = item && typeof item.name === "string"
      ? MONGO_SCHEMA_V3_VALIDATORS[item.name as keyof typeof MONGO_SCHEMA_V3_VALIDATORS]
      : null;
    return item !== null
      && expectedValidator !== undefined
      && typeof item.name === "string"
      && Number.isSafeInteger(item.count)
      && (item.count as number) >= 0
      && typeof item.documentsSha256 === "string"
      && /^[a-f0-9]{64}$/u.test(item.documentsSha256)
      && Array.isArray(item.indexes)
      && canonicalJson(item.indexes) === canonicalJson(MONGO_CANONICAL_INDEX_INVENTORY.filter((index) => index.collection === item.name))
      && item.validationLevel === MONGO_SCHEMA_VALIDATION_LEVEL
      && item.validationAction === MONGO_SCHEMA_VALIDATION_ACTION
      && item.validator === canonicalMongoValidatorJson(expectedValidator)
      && typeof item.canonicalValidatorSha256 === "string"
      && item.canonicalValidatorSha256 === sha256Text(canonicalMongoValidatorJson(expectedValidator));
  });
  if (!validCollections) return false;
  const names = root.collections.map((entry) => (entry as Record<string, unknown>).name as string).sort();
  return canonicalJson(names) === canonicalJson(MONGO_SCHEMA_V3_COLLECTIONS);
}

export class StagingManifestDiagnosticError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "StagingManifestDiagnosticError";
    this.code = code;
  }
}

function safeVersionLabel(value: unknown): string {
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (value === undefined) return "missing";
  return "invalid";
}

export function parseStagingDataManifest(value: unknown): StagingDataManifest {
  const root = record(value);
  const schemaSupported = root?.schemaVersion === MONGO_SCHEMA_VERSION;
  if (root?.manifestFormatVersion !== 3) {
    const received = safeVersionLabel(root?.manifestFormatVersion);
    throw new StagingManifestDiagnosticError(
      "MANIFEST_FORMAT_UNSUPPORTED",
      `MANIFEST_FORMAT_UNSUPPORTED receivedFormat=${received} supportedFormats=3 schemaSupported=${schemaSupported}`,
    );
  }
  if (!schemaSupported) {
    throw new StagingManifestDiagnosticError(
      "MONGO_SCHEMA_VERSION_UNSUPPORTED",
      `MONGO_SCHEMA_VERSION_UNSUPPORTED receivedSchemaVersion=${safeVersionLabel(root?.schemaVersion)} supportedSchemaVersions=${MONGO_SCHEMA_VERSION} manifestFormatSupported=true`,
    );
  }
  if (root.indexEncodingVersion !== 1) {
    throw new StagingManifestDiagnosticError(
      "MANIFEST_INDEX_ENCODING_UNSUPPORTED",
      `MANIFEST_INDEX_ENCODING_UNSUPPORTED receivedIndexEncoding=${safeVersionLabel(root.indexEncodingVersion)} supportedIndexEncoding=1 manifestFormatSupported=true schemaSupported=true`,
    );
  }
  if (!isStagingDataManifest(root)) {
    throw new StagingManifestDiagnosticError("MANIFEST_CONTENT_INVALID", "MANIFEST_CONTENT_INVALID format=3 schemaSupported=true");
  }
  return root;
}

function backupArtifactPaths(root: string, archiveValue: string) {
  if (path.isAbsolute(archiveValue)) throw new Error("staging_backup_archive_path_must_be_relative");
  const directory = path.resolve(root, ".staging/backups");
  const archivePath = path.resolve(root, archiveValue);
  const archiveName = path.basename(archivePath);
  if (path.dirname(archivePath) !== directory || !/^nitisara-staging-[A-Za-z0-9._-]+\.archive\.gz$/u.test(archiveName)) {
    throw new Error("staging_backup_archive_path_invalid");
  }
  const stem = archiveName.slice(0, -".archive.gz".length);
  return {
    directory,
    archivePath,
    archiveName,
    dataManifestName: `${stem}.manifest.json`,
    dataManifestPath: path.join(directory, `${stem}.manifest.json`),
    restoreExpectationName: `${stem}.validators.js`,
    restoreExpectationPath: path.join(directory, `${stem}.validators.js`),
    integrityManifestName: `${stem}.integrity.json`,
    integrityManifestPath: path.join(directory, `${stem}.integrity.json`),
  };
}

async function privateBackupDirectory(directory: string): Promise<void> {
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0) {
    throw new Error("staging_backup_directory_permissions_invalid");
  }
}

async function regularBackupFile(filePath: string, code: string, maxBytes?: number): Promise<Awaited<ReturnType<typeof lstat>>> {
  const info = await lstat(filePath).catch(() => null);
  if (!info || !info.isFile() || info.isSymbolicLink() || info.size < 1 || (maxBytes !== undefined && info.size > maxBytes)) {
    throw new Error(code);
  }
  return info;
}

async function digestGzipArchive(filePath: string): Promise<{ bytes: number; sha256: string }> {
  const hash = createHash("sha256");
  let bytes = 0;
  const digest = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  const discard = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  await pipeline(createReadStream(filePath), digest, createGunzip(), discard);
  return { bytes, sha256: hash.digest("hex") };
}

async function readStagingDataManifest(filePath: string): Promise<{ manifest: StagingDataManifest; bytes: Buffer }> {
  await regularBackupFile(filePath, "staging_backup_data_manifest_missing_or_invalid", 2 * 1024 * 1024);
  const bytes = await readFile(filePath);
  let parsed: unknown;
  try { parsed = JSON.parse(bytes.toString("utf8")) as unknown; } catch {
    throw new StagingManifestDiagnosticError("MANIFEST_JSON_INVALID", "MANIFEST_JSON_INVALID");
  }
  return { manifest: parseStagingDataManifest(parsed), bytes };
}

async function verifyRestoreExpectationArtifact(
  filePath: string,
  expectedSha256: string,
): Promise<void> {
  await regularBackupFile(filePath, "staging_backup_canonical_validator_bundle_missing_or_invalid", 2 * 1024 * 1024);
  const bytes = await readFile(filePath);
  if (sha256Text(bytes.toString("utf8")) !== expectedSha256
    || bytes.toString("utf8") !== restoreExpectationScript()) {
    throw new Error("staging_backup_canonical_validator_bundle_mismatch");
  }
}

async function writeIntegrityManifestExclusive(filePath: string, manifest: StagingBackupIntegrityManifest): Promise<void> {
  const temporaryPath = `${filePath}.${process.pid}.partial`;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let temporaryCreated = false;
  try {
    handle = await open(temporaryPath, "wx", 0o600);
    temporaryCreated = true;
    await handle.writeFile(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await link(temporaryPath, filePath);
  } finally {
    await handle?.close().catch(() => undefined);
    if (temporaryCreated) await unlink(temporaryPath).catch(() => undefined);
  }
}

function parseIntegrityManifest(value: unknown): StagingBackupIntegrityManifest {
  const item = record(value);
  if (!item || item.formatVersion !== 1 || typeof item.backupId !== "string"
    || !/^[A-Za-z0-9._-]{1,80}$/u.test(item.backupId)
    || item.sourceIdentity !== "NOT_RECORDED"
    || item.mongoSchemaVersion !== MONGO_SCHEMA_VERSION
    || typeof item.backupStartedAt !== "string" || Number.isNaN(Date.parse(item.backupStartedAt))
    || typeof item.dumpCompletedAt !== "string" || Number.isNaN(Date.parse(item.dumpCompletedAt))
    || typeof item.runtimeVersion !== "string" || item.runtimeVersion.length === 0
    || typeof item.archiveName !== "string"
    || !Number.isSafeInteger(item.archiveBytes) || (item.archiveBytes as number) < 1
    || typeof item.archiveSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(item.archiveSha256)
    || typeof item.dataManifestName !== "string"
    || typeof item.dataManifestSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(item.dataManifestSha256)
    || item.snapshotMechanism !== null || item.writeFence !== "NOT_APPLIED"
    || item.consistencyState !== "UNESTABLISHED" || item.dumpState !== "DUMP_COMPLETE"
    || item.acceptanceState !== "NOT_VERIFIED") {
    throw new Error("staging_backup_integrity_manifest_invalid_or_not_accepted");
  }
  return item as StagingBackupIntegrityManifest;
}

export async function createStagingBackupIntegrityManifest(
  root: string,
  archiveValue: string,
  backupId: string,
  backupStartedAt: string,
): Promise<StagingBackupIntegrityManifest> {
  if (!/^[A-Za-z0-9._-]{1,80}$/u.test(backupId) || Number.isNaN(Date.parse(backupStartedAt))) {
    throw new Error("staging_backup_identity_invalid");
  }
  const paths = backupArtifactPaths(root, archiveValue);
  await privateBackupDirectory(paths.directory);
  const archiveInfo = await regularBackupFile(paths.archivePath, "staging_backup_archive_missing_or_incomplete");
  const { manifest, bytes: dataManifestBytes } = await readStagingDataManifest(paths.dataManifestPath);
  await verifyRestoreExpectationArtifact(paths.restoreExpectationPath, manifest.restoreExpectationSha256);
  if (manifest.schemaVersion !== MONGO_SCHEMA_VERSION) throw new Error("staging_backup_schema_v3_manifest_required");
  const archiveDigest = await digestGzipArchive(paths.archivePath);
  if (archiveDigest.bytes !== archiveInfo.size) throw new Error("staging_backup_archive_size_changed_during_verification");
  const integrityManifest: StagingBackupIntegrityManifest = {
    formatVersion: 1,
    backupId,
    sourceIdentity: "NOT_RECORDED",
    mongoSchemaVersion: MONGO_SCHEMA_VERSION,
    backupStartedAt: new Date(backupStartedAt).toISOString(),
    dumpCompletedAt: new Date().toISOString(),
    runtimeVersion: process.version,
    archiveName: paths.archiveName,
    archiveBytes: archiveDigest.bytes,
    archiveSha256: archiveDigest.sha256,
    dataManifestName: paths.dataManifestName,
    dataManifestSha256: createHash("sha256").update(dataManifestBytes).digest("hex"),
    snapshotMechanism: null,
    writeFence: "NOT_APPLIED",
    consistencyState: "UNESTABLISHED",
    dumpState: "DUMP_COMPLETE",
    acceptanceState: "NOT_VERIFIED",
  };
  await writeIntegrityManifestExclusive(paths.integrityManifestPath, integrityManifest);
  return integrityManifest;
}

export async function verifyStagingBackupIntegrityManifest(root: string, archiveValue: string): Promise<StagingBackupIntegrityManifest> {
  const paths = backupArtifactPaths(root, archiveValue);
  await privateBackupDirectory(paths.directory);
  await regularBackupFile(paths.archivePath, "staging_backup_archive_missing_or_incomplete");
  await regularBackupFile(paths.integrityManifestPath, "staging_backup_integrity_manifest_missing_or_invalid", 64 * 1024);
  const { manifest, bytes: dataManifestBytes } = await readStagingDataManifest(paths.dataManifestPath);
  await verifyRestoreExpectationArtifact(paths.restoreExpectationPath, manifest.restoreExpectationSha256);
  const integrityBytes = await readFile(paths.integrityManifestPath);
  let parsed: unknown;
  try { parsed = JSON.parse(integrityBytes.toString("utf8")) as unknown; } catch {
    throw new Error("staging_backup_integrity_manifest_invalid_or_not_accepted");
  }
  const integrityManifest = parseIntegrityManifest(parsed);
  if (integrityManifest.archiveName !== paths.archiveName
    || integrityManifest.dataManifestName !== paths.dataManifestName
    || integrityManifest.mongoSchemaVersion !== manifest.schemaVersion) {
    throw new Error("staging_backup_integrity_manifest_identity_mismatch");
  }
  const dataManifestSha256 = createHash("sha256").update(dataManifestBytes).digest("hex");
  if (integrityManifest.dataManifestSha256 !== dataManifestSha256) throw new Error("staging_backup_data_manifest_digest_mismatch");
  const archiveDigest = await digestGzipArchive(paths.archivePath);
  if (integrityManifest.archiveBytes !== archiveDigest.bytes) throw new Error("staging_backup_archive_size_mismatch");
  if (integrityManifest.archiveSha256 !== archiveDigest.sha256) throw new Error("staging_backup_archive_digest_mismatch");
  return integrityManifest;
}

async function collectionManifest(db: Db, name: string): Promise<CollectionManifest> {
  const collection = db.collection(name);
  const info = await db.listCollections({ name }, { nameOnly: false }).next();
  if (!info) throw new Error(`staging_collection_missing:${name}`);
  const options = record(info?.options) ?? {};
  const expectedValidator = MONGO_SCHEMA_V3_VALIDATORS[name as keyof typeof MONGO_SCHEMA_V3_VALIDATORS];
  if (!expectedValidator) throw new Error(`staging_validator_collection_unexpected:${name}`);
  if (!Object.hasOwn(options, "validator") || !mongoValidatorsAreEqual(options.validator, expectedValidator)) {
    throw new Error(`staging_validator_mismatch:${name}`);
  }
  if (options.validationLevel !== MONGO_SCHEMA_VALIDATION_LEVEL
    || options.validationAction !== MONGO_SCHEMA_VALIDATION_ACTION) {
    throw new Error(`staging_validation_policy_mismatch:${name}`);
  }
  const canonicalValidator = canonicalMongoValidatorJson(expectedValidator);
  const hash = createHash("sha256");
  let count = 0;
  for await (const document of collection.find({}).sort({ _id: 1 })) {
    hash.update(stableDocumentJson(document)).update("\n");
    count += 1;
  }
  const actualIndexes = await collection.indexes();
  if (!mongoCollectionIndexesAreCanonical(name, actualIndexes)) {
    throw new Error(`staging_index_inventory_mismatch:${name}`);
  }
  const indexes: CanonicalMongoIndexDefinition[] = [];
  for (const index of actualIndexes) {
    const canonical = canonicalMongoIndexDefinition(name, index);
    if (!canonical) throw new Error(`staging_index_spec_unsupported:${name}`);
    indexes.push(canonical);
  }
  indexes.sort((left, right) => left.name.localeCompare(right.name));

  return {
    name,
    count,
    documentsSha256: hash.digest("hex"),
      indexes,
    validationLevel: typeof options.validationLevel === "string" ? options.validationLevel : null,
    validationAction: typeof options.validationAction === "string" ? options.validationAction : null,
    validator: canonicalMongoValidatorJson(options.validator),
    canonicalValidatorSha256: sha256Text(canonicalValidator),
  };
}

export async function createStagingDataManifest(db: Db): Promise<StagingDataManifest> {
  const migration = await db.collection<MigrationDoc>("schemaMigrations").findOne({}, { sort: { _id: -1 } });
  if (!migration || !mongoSchemaVersionIsCurrent(migration._id) || typeof migration.appliedAt !== "string") {
    throw new Error(`staging_schema_v${MONGO_SCHEMA_VERSION}_required`);
  }
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((item) => item.name)
    .filter((name) => !name.startsWith("system."))
    .sort();
  if (canonicalJson(names) !== canonicalJson(MONGO_SCHEMA_V3_COLLECTIONS)) {
    throw new Error("staging_schema_v3_collection_inventory_mismatch");
  }
  if (!(await mongoIndexesAreCurrent(db))) throw new Error("staging_schema_v3_required_indexes_mismatch");
  const collections: CollectionManifest[] = [];
  for (const name of names) collections.push(await collectionManifest(db, name));
  return {
    manifestFormatVersion: 3,
    indexEncodingVersion: 1,
    schemaVersion: MONGO_SCHEMA_VERSION,
    schemaAppliedAt: migration.appliedAt,
    canonicalValidatorsSha256: canonicalValidatorsSha256(),
    canonicalIndexesSha256: canonicalIndexesSha256(),
    restoreExpectationSha256: restoreExpectationSha256(),
    collections,
  };
}

function outputLocation(root: string, value: string): string {
  if (path.isAbsolute(value)) throw new Error("manifest_path_must_be_relative");
  const directory = path.resolve(root, ".staging/backups");
  const output = path.resolve(root, value);
  if (path.dirname(output) !== directory || !/^nitisara-staging-[A-Za-z0-9._-]+\.manifest\.json$/u.test(path.basename(output))) {
    throw new Error("manifest_path_outside_staging_backup_directory");
  }
  return output;
}

async function writeManifest(root: string, outputName: string, manifest: StagingDataManifest, includeRestoreExpectation = false): Promise<void> {
  const directory = path.resolve(root, ".staging/backups");
  const directoryInfo = await lstat(directory);
  if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink() || (directoryInfo.mode & 0o077) !== 0) {
    throw new Error("staging_backup_directory_permissions_invalid");
  }
  const output = outputLocation(root, outputName);
  if (includeRestoreExpectation) {
    const expectation = restoreExpectationScript();
    if (sha256Text(expectation) !== manifest.restoreExpectationSha256) {
      throw new Error("staging_backup_canonical_validator_bundle_mismatch");
    }
    const expectationName = path.basename(output).replace(/\.manifest\.json$/u, ".validators.js");
    const expectationPath = path.join(directory, expectationName);
    const expectationHandle = await open(expectationPath, "wx", 0o600);
    try {
      await expectationHandle.writeFile(expectation, "utf8");
      await expectationHandle.sync();
    } finally {
      await expectationHandle.close();
    }
  }
  const handle = await open(output, "wx", 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function sourceManifest(root: string): Promise<StagingDataManifest> {
  await checkStagingConfiguration(root);
  const configText = await readFile(path.join(root, ".staging/staging.env"), "utf8");
  const environment = parseStagingEnvironment(configText);
  if (!environment) throw new Error("staging_environment_invalid");
  const invalid = validateStagingConfiguration(environment, await readFile(path.join(root, ".staging/mongo-keyfile"), "utf8"));
  if (invalid.length > 0) throw new Error(`staging_configuration_invalid:${invalid.join(",")}`);
  const uri = environment.STAGING_MONGO_MIGRATOR_URI;
  const database = environment.STAGING_MONGO_DB;
  if (!uri || !database) throw new Error("staging_database_configuration_missing");
  const client = new MongoClient(uri, {
    maxPoolSize: 1,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 5_000,
    socketTimeoutMS: 30_000,
  });
  try {
    await client.connect();
    await verifyMongoTargetIdentity(client, localStagingMongoTargetExpectation("nitisara_staging_migrator"));
    return await createStagingDataManifest(client.db(database));
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function restoredManifest(): Promise<StagingDataManifest> {
  const client = new MongoClient("mongodb://127.0.0.1:27129/?replicaSet=restore0", {
    maxPoolSize: 1,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 5_000,
    socketTimeoutMS: 30_000,
  });
  try {
    await client.connect();
    return await createStagingDataManifest(client.db("nitisara-staging-restore"));
  } finally {
    await client.close().catch(() => undefined);
  }
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (mode === "--bind") {
    const archiveValue = process.argv[3];
    const backupId = process.argv[4];
    const backupStartedAt = process.argv[5];
    if (!archiveValue || !backupId || !backupStartedAt) throw new Error("staging_backup_integrity_arguments_required");
    const integrity = await createStagingBackupIntegrityManifest(root, archiveValue, backupId, backupStartedAt);
    process.stdout.write(`PASS archive integrity manifest: bytes=${integrity.archiveBytes} schema=v${integrity.mongoSchemaVersion} consistency=UNESTABLISHED acceptance=NOT_VERIFIED\n`);
    return;
  }
  if (mode === "--verify") {
    const archiveValue = process.argv[3];
    if (!archiveValue) throw new Error("staging_backup_archive_argument_required");
    const integrity = await verifyStagingBackupIntegrityManifest(root, archiveValue);
    process.stdout.write(`PASS archive integrity and data-manifest binding only: bytes=${integrity.archiveBytes} consistency=UNESTABLISHED acceptance=NOT_VERIFIED\n`);
    return;
  }
  const outputName = process.argv[3];
  if ((mode !== "--source" && mode !== "--restore") || !outputName) {
    throw new Error("usage: staging-data-manifest.ts --source|--restore .staging/backups/<name>.manifest.json");
  }
  const manifest = mode === "--source" ? await sourceManifest(root) : await restoredManifest();
  await writeManifest(root, outputName, manifest, mode === "--source");
  const documents = manifest.collections.reduce((sum, item) => sum + item.count, 0);
  process.stdout.write(`PASS staging data manifest: collections=${manifest.collections.length} documents=${documents} sha256-per-collection indexes-and-validators\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    if (error instanceof StagingManifestDiagnosticError) {
      process.stderr.write(`FAIL staging data manifest: ${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    process.stderr.write("FAIL staging data manifest: staging operation failed; credentials and document contents were not printed\n");
    process.exitCode = 1;
  });
}
