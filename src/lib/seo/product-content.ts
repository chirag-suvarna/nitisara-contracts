import "server-only";

import { cache } from "react";

import { isSlaRiskReviewAvailable } from "@/lib/contracts/sla-intake/availability";
import { loadBillingCatalog } from "@/lib/mongo/store";

export const loadPublicProductContent = cache(async () => {
  const result = await loadBillingCatalog();
  if (!result.ok) return { ok: false as const, catalog: [], plans: [], riskReviewAvailable: false };
  return {
    ok: true as const,
    release: result.release,
    catalog: result.catalog,
    plans: result.plans,
    riskReviewAvailable: isSlaRiskReviewAvailable(process.env.NODE_ENV, result.release),
  };
});
