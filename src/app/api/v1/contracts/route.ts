import { deleteContractObject, putContractPdf } from "@/lib/cloudflare/objects";
import { getR2, getR2Bucket } from "@/lib/cloudflare/r2";
import { safeId, storageChoice } from "@/lib/contracts/access";
import { documentFromInput } from "@/lib/contracts/assemble";
import { templateById } from "@/lib/contracts/catalog";
import { sections } from "@/lib/contracts/document";
import { generationGate, generationStatus } from "@/lib/contracts/flows";
import { isSlaDraftGenerationAvailable } from "@/lib/contracts/sla-intake/availability";
import { invalidClauseAnswers, LIMITS, readGenerateInput } from "@/lib/contracts/input";
import { buildPdf, UnsupportedPdfTextError } from "@/lib/contracts/pdf";
import { planByKey } from "@/lib/contracts/plans";
import { blankReview } from "@/lib/contracts/review";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { insertContract, listContracts, loadBillingCatalog, readTemplate, readViewer, storeConfigured } from "@/lib/mongo/store";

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
  const listed = await listContracts({ userId: session.user.id });
  if (!listed.ok) return unavailable(opened.headers);
  return productJson(
    { contracts: listed.contracts, truncated: listed.truncated },
    200,
    opened.headers,
  );
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const input = readGenerateInput(opened.body);
  if (!input || !input.pa.trim() || !input.pb.trim() || (input.templateId === "custom" && !input.title.trim()) || input.reviewed?.length) {
    return productJson({ error: "invalid_body" }, 400, opened.headers);
  }
  if (!isSlaDraftGenerationAvailable(input.templateId)) {
    return productJson({ error: "sla_draft_unavailable" }, 503, opened.headers);
  }
  if (!storeConfigured()) return unavailable(opened.headers);
  const viewer = await readViewer(session.user, new Date());
  if (!viewer.ok) return unavailable(opened.headers);
  const catalog = await loadBillingCatalog();
  if (!catalog.ok) return unavailable(opened.headers);
  const choice = storageChoice(getR2Bucket() !== null, getR2() !== null);
  const gate = generationGate({
    profileComplete: viewer.viewer.profileComplete,
    acct: viewer.viewer.acct,
    plan: planByKey(catalog.plans, viewer.viewer.plan),
    used: viewer.viewer.contracts,
    storage: choice,
  });
  if (gate !== "ok") {
    return productJson({ error: gate }, generationStatus(gate), opened.headers);
  }
  if (input.uploaded || templateById(input.templateId, catalog.catalog).id !== input.templateId) {
    if (!safeId(input.templateId)) return productJson({ error: "invalid_body" }, 400, opened.headers);
    const stored = await readTemplate(session.user.id, input.templateId);
    if (!stored.ok) return unavailable(opened.headers);
    if (!stored.template) return productJson({ error: "not_found" }, 404, opened.headers);
    input.uploaded = stored.template;
  }
  if (invalidClauseAnswers(input.uploaded?.fields, input.custom)) {
    return productJson({ error: "invalid_template_answers" }, 400, opened.headers);
  }
  const model = documentFromInput(input, catalog.catalog);
  const rendered = sections(model);
  if (rendered.some((section) => section.p.length > LIMITS.notes)) {
    return productJson({ error: "invalid_document" }, 400, opened.headers);
  }
  const id = crypto.randomUUID();
  let fileKey: string | null = null;
  if (choice === "put") {
    try {
      const stored = await putContractPdf(session.user.id, id, buildPdf(model));
      if (!stored.ok) return productJson({ error: "storage_unavailable" }, 503, opened.headers);
      fileKey = stored.key;
    } catch (error) {
      if (!(error instanceof UnsupportedPdfTextError)) throw error;
    }
  }
  const saved = await insertContract(
    session.user.id,
    {
      id,
      title: model.title,
      templateId: model.tpl.id,
      templateName: model.tpl.name,
      pa: input.pa,
      pb: input.pb,
      date: input.date,
      term: input.term,
      amount: input.amount,
      city: input.city,
      extra: input.extra,
      notes: input.notes,
      opts: input.opts,
      custom: input.custom,
      sections: rendered,
      review: blankReview(),
      fileKey,
    },
    catalog.plans,
  );
  if (!saved.ok) {
    // A connection or commit error can leave the transaction outcome unknown.
    if (saved.error === "store_unavailable") return unavailable(opened.headers);
    if (fileKey) await deleteContractObject(fileKey);
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return productJson({ error: saved.error }, generationStatus(saved.error), opened.headers);
  }
  return productJson({ contract: saved.contract }, 200, opened.headers);
}
