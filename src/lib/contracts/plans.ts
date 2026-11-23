import type { Plan } from "./types";

export const FREE_CONTRACT_LIMIT = 1;

export const TAG_COLORS = [
  { key: "orange", label: "Orange" },
  { key: "red", label: "Red" },
  { key: "green", label: "Green" },
  { key: "blue", label: "Blue" },
  { key: "violet", label: "Violet" },
  { key: "rose", label: "Pink" },
  { key: "teal", label: "Teal" },
  { key: "amber", label: "Amber" },
  { key: "ink", label: "Black" },
] as const;

export const TAG_COLOR_HEX: Readonly<Record<string, string>> = {
  orange: "#ff4d0d",
  red: "#d92d20",
  green: "#1d9e6c",
  blue: "#2563eb",
  violet: "#6d4bd8",
  rose: "#d6336c",
  teal: "#0e7c86",
  amber: "#b97a0c",
  ink: "#141416",
};

export const BUILTIN_PLANS: readonly Plan[] = [
  {
    key: "free",
    name: "Free",
    price: 0,
    period: "forever",
    limit: "1 contract in total",
    desc: "For trying it out — one contract, no card needed.",
    builtin: true,
    tag: "",
    tagColor: "orange",
    features: [
      "1 contract generation in total",
      "Create a document from your uploaded template",
      "PDF & Word download",
      "Risk labels beside the document",
    ],
  },
  {
    key: "pro",
    name: "Pro · Monthly",
    price: 499,
    period: "month",
    limit: "Unlimited contracts",
    desc: "Unlimited contracts, a dedicated legal advisor and priority support.",
    builtin: true,
    tag: "Recommended",
    tagColor: "orange",
    features: [
      "Unlimited contract generations",
      "Create documents from your uploaded templates",
      "PDF & Word download",
      "Full risk breakdown with explanations",
      "Dedicated legal advisor — review & guidance",
      "Priority support",
    ],
  },
  {
    key: "yearly",
    name: "Pro · Yearly",
    price: 4990,
    period: "year",
    limit: "Unlimited contracts",
    desc: "Everything in Pro, billed once a year — two months free.",
    builtin: true,
    tag: "Save 17%",
    tagColor: "green",
    features: [
      "Unlimited contract generations",
      "Everything in Pro — advisor & priority support included",
      "₹416/mo effective — one yearly deduction of ₹4,990",
      "Full risk breakdown with explanations",
      "PDF & Word download",
      "Create documents from your uploaded templates",
    ],
  },
];

export function planByKey(plans: readonly Plan[], key: string): Plan | null {
  for (const plan of plans) {
    if (plan.key === key) return plan;
  }
  return null;
}

export function mergePlans(stored: readonly Plan[], base: readonly Plan[] = BUILTIN_PLANS): Plan[] {
  const extras: Plan[] = [];
  const overlays = new Map<string, Plan>();
  for (const plan of stored) {
    if (planByKey(base, plan.key)) overlays.set(plan.key, plan);
    else extras.push({ ...plan, builtin: false, features: plan.features.slice() });
  }
  const merged: Plan[] = base.map((plan) => {
    const overlay = overlays.get(plan.key);
    if (!overlay) return { ...plan, features: plan.features.slice() };
    return {
      ...plan,
      ...overlay,
      key: plan.key,
      builtin: true,
      features: overlay.features.slice(),
    };
  });
  return merged.concat(extras);
}

export function planPriceText(plan: Plan | null): string {
  if (!plan) return "—";
  if (plan.price === 0) return "₹0";
  const amount = `₹${Number(plan.price).toLocaleString("en-IN")}`;
  if (plan.period === "month") return `${amount} / month`;
  if (plan.period === "year") return `${amount} / year`;
  return amount;
}

export function planBadgeClass(key: string): "free" | "yearly" | "pro" | "custom" {
  if (key === "free") return "free";
  if (key === "yearly") return "yearly";
  if (key === "pro") return "pro";
  return "custom";
}

export function tagHex(tagColor: string): string {
  return TAG_COLOR_HEX[tagColor] ?? TAG_COLOR_HEX.orange;
}

export function isPaidPlan(plan: Plan | null): boolean {
  if (!plan || plan.key === "free") return false;
  return plan.key === "pro" || plan.key === "yearly" || plan.price > 0;
}

export function canGenerate(plan: Plan | null, used: number): boolean {
  if (isPaidPlan(plan)) return true;
  return used < FREE_CONTRACT_LIMIT;
}

export function contractsLeft(plan: Plan | null, used: number): number {
  if (isPaidPlan(plan)) return Number.POSITIVE_INFINITY;
  return Math.max(0, FREE_CONTRACT_LIMIT - used);
}

export function usageNote(plan: Plan | null, used: number): string {
  if (isPaidPlan(plan)) {
    return "You’re on Pro — unlimited contracts, with your legal advisor included.";
  }
  const left = contractsLeft(plan, used);
  if (left > 0) {
    return `Your Free plan includes ${FREE_CONTRACT_LIMIT} contract in total. ${left} of ${FREE_CONTRACT_LIMIT} is still left.`;
  }
  return "Your Free plan contract is used up. Upgrade to Pro for unlimited contracts.";
}

export function usageRing(plan: Plan | null, used: number): string {
  if (isPaidPlan(plan)) return "Pro plan · Unlimited contracts";
  const left = contractsLeft(plan, used);
  return `Free plan · ${left} of ${FREE_CONTRACT_LIMIT} contract left`;
}

