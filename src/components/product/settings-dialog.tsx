"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { CYCLE_META, fmtINR, type CheckoutCycle } from "@/lib/contracts/checkout";
import { fmtMemberSince } from "@/lib/contracts/dates";
import { contractsLeft, FREE_CONTRACT_LIMIT, isPaidPlan, planByKey, tagHex, usageNote, usageRing } from "@/lib/contracts/plans";
import type { Viewer } from "@/lib/contracts/records";
import type { Plan } from "@/lib/contracts/types";
import { DOB_ERROR, validateDateOfBirth } from "@/lib/contracts/validate";

import { BillingPane, SubscriptionManagement, type SubscriptionInfo } from "./billing-dialog";
import { apiJson, errorText } from "./client-api";
import { DeleteAccountControl } from "./deletion-control";
import { Icon } from "./icons";
import { PaymentHistory } from "./payment-history";
import styles from "./settings-dialog.module.css";
import { useModal } from "./use-dialog";

const TABS = { account: "Account", usage: "Usage", plans: "Plans & pricing" };
export type SettingsTab = keyof typeof TABS;

export function SettingsDialog({ open, viewer, plans, cycle, initialTab = "account", onClose, onViewer, onCycle, onToast, onLogout }: {
  open: boolean; viewer: Viewer | null; plans: readonly Plan[]; cycle: CheckoutCycle | null; initialTab?: SettingsTab;
  onClose: () => void; onViewer: (viewer: Viewer) => void; onCycle: (cycle: CheckoutCycle | null) => void;
  onToast: (message: string) => void; onLogout: () => void;
}) {
  const ref = useModal(open);
  const body = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [info, setInfo] = useState<SubscriptionInfo | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { if (open) setTab(initialTab); }, [open, initialTab]);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [open, tab, cycle]);
  const owner = viewer?.id;
  const showBilling = open && Boolean(owner) && (tab === "plans" || cycle !== null);
  useEffect(() => {
    if (!showBilling) return;
    const controller = new AbortController();
    setInfo(null);
    setError("");
    void apiJson<SubscriptionInfo>("/api/v1/billing/subscriptions", { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setInfo(result.data);
      else setError(errorText(result.data, "Your subscription could not be loaded."));
    });
    return () => controller.abort();
  }, [owner, showBilling, refresh]);

  const current = planByKey(plans, viewer?.plan ?? "free");
  const paid = isPaidPlan(current);
  const prepaid = viewer?.subState === "sandbox_prepaid";
  const selected = cycle ? "plans" : tab;
  function choose(next: SettingsTab) { onCycle(null); setTab(next); }

  return <dialog ref={ref} className={"sheet " + styles.sheet} aria-label="Settings" closedby="any" data-dismiss="any"
    onClose={() => { if (open) onClose(); }}>
    <header className={styles.controlRow}>
      <button type="button" className={`${styles.icon} ${styles.close}`} aria-label="Close settings" onClick={onClose}><Icon name="close" /></button>
    </header>
    {open && viewer && <div className={styles.layout} ref={body}>
      <nav className={styles.nav} aria-label="Settings categories">
        {(Object.keys(TABS) as SettingsTab[]).map((key) => <button type="button" key={key} aria-current={selected === key ? "page" : undefined}
          onClick={() => choose(key)}><Icon name={key === "account" ? "users" : key === "usage" ? "overview" : "plans"} />{TABS[key]}</button>)}
      </nav>
      <div className={styles.content}>
        {cycle ? <BillingPane key={cycle} cycle={cycle} plans={plans} allowRenewal={info !== null && !paid && viewer.acct === "active" && viewer.profileComplete && !info.subscription}
          recurring={info?.providers[cycle] ?? []} onBack={() => choose("plans")} />
        : tab === "account" ? <AccountPane key={viewer.id} viewer={viewer} onViewer={onViewer} onToast={onToast} onLogout={onLogout}
          onDeleted={() => { onClose(); router.refresh(); }} />
        : tab === "usage" ? <section className={styles.pane}>
          <div className={styles.block} data-settings-panel><h2>Usage</h2><div className={styles.usageSummary} data-paid={paid}>{paid ? "Pro plan · Unlimited contracts · Advisor included" : `${usageRing(current, viewer.contracts)} · ${viewer.contracts} used`}
            <progress aria-label="Contracts available" value={paid ? 1 : contractsLeft(current, viewer.contracts)} max={paid ? 1 : FREE_CONTRACT_LIMIT} />
            </div>
            <div className={styles.stats}>{[[paid ? "∞" : contractsLeft(current, viewer.contracts), "Contract left"],
              [viewer.contracts, "Used"], [paid ? "Unlimited" : FREE_CONTRACT_LIMIT, paid ? "Plan limit" : "Total on Free plan"]].map(([value, label]) =>
                <div key={label}><b>{value}</b><small>{label}</small></div>)}</div>
            <p>{usageNote(current, viewer.contracts)}</p>
            {viewer.subState === "admin_grant" && <p>Granted by administrator · no payment is scheduled.</p>}
            <button type="button" className={styles.viewPlans} onClick={() => choose("plans")}>{paid ? "View plans & pricing" : "Upgrade — view plans"}</button>
          </div></section>
        : <section className={styles.pane}><div className={styles.block} data-settings-panel><h2>Plans & pricing</h2>
          <PlanExplorer plans={plans} viewer={viewer} canCheckout={info !== null && (!paid || prepaid) && viewer.acct === "active" && viewer.profileComplete && !info.subscription?.url}
            onCycle={onCycle} />
          <p className={styles.small}>At checkout you can pay securely with an available sandbox provider.</p>
          {info && <SubscriptionManagement value={info.subscription} onUpdate={(subscription) => setInfo({ ...info, subscription })} />}
          {!info && !error && <p role="status">Checking subscription…</p>}
          {error && <div className="banner" role="alert">{error} <button type="button" className="btn-quiet" onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>}
          {viewer.subState === "admin_grant" && <p>Granted by administrator · no payment is scheduled.</p>}
          {viewer.paidThrough && viewer.subState !== "admin_grant" && <p>Paid through {fmtMemberSince(viewer.paidThrough)}.</p>}
          <PaymentHistory /></div>
        </section>}
      </div>
    </div>}
  </dialog>;
}

