export type RuntimeReadinessChecks = {
  configuration: boolean;
  database: boolean;
  schema: boolean;
  indexes: boolean;
  authentication: boolean;
  productRelease: boolean;
  storageConfiguration: boolean;
  apiConfiguration: boolean;
  pdfWorker: boolean;
};

export type ReadinessStatus = "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED" | "NOT APPLICABLE";

export type ReadinessGate = {
  status: ReadinessStatus;
  reasonCode: string;
  blockedBy?: string[];
};

export type ProductReleaseProbe =
  | "database_unavailable"
  | "active_pointer_missing"
  | "active_pointer_invalid"
  | "release_target_missing"
  | "release_invalid"
  | "release_unsigned_draft"
  | "release_signature_unverified";

export type RuntimeReadinessGates = {
  liveness: ReadinessGate;
  dependencies: ReadinessGate;
  database: ReadinessGate;
  schema: ReadinessGate;
  indexes: ReadinessGate;
  configuration: ReadinessGate;
  authentication: ReadinessGate;
  packVerification: ReadinessGate;
  legalApproval: ReadinessGate;
  catalogue: ReadinessGate;
  storage: ReadinessGate;
  api: ReadinessGate;
  pdfWorker: ReadinessGate;
  product: ReadinessGate;
};

const CATALOGUE_REASON: Record<ProductReleaseProbe, string> = {
  database_unavailable: "catalogue_database_unavailable",
  active_pointer_missing: "active_release_pointer_missing",
  active_pointer_invalid: "active_release_pointer_invalid",
  release_target_missing: "active_release_target_missing",
  release_invalid: "active_release_invalid",
  release_unsigned_draft: "active_release_unsigned_draft",
  release_signature_unverified: "active_release_signature_unverified",
};

export function runtimeReadinessGates(
  checks: RuntimeReadinessChecks,
  input: { configurationValid: boolean; productRelease: ProductReleaseProbe },
): RuntimeReadinessGates {
  const dependenciesReady = checks.database && checks.schema && checks.indexes;
  const gates: Omit<RuntimeReadinessGates, "product"> = {
    liveness: { status: "PASS", reasonCode: "process_running" },
    dependencies: dependenciesReady
      ? { status: "PASS", reasonCode: "database_schema_indexes_ready" }
      : { status: "FAIL", reasonCode: "database_dependency_unavailable" },
    database: checks.database
      ? { status: "PASS", reasonCode: "database_reachable" }
      : { status: "FAIL", reasonCode: "database_unavailable" },
    schema: checks.schema
      ? { status: "PASS", reasonCode: "schema_current" }
      : { status: "FAIL", reasonCode: "schema_version_mismatch" },
    indexes: checks.indexes
      ? { status: "PASS", reasonCode: "required_indexes_current" }
      : { status: "FAIL", reasonCode: "required_indexes_missing_or_invalid" },
    configuration: input.configurationValid
      ? { status: "PASS", reasonCode: "configuration_valid" }
      : { status: "FAIL", reasonCode: "configuration_missing_or_invalid" },
    authentication: checks.authentication
      ? { status: "PASS", reasonCode: "authentication_configuration_present" }
      : { status: "BLOCKED", reasonCode: "authentication_configuration_missing" },
    // No approved signature envelope, trusted-key source, or verifier is defined in this release.
    packVerification: { status: "BLOCKED", reasonCode: "signature_verifier_unconfigured" },
    legalApproval: { status: "BLOCKED", reasonCode: "legal_approval_not_verified" },
    catalogue: input.productRelease === "release_unsigned_draft"
      ? { status: "BLOCKED", reasonCode: CATALOGUE_REASON[input.productRelease] }
      : input.productRelease === "release_invalid" || input.productRelease === "active_pointer_invalid"
        ? { status: "FAIL", reasonCode: CATALOGUE_REASON[input.productRelease] }
        : { status: "BLOCKED", reasonCode: CATALOGUE_REASON[input.productRelease] },
    storage: checks.storageConfiguration
      ? { status: "PASS", reasonCode: "private_storage_configuration_present" }
      : { status: "BLOCKED", reasonCode: "private_storage_configuration_missing" },
    api: checks.apiConfiguration
      ? { status: "PASS", reasonCode: "rate_limit_configuration_present" }
      : { status: "BLOCKED", reasonCode: "rate_limit_configuration_missing" },
    pdfWorker: checks.pdfWorker
      ? { status: "PASS", reasonCode: "pdf_worker_initialized" }
      : { status: "FAIL", reasonCode: "pdf_worker_unavailable" },
  };
  const requiredGates = ["dependencies", "configuration", "authentication", "packVerification", "legalApproval", "catalogue", "storage", "api", "pdfWorker"] as const;
  const blockedBy = requiredGates.filter((name) => gates[name].status !== "PASS");
  const productReady = runtimeIsReady(checks) && input.configurationValid && blockedBy.length === 0;
  return {
    ...gates,
    product: productReady
      ? { status: "PASS", reasonCode: "product_initialized" }
      : { status: "BLOCKED", reasonCode: "product_initialization_incomplete", blockedBy },
  };
}

export function runtimeIsReady(checks: RuntimeReadinessChecks): boolean {
  return checks.configuration && checks.database && checks.schema && checks.indexes && checks.authentication && checks.productRelease
    && checks.storageConfiguration && checks.apiConfiguration && checks.pdfWorker;
}
