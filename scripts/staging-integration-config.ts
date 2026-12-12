import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

import { checkStagingConfiguration, parseStagingEnvironment, privateStagingFilesIgnored } from "./staging-config";
import {
  matchesApprovedStagingR2Target,
  parseSelectedEnvironmentValues,
  parseStagingR2Target,
  validateProviderEnvironmentIsolation,
} from "./staging-r2-write";

export const STAGING_PROVIDER_KEYS = new Set([
  "STAGING_ENVIRONMENT",
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN",
  "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "CLOUDFLARE_R2_ENDPOINT", "CLOUDFLARE_R2_BUCKET_NAME",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY",
  "RESEND_API_KEY", "RESEND_FROM", "RESEND_TEMPLATE_ID",
  "CRON_SECRET", "QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY",
  "SENTRY_DSN", "NEXT_PUBLIC_SENTRY_DSN", "SENTRY_ENVIRONMENT", "SENTRY_RELEASE", "SENTRY_ORG", "SENTRY_PROJECT", "SENTRY_AUTH_TOKEN",
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
  "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID",
  "PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID", "PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID",
]);

const PROVIDER_SECRET_KEYS = new Set([
  "SUPABASE_SERVICE_ROLE_KEY", "UPSTASH_REDIS_REST_TOKEN", "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "TURNSTILE_SECRET_KEY", "RESEND_API_KEY", "CRON_SECRET",
  "QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY", "SENTRY_AUTH_TOKEN",
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET",
  "PAYPAL_CLIENT_SECRET",
]);

export type StagingProviderFile =
  | { status: "present"; values: Record<string, string> }
  | { status: "missing" }
  | { status: "invalid" };

export function parseStagingProviderEnvironment(contents: string): Record<string, string> | null {
  const parsed: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const line of contents.split(/\r?\n/u)) {
    if (line.length === 0 || line.startsWith("#")) continue;
    const split = line.indexOf("=");
    if (split < 1) return null;
    const name = line.slice(0, split);
    const value = line.slice(split + 1);
    if (!STAGING_PROVIDER_KEYS.has(name) || Object.hasOwn(parsed, name) || value.includes("\n") || value.includes("\r")
      || (value.includes('"') && !(value.startsWith('"') && value.endsWith('"')))) return null;
    parsed[name] = value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
  }
  return parsed;
}

async function privateProductionProviderReference(root: string): Promise<Map<string, string> | null> {
  const filePath = path.join(root, ".env.local");
  try {
    const info = await lstat(filePath);
    const currentUid = typeof process.getuid === "function" ? process.getuid() : info.uid;
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || (info.mode & 0o077) !== 0 || info.uid !== currentUid) return null;
    return parseSelectedEnvironmentValues(await readFile(filePath, "utf8"), STAGING_PROVIDER_KEYS);
  } catch {
    return null;
  }
}

async function checkApprovedStagingR2Target(root: string, values: Record<string, string>): Promise<boolean> {
  const configured = ["CLOUDFLARE_R2_ENDPOINT", "CLOUDFLARE_R2_BUCKET_NAME", "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY"]
    .some((name) => Boolean(values[name]));
  if (!configured) return true;
  try {
    const raw = JSON.parse(await readFile(path.join(root, "infra/staging-r2-target.json"), "utf8")) as unknown;
    const target = parseStagingR2Target(raw);
    return Boolean(target && matchesApprovedStagingR2Target(values, target));
  } catch {
    return false;
  }
}

/** Reports environment isolation without returning values or creating provider clients. */
export async function inspectStagingProviderIsolation(
  root: string,
): Promise<{ ok: boolean; reason: string }> {
  const file = await readPrivateStagingProviderEnvironment(root);
  if (file.status !== "present") return { ok: false, reason: "owner-private staging provider file is missing or invalid" };
  const production = await privateProductionProviderReference(root);
  const isolation = validateProviderEnvironmentIsolation(file.values, production);
  if (!isolation.ok) {
    const reason = isolation.reason === "missing-staging-marker"
      ? "staging environment marker is missing"
      : isolation.reason === "missing-production-reference"
        ? "Production configuration could not be safely checked for reuse"
        : "staging provider configuration reuses Production values; values were not loaded";
    return { ok: false, reason };
  }
  if (!(await checkApprovedStagingR2Target(root, file.values))) {
    return { ok: false, reason: "staging R2 resource identity is not present in the approved target allowlist" };
  }
  return { ok: true, reason: "staging marker and configured resource identities passed local isolation checks" };
}