function AccountPane({ viewer, onViewer, onToast, onLogout, onDeleted }: { viewer: Viewer; onViewer: (viewer: Viewer) => void;
  onToast: (message: string) => void; onLogout: () => void; onDeleted: () => void }) {
  const [first, setFirst] = useState(viewer.first);
  const [last, setLast] = useState(viewer.last);
  const [dob, setDob] = useState(viewer.dob);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = [viewer.first, viewer.last].filter(Boolean).join(" ") || viewer.email || "Account";
  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (busy || (viewer.profileComplete && first.trim() === viewer.first && last.trim() === viewer.last)) return;
    const checked = validateDateOfBirth(dob, new Date());
    if (!first.trim() || !last.trim()) return setError("Enter your first and last name.");
    if (!checked.ok) return setError(checked.error || DOB_ERROR);
    setBusy(true); setError("");
    const result = await apiJson<{ viewer: Viewer }>("/api/v1/profile", {
      method: "POST", body: JSON.stringify({ first: first.trim(), last: last.trim(), phone: viewer.phone, dob: checked.iso }),
    });
    setBusy(false);
    if (!result.ok) return setError(errorText(result.data, "The profile was not saved."));
    onViewer(result.data.viewer); onToast("Profile saved.");
  }
  return <section className={styles.pane}>
    <div className={styles.block} data-settings-panel><h2>Account</h2><div className={styles.identity}>
      <span className={styles.avatar}>{(viewer.first[0] || name[0]) + (viewer.last[0] || "")}</span>
      <div><b>{name}</b><small>{viewer.subState === "admin_grant" ? "Granted by administrator" : viewer.plan === "free" ? "Free plan" : "Paid plan"} · {viewer.email}</small></div>
      <button type="button" onClick={onLogout}>Log out</button>
    </div>
    <form onSubmit={save} className={styles.account}>
      <div className={styles.names} onBlur={(event) => {
        if (viewer.profileComplete && !event.currentTarget.contains(event.relatedTarget as Node | null)) void save();
      }}>
        <label>First name<input autoComplete="given-name" value={first} onChange={(event) => setFirst(event.target.value)} required /></label>
        <label>Last name<input autoComplete="family-name" value={last} onChange={(event) => setLast(event.target.value)} required /></label>
      </div>
      <label>Email<input type="email" value={viewer.email} placeholder="—" readOnly /><small>Email can’t be changed here.</small></label>
      <label>Phone number<input type="tel" value={viewer.phone} placeholder="—" readOnly /><small>Phone number can’t be changed here.</small></label>
      {!viewer.profileComplete && <label>Date of birth<input type="date" value={dob} onChange={(event) => setDob(event.target.value)} required /></label>}
      <div className={styles.memberSince}><b>Member since</b><p>{fmtMemberSince(viewer.memberSince)}</p></div>
      {error && <p role="alert">{error}</p>}
      {!viewer.profileComplete && <button type="submit" disabled={busy} className="btn">{busy ? "Saving…" : "Save profile"}</button>}
    </form>
    <div className={styles.deleteRow}><div><b>Delete account</b><p>Permanently delete your account and sign out.</p></div>
      <DeleteAccountControl onDeleted={onDeleted} onToast={onToast} /></div></div>
  </section>;
}

