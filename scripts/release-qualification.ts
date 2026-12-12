import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { projectSlug } from "../src/lib/config/slug";
import type { ReadinessStatus } from "../src/lib/config/runtime-readiness";
import { assertCompiledPackMatches, loadAuthoritativePack } from "./compile-rulepack";
import { readPrivateStagingProviderEnvironment, type StagingProviderFile } from "./staging-integration-config";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GATE_NAMES = ["liveness", "dependencies", "database", "schema", "indexes", "configuration", "authentication", "packVerification", "legalApproval", "catalogue", "storage", "api", "pdfWorker", "product"] as const;
const REQUIRED_INPUT_RESULTS = [
  "stagingProviderFile", "supabaseStaging", "turnstileStaging", "upstashStaging", "r2Staging",
  "approvedPackArtifact", "signatureMetadata", "signatureSpecification", "trustedVerificationKey", "legalApprovalRecord",
  "securityReviewSkill", "offMachineBackup", "isolatedDeployment", "rollbackTarget",
] as const;
const REQUIRED_RESULTS = new Set<string>(["packIntegrity", ...GATE_NAMES, ...REQUIRED_INPUT_RESULTS]);
const STATUS_SET = new Set<ReadinessStatus>(["PASS", "FAIL", "BLOCKED", "NOT TESTED", "NOT APPLICABLE"]);
const SECURITY_SKILL_NAME = "code-review-security";
const SECURITY_SKILL_LOCAL_PATH = ".agents/skills/code-review-security/SKILL.md";
const SECURITY_SKILL_INTEGRITY_PATH = "security-skill-integrity.json";
const SECURITY_SKILL_REVISION = "dbcb8b1a4d046afe879da3d55362dda39254d748";
const SECURITY_SKILL_INTEGRITY_SHA256 = "d01020f98cf44b385b32c083cd0427c6142b19e56026a7823ba49f38a4913be9";
const SECURITY_SKILL_UPSTREAM_FILE_COUNT = 69;
const SECURITY_SKILL_SUPPLEMENT_PATH = "NITISARA_SECURITY_SUPPLEMENT.md";

export type QualificationResult = {
  name: string;
  status: ReadinessStatus;
  reasonCode: string;
  required?: boolean;
  configurationStatus?: ReadinessStatus;
  missingNames?: string[];
  malformedNames?: string[];
};

type ProviderValidator = (values: Readonly<Record<string, string>>) => string[];

