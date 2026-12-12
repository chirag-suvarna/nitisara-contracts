import { randomUUID, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { fileURLToPath, pathToFileURL } from "node:url";

import { cloudflareR2EndpointHost } from "./infra-readonly";

const ENV_KEYS = [
  "STAGING_ENVIRONMENT",
  "STAGING_R2_WRITE_MODE",
  "CLOUDFLARE_R2_ACCOUNT_ID",
  "CLOUDFLARE_R2_ENDPOINT",
  "CLOUDFLARE_R2_BUCKET_NAME",
  "CLOUDFLARE_R2_TEST_PREFIX",
  "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
] as const;

const SENSITIVE_PROVIDER_KEYS = new Set([
  "SUPABASE_SERVICE_ROLE_KEY",
  "UPSTASH_REDIS_REST_TOKEN",
  "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
  "TURNSTILE_SECRET_KEY",
  "RESEND_API_KEY",
  "CRON_SECRET",
  "QSTASH_TOKEN",
  "QSTASH_CURRENT_SIGNING_KEY",
  "QSTASH_NEXT_SIGNING_KEY",
  "SENTRY_AUTH_TOKEN",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "PAYPAL_CLIENT_SECRET",
]);

export type StagingR2Environment = Record<(typeof ENV_KEYS)[number], string>;

export type StagingR2Target = {
  schemaVersion: 1;
  environment: "staging";
  approvalStatus: "pending" | "approved";
  approval: {
    reference: string | null;
    approvedBy: string | null;
    approvedAt: string | null;
    permissionEvidence: string | null;
  };
  accountId: string | null;
  endpointHost: string | null;
  bucket: string | null;
  testPrefix: string | null;
  credentialAccessKeyId: string | null;
  credentialScope: "bucket-object-read-write" | null;
};

export type R2WriteStatuses = {
  configuration: "PASS" | "FAIL" | "BLOCKED";
  environmentIdentity: "PASS" | "FAIL" | "BLOCKED";
  credentials: "PASS" | "FAIL" | "BLOCKED";
  connectivity: "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED";
  writeQualification: "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED";
  cleanup: "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED" | "NOT APPLICABLE";
};

export type StagingR2WriteResult = {
  ok: boolean;
  statuses: R2WriteStatuses;
  detail: string;
  orphanedKey?: string;
};

export type R2ObjectMetadata = {
  etag: string;
  contentLength: number;
  contentType: string | null;
  versionId: string | null;
  qualificationRunId: string | null;
};

export type StagingR2WriteClient = {
  head(key: string): Promise<R2ObjectMetadata | null>;
  put(key: string, payload: Uint8Array, contentType: string, options: { ifNoneMatch: "*"; runId: string }): Promise<{ etag: string | null; versionId: string | null }>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string, etag: string, versionId: string | null, options: { ifMatch: string }): Promise<void>;
  close(): void;
};

export function parseStagingR2WriteEnvironment(contents: string): StagingR2Environment | null {
  const parsed: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const line of contents.split(/\r?\n/u)) {
    if (line.length === 0 || line.startsWith("#")) continue;
    const split = line.indexOf("=");
    if (split < 1) return null;
    const name = line.slice(0, split);
    const rawValue = line.slice(split + 1);
    if (!(ENV_KEYS as readonly string[]).includes(name) || Object.hasOwn(parsed, name)
      || rawValue.includes("\r") || rawValue.includes("\n") || rawValue.includes("${")
      || (rawValue.includes('"') && !(rawValue.startsWith('"') && rawValue.endsWith('"')))
      || (rawValue.includes("'") && !(rawValue.startsWith("'") && rawValue.endsWith("'")))) return null;
    parsed[name] = rawValue.startsWith('"') && rawValue.endsWith('"')
      ? rawValue.slice(1, -1)
      : rawValue.startsWith("'") && rawValue.endsWith("'")
        ? rawValue.slice(1, -1)
        : rawValue;
  }
  if (ENV_KEYS.some((key) => typeof parsed[key] !== "string")) return null;
  return parsed as StagingR2Environment;
}

