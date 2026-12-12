import { ADMIN_GRANT, sandboxPlanState } from "../billing/terms";
import { parseStoredDate } from "./dates";
import { planByKey, BUILTIN_PLANS, isPaidPlan } from "./plans";
import type { Plan, UserProfile } from "./types";

export const OV_PALETTE = ["#2563eb", "#6d4bd8", "#d6336c", "#0e7c86", "#b97a0c", "#141416"] as const;
export const OV_PLAN_COLORS: Readonly<Record<string, string>> = {
  free: "#8b8c93",
  pro: "#ff4d0d",
  yearly: "#1d9e6c",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export type OverviewUser = UserProfile & { isYou?: boolean };

export function markOverviewViewer(users: readonly OverviewUser[], viewerId: string): OverviewUser[] {
  return users.map((user) => ({ ...user, isYou: user.id === viewerId }));
}

export type SubInfo = {
  plan: Plan;
  state: "active" | "cancelled" | "ended";
  sinceISO: string;
  nextDate: Date | null;
  endISO: string;
  amount: number;
  monthly: number;
};

export function ovPlanColor(key: string, idx = 0): string {
  return OV_PLAN_COLORS[key] || OV_PALETTE[idx % OV_PALETTE.length] || OV_PALETTE[0];
}

export function ovPct(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 100) : 0;
}

