import { safeId } from "@/lib/contracts/access";
import { supabaseAdminProps } from "@/lib/config/server-props";
import { readAccountPatch, readAdminPlanPatch, readAdminUserDeletion } from "@/lib/contracts/input";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { adminOrResponse } from "@/lib/http/product-auth";
import { adminUsersScope, readPageRequest } from "@/lib/mongo/pagination";
import { processDeletion, queueDeletion } from "@/lib/mongo/account-deletion";
import { listAdminUsers, setAccount, setAccountPlan, storeConfigured } from "@/lib/mongo/store";
import { markOverviewViewer } from "@/lib/contracts/overview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const page = readPageRequest(new URL(request.url).searchParams, adminUsersScope);
  if (!page.ok) return productJson({ error: page.error }, 400, opened.headers);
  if (!storeConfigured()) return productJson({ error: "store_unavailable" }, 503, opened.headers);
  const listed = await listAdminUsers(page.page, new Date());
  if (!listed.ok) return productJson({ error: listed.error }, 503, opened.headers);
  const users = markOverviewViewer(listed.users, session.user.id);
  return productJson({ items: users, users, pageInfo: listed.pageInfo }, 200, opened.headers);
}

export async function PATCH(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (request.headers.get("origin") !== new URL(request.url).origin) return productJson({ error: "forbidden" }, 403, opened.headers);
  const planPatch = readAdminPlanPatch(opened.body);
  const patch = planPatch ? null : readAccountPatch(opened.body);
  if (!planPatch && !patch) return productJson({ error: "invalid_body" }, 400, opened.headers);
  const userId = (planPatch ?? patch)?.userId ?? "";
  if (!safeId(userId)) return productJson({ error: "not_found" }, 404, opened.headers);
  if (!storeConfigured()) {
    return productJson({ error: "store_unavailable" }, 503, opened.headers);
  }
  if (planPatch) {
    const saved = await setAccountPlan(userId, planPatch.plan, session.user.id, new Date());
    if (!saved.ok) return productJson({ error: saved.error },
      saved.error === "open_billing" ? 409 : saved.error === "not_found" ? 404 : saved.error === "invalid_document" ? 400 : 503,
      opened.headers);
    return productJson({ ok: true, userId, plan: saved.plan }, 200, opened.headers);
  }
  if (!patch) return productJson({ error: "invalid_body" }, 400, opened.headers);
  const saved = await setAccount(patch.userId, patch.acct);
  if (!saved.ok) {
    if (saved.error === "store_unavailable") {
      return productJson({ error: "store_unavailable" }, 503, opened.headers);
    }
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return productJson({ error: "not_found" }, 404, opened.headers);
  }
  return productJson({ ok: true, userId: patch.userId, acct: patch.acct }, 200, opened.headers);
}

export async function DELETE(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await adminOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (request.headers.get("origin") !== new URL(request.url).origin) return productJson({ error: "forbidden" }, 403, opened.headers);
  const deletion = readAdminUserDeletion(opened.body);
  if (!deletion) return productJson({ error: "invalid_body" }, 400, opened.headers);
  if (deletion.userId === session.user.id) return productJson({ error: "forbidden" }, 403, opened.headers);
  if (!session.user.recentLogin) return productJson({ error: "recent_login_required" }, 403, opened.headers);
  if (!supabaseAdminProps(process.env) || !storeConfigured()) return productJson({ error: "store_unavailable" }, 503, opened.headers);
  const queued = await queueDeletion(deletion.userId, true);
  if (!queued.ok) return productJson({ error: queued.error }, queued.error === "open_billing" ? 409 : queued.error === "not_found" ? 404 : 503, opened.headers);
  const result = await processDeletion(deletion.userId);
  const completed = result.ok && result.completed;
  return productJson({ completed }, completed ? 200 : 202, opened.headers);
}
