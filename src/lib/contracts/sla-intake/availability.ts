import type { ProductRelease } from "../product-release";

/** Local previews are allowed; production stays closed until a cryptographic pack verifier is available. */
export function isSlaRiskReviewAvailable(nodeEnv: string | undefined, _release?: ProductRelease | null): boolean {
  if (nodeEnv === "development" || nodeEnv === "test") return true;
  return false;
}

/** The handover's legal, scope, and delivery decisions block built-in SLA drafting. */
export const SLA_DRAFT_GENERATION_ENABLED = false;

/** The unsigned template may be previewed locally; production generation still requires legal sign-off. */
export function isSlaDraftPreviewAvailable(nodeEnv: string | undefined): boolean {
  return nodeEnv === "development" || nodeEnv === "test";
}

export function isSlaDraftGenerationAvailable(templateId: string): boolean {
  return templateId !== "service-level-agreement" || SLA_DRAFT_GENERATION_ENABLED;
}
