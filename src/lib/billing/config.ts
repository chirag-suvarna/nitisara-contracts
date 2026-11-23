import { siteOrigin, type EnvProps } from "../config/env";
import type { CheckoutCycle } from "../contracts/checkout";
import { BILLING_PROVIDERS, type BillingCurrency, type BillingProvider } from "./types";

export function sandboxOrigin(env: EnvProps): string | null {
  return env.BILLING_MODE === "sandbox" ? siteOrigin(env) : null;
}

export function sandboxProviders(env: EnvProps): BillingProvider[] {
  if (!sandboxOrigin(env)) return [];
  return BILLING_PROVIDERS.filter((provider) => {
    if (provider === "stripe") return /^(sk|rk)_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY ?? "");
    if (provider === "razorpay") return /^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID ?? "") && Boolean(env.RAZORPAY_KEY_SECRET);
    return Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET);
  });
}

export function currencyFor(provider: BillingProvider): BillingCurrency {
  return provider === "paypal" ? "USD" : "INR";
}

export const WEBHOOK_ENV: Record<BillingProvider, string> = {
  stripe: "STRIPE_WEBHOOK_SECRET", razorpay: "RAZORPAY_WEBHOOK_SECRET", paypal: "PAYPAL_WEBHOOK_ID",
};

export function subscriptionPlanId(env: EnvProps, provider: BillingProvider, cycle: CheckoutCycle): string | null {
  if (!sandboxProviders(env).includes(provider) || !env[WEBHOOK_ENV[provider]]) return null;
  if (provider === "stripe") return "";
  const suffix = cycle === "annual" ? "ANNUAL_PLAN_ID" : "MONTHLY_PLAN_ID";
  const value = env[`${provider.toUpperCase()}_${suffix}`];
  const pattern = provider === "razorpay" ? /^plan_[A-Za-z0-9]{1,64}$/ : /^P-[A-Z0-9]{4,36}$/;
  return value && pattern.test(value) ? value : null;
}