function parseSelectedEnvironment(contents: string, names: ReadonlySet<string>): Map<string, string> | null {
  const result = new Map<string, string>();
  for (const line of contents.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const split = trimmed.indexOf("=");
    if (split < 1) continue;
    const name = trimmed.slice(0, split).trim();
    if (!names.has(name)) continue;
    if (result.has(name)) return null;
    let value = trimmed.slice(split + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else if (value.startsWith('"') || value.startsWith("'") || value.endsWith('"') || value.endsWith("'")) {
      return null;
    }
    result.set(name, value);
  }
  return result;
}

export function parseStagingR2Target(value: unknown): StagingR2Target | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const approval = row.approval;
  if (approval === null || typeof approval !== "object" || Array.isArray(approval)) return null;
  const metadata = approval as Record<string, unknown>;
  const exactKeys = (object: Record<string, unknown>, expected: readonly string[]) => {
    const names = Object.keys(object).sort();
    const sortedExpected = [...expected].sort();
    return names.length === sortedExpected.length && names.every((name, index) => name === sortedExpected[index]);
  };
  const nullableText = (input: unknown): input is string | null => input === null || typeof input === "string";
  if (!exactKeys(row, ["schemaVersion", "environment", "approvalStatus", "approval", "accountId", "endpointHost", "bucket", "testPrefix", "credentialAccessKeyId", "credentialScope"])
    || !exactKeys(metadata, ["reference", "approvedBy", "approvedAt", "permissionEvidence"])
    || row.schemaVersion !== 1 || row.environment !== "staging"
    || (row.approvalStatus !== "pending" && row.approvalStatus !== "approved")
    || !nullableText(metadata.reference) || !nullableText(metadata.approvedBy)
    || !nullableText(metadata.approvedAt) || !nullableText(metadata.permissionEvidence)
    || !nullableText(row.accountId) || !nullableText(row.endpointHost) || !nullableText(row.bucket)
    || !nullableText(row.testPrefix) || !nullableText(row.credentialAccessKeyId)
    || (row.credentialScope !== null && row.credentialScope !== "bucket-object-read-write")) return null;
  return value as StagingR2Target;
}

function validText(value: string | null, max = 200): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && !/[\r\n]/u.test(value);
}

function validTestPrefix(prefix: string): boolean {
  return prefix.length <= 120 && !prefix.startsWith("/") && !prefix.endsWith("/")
    && !prefix.includes("\\") && !prefix.includes("//")
    && prefix.split("/").every((part) => part.length > 0 && part !== "." && part !== ".." && /^[a-z0-9][a-z0-9_-]*$/u.test(part));
}

