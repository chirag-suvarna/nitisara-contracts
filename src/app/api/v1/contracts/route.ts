import { deleteContractObject, putContractPdf } from "@/lib/cloudflare/objects";
import { getR2, getR2Bucket } from "@/lib/cloudflare/r2";
import { contractObjectKey, safeId, storageChoice } from "@/lib/contracts/access";
import { documentFromInput } from "@/lib/contracts/assemble";
import { templateById } from "@/lib/contracts/catalog";
import { sections } from "@/lib/contracts/document";
import { generationGate, generationStatus } from "@/lib/contracts/flows";
import { isSlaDraftGenerationAvailable } from "@/lib/contracts/sla-intake/availability";
import { invalidClauseAnswers, LIMITS, readGenerateInput } from "@/lib/contracts/input";
import { UnsupportedPdfTextError } from "@/lib/contracts/pdf";
import { PdfCapacityError, PdfRenderAbortedError, PdfWorkerUnavailableError, pdfWorkerPool } from "@/lib/contracts/pdf-worker";
import { contractIdempotencyHash, contractRequestDigest, type ContractOperationState } from "@/lib/mongo/contract-operations";
import { planByKey } from "@/lib/contracts/plans";
import { blankReview } from "@/lib/contracts/review";
import { openProduct, openProductGet, productJson } from "@/lib/http/gated";
import { sessionOrResponse } from "@/lib/http/product-auth";
import { ownerContractsScope, readPageRequest } from "@/lib/mongo/pagination";
import {
  claimContractOperationForUser,
  insertContract,
  listContracts,
  loadBillingCatalog,
  readContract,
  readContractOperationForUser,
  readTemplate,
  readViewer,
  releaseContractOperationForUser,
  storeConfigured,
  transitionContractOperationForUser,
} from "@/lib/mongo/store";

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
  const contractId = new URL(request.url).searchParams.get("contractId");
  if (contractId !== null) {
    if (!safeId(contractId)) return productJson({ error: "not_found" }, 404, opened.headers);
    if (!storeConfigured()) return unavailable(opened.headers);
    const stored = await readContract(contractId, { userId: session.user.id });
    if (!stored.ok) {
      if (stored.error === "store_unavailable") return unavailable(opened.headers);
      return productJson({ error: "not_found" }, 404, opened.headers);
    }
    return productJson({ contract: stored.contract }, 200, opened.headers);
  }
  const page = readPageRequest(new URL(request.url).searchParams, ownerContractsScope(session.user.id));
  if (!page.ok) return productJson({ error: page.error }, 400, opened.headers);
  if (!storeConfigured()) return unavailable(opened.headers);
  const listed = await listContracts({ userId: session.user.id }, page.page);
  if (!listed.ok) return unavailable(opened.headers);
  return productJson(
    { items: listed.contracts, contracts: listed.contracts, truncated: listed.truncated, pageInfo: listed.pageInfo },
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

  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  const keyHash = contractIdempotencyHash(session.user.id, idempotencyKey);
  if (!keyHash) return productJson({ error: "invalid_idempotency_key" }, 400, opened.headers);
  const requestDigest = contractRequestDigest(input);
  const now = new Date();
  const previous = await readContractOperationForUser(session.user.id, keyHash);
  if (previous && "ok" in previous) return unavailable(opened.headers);
  if (previous) {
    if (previous.requestDigest !== requestDigest) {
      return productJson({ error: "idempotency_conflict" }, 409, opened.headers);
    }
    if (previous.state === "COMMITTED") {
      const stored = await readContract(previous._id, { userId: session.user.id });
      if (!stored.ok) return unavailable(opened.headers);
      return productJson({ contract: stored.contract }, 200, opened.headers);
    }
    if (previous.state === "RECONCILIATION_REQUIRED") {
      return productJson({ error: "operation_reconciliation_required" }, 503, opened.headers);
    }
    if (previous.leaseUntil && previous.leaseUntil > now) {
      return operationInProgress(opened.headers, previous.leaseUntil, now);
    }
    if (previous.nextAttemptAt && previous.nextAttemptAt > now) {
      return operationInProgress(opened.headers, previous.nextAttemptAt, now);
    }
  }

  const viewer = await readViewer(session.user, new Date());
  if (!viewer.ok) return unavailable(opened.headers);
  const catalog = await loadBillingCatalog();
  if (!catalog.ok) return unavailable(opened.headers);
  const choice = storageChoice(getR2Bucket() !== null, getR2() !== null);
  const gateStorage = previous?.fileKey || previous?.state === "DB_COMMIT_PENDING" ? "memory" : choice;
  const gate = generationGate({
    profileComplete: viewer.viewer.profileComplete,
    acct: viewer.viewer.acct,
    plan: planByKey(catalog.plans, viewer.viewer.plan),
    used: viewer.viewer.contracts,
    storage: gateStorage,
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

  const claim = await claimContractOperationForUser(session.user.id, keyHash, requestDigest, new Date());
  if ("ok" in claim) return unavailable(opened.headers);
  if (claim.kind === "conflict") return productJson({ error: "idempotency_conflict" }, 409, opened.headers);
  if (claim.kind === "reconciliation_required") {
    return productJson({ error: "operation_reconciliation_required" }, 503, opened.headers);
  }
  if (claim.kind === "in_progress" || claim.kind === "retry_later") {
    return operationInProgress(opened.headers, claim.retryAt, new Date());
  }
  if (claim.kind === "failed") return productJson({ error: claim.error }, 503, opened.headers);
  if (claim.kind === "committed") {
    const stored = await readContract(claim.operation._id, { userId: session.user.id });
    if (!stored.ok) return unavailable(opened.headers);
    return productJson({ contract: stored.contract }, 200, opened.headers);
  }

  const id = claim.operation._id;
  const leaseId = claim.leaseId;
  let operationState: ContractOperationState = claim.operation.state;
  let fileKey: string | null = claim.operation.fileKey ?? null;
  const move = async (to: ContractOperationState, options: { fileKey?: string; clearFileKey?: boolean; error?: string } = {}) => {
    const result = await transitionContractOperationForUser({
      id, userId: session.user.id, leaseId, from: operationState, to, now: new Date(),
      ...options,
    });
    if (!result.ok || !result.updated) return false;
    operationState = to;
    if (options.fileKey !== undefined) fileKey = options.fileKey;
    if (options.clearFileKey) fileKey = null;
    return true;
  };
  const release = async (error: string) => {
    const result = await releaseContractOperationForUser({
      id, userId: session.user.id, leaseId, state: operationState, error, now: new Date(),
    });
    return result.ok && result.updated;
  };

  const needsPdfUpload = operationState === "PDF_GENERATING"
    || operationState === "PDF_READY"
    || operationState === "OBJECT_UPLOAD_PENDING"
    || (operationState === "CREATED" && choice === "put");

  if (operationState === "CREATED" && needsPdfUpload && !await move("PDF_GENERATING")) {
    return unavailable(opened.headers);
  }
  if (operationState === "CREATED" && !needsPdfUpload && !await move("DB_COMMIT_PENDING")) {
    return unavailable(opened.headers);
  }

  if (needsPdfUpload && operationState !== "OBJECT_UPLOADED" && operationState !== "DB_COMMIT_PENDING") {
    if (!fileKey) {
      const plannedKey = contractObjectKey(session.user.id, id);
      if (!plannedKey) {
        await release("storage_unavailable");
        return productJson({ error: "storage_unavailable" }, 503, opened.headers);
      }
      fileKey = plannedKey;
    }
    let bytes: Uint8Array | null = null;
    try {
      bytes = await pdfWorkerPool.render(model, request.signal);
    } catch (error) {
      if (error instanceof UnsupportedPdfTextError) {
        bytes = null;
      } else if (error instanceof PdfRenderAbortedError || error instanceof PdfCapacityError) {
        if (!await release("pdf_busy")) return unavailable(opened.headers);
        return retryablePdfFailure("pdf_busy", opened.headers);
      } else if (error instanceof PdfWorkerUnavailableError) {
        if (!await release("pdf_unavailable")) return unavailable(opened.headers);
        return retryablePdfFailure("pdf_unavailable", opened.headers);
      } else {
        await release("pdf_unavailable");
        throw error;
      }
    }

    if (bytes === null) {
      if (operationState === "OBJECT_UPLOAD_PENDING") {
        await move("RECONCILIATION_REQUIRED");
        return productJson({ error: "operation_reconciliation_required" }, 503, opened.headers);
      }
      if (operationState === "PDF_GENERATING" && !await move("PDF_READY")) return unavailable(opened.headers);
      if (operationState === "PDF_READY" && !await move("DB_COMMIT_PENDING")) return unavailable(opened.headers);
      fileKey = null;
    } else {
      if (operationState === "PDF_GENERATING" && !await move("PDF_READY")) return unavailable(opened.headers);
      if (operationState === "PDF_READY" && !await move("OBJECT_UPLOAD_PENDING", { fileKey: fileKey ?? undefined })) return unavailable(opened.headers);
      if (operationState === "OBJECT_UPLOAD_PENDING") {
        const stored = await putContractPdf(session.user.id, id, bytes);
        if (!stored.ok) {
          if (!await release("storage_unavailable")) return unavailable(opened.headers);
          return retryableStorageFailure(opened.headers);
        }
        if (stored.key !== fileKey) {
          await move("RECONCILIATION_REQUIRED");
          return productJson({ error: "operation_reconciliation_required" }, 503, opened.headers);
        }
        if (!await move("OBJECT_UPLOADED", { fileKey: stored.key })) return unavailable(opened.headers);
      }
    }
  }

  if (operationState === "OBJECT_UPLOADED" && !await move("DB_COMMIT_PENDING")) return unavailable(opened.headers);
  if (operationState !== "DB_COMMIT_PENDING") return unavailable(opened.headers);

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
    { id, leaseId },
  );
  if (!saved.ok) {
    // A connection or commit error can leave the transaction outcome unknown. The operation
    // and contract commit together; a visible owner-scoped contract proves success.
    if (saved.error === "store_unavailable") {
      const persisted = await readContract(id, { userId: session.user.id });
      if (persisted.ok) return productJson({ contract: persisted.contract }, 200, opened.headers);
      return unavailable(opened.headers);
    }
    if (fileKey) {
      const deleted = await deleteContractObject(fileKey);
      if (!deleted) {
        await move("RECONCILIATION_REQUIRED", { error: "cleanup_unconfirmed" });
        return productJson({ error: "operation_reconciliation_required" }, 503, opened.headers);
      }
    }
    if (!await move("FAILED", { ...(fileKey ? { clearFileKey: true } : {}) })) return unavailable(opened.headers);
    if (saved.error === "invalid_document") {
      return productJson({ error: "invalid_document" }, 400, opened.headers);
    }
    return productJson({ error: saved.error }, generationStatus(saved.error), opened.headers);
  }
  return productJson({ contract: saved.contract }, 200, opened.headers);
}

function retryablePdfFailure(error: "pdf_busy" | "pdf_unavailable", base: Headers) {
  const headers = new Headers(base);
  headers.set("Retry-After", "1");
  return productJson({ error }, 503, headers);
}

function retryableStorageFailure(base: Headers) {
  const headers = new Headers(base);
  headers.set("Retry-After", "2");
  return productJson({ error: "storage_unavailable" }, 503, headers);
}

function operationInProgress(base: Headers, retryAt: Date | null, now: Date) {
  const headers = new Headers(base);
  const seconds = retryAt ? Math.max(1, Math.ceil((retryAt.getTime() - now.getTime()) / 1000)) : 5;
  headers.set("Retry-After", String(Math.min(seconds, 300)));
  return productJson({ error: "operation_in_progress" }, 409, headers);
}
