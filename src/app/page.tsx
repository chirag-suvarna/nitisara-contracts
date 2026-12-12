import type { Metadata } from "next";

import { AppShellLoader } from "@/components/product/app-shell-loader";
import { NitisaraLanding } from "@/components/seo/nitisara-landing";
import { projectSlugLabel } from "@/lib/config/slug";
import { planByKey } from "@/lib/contracts/plans";
import { loadShell } from "@/lib/auth/shell";
import { checkoutId } from "@/lib/billing/terms";

export function generateMetadata(): Metadata {
  const brand = projectSlugLabel(process.env.PROJECT_SLUG);
  return { title: { absolute: `${brand} — Service Level Agreement` } };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const auth = Array.isArray(query.auth) ? query.auth[0] : query.auth;
  const template = Array.isArray(query.template) ? query.template[0] : query.template;
  const openPlans = query.plans === "1";
  const shell = await loadShell(auth === "error");
  const initialTemplateId = !openPlans && typeof template === "string" && shell.catalog.some((item) => item.id === template)
    ? template
    : null;
  const checkout = checkoutId(query.subscription)
    ? { id: query.subscription, cancelled: query.subscription_cancel === "1", subscription: true }
    : checkoutId(query.checkout) ? { id: query.checkout, cancelled: query.checkout_cancel === "1" } : null;
  if (shell.viewer) {
    return <AppShellLoader key={shell.viewer.id} {...shell} checkout={checkout} initialTemplateId={initialTemplateId} openPlans={openPlans} />;
  }
  const free = planByKey(shell.plans, "free");
  const monthly = planByKey(shell.plans, "pro");
  const annual = planByKey(shell.plans, "yearly");
  const pricingAvailable = Boolean(free && monthly && annual);
  const monthlyAmount = monthly ? Number(monthly.price).toLocaleString("en-IN") : "—";
  const annualAmount = annual ? Number(annual.price).toLocaleString("en-IN") : "—";
  const annualMonthlyAmount = annual ? Math.round(Number(annual.price) / 12).toLocaleString("en-IN") : "—";
  const intent = openPlans ? "settings:plans" : initialTemplateId && shell.riskReviewAvailable ? `generator:${initialTemplateId}` : null;
  return (
    <NitisaraLanding
      brand={projectSlugLabel(process.env.PROJECT_SLUG)}
      purpose={initialTemplateId ? "draft" : "account"}
      intent={intent}
      authFailed={shell.authError}
      draftTemplateId={shell.riskReviewAvailable ? initialTemplateId ?? shell.catalog[0]?.id ?? null : null}
      pricingAvailable={pricingAvailable}
      riskReviewAvailable={shell.riskReviewAvailable}
      isProduction={process.env.NODE_ENV === "production"}
      monthlyAmount={monthlyAmount}
      annualAmount={annualAmount}
      annualMonthlyAmount={annualMonthlyAmount}
    />
  );
}
