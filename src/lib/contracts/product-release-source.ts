import { BUILTIN_PLANS } from "./plans";
import { catalogTemplates } from "./catalog";
import { DEFAULT_SLA_RULE_PACK } from "./sla-intake/engine";
import { SLA_TEMPLATE } from "./sla-intake/template";
import { BUILTIN_PROMOS } from "./promos";
import { productReleaseDigest, type ProductRelease, type ProductReleasePayload } from "./product-release";

function releaseDocument(payload: ProductReleasePayload): ProductRelease {
  const sourceDigest = productReleaseDigest(payload);
  return { _id: `${payload.packVersion}-${sourceDigest.slice(0, 16)}`, sourceDigest, ...payload };
}

export function developmentProductRelease(): ProductRelease {
  return releaseDocument({
    packVersion: DEFAULT_SLA_RULE_PACK.pack_version,
    status: "draft",
    signedOffBy: null,
    sourceFiles: {},
    catalog: catalogTemplates(),
    plans: BUILTIN_PLANS.map((plan) => ({ ...plan, features: plan.features.slice() })),
    promos: BUILTIN_PROMOS.map((promo) => ({ ...promo, scopePlans: promo.scopePlans.slice() })),
    slaRulePack: DEFAULT_SLA_RULE_PACK,
    slaDraftTemplate: SLA_TEMPLATE,
  });
}

export function productReleaseFromManifest(
  manifest: string,
  sourceFiles: Readonly<Record<string, string>>,
): ProductRelease | null {
  const version = /^pack_version:\s*['"]?([0-9]+\.[0-9]+\.[0-9]+)['"]?\s*$/m.exec(manifest)?.[1];
  const rawSigner = /^signed_off_by:\s*(.*?)\s*$/m.exec(manifest)?.[1];
  if (!version || version !== DEFAULT_SLA_RULE_PACK.pack_version || !rawSigner) return null;
  const unquoted = rawSigner.replace(/^['"]|['"]$/g, "");
  // This repository has no trusted pack-signature verifier. A name in YAML is
  // approval metadata, not a cryptographic signature, so it cannot activate a release.
  if (unquoted && unquoted !== "null") return null;
  const payload: ProductReleasePayload = {
    packVersion: version,
    status: "draft",
    signedOffBy: null,
    sourceFiles,
    catalog: catalogTemplates(),
    plans: BUILTIN_PLANS.map((plan) => ({ ...plan, features: plan.features.slice() })),
    // These published offers are the initial canonical content; later edits are MongoDB overlays.
    promos: BUILTIN_PROMOS.map((promo) => ({ ...promo, scopePlans: promo.scopePlans.slice() })),
    slaRulePack: DEFAULT_SLA_RULE_PACK,
    slaDraftTemplate: SLA_TEMPLATE,
  };
  return releaseDocument(payload);
}
