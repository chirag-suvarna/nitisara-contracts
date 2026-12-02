"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type TouchEvent } from "react";
import { useRouter } from "next/navigation";

import { CYCLE_META, fmtINR, type CheckoutCycle } from "@/lib/contracts/checkout";
import { fmtMemberSince } from "@/lib/contracts/dates";
import { contractsLeft, isPaidPlan, planAllowance, planByKey, usageNote, usageRing } from "@/lib/contracts/plans";
import { nameDraftState } from "@/lib/contracts/settings";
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
  const content = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | null>(null);
  const confirmLogoutButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [info, setInfo] = useState<SubscriptionInfo | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [toast, setToast] = useState("");
  const [scrollState, setScrollState] = useState({ canScroll: false, atBottom: true });
  const [usageBarVisible, setUsageBarVisible] = useState(false);
  useEffect(() => { if (open) setTab(initialTab); }, [open, initialTab]);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [open, tab, cycle]);
  useEffect(() => {
    if (tab !== "usage" || usageBarVisible) return;
    const timer = window.setTimeout(() => setUsageBarVisible(true), 60);
    return () => window.clearTimeout(timer);
  }, [tab, usageBarVisible]);
  useEffect(() => {
    if (logoutConfirm) confirmLogoutButton.current?.focus();
  }, [logoutConfirm]);
  useEffect(() => () => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
  }, []);
  useEffect(() => {
    const element = content.current;
    if (!open || !element) {
      setScrollState({ canScroll: false, atBottom: true });
      return;
    }
    const scrollElement: HTMLDivElement = element;

    function updateScrollState() {
      const canScroll = scrollElement.scrollHeight > scrollElement.clientHeight + 8;
      const atBottom = !canScroll || scrollElement.scrollTop + scrollElement.clientHeight >= scrollElement.scrollHeight - 8;
      setScrollState((current) => current.canScroll === canScroll && current.atBottom === atBottom
        ? current
        : { canScroll, atBottom });
    }

    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(scrollElement);
    if (scrollElement.firstElementChild) resizeObserver.observe(scrollElement.firstElementChild);
    const mutationObserver = new MutationObserver(updateScrollState);
    mutationObserver.observe(scrollElement, { childList: true, subtree: true, characterData: true });
    scrollElement.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    updateScrollState();
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      scrollElement.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [open, tab, cycle]);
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
  const currentName = current?.name ?? "Free";
  const paid = isPaidPlan(current);
  const allowance = planAllowance(current);
  const unlimited = !Number.isFinite(allowance);
  const currentPlanHeading = current?.key === "pro" || current?.key === "yearly" ? "Pro plan" : `${currentName} plan`;
  const advisorIncluded = current?.features.some((feature) => /advisor/i.test(feature)) ?? false;
  const usageSummary = unlimited
    ? `Unlimited contracts${advisorIncluded ? " · Legal advisor included" : ""}`
    : usageRing(current, viewer?.contracts ?? 0);
  const left = viewer ? contractsLeft(current, viewer.contracts) : 0;
  const contractsUsed = viewer?.contracts ?? 0;
  const usagePercent = unlimited ? 100 : allowance > 0 ? Math.min(100, contractsUsed / allowance * 100) : 0;
  const prepaid = viewer?.subState === "sandbox_prepaid";
  const selected = cycle ? "plans" : tab;
  function choose(next: SettingsTab) { onCycle(null); setTab(next); }
  function showSettingsToast(message: string) {
    setToast(message);
    onToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }
  function dismissLogoutConfirmation() {
    setLogoutConfirm(false);
    window.requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>("[data-settings-logout]")?.focus());
  }
  function confirmLogout() {
    setLogoutConfirm(false);
    onLogout();
  }
  const accountName = viewer ? [viewer.first, viewer.last].filter(Boolean).join(" ") || viewer.email || "Account" : "Account";
  const avatarInitials = viewer
    ? ((viewer.first[0] || accountName[0] || "A") + (viewer.last[0] || "")).toUpperCase()
    : "A";
  const accountPlanLabel = viewer?.subState === "admin_grant"
    ? `${currentName} · Granted by administrator`
    : viewer?.subState === "sandbox_prepaid"
      ? `${currentName} · Prepaid access`
      : viewer?.plan === "free" ? "Free plan" : `${currentName} plan`;
  const emptyPaymentText = viewer?.subState === "admin_grant"
    ? `Your ${currentName} plan was granted by an administrator, so no payment is scheduled and there are no receipts to download.`
    : "There are no receipts to download yet.";

  return <dialog ref={ref} className={"sheet " + styles.sheet} aria-label="Settings" closedby="any" data-dismiss="any"
    onCancel={(event) => { if (logoutConfirm) { event.preventDefault(); dismissLogoutConfirmation(); } }}
    onClose={() => { if (open) onClose(); }}>
    <header className={styles.controlRow}>
      <button type="button" className={`${styles.icon} ${styles.close}`} aria-label="Close settings" onClick={onClose}><Icon name="close" /></button>
    </header>
    {open && viewer && <div className={styles.layout} data-settings-layout>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeading}>
          <p className={styles.sidebarTitle}>Settings</p>
          <p className={styles.sidebarSubtitle}>Your account, usage and plan.</p>
        </div>
        <nav className={styles.nav} aria-label="Settings sections">
          {(Object.keys(TABS) as SettingsTab[]).map((key) => <button type="button" key={key} aria-current={selected === key ? "page" : undefined}
            onClick={() => choose(key)}><Icon name={key === "account" ? "user" : key === "usage" ? "overview" : "plans"} />{TABS[key]}</button>)}
        </nav>
        <div className={styles.sidebarFoot}>
        <div className={styles.miniUser}>
            <span className={styles.avatarSmall} aria-hidden="true">{avatarInitials}</span>
          <span className={styles.miniWho}><b>{accountName}</b><span>{accountPlanLabel}</span></span>
          </div>
        </div>
      </aside>
      <section className={styles.content} ref={content} data-settings-content>
        {cycle ? <BillingPane key={cycle} cycle={cycle} plans={plans} allowRenewal={info !== null && !paid && viewer.acct === "active" && viewer.profileComplete && !info.subscription}
          recurring={info?.providers[cycle] ?? []} onBack={() => choose("plans")} />
        : tab === "account" ? <AccountPane key={viewer.id} viewer={viewer} accountPlanLabel={accountPlanLabel} onViewer={onViewer}
          onToast={showSettingsToast} onLogout={() => setLogoutConfirm(true)}
          onDeleted={() => { onClose(); router.refresh(); }} />
        : tab === "usage" ? <section className={styles.pane} aria-labelledby="usage-heading">
          <div className={styles.panelHead}><div><h1 id="usage-heading">Usage</h1><p>What your plan includes, and how much you’ve used.</p></div></div>
          <div className={styles.planBanner}>
            <div className={styles.bannerTop}><h2>{currentPlanHeading}</h2><span>Current plan</span></div>
            <p>{usageSummary}</p>
            <div className={styles.usageTrack} aria-hidden="true"><i style={{ width: `${usageBarVisible ? usagePercent : 0}%` }} /></div>
          </div>
          <div className={styles.stats}>{[[unlimited ? "∞" : left, "Contracts left"],
            [viewer.contracts, "Contracts created"], [unlimited ? "Unlimited" : allowance, "Plan limit"]].map(([value, label]) =>
              <div key={label}><b>{value}</b><span>{label}</span></div>)}</div>
          <p className={styles.usageNote}>{usageNote(current, viewer.contracts)}
            {viewer.subState === "admin_grant" && <><br /><span className={styles.usageSub}>Granted by administrator · no payment is scheduled.</span></>}
            {viewer.paidThrough && viewer.subState !== "admin_grant" && <><br /><span className={styles.usageSub}>Paid through {fmtMemberSince(viewer.paidThrough)}.</span></>}
          </p>
          <button type="button" className={styles.viewPlans} onClick={() => choose("plans")}>View plans &amp; pricing</button>
        </section>
        : <section className={styles.pane} aria-label="Plans and pricing">
          <PlanExplorer plans={plans} viewer={viewer} canCheckout={info !== null && (!paid || prepaid) && viewer.acct === "active" && viewer.profileComplete && !info.subscription?.url}
            onCycle={onCycle} />
          <p className={styles.checkoutNote}>At checkout you can pay securely with an available sandbox provider.</p>
          {info && <SubscriptionManagement value={info.subscription} onUpdate={(subscription) => setInfo({ ...info, subscription })} />}
          {!info && !error && <p role="status">Checking subscription…</p>}
          {error && <div className="banner" role="alert">{error} <button type="button" className="btn-quiet" onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>}
          {viewer.subState === "admin_grant" && <p>Granted by administrator · no payment is scheduled.</p>}
          {viewer.paidThrough && viewer.subState !== "admin_grant" && <p>Paid through {fmtMemberSince(viewer.paidThrough)}.</p>}
          <PaymentHistory emptyText={emptyPaymentText} />
        </section>}
      </section>
      {scrollState.canScroll && !scrollState.atBottom && <div className={styles.scrollFade} aria-hidden="true" />}
      {scrollState.canScroll && !scrollState.atBottom && <div className={styles.scrollHint} aria-hidden="true">
        Scroll <svg viewBox="0 0 24 24" fill="none"><path d="M12 4v16m0 0 6-6m-6 6-6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>}
    </div>}
    {logoutConfirm && viewer && <div className={styles.confirm} role="alertdialog" aria-modal="true" aria-labelledby="logout-confirm-title"
      aria-describedby="logout-confirm-description"
      onClick={(event) => { if (event.target === event.currentTarget) dismissLogoutConfirmation(); }}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        const first = buttons.item(0);
        const last = buttons.item(buttons.length - 1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}>
      <div className={styles.confirmBox}>
        <div className={styles.confirmIcon}><Icon name="logout" /></div>
        <h2 id="logout-confirm-title">Log out of Nitisara?</h2>
        <p id="logout-confirm-description">You can sign back in any time with {viewer.email || "your account email"}. Your contracts and drafts stay saved on your account.</p>
        <div className={styles.confirmActions}>
          <button type="button" className={styles.buttonGhost} onClick={dismissLogoutConfirmation}>Cancel</button>
          <button ref={confirmLogoutButton} type="button" className={styles.buttonPine} onClick={confirmLogout}>Log out</button>
        </div>
      </div>
    </div>}
    {open && toast && <div className={styles.toast} role="status">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4.5 12.5 5.5 5.5L19.5 6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span>{toast}</span>
    </div>}
  </dialog>;
}

