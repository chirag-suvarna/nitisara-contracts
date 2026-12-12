import { createHmac } from "node:crypto";

import { plainRecord } from "../contracts/input";
import { secretsMatch } from "../cron/secret";
import { RAZORPAY_LINK_ID } from "./razorpay-response";
import { isStripeSessionId, STRIPE_API_VERSION } from "./stripe-session";
import type { BillingProvider } from "./types";

const SHA256_HEX = /^[0-9a-f]{64}$/;
export const STRIPE_WEBHOOK_EVENTS = [
  "checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired",
  "invoice.paid", "customer.subscription.updated", "customer.subscription.deleted",
  "charge.refunded", "refund.updated", "charge.dispute.closed",
] as const;
const STRIPE_EVENTS = new Set<string>(STRIPE_WEBHOOK_EVENTS.slice(0, 4));
const RAZORPAY_EVENTS = new Set(["payment_link.paid", "payment_link.expired", "payment_link.cancelled"]);
const PAYPAL_CAPTURE_EVENTS = new Set(["PAYMENT.CAPTURE.COMPLETED", "PAYMENT.CAPTURE.DENIED", "PAYMENT.CAPTURE.DECLINED"]);

export function stripeWebhookEndpointReady(value: unknown, url: string): boolean {
  const endpoint = plainRecord(value);
  const events = endpoint?.enabled_events;
  return endpoint?.url === url && endpoint.status === "enabled" && endpoint.livemode === false
    && endpoint.api_version === STRIPE_API_VERSION
    && Array.isArray(events) && STRIPE_WEBHOOK_EVENTS.every((event) => events.includes(event) || events.includes("*"));
}

export function validStripeWebhook(secret: string, signature: string | null, body: Uint8Array, now: number): boolean {
  if (!secret || !signature || signature.length > 2048) return false;
  const parts = signature.split(",").map((part) => part.trim());
  const time = parts.filter((part) => part.startsWith("t=")).map((part) => part.slice(2));
  if (time.length !== 1 || !/^\d{1,12}$/.test(time[0]) || Math.abs(now - Number(time[0])) > 300) return false;
  const digest = createHmac("sha256", secret).update(`${time[0]}.`).update(body).digest("hex");
  return parts.some((part) => {
    const candidate = part.slice(3);
    return part.startsWith("v1=") && SHA256_HEX.test(candidate) && secretsMatch(candidate, digest);
  });
}

export function validRazorpayWebhook(secret: string, signature: string | null, body: Uint8Array): boolean {
  if (!secret || !signature || !SHA256_HEX.test(signature)) return false;
  return secretsMatch(signature, createHmac("sha256", secret).update(body).digest("hex"));
}

export function providerWebhookEventId(
  provider: BillingProvider,
  payload: Record<string, unknown>,
  headers: Headers,
): string | null {
  if (provider === "stripe") {
    return typeof payload.id === "string" && /^evt_[A-Za-z0-9]{1,120}$/.test(payload.id) ? payload.id : null;
  }
  if (provider === "razorpay") {
    const id = headers.get("x-razorpay-event-id");
    return id && /^[A-Za-z0-9_-]{1,160}$/.test(id) ? id : null;
  }
  return typeof payload.id === "string" && /^[A-Za-z0-9._-]{1,160}$/.test(payload.id) ? payload.id : null;
}

export function paypalVerificationBody(headers: Headers, webhookId: string, rawBody: string): string | null {
  const auth_algo = headers.get("paypal-auth-algo");
  const cert_url = headers.get("paypal-cert-url");
  const transmission_id = headers.get("paypal-transmission-id");
  const transmission_sig = headers.get("paypal-transmission-sig");
  const transmission_time = headers.get("paypal-transmission-time");
  if (auth_algo !== "SHA256withRSA" || !cert_url || !transmission_id || !transmission_sig || !transmission_time
    || !/^[A-Z0-9]{1,64}$/.test(webhookId) || !/^[A-Za-z0-9-]{1,100}$/.test(transmission_id)
    || !/^[A-Za-z0-9+/=]{1,2048}$/.test(transmission_sig)
    || transmission_time.length > 50 || !Number.isFinite(Date.parse(transmission_time))) return null;

  const cert = URL.parse(cert_url);
  if (!cert || (cert.origin !== "https://api.sandbox.paypal.com" && cert.origin !== "https://api-m.sandbox.paypal.com")
    || !/^\/v1\/notifications\/certs\/CERT-[A-Za-z0-9-]{1,150}$/.test(cert.pathname)
    || cert.username || cert.password || cert.search || cert.hash) return null;

  const attributes = { auth_algo, cert_url, transmission_id, transmission_sig, transmission_time, webhook_id: webhookId };
  // PayPal verifies the original webhook_event bytes, including whitespace.
  return `${JSON.stringify(attributes).slice(0, -1)},"webhook_event":${rawBody}}`;
}

export function webhookTarget(provider: BillingProvider, payload: Record<string, unknown>):
  { reference: string; retryPending: boolean; observeOnly?: true } | null {
  if (provider === "stripe") {
    if (payload.livemode !== false || typeof payload.type !== "string" || !STRIPE_EVENTS.has(payload.type)) return null;
    const event = plainRecord(plainRecord(payload.data)?.object);
    if (event?.object !== "checkout.session" || !isStripeSessionId(event.id)) return null;
    return {
      reference: event.id,
      retryPending: payload.type === "checkout.session.async_payment_succeeded"
        || payload.type === "checkout.session.async_payment_failed" || event.payment_status === "paid",
    };
  }
  if (provider === "razorpay") {
    if (typeof payload.event !== "string" || !RAZORPAY_EVENTS.has(payload.event)) return null;
    const link = plainRecord(plainRecord(plainRecord(payload.payload)?.payment_link)?.entity);
    if (typeof link?.id !== "string" || !RAZORPAY_LINK_ID.test(link.id)) return null;
    return { reference: link.id, retryPending: payload.event === "payment_link.paid" };
  }

  const event = payload.event_type;
  if (typeof event !== "string") return null;
  const resource = plainRecord(payload.resource);
  const related = plainRecord(plainRecord(resource?.supplementary_data)?.related_ids);
  const approved = event === "CHECKOUT.ORDER.APPROVED";
  const reversed = event === "CHECKOUT.PAYMENT-APPROVAL.REVERSED";
  const id = approved ? resource?.id
    : reversed ? resource?.order_id
    : PAYPAL_CAPTURE_EVENTS.has(event) ? related?.order_id : null;
  if (typeof id !== "string" || !/^[A-Z0-9]{1,64}$/.test(id)) return null;
  return approved ? { reference: id, retryPending: true }
    : { reference: id, retryPending: true, observeOnly: true };
}
