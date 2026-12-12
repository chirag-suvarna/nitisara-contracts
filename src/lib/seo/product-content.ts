import "server-only";

import { cache } from "react";

import { isSlaRiskReviewAvailable } from "@/lib/contracts/sla-intake/availability";
import type { ContractTemplate, Plan } from "@/lib/contracts/types";
import { loadPublicProductCatalog } from "@/lib/mongo/store";
import { cachedPublicProductContent } from "@/lib/upstash/app-cache";

type PublicProductContent =
  | { ok: true; source: "database_release" | "development_fixture" | "build_fixture"; catalog: ContractTemplate[]; plans: Plan[]; riskReviewAvailable: boolean }
  | { ok: false; source: "unavailable"; catalog: []; plans: []; riskReviewAvailable: false };

function isPublicProductContent(value: unknown): value is PublicProductContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  if (typeof row.ok !== "boolean" || typeof row.riskReviewAvailable !== "boolean"
    || !Array.isArray(row.catalog) || !Array.isArray(row.plans)) return false;
  if (!row.ok) return row.source === "unavailable" && row.catalog.length === 0 && row.plans.length === 0 && row.riskReviewAvailable === false;
  if (row.source !== "database_release" && row.source !== "development_fixture" && row.source !== "build_fixture") return false;
  return row.catalog.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const template = item as Record<string, unknown>;
    return typeof template.id === "string" && typeof template.name === "string"
      && typeof template.cat === "string" && typeof template.desc === "string"
      && Array.isArray(template.clauses) && template.clauses.every((clause) => typeof clause === "string");
  }) && row.plans.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const plan = item as Record<string, unknown>;
    return typeof plan.key === "string" && typeof plan.name === "string"
      && typeof plan.price === "number" && Array.isArray(plan.features);
  });
}

export const loadPublicProductContent = cache(async () => {
  return cachedPublicProductContent<PublicProductContent>(async () => {
    const result = await loadPublicProductCatalog();
    if (!result.ok) return { ok: false as const, source: "unavailable" as const, catalog: [], plans: [], riskReviewAvailable: false };
    return {
      ok: true as const,
      source: result.source,
      catalog: result.catalog,
      plans: result.plans,
      riskReviewAvailable: isSlaRiskReviewAvailable(process.env.NODE_ENV, result.release),
    };
  }, isPublicProductContent);
});
