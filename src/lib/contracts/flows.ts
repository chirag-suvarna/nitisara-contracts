import { generationAccess, storageChoice } from "./access";
import { documentFromInput } from "./assemble";
import { capturePayment, fmtINR, quotePromo } from "./checkout";
import { isoDate } from "./dates";
import {
  LIMITS,
  invalidClauseAnswers,
  planFromDraft,
  readFileRequest,
  readPlanCommand,
  readProfileInput,
  readPromoCommand,
  readQuoteInput,
  readTemplateWrite,
  readTemplateContent,
  type FileFormat,
  type GenerateInput,
  type PlanDraft,
  type PromoWrite,
  type SavedFileVersion,
} from "./input";
import { buildPdf, fileBase, UnsupportedPdfTextError } from "./pdf";
import { BUILTIN_PLANS, planByKey } from "./plans";
import { BUILTIN_PROMOS, normalizePromoCode, promoByCode } from "./promos";
import { templateFromText } from "./parse-template";
import type { PublicContract } from "./records";
import {
  EMPTY_DRAFT_ERROR,
  canDecideReview,
  canRequestReview,
  markReviewed,
  reopenReview,
  requestReview,
  saveAdvisorDraft,
} from "./review";
import { documentForSavedContract } from "./saved-input";
import { readReviewDocument } from "./review-document";
import type { AccountState, DocumentModel, Plan, Promo, ReviewState, Section } from "./types";
import {
  DOB_ERROR,
  PROMO_CODE_EXISTS,
  validateDateOfBirth,
  validateProfileNames,
  validatePromoDraft,
  type PromoDraftErrors,
} from "./validate";
import { buildRtf } from "./word";

export type QuoteCatalog =
  | { plans: readonly Plan[]; promos: readonly Promo[]; stored: boolean }
  | "down";

export function quoteFromCatalog(body: unknown, today: string, catalog: QuoteCatalog) {
  const input = readQuoteInput(body);
  if (!input) return { status: 400 as const, body: { error: "invalid_body" as const } };
  if (catalog === "down") return { status: 503 as const, body: { error: "store_unavailable" as const } };
  const planKey = input.cycle === "annual" ? "yearly" : "pro";
  const plan = catalog.plans.find((item) => item.key === planKey);
  if (!plan || !Number.isSafeInteger(plan.price * 100) || plan.price <= 0) {
    return { status: 503 as const, body: { error: "store_unavailable" as const } };
  }
  const quoted = quotePromo(input.code, input.cycle, catalog.promos, today, catalog.plans);
  const promo = quoted.ok ? promoByCode(catalog.promos, input.code) : null;
  return {
    status: 200 as const,
    body: {
      ok: quoted.ok,
      reason: quoted.reason,
      stored: catalog.stored,
      cycle: input.cycle,
      planKey: quoted.amounts.planKey,
      amount: quoted.amounts.meta.amtNum,
      discount: quoted.amounts.disc,
      due: quoted.amounts.due,
      dueLabel: fmtINR(quoted.amounts.due),
      amountLabel: fmtINR(quoted.amounts.meta.amtNum),
      currencies: promo?.type === "percent" ? ["INR", "USD"] : ["INR"],
    },
  };
}

/** Validates the quote, then returns only the fail-closed payment result. */
export function checkoutRefusal(body: unknown) {
  const input = readQuoteInput(body);
  if (!input) return { status: 400 as const, body: { error: "invalid_body" as const } };
  return { status: 503 as const, body: capturePayment() };
}

export function profileDecision(body: unknown, today: Date) {
  const input = readProfileInput(body);
  if (!input) return { status: 400 as const, body: { error: "invalid_body" as const } };
  const names = validateProfileNames(input.first, input.last);
  if (!names.first || !names.last) {
    return {
      status: 400 as const,
      body: { error: "invalid_profile" as const, message: "Enter your first and last name." },
    };
  }
  const dob = validateDateOfBirth(input.dob, today);
  if (!dob.ok) {
    return { status: 400 as const, body: { error: "invalid_profile" as const, message: dob.error || DOB_ERROR } };
  }
  return {
    status: 200 as const,
    body: {
      ok: true as const,
      profile: {
        first: input.first.trim(),
        last: input.last.trim(),
        phone: input.phone.trim(),
        dob: dob.iso,
      },
    },
  };
}

export function generationGate(input: {
  profileComplete: boolean;
  acct: AccountState;
  plan: Plan | null;
  used: number;
  storage: ReturnType<typeof storageChoice>;
}): "profile_required" | "account_inactive" | "quota" | "storage_unavailable" | "ok" {
  if (!input.profileComplete) return "profile_required";
  const access = generationAccess({ acct: input.acct, plan: input.plan, used: input.used });
  if (access !== "ok") return access;
  if (input.storage === "storage_unavailable") return "storage_unavailable";
  return "ok";
}

