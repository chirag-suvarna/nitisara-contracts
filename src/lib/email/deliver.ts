import type { EmailMessage } from "./message";

export type EmailSuccess = { ok: true; queued: string[] };

export type EmailFailure = {
  ok: false;
  error: "email_unavailable" | "email_rejected";
  retryable: boolean;
};

export type DeliverResult = EmailSuccess | EmailFailure;

type SendResponse = { id?: unknown };

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

export async function deliverEmail(
  message: EmailMessage,
  deps: { fetchImpl: typeof fetch; token: string },
): Promise<DeliverResult> {
  let response: Response;
  try {
    response = await deps.fetchImpl(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${deps.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, error: "email_unavailable", retryable: true };
  }

  if (response.status === 429 || response.status >= 500) {
    return { ok: false, error: "email_unavailable", retryable: true };
  }
  if (!response.ok) return { ok: false, error: "email_rejected", retryable: false };

  let payload: SendResponse;
  try {
    payload = (await response.json()) as SendResponse;
  } catch {
    return { ok: false, error: "email_rejected", retryable: false };
  }

  return payload !== null && typeof payload === "object" && typeof payload.id === "string" && payload.id.length > 0
    ? { ok: true, queued: [payload.id] }
    : { ok: false, error: "email_rejected", retryable: false };
}
