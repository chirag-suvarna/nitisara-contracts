import { ADMIN_GRANT, sandboxPlanState } from "../billing/terms";
import { parseStoredDate } from "./dates";
import { isPaidPlan, planByKey } from "./plans";
import {
  ovMonthlyValue,
  ovPct,
  ovPlanColor,
  subChargeInMonth,
  subInfo,
  type AdminOverviewData,
  type OverviewReport,
  type OverviewTemplate,
  type OverviewUser,
} from "./overview";
import type { Plan } from "./types";

const DAY_MS = 86_400_000;
const LEADER_COUNT = 6;

type PlanCount = { users: number; contracts: number; mrrEligibleUsers: number };
type CohortCount = { total: number; paidUsers: number; totalContracts: number; mrrEligibleUsersByPlan: Map<string, number> };

type OverviewAccumulator = {
  now: Date;
  plans: readonly Plan[];
  total: number;
  totalContracts: number;
  generatedUsers: number;
  proCount: number;
  freeCount: number;
  paidUsers: number;
  paidContracts: number;
  neverGenerated: number;
  accounts: { active: number; suspended: number; blocked: number };
  activityActive: number;
  planCounts: Map<string, PlanCount>;
  firstMemberSince: string | null;
  lastMemberSince: string | null;
  last12: number;
  last90: number;
  halves: Map<string, number>;
  timeline: Map<string, number>;
  cohorts: Map<"all" | "30" | "90" | "365", CohortCount>;
  series: OverviewReport["series"];
  cancelling: number;
  ended: number;
  active: number;
  due30Count: number;
  due30Total: number;
  riskMrr: number;
  lostMrr: number;
  topUsers: OverviewUser[];
  latestUsers: OverviewUser[];
  activeSubscribers: OverviewUser[];
  inactiveSubscribers: OverviewUser[];
};

function emptyCohort(): CohortCount {
  return { total: 0, paidUsers: 0, totalContracts: 0, mrrEligibleUsersByPlan: new Map() };
}

function compareLatest(left: OverviewUser, right: OverviewUser): number {
  return right.memberSince.localeCompare(left.memberSince) || left.id.localeCompare(right.id);
}

function keepTop(list: OverviewUser[], user: OverviewUser, compare: (left: OverviewUser, right: OverviewUser) => number): void {
  list.push(user);
  list.sort(compare);
  if (list.length > LEADER_COUNT) list.pop();
}

export function createOverviewAccumulator(now: Date, plans: readonly Plan[]): OverviewAccumulator {
  return {
    now,
    plans,
    total: 0,
    totalContracts: 0,
    generatedUsers: 0,
    proCount: 0,
    freeCount: 0,
    paidUsers: 0,
    paidContracts: 0,
    neverGenerated: 0,
    accounts: { active: 0, suspended: 0, blocked: 0 },
    activityActive: 0,
    planCounts: new Map(plans.map((plan) => [plan.key, { users: 0, contracts: 0, mrrEligibleUsers: 0 }])),
    firstMemberSince: null,
    lastMemberSince: null,
    last12: 0,
    last90: 0,
    halves: new Map(),
    timeline: new Map(),
    cohorts: new Map([["all", emptyCohort()], ["30", emptyCohort()], ["90", emptyCohort()], ["365", emptyCohort()]]),
    series: Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      return { year: month.getFullYear(), month: month.getMonth(), rev: 0 };
    }),
    cancelling: 0,
    ended: 0,
    active: 0,
    due30Count: 0,
    due30Total: 0,
    riskMrr: 0,
    lostMrr: 0,
    topUsers: [],
    latestUsers: [],
    activeSubscribers: [],
    inactiveSubscribers: [],
  };
}

