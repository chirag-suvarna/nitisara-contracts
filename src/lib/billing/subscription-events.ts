import { plainRecord } from "../contracts/input";
import { isStripeSessionId } from "./stripe-session";
import {
  PAYPAL_SALE, PAYPAL_SUBSCRIPTION, providerTimestamp, RAZORPAY_PAYMENT, RAZORPAY_SUBSCRIPTION,
  STRIPE_INVOICE, STRIPE_SUBSCRIPTION, unixDate, type SubscriptionCharge, type SubscriptionTerms,
} from "./subscription-terms";
import { checkoutId } from "./terms";
import type { BillingProvider } from "./types";

type SubscriptionEvent = {
  reference: string;
  checkout?: string;
  charge?: string;
  occurredAt?: string;
};

const stripeStates = new Set(["customer.subscription.updated", "customer.subscription.deleted"]);
const razorpayStates = new Set(["subscription.activated", "subscription.authenticated", "subscription.pending",
  "subscription.halted", "subscription.cancelled", "subscription.completed", "subscription.paused", "subscription.resumed"]);
const paypalStates = new Set(["BILLING.SUBSCRIPTION.ACTIVATED", "BILLING.SUBSCRIPTION.CANCELLED",
  "BILLING.SUBSCRIPTION.EXPIRED", "BILLING.SUBSCRIPTION.SUSPENDED", "BILLING.SUBSCRIPTION.PAYMENT.FAILED"]);

export function subscriptionEvent(provider: BillingProvider, event: Record<string, unknown>): SubscriptionEvent | null {
  if (provider === "stripe") {
    if (event.livemode !== false || typeof event.type !== "string") return null;
    const object = plainRecord(plainRecord(event.data)?.object);
    if (!object || typeof object.id !== "string") return null;
    if ((event.type === "checkout.session.completed" || event.type === "checkout.session.expired")
      && object.mode === "subscription" && isStripeSessionId(object.id) && checkoutId(object.client_reference_id)) {
      return { reference: object.id, checkout: object.client_reference_id };
    }
    if (event.type === "invoice.paid") {
      const instance = plainRecord(plainRecord(object.parent)?.subscription_details);
      const ref = instance?.subscription;
      const checkout = plainRecord(instance?.metadata)?.checkout_id;
      if (typeof ref === "string" && STRIPE_SUBSCRIPTION.test(ref) && STRIPE_INVOICE.test(object.id)) {
        return { reference: ref, charge: object.id, ...(checkoutId(checkout) ? { checkout } : {}) };
      }
    }
    if (stripeStates.has(event.type) && STRIPE_SUBSCRIPTION.test(object.id)) {
      const checkout = plainRecord(object.metadata)?.checkout_id;
      return { reference: object.id, ...(checkoutId(checkout) ? { checkout } : {}) };
    }
  } else if (provider === "razorpay") {
    if (typeof event.event !== "string") return null;
    const payload = plainRecord(event.payload);
    const sub = plainRecord(plainRecord(payload?.subscription)?.entity);
    if (typeof sub?.id !== "string" || !RAZORPAY_SUBSCRIPTION.test(sub.id)) return null;
    if (event.event === "subscription.charged") {
      const receipt = plainRecord(plainRecord(payload?.payment)?.entity)?.id;
      return typeof receipt === "string" && RAZORPAY_PAYMENT.test(receipt) ? { reference: sub.id, charge: receipt } : null;
    }
    if (razorpayStates.has(event.event)) return { reference: sub.id };
  } else if (typeof event.event_type === "string") {
    const object = plainRecord(event.resource);
    if (event.event_type === "PAYMENT.SALE.COMPLETED") {
      const sub = object?.billing_agreement_id;
      const receipt = object?.id;
      const occurredAt = providerTimestamp(object?.create_time);
      if (typeof sub === "string" && PAYPAL_SUBSCRIPTION.test(sub) && typeof receipt === "string"
        && PAYPAL_SALE.test(receipt) && occurredAt) return { reference: sub, charge: receipt, occurredAt };
    }
    if (paypalStates.has(event.event_type) && typeof object?.id === "string" && PAYPAL_SUBSCRIPTION.test(object.id)) {
      return { reference: object.id };
    }
  }
  return null;
}

export function readStripeRecurringCharge(value: unknown, terms: SubscriptionTerms, subscription: string, invoice: string): SubscriptionCharge | null {
  const data = plainRecord(value);
  const parent = plainRecord(plainRecord(data?.parent)?.subscription_details);
  const lineItems = plainRecord(data?.lines);
  const payments = plainRecord(data?.payments);
  if (data?.id !== invoice || data.object !== "invoice" || data.livemode !== false || data.status !== "paid"
    || data.currency !== terms.currency.toLowerCase() || data.amount_paid !== terms.amountMinor
    || parent?.subscription !== subscription || lineItems?.has_more !== false || payments?.has_more !== false
    || !Array.isArray(lineItems.data) || lineItems.data.length !== 1 || !Array.isArray(payments.data) || payments.data.length !== 1) return null;
  const line = plainRecord(lineItems.data[0]);
  const itemType = plainRecord(line?.parent);
  const details = plainRecord(itemType?.subscription_item_details);
  const period = plainRecord(line?.period);
  const start = unixDate(period?.start);
  const paidThrough = unixDate(period?.end);
  const payment = plainRecord(payments.data[0]);
  const source = plainRecord(payment?.payment);
  const receipt = source?.payment_intent;
  const paidAt = unixDate(plainRecord(data.status_transitions)?.paid_at);
  if (line?.amount !== terms.amountMinor || line.currency !== data.currency || line.quantity !== 1
    || itemType?.type !== "subscription_item_details" || details?.proration !== false || details.subscription !== subscription
    || !start || !paidThrough || paidThrough <= start || !paidAt || payment?.status !== "paid"
    || payment.amount_paid !== terms.amountMinor || payment.invoice !== invoice || payment.livemode !== false
    || payment.currency !== data.currency || source?.type !== "payment_intent"
    || typeof receipt !== "string" || !/^pi_[A-Za-z0-9]{1,120}$/.test(receipt)) return null;
  return { receipt, paidAt, paidThrough };
}

export function readRazorpayRecurringCharge(value: unknown, invoiceValue: unknown, terms: SubscriptionTerms, subscription: string, receipt: string): SubscriptionCharge | null {
  const payment = plainRecord(value);
  const invoice = plainRecord(invoiceValue);
  const start = unixDate(invoice?.billing_start);
  const paidThrough = unixDate(invoice?.billing_end);
  const paidAt = unixDate(invoice?.paid_at);
  if (payment?.entity !== "payment" || payment.id !== receipt || payment.status !== "captured"
    || payment.captured !== true || payment.amount_refunded !== 0 || payment.amount !== terms.amountMinor
    || payment.currency !== terms.currency || !invoice || typeof payment.invoice_id !== "string"
    || invoice.id !== payment.invoice_id || invoice.entity !== "invoice"
    || invoice.status !== "paid" || invoice.payment_id !== receipt || invoice.subscription_id !== subscription
    || invoice.currency !== terms.currency || invoice.amount_paid !== terms.amountMinor
    || !start || !paidThrough || paidThrough <= start || !paidAt) return null;
  return { receipt, paidAt, paidThrough };
}
