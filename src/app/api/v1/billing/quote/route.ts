import { quoteFromCatalog, serverToday } from "@/lib/contracts/flows";
import { readQuoteInput } from "@/lib/contracts/input";
import { normalizePromoCode } from "@/lib/contracts/promos";
import { openProduct, productJson } from "@/lib/http/gated";
import { loadBillingQuotePromo } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const today = serverToday();
  const input = readQuoteInput(opened.body);
  if (!input) return productJson({ error: "invalid_body" }, 400, opened.headers);
  const catalog = await loadBillingQuotePromo(normalizePromoCode(input.code));
  const quoted = quoteFromCatalog(
    opened.body,
    today,
    catalog.ok ? { plans: catalog.plans, promos: catalog.promos, stored: catalog.stored } : "down",
  );
  return productJson(quoted.body, quoted.status, opened.headers);
}
