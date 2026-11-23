import { promoCommandDecision } from "@/lib/contracts/flows";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { adminOrResponse } from "@/lib/http/product-auth";
import { deletePromo, loadPromos, savePromo, storeConfigured } from "@/lib/mongo/store";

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
  const loaded = await loadPromos();
  if (!loaded.ok) return unavailable(opened.headers);
  return productJson({ promos: loaded.promos }, 200, opened.headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) {
    const preview = promoCommandDecision(opened.body, [], []);
    if (!("command" in preview)) return productJson(preview.body, preview.status, opened.headers);
    return unavailable(opened.headers);
  }
  const loaded = await loadPromos();
  if (!loaded.ok) {
    const preview = promoCommandDecision(opened.body, [], []);
    if (!("command" in preview)) return productJson(preview.body, preview.status, opened.headers);
    return unavailable(opened.headers);
  }
  const decision = promoCommandDecision(opened.body, loaded.promos, loaded.promos.filter((promo) => promo.builtin).map((promo) => promo.code));
  if (!("command" in decision)) {
    return productJson(decision.body, decision.status, opened.headers);
  }
  const saved =
    decision.command.action === "delete"
      ? await deletePromo(decision.command.code)
      : await savePromo(decision.command.promo);
  if (!saved.ok) {
    if (saved.error === "store_unavailable") return unavailable(opened.headers);
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    if (saved.error === "promo_in_use" || saved.error === "promo_cap_conflict") {
      return productJson({ error: saved.error }, 409, opened.headers);
    }
    return productJson({ error: "not_found" }, 404, opened.headers);
  }
  return productJson({ promos: saved.promos }, 200, opened.headers);
}