function equalSecret(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export function validateStagingR2WriteInput(input: {
  environment: StagingR2Environment;
  target: StagingR2Target;
  productionR2?: ReadonlyMap<string, string> | null;
}): string[] {
  const { environment: env, target } = input;
  const errors: string[] = [];
  if (env.STAGING_ENVIRONMENT !== "staging" || env.STAGING_R2_WRITE_MODE !== "qualification") errors.push("staging mode marker");
  if (target.approvalStatus !== "approved") errors.push("target approval is pending");
  const approval = target.approval;
  if (!validText(approval.reference) || !validText(approval.approvedBy) || !validText(approval.approvedAt)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(approval.approvedAt ?? "")
    || !validText(approval.permissionEvidence)) errors.push("target approval provenance");

  const endpointHost = cloudflareR2EndpointHost(env.CLOUDFLARE_R2_ENDPOINT);
  const accountId = env.CLOUDFLARE_R2_ACCOUNT_ID;
  const bucket = env.CLOUDFLARE_R2_BUCKET_NAME;
  const prefix = env.CLOUDFLARE_R2_TEST_PREFIX;
  const accessKeyId = env.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const secretAccessKey = env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  if (!/^[a-f0-9]{32}$/iu.test(accountId) || !endpointHost || endpointHost !== `${accountId.toLowerCase()}.r2.cloudflarestorage.com`
    || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/u.test(bucket) || !validTestPrefix(prefix)
    || !/^[A-Za-z0-9]{8,64}$/u.test(accessKeyId) || !/^[\x21-\x7e]{32,256}$/u.test(secretAccessKey)) {
    errors.push("R2 configuration format");
  }

  if (target.environment !== "staging" || !target.accountId || target.accountId.toLowerCase() !== accountId.toLowerCase()
    || !target.endpointHost || target.endpointHost.toLowerCase() !== endpointHost
    || !target.bucket || target.bucket !== bucket || !target.testPrefix || target.testPrefix !== prefix
    || !target.credentialAccessKeyId || target.credentialAccessKeyId !== accessKeyId
    || target.credentialScope !== "bucket-object-read-write") errors.push("configured target does not exactly match the approved allowlist");

  if (!input.productionR2) {
    errors.push("Production resource identity unavailable for exclusion check");
  } else {
    const productionEndpoint = input.productionR2.get("CLOUDFLARE_R2_ENDPOINT");
    const productionHost = productionEndpoint ? cloudflareR2EndpointHost(productionEndpoint) : null;
    const productionBucket = input.productionR2.get("CLOUDFLARE_R2_BUCKET_NAME");
    const productionAccount = input.productionR2.get("CLOUDFLARE_R2_ACCOUNT_ID")
      ?? productionHost?.split(".", 1)[0];
    const productionAccessKey = input.productionR2.get("CLOUDFLARE_R2_ACCESS_KEY_ID");
    const productionSecret = input.productionR2.get("CLOUDFLARE_R2_SECRET_ACCESS_KEY");
    if (!productionHost || !productionBucket || !productionAccessKey || !productionSecret) {
      errors.push("Production R2 identity is incomplete for exclusion check");
    }
    if ((productionAccount && productionAccount.toLowerCase() === accountId.toLowerCase())
      || (productionHost && productionHost === endpointHost)
      || (productionBucket && productionBucket === bucket)
      || (productionAccessKey && equalSecret(productionAccessKey, accessKeyId))
      || (productionSecret && equalSecret(productionSecret, secretAccessKey))) {
      errors.push("target or credentials match the known Production configuration");
    }
  }
  return [...new Set(errors)];
}

export function validateProviderEnvironmentIsolation(
  staging: Readonly<Record<string, string>>,
  production: ReadonlyMap<string, string> | null,
): { ok: boolean; reason: "pass" | "missing-production-reference" | "reused-production-configuration" | "missing-staging-marker" } {
  if (production === null) return { ok: false, reason: "missing-production-reference" };
  for (const [name, value] of Object.entries(staging)) {
    if (!value) continue;
    const knownProductionValue = production.get(name);
    if (knownProductionValue && (SENSITIVE_PROVIDER_KEYS.has(name)
      ? equalSecret(value, knownProductionValue)
      : value === knownProductionValue)) {
      return { ok: false, reason: "reused-production-configuration" };
    }
  }
  if (staging.STAGING_ENVIRONMENT !== "staging") return { ok: false, reason: "missing-staging-marker" };
  return { ok: true, reason: "pass" };
}

export function matchesApprovedStagingR2Target(
  environment: Readonly<Record<string, string>>,
  target: StagingR2Target,
): boolean {
  const endpoint = environment.CLOUDFLARE_R2_ENDPOINT;
  const host = endpoint ? cloudflareR2EndpointHost(endpoint) : null;
  const accountId = environment.CLOUDFLARE_R2_ACCOUNT_ID ?? host?.split(".", 1)[0];
  const accessKeyId = environment.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const approval = target.approval;
  return target.approvalStatus === "approved"
    && validText(approval.reference) && validText(approval.approvedBy) && validText(approval.approvedAt)
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(approval.approvedAt ?? "")
    && validText(approval.permissionEvidence)
    && target.environment === "staging"
    && target.accountId?.toLowerCase() === accountId?.toLowerCase()
    && target.endpointHost?.toLowerCase() === host
    && target.bucket === environment.CLOUDFLARE_R2_BUCKET_NAME
    && target.credentialAccessKeyId === accessKeyId
    && target.credentialScope === "bucket-object-read-write";
}

export function conditionalStagingPutCommand(input: {
  bucket: string;
  key: string;
  payload: Uint8Array;
  contentType: string;
  runId: string;
}): PutObjectCommand {
  return new PutObjectCommand({
    Bucket: input.bucket,
    Key: input.key,
    Body: input.payload,
    ContentLength: input.payload.length,
    ContentType: input.contentType,
    IfNoneMatch: "*",
    Metadata: { "qualification-run": input.runId },
  });
}

export function conditionalStagingDeleteCommand(input: {
  bucket: string;
  key: string;
  etag: string;
  versionId: string | null;
}): DeleteObjectCommand {
  return new DeleteObjectCommand({
    Bucket: input.bucket,
    Key: input.key,
    IfMatch: input.etag,
    ...(input.versionId ? { VersionId: input.versionId } : {}),
  });
}

export async function runStagingR2WriteQualification(
  input: { environment: StagingR2Environment; target: StagingR2Target; productionR2: ReadonlyMap<string, string> | null },
  createClient: () => StagingR2WriteClient,
): Promise<StagingR2WriteResult> {
  const validation = validateStagingR2WriteInput(input);
  if (validation.length) {
    const identityBlocked = validation.some((entry) => entry.includes("allowlist") || entry.includes("Production resource identity") || entry.includes("Production configuration"));
    return {
      ok: false,
      statuses: {
        configuration: validation.includes("R2 configuration format") ? "FAIL" : "BLOCKED",
        environmentIdentity: identityBlocked ? "BLOCKED" : "FAIL",
        credentials: validation.some((entry) => entry.includes("credentials")) ? "FAIL" : "BLOCKED",
        connectivity: "NOT TESTED",
        writeQualification: "BLOCKED",
        cleanup: "NOT TESTED",
      },
      detail: validation.join("; "),
    };
  }

  const { environment: env, target } = input;
  const client = createClient();
  const runId = randomUUID();
  const key = `${target.testPrefix}/${runId}.qualification.txt`;
  const payload = Buffer.from(`Nitisara isolated R2 qualification ${runId}\n`, "utf8");
  let writeAttempted = false;
  let connectivityVerified = false;
  let createdEtag: string | null = null;
  let versionId: string | null = null;
  let writeFailure: string | null = null;
  let cleanup: R2WriteStatuses["cleanup"] = "NOT APPLICABLE";
  try {
    const existing = await client.head(key);
    connectivityVerified = true;
    if (existing) {
      client.close();
      return {
        ok: false,
        statuses: { configuration: "PASS", environmentIdentity: "PASS", credentials: "PASS", connectivity: "PASS", writeQualification: "BLOCKED", cleanup: "NOT APPLICABLE" },
        detail: "unique qualification key already exists; no object was overwritten",
      };
    }

    writeAttempted = true;
    const uploaded = await client.put(key, payload, "text/plain; charset=utf-8", { ifNoneMatch: "*", runId });
    createdEtag = uploaded.etag;
    versionId = uploaded.versionId;
    if (!createdEtag) throw new Error("object creation could not be tied to a returned ETag");

    const metadata = await client.head(key);
    if (!metadata || metadata.etag !== createdEtag || metadata.contentLength !== payload.length
      || metadata.contentType !== "text/plain; charset=utf-8" || metadata.qualificationRunId !== runId
      || metadata.versionId !== versionId) throw new Error("uploaded object metadata did not match this run");
    const downloaded = await client.get(key);
    if (downloaded.length !== payload.length || !Buffer.from(downloaded).equals(payload)) {
      throw new Error("downloaded synthetic payload did not match this run");
    }
  } catch (error) {
    // Do not surface SDK exception text, which may contain endpoint or authorization details.
    writeFailure = error instanceof Error ? "synthetic object operation failed or returned unverifiable data" : "R2 staging qualification failed";
  }

  if (createdEtag) {
    try {
      const current = await client.head(key);
      if (!current || current.etag !== createdEtag || current.contentLength !== payload.length
        || current.qualificationRunId !== runId || current.versionId !== versionId) {
        cleanup = "FAIL";
      } else {
        await client.delete(key, createdEtag, versionId, { ifMatch: createdEtag });
        cleanup = await client.head(key) === null ? "PASS" : "FAIL";
      }
    } catch {
      cleanup = "FAIL";
    }
  } else if (writeAttempted) {
    cleanup = "BLOCKED";
  }

  client.close();
  const success = writeFailure === null && cleanup === "PASS";
  return {
    ok: success,
    statuses: {
      configuration: "PASS",
      environmentIdentity: "PASS",
      credentials: "PASS",
      connectivity: connectivityVerified ? "PASS" : "FAIL",
      writeQualification: !writeAttempted ? "NOT TESTED" : writeFailure ? "FAIL" : "PASS",
      cleanup,
    },
    detail: success ? "isolated synthetic object upload, metadata, readback, conditional delete, and absence verification passed"
      : writeFailure ?? "cleanup could not be verified",
    ...(cleanup !== "PASS" && writeAttempted ? { orphanedKey: key } : {}),
  };
}

async function privateFile(root: string, relative: string): Promise<string> {
  try {
    const fullPath = path.join(root, relative);
    const info = await lstat(fullPath);
    const uid = typeof process.getuid === "function" ? process.getuid() : info.uid;
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.uid !== uid || (info.mode & 0o077) !== 0) {
      throw new Error("private file policy failed");
    }
    try {
      execFileSync("git", ["check-ignore", "-q", relative], { cwd: root, stdio: "ignore" });
    } catch {
      throw new Error("ignore policy failed");
    }
    return await readFile(fullPath, "utf8");
  } catch {
    throw new Error("private staging configuration is missing, malformed, or not protected");
  }
}