/** Reads only the owner-private staging provider file; it never loads ambient or dotenv values. */
export async function readPrivateStagingProviderEnvironment(root: string): Promise<StagingProviderFile> {
  const directoryPath = path.join(root, ".staging");
  const providersPath = path.join(directoryPath, "providers.env");
  try {
    const [directory, file] = await Promise.all([lstat(directoryPath), lstat(providersPath)]);
    const currentUid = typeof process.getuid === "function" ? process.getuid() : null;
    const privateDirectory = directory.isDirectory() && !directory.isSymbolicLink()
      && (directory.mode & 0o077) === 0 && (currentUid === null || directory.uid === currentUid);
    const privateFile = file.isFile() && !file.isSymbolicLink() && file.nlink === 1
      && (file.mode & 0o077) === 0 && (currentUid === null || file.uid === currentUid);
    if (!privateDirectory || !privateFile) return { status: "invalid" };
    const parsed = parseStagingProviderEnvironment(await readFile(providersPath, "utf8"));
    return parsed ? { status: "present", values: parsed } : { status: "invalid" };
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return { status: "missing" };
    }
    return { status: "invalid" };
  }
}

async function privateRegularFile(filePath: string): Promise<boolean> {
  try {
    const info = await lstat(filePath);
    return info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && (info.mode & 0o077) === 0
      && (typeof process.getuid !== "function" || info.uid === process.getuid());
  } catch {
    return false;
  }
}

/** Loads only isolated provider values and the repository-owned local staging Mongo target. */
export async function readStagingIntegrationEnvironment(root: string): Promise<Record<string, string>> {
  const stagingDirectory = path.join(root, ".staging");
  const localPath = path.join(stagingDirectory, "staging.env");
  const providersPath = path.join(stagingDirectory, "providers.env");
  if (!(await privateRegularFile(localPath)) || !(await privateRegularFile(providersPath))) {
    throw new Error("private local staging and provider files are required");
  }
  if (!privateStagingFilesIgnored(root, [".env.local", ".staging/staging.env", ".staging/mongo-keyfile", ".staging/providers.env"])) {
    throw new Error("private staging paths are not Git-ignored");
  }

  await checkStagingConfiguration(root);

  const [localText, providersText] = await Promise.all([readFile(localPath, "utf8"), readFile(providersPath, "utf8")]);
  const local = parseStagingEnvironment(localText);
  if (!local) throw new Error("local staging environment is invalid");
  const providers = parseStagingProviderEnvironment(providersText);
  if (!providers) throw new Error("staging provider environment contains an unknown or malformed name");
  if (providers.CLOUDFLARE_R2_BUCKET_NAME && providers.CLOUDFLARE_R2_BUCKET_NAME !== "nitisara-staging") {
    throw new Error("staging R2 bucket must be nitisara-staging");
  }
  if (providers.STRIPE_SECRET_KEY && !/^(sk|rk)_test_[A-Za-z0-9]+$/u.test(providers.STRIPE_SECRET_KEY)) {
    throw new Error("staging Stripe credentials must use test mode");
  }
  if (providers.RAZORPAY_KEY_ID && !/^rzp_test_[A-Za-z0-9]+$/u.test(providers.RAZORPAY_KEY_ID)) {
    throw new Error("staging Razorpay credentials must use test mode");
  }
  const isolation = await inspectStagingProviderIsolation(root);
  if (!isolation.ok) throw new Error(isolation.reason);

  return {
    NODE_ENV: "production",
    VERCEL_ENV: "preview",
    PROJECT_SLUG: "nitisara",
    NITISARA_LOCAL_STAGING: "1",
    NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000",
    BILLING_MODE: "sandbox",
    MONGODB_URI: local!.STAGING_MONGO_APP_URI!,
    MONGODB_DB: "nitisara-staging",
    ...providers,
  };
}