const PROVIDER_GROUPS: ReadonlyArray<{
  name: string;
  required: boolean;
  names: readonly string[];
  validate: ProviderValidator;
}> = [
  {
    name: "supabaseStaging", required: true,
    names: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.NEXT_PUBLIC_SUPABASE_URL && !httpsServiceUrl(values.NEXT_PUBLIC_SUPABASE_URL, "supabase.co")) invalid.push("NEXT_PUBLIC_SUPABASE_URL");
      if (values.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !isSafeOpaqueValue(values.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 20)) invalid.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
      if (values.SUPABASE_SERVICE_ROLE_KEY && !isSafeOpaqueValue(values.SUPABASE_SERVICE_ROLE_KEY, 20)) invalid.push("SUPABASE_SERVICE_ROLE_KEY");
      return invalid;
    },
  },
  {
    name: "turnstileStaging", required: true,
    names: ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"],
    validate: (values) => ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"]
      .filter((name) => values[name] && (!isSafeOpaqueValue(values[name]!, 20) || /^[123]x0{8,}/u.test(values[name]!))),
  },
  {
    name: "upstashStaging", required: true,
    names: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.UPSTASH_REDIS_REST_URL && !httpsServiceUrl(values.UPSTASH_REDIS_REST_URL, "upstash.io")) invalid.push("UPSTASH_REDIS_REST_URL");
      if (values.UPSTASH_REDIS_REST_TOKEN && !isSafeOpaqueValue(values.UPSTASH_REDIS_REST_TOKEN, 20)) invalid.push("UPSTASH_REDIS_REST_TOKEN");
      return invalid;
    },
  },
  {
    name: "r2Staging", required: true,
    names: ["CLOUDFLARE_R2_ENDPOINT", "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "CLOUDFLARE_R2_BUCKET_NAME"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.CLOUDFLARE_R2_ENDPOINT && !httpsServiceUrl(values.CLOUDFLARE_R2_ENDPOINT, "r2.cloudflarestorage.com")) invalid.push("CLOUDFLARE_R2_ENDPOINT");
      if (values.CLOUDFLARE_R2_ACCESS_KEY_ID && !isSafeOpaqueValue(values.CLOUDFLARE_R2_ACCESS_KEY_ID, 16)) invalid.push("CLOUDFLARE_R2_ACCESS_KEY_ID");
      if (values.CLOUDFLARE_R2_SECRET_ACCESS_KEY && !isSafeOpaqueValue(values.CLOUDFLARE_R2_SECRET_ACCESS_KEY, 16)) invalid.push("CLOUDFLARE_R2_SECRET_ACCESS_KEY");
      if (values.CLOUDFLARE_R2_BUCKET_NAME && values.CLOUDFLARE_R2_BUCKET_NAME !== "nitisara-staging") invalid.push("CLOUDFLARE_R2_BUCKET_NAME");
      return invalid;
    },
  },
  {
    name: "stripeSandbox", required: false,
    names: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.STRIPE_SECRET_KEY && (!/^sk_test_[A-Za-z0-9]+$/u.test(values.STRIPE_SECRET_KEY) || !isSafeOpaqueValue(values.STRIPE_SECRET_KEY, 12))) invalid.push("STRIPE_SECRET_KEY");
      if (values.STRIPE_WEBHOOK_SECRET && (!/^whsec_[A-Za-z0-9]+$/u.test(values.STRIPE_WEBHOOK_SECRET) || !isSafeOpaqueValue(values.STRIPE_WEBHOOK_SECRET, 12))) invalid.push("STRIPE_WEBHOOK_SECRET");
      return invalid;
    },
  },
  {
    name: "razorpaySandbox", required: false,
    names: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.RAZORPAY_KEY_ID && (!/^rzp_test_[A-Za-z0-9]+$/u.test(values.RAZORPAY_KEY_ID) || !isSafeOpaqueValue(values.RAZORPAY_KEY_ID, 12))) invalid.push("RAZORPAY_KEY_ID");
      for (const name of ["RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"] as const) {
        if (values[name] && !isSafeOpaqueValue(values[name]!, 12)) invalid.push(name);
      }
      for (const name of ["RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID"] as const) {
        if (values[name] && (!/^plan_[A-Za-z0-9]{1,64}$/u.test(values[name]!) || !isSafeOpaqueValue(values[name]!, 6))) invalid.push(name);
      }
      return invalid;
    },
  },
  {
    name: "paypalSandbox", required: false,
    names: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID", "PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID"],
    validate: (values) => {
      const invalid: string[] = [];
      for (const name of ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID"] as const) {
        if (values[name] && !isSafeOpaqueValue(values[name]!, 8)) invalid.push(name);
      }
      for (const name of ["PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID"] as const) {
        if (values[name] && (!/^P-[A-Z0-9]{4,36}$/u.test(values[name]!) || !isSafeOpaqueValue(values[name]!, 5))) invalid.push(name);
      }
      return invalid;
    },
  },
  {
    name: "resendTest", required: false,
    names: ["RESEND_API_KEY", "RESEND_FROM", "RESEND_TEMPLATE_ID"],
    validate: (values) => {
      const invalid: string[] = [];
      if (values.RESEND_API_KEY && (!values.RESEND_API_KEY.startsWith("re_") || !isSafeOpaqueValue(values.RESEND_API_KEY, 12))) invalid.push("RESEND_API_KEY");
      if (values.RESEND_FROM && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(values.RESEND_FROM) || isPlaceholder(values.RESEND_FROM))) invalid.push("RESEND_FROM");
      if (values.RESEND_TEMPLATE_ID && !isSafeOpaqueValue(values.RESEND_TEMPLATE_ID, 8)) invalid.push("RESEND_TEMPLATE_ID");
      return invalid;
    },
  },
  {
    name: "qstashStaging", required: false,
    names: ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"],
    validate: (values) => ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"]
      .filter((name) => values[name] && !isSafeOpaqueValue(values[name]!, 12)),
  },
  {
    name: "sentryStaging", required: false,
    names: ["SENTRY_DSN", "NEXT_PUBLIC_SENTRY_DSN", "SENTRY_ENVIRONMENT", "SENTRY_RELEASE"],
    validate: (values) => {
      const invalid: string[] = [];
      for (const name of ["SENTRY_DSN", "NEXT_PUBLIC_SENTRY_DSN"] as const) {
        if (values[name] && !validSentryDsn(values[name]!)) invalid.push(name);
      }
      if (values.SENTRY_ENVIRONMENT && values.SENTRY_ENVIRONMENT !== "staging") invalid.push("SENTRY_ENVIRONMENT");
      if (values.SENTRY_RELEASE && !isSafeOpaqueValue(values.SENTRY_RELEASE, 1)) invalid.push("SENTRY_RELEASE");
      return invalid;
    },
  },
  {
    name: "sentryBuildUpload", required: false,
    names: ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"],
    validate: (values) => ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"]
      .filter((name) => values[name] && !isSafeOpaqueValue(values[name]!, 1)),
  },
];