export function parseSelectedEnvironmentValues(contents: string, names: ReadonlySet<string>): Map<string, string> | null {
  return parseSelectedEnvironment(contents, names);
}

async function privateProductionR2Reference(root: string): Promise<Map<string, string> | null> {
  try {
    const text = await privateFile(root, ".env.local");
    return parseSelectedEnvironment(text, new Set(ENV_KEYS.filter((key) => key.startsWith("CLOUDFLARE_R2_"))));
  } catch {
    return null;
  }
}

async function loadApprovedInput(root: string): Promise<{
  environment: StagingR2Environment;
  target: StagingR2Target;
  productionR2: ReadonlyMap<string, string> | null;
}> {
  const envText = await privateFile(root, ".staging/r2-write.env");
  const environment = parseStagingR2WriteEnvironment(envText);
  if (!environment) throw new Error("staging R2 configuration is missing or malformed");
  let rawTarget: unknown;
  try {
    rawTarget = JSON.parse(await readFile(path.join(root, "infra/staging-r2-target.json"), "utf8")) as unknown;
  } catch {
    throw new Error("approved staging R2 target allowlist is missing or malformed");
  }
  const target = parseStagingR2Target(rawTarget);
  if (!target) throw new Error("approved staging R2 target allowlist is missing or malformed");
  const productionR2 = await privateProductionR2Reference(root);
  const invalid = validateStagingR2WriteInput({ environment, target, productionR2 });
  if (invalid.length) throw new Error(`staging R2 qualification is blocked: ${invalid.join("; ")}`);
  return { environment, target, productionR2 };
}

