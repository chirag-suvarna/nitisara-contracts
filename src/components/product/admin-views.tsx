"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ovPct, type AdminOverviewData } from "@/lib/contracts/overview";
import type { ServiceState } from "@/lib/contracts/records";
import type { Plan, Promo } from "@/lib/contracts/types";
import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import { AdminAnalytics } from "./admin-overview";
import { AdminAccess } from "./admin-access";
import { AdminUsers } from "./admin-users";
import { AdminCatalogue } from "./admin-catalogue";
import styles from "./admin.module.css";

export type AdminDestination = "admin-overview" | "admin-users" | "admin-plans" | "admin-contracts" | "admin-reviews" | "admin-access";

export function AdminPanel({ view, store, plans, onPlans, onToast, onNavigate, onBrowse, children }: {
  view: string; store: ServiceState; plans: readonly Plan[]; onPlans: (value: Plan[]) => void;
  onToast: (message: string) => void; onNavigate: (view: AdminDestination) => void; onBrowse: () => void; children?: ReactNode;
}) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [error, setError] = useState("");
  const [generation, setGeneration] = useState(0);
  const [promoTab, setPromoTab] = useState(false);
  const refresh = useCallback(() => setGeneration((value) => value + 1), []);

  useEffect(() => {
    if (store !== "ready") return;
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" } as const;
    async function read() {
      const [overview, planResult, promoResult] = await Promise.all([
        apiJson<AdminOverviewData>("/api/v1/admin/overview", options),
        apiJson<{ plans: Plan[] }>("/api/v1/admin/plans", options),
        apiJson<{ promos: Promo[] }>("/api/v1/admin/promos", options),
      ]);
      if (controller.signal.aborted) return;
      const failed = [overview, planResult, promoResult].find((item) => !item.ok);
      if (failed && !failed.ok) { setError(errorText(failed.data, "Could not load the admin panel.")); return; }
      if (overview.ok && planResult.ok && promoResult.ok) {
        setData(overview.data);
        setPromos(promoResult.data.promos);
        onPlans(planResult.data.plans);
        setError("");
      }
    }
    void read();
    return () => controller.abort();
  }, [store, generation, view, onPlans]);

  const r = data?.report;
  const freeWithoutContracts = data?.users.filter((user) => user.plan === "free" && !user.contracts).length ?? 0;
  const stats = [
    { label: "Total users", value: r?.total, note: r ? `${r.growth.last12} ${r.growth.last12 === 1 ? "account" : "accounts"} joined in the last 12 months` : "Registered accounts", detail: r ? r.growth.last90 ? `+${r.growth.last90} in last 90 days` : "No new sign-ups in 90 days" : "", icon: "users", to: "admin-users", progress: r ? ovPct(r.growth.last12, r.total) : 0, color: "var(--accent)" },
    { label: "Pro users", value: r?.proCount, note: r?.total ? `${ovPct(r.proCount, r.total)}% of all users · paid plans` : "On Pro / Pro Yearly", detail: r ? `${ovPct(r.proCount, r.total)}% conversion` : "", icon: "plans", to: "admin-plans", progress: r ? ovPct(r.proCount, r.total) : 0, color: "var(--green)" },
    { label: "Free users", value: r?.freeCount, note: r?.total ? `${ovPct(r.freeCount, r.total)}% of all users · not yet upgraded` : "On the Free plan", detail: r ? freeWithoutContracts ? `${freeWithoutContracts} never generated` : "All have generated" : "", icon: "admin", to: "admin-users", progress: r ? ovPct(r.freeCount, r.total) : 0, color: "var(--ink-3)" },
    { label: "Contracts generated", value: r?.totalContracts, note: r ? `Average ${(r.total ? r.totalContracts / r.total : 0).toFixed(1)} per user` : "Saved contracts across accounts", detail: r ? r.totalContracts ? `${r.paidContractShare}% from paid users` : "No contracts yet" : "", icon: "templates", to: "admin-contracts", progress: r?.paidContractShare ?? 0, color: "var(--blue)" },
  ] as const;
  const unavailable = store !== "ready" ? (store === "off" ? "The document store is not configured." : "The document store is unavailable.") : error;
  return (
    <section className={styles.panel} aria-labelledby="admin-heading">
      <header className={styles.adminHead}>
        <div><h1 id="admin-heading">Admin Panel</h1><p>Dashboard for your contract platform — users, plans, contracts and billing at a glance. You land here after login.</p></div>
        <span className={styles.live}><i aria-hidden="true" />Admin · Live overview</span>
      </header>
      <div className={styles.stats} role="group" aria-label="Admin summary">
        {stats.map((stat) => <button type="button" key={stat.label} className={styles.stat} data-accent={stat.label === "Total users" || undefined} aria-label={`${stat.label} — open ${stat.to === "admin-contracts" ? "Contracts" : stat.to === "admin-plans" ? "Plans" : "Users"}`} onClick={() => onNavigate(stat.to)}>
          <span className={styles.statTitle}>{stat.label}<Icon name={stat.icon} /></span>
          <b>{stat.value == null ? "—" : stat.value.toLocaleString("en-IN")}</b>
          <span>{stat.note}</span><small>{stat.detail}</small>
          <span className={styles.track} aria-hidden="true"><i style={{ width: stat.progress + "%", background: stat.color }} /></span>
        </button>)}
      </div>
      <div className={styles.pane}>
        {unavailable && <p role="alert" className="banner" data-tone="bad">{unavailable} {store === "ready" && <button type="button" onClick={refresh}>Try again</button>}</p>}
        {data?.truncated && <p className="note">The dashboard and CSV include the first {data.users.length.toLocaleString("en-IN")} accounts.</p>}
        {view === "admin-access" ? <AdminAccess /> : view === "admin-contracts" || view === "admin-reviews" ? children : !data || unavailable ? (!unavailable && <p role="status">Loading admin panel…</p>) :
          view === "admin-overview" ? <AdminAnalytics data={data} plans={plans} promos={promos} onBrowse={onBrowse}
            onNavigate={(to) => { setPromoTab(to === "promos"); onNavigate(to === "users" ? "admin-users" : "admin-plans"); }} /> :
          view === "admin-users" ? <AdminUsers users={data.users} plans={plans} refresh={refresh} onToast={onToast} /> :
          view === "admin-plans" ? <AdminCatalogue plans={plans} promos={promos} usage={data.report.byPlan} onPlans={onPlans}
            onPromos={setPromos} onToast={onToast} promoTab={promoTab} onTab={setPromoTab} refresh={refresh} /> :
          null}
      </div>
    </section>
  );
}
