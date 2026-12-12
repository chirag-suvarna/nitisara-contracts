import { safeId } from "@/lib/contracts/access";
import { applyReview } from "@/lib/contracts/flows";
import { readReviewInput } from "@/lib/contracts/input";
import { isPaidPlan, planByKey } from "@/lib/contracts/plans";
import type { ReviewState } from "@/lib/contracts/types";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { advisorOrResponse, sessionOrResponse } from "@/lib/http/product-auth";
import { advisorContractsScope, readPageRequest } from "@/lib/mongo/pagination";
import { listContracts, loadPlans, readContract, readViewer, saveContractReview, storeConfigured } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unavailable(headers: Headers) {
  return productJson({ error: "store_unavailable" }, 503, headers);
}

export async function GET(request: Request) {
  const opened = await openProductGet(request);
  if (!opened.ok) return opened.response;
  const admin = await advisorOrResponse(opened.headers);
  if (!admin.ok) return admin.response;
  const contractId = new URL(request.url).searchParams.get("contractId");
  if (contractId !== null) {
    if (!safeId(contractId)) return productJson({ error: "not_found" }, 404, opened.headers);
    const stored = await readContract(contractId, { admin: true });
    if (!stored.ok) {
      if (stored.error === "store_unavailable") return unavailable(opened.headers);
      return productJson({ error: "not_found" }, 404, opened.headers);
    }
    return productJson({ contract: stored.contract }, 200, opened.headers);
  }
  const page = readPageRequest(new URL(request.url).searchParams, advisorContractsScope);
  if (!page.ok) return productJson({ error: page.error }, 400, opened.headers);
  const listed = await listContracts({ admin: true }, page.page);
  if (!listed.ok) return unavailable(opened.headers);
  return productJson({ items: listed.contracts, contracts: listed.contracts, truncated: listed.truncated, pageInfo: listed.pageInfo,
    ...(listed.pendingCount === undefined ? {} : { pendingCount: listed.pendingCount }) }, 200, opened.headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const input = readReviewInput(opened.body);
  if (!input) return productJson({ error: "invalid_body" }, 400, opened.headers);
  if (!safeId(input.contractId)) {
    return productJson({ error: "not_found" }, 404, opened.headers);
  }
  const requesting = input.action === "request";
  const session = requesting ? await sessionOrResponse(opened.headers) : await advisorOrResponse(opened.headers);
  if (!session.ok) return session.response;
  if (!storeConfigured()) return unavailable(opened.headers);

  const scope = requesting ? { userId: session.user.id } : { admin: true as const };
  const stored = await readContract(input.contractId, scope);
  if (!stored.ok) {
    if (stored.error === "store_unavailable") return unavailable(opened.headers);
    return productJson({ error: "not_found" }, 404, opened.headers);
  }
  const contract = stored.contract;
  const revision = contract.reviewRevision ?? "";
  if (input.revision !== undefined && input.revision !== revision) {
    return productJson({ error: "review_conflict" }, 409, opened.headers);
  }

  let paid = false;
  let sender: ReviewState["sender"];
  if (requesting) {
    const [viewer, plans] = await Promise.all([readViewer(session.user, new Date()), loadPlans()]);
    if (!viewer.ok || !plans.ok) return unavailable(opened.headers);
    const { first, last, phone, acct, profileComplete, plan } = viewer.viewer;
    if (acct !== "active" || !profileComplete) return productJson({ error: "forbidden" }, 403, opened.headers);
    paid = isPaidPlan(planByKey(plans.plans, plan));
    sender = { first, last, phone, email: session.user.email };
  }
  const decided = applyReview({
    action: input.action,
    isOwner: requesting,
    isAdmin: !requesting,
    paid,
    state: contract.review,
    sections: input.sections,
    document: input.document,
    sender,
    note: input.note,
    nowIso: new Date().toISOString(),
    fallback: contract.sections,
  });
  if (!decided.ok) {
    const body = decided.message
      ? { error: decided.error, message: decided.message }
      : { error: decided.error };
    return productJson(body, decided.status, opened.headers);
  }
  const saved = await saveContractReview(input.contractId, scope, revision, decided.state);
  if (!saved.ok) {
    if (saved.error === "store_unavailable") return unavailable(opened.headers);
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return productJson({ error: saved.error }, 409, opened.headers);
  }
  return productJson({ contract: saved.contract }, 200, opened.headers);
}
