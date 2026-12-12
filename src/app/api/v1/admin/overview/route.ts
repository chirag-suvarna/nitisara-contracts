import { openProductGet, productJson } from "@/lib/http/gated";
import { adminOrResponse } from "@/lib/http/product-auth";
import { loadOverview, storeConfigured } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) {
    return productJson({ error: "store_unavailable" }, 503, opened.headers);
  }
  const loaded = await loadOverview(new Date());
  if (!loaded.ok) return productJson({ error: "store_unavailable" }, 503, opened.headers);
  const { ok: _ok, ...data } = loaded;
  return productJson(data, 200, opened.headers);
}