export function addOverviewUser(accumulator: OverviewAccumulator, user: OverviewUser): void {
  accumulator.total += 1;
  accumulator.totalContracts += user.contracts || 0;
  if (user.contracts > 0) accumulator.generatedUsers += 1;
  if (user.plan === "pro" || user.plan === "yearly") accumulator.proCount += 1;
  if (user.plan === "free") {
    accumulator.freeCount += 1;
    if (!user.contracts) accumulator.neverGenerated += 1;
  }
  if (user.acct in accumulator.accounts) accumulator.accounts[user.acct as keyof typeof accumulator.accounts] += 1;
  if (user.status === "Active") accumulator.activityActive += 1;

  const plan = planByKey(accumulator.plans, user.plan);
  const planCount = accumulator.planCounts.get(user.plan);
  const paid = Boolean(plan && isPaidPlan(plan));
  const mrrEligible = !sandboxPlanState(user.subState ?? "") && user.subState !== ADMIN_GRANT;
  const monthly = plan ? ovMonthlyValue(plan) : 0;
  if (planCount) {
    planCount.users += 1;
    planCount.contracts += user.contracts || 0;
    if (mrrEligible) planCount.mrrEligibleUsers += 1;
  }
  if (paid) {
    accumulator.paidUsers += 1;
    accumulator.paidContracts += user.contracts || 0;
  }

  const stamp = parseStoredDate(user.memberSince).getTime();
  const nowMs = accumulator.now.getTime();
  if (Number.isFinite(stamp)) {
    if (accumulator.firstMemberSince === null || user.memberSince.localeCompare(accumulator.firstMemberSince) < 0) accumulator.firstMemberSince = user.memberSince;
    if (accumulator.lastMemberSince === null || user.memberSince.localeCompare(accumulator.lastMemberSince) > 0) accumulator.lastMemberSince = user.memberSince;
    if (nowMs - stamp <= 365 * DAY_MS && stamp <= nowMs) accumulator.last12 += 1;
    if (nowMs - stamp <= 90 * DAY_MS && stamp <= nowMs) accumulator.last90 += 1;
    const date = parseStoredDate(user.memberSince);
    const half = `${date.getFullYear()} H${date.getMonth() < 6 ? 1 : 2}`;
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    accumulator.halves.set(half, (accumulator.halves.get(half) ?? 0) + 1);
    accumulator.timeline.set(month, (accumulator.timeline.get(month) ?? 0) + 1);
  }

  const inPeriod = (days: number) => Number.isFinite(stamp) && stamp <= nowMs && nowMs - stamp <= days * DAY_MS;
  for (const key of ["all", "30", "90", "365"] as const) {
    if (key !== "all" && !inPeriod(Number(key))) continue;
    const cohort = accumulator.cohorts.get(key);
    if (!cohort) continue;
    cohort.total += 1;
    cohort.totalContracts += user.contracts || 0;
    if (paid) cohort.paidUsers += 1;
    if (plan && mrrEligible) cohort.mrrEligibleUsersByPlan.set(user.plan, (cohort.mrrEligibleUsersByPlan.get(user.plan) ?? 0) + 1);
  }

  const info = subInfo(user, accumulator.plans, accumulator.now);
  if (info) {
    for (const row of accumulator.series) row.rev += subChargeInMonth(info, row.year, row.month);
    if (info.state === "active") {
      accumulator.active += 1;
      if (info.nextDate && info.nextDate.getTime() - nowMs <= 30 * DAY_MS) {
        accumulator.due30Count += 1;
        accumulator.due30Total += info.amount;
      }
      keepTop(accumulator.activeSubscribers, user, (left, right) => left.id.localeCompare(right.id));
    } else if (info.state === "cancelled") {
      accumulator.cancelling += 1;
      accumulator.riskMrr += info.monthly;
      keepTop(accumulator.inactiveSubscribers, user, (left, right) => left.id.localeCompare(right.id));
    } else {
      accumulator.ended += 1;
      accumulator.lostMrr += info.monthly;
      keepTop(accumulator.inactiveSubscribers, user, (left, right) => left.id.localeCompare(right.id));
    }
  }

  keepTop(accumulator.topUsers, user, (left, right) => right.contracts - left.contracts || left.id.localeCompare(right.id));
  keepTop(accumulator.latestUsers, user, compareLatest);
}

function cohortSummary(count: CohortCount, plans: readonly Plan[]): { total: number; paidUsers: number; totalContracts: number; mrr: number; conversion: number } {
  const mrr = plans.reduce((sum, plan) => sum + (count.mrrEligibleUsersByPlan.get(plan.key) ?? 0) * ovMonthlyValue(plan), 0);
  return { total: count.total, paidUsers: count.paidUsers, totalContracts: count.totalContracts, mrr, conversion: ovPct(count.paidUsers, count.total) };
}