export function ovINR(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

export function ovMonthlyValue(plan: Plan | null): number {
  if (!plan || !plan.price) return 0;
  if (plan.period === "year") return plan.price / 12;
  if (plan.period === "month") return plan.price;
  return 0;
}

export function displayName(first: string, last: string, loggedIn: boolean): string {
  const name = `${first || ""} ${last || ""}`.trim();
  if (name) return name;
  return loggedIn ? "Guest User" : "Logged out";
}

export function initialsOf(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "GU";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

export function nextBillingDate(sinceISO: string, period: string, now: Date): Date | null {
  const since = parseStoredDate(sinceISO);
  if (Number.isNaN(since.getTime())) return null;
  const midnight = new Date(now.getTime());
  midnight.setHours(0, 0, 0, 0);
  const date = new Date(since.getTime());
  let guard = 0;
  while (date.getTime() <= midnight.getTime() && guard < 800) {
    guard += 1;
    if (period === "year") date.setFullYear(date.getFullYear() + 1);
    else date.setMonth(date.getMonth() + 1);
  }
  return date;
}

/** Stored profile fields only. The mockup's signed-in `isYou` branch is not applied. */
export function subInfo(user: OverviewUser | null, plans: readonly Plan[], now: Date): SubInfo | null {
  if (!user || sandboxPlanState(user.subState ?? "") || user.subState === ADMIN_GRANT) return null;
  const current = planByKey(plans, user.plan);
  if (current && current.price > 0) {
    return {
      plan: current,
      state: user.subState === "cancelled" ? "cancelled" : "active",
      sinceISO: user.memberSince || "",
      nextDate: nextBillingDate(user.memberSince, current.period, now),
      endISO: "",
      amount: current.price,
      monthly: ovMonthlyValue(current),
    };
  }
  if (user.subState === "ended" && user.prevPlan) {
    const previous = planByKey(plans, user.prevPlan);
    if (previous && previous.price > 0) {
      return {
        plan: previous,
        state: "ended",
        sinceISO: user.memberSince || "",
        nextDate: null,
        endISO: user.subEnd || "",
        amount: previous.price,
        monthly: ovMonthlyValue(previous),
      };
    }
  }
  return null;
}

export function subChargeInMonth(info: SubInfo, year: number, month: number): number {
  const since = parseStoredDate(info.sinceISO);
  if (Number.isNaN(since.getTime())) return 0;
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0, 23, 59, 59);
  if (since > end) return 0;
  if (info.state === "ended" && info.endISO) {
    const ended = parseStoredDate(info.endISO);
    if (!Number.isNaN(ended.getTime()) && ended < start) return 0;
  }
  if (info.plan.period === "year") return since.getMonth() === month ? info.amount : 0;
  return info.amount;
}

export type OverviewTemplate = { name: string; uses: number };

export type AdminOverviewData = {
  report: OverviewReport;
  cohorts: Record<"all" | "365" | "90" | "30", Pick<OverviewReport, "total" | "paidUsers" | "conversion" | "totalContracts" | "mrr">>;
  leaders: {
    topUsers: OverviewUser[];
    latestUsers: OverviewUser[];
    activeSubscribers: OverviewUser[];
    inactiveSubscribers: OverviewUser[];
  };
  growthTimeline: { date: string; count: number }[];
  templates: OverviewTemplate[];
  categories: OverviewTemplate[];
  measuredAt: string;
};

export function usersCsv(users: readonly OverviewUser[], plans: readonly Plan[]): string {
  const rows = [
    ["First name", "Last name", "Email", "Phone", "Plan", "Member since", "Contracts", "Activity", "Account status"],
    ...users.map((user) => [user.first, user.last, user.email, user.phone, planByKey(plans, user.plan)?.name ?? user.plan,
      user.memberSince, String(user.contracts), user.status, user.acct]),
  ];
  return rows.map((row) => row.map((value) => {
    // Spreadsheet applications can evaluate formulas even inside a quoted CSV field.
    const safe = /^\s*[=+@\-]|^[\t\r\n]/u.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
}

export type OverviewReport = {
  total: number;
  totalContracts: number;
  generatedUsers: number;
  proCount: number;
  freeCount: number;
  paidUsers: number;
  paidContracts: number;
  mrr: number;
  conversion: number;
  paidContractShare: number;
  neverGenerated: number;
  accounts: { active: number; suspended: number; blocked: number };
  activity: { active: number; idle: number };
  topTemplate: { name: string; uses: number; share: number } | null;
  bestPaid: { name: string; average: number } | null;
  growth: { t0: number; t1: number; last12: number; last90: number; halves: { key: string; count: number }[] };
  series: { year: number; month: number; rev: number }[];
  revDelta: number;
  thisRev: number;
  lastRev: number;
  due30Count: number;
  due30Total: number;
  churn: number;
  cancelling: number;
  ended: number;
  paying: number;
  riskMrr: number;
  lostMrr: number;
  byPlan: { key: string; users: number; contracts: number; mrr: number; color: string }[];
};

function memberTime(iso: string): number {
  return parseStoredDate(iso).getTime();
}

export function overviewReport(
  users: readonly OverviewUser[],
  now: Date,
  plans: readonly Plan[] = BUILTIN_PLANS,
  topTemplate?: OverviewTemplate,
): OverviewReport {
  const total = users.length;
  const totalContracts = users.reduce((sum, user) => sum + (user.contracts || 0), 0);
  const byPlan = plans.map((plan, idx) => {
    const matching = users.filter((user) => user.plan === plan.key);
    const contracts = matching.reduce((sum, user) => sum + (user.contracts || 0), 0);
    return {
      key: plan.key,
      users: matching.length,
      contracts,
      mrr: matching.filter((user) => !sandboxPlanState(user.subState ?? "") && user.subState !== ADMIN_GRANT).length * ovMonthlyValue(plan),
      color: ovPlanColor(plan.key, idx),
      paid: isPaidPlan(plan),
      name: plan.name,
    };
  });
  const paid = byPlan.filter((row) => row.paid);
  const paidUsers = paid.reduce((sum, row) => sum + row.users, 0);
  const paidContracts = paid.reduce((sum, row) => sum + row.contracts, 0);
  const mrr = byPlan.reduce((sum, row) => sum + row.mrr, 0);
  let bestPaid: OverviewReport["bestPaid"] = null;
  for (const row of paid) {
    if (!row.users) continue;
    const average = row.contracts / row.users;
    if (!bestPaid || average > bestPaid.average) bestPaid = { name: row.name, average };
  }
  const sorted = users.slice().sort((a, b) => String(a.memberSince).localeCompare(String(b.memberSince)));
  let t0 = memberTime(sorted[0]?.memberSince ?? "");
  let t1 = memberTime(sorted[sorted.length - 1]?.memberSince ?? "");
  if (Number.isNaN(t0)) t0 = now.getTime();
  if (Number.isNaN(t1) || t1 <= t0) t1 = t0 + 30 * DAY_MS;
  const nowMs = now.getTime();
  const last12 = users.filter((user) => {
    const stamp = memberTime(user.memberSince);
    return !Number.isNaN(stamp) && nowMs - stamp <= 365 * DAY_MS && stamp <= nowMs;
  }).length;
  const last90 = users.filter((user) => {
    const stamp = memberTime(user.memberSince);
    return !Number.isNaN(stamp) && nowMs - stamp <= 90 * DAY_MS && stamp <= nowMs;
  }).length;
  const halves = new Map<string, number>();
  const halfOrder: string[] = [];
  for (const user of sorted) {
    const date = parseStoredDate(user.memberSince);
    if (Number.isNaN(date.getTime())) continue;
    const key = `${date.getFullYear()} H${date.getMonth() < 6 ? 1 : 2}`;
    if (!halves.has(key)) halfOrder.push(key);
    halves.set(key, (halves.get(key) ?? 0) + 1);
  }
  const subs = users.flatMap((user) => {
    const info = subInfo(user, plans, now);
    return info ? [{ info }] : [];
  });
  const cancelling = subs.filter((item) => item.info.state === "cancelled");
  const ended = subs.filter((item) => item.info.state === "ended");
  const active = subs.filter((item) => item.info.state === "active");
  const subBase = active.length + cancelling.length + ended.length;
  const due30 = active.filter((item) => {
    return item.info.nextDate !== null && item.info.nextDate.getTime() - nowMs <= 30 * DAY_MS;
  });
  const series: OverviewReport["series"] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const monthDate = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const rev = subs.reduce(
      (sum, item) => sum + subChargeInMonth(item.info, monthDate.getFullYear(), monthDate.getMonth()),
      0,
    );
    series.push({ year: monthDate.getFullYear(), month: monthDate.getMonth(), rev });
  }
  const thisRev = series[series.length - 1]?.rev ?? 0;
  const lastRev = series[series.length - 2]?.rev ?? 0;
  const activeStatus = users.filter((user) => user.status === "Active").length;
  return {
    total,
    totalContracts,
    generatedUsers: users.filter((user) => (user.contracts || 0) > 0).length,
    proCount: users.filter((user) => user.plan === "pro" || user.plan === "yearly").length,
    freeCount: users.filter((user) => user.plan === "free").length,
    paidUsers,
    paidContracts,
    mrr,
    conversion: ovPct(paidUsers, total),
    paidContractShare: ovPct(paidContracts, totalContracts),
    neverGenerated: users.filter((user) => user.plan === "free" && (user.contracts || 0) === 0).length,
    accounts: {
      active: users.filter((user) => user.acct === "active").length,
      suspended: users.filter((user) => user.acct === "suspended").length,
      blocked: users.filter((user) => user.acct === "blocked").length,
    },
    activity: { active: activeStatus, idle: total - activeStatus },
    topTemplate: topTemplate
      ? { name: topTemplate.name, uses: topTemplate.uses, share: ovPct(topTemplate.uses, totalContracts) }
      : null,
    bestPaid,
    growth: {
      t0,
      t1,
      last12,
      last90,
      halves: halfOrder.map((key) => ({ key, count: halves.get(key) ?? 0 })),
    },
    series,
    revDelta: lastRev ? Math.round(((thisRev - lastRev) / lastRev) * 100) : 0,
    thisRev,
    lastRev,
    due30Count: due30.length,
    due30Total: due30.reduce((sum, item) => sum + item.info.amount, 0),
    churn: subBase ? Math.round(((cancelling.length + ended.length) / subBase) * 100) : 0,
    cancelling: cancelling.length,
    ended: ended.length,
    paying: active.length + cancelling.length,
    riskMrr: cancelling.reduce((sum, item) => sum + item.info.monthly, 0),
    lostMrr: ended.reduce((sum, item) => sum + item.info.monthly, 0),
    byPlan: byPlan.map((row) => ({
      key: row.key,
      users: row.users,
      contracts: row.contracts,
      mrr: row.mrr,
      color: row.color,
    })),
  };
}
