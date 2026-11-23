export const BILLING_PROVIDERS = ["stripe", "razorpay", "paypal"] as const;
export type BillingProvider = typeof BILLING_PROVIDERS[number];
export type BillingCurrency = "INR" | "USD";
export type BillingStart = {
  id: string;
  amountMinor: number;
  currency: BillingCurrency;
  title: string;
  returnUrl: string;
  cancelUrl: string;
};
export type BillingRedirect = { reference: string; url: string };
export type BillingLookup = Pick<BillingStart, "id" | "amountMinor" | "currency"> & {
  reference: string;
  observeOnly?: true;
};
export type BillingOutcome = { status: "paid"; receipt: string } | { status: "pending" } | { status: "closed" };