export function createAwsR2Client(environment: StagingR2Environment, target: StagingR2Target): StagingR2WriteClient {
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${target.endpointHost}`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: environment.CLOUDFLARE_R2_ACCESS_KEY_ID,
      secretAccessKey: environment.CLOUDFLARE_R2_SECRET_ACCESS_KEY,
    },
    requestHandler: new NodeHttpHandler({ connectionTimeout: 3_000, requestTimeout: 10_000 }),
  });
  const bucket = target.bucket!;
  return {
    async head(key) {
      try {
        const response = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        if (typeof response.ETag !== "string" || typeof response.ContentLength !== "number") {
          throw new Error("object metadata response is incomplete");
        }
        return {
          etag: response.ETag,
          contentLength: response.ContentLength,
          contentType: response.ContentType ?? null,
          versionId: response.VersionId ?? null,
          qualificationRunId: response.Metadata?.["qualification-run"] ?? null,
        };
      } catch (error) {
        const candidate = error as { name?: unknown; $metadata?: { httpStatusCode?: unknown } };
        if (candidate.$metadata?.httpStatusCode === 404 || candidate.name === "NotFound" || candidate.name === "NoSuchKey") return null;
        throw new Error("R2 object metadata request failed");
      }
    },
    async put(key, payload, contentType, options) {
      try {
        const response = await client.send(conditionalStagingPutCommand({ bucket, key, payload, contentType, runId: options.runId }));
        return { etag: response.ETag ?? null, versionId: response.VersionId ?? null };
      } catch {
        throw new Error("conditional synthetic object upload failed");
      }
    },
    async get(key) {
      try {
        const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        const body = response.Body;
        if (!body || !(Symbol.asyncIterator in Object(body))) throw new Error("object stream is unavailable");
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of body as AsyncIterable<Uint8Array>) {
          const bytes = Buffer.from(chunk);
          length += bytes.length;
          if (length > 1024) throw new Error("synthetic object exceeded the read limit");
          chunks.push(bytes);
        }
        return Buffer.concat(chunks, length);
      } catch {
        throw new Error("synthetic object readback failed");
      }
    },
    async delete(key, etag, versionId) {
      try {
        await client.send(conditionalStagingDeleteCommand({ bucket, key, etag, versionId }));
      } catch {
        throw new Error("conditional synthetic object cleanup failed");
      }
    },
    close() {
      client.destroy();
    },
  };
}

async function main(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const input = await loadApprovedInput(root);
    const result = await runStagingR2WriteQualification(input, () => createAwsR2Client(input.environment, input.target));
    process.stdout.write(`${result.ok ? "PASS" : "FAIL"} R2 staging write qualification: ${result.detail}\n`);
    process.stdout.write(`R2 gates: ${JSON.stringify(result.statuses)}\n`);
    if (result.orphanedKey) process.stderr.write(`ORPHANED synthetic test object requires staging-owner cleanup: ${result.orphanedKey}\n`);
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    const message = error instanceof Error ? error.message : "configuration is invalid";
    process.stderr.write(`BLOCKED R2 staging write qualification: ${message}; no R2 request was made\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(() => {
    process.stderr.write("BLOCKED R2 staging write qualification: unexpected local failure; no provider details were printed\n");
    process.exitCode = 1;
  });
}
