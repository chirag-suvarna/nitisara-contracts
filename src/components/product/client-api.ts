export type ApiFailure = { error?: string; message?: string; errors?: Record<string, string> };

export const SIGN_IN_INTENT = "cg-sign-in-intent";

export async function apiJson<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; data: ApiFailure }> {
  const headers = new Headers(init?.headers);
  headers.set("accept", "application/json");
  if (init?.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    return { ok: false, status: 0, data: { error: "unavailable" } };
  }
  const data = (await response.json().catch(() => null)) as (T & ApiFailure) | null;
  if (!data) return { ok: false, status: response.status, data: { error: "unavailable" } };
  if (!response.ok) return { ok: false, status: response.status, data };
  return { ok: true, status: response.status, data };
}

export function errorText(data: ApiFailure | null, fallback: string): string {
  if (data?.message) return data.message;
  switch (data?.error) {
    case "profile_required":
      return "Save your first name, last name, and date of birth before saving a contract to your account.";
    case "account_inactive":
      return "This account cannot generate contracts.";
    case "quota":
      return "This plan has no contracts left.";
    case "storage_unavailable":
      return "File storage is unavailable right now.";
    case "operation_in_progress":
      return "This contract is still saving. Wait a moment, then try again.";
    case "operation_reconciliation_required":
      return "This save needs recovery before it can be retried. Please try again later.";
    case "idempotency_conflict":
      return "This save key was already used for different contract details. Submit again to start a new save.";
    case "pdf_unsupported_text":
      return "This PDF cannot display some characters in the contract. Download Word (.rtf) to preserve the text.";
    case "pdf_busy":
      return "PDF generation is busy right now. Try again in a moment.";
    case "pdf_unavailable":
      return "PDF generation is unavailable right now. Try again shortly.";
    case "store_unavailable":
      return "The document store is unavailable.";
    case "payments_unavailable":
      return "Payments are unavailable right now.";
    case "billing_in_progress":
      return "Finish your open checkout or manage your existing subscription in Plans & pricing.";
    case "price_changed":
      return "The checkout price changed. Get a new quote before paying.";
    case "first_purchase_pending":
      return "Finish your open checkout before starting another first-purchase payment.";
    case "first_purchase_used":
      return "WELCOME10 applies only to your first purchase.";
    case "promo_cap_conflict":
      return "The limit must cover completed uses and outstanding checkouts.";
    case "promo_in_use":
      return "This code has payment history or an open checkout. Turn it off to stop accepting it.";
    case "checkout_conflict":
    case "checkout_closed":
      return "Start a new checkout from Settings.";
    case "advisor_locked":
      return "Advisor review is locked until a paid plan is active. The request was refused.";
    case "auth_unavailable":
      return "Sign-in is unavailable right now.";
    case "unauthorized":
      return "Sign in to continue.";
    case "forbidden":
      return "You do not have access to that.";
    case "invalid_body":
      return "That request was not valid.";
    case "invalid_profile":
      return "Enter your first and last name.";
    case "unavailable":
      return "This service is unavailable.";
    case "builtin_plan":
      return "Built-in plans cannot be deleted.";
    case "builtin_promo":
      return "Built-in promo codes cannot be deleted.";
    case "duplicate":
      return "That code already exists.";
    case "not_found":
      return "That record was not found.";
    case "payload_too_large":
      return "That is larger than the 64 KiB limit.";
    case "invalid_template":
      return "Use a short introduction and at least one clause.";
    case "invalid_template_fields":
      return "Check the template’s highlighted wording, question types, and choices.";
    case "invalid_template_answers":
      return "Check the answers to the template’s questions.";
    case "invalid_promo":
      return "That promo code is not valid.";
    case "invalid_document":
      return "That document could not be stored.";
    case "review_state":
      return "That action is unavailable at the current review stage.";
    case "review_conflict":
      return "Someone updated this review. Refresh the queue before trying again.";
    case "access_conflict":
      return "Another administrator changed staff access. Reload the list before saving again.";
    case "last_admin":
      return "At least one administrator must keep access to the dashboard.";
    case "cannot_remove_self":
      return "Another administrator must remove your access.";
    default:
      return fallback;
  }
}

export function readSessionJson<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeSessionJson(key: string, value: unknown): boolean {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
