import { promoByCode, promoDiscountFor, promoEligibility } from "./promos";
import type { Plan, Promo } from "./types";

export type CheckoutCycle = "monthly" | "annual";

export type CycleMeta = {
  title: string;
  sumName: string;
  cycleLabel: string;
  amtNum: number;
  amt: string;
  per: string;
  due: string;
  then: string;
  billName: string;
  periodWord: string;
};

export const CYCLE_META: Readonly<Record<CheckoutCycle, CycleMeta>> = {
  monthly: {
    title: "Checkout — Pro plan",
    sumName: "Pro plan",
    cycleLabel: "Monthly subscription · Cancel anytime",
    amtNum: 499,
    amt: "₹499",
    per: "/mo",
    due: "₹499",
    then: "₹499 / month",
    billName: "Pro plan (Monthly)",
    periodWord: "month",
  },
  annual: {
    title: "Checkout — Pro Yearly",
    sumName: "Pro Yearly",
    cycleLabel: "Yearly subscription · Cancel anytime",
    amtNum: 4990,
    amt: "₹4,990",
    per: "/yr",
    due: "₹4,990",
    then: "₹4,990 / year",
    billName: "Pro plan (Yearly)",
    periodWord: "year",
  },
};

export const EMPTY_PROMO_REASON = "Enter a promo code first.";
export const PAYMENTS_UNAVAILABLE = { error: "payments_unavailable" } as const;

export function fmtINR(value: number): string {
  return `₹${Number(value).toLocaleString("en-IN")}`;
}

export function checkoutPlanKey(cycle: CheckoutCycle): "pro" | "yearly" {
  return cycle === "annual" ? "yearly" : "pro";
}

export function checkoutAmounts(
  cycle: CheckoutCycle,
  promo: Promo | null,
  today: string,
  plans: readonly Plan[],
): { meta: CycleMeta; planKey: "pro" | "yearly"; disc: number; due: number } {
  const meta = CYCLE_META[cycle];
  const planKey = checkoutPlanKey(cycle);
  const amount = plans.find((plan) => plan.key === planKey)?.price ?? 0;
  const pricedMeta: CycleMeta = {
    ...meta,
    amtNum: amount,
    amt: fmtINR(amount),
    due: fmtINR(amount),
    then: `${fmtINR(amount)} / ${meta.periodWord}`,
  };
  const eligible = promo ? promoEligibility(promo, planKey, today, plans).ok : false;
  const disc = eligible && promo ? promoDiscountFor(promo, amount) : 0;
  return { meta: pricedMeta, planKey, disc, due: amount - disc };
}

export function capturePayment(): typeof PAYMENTS_UNAVAILABLE {
  return PAYMENTS_UNAVAILABLE;
}

export function quotePromo(
  code: string,
  cycle: CheckoutCycle,
  promos: readonly Promo[],
  today: string,
  plans: readonly Plan[],
): { ok: boolean; reason: string | null; amounts: ReturnType<typeof checkoutAmounts> } {
  const trimmed = String(code || "").trim();
  if (!trimmed) {
    return { ok: false, reason: EMPTY_PROMO_REASON, amounts: checkoutAmounts(cycle, null, today, plans) };
  }
  const promo = promoByCode(promos, trimmed);
  const planKey = checkoutPlanKey(cycle);
  const eligibility = promoEligibility(promo, planKey, today, plans);
  if (!eligibility.ok) {
    return { ok: false, reason: eligibility.reason, amounts: checkoutAmounts(cycle, null, today, plans) };
  }
  return { ok: true, reason: null, amounts: checkoutAmounts(cycle, promo, today, plans) };
}
