import { isCronAuthorized } from "@/lib/cron/authorize";
import { sendAutomatedEmail } from "@/lib/email/send";
import { PayloadTooLargeError, readLimitedJson } from "@/lib/http/limits";
import { jsonResponse } from "@/lib/http/respond";
import { checkApiRateLimit } from "@/lib/upstash/ratelimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function field(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function POST(request: Request) {
  if (!(await isCronAuthorized(request, "/api/v1/email"))) {
    return jsonResponse({ error: "unauthorized" }, { status: 401 });
  }

  const decision = await checkApiRateLimit(request);
  if (decision.limited) return decision.response;

  let body: unknown;
  try {
    body = await readLimitedJson(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return jsonResponse({ error: "payload_too_large" }, { status: 413, headers: decision.headers });
    }
    return jsonResponse({ error: "invalid_message" }, { status: 400, headers: decision.headers });
  }

  const record = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const result = await sendAutomatedEmail({
    to: field(record.to),
    subject: field(record.subject),
    eyebrow: field(record.eyebrow),
    title: field(record.title),
    message: field(record.message),
  });

  if (result.ok) return jsonResponse({ ok: true, queued: result.queued }, { headers: decision.headers });
  if (result.error === "invalid_message") {
    return jsonResponse({ error: "invalid_message" }, { status: 400, headers: decision.headers });
  }
  if (result.error === "email_rejected") {
    return jsonResponse({ error: "email_rejected" }, { status: 400, headers: decision.headers });
  }
  return jsonResponse({ error: "email_unavailable" }, { status: 503, headers: decision.headers });
}
