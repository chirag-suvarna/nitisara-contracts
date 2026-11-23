import { safeId } from "@/lib/contracts/access";
import { templateDecision } from "@/lib/contracts/flows";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { deleteTemplate, listTemplates, saveTemplate, storeConfigured } from "@/lib/mongo/store";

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
  const listed = await listTemplates(session.user.id);
  if (!listed.ok) return unavailable(opened.headers);
  return productJson({ templates: listed.templates, truncated: listed.truncated }, 200, opened.headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const decision = templateDecision(opened.body);
  if (decision.status !== 200) {
    return productJson(decision.body, decision.status, opened.headers);
  }
  if (!storeConfigured()) return unavailable(opened.headers);
  const saved = await saveTemplate(session.user.id, decision.template, new Date());
  if (!saved.ok) {
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return unavailable(opened.headers);
  }
  return productJson({ template: saved.template }, 200, opened.headers);
}

export async function DELETE(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !safeId(id)) return productJson({ error: "invalid_body" }, 400, opened.headers);
  if (!storeConfigured()) return unavailable(opened.headers);
  const result = await deleteTemplate(session.user.id, id);
  if (!result.ok) return unavailable(opened.headers);
  if (!result.deleted) return productJson({ error: "not_found" }, 404, opened.headers);
  return productJson({ ok: true }, 200, opened.headers);
}