function PlanExplorer({ plans, viewer, canCheckout, onCycle }: {
  plans: readonly Plan[]; viewer: Viewer; canCheckout: boolean; onCycle: (cycle: CheckoutCycle) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(2);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setVisible(query.matches ? 1 : 2);
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const positions = Math.max(1, plans.length - visible + 1);
  function scrollTo(next: number) {
    const element = track.current;
    if (!element || !element.firstElementChild) return;
    const pos = (next + positions) % positions;
    const card = element.children[pos] as HTMLElement;
    element.scrollTo({ left: card.offsetLeft - (element.children[0] as HTMLElement).offsetLeft,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return <div className={styles.explorer}><div className={styles.controls}><small>All plans in one row — use the arrows or dots to explore.</small>
    <button className={styles.icon} type="button" aria-label="Previous plans" onClick={() => scrollTo(index - 1)}><Icon name="back" /></button>
    <button className={styles.icon} type="button" aria-label="Next plans" onClick={() => scrollTo(index + 1)}><span className={styles.next}><Icon name="back" /></span></button>
  </div>
  <div ref={track} className={styles.track} onScroll={(event) => {
    const el = event.currentTarget;
    const max = el.scrollWidth - el.clientWidth;
    setIndex(max > 0 ? Math.round(el.scrollLeft / max * (positions - 1)) : 0);
  }}>
    {plans.map((plan) => {
      const active = viewer.plan === plan.key;
      const cycle = plan.key === "pro" ? "monthly" : plan.key === "yearly" ? "annual" : null;
      const purchasable = cycle && canCheckout && (!active || viewer.subState === "sandbox_prepaid");
      return <article key={plan.key} className={styles.plan} data-active={active} data-paid={Boolean(cycle)}>
        <div className={styles.planTop}><div><div className={styles.planName}>
          {cycle && <span className={styles.crown} aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 16 3 6l5.5 4L12 5l3.5 5L21 6l-2 10H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" /></svg></span>}
          {active && <small className={styles.activeBadge}>Active</small>}
          <b>{plan.key === "pro" ? "Pro" : plan.key === "yearly" ? "Pro Yearly" : plan.name}</b>
          {plan.tag && <small style={{ backgroundColor: tagHex(plan.tagColor) }}>{plan.tag}</small>}</div><p>{plan.desc}</p></div>
          <div className={styles.price}>{fmtINR(plan.price)}<small>{cycle ? "per " + CYCLE_META[cycle].periodWord : plan.period}</small></div>
        </div>
        <ul>{plan.features.map((feature, idx) => <li key={idx}>{feature}</li>)}
          {plan.key === "free" && <><li data-off="true">No legal advisor</li><li data-off="true">No priority support</li></>}</ul>
        {purchasable ? <button type="button" className="btn" onClick={() => onCycle(cycle)}>
          {active ? "Extend prepaid access" : "Upgrade to " + plan.name} · {fmtINR(plan.price)}{CYCLE_META[cycle].per}</button>
          : <span className={styles.planStatus}>{active ? "Current plan" : cycle ? "Unavailable for this account" : plan.key === "free" ? "Free plan" : "Managed plan"}</span>}
      </article>;
    })}
  </div>
  <div className={styles.dots}>{Array.from({ length: positions }, (_, i) => <button type="button" key={i} aria-label={"Show plan position " + (i + 1)}
    aria-current={i === index ? "true" : undefined} onClick={() => scrollTo(i)} />)}</div></div>;
}
