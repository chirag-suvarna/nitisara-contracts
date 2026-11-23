import "server-only";

import { envText } from "../config/env";
import { sandboxOrigin } from "./config";
import {
  RAZORPAY_LINK_ID,
  readRazorpayLink,
  readRazorpayPayment,
  readRazorpayRedirect,
  recoverRazorpayRedirect,
} from "./razorpay-response";
import type { BillingLookup, BillingOutcome, BillingRedirect, BillingStart } from "./types";

const API_ROOT = "https://api.razorpay.com/v1";
const PROVIDER_ERROR = "checkout_unavailable";

export async function razorpayRequest(path: string, payload?: object): Promise<unknown> {
  const keyId = envText(process.env, "RAZORPAY_KEY_ID");
  const secret = envText(process.env, "RAZORPAY_KEY_SECRET");
  if (process.env.BILLING_MODE !== "sandbox" || !keyId || !/^rzp_test_[A-Za-z0-9]+$/.test(keyId) || !secret) {
    throw new Error(PROVIDER_ERROR);
  }
  try {
    const response = await fetch(`${API_ROOT}${path}`, {
      method: payload ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`,
        Accept: "application/json",
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(PROVIDER_ERROR);
    return await response.json();
  } catch {
    throw new Error(PROVIDER_ERROR);
  }
}

export async function startRazorpay(start: BillingStart): Promise<BillingRedirect> {
  const origin = sandboxOrigin(process.env);
  let callback: URL;
  try {
    callback = new URL(start.returnUrl);
  } catch {
    throw new Error(PROVIDER_ERROR);
  }
  if (!origin || callback.origin !== origin || callback.username || callback.password || callback.hash
    || !/^[A-Za-z0-9-]{1,40}$/.test(start.id) || !Number.isSafeInteger(start.amountMinor) || start.amountMinor <= 0) {
    throw new Error(PROVIDER_ERROR);
  }
  try {
    const data = await razorpayRequest("/payment_links", {
      amount: start.amountMinor,
      currency: start.currency,
      accept_partial: false,
      description: start.title,
      reference_id: start.id,
      expire_by: Math.floor(Date.now() / 1000) + 30 * 60,
      notify: { sms: false, email: false },
      reminder_enable: false,
      callback_url: callback.href,
      callback_method: "get",
    });
    const redirect = readRazorpayRedirect(data, start);
    if (redirect) return redirect;
  } catch {
    // A failed create response can leave a link registered under our reference.
  }
  const query = new URLSearchParams({ reference_id: start.id });
  const matches = await razorpayRequest(`/payment_links?${query}`);
  const recovered = recoverRazorpayRedirect(matches, start, callback.href, Math.floor(Date.now() / 1000));
  if (!recovered) throw new Error(PROVIDER_ERROR);
  return recovered;
}

export async function finishRazorpay(lookup: BillingLookup): Promise<BillingOutcome> {
  if (!RAZORPAY_LINK_ID.test(lookup.reference)) throw new Error(PROVIDER_ERROR);
  const link = readRazorpayLink(await razorpayRequest(`/payment_links/${lookup.reference}`), lookup);
  if (!link) throw new Error(PROVIDER_ERROR);
  if (link.status !== "verify") return { status: link.status };
  const payment = await razorpayRequest(`/payments/${link.paymentId}`);
  const result = readRazorpayPayment(payment, lookup, link.paymentId, link.orderId);
  if (!result) throw new Error(PROVIDER_ERROR);
  return result;
}