export function generationStatus(
  code: Exclude<ReturnType<typeof generationGate>, "ok">,
): 403 | 409 | 503 {
  if (code === "account_inactive") return 403;
  if (code === "storage_unavailable") return 503;
  return 409;
}

type RenderedFile =
  | { ok: false; error: "pdf_unsupported_text" }
  | { ok: true; format: FileFormat; filename: string; bytes: Uint8Array; contentType: string };

export function renderFile(body: unknown): RenderedFile | { ok: false; error: "invalid_body" } {
  const request = readFileRequest(body);
  if (!request || invalidClauseAnswers(request.input.uploaded?.fields, request.input.custom)) {
    return { ok: false, error: "invalid_body" };
  }
  return renderDocumentFile(documentFromInput(request.input), request.format);
}

export function renderSavedFile(
  contract: PublicContract, format: FileFormat, version: SavedFileVersion,
  templates?: readonly import("./types").ContractTemplate[],
):
  RenderedFile | { ok: false; error: "not_found" } {
  const model = documentForSavedContract(contract, version, templates);
  if (!model) return { ok: false, error: "not_found" };
  return renderDocumentFile(model, format);
}

function renderDocumentFile(model: DocumentModel, format: FileFormat): RenderedFile {
  const base = fileBase(model.title);
  if (format === "rtf") {
    return {
      ok: true,
      format: "rtf",
      filename: `${base}.rtf`,
      bytes: buildRtf(model),
      contentType: "application/rtf",
    };
  }
  try {
    return {
      ok: true,
      format: "pdf",
      filename: `${base}.pdf`,
      bytes: buildPdf(model),
      contentType: "application/pdf",
    };
  } catch (error) {
    if (error instanceof UnsupportedPdfTextError) return { ok: false, error: "pdf_unsupported_text" };
    throw error;
  }
}

export function planDeleteAllowed(key: string, builtinKeys: readonly string[] = BUILTIN_PLANS.map((plan) => plan.key)): boolean {
  return !builtinKeys.includes(key);
}

export function promoDeleteAllowed(code: string, builtinCodes: readonly string[] = BUILTIN_PROMOS.map((promo) => promo.code)): boolean {
  const normalized = normalizePromoCode(code);
  return !builtinCodes.some((item) => normalizePromoCode(item) === normalized);
}

export function planCommandDecision(body: unknown, builtinKeys?: readonly string[]):
  | { status: 400; body: { error: "invalid_body" } }
  | { status: 403; body: { error: "builtin_plan" } }
  | { status: 200; command: { action: "delete"; key: string } | { action: "save"; plan: Plan } } {
  const command = readPlanCommand(body);
  if (!command) return { status: 400 as const, body: { error: "invalid_body" as const } };
  if (command.action === "delete") {
    if (!planDeleteAllowed(command.key, builtinKeys)) {
      return { status: 403 as const, body: { error: "builtin_plan" as const } };
    }
    return { status: 200 as const, command };
  }
  return { status: 200 as const, command: { action: "save" as const, plan: planFromDraft(command.draft) } };
}

export function promoCommandDecision(
  body: unknown,
  catalog: readonly Promo[],
  builtinCodes?: readonly string[],
):
  | { status: 400; body: { error: "invalid_body" } | { error: "invalid_promo"; errors: PromoDraftErrors } }
  | { status: 403; body: { error: "builtin_promo" } }
  | { status: 409; body: { error: "duplicate" } }
  | {
      status: 200;
      command:
        | { action: "delete"; code: string }
        | { action: "save"; promo: Promo };
    } {
  const command = readPromoCommand(body);
  if (!command) return { status: 400 as const, body: { error: "invalid_body" as const } };
  if (command.action === "delete") {
    if (!promoDeleteAllowed(command.code, builtinCodes)) {
      return { status: 403 as const, body: { error: "builtin_promo" as const } };
    }
    const code = normalizePromoCode(command.code);
    if (!code) return { status: 400 as const, body: { error: "invalid_body" as const } };
    return { status: 200 as const, command: { action: "delete" as const, code } };
  }
  return promoSaveDecision(command.write, catalog);
}