function AccountPane({ viewer, accountPlanLabel, onViewer, onToast, onLogout, onDeleted }: { viewer: Viewer; accountPlanLabel: string;
  onViewer: (viewer: Viewer) => void; onToast: (message: string) => void; onLogout: () => void; onDeleted: () => void }) {
  const [first, setFirst] = useState(viewer.first);
  const [last, setLast] = useState(viewer.last);
  const [dob, setDob] = useState(viewer.dob);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = [viewer.first, viewer.last].filter(Boolean).join(" ") || viewer.email || "Account";
  const initials = ((viewer.first[0] || name[0] || "A") + (viewer.last[0] || "")).toUpperCase();
  const nameDraft = nameDraftState(viewer.first, viewer.last, first, last);
  const dirty = nameDraft.isDirty;
  useEffect(() => {
    setFirst(viewer.first);
    setLast(viewer.last);
    setDob(viewer.dob);
    setError("");
  }, [viewer.first, viewer.last, viewer.dob]);
  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (busy || (viewer.profileComplete && !dirty)) return;
    const checked = validateDateOfBirth(dob, new Date());
    if (!nameDraft.isValid) return setError("Enter your first and last name.");
    if (!checked.ok) return setError(checked.error || DOB_ERROR);
    setBusy(true); setError("");
    const result = await apiJson<{ viewer: Viewer }>("/api/v1/profile", {
      method: "POST", body: JSON.stringify({ first: nameDraft.first, last: nameDraft.last, phone: viewer.phone, dob: checked.iso }),
    });
    setBusy(false);
    if (!result.ok) return setError(errorText(result.data, "The profile was not saved."));
    onViewer(result.data.viewer); onToast("Name updated.");
  }
  return <section className={styles.pane} aria-labelledby="account-heading">
    <header className={`${styles.panelHead} ${styles.accountHead}`}>
      <div><h1 id="account-heading">Account</h1><p>Your profile and sign-in details.</p></div>
      <button type="button" className={styles.logout} data-settings-logout onClick={onLogout}><Icon name="logout" />Log out</button>
    </header>

    <div className={`${styles.block} ${styles.profileCard}`}>
      <div className={styles.identity}>
        <span className={styles.avatar}>{initials}</span>
        <div className={styles.profileWho}>
          <b>{name}</b>
          <span>{viewer.email}</span>
            <span className={styles.badge}>{accountPlanLabel}</span>
        </div>
      </div>
    </div>

    <form onSubmit={save} className={`${styles.block} ${styles.nameCard}`}>
      <h3>Your name</h3>
      <p className={styles.hint}>This is how your name appears on your contracts.</p>
      <div className={styles.fieldGrid}>
        <label className={styles.field}><span>First name</span><input autoComplete="given-name" value={first}
          onChange={(event) => setFirst(event.target.value)} required /></label>
        <label className={styles.field}><span>Last name</span><input autoComplete="family-name" value={last}
          onChange={(event) => setLast(event.target.value)} required /></label>
      </div>
      {!viewer.profileComplete && <label className={styles.field}><span>Date of birth</span><input type="date" value={dob}
        onChange={(event) => setDob(event.target.value)} required /></label>}
      {error && <p className={styles.formError} role="alert">{error}</p>}
      {viewer.profileComplete && <div className={`${styles.savebar} ${dirty ? styles.savebarVisible : ""}`} aria-live="polite">
        <span>You have unsaved changes.</span>
        <span className={styles.saveActions}>
          <button type="button" className={styles.buttonGhost} onClick={() => { setFirst(viewer.first); setLast(viewer.last); setError(""); }}>Discard</button>
          <button type="submit" className={styles.buttonPine} disabled={busy || !nameDraft.isValid}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </span>
      </div>}
      {!viewer.profileComplete && <button type="submit" className={styles.buttonPine} disabled={busy || !nameDraft.isValid}>
        {busy ? "Saving…" : "Save profile"}
      </button>}
    </form>

    <div className={styles.block}>
      <h3>Sign-in details</h3>
      <p className={styles.hint}>These come from how you signed in, so they can’t be changed here.</p>
      <div className={styles.rows}>
        <div className={styles.row}>
          <span className={styles.rowLabel}><Icon name="lock" />Email</span>
          <span className={styles.rowValue}><b>{viewer.email || "Not added"}</b><span>Used to sign in</span></span>
        </div>
        <div className={styles.row}>
          <span className={styles.rowLabel}><Icon name="lock" />Phone number</span>
          <span className={styles.rowValue}><b>{viewer.phone || "Not added"}</b><span>{viewer.phone ? "Added to this account" : "No phone on this account"}</span></span>
        </div>
        <div className={`${styles.row} ${styles.rowLast}`}>
          <span className={styles.rowLabel}><Icon name="calendar" />Member since</span>
          <span className={styles.rowValue}><b>{fmtMemberSince(viewer.memberSince)}</b></span>
        </div>
      </div>
    </div>

    <div className={`${styles.block} ${styles.danger}`}>
      <div className={styles.dangerFlex}>
        <div><h3>Delete account</h3><p className={styles.hint}>Permanently delete your account and sign out. This can’t be undone.</p></div>
        <DeleteAccountControl onDeleted={onDeleted} onToast={onToast} />
      </div>
    </div>
  </section>;
}

