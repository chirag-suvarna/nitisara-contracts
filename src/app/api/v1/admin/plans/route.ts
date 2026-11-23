import { planCommandDecision } from "@/lib/contracts/flows";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { adminOrResponse } from "@/lib/http/product-auth";
import { deletePlan, loadPlans, savePlan, storeConfigured } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unavailable(headers: Headers) {
  return productJson({ error: "store_unavailable" }, 503, headers);
}

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) return unavailable(opened.headers);
  const loaded = await loadPlans();
  if (!loaded.ok) return unavailable(opened.headers);
  return productJson({ plans: loaded.plans }, 200, opened.headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) {
    const preview = planCommandDecision(opened.body, []);
    if (!("command" in preview)) return productJson(preview.body, preview.status, opened.headers);
    return unavailable(opened.headers);
  }
  const current = await loadPlans();
  if (!current.ok) return unavailable(opened.headers);
  const decision = planCommandDecision(opened.body, current.plans.filter((plan) => plan.builtin).map((plan) => plan.key));
  if (!("command" in decision)) {
    return productJson(decision.body, decision.status, opened.headers);
  }
  const saved =
    decision.command.action === "delete"
      ? await deletePlan(decision.command.key)
      : await savePlan(decision.command.plan);
  if (!saved.ok) {
    if (saved.error === "store_unavailable") return unavailable(opened.headers);
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return productJson({ error: "not_found" }, 404, opened.headers);
  }
  return productJson({ plans: saved.plans }, 200, opened.headers);
}
