export const REQUIRED_PACK_VECTOR_SCENARIOS = [
  "valid_signature",
  "invalid_signature",
  "missing_signature",
  "modified_pack",
  "incorrect_manifest",
  "unknown_key",
  "revoked_key",
  "unsupported_version",
  "compatibility_failure",
  "malformed_signature",
  "corrupt_artifact",
  "incomplete_artifact",
  "repeated_artifact",
  "stale_artifact",
] as const;

export type PackVectorScenario = typeof REQUIRED_PACK_VECTOR_SCENARIOS[number];
export type PackVector = {
  id: string;
  scenario: PackVectorScenario;
  expected: "accept" | "reject";
  artifact: unknown;
  policy?: unknown;
};

export type PackVectorResult = {
  valid: boolean;
  total: number;
  passed: number;
  failed: number;
  failures: Array<{ id: string; reasonCode: "invalid_vector" | "scenario_missing" | "unexpected_verification_result" }>;
};

export type PackVectorVerifier = (vector: PackVector) => boolean | Promise<boolean>;

function plainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function expectedDecision(scenario: PackVectorScenario): "accept" | "reject" {
  return scenario === "valid_signature" ? "accept" : "reject";
}

function parseVectors(value: unknown): PackVector[] | null {
  if (!Array.isArray(value) || value.length > 256) return null;
  const ids = new Set<string>();
  const scenarios = new Set<string>();
  const vectors: PackVector[] = [];
  for (const item of value) {
    if (!plainRecord(item) || typeof item.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(item.id)
      || ids.has(item.id) || typeof item.scenario !== "string"
      || !(REQUIRED_PACK_VECTOR_SCENARIOS as readonly string[]).includes(item.scenario)
      || item.expected !== "accept" && item.expected !== "reject"
      || item.expected !== expectedDecision(item.scenario as PackVectorScenario)
      || !Object.hasOwn(item, "artifact")) return null;
    ids.add(item.id);
    scenarios.add(item.scenario);
    vectors.push(item as unknown as PackVector);
  }
  if (REQUIRED_PACK_VECTOR_SCENARIOS.some((scenario) => !scenarios.has(scenario))) return null;
  return vectors;
}

/** Test-only runner for owner-supplied vectors. It never participates in runtime release decisions. */
export async function runPackVectorSuite(value: unknown, verifier: PackVectorVerifier): Promise<PackVectorResult> {
  const vectors = parseVectors(value);
  if (!vectors) return { valid: false, total: 0, passed: 0, failed: 1, failures: [{ id: "suite", reasonCode: "invalid_vector" }] };

  const failures: PackVectorResult["failures"] = [];
  let passed = 0;
  for (const vector of vectors) {
    let accepted = false;
    try { accepted = await verifier(vector); } catch { accepted = false; }
    if ((accepted ? "accept" : "reject") === vector.expected) passed += 1;
    else failures.push({ id: vector.id, reasonCode: "unexpected_verification_result" });
  }
  return { valid: true, total: vectors.length, passed, failed: failures.length, failures };
}
