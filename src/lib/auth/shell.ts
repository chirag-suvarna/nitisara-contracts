import "server-only";

import { readSession } from "@/lib/auth/session";
import { supabasePublicProps } from "@/lib/config/public-props";
import { projectSlugLabel } from "@/lib/config/slug";
import { isSlaRiskReviewAvailable } from "@/lib/contracts/sla-intake/availability";
import { sessionViewer, type ServiceState, type ShellData } from "@/lib/contracts/records";
import { staffCanReview, staffIsAdmin } from "@/lib/contracts/staff-access";
import { loadBillingCatalog, loadStaffAccess, readViewer, storeConfigured } from "@/lib/mongo/store";

export async function loadShell(authError: boolean): Promise<ShellData> {
  const name = projectSlugLabel(process.env.PROJECT_SLUG);
  const content = await loadBillingCatalog();
  const plans = content.ok ? content.plans : [];
  const catalog = content.ok ? content.catalog : [];
  const storeReachable = content.ok && content.reachable !== false;
  const riskReviewAvailable = content.ok && isSlaRiskReviewAvailable(process.env.NODE_ENV, content.release);
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return { name, auth: "off", store: "off", viewer: null, isAdmin: false, isAdvisor: false, authError, plans, catalog, riskReviewAvailable };
  }
  const props = supabasePublicProps(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  const configured = storeConfigured();
  let auth: ServiceState = props ? "ready" : "unavailable";
  let store: ServiceState = configured ? (content.ok && storeReachable ? "ready" : "unavailable") : "off";
  let viewer = null;
  let isAdmin = false;
  let isAdvisor = false;
  if (props) {
    const session = await readSession();
    if (session === "unavailable") {
      auth = "unavailable";
    } else if (session) {
      const access = await loadStaffAccess();
      if (access.ok) {
        isAdmin = staffIsAdmin(session.email, access.access);
        isAdvisor = staffCanReview(session.email, access.access);
      }
      if (!configured) {
        viewer = sessionViewer(session);
        store = "off";
      } else {
        const loaded = await readViewer(session, new Date());
        if (loaded.ok) {
          viewer = loaded.viewer;
          store = content.ok && storeReachable ? "ready" : "unavailable";
        } else {
          viewer = sessionViewer(session);
          store = "unavailable";
        }
      }
    }
  }
  return { name, auth, store, viewer, isAdmin, isAdvisor, authError,
    plans: plans.map((plan) => ({ ...plan, features: plan.features.slice() })), catalog, riskReviewAvailable };
}