function PlanExplorer({ plans, viewer, canCheckout, onCycle }: {
  plans: readonly Plan[]; viewer: Viewer; canCheckout: boolean; onCycle: (cycle: CheckoutCycle) => void;
}) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(2);
  const touchStartX = useRef<number | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const update = () => {
      const nextVisible = query.matches ? 1 : 2;
      setVisible(nextVisible);
      setIndex((current) => Math.min(current, Math.max(0, plans.length - nextVisible)));
    };
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [plans.length]);
  const positions = Math.max(1, plans.length - visible + 1);
  function moveTo(next: number) { setIndex(Math.max(0, Math.min(next, positions - 1))); }
  function onTouchStart(event: TouchEvent<HTMLDivElement>) { touchStartX.current = event.changedTouches[0]?.clientX ?? null; }
  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStartX.current;
    touchStartX.current = null;
    if (start === null) return;
    const end = event.changedTouches[0]?.clientX;
    if (end === undefined) return;
    const delta = end - start;
    if (Math.abs(delta) > 42) moveTo(index + (delta < 0 ? 1 : -1));
  }

  return <div className={styles.explorer}>
    <header className={styles.panelHead}>
      <div><h1>Plans &amp; pricing</h1><p>All plans in one row — use the arrows or dots to explore.</p></div>
      <div className={styles.plansHeadActions}>
        <button className={styles.slideButton} type="button" aria-label="Previous plans" disabled={index <= 0} onClick={() => moveTo(index - 1)}>
          <Icon name="back" />
        </button>
        <button className={styles.slideButton} type="button" aria-label="Next plans" disabled={index >= positions - 1} onClick={() => moveTo(index + 1)}>
          <span className={styles.next}><Icon name="back" /></span>
        </button>
      </div>
    </header>
    <div className={styles.plansViewport} role="group" aria-label="Plan carousel" aria-roledescription="carousel"
      onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className={styles.plansTrack} style={{ transform: `translateX(calc(-${index * 100 / visible}% - ${index * 16 / visible}px))` }}>
        {plans.map((plan) => {
          const active = viewer.plan === plan.key;
          const cycle = plan.key === "pro" ? "monthly" : plan.key === "yearly" ? "annual" : null;
          const purchasable = Boolean(cycle && canCheckout && (!active || viewer.subState === "sandbox_prepaid"));
          const tag = plan.tag ?? (plan.key === "pro" ? "Recommended" : plan.key === "yearly" ? "Yearly" : null);
          const status = active ? plan.key === "free" ? "Free plan" : "Current plan"
            : plan.key === "yearly" ? "Managed by administrator" : cycle ? "Unavailable for this account" : plan.key === "free" ? "Free plan" : "Managed plan";
          return <article key={plan.key} className={styles.plan} data-active={active} data-paid={Boolean(cycle)}>
            <div className={styles.planTop}>
              <div className={styles.planDetails}>
                <div className={styles.planName}>
                  <b>{plan.key === "yearly" || plan.key === "pro" ? "Pro" : plan.name}</b>
                  {tag && <small className={plan.key === "yearly" ? styles.yearlyTag : styles.planTag}>{tag}</small>}
                </div>
                <p>{plan.desc}</p>
                <div className={styles.price}>{fmtINR(plan.price)}<small>{cycle ? "per " + CYCLE_META[cycle].periodWord : plan.period}</small></div>
              </div>
            </div>
            <ul>{plan.features.map((feature, idx) => <li key={idx}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4.5 12.5 5.5 5.5L19.5 6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span>{feature}</span>
            </li>)}
              {plan.key === "free" && <>
                <li data-off="true"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg><span>No legal advisor</span></li>
                <li data-off="true"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg><span>No priority support</span></li>
              </>}</ul>
            <div className={styles.planAction}>
              {purchasable && cycle ? <button type="button" className={styles.planPurchase} onClick={() => onCycle(cycle)}>
                {active ? "Extend prepaid access" : "Upgrade to " + plan.name} · {fmtINR(plan.price)}{CYCLE_META[cycle].per}
              </button> : <button type="button" className={`${styles.planStatus} ${active && plan.key !== "free" ? styles.currentStatus : ""}`} disabled>{status}</button>}
              {active && viewer.subState === "admin_grant" && <p className={styles.planState}>Granted by administrator</p>}
            </div>
          </article>;
        })}
      </div>
    </div>
    <div className={styles.dots} role="group" aria-label="Plan pages">
      {Array.from({ length: positions }, (_, i) => <button type="button" key={i} aria-label={"Go to plan page " + (i + 1)}
        aria-current={i === index ? "true" : undefined} onClick={() => moveTo(i)} />)}
    </div>
  </div>;
}
