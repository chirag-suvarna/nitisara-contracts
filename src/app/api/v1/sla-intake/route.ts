import { evaluateSlaRiskSubmission } from "@/lib/contracts/sla-intake/submission";
import { isSlaDraftPreviewAvailable, isSlaDraftGenerationAvailable, isSlaRiskReviewAvailable } from "@/lib/contracts/sla-intake/availability";
import { readSlaDraftInput } from "@/lib/contracts/sla-intake/draft-input";
import { renderSlaDraft } from "@/lib/contracts/sla-intake/render";
import { buildSlaReviewPdf } from "@/lib/contracts/sla-intake/review-pdf";
import { UnsupportedPdfTextError } from "@/lib/contracts/pdf";
import { openProduct, productJson } from "@/lib/http/gated";
import { loadActiveProductRelease } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const loaded = await loadActiveProductRelease();
  if (!loaded.ok || !isSlaRiskReviewAvailable(process.env.NODE_ENV, loaded.release)) {
    return productJson({ error: "sla_review_unavailable" }, 503, opened.headers);
  }
  const result = evaluateSlaRiskSubmission(opened.body, loaded.release.slaRulePack);
  if (!result) return productJson({ error: "invalid_body" }, 400, opened.headers);
  if (result.reviewRequired) return productJson(result, 200, opened.headers);
  if (!isSlaDraftPreviewAvailable(process.env.NODE_ENV) && !isSlaDraftGenerationAvailable("service-level-agreement")) {
    return productJson({ error: "sla_draft_unavailable" }, 503, opened.headers);
  }
  const parsedDraft = readSlaDraftInput(opened.body, loaded.release.slaRulePack);
  if (!parsedDraft.ok) return productJson({ error: "sla_draft_incomplete", issues: parsedDraft.issues }, 422, opened.headers);
  const draft = renderSlaDraft(parsedDraft.input);
  if (!draft.ok) return productJson({ error: "sla_draft_incomplete", issues: draft.issues }, 422, opened.headers);
  let pdf: Uint8Array;
  try {
    pdf = buildSlaReviewPdf(draft.sections, result);
  } catch (error) {
    if (error instanceof UnsupportedPdfTextError) return productJson({ error: "unsupported_pdf_text" }, 422, opened.headers);
    throw error;
  }
  return productJson({ ...result, draftPdfBase64: Buffer.from(pdf).toString("base64") }, 200, opened.headers);
}
