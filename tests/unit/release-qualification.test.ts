import assert from "node:assert/strict";
import { cp, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { externalInputQualification, loopbackOrigin, qualificationExitCode, qualificationRequestTimeout, readinessQualification } from "../../scripts/release-qualification";

const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function createSecuritySkillFixture(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-security-skill-"));
  await mkdir(path.join(root, ".agents/skills"), { recursive: true, mode: 0o700 });
  await cp(
    path.join(REPOSITORY_ROOT, ".agents/skills/code-review-security"),
    path.join(root, ".agents/skills/code-review-security"),
    { recursive: true },
  );
  await copyFile(path.join(REPOSITORY_ROOT, "skills-lock.json"), path.join(root, "skills-lock.json"));
  await copyFile(path.join(REPOSITORY_ROOT, "security-skill-integrity.json"), path.join(root, "security-skill-integrity.json"));
  return root;
}

test("release qualification accepts only bare loopback HTTP origins", () => {
  assert.equal(loopbackOrigin("http://127.0.0.1:3000"), "http://127.0.0.1:3000");
  assert.equal(loopbackOrigin("http://localhost:3100/"), "http://localhost:3100");
  for (const value of [
    "https://127.0.0.1:3000",
    "http://example.invalid",
    "http://user:token-for-test@127.0.0.1:3000",
    "http://127.0.0.1:3000/private",
    "http://127.0.0.1:3000/?token=token-for-test",
    "http://127.0.0.1:70000",
  ]) assert.equal(loopbackOrigin(value), null, value);
});

test("readiness qualification allows the worker probe deadline without extending liveness probes", () => {
  assert.equal(qualificationRequestTimeout("/api/ready"), 10_000);
  assert.equal(qualificationRequestTimeout("/api/health"), 4_000);
});

test("release qualification consumes only allowlisted gate statuses and machine reason codes", () => {
  const body = {
    gates: {
      liveness: { status: "PASS", reasonCode: "process_running" },
      dependencies: { status: "FAIL", reasonCode: "database_dependency_unavailable" },
      database: { status: "PASS", reasonCode: "database_reachable" },
      schema: { status: "PASS", reasonCode: "schema_current" },
      indexes: { status: "PASS", reasonCode: "required_indexes_current" },
      configuration: { status: "FAIL", reasonCode: "configuration_missing_or_invalid" },
      authentication: { status: "BLOCKED", reasonCode: "authentication_configuration_missing" },
      packVerification: { status: "BLOCKED", reasonCode: "signature_verifier_unconfigured" },
      legalApproval: { status: "BLOCKED", reasonCode: "legal_approval_not_verified" },
      catalogue: { status: "BLOCKED", reasonCode: "active_release_pointer_missing" },
      storage: { status: "BLOCKED", reasonCode: "private_storage_configuration_missing" },
      api: { status: "BLOCKED", reasonCode: "rate_limit_configuration_missing" },
      pdfWorker: { status: "PASS", reasonCode: "pdf_worker_initialized" },
      product: { status: "BLOCKED", reasonCode: "product_initialization_incomplete", blockedBy: ["packVerification"] },
    },
  };
  const results = readinessQualification(503, body);
  assert.equal(results.length, 14);
  assert.equal(results[0]?.reasonCode, "process_running");
  assert.equal(results[1]?.status, "FAIL");
  const incomplete = readinessQualification(200, { gates: { liveness: { status: "PASS", reasonCode: "secret-value" } } });
  assert.equal(incomplete.length, 14);
  assert.equal(incomplete[0]?.reasonCode, "readiness_response_invalid");
  const unavailable = readinessQualification(500, body);
  assert.equal(unavailable.length, 14);
  assert.ok(unavailable.every((result) => result.status === "NOT TESTED" && result.reasonCode === "readiness_endpoint_unavailable"));
});

test("release qualification exits non-zero while any mandatory release gate is unresolved", () => {
  assert.equal(qualificationExitCode([{ name: "liveness", status: "PASS", reasonCode: "process_running" }]), 1);
  const complete = [
    "packIntegrity", "liveness", "dependencies", "database", "schema", "indexes", "configuration", "authentication",
    "packVerification", "legalApproval", "catalogue", "storage", "api", "pdfWorker", "product",
    "stagingProviderFile", "supabaseStaging", "turnstileStaging", "upstashStaging", "r2Staging",
    "approvedPackArtifact", "signatureMetadata", "signatureSpecification", "trustedVerificationKey", "legalApprovalRecord",
    "securityReviewSkill", "offMachineBackup", "isolatedDeployment", "rollbackTarget",
  ]
    .map((name) => ({ name, status: "PASS" as const, reasonCode: "test_pass" }));
  assert.equal(qualificationExitCode(complete), 0);
  assert.equal(qualificationExitCode([...complete, { name: "resendTest", status: "FAIL", reasonCode: "optional_configuration_invalid", required: false }]), 0);
  assert.equal(qualificationExitCode([
    { name: "packVerification", status: "BLOCKED", reasonCode: "signature_verifier_unconfigured" },
  ]), 1);
  assert.equal(qualificationExitCode(complete.filter((result) => result.name !== "legalApproval")), 1);
  assert.equal(qualificationExitCode([]), 1);
});

test("external-input preflight distinguishes missing mandatory inputs and leaves optional providers out of the release exit gate", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-release-inputs-"));
  try {
    const results = await externalInputQualification(root);
    const byName = new Map(results.map((result) => [result.name, result]));
    assert.equal(byName.get("stagingProviderFile")?.status, "BLOCKED");
    assert.equal(byName.get("supabaseStaging")?.status, "BLOCKED");
    assert.deepEqual(byName.get("supabaseStaging")?.missingNames, [
      "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
    ]);
    assert.equal(byName.get("stripeSandbox")?.status, "NOT APPLICABLE");
    assert.equal(byName.get("securityReviewSkill")?.status, "BLOCKED");
    assert.equal(qualificationExitCode(results), 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("external-input preflight reports malformed names without exposing values or calling providers", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "nitisara-release-inputs-invalid-"));
  try {
    const staging = path.join(root, ".staging");
    await mkdir(staging, { mode: 0o700 });
    await writeFile(path.join(staging, "providers.env"), [
      "NEXT_PUBLIC_SUPABASE_URL=http://example.invalid",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=token-for-test",
      "SUPABASE_SERVICE_ROLE_KEY=token-for-test",
      "STRIPE_SECRET_KEY=sk_live_token-for-test",
      "STRIPE_WEBHOOK_SECRET=token-for-test",
    ].join("\n") + "\n", { mode: 0o600 });

    const results = await externalInputQualification(root);
    const byName = new Map(results.map((result) => [result.name, result]));
    assert.equal(byName.get("stagingProviderFile")?.status, "PASS");
    assert.equal(byName.get("supabaseStaging")?.status, "FAIL");
    assert.deepEqual(byName.get("supabaseStaging")?.malformedNames, [
      "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY",
    ]);
    assert.equal(byName.get("stripeSandbox")?.status, "FAIL");
    assert.equal(byName.get("upstashStaging")?.status, "BLOCKED");
    assert.doesNotMatch(JSON.stringify(results), /token-for-test|example\.invalid|sk_live/u);
    assert.ok(results.every((result) => result.status !== "PASS" || result.name === "stagingProviderFile"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("external-input preflight accepts only the pinned OWASP security skill bundle", async (context) => {
  const absentRoot = await mkdtemp(path.join(tmpdir(), "nitisara-security-skill-absent-"));
  try {
    const missing = (await externalInputQualification(absentRoot)).find((result) => result.name === "securityReviewSkill");
    assert.equal(missing?.status, "BLOCKED");
    assert.equal(missing?.reasonCode, "security_skill_missing");
  } finally {
    await rm(absentRoot, { recursive: true, force: true });
  }

  const validRoot = await createSecuritySkillFixture();
  try {
    const valid = (await externalInputQualification(validRoot)).find((result) => result.name === "securityReviewSkill");
    assert.equal(valid?.status, "PASS");
    assert.equal(valid?.reasonCode, "pinned_owasp_skill_bundle_integrity_verified");
  } finally {
    await rm(validRoot, { recursive: true, force: true });
  }

  await context.test("modified skill bytes fail closed", async () => {
    const root = await createSecuritySkillFixture();
    try {
      await writeFile(path.join(root, ".agents/skills/code-review-security/SKILL.md"), "modified skill bytes", { mode: 0o600 });
      const result = (await externalInputQualification(root)).find((item) => item.name === "securityReviewSkill");
      assert.equal(result?.status, "FAIL");
      assert.equal(result?.reasonCode, "security_skill_asset_hash_mismatch");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await context.test("missing support files fail closed", async () => {
    const root = await createSecuritySkillFixture();
    try {
      await rm(path.join(root, ".agents/skills/code-review-security/plays/code-review-security.md"));
      const result = (await externalInputQualification(root)).find((item) => item.name === "securityReviewSkill");
      assert.equal(result?.status, "FAIL");
      assert.equal(result?.reasonCode, "security_skill_asset_missing");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await context.test("mismatched source revisions fail closed", async () => {
    const root = await createSecuritySkillFixture();
    try {
      const manifestPath = path.join(root, "security-skill-integrity.json");
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as { source: { revision: string } };
      manifest.source.revision = "0".repeat(40);
      await writeFile(manifestPath, `${JSON.stringify(manifest)}\n`, { mode: 0o600 });
      const result = (await externalInputQualification(root)).find((item) => item.name === "securityReviewSkill");
      assert.equal(result?.status, "FAIL");
      assert.equal(result?.reasonCode, "security_skill_revision_mismatch");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await context.test("modified support bytes fail closed", async () => {
    const root = await createSecuritySkillFixture();
    try {
      await writeFile(path.join(root, ".agents/skills/code-review-security/data/opencre/CWE-22.md"), "modified mapping", { mode: 0o600 });
      const result = (await externalInputQualification(root)).find((item) => item.name === "securityReviewSkill");
      assert.equal(result?.status, "FAIL");
      assert.equal(result?.reasonCode, "security_skill_asset_hash_mismatch");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
