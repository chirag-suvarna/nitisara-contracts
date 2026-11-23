import { fmtMemberSince } from "./dates";
import { planByKey } from "./plans";
import type { Plan, Promo } from "./types";

export const BUILTIN_PROMOS: readonly Promo[] = [
  {
    code: "WELCOME10",
    type: "percent",
    value: 10,
    desc: "Welcome offer — 10% off your first Pro payment.",
    active: true,
    uses: 0,
    startsAt: "",
    expiresAt: "",
    scope: "all",
    scopePlans: [],
    maxUses: 0,
  },
  {
    code: "FLAT100",
    type: "flat",
    value: 100,
    desc: "₹100 off any paid plan.",
    active: true,
    uses: 0,
    startsAt: "",
    expiresAt: "",
    scope: "all",
    scopePlans: [],
    maxUses: 0,
  },
];

export function normalizePromoCode(code: string): string {
  return String(code || "").trim().toUpperCase();
}

export function mergePromos(stored: readonly Promo[], base: readonly Promo[] = BUILTIN_PROMOS): Promo[] {
  const overlays = new Map<string, Promo>();
  const extras: Promo[] = [];
  for (const promo of stored) {
    const code = normalizePromoCode(promo.code);
    const isBuiltin = base.some((item) => item.code === code);
    const next = { ...promo, code, builtin: isBuiltin, scopePlans: promo.scopePlans.slice() };
    if (isBuiltin) overlays.set(code, next);
    else extras.push(next);
  }
  const merged = base.map((promo) => overlays.get(promo.code) ?? { ...promo, builtin: true, scopePlans: [] });
  return merged.concat(extras);
}

export function promoByCode(promos: readonly Promo[], code: string): Promo | null {
  const needle = normalizePromoCode(code);
  for (const promo of promos) {
    if (promo.code === needle) return promo;
  }
  return null;
}

export function promoDiscountText(promo: Promo): string {
  if (promo.type === "percent") return `${promo.value}% off`;
  return `₹${Number(promo.value).toLocaleString("en-IN")} off`;
}

export function promoDiscountFor(promo: Promo | null, amount: number): number {
  if (!promo || !promo.active) return 0;
  const discount =
    promo.type === "percent" ? Math.round((amount * promo.value) / 100) : Math.min(promo.value, amount - 1);
  return Math.max(0, discount);
}

export function promoStatus(promo: Promo, today: string): { key: string; label: string } {
  if (!promo.active) return { key: "off", label: "Off" };
  if (promo.expiresAt && promo.expiresAt < today) return { key: "expired", label: "Expired" };
  if (promo.startsAt && promo.startsAt > today) return { key: "scheduled", label: "Scheduled" };
  if (promo.maxUses && promo.uses >= promo.maxUses) return { key: "usedup", label: "Used up" };
  return { key: "live", label: "Live" };
}

export function promoScheduleText(promo: Promo): string {
  const starts = promo.startsAt ? `Starts ${fmtMemberSince(promo.startsAt)}` : "Starts now";
  const expires = promo.expiresAt ? `Expires ${fmtMemberSince(promo.expiresAt)}` : "No expiry";
  return `${starts} · ${expires}`;
}

export function promoScopeNames(promo: Promo, plans: readonly Plan[]): string[] {
  return (promo.scopePlans || []).map((key) => planByKey(plans, key)?.name ?? key);
}

export function promoScopeText(promo: Promo, plans: readonly Plan[]): string {
  if (!promo.scope || promo.scope === "all" || !(promo.scopePlans || []).length) return "All plans";
  const names = promoScopeNames(promo, plans).join(", ");
  return promo.scope === "include" ? `Only: ${names}` : `All except: ${names}`;
}

export function promoAppliesToPlan(promo: Promo, planKey: string): boolean {
  if (!promo.scope || promo.scope === "all") return true;
  const inList = (promo.scopePlans || []).indexOf(planKey) > -1;
  return promo.scope === "include" ? inList : !inList;
}

export function promoEligibility(
  promo: Promo | null,
  planKey: string,
  today: string,
  plans: readonly Plan[],
): { ok: true } | { ok: false; reason: string } {
  if (!promo) return { ok: false, reason: "That code isn’t valid — check it and try again." };
  if (!promo.active) return { ok: false, reason: "That code is no longer active." };
  if (promo.startsAt && promo.startsAt > today) {
    return {
      ok: false,
      reason: `That code starts on ${fmtMemberSince(promo.startsAt)} — it isn’t live yet.`,
    };
  }
  if (promo.expiresAt && promo.expiresAt < today) {
    return { ok: false, reason: `That code expired on ${fmtMemberSince(promo.expiresAt)}.` };
  }
  if (promo.maxUses && promo.uses >= promo.maxUses) {
    return { ok: false, reason: "That code has reached its maximum number of uses." };
  }
  if (planKey && !promoAppliesToPlan(promo, planKey)) {
    return { ok: false, reason: "That code doesn’t apply to this plan." };
  }
  void plans;
  return { ok: true };
}

export function promoSummaryText(promo: Promo, plans: readonly Plan[]): string {
  const cap = promo.maxUses
    ? ` · Max ${promo.maxUses}${promo.maxUses === 1 ? " use" : " uses"}`
    : " · Unlimited uses";
  return `${promoDiscountText(promo)} · ${promoScheduleText(promo)} · ${promoScopeText(promo, plans)}${cap}`;
}
