import { evaluateSlaRiskSubmission, readSlaRiskSubmission } from "@/lib/contracts/sla-intake/submission";
import { isSlaDraftPreviewAvailable, isSlaDraftGenerationAvailable, isSlaRiskReviewAvailable } from "@/lib/contracts/sla-intake/availability";
import { readSlaDraftInput } from "@/lib/contracts/sla-intake/draft-input";
import { renderSlaDraft } from "@/lib/contracts/sla-intake/render";
import { slaDraftPreviewModel } from "@/lib/contracts/sla-intake/preview-model";
import { buildSlaIntakeReviewSections } from "@/lib/contracts/sla-intake/review-sections";
import { UnsupportedPdfTextError } from "@/lib/contracts/pdf";
import { PdfCapacityError, PdfRenderAbortedError, PdfWorkerUnavailableError, pdfWorkerPool } from "@/lib/contracts/pdf-worker";
import { openProduct, productJson } from "@/lib/http/gated";
import { loadActiveProductRelease } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function intakeFailed(error: unknown, headers: Headers) {
  if (
    error instanceof PdfCapacityError || error instanceof PdfRenderAbortedError || error instanceof PdfWorkerUnavailableError
  ) {
    const retryHeaders = new Headers(headers);
    retryHeaders.set("Retry-After", "1");
    return productJson({ error: "sla_review_unavailable" }, 503, retryHeaders);
  }
  if (error instanceof UnsupportedPdfTextError || (error instanceof Error && error.name === "UnsupportedPdfTextError")) {
    return productJson({ error: "unsupported_pdf_text" }, 422, headers);
  }
  console.error("sla_intake_failed", error instanceof Error ? error.name : "Error");
  return productJson({ error: "sla_review_unavailable" }, 503, headers);
}

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const loaded = await loadActiveProductRelease();
  if (!loaded.ok || !isSlaRiskReviewAvailable(process.env.NODE_ENV, loaded.release)) {
    return productJson({ error: "sla_review_unavailable" }, 503, opened.headers);
  }
  let result: ReturnType<typeof evaluateSlaRiskSubmission>;
  try {
    result = evaluateSlaRiskSubmission(opened.body, loaded.release.slaRulePack);
  } catch (error) {
    return intakeFailed(error, opened.headers);
  }
  if (!result) {
    const reason = readSlaRiskSubmission(opened.body, loaded.release.slaRulePack);
    return productJson({ error: !reason.ok && reason.error ? reason.error : "invalid_body" }, 400, opened.headers);
  }
  if (result.reviewRequired) return productJson(result, 200, opened.headers);
  if (!isSlaDraftPreviewAvailable(process.env.NODE_ENV) && !isSlaDraftGenerationAvailable("service-level-agreement")) {
    return productJson({ error: "sla_draft_unavailable" }, 503, opened.headers);
  }
  const parsedDraft = readSlaDraftInput(opened.body, loaded.release.slaRulePack);
  if (!parsedDraft.ok) return productJson({ error: "sla_draft_incomplete", issues: parsedDraft.issues }, 422, opened.headers);
  const draft = renderSlaDraft(parsedDraft.input);
  if (!draft.ok) return productJson({ error: "sla_draft_incomplete", issues: draft.issues }, 422, opened.headers);
  const sections = [
    ...draft.sections,
    ...buildSlaIntakeReviewSections(parsedDraft.input, opened.body, [...result.freeThree, ...result.otherRisks], loaded.release.slaRulePack),
  ];
  let pdf: Uint8Array;
  try {
    pdf = await pdfWorkerPool.render(slaDraftPreviewModel(sections), request.signal);
  } catch (error) {
    return intakeFailed(error, opened.headers);
  }
  return productJson({ ...result, draftSections: sections, draftPdfBase64: Buffer.from(pdf).toString("base64") }, 200, opened.headers);
}
