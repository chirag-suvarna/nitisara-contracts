"use client";

import { useState, type ReactNode } from "react";
import { fmtMemberSince, parseStoredDate } from "@/lib/contracts/dates";
import {
  displayName, initialsOf, overviewReport, ovINR, ovPct, subInfo,
  type AdminOverviewData, type OverviewUser,
} from "@/lib/contracts/overview";
import { planByKey } from "@/lib/contracts/plans";
import { promoStatus } from "@/lib/contracts/promos";
import type { Plan, Promo } from "@/lib/contracts/types";
import { CsvButton } from "./admin-ui";
import { Icon } from "./icons";
import styles from "./admin.module.css";

function Card({ title, sub, children, wide = false, chip }: {
  title: string; sub: string; children: ReactNode; wide?: boolean; chip?: string;
}) {
  return <section className={styles.chart} data-wide={wide || undefined}><header className={styles.head}><div>
    <h3>{title}</h3><p>{sub}</p></div>{chip && <span className={styles.chip}>{chip}</span>}</header>{children}</section>;
}

function Bars({ rows, whole, money = false }: { rows: readonly { name: string; value: number; color?: string }[]; whole?: number; money?: boolean }) {
  const max = whole ?? Math.max(1, ...rows.map((row) => row.value));
  return <div className={styles.bars}>{rows.map((row) => <div key={row.name}>
    <div><span>{row.name}</span><b>{money ? ovINR(row.value) : row.value.toLocaleString("en-IN")}</b></div>
    <span className={styles.track}><i style={{ width: Math.min(100, ovPct(row.value, max)) + "%", background: row.color ?? "var(--accent)" }} /></span>
  </div>)}</div>;
}

function Metrics({ entries }: { entries: readonly (readonly [string, string | number, string?])[] }) {
  return <dl className={styles.metrics}>{entries.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <small>{note}</small>}</div>)}</dl>;
}

function People({ people, value, empty }: { people: readonly OverviewUser[]; value: (user: OverviewUser) => string; empty: string }) {
  if (!people.length) return <p className={styles.zero}>{empty}</p>;
  return <ol className={styles.people}>{people.slice(0, 6).map((user) => {
    const name = displayName(user.first, user.last, true);
    return <li key={user.id}><span className={styles.initials}>{initialsOf(name)}</span>
      <span><b>{name}</b><small>{user.email}</small></span><strong>{value(user)}</strong></li>;
  })}</ol>;
}