const HANDOFF_GATES: ReadonlyArray<{ name: string; reasonCode: string; missingName: string }> = [
  { name: "approvedPackArtifact", reasonCode: "approved_signed_pack_not_supplied", missingName: "approved signed pack artifact" },
  { name: "signatureMetadata", reasonCode: "signature_metadata_not_supplied", missingName: "signature metadata bound to the exact pack artifact" },
  { name: "signatureSpecification", reasonCode: "signature_specification_not_approved", missingName: "approved signature and canonicalization specification" },
  { name: "trustedVerificationKey", reasonCode: "trusted_verification_key_not_supplied", missingName: "trusted public verification key and identity" },
  { name: "legalApprovalRecord", reasonCode: "legal_approval_record_not_supplied", missingName: "legal approval record bound to the pack digest" },
  { name: "offMachineBackup", reasonCode: "authorized_off_machine_destination_missing", missingName: "authorized encrypted off-machine backup destination" },
  { name: "isolatedDeployment", reasonCode: "isolated_deployment_target_missing", missingName: "authorized isolated deployment target" },
  { name: "rollbackTarget", reasonCode: "qualified_rollback_target_missing", missingName: "approved prior release and rollback procedure" },
];

function isPlaceholder(value: string): boolean {
  return /token[-_]?for[-_]?test|example\.invalid|change[-_ ]?me|replace[-_ ]?me|placeholder|your[_ -]|<[^>]*>/iu.test(value);
}

function isSafeOpaqueValue(value: string, minimumLength: number): boolean {
  return value.trim() === value && value.length >= minimumLength && !isPlaceholder(value);
}

function httpsServiceUrl(value: string, hostnameSuffix: string | null, allowPath = false): boolean {
  try {
    if (value.trim() !== value || isPlaceholder(value)) return false;
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
      && (allowPath || url.pathname === "/")
      && (!hostnameSuffix || url.hostname === hostnameSuffix || url.hostname.endsWith(`.${hostnameSuffix}`));
  } catch {
    return false;
  }
}

function validSentryDsn(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username.length > 0 && !url.password && !url.search && !url.hash
      && url.hostname.length > 0 && url.pathname !== "/" && !isPlaceholder(value);
  } catch {
    return false;
  }
}

