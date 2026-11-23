import "server-only";

import type { BillingLookup, BillingOutcome, BillingRedirect, BillingStart } from "./types";

const API = "https://api-m.sandbox.paypal.com";
const ORDERS = "/v2/checkout/orders";
let cachedToken: { clientId: string; value: string; expires: number } | undefined;

export async function paypalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (process.env.BILLING_MODE !== "sandbox" || !clientId || !secret) throw new Error("payments_unavailable");
  const now = Date.now();
  if (cachedToken?.clientId === clientId && cachedToken.expires > now) return cachedToken.value;
  const authorization = `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;
  const response = await fetch(`${API}/v1/oauth2/token`, {
    method: "POST", headers: { authorization }, signal: AbortSignal.timeout(8000), redirect: "error", cache: "no-store",
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });
  if (!response.ok) throw new Error("payments_unavailable");
  const data = await response.json() as { access_token?: unknown; expires_in?: unknown };
  if (typeof data.access_token !== "string" || !data.access_token) throw new Error("payments_unavailable");
  const duration = typeof data.expires_in === "number" ? data.expires_in : 0;
  cachedToken = { clientId, value: data.access_token, expires: now + (duration - 60) * 1000 };
  return data.access_token;
}

type PayPalAmount = { currency_code?: string; value?: string };
type PayPalOrder = {
  id?: string;
  status?: string;
  links?: { rel: string; href: string }[];
  purchase_units?: {
    reference_id?: string;
    amount?: PayPalAmount;
    payments?: { captures?: { id?: string; status?: string; amount?: PayPalAmount }[] };
  }[];
};

export async function paypalRequest<T = unknown>(path: string, requestId?: string, body?: object): Promise<T> {
  const headers = new Headers({ authorization: `Bearer ${await paypalAccessToken()}`, prefer: "return=representation" });
  if (requestId) {
    headers.set("PayPal-Request-Id", requestId);
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API}${path}`, {
    headers, method: requestId ? "POST" : "GET", body: requestId ? JSON.stringify(body ?? {}) : undefined,
    signal: AbortSignal.timeout(8000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error("payments_unavailable");
  return await response.json() as T;
}

function amountMatches(amount: PayPalAmount | undefined, order: BillingLookup): boolean {
  if (amount?.currency_code !== order.currency || !amount.value || !/^\d+(?:\.\d{1,2})?$/.test(amount.value)) return false;
  const [whole, fraction = ""] = amount.value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0")) === order.amountMinor;
}

export async function startPayPal(input: BillingStart): Promise<BillingRedirect> {
  if (input.currency !== "USD" || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new Error("payments_unavailable");
  const order = await paypalRequest<PayPalOrder>(ORDERS, input.id, {
    intent: "CAPTURE",
    purchase_units: [{ reference_id: input.id, description: input.title, amount: {
      currency_code: input.currency, value: (input.amountMinor / 100).toFixed(2),
    } }],
    payment_source: { paypal: { experience_context: {
      user_action: "PAY_NOW", shipping_preference: "NO_SHIPPING", return_url: input.returnUrl, cancel_url: input.cancelUrl,
    } } },
  });
  const href = order.links?.find((link) => link.rel === "payer-action" || link.rel === "approve")?.href;
  if (!order.id || !href) throw new Error("payments_unavailable");
  const link = new URL(href);
  if (link.origin !== "https://www.sandbox.paypal.com" && link.origin !== "https://sandbox.paypal.com") {
    throw new Error("payments_unavailable");
  }
  return { reference: order.id, url: link.href };
}

export async function finishPayPal(lookup: BillingLookup, beforeCapture?: () => Promise<boolean>): Promise<BillingOutcome> {
  if (lookup.currency !== "USD" || !/^[A-Z0-9]{8,40}$/.test(lookup.reference)) throw new Error("payments_unavailable");
  const path = `${ORDERS}/${encodeURIComponent(lookup.reference)}`;
  let order = await paypalRequest<PayPalOrder>(path);
  const unit = order.purchase_units?.[0];
  if (order.id !== lookup.reference || order.purchase_units?.length !== 1 || unit?.reference_id !== lookup.id || !amountMatches(unit.amount, lookup)) {
    throw new Error("payments_unavailable");
  }
  if (order.status === "APPROVED" && !lookup.observeOnly) {
    if (!beforeCapture || !await beforeCapture()) return { status: "pending" };
    order = await paypalRequest<PayPalOrder>(`${path}/capture`, `${lookup.id}-capture`);
  }
  if (order.status === "VOIDED") return { status: "closed" };
  if (order.status !== "COMPLETED") return { status: "pending" };
  const captures = order.purchase_units?.[0]?.payments?.captures;
  const capture = captures?.[0];
  if (order.id !== lookup.reference || captures?.length !== 1 || !capture?.id || !amountMatches(capture.amount, lookup)) {
    throw new Error("payments_unavailable");
  }
  if (capture.status === "COMPLETED") return { status: "paid", receipt: capture.id };
  return { status: capture.status === "PENDING" ? "pending" : "closed" };
}
