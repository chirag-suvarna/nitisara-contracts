import { AppShell } from "@/components/product/app-shell";
import { BUILTIN_PLANS } from "@/lib/contracts/plans";
import { viewer } from "../sample";

// This page belongs to the independent component-test app.
export default async function Page({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  return <AppShell name="contractgenerate" viewer={viewer} plans={[...BUILTIN_PLANS]} catalog={[]}
    riskReviewAvailable={true}
    auth="ready" store="ready" authError={false} checkout={null}
    isAdmin={role === "admin"} isAdvisor={role === "advisor" || role === "admin"} />;
}
