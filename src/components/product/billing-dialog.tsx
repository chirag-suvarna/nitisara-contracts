"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { currencyFor } from "@/lib/billing/config";
import { razorpayCycles, type SubscriptionView } from "@/lib/billing/subscription-terms";
import { paymentAmount, PROVIDER_LABELS } from "@/lib/billing/terms";
import type { BillingCurrency, BillingProvider } from "@/lib/billing/types";
import { checkoutPlanKey, CYCLE_META, fmtINR, type CheckoutCycle } from "@/lib/contracts/checkout";
import { fmtMemberSince } from "@/lib/contracts/dates";
import { planByKey } from "@/lib/contracts/plans";
import { normalizePromoCode } from "@/lib/contracts/promos";
import type { Plan } from "@/lib/contracts/types";

import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import styles from "./settings-dialog.module.css";

const METHODS = [
  { provider: "razorpay", title: "UPI, cards, netbanking & wallets", detail: "Secure checkout in INR" },
  { provider: "stripe", title: "Credit & debit cards", detail: "Card checkout in INR" },
  { provider: "paypal", title: "PayPal balance & linked cards", detail: "Log in to PayPal to approve in USD" },
] as const;
const subscriptions = "/api/v1/billing/subscriptions";
export type SubscriptionInfo = { providers: Record<CheckoutCycle, BillingProvider[]>; subscription: SubscriptionView | null };
type Quote = { ok: boolean; reason: string | null; discount: number; due: number; currencies: BillingCurrency[] };

