import { plainRecord } from "../contracts/input";
import type { BillingLookup, BillingOutcome, BillingRedirect } from "./types";

export const RAZORPAY_LINK_ID = /^plink_[A-Za-z0-9]{1,64}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{1,64}$/;

type ExpectedPayment = Omit<BillingLookup, "reference">;

function matchingLink(body: unknown, expected: ExpectedPayment) {
  const link = plainRecord(body);
  return link?.reference_id === expected.id && link.amount === expected.amountMinor && link.currency === expected.currency
    ? link
    : null;
}

export function readRazorpayRedirect(body: unknown, expected: ExpectedPayment): BillingRedirect | null {
  const link = matchingLink(body, expected);
  if (!link || link.status !== "created" || typeof link.id !== "string" || !RAZORPAY_LINK_ID.test(link.id)
    || typeof link.short_url !== "string") return null;
  try {
    const url = new URL(link.short_url);
    if (url.origin !== "https://rzp.io" || url.username || url.password) return null;
    return { reference: link.id, url: url.href };
  } catch {
    return null;
  }
}

export function recoverRazorpayRedirect(
  body: unknown,
  expected: ExpectedPayment,
  callbackUrl: string,
  nowSeconds: number,
): BillingRedirect | null {
  const list = plainRecord(body)?.payment_links;
  if (!Array.isArray(list) || list.length !== 1) return null;
  const link = plainRecord(list[0]);
  if (!link || link.callback_url !== callbackUrl || link.callback_method !== "get"
    || link.accept_partial !== false || typeof link.expire_by !== "number" || link.expire_by <= nowSeconds) return null;
  return readRazorpayRedirect(link, expected);
}

export function readRazorpayLink(body: unknown, expected: BillingLookup):
  | { status: "pending" | "closed" }
  | { status: "verify"; paymentId: string; orderId: string | null }
  | null {
  const link = matchingLink(body, expected);
  if (!link || link.id !== expected.reference) return null;
  if (link.status === "cancelled" || link.status === "expired") return { status: "closed" };
  if (link.status === "created" || link.status === "partially_paid") return { status: "pending" };
  if (link.status !== "paid" || link.amount_paid !== expected.amountMinor || !Array.isArray(link.payments)
    || link.payments.length !== 1) return null;
  const entry = plainRecord(link.payments[0]);
  if (entry?.status !== "captured" || entry.amount !== expected.amountMinor
    || typeof entry.payment_id !== "string" || !PAYMENT_ID.test(entry.payment_id)) return null;
  const orderId = typeof link.order_id === "string" && link.order_id ? link.order_id : null;
  return { status: "verify", paymentId: entry.payment_id, orderId };
}

export function readRazorpayPayment(
  body: unknown,
  expected: ExpectedPayment,
  paymentId: string,
  orderId: string | null,
): BillingOutcome | null {
  const payment = plainRecord(body);
  if (!payment || payment.id !== paymentId || payment.amount !== expected.amountMinor
    || payment.currency !== expected.currency || (orderId && payment.order_id !== orderId)
    || typeof payment.amount_refunded !== "number" || !Number.isSafeInteger(payment.amount_refunded)
    || payment.amount_refunded < 0) return null;
  if (payment.amount_refunded > 0 || payment.status === "refunded" || payment.status === "failed") {
    return { status: "closed" };
  }
  if (payment.status === "authorized" || payment.status === "created") return { status: "pending" };
  if (payment.status !== "captured" || payment.captured !== true) return null;
  return { status: "paid", receipt: paymentId };
}