function providerGroupResult(
  group: (typeof PROVIDER_GROUPS)[number],
  source: StagingProviderFile,
): QualificationResult {
  if (source.status === "invalid") {
    return {
      name: group.name,
      status: group.required ? "BLOCKED" : "NOT TESTED",
      configurationStatus: "FAIL",
      reasonCode: "staging_provider_file_invalid",
      required: group.required,
      malformedNames: [".staging/providers.env"],
    };
  }
  const values = source.status === "present" ? source.values : {};
  const missingNames = group.names.filter((name) => typeof values[name] !== "string" || values[name]!.length === 0);
  const configuredCount = group.names.length - missingNames.length;
  if (configuredCount === 0) {
    return {
      name: group.name,
      status: group.required ? "BLOCKED" : "NOT APPLICABLE",
      configurationStatus: group.required ? "BLOCKED" : "NOT APPLICABLE",
      reasonCode: group.required ? "required_staging_configuration_missing" : "optional_integration_not_configured",
      required: group.required,
      missingNames,
    };
  }
  const malformedNames = group.validate(values);
  const partial = missingNames.length > 0;
  if (malformedNames.length > 0 || partial) {
    const malformed = malformedNames.length > 0;
    return {
      name: group.name,
      status: malformed ? "FAIL" : group.required ? "BLOCKED" : "FAIL",
      configurationStatus: "FAIL",
      reasonCode: malformed ? "staging_configuration_malformed" : "staging_configuration_incomplete",
      required: group.required,
      missingNames,
      malformedNames,
    };
  }
  return {
    name: group.name,
    status: "NOT TESTED",
    configurationStatus: "PASS",
    reasonCode: "provider_connectivity_not_tested",
    required: group.required,
  };
}

function providerFileResult(source: StagingProviderFile): QualificationResult {
  if (source.status === "present") {
    return { name: "stagingProviderFile", status: "PASS", reasonCode: "private_staging_provider_file_valid", required: true };
  }
  if (source.status === "missing") {
    return { name: "stagingProviderFile", status: "BLOCKED", reasonCode: "private_staging_provider_file_missing", required: true, missingNames: [".staging/providers.env"] };
  }
  return { name: "stagingProviderFile", status: "FAIL", reasonCode: "private_staging_provider_file_invalid", required: true, malformedNames: [".staging/providers.env"] };
}

type LocalRegularFile = { status: "ok"; bytes: Buffer } | { status: "missing" | "invalid" };

function isSafeBundlePath(value: string): boolean {
  return value.length > 0 && value.length <= 256 && !value.startsWith("/") && !value.includes("\\")
    && value.split("/").every((segment) => /^[A-Za-z0-9._-]+$/u.test(segment) && segment !== "." && segment !== "..");
}

async function readLocalRegularFile(root: string, relativePath: string): Promise<LocalRegularFile> {
  if (!isSafeBundlePath(relativePath)) return { status: "invalid" };
  let current = root;
  const segments = relativePath.split("/");
  try {
    for (const [index, segment] of segments.entries()) {
      current = path.join(current, segment);
      const info = await lstat(current);
      if (info.isSymbolicLink()) return { status: "invalid" };
      if (index === segments.length - 1 ? !info.isFile() : !info.isDirectory()) return { status: "invalid" };
    }
    return { status: "ok", bytes: await readFile(current) };
  } catch {
    return { status: "missing" };
  }
}