export function BillingPane({ cycle, plans, recurring, allowRenewal, onBack }: {
  cycle: CheckoutCycle; plans: readonly Plan[]; recurring: readonly BillingProvider[]; allowRenewal: boolean; onBack: () => void;
}) {
  const meta = CYCLE_META[cycle];
  const plan = planByKey(plans, checkoutPlanKey(cycle));
  const [providers, setProviders] = useState<BillingProvider[]>([]);
  const [provider, select] = useState<BillingProvider>("razorpay");
  const [auto, setAuto] = useState(false);
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void apiJson<{ providers: BillingProvider[] }>("/api/v1/billing/checkout", { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setProviders(result.data.providers);
      else setError(errorText(result.data, "Payment providers could not be loaded."));
    });
    return () => controller.abort();
  }, []);

  const available = auto ? recurring : providers;
  const eligible = METHODS.filter((method) => available.includes(method.provider)
    && (auto || !quote?.ok || quote.currencies.includes(currencyFor(method.provider))));
  const selected = eligible.find((method) => method.provider === provider)?.provider ?? eligible[0]?.provider;
  const currency = selected ? currencyFor(selected) : "INR";
  const price = plan ? Math.round(plan.price * 100) : 0;
  const due = !auto && quote?.ok ? quote.due * 100 : price;
  const money = (amount: number) => paymentAmount(amount, currency);
  const normalized = normalizePromoCode(code);
  const canPay = Boolean(selected && price > 0 && !busy && (auto ? consent : !normalized || quote?.ok));

  async function applyCode() {
    setBusy(true);
    setError("");
    const result = await apiJson<Quote>("/api/v1/billing/quote", { method: "POST", body: JSON.stringify({ cycle, code }) });
    setBusy(false);
    if (result.ok) setQuote(result.data);
    else setError(errorText(result.data, "The quote could not be prepared."));
  }

  async function start() {
    if (!canPay || !selected) return;
    setBusy(true);
    setError("");
    const key = JSON.stringify([cycle, selected, auto, auto ? "" : normalized, due]);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const common = { action: "start", id: attempt.current.id, cycle, provider: selected };
    const result = auto
      ? await apiJson<{ subscription: SubscriptionView }>(subscriptions, {
        method: "POST", body: JSON.stringify({ ...common, consent }),
      })
      : await apiJson<{ url: string }>("/api/v1/billing/checkout", {
        method: "POST", body: JSON.stringify({ ...common, code: normalized, expectedAmountMinor: due }),
      });
    if (!active.current) return;
    if (result.ok) {
      const url = "url" in result.data ? result.data.url : result.data.subscription.url;
      if (url) { window.location.assign(url); return; }
      setError("Open Plans & pricing to check your subscription.");
    } else {
      setError(errorText(result.data, "Checkout could not start."));
      if (result.data.error === "price_changed") setQuote(null);
    }
    setBusy(false);
  }

  return <section aria-labelledby="checkout-title" className={styles.pane}>
    <div className={styles.row}>
      <button className={styles.icon} type="button" aria-label="Back to plans" onClick={onBack}><Icon name="back" /></button>
      <div><h2 id="checkout-title">Checkout — {plan?.name ?? meta.sumName}</h2><p>Choose how you’d like to pay.</p></div>
    </div>
    {allowRenewal && recurring.length > 0 && <fieldset className={styles.term}>
      <legend>Payment schedule</legend>
      {["One payment", "Automatic renewal"].map((label, index) => <label key={label}>
        <input type="radio" name="billing-schedule" disabled={busy} checked={auto === Boolean(index)} onChange={() => { setAuto(Boolean(index)); setConsent(false); setError(""); }} /> {label}
      </label>)}
    </fieldset>}
    <div className={styles.summary}>
      <div><div><strong>{plan?.name ?? meta.sumName}</strong><p>{auto ? meta.cycleLabel : "One prepaid term"}</p></div><b>{plan ? fmtINR(plan.price) : "—"} <small>{meta.per}</small></b></div>
      {!auto && quote?.ok && <div><span>Promo · {normalized}</span><strong>−{money(quote.discount * 100)}</strong></div>}
      <div><span>Due today</span><strong>{money(due)}</strong></div>
      <div><span>Then</span><strong>{auto ? money(price) + " / " + meta.periodWord : "No automatic deduction"}</strong></div>
    </div>
    {!auto && <form className={styles.promo} onSubmit={(event) => { event.preventDefault(); if (!busy && normalized) void applyCode(); }}>
      {quote?.ok ? <><b>{normalized} applied</b><button type="button" disabled={busy} onClick={() => { setCode(""); setQuote(null); }}>Remove</button></>
        : <><input aria-label="Promo code" placeholder="Have a promo code? Enter it here" maxLength={20} value={code}
          disabled={busy} autoComplete="off" onChange={(event) => { setCode(event.target.value); setQuote(null); setError(""); }} />
        <button type="submit" disabled={!normalized || busy}>Apply</button></>}
      {quote?.reason && <p role="status">{quote.reason}</p>}
    </form>}
    <fieldset className={styles.methods}><legend>Payment method</legend>
      {METHODS.map((method) => {
        const enabled = eligible.some((item) => item.provider === method.provider);
        return <label key={method.provider} className={styles.method} data-selected={selected === method.provider} aria-disabled={!enabled}>
          <span className={styles.brand} data-provider={method.provider}>{PROVIDER_LABELS[method.provider]}</span>
          <input type="radio" name="payment-provider" aria-label={PROVIDER_LABELS[method.provider]} checked={selected === method.provider}
            disabled={!enabled || busy} onChange={() => { select(method.provider); setConsent(false); }} />
          <span className={styles.methodText}><b>{method.title}</b><small>{enabled ? method.detail : "Unavailable for this checkout"}</small></span>
        </label>;
      })}
    </fieldset>
    {auto && selected && <label className={styles.consent}><input type="checkbox" checked={consent} disabled={busy}
      onChange={(event) => setConsent(event.target.checked)} />
      I authorize {PROVIDER_LABELS[selected]} to charge {money(price)} every {meta.periodWord} in the sandbox until cancelled{selected === "razorpay" ? ", for up to " + razorpayCycles(cycle) + " payments" : ""}.</label>}
    {error && <p className="banner" role="alert">{error}</p>}
    <button type="button" className={styles.payButton + " btn"} onClick={() => void start()} disabled={!canPay}>
      {busy ? "Working…" : selected && price > 0 ? (auto ? "Subscribe with " : "Pay " + money(due) + " with ") + PROVIDER_LABELS[selected] : "Payments currently unavailable"}
    </button>
    <p className={styles.secure}><Icon name="admin" />Sandbox checkout via your chosen provider. Payment details are entered on the provider’s website.</p>
  </section>;
}

