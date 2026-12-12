import { sandboxProviders, WEBHOOK_ENV } from "@/lib/billing/config";
import { paypalAccessToken } from "@/lib/billing/paypal";
import { settlePrepaidOrder } from "@/lib/billing/prepaid-settlement";
import { readProviderReversal } from "@/lib/billing/provider-reversals";
import { reversalTarget } from "@/lib/billing/reversal";
import { handleSubscriptionEvent } from "@/lib/billing/subscription-settlement";
import { BILLING_PROVIDERS, type BillingProvider } from "@/lib/billing/types";
import { paypalVerificationBody, providerWebhookEventId, validRazorpayWebhook, validStripeWebhook, webhookTarget } from "@/lib/billing/webhook-events";
import { plainRecord } from "@/lib/contracts/input";
import { productJson } from "@/lib/http/gated";
import { declaredLengthOverLimit, PayloadTooLargeError, readLimitedBytes } from "@/lib/http/limits";
import { productGate } from "@/lib/http/product-gate";
import {
  claimProviderWebhookEvent,
  completeProviderWebhookEvent,
  failProviderWebhookEvent,
  readBillingOrderByReference,
  reverseBillingPayment,
} from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function verifyPayPal(body: string): Promise<boolean> {
  const response = await fetch("https://api-m.sandbox.paypal.com/v1/notifications/verify-webhook-signature", {
    method: "POST",
    headers: { authorization: `Bearer ${await paypalAccessToken()}`, "content-type": "application/json" },
    body,
    signal: AbortSignal.timeout(8000),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("payments_unavailable");
  return plainRecord(await response.json())?.verification_status === "SUCCESS";
}

export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const gate = await productGate(request);
  if (!gate.ok) return gate.response;
  const reply = (body: object, status = 200) => productJson(body, status, gate.headers);
  const { provider: rawProvider } = await params;
  const provider = BILLING_PROVIDERS.find((name): name is BillingProvider => name === rawProvider);
  if (!provider) return reply({ error: "not_found" }, 404);
  const secret = process.env[WEBHOOK_ENV[provider]];
  if (!secret || !sandboxProviders(process.env).includes(provider)) return reply({ error: "payments_unavailable" }, 503);

  let body: Uint8Array;
  try {
    if (declaredLengthOverLimit(request.headers.get("content-length"))) throw new PayloadTooLargeError();
    body = await readLimitedBytes(request.body);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return reply({ error: "payload_too_large" }, 413);
    return reply({ error: "invalid_body" }, 400);
  }
  if (provider === "stripe" && !validStripeWebhook(secret, request.headers.get("stripe-signature"), body, Math.floor(Date.now() / 1000))) {
    return reply({ error: "unauthorized" }, 401);
  }
  if (provider === "razorpay" && !validRazorpayWebhook(secret, request.headers.get("x-razorpay-signature"), body)) {
    return reply({ error: "unauthorized" }, 401);
  }

  let rawBody: string;
  let payload: Record<string, unknown> | null;
  try {
    rawBody = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
    payload = plainRecord(JSON.parse(rawBody));
  } catch {
    return reply({ error: "invalid_body" }, 400);
  }
  if (!payload) return reply({ error: "invalid_body" }, 400);

  if (provider === "paypal") {
    try {
      const verificationBody = paypalVerificationBody(request.headers, secret, rawBody);
      if (!verificationBody || !await verifyPayPal(verificationBody)) return reply({ error: "unauthorized" }, 401);
    } catch {
      return reply({ error: "payments_unavailable" }, 503);
    }
  }

  const eventId = providerWebhookEventId(provider, payload, request.headers);
  if (!eventId) return reply({ error: "invalid_body" }, 400);
  const claimed = await claimProviderWebhookEvent(provider, eventId, new Date());
  if (!claimed.ok) return reply({ error: claimed.error }, 503);
  if (!claimed.claimed) {
    return claimed.completed ? reply({ ok: true }) : reply({ error: "payment_pending" }, 503);
  }

  const retry = async (reason: string) => {
    const failed = await failProviderWebhookEvent(provider, eventId, claimed.leaseId, reason);
    if (!failed.ok || !failed.updated) return reply({ error: "payments_unavailable" }, 503);
    return reply({ error: reason }, 503);
  };
  const complete = async () => {
    const saved = await completeProviderWebhookEvent(provider, eventId, claimed.leaseId, new Date());
    return saved.ok && saved.updated ? reply({ ok: true }) : reply({ error: "payment_pending" }, 503);
  };

  try {
    const reversal = reversalTarget(provider, payload);
    if (reversal) {
      const proof = await readProviderReversal(reversal);
      if (proof) {
        const reconciled = await reverseBillingPayment(proof, new Date());
        if (!reconciled.ok) return retry(reconciled.error);
      }
      return complete();
    }

    const renewal = await handleSubscriptionEvent(provider, payload);
    if (renewal === "retry") return retry("payment_pending");
    if (renewal === "handled") return complete();

    const target = webhookTarget(provider, payload);
    if (!target) return complete();
    const { reference } = target;
    const lookup = await readBillingOrderByReference(provider, reference);
    if (!lookup.ok) return retry(lookup.error);
    const order = lookup.order;
    if (order?.status !== "pending") return complete();

    const outcome = await settlePrepaidOrder(order, new Date(), target.observeOnly);
    if (!outcome.ok) return retry(outcome.error);
    if (outcome.status === "pending" && target.retryPending) {
      return retry("payment_pending");
    }
    return complete();
  } catch {
    return retry("payments_unavailable");
  }
}
