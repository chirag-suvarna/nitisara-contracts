import { NextResponse } from "next/server";

import { verifyTurnstileToken } from "@/lib/cloudflare/turnstile";
import { clientIp } from "@/lib/http/client-ip";
import { PayloadTooLargeError, readLimitedFormData, readLimitedText } from "@/lib/http/limits";
import { checkApiRateLimit } from "@/lib/upstash/ratelimit";

export const dynamic = "force-dynamic";

function jsonError(status: number, error: string, headers: Headers): NextResponse {
  const response = NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

export async function POST(request: Request) {
  const decision = await checkApiRateLimit(request);
  if (decision.limited) return decision.response;

  let submission: { token?: unknown; action?: unknown };
  try {
    submission = await readSubmission(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return jsonError(413, "payload_too_large", decision.headers);
    return jsonError(400, "invalid_token", decision.headers);
  }

  const limitHeaders = decision.headers;
  const verdict = await verifyTurnstileToken({
    token: submission.token,
    action: submission.action,
    remoteIp: clientIp(request),
  });

  if (!verdict.ok) {
    const error = verdict.status === 503 ? "turnstile_unavailable" : "forbidden";
    if (verdict.status === 400) return jsonError(400, "invalid_token", limitHeaders);
    return jsonError(verdict.status, error, limitHeaders);
  }

  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  limitHeaders.forEach((value, key) => response.headers.set(key, value));
  return response;
}

async function readSubmission(request: Request): Promise<{ token?: unknown; action?: unknown }> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const text = await readLimitedText(request);
    const body: unknown = text ? JSON.parse(text) : {};
    if (!body || typeof body !== "object" || Array.isArray(body)) return {};
    const record = body as Record<string, unknown>;
    return {
      token: record.token ?? record["cf-turnstile-response"],
      action: record.action,
    };
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(await readLimitedText(request));
    const action = params.get("action");
    return {
      token: params.get("cf-turnstile-response") ?? params.get("token") ?? undefined,
      action: action ?? undefined,
    };
  }

  if (contentType.includes("multipart/form-data")) {
    const form = await readLimitedFormData(request);
    const action = form.get("action");
    return {
      token: form.get("cf-turnstile-response") ?? form.get("token"),
      action: typeof action === "string" ? action : undefined,
    };
  }

  return {};
}