async function securityReviewSkillResult(root: string): Promise<QualificationResult> {
  const skillDir = path.join(root, ".agents/skills", SECURITY_SKILL_NAME);
  const skill = await readLocalRegularFile(root, SECURITY_SKILL_LOCAL_PATH);
  if (skill.status === "missing") {
    return { name: "securityReviewSkill", status: "BLOCKED", reasonCode: "security_skill_missing", required: true, missingNames: [SECURITY_SKILL_LOCAL_PATH] };
  }
  if (skill.status !== "ok") {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_file_invalid", required: true, malformedNames: [SECURITY_SKILL_LOCAL_PATH] };
  }

  let lockText: string;
  try { lockText = await readFile(path.join(root, "skills-lock.json"), "utf8"); } catch {
    return { name: "securityReviewSkill", status: "BLOCKED", reasonCode: "security_skill_lock_missing", required: true, missingNames: ["skills-lock.json", `skills-lock.json:${SECURITY_SKILL_NAME}`] };
  }
  let lock: unknown;
  try { lock = JSON.parse(lockText) as unknown; } catch {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_lock_invalid", required: true, malformedNames: ["skills-lock.json"] };
  }
  const lockRecord = plainRecord(lock);
  const skills = plainRecord(lockRecord?.skills);
  const entry = plainRecord(skills?.[SECURITY_SKILL_NAME]);
  if (!entry) {
    return { name: "securityReviewSkill", status: "BLOCKED", reasonCode: "security_skill_not_pinned", required: true, missingNames: [`skills-lock.json:${SECURITY_SKILL_NAME}`] };
  }
  const source = entry.source;
  const sourceType = entry.sourceType;
  const skillPathEntry = entry.skillPath;
  const expectedHash = entry.computedHash;
  if (lockRecord?.version !== 2 || source !== "OWASP/secure-agent-playbook" || sourceType !== "github"
    || skillPathEntry !== "plugins/code-security-skills/skills/code-review-security/SKILL.md"
    || typeof expectedHash !== "string" || !/^[a-f0-9]{64}$/u.test(expectedHash)) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_lock_invalid", required: true, malformedNames: [`skills-lock.json:${SECURITY_SKILL_NAME}`] };
  }

  const manifestFile = await readLocalRegularFile(root, SECURITY_SKILL_INTEGRITY_PATH);
  if (manifestFile.status === "missing") {
    return { name: "securityReviewSkill", status: "BLOCKED", reasonCode: "security_skill_integrity_manifest_missing", required: true, missingNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  if (manifestFile.status !== "ok" || manifestFile.bytes.byteLength > 64 * 1024) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_integrity_manifest_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }

  let manifestValue: unknown;
  try { manifestValue = JSON.parse(manifestFile.bytes.toString("utf8")) as unknown; } catch {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_integrity_manifest_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  const manifest = plainRecord(manifestValue);
  const sourceRecord = plainRecord(manifest?.source);
  const signatureRecord = plainRecord(sourceRecord?.commitSignature);
  if (manifest?.schemaVersion !== 1 || manifest.skillName !== SECURITY_SKILL_NAME
    || sourceRecord?.repository !== "OWASP/secure-agent-playbook" || sourceRecord.revision !== SECURITY_SKILL_REVISION) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_revision_mismatch", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  if (signatureRecord?.verificationProvider !== "GitHub API" || signatureRecord.verified !== true
    || signatureRecord.reason !== "valid" || signatureRecord.signerKeyIndependentlyVerified !== false) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_signature_record_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  const manifestHash = createHash("sha256").update(manifestFile.bytes).digest("hex");
  if (manifestHash !== SECURITY_SKILL_INTEGRITY_SHA256) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_integrity_manifest_hash_mismatch", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }

  const filesValue = manifest.files;
  if (!Array.isArray(filesValue) || filesValue.length !== SECURITY_SKILL_UPSTREAM_FILE_COUNT) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_file_inventory_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  const files = new Map<string, string>();
  for (const value of filesValue) {
    const file = plainRecord(value);
    const localPath = file?.path;
    const sourcePathValue = file?.sourcePath;
    const hash = file?.sha256;
    if (typeof localPath !== "string" || !isSafeBundlePath(localPath)
      || typeof sourcePathValue !== "string" || !isSafeBundlePath(sourcePathValue)
      || typeof hash !== "string" || !/^[a-f0-9]{64}$/u.test(hash) || files.has(localPath)) {
      return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_file_inventory_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
    }
    files.set(localPath, hash);
  }
  if (files.get("SKILL.md") !== expectedHash || !files.has("plays/code-review-security.md")
    || !files.has("templates/finding.md")) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_required_files_unpinned", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }

  for (const [relativePath, expectedFileHash] of files) {
    const file = await readLocalRegularFile(skillDir, relativePath);
    if (file.status === "missing") {
      return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_asset_missing", required: true, missingNames: [relativePath] };
    }
    if (file.status !== "ok") {
      return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_asset_invalid", required: true, malformedNames: [relativePath] };
    }
    const actualFileHash = createHash("sha256").update(file.bytes).digest("hex");
    if (actualFileHash !== expectedFileHash) {
      return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_asset_hash_mismatch", required: true, malformedNames: [relativePath] };
    }
  }

  const supplementValue = plainRecord(manifest.supplement);
  if (supplementValue?.path !== SECURITY_SKILL_SUPPLEMENT_PATH || typeof supplementValue.sha256 !== "string"
    || !/^[a-f0-9]{64}$/u.test(supplementValue.sha256)) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_supplement_pin_invalid", required: true, malformedNames: [SECURITY_SKILL_INTEGRITY_PATH] };
  }
  const supplement = await readLocalRegularFile(skillDir, SECURITY_SKILL_SUPPLEMENT_PATH);
  if (supplement.status === "missing") {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_supplement_missing", required: true, missingNames: [SECURITY_SKILL_SUPPLEMENT_PATH] };
  }
  if (supplement.status !== "ok" || createHash("sha256").update(supplement.bytes).digest("hex") !== supplementValue.sha256) {
    return { name: "securityReviewSkill", status: "FAIL", reasonCode: "security_skill_supplement_hash_mismatch", required: true, malformedNames: [SECURITY_SKILL_SUPPLEMENT_PATH] };
  }

  return { name: "securityReviewSkill", status: "PASS", reasonCode: "pinned_owasp_skill_bundle_integrity_verified", required: true };
}

