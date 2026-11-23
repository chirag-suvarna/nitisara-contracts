import "server-only";

import { plainRecord } from "../contracts/input";
import { paypalRequest } from "./paypal";
import { razorpayRequest } from "./razorpay";
import {
  fullReversal,
  paypalCaptureReversal,
  paypalLostDispute,
  paypalSaleReversal,
  processedRefundTotal,
  razorpayCapturedPayment,
  stripeCharge,
  stripeLostDispute,
  type PaymentReversal,
  type ReversalTarget,
} from "./reversal";
import { stripeRequest } from "./stripe";
import type { BillingCurrency } from "./types";

const REFUND_PAGE_SIZE = 100;

async function confirmedRefunds(provider: "stripe" | "razorpay", id: string, currency: BillingCurrency, amount: number) {
  const seen = new Set<string>();
  let total = 0;
  let cursor = "";
  // Bound an individual webhook attempt. Exhausted verification returns a retriable error.
  for (let page = 0; page < 5; page++) {
    const stripe = provider === "stripe";
    const query = new URLSearchParams(stripe
      ? { charge: id, limit: String(REFUND_PAGE_SIZE), ...(cursor ? { starting_after: cursor } : {}) }
      : { count: String(REFUND_PAGE_SIZE), skip: String(page * REFUND_PAGE_SIZE) });
    const result = plainRecord(stripe ? await stripeRequest(`/v1/refunds?${query}`)
      : await razorpayRequest(`/payments/${id}/refunds?${query}`));
    const refunds = stripe ? result?.data : result?.items;
    if (!Array.isArray(refunds) || refunds.length > REFUND_PAGE_SIZE) throw new Error("payments_unavailable");
    total += processedRefundTotal(refunds, provider, id, currency, seen);
    if (total >= amount || (stripe ? result?.has_more === false : refunds.length < REFUND_PAGE_SIZE)) {
      return total === amount;
    }
    if (stripe) {
      const last = plainRecord(refunds.at(-1))?.id;
      if (typeof last !== "string" || !/^re_[A-Za-z0-9]{1,120}$/.test(last) || last === cursor) {
        throw new Error("payments_unavailable");
      }
      cursor = last;
    }
  }
  throw new Error("payments_unavailable");
}

export async function readProviderReversal(target: ReversalTarget): Promise<PaymentReversal | null> {
  const { provider, reason, id } = target;
  if (provider === "stripe") {
    if (reason === "dispute") {
      const dispute = stripeLostDispute(await stripeRequest(`/v1/disputes/${id}`), id);
      if (!dispute) return null;
      const payment = stripeCharge(await stripeRequest(`/v1/charges/${dispute.chargeId}`), dispute.chargeId);
      return payment?.receipt === dispute.receipt ? fullReversal(provider, payment.receipt, reason, payment, dispute) : null;
    }
    const payment = stripeCharge(await stripeRequest(`/v1/charges/${id}`), id);
    return payment?.fullRefund && await confirmedRefunds(provider, id, payment.currency, payment.amountMinor)
      ? fullReversal(provider, payment.receipt, reason, payment, payment) : null;
  }
  if (provider === "razorpay") {
    const payment = razorpayCapturedPayment(await razorpayRequest(`/payments/${id}`), id);
    if (!payment) return null;
    if (target.reason === "dispute") return fullReversal(provider, id, target.reason, payment, target);
    return payment.fullRefund && await confirmedRefunds(provider, id, payment.currency, payment.amountMinor)
      ? fullReversal(provider, id, reason, payment, payment) : null;
  }
  if (reason === "dispute") {
    const dispute = paypalLostDispute(await paypalRequest(`/v1/customer/disputes/${id}`), id);
    return dispute && { provider, reason, ...dispute };
  }
  if (target.sale) return paypalSaleReversal(await paypalRequest(`/v1/payments/sale/${id}`), target);
  return paypalCaptureReversal(await paypalRequest(`/v2/payments/captures/${id}`), target);
}