function Growth({ users }: { users: readonly OverviewUser[] }) {
  const dates = users.map((user) => parseStoredDate(user.memberSince).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  if (!dates.length) return <p className={styles.zero}>No sign-ups in this dataset.</p>;
  const end = Math.max(dates[dates.length - 1] - dates[0], 1);
  const points = dates.map((date, i) => [32 + 500 * (date - dates[0]) / end, 148 - 128 * (i + 1) / dates.length]);
  const line = points.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ");
  return <svg viewBox="0 0 552 175" role="img" aria-label={dates.length + " cumulative account registrations"} className={styles.growth}>
    {[0, 0.5, 1].map((part) => <g key={part}><line x1="32" x2="532" y1={148 - 128 * part} y2={148 - 128 * part} stroke="var(--line)" />
      <text x="23" y={151 - 128 * part} textAnchor="end">{Math.round(dates.length * part)}</text></g>)}
    <polygon points={"32,148 " + line + " " + points[points.length - 1][0] + ",148"} fill="var(--accent)" opacity=".13" />
    <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="3" />
    {points.filter((_, index) => index === points.length - 1 || index % Math.max(1, Math.ceil(points.length / 16)) === 0).map(([x,y], index) =>
      <circle key={index} cx={x} cy={y} r="3" fill="var(--accent)" />)}
    <text x="32" y="170">{fmtMemberSince(new Date(dates[0]).toISOString())}</text>
    <text x="532" y="170" textAnchor="end">{fmtMemberSince(new Date(dates[dates.length - 1]).toISOString())}</text>
  </svg>;
}

export function AdminAnalytics({ data, plans, promos, onNavigate, onBrowse }: {
  data: AdminOverviewData; plans: readonly Plan[]; promos: readonly Promo[];
  onNavigate: (target: "users" | "plans" | "promos") => void; onBrowse: () => void;
}) {
  const [days, setDays] = useState(0);
  const { report: r, users } = data;
  const now = new Date(data.measuredAt);
  const today = data.measuredAt.slice(0, 10);
  const soon = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  const cohort = days ? overviewReport(users.filter((user) => {
    const stamp = parseStoredDate(user.memberSince).getTime();
    return stamp <= now.getTime() && stamp >= now.getTime() - days * 86_400_000;
  }), now, plans) : r;
  const period = days === 365 ? "Last 12 months" : days ? "Last " + days + " days" : "All time";
  const planName = (key: string) => planByKey(plans, key)?.name ?? key;
  const subscriptions = users.map((user) => ({ user, info: subInfo(user, plans, now) }));
  const active = subscriptions.filter((row) => row.info?.state === "active");
  const inactive = subscriptions.filter((row) => row.info?.state === "cancelled" || row.info?.state === "ended");
  const promosToCheck = promos.filter((promo) => {
    const status = promoStatus(promo, today).key;
    return status === "usedup" || status === "scheduled" || (status === "live" && !!promo.expiresAt && promo.expiresAt <= soon);
  });
  const attention: { count: number; label: string; button: string; to: "users" | "plans" | "promos" }[] = [
    { count: r.accounts.suspended + r.accounts.blocked, label: "suspended or blocked accounts", button: "Review accounts", to: "users" },
    { count: r.neverGenerated, label: "free accounts with no contracts", button: "View users", to: "users" },
    { count: r.cancelling, label: "subscriptions set to cancel", button: "View users", to: "users" },
    { count: r.activity.idle, label: "idle accounts", button: "View users", to: "users" },
    { count: promosToCheck.length, label: "promo codes to review", button: "Review promos", to: "promos" },
    { count: r.byPlan.filter((row) => row.users === 0).length, label: "plans with no users", button: "Open plans", to: "plans" },
  ].filter((row) => row.count > 0) as typeof attention;
  let fraction = 0;
  const slices = r.byPlan.filter((row) => row.users).map((row) => {
    const start = fraction;
    fraction += row.users / r.total * 100;
    return row.color + " " + start + "% " + fraction + "%";
  });
  const activeRow = (user: OverviewUser) => {
    const si = subInfo(user, plans, now);
    return si?.nextDate ? ovINR(si.amount) + " · " + fmtMemberSince(si.nextDate.toISOString()) : planName(user.plan);
  };
  return <>
    <header className={styles.head}><div><h2>Overview — data analysis</h2>
      <p>Charts and breakdowns calculated from your users, plans, subscriptions, promo codes and saved contracts.</p>
    </div><span className={styles.chip}>{r.total} users analysed</span></header>
    <div className={styles.toolbar}><div role="group" aria-label="Overview period" className={styles.segment}>
      {([["All time", 0], ["12 months", 365], ["90 days", 90], ["30 days", 30]] as const).map(([label, d]) =>
        <button type="button" key={d} aria-pressed={d === days} onClick={() => setDays(d)}>{label}</button>)}</div>
      <small>{days ? "Accounts joined in the " + period.toLowerCase() : "Showing all accounts, all time"}</small>
      <CsvButton users={users} plans={plans} /></div>
    <div className={styles.cohort}><h3>{period} — cohort summary</h3><p>{days ? "Accounts whose member-since date falls in this window" : "Every account in this dataset"}</p>
      <Metrics entries={[["New sign-ups", cohort.total, ovPct(cohort.total, r.total) + "% of all accounts"],
        ["Paid in cohort", cohort.paidUsers, cohort.conversion + "% cohort conversion"], ["Contracts by cohort", cohort.totalContracts],
        ["Est. revenue · cohort", ovINR(cohort.mrr) + " / mo", "Excludes sandbox payments"]]} /></div>
    <div className={styles.insights}>
      {[[r.conversion + "% paid conversion", r.paidUsers + " paid users generated " + r.paidContracts + " contracts.", "users"],
        [r.topTemplate ? r.topTemplate.name + " leads" : "Most generated template", r.topTemplate ? r.topTemplate.uses + " generations · " + r.topTemplate.share + "% of saved contracts." : "No saved contracts yet.", "templates"],
        [r.bestPaid ? r.bestPaid.name + " users are the most active" : "Paid-plan activity", r.bestPaid ? r.bestPaid.average.toFixed(1) + " contracts per account." : "No paid-plan users yet.", "overview"]].map(([title, sub, icon]) =>
          <div key={title}><Icon name={icon} /><span><b>{title}</b><small>{sub}</small></span></div>)}
    </div>
    <div className={styles.grid}>
      <Card title="Needs attention" sub="Accounts, plans and promos that want a decision from you." chip={attention.length + " signals"}>
        {attention.length ? attention.map((row) => <div key={row.label} className={styles.detail}><span>{row.count} {row.label}</span><button type="button" className={styles.control} onClick={() => onNavigate(row.to)}>{row.button}</button></div>) : <p>Everything looks healthy.</p>}</Card>
      <Card title="Conversion funnel" sub="How accounts move from sign-up to generating and paying." chip={r.conversion + "% paid"}>
        <Bars whole={r.total} rows={[{ name: "Registered users", value: r.total }, { name: "Generated a contract", value: users.filter((u) => u.contracts > 0).length, color: "var(--blue)" }, { name: "On a paid plan", value: r.paidUsers, color: "var(--green)" }]} /></Card>
      <Card title="User growth" sub="Total registered users over time, from each account’s member-since date." wide>
        <Growth users={users} /><Bars rows={r.growth.halves.map((half) => ({ name: half.key, value: half.count }))} /><p>{r.growth.last12} joined in the last 12 months · {r.growth.last90} in the last 90 days</p></Card>
      <Card title="Plan mix" sub="Share of users on each plan." chip={plans.length + " plans"}><div className={styles.mix}>
        <div className={styles.donut} role="img" aria-label={"Plan mix across " + r.total + " accounts"} style={{ background: slices.length ? "conic-gradient(" + slices.join(",") + ")" : "var(--line)" }}><b>{r.total}</b></div>
        <div>{r.byPlan.map((row) => <div className={styles.detail} key={row.key}><span><i style={{ background: row.color }} />{planName(row.key)}</span><b>{row.users} · {ovPct(row.users, r.total)}%</b></div>)}</div></div></Card>
      <Card title="Revenue analysis" sub="Estimated from current plans. Yearly plans count per month. Sandbox payments are excluded.">
        <Metrics entries={[["Monthly recurring value", ovINR(r.mrr)], ["Annual run rate", ovINR(r.mrr * 12)]]} />
        <Bars money rows={r.byPlan.map((row) => ({ name: planName(row.key), value: row.mrr, color: row.color }))} /></Card>
      <Card title="Monthly revenue" sub="Estimated subscription value by billing month across the last six months." wide>
        <Metrics entries={[["This month", ovINR(r.thisRev)], ["Last month", ovINR(r.lastRev)], ["Change", r.revDelta + "%"], ["Due in 30 days", ovINR(r.due30Total)]]} />
        <div className={styles.columns}>{r.series.map((row) => <div key={row.year + "-" + row.month}><strong>{ovINR(row.rev)}</strong>
          <span><i style={{ height: ovPct(row.rev, Math.max(1, ...r.series.map((item) => item.rev))) + "%" }} /></span>
          <small>{new Date(row.year, row.month).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })}</small></div>)}</div></Card>
      <Card title="Paying subscribers" sub="Running non-sandbox subscriptions and their estimated upcoming deduction." chip={active.length + " active"}>
        <People people={active.map((row) => row.user)} value={activeRow} empty="No paying subscribers yet." /></Card>
      <Card title="Cancellations & churn" sub="Subscriptions set to cancel and subscriptions that have already ended.">
        <Metrics entries={[["Cancelling", r.cancelling], ["Ended", r.ended], ["Churn", r.churn + "%"], ["Monthly value at risk", ovINR(r.riskMrr)]]} />
        <People people={inactive.map((row) => row.user)} value={(u) => u.subState ?? ""} empty="No cancelled subscriptions." /></Card>
      <Card title="Contracts by plan" sub="Saved contracts split by each owner’s current plan.">
        <Bars rows={r.byPlan.map((row) => ({ name: planName(row.key), value: row.contracts, color: row.color }))} /></Card>
      <Card title="Account health" sub="Account status set by you, plus how active each account is.">
        <Bars whole={r.total} rows={[{ name: "Active accounts", value: r.accounts.active, color: "var(--green)" },
          { name: "Suspended", value: r.accounts.suspended, color: "var(--amber)" }, { name: "Blocked", value: r.accounts.blocked, color: "var(--rose)" }]} />
        <p>{r.activity.active} recently active · {r.activity.idle} idle</p></Card>
      <Card title="Most generated templates" sub="Top templates by saved generations across these accounts." wide>
        {data.templates.length ? <Bars rows={data.templates.map((item) => ({ name: item.name, value: item.uses }))} /> : <p>No templates generated yet.</p>}</Card>
      <Card title="Generations by category" sub="Template generations grouped by category.">
        {data.categories.length ? <Bars rows={data.categories.map((item) => ({ name: item.name, value: item.uses }))} /> : <p>No category activity yet.</p>}</Card>
      <Card title="Top users & latest sign-ups" sub="Heaviest contract generators and newest accounts." wide>
        <div className={styles.pair}><div><h4>Top users</h4><People people={[...users].sort((a,b) => b.contracts-a.contracts)} value={(u) => String(u.contracts)} empty="No accounts yet." /></div>
          <div><h4>Latest sign-ups</h4><People people={[...users].sort((a,b) => b.memberSince.localeCompare(a.memberSince))} value={(u) => fmtMemberSince(u.memberSince)} empty="No sign-ups yet." /></div></div></Card>
      <Card title="Promo codes" sub="Live status and usage of every discount code.">{promos.map((promo) => <div className={styles.detail} key={promo.code}>
        <b>{promo.code}</b><span>{promoStatus(promo, today).label} · {promo.uses} uses</span></div>)}
        <h4>Quick actions</h4><div className={styles.actions}><button type="button" className={styles.primary} onClick={() => onNavigate("users")}>View all users</button>
          <button type="button" className={styles.control} onClick={onBrowse}>Browse templates</button></div></Card>
    </div>
  </>;
}