export function SubscriptionManagement({ value, onUpdate }: { value: SubscriptionView | null; onUpdate: (value: SubscriptionView) => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!value) return <div className={styles.block}><b>Nothing to cancel</b><p>You have no automatic subscription running.</p></div>;
  const order = value;
  const closed = order.status === "canceling" || order.status === "closed";
  async function update(action: "refresh" | "cancel") {
    setBusy(true);
    setMessage("");
    const result = await apiJson<{ subscription: SubscriptionView }>(subscriptions, { method: "POST", body: JSON.stringify({ action, id: order.id }) });
    setBusy(false);
    if (!result.ok) return setMessage(errorText(result.data, "Try again to check the provider’s latest status."));
    onUpdate(result.data.subscription);
    setConfirm(false);
    setMessage(action === "cancel" ? "Cancellation received." : "Subscription status updated.");
    router.refresh();
  }
  return <div className={styles.block}>
    <b>{closed ? "Plan cancelled" : CYCLE_META[order.cycle].billName}</b>
    <p>{PROVIDER_LABELS[order.provider]} · {closed ? "Renewal stopped" : order.status === "active" ? "Recurring subscription" : "Awaiting provider approval"}.
      {order.paidThrough && " Paid through " + fmtMemberSince(order.paidThrough) + "."}</p>
    <div className="actions">
      {order.url && <a className="btn secondary" href={order.url}>Continue hosted checkout</a>}
      <button className="btn secondary" type="button" disabled={busy} onClick={() => void update("refresh")}>Check payment</button>
      {!closed && !confirm && <button type="button" className="btn-quiet" disabled={busy} onClick={() => setConfirm(true)}>Cancel plan</button>}
    </div>
    {confirm && <div><p>Cancel Pro? Future deductions will stop. Any verified paid term runs through its end date.</p><div className="actions">
      <button type="button" className="btn" disabled={busy} onClick={() => void update("cancel")}>Yes, cancel plan</button>
      <button type="button" className="btn secondary" disabled={busy} onClick={() => setConfirm(false)}>Keep plan</button></div></div>}
    {message && <p role="status">{message}</p>}
  </div>;
}

export function BillingReturn({ id, cancelled, subscription }: { id: string; cancelled: boolean; subscription?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(cancelled ? "You left sandbox checkout. Check its status in Settings." : "Confirm your sandbox payment to finish.");
  const [done, setDone] = useState(false);
  async function confirm() {
    setBusy(true);
    if (subscription) {
      const result = await apiJson<{ subscription: SubscriptionView }>(subscriptions, { method: "POST", body: JSON.stringify({ action: "refresh", id }) });
      if (!result.ok) setMessage(errorText(result.data, "The subscription could not be checked."));
      else if (result.data.subscription.paidThrough) {
        setMessage("Payment verified. Access is paid through " + fmtMemberSince(result.data.subscription.paidThrough) + ".");
        setDone(true);
        router.refresh();
      } else setMessage("No completed payment yet. Check again after provider approval.");
    } else {
      const result = await apiJson<{ status: "paid" | "pending" | "closed" | "reversed" }>("/api/v1/billing/checkout", {
        method: "POST", body: JSON.stringify({ action: "confirm", id }),
      });
      if (!result.ok) setMessage(errorText(result.data, "The payment could not be confirmed. Try again."));
      else {
        const messages = { paid: "Sandbox payment confirmed. Your receipt is in Settings.", reversed: "The provider reversed this payment.",
          closed: "The provider closed this checkout.", pending: "The provider is still processing this payment. Check again shortly." };
        setMessage(messages[result.data.status]);
        setDone(result.data.status !== "pending");
        if (result.data.status === "paid" || result.data.status === "reversed") router.refresh();
      }
    }
    setBusy(false);
  }
  return <div className="banner"><p role="status">{message}</p>
    {!done && !cancelled && <button type="button" className="btn" disabled={busy} onClick={() => void confirm()}>{busy ? "Checking…" : "Check payment"}</button>}
  </div>;
}

