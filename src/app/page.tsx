import { AppShell } from "@/components/product/app-shell";
import { loadShell } from "@/lib/auth/shell";
import { checkoutId } from "@/lib/billing/terms";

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
  return <AppShell key={shell.viewer?.id ?? "guest"} {...shell} checkout={checkout} initialTemplateId={initialTemplateId} openPlans={openPlans} />;
}
