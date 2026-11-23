import { checkoutPlanKey, type CheckoutCycle } from "../contracts/checkout";
import { prepaidEnd, SANDBOX_TERM } from "./terms";

type PrepaidGrant = {
  cycle: CheckoutCycle;
  paidThrough?: string;
  paidAt?: string;
  grantAt?: string;
};

export function nextPrepaidGrantAt(previous: string, now: Date): string {
  const last = Date.parse(previous);
  return new Date(Math.max(now.getTime(), Number.isFinite(last) ? last + 1 : 0)).toISOString();
}

export function applyPrepaidGrant(current: { plan: string; paidThrough: string }, grant: PrepaidGrant) {
  const timestamp = Date.parse(grant.grantAt ?? grant.paidAt ?? "");
  // Older receipts without a confirmation timestamp keep their original end date.
  const end = Number.isFinite(timestamp)
    ? prepaidEnd(grant.cycle, new Date(timestamp), current.paidThrough)
    : grant.paidThrough ?? "";
  return Date.parse(end) > (Date.parse(current.paidThrough) || 0)
    ? { plan: checkoutPlanKey(grant.cycle), paidThrough: end }
    : current;
}

export function prepaidAccessAt(current: { plan: string; paidThrough: string }, now: Date) {
  return Date.parse(current.paidThrough) > now.getTime()
    ? { ...current, subState: SANDBOX_TERM }
    : { plan: "free", paidThrough: "", subState: "" };
}