export async function externalInputQualification(root = ROOT): Promise<QualificationResult[]> {
  const providerFile = await readPrivateStagingProviderEnvironment(root);
  const results: QualificationResult[] = [
    providerFileResult(providerFile),
    ...PROVIDER_GROUPS.map((group) => providerGroupResult(group, providerFile)),
    ...HANDOFF_GATES.map(({ name, reasonCode, missingName }) => ({
      name, status: "BLOCKED" as const, reasonCode, required: true, missingNames: [missingName],
    })),
    await securityReviewSkillResult(root),
  ];
  return results;
}

export function loopbackOrigin(input: string): string | null {
  const url = URL.parse(input);
  if (!url || url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
  const port = url.port ? Number(url.port) : 80;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return url.origin;
}

function plainRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value as Record<string, unknown> : null;
}

function gateResult(name: string, value: unknown): QualificationResult {
  const gate = plainRecord(value);
  const status = gate?.status;
  const reason = gate?.reasonCode;
  return {
    name,
    status: typeof status === "string" && STATUS_SET.has(status as ReadinessStatus) ? status as ReadinessStatus : "FAIL",
    reasonCode: typeof reason === "string" && /^[a-z][a-z0-9_]{0,79}$/.test(reason) ? reason : "readiness_response_invalid",
  };
}

export function readinessQualification(statusCode: number, body: unknown): QualificationResult[] {
  const object = plainRecord(body);
  const gates = plainRecord(object?.gates);
  if (!gates || (statusCode !== 200 && statusCode !== 503)) {
    return GATE_NAMES.map((name) => ({
      name,
      status: "NOT TESTED",
      reasonCode: "readiness_endpoint_unavailable",
    }));
  }
  return GATE_NAMES.map((name) => gateResult(name, gates[name]));
}

export function qualificationExitCode(results: readonly QualificationResult[]): number {
  const present = new Set(results.map((result) => result.name));
  const complete = [...REQUIRED_RESULTS].every((name) => present.has(name));
  const resultByName = new Map(results.map((result) => [result.name, result]));
  const requiredPass = [...REQUIRED_RESULTS].every((name) => resultByName.get(name)?.status === "PASS");
  return complete && requiredPass ? 0 : 1;
}

export function qualificationRequestTimeout(pathname: string): number {
  return pathname === "/api/ready" ? 10_000 : 4_000;
}

async function packIntegrityCheck(): Promise<boolean> {
  const authoritative = await loadAuthoritativePack(ROOT);
  const compiled = JSON.parse(await readFile(path.join(ROOT, "src/lib/contracts/sla-intake/pack-data.json"), "utf8")) as unknown;
  assertCompiledPackMatches(compiled, authoritative);
  return true;
}

