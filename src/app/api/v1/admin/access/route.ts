import { readStaffAccessUpdate } from "@/lib/contracts/staff-access";
import { adminOrResponse } from "@/lib/http/product-auth";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { loadStaffAccess, saveStaffAccess } from "@/lib/mongo/store";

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
  const loaded = await loadStaffAccess();
  if (!loaded.ok) return unavailable(opened.headers);
  return productJson({
    admins: loaded.access.admins,
    lawyers: loaded.access.lawyers,
    revision: loaded.access.revision,
    currentEmail: session.user.email,
  }, 200, opened.headers);
}

export async function PUT(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return productJson({ error: "forbidden" }, 403, opened.headers);
  }
  const update = readStaffAccessUpdate(opened.body);
  if (!update) return productJson({ error: "invalid_body" }, 400, opened.headers);
  const saved = await saveStaffAccess(update, session.user.email, session.user.id);
  if (!saved.ok) {
    if (saved.error === "store_unavailable") return unavailable(opened.headers);
    const status = saved.error === "forbidden" ? 403
      : saved.error === "invalid_document" ? 400 : 409;
    return productJson({ error: saved.error }, status, opened.headers);
  }
  return productJson({
    admins: saved.access.admins,
    lawyers: saved.access.lawyers,
    revision: saved.access.revision,
    currentEmail: session.user.email,
  }, 200, opened.headers);
}