export function finishOverviewAccumulator(
  accumulator: OverviewAccumulator,
  topTemplate?: OverviewTemplate,
  templates: OverviewTemplate[] = [],
  categories: OverviewTemplate[] = [],
): AdminOverviewData {
  const { now, plans } = accumulator;
  const byPlan = plans.map((plan, index) => {
    const count = accumulator.planCounts.get(plan.key) ?? { users: 0, contracts: 0, mrrEligibleUsers: 0 };
    return { key: plan.key, users: count.users, contracts: count.contracts, mrr: count.mrrEligibleUsers * ovMonthlyValue(plan), color: ovPlanColor(plan.key, index), paid: isPaidPlan(plan) };
  });
  const paidRows = byPlan.filter((row) => row.paid && row.users > 0);
  let bestPaid: OverviewReport["bestPaid"] = null;
  for (const row of paidRows) {
    const average = row.contracts / row.users;
    if (!bestPaid || average > bestPaid.average) bestPaid = { name: plans.find((plan) => plan.key === row.key)?.name ?? row.key, average };
  }
  const thisRev = accumulator.series.at(-1)?.rev ?? 0;
  const lastRev = accumulator.series.at(-2)?.rev ?? 0;
  let t0 = parseStoredDate(accumulator.firstMemberSince ?? "").getTime();
  let t1 = parseStoredDate(accumulator.lastMemberSince ?? "").getTime();
  if (!Number.isFinite(t0)) t0 = now.getTime();
  if (!Number.isFinite(t1) || t1 <= t0) t1 = t0 + 30 * DAY_MS;
  const report: OverviewReport = {
    total: accumulator.total,
    totalContracts: accumulator.totalContracts,
    generatedUsers: accumulator.generatedUsers,
    proCount: accumulator.proCount,
    freeCount: accumulator.freeCount,
    paidUsers: accumulator.paidUsers,
    paidContracts: accumulator.paidContracts,
    mrr: byPlan.reduce((sum, row) => sum + row.mrr, 0),
    conversion: ovPct(accumulator.paidUsers, accumulator.total),
    paidContractShare: ovPct(accumulator.paidContracts, accumulator.totalContracts),
    neverGenerated: accumulator.neverGenerated,
    accounts: accumulator.accounts,
    activity: { active: accumulator.activityActive, idle: accumulator.total - accumulator.activityActive },
    topTemplate: topTemplate ? { ...topTemplate, share: ovPct(topTemplate.uses, accumulator.totalContracts) } : null,
    bestPaid,
    growth: {
      t0,
      t1,
      last12: accumulator.last12,
      last90: accumulator.last90,
      halves: [...accumulator.halves].sort(([left], [right]) => left.localeCompare(right)).map(([key, count]) => ({ key, count })),
    },
    series: accumulator.series,
    revDelta: lastRev ? Math.round(((thisRev - lastRev) / lastRev) * 100) : 0,
    thisRev,
    lastRev,
    due30Count: accumulator.due30Count,
    due30Total: accumulator.due30Total,
    churn: accumulator.active + accumulator.cancelling + accumulator.ended
      ? Math.round(((accumulator.cancelling + accumulator.ended) / (accumulator.active + accumulator.cancelling + accumulator.ended)) * 100)
      : 0,
    cancelling: accumulator.cancelling,
    ended: accumulator.ended,
    paying: accumulator.active + accumulator.cancelling,
    riskMrr: accumulator.riskMrr,
    lostMrr: accumulator.lostMrr,
    byPlan: byPlan.map(({ key, users, contracts, mrr, color }) => ({ key, users, contracts, mrr, color })),
  };
  const cohorts = {
    all: cohortSummary(accumulator.cohorts.get("all") ?? emptyCohort(), plans),
    "365": cohortSummary(accumulator.cohorts.get("365") ?? emptyCohort(), plans),
    "90": cohortSummary(accumulator.cohorts.get("90") ?? emptyCohort(), plans),
    "30": cohortSummary(accumulator.cohorts.get("30") ?? emptyCohort(), plans),
  };
  const growthTimeline = [...accumulator.timeline].sort(([left], [right]) => left.localeCompare(right))
    .map(([date, count]) => ({ date: `${date}-01`, count }));
  return {
    report,
    cohorts,
    leaders: {
      topUsers: accumulator.topUsers,
      latestUsers: accumulator.latestUsers,
      activeSubscribers: accumulator.activeSubscribers,
      inactiveSubscribers: accumulator.inactiveSubscribers,
    },
    growthTimeline,
    templates,
    categories,
    measuredAt: now.toISOString(),
  };
}
