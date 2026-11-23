import { profileDecision } from "@/lib/contracts/flows";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { readViewer, saveProfile, storeConfigured } from "@/lib/mongo/store";
import { processDeletion, queueDeletion } from "@/lib/mongo/account-deletion";
import { supabaseAdminProps } from "@/lib/config/server-props";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unavailable(headers: Headers) {
  return productJson({ error: "store_unavailable" }, 503, headers);
}

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) return unavailable(opened.headers);
  const loaded = await readViewer(session.user, new Date());
  if (!loaded.ok) return unavailable(opened.headers);
  return productJson({ viewer: loaded.viewer, found: loaded.found }, 200, opened.headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const decision = profileDecision(opened.body, new Date());
  if (decision.status !== 200) {
    return productJson(decision.body, decision.status, opened.headers);
  }
  if (!storeConfigured()) return unavailable(opened.headers);
  const saved = await saveProfile(session.user, decision.body.profile, new Date());
  if (!saved.ok) {
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return unavailable(opened.headers);
  }
  return productJson({ viewer: saved.viewer }, 200, opened.headers);
}

export async function DELETE(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (request.headers.get("origin") !== new URL(request.url).origin) return productJson({ error: "forbidden" }, 403, opened.headers);
  const body = opened.body;
  if (!body || typeof body !== "object" || !("confirmation" in body) || body.confirmation !== "DELETE") {
    return productJson({ error: "invalid_body" }, 400, opened.headers);
  }
  if (!session.user.recentLogin) return productJson({ error: "recent_login_required" }, 403, opened.headers);
  if (!supabaseAdminProps(process.env) || !storeConfigured()) return unavailable(opened.headers);
  const queued = await queueDeletion(session.user.id);
  if (!queued.ok) return productJson({ error: queued.error }, queued.error === "open_billing" ? 409 : 503, opened.headers);
  const result = await processDeletion(session.user.id);
  const completed = result.ok && result.completed;
  return productJson({ completed }, completed ? 200 : 202, opened.headers);
}