async function fetchJson(url: string, origin: string): Promise<{ status: number; body: unknown } | null> {
  try {
    const requestUrl = new URL(url);
    const readinessToken = process.env.NITISARA_READINESS_TOKEN;
    const response = await fetch(url, {
      headers: {
        Origin: origin,
        Accept: "application/json",
        ...(requestUrl.pathname === "/api/ready" && readinessToken ? { "x-readiness-token": readinessToken } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(qualificationRequestTimeout(requestUrl.pathname)),
    });
    let body: unknown = null;
    try { body = await response.json(); } catch { /* The status is reported without response content. */ }
    return { status: response.status, body };
  } catch {
    return null;
  }
}

function formatResults(results: readonly QualificationResult[]): string {
  return results.map((result) => {
    const details = [
      ...(result.missingNames?.length ? [`missing=${result.missingNames.join(",")}`] : []),
      ...(result.malformedNames?.length ? [`malformed=${result.malformedNames.join(",")}`] : []),
    ];
    return `${result.status} qualification.${result.name} ${result.reasonCode}${details.length ? ` ${details.join(" ")}` : ""}`;
  }).join("\n");
}

function outputReport(results: QualificationResult[], mode: "inputs-only" | "full", json: boolean): void {
  const exitCode = qualificationExitCode(results);
  if (json) {
    process.stdout.write(`${JSON.stringify({ schemaVersion: 1, mode, results, exitCode })}\n`);
  } else {
    process.stdout.write(`${formatResults(results)}\n`);
  }
  process.exitCode = exitCode;
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const inputsOnly = args.includes("--inputs-only");
  const positional = args.filter((argument) => argument !== "--json" && argument !== "--inputs-only");
  if (positional.some((argument) => argument.startsWith("--")) || positional.length > 1) {
    const result: QualificationResult = { name: "arguments", status: "FAIL", reasonCode: "qualification_arguments_invalid", required: true };
    if (json) process.stdout.write(`${JSON.stringify({ schemaVersion: 1, mode: inputsOnly ? "inputs-only" : "full", results: [result], exitCode: 1 })}\n`);
    else process.stdout.write(`${formatResults([result])}\n`);
    process.exitCode = 1;
    return;
  }

  let packPass = false;
  try { packPass = await packIntegrityCheck(); } catch { packPass = false; }
  const results: QualificationResult[] = [
    { name: "packIntegrity", status: packPass ? "PASS" : "FAIL", reasonCode: packPass ? "pack_sources_and_projection_match" : "pack_integrity_check_failed", required: true },
    { name: "packVerification", status: "BLOCKED", reasonCode: "signature_verifier_unconfigured", required: true },
    { name: "legalApproval", status: "BLOCKED", reasonCode: "legal_approval_not_verified", required: true },
    ...await externalInputQualification(ROOT),
  ];

  if (inputsOnly) {
    const skippedApplicationGates = GATE_NAMES
      .filter((name) => !results.some((result) => result.name === name))
      .map((name) => ({ name, status: "NOT TESTED" as const, reasonCode: "application_probe_skipped", required: true }));
    outputReport([...results, ...skippedApplicationGates], "inputs-only", json);
    return;
  }

  const requestedOrigin = positional[0] ?? "http://127.0.0.1:3000";
  const origin = loopbackOrigin(requestedOrigin);
  if (!origin) {
    const invalidOrigin: QualificationResult = { name: "origin", status: "FAIL", reasonCode: "invalid_loopback_origin", required: true };
    outputReport([
      ...results,
      invalidOrigin,
      ...GATE_NAMES.filter((name) => !results.some((result) => result.name === name))
        .map((name) => ({ name, status: "NOT TESTED" as const, reasonCode: "invalid_loopback_origin", required: true })),
    ], "full", json);
    return;
  }

  const service = projectSlug(process.env.PROJECT_SLUG) ?? "contractgenerate";
  const health = await fetchJson(`${origin}/api/health`, origin);
  if (health?.status === 200 && plainRecord(health.body)?.ok === true && plainRecord(health.body)?.service === service) {
    results.push({ name: "liveness", status: "PASS", reasonCode: "process_running" });
  } else {
    results.push({ name: "liveness", status: health ? "FAIL" : "NOT TESTED", reasonCode: health ? "health_response_invalid" : "application_unreachable" });
  }

  const readiness = await fetchJson(`${origin}/api/ready`, origin);
  if (readiness) {
    results.push(...readinessQualification(readiness.status, readiness.body)
      .filter((result) => result.name !== "liveness" && result.name !== "packVerification" && result.name !== "legalApproval"));
  } else {
    results.push(...GATE_NAMES
      .filter((name) => name !== "liveness" && name !== "packVerification" && name !== "legalApproval")
      .map((name) => ({ name, status: "NOT TESTED" as const, reasonCode: "readiness_endpoint_unreachable" })));
  }

  outputReport(results, "full", json);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === path.resolve(fileURLToPath(import.meta.url))) {
  void run().catch(() => {
    process.stdout.write("FAIL qualification.command qualification_internal_error\n");
    process.exitCode = 1;
  });
}