export function promoSaveDecision(write: PromoWrite, catalog: readonly Promo[]) {
  const current = promoByCode(catalog, write.code);
  const validated = validatePromoDraft({
    code: write.code,
    type: write.type,
    value: write.value,
    desc: write.desc,
    startsAt: write.startsAt,
    expiresAt: write.expiresAt,
    scope: write.scope,
    scopePlans: write.scopePlans,
    maxUses: write.maxUses,
    editing: current ? { code: current.code, uses: current.uses, active: current.active } : null,
    existingCodes: catalog.map((promo) => promo.code),
  });
  if (!validated.ok) {
    if (validated.errors.code === PROMO_CODE_EXISTS) {
      return { status: 409 as const, body: { error: "duplicate" as const } };
    }
    return { status: 400 as const, body: { error: "invalid_promo" as const, errors: validated.errors } };
  }
  const active = write.active === null ? validated.promo.active : write.active;
  return {
    status: 200 as const,
    command: {
      action: "save" as const,
      promo: { ...validated.promo, active, uses: current ? current.uses : 0 },
    },
  };
}

export function templateDecision(body: unknown) {
  const write = readTemplateWrite(body);
  if (!write) return { status: 400 as const, body: { error: "invalid_body" as const } };
  const parsed = templateFromText(write.name, write.text);
  if (!parsed || parsed.clauses.length < 1) {
    return { status: 400 as const, body: { error: "invalid_template" as const } };
  }
  if (parsed.intro.length > LIMITS.notes) {
    return { status: 400 as const, body: { error: "invalid_template" as const } };
  }
  const clauses = parsed.clauses.slice(0, LIMITS.sections);
  if (clauses.length < 1) return { status: 400 as const, body: { error: "invalid_template" as const } };
  for (const clause of clauses) {
    if (clause.length > LIMITS.notes) {
      return { status: 400 as const, body: { error: "invalid_template" as const } };
    }
  }
  const template = readTemplateContent({ name: write.name, intro: parsed.intro, clauses }, write);
  if (!template) return { status: 400 as const, body: { error: "invalid_template_fields" as const } };
  return {
    status: 200 as const,
    template,
  };
}

export function applyReview(input: {
  action: "request" | "save" | "mark" | "reopen";
  isOwner: boolean;
  isAdmin: boolean;
  paid: boolean;
  state: ReviewState;
  sections: Section[] | null;
  note: string;
  nowIso: string;
  fallback: readonly Section[];
  document?: string;
  sender?: ReviewState["sender"];
}):
  | { ok: false; status: 400 | 403 | 409; error: "invalid_review" | "forbidden" | "advisor_locked" | "review_state"; message?: string }
  | { ok: true; state: ReviewState } {
  if (input.action === "request") {
    const access = canRequestReview(input.isOwner, input.paid);
    if (access === "forbidden") return { ok: false, status: 403, error: "forbidden" };
    if (access === "advisor_locked") return { ok: false, status: 403, error: "advisor_locked" };
    const next = requestReview(input.state, input.nowIso, input.fallback);
    if (!next) return { ok: false, status: 409, error: "review_state" };
    return { ok: true, state: { ...next, ...(input.sender ? { sender: input.sender } : {}) } };
  }
  if (canDecideReview(input.isAdmin) !== "ok") return { ok: false, status: 403, error: "forbidden" };
  if (!input.state.requestedAt || input.state.status === "none" || (input.action === "reopen" && input.state.status !== "reviewed")) {
    return { ok: false, status: 409, error: "review_state" };
  }
  if (input.action === "save" || input.action === "mark") {
    const document = input.document !== undefined ? readReviewDocument(input.document) : null;
    if (input.document !== undefined && !document) return { ok: false, status: 400, error: "invalid_review" };
    const draft = { ...input.state, draftDocument: document?.json ?? (input.sections ? undefined : input.state.draftDocument) };
    const saved = saveAdvisorDraft(draft, document?.sections ?? input.sections ?? draft.draft, input.note);
    if (!saved.ok) return { ok: false, status: 400, error: "invalid_review", message: saved.error || EMPTY_DRAFT_ERROR };
    if (input.action === "save") return { ok: true, state: saved.state };
    const marked = markReviewed(saved.state, input.nowIso);
    if (!marked) return { ok: false, status: 400, error: "invalid_review", message: EMPTY_DRAFT_ERROR };
    const publishedTitle = input.sections
      ? undefined
      : document?.title ?? readReviewDocument(marked.publishedDocument)?.title ?? input.state.publishedTitle;
    return { ok: true, state: { ...marked, publishedTitle } };
  }
  return { ok: true, state: reopenReview(input.state) };
}

export function builtinCatalog(): { plans: readonly Plan[]; promos: readonly Promo[]; stored: false } {
  return { plans: BUILTIN_PLANS, promos: BUILTIN_PROMOS, stored: false };
}

export function serverToday(now = new Date()): string {
  return isoDate(now);
}

export type SavedPlan = Plan;
export type SavedPromo = Promo;

export function draftPlan(draft: PlanDraft): Plan {
  return planFromDraft(draft);
}

export function fileModel(input: GenerateInput) {
  return documentFromInput(input);
}
