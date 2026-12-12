import "server-only";

import { turnstileSecret } from "@/lib/config/server-props";
import { turnstileAction, turnstileHostname } from "@/lib/config/public-props";
import { siteverifyRequestBody } from "./turnstile-request";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileDecision =
  | { ok: true }
  | { ok: false; status: 400 | 403 | 503 };

type SiteverifyPayload = {
  success?: unknown;
  hostname?: unknown;
  action?: unknown;
};

export async function verifyTurnstileToken(input: {
  token: unknown;
  action?: unknown;
}): Promise<TurnstileDecision> {
  if (typeof input.token !== "string" || input.token.length < 1 || input.token.length > 2048) {
    return { ok: false, status: 400 };
  }

  const secret = turnstileSecret(process.env);
  if (!secret) return { ok: false, status: 503 };

  const expectedHostname = turnstileHostname(process.env.NEXT_PUBLIC_SITE_URL, process.env.NODE_ENV);
  if (!expectedHostname) return { ok: false, status: 403 };

  const expectedAction = turnstileAction(input.action);
  if (input.action !== undefined && input.action !== null && !expectedAction) {
    return { ok: false, status: 400 };
  }

  let payload: SiteverifyPayload;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: siteverifyRequestBody(secret, input.token),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false, status: 403 };
    payload = (await response.json()) as SiteverifyPayload;
  } catch {
    return { ok: false, status: 403 };
  }

  if (payload.success !== true) return { ok: false, status: 403 };
  if (typeof payload.hostname !== "string" || payload.hostname.toLowerCase() !== expectedHostname) {
    return { ok: false, status: 403 };
  }
  if (expectedAction && payload.action !== expectedAction) {
    return { ok: false, status: 403 };
  }

  return { ok: true };
}
