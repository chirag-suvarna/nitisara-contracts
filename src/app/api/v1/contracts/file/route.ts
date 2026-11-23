import { readContractPdf } from "@/lib/cloudflare/objects";
import { renderSavedFile } from "@/lib/contracts/flows";
import { readSavedFileRequest } from "@/lib/contracts/input";
import { fileBase } from "@/lib/contracts/pdf";
import { openProduct, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { loadBillingCatalog, readContract } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const opened = await openProduct(request);
  if (!opened.ok) return opened.response;
  const session = await sessionOrResponse(opened.headers);
  if (!session.ok) return session.response;
  const saved = readSavedFileRequest(opened.body);
  if (!saved) return productJson({ error: "invalid_body" }, 400, opened.headers);
  const stored = await readContract(saved.contractId, { userId: session.user.id });
  if (!stored.ok) {
    return productJson({ error: stored.error }, stored.error === "not_found" ? 404 : 503, opened.headers);
  }
  if (saved.version === "original" && saved.format === "pdf" && stored.fileKey) {
    const file = await readContractPdf(session.user.id, saved.contractId, stored.fileKey);
    if (!file.ok) return productJson({ error: "storage_unavailable" }, 503, opened.headers);
    if (file.stream) {
      return attachment(file.stream, "application/pdf", `${fileBase(stored.contract.title)}.pdf`, opened.headers);
    }
  }
  const catalog = await loadBillingCatalog();
  if (!catalog.ok) return productJson({ error: "store_unavailable" }, 503, opened.headers);
  return renderedResponse(renderSavedFile(stored.contract, saved.format, saved.version, catalog.catalog), opened.headers);
}

function renderedResponse(
  rendered: ReturnType<typeof renderSavedFile>,
  headers: Headers,
) {
  if (!rendered.ok) {
    const status = rendered.error === "pdf_unsupported_text" ? 422 : rendered.error === "not_found" ? 404 : 400;
    return productJson({ error: rendered.error }, status, headers);
  }
  return attachment(Buffer.from(rendered.bytes), rendered.contentType, rendered.filename, headers);
}

function attachment(body: BodyInit, contentType: string, filename: string, base: Headers) {
  const headers = new Headers(base);
  headers.set("Content-Type", contentType);
  headers.set("Content-Disposition", `attachment; filename="${filename}"`);
  headers.set("Cache-Control", "private, no-store");
  return new Response(body, { headers });
}
