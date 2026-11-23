import { checkoutPlanKey, type CheckoutCycle } from "../contracts/checkout";
import { promoDiscountFor, promoEligibility } from "../contracts/promos";
import type { Promo } from "../contracts/types";
import { checkoutPrice } from "./terms";
import type { BillingCurrency } from "./types";

export const FIRST_PURCHASE_PROMO = "WELCOME10";

export function prepaidPromoPrice(
  cycle: CheckoutCycle, currency: BillingCurrency, promo: Promo | null, today: string, reserved = 0,
  baseAmountMinor = checkoutPrice(cycle),
): { ok: true; amountMinor: number } | { ok: false; reason: string } {
  if (!promo) return { ok: false, reason: "That code isn’t valid — check it and try again." };
  const eligible = promoEligibility({ ...promo, uses: promo.uses + reserved }, checkoutPlanKey(cycle), today, []);
  if (!eligible.ok) return eligible;
  if (promo.type === "flat" && currency !== "INR") {
    return { ok: false, reason: "This rupee discount applies to INR checkout only." };
  }
  const total = baseAmountMinor;
  const discount = promoDiscountFor(promo, total / 100) * 100;
  if (!Number.isSafeInteger(discount) || discount < 1 || discount >= total) {
    return { ok: false, reason: "That code has no valid discount for this plan." };
  }
  return { ok: true, amountMinor: total - discount };
}
