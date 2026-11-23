"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { TAG_COLORS, planPriceText, tagHex } from "@/lib/contracts/plans";
import { promoDiscountText, promoScheduleText, promoScopeText, promoStatus } from "@/lib/contracts/promos";
import type { Plan, Promo } from "@/lib/contracts/types";
import { AdminDialog, Count, Empty, Search } from "./admin-ui";
import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import styles from "./admin.module.css";

type FormEdit = { kind: "plan"; item?: Plan } | { kind: "promo"; item?: Promo };
type Confirm = { kind: "delete-plan"; item: Plan } | { kind: "delete-promo" | "toggle"; item: Promo };

const planSteps = ["Basics", "Tag & details", "Features"];
const promoSteps = ["Code & discount", "Schedule", "Plans & limits"];

function PlanIcon({ free = false }: { free?: boolean }) {
  return free ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.6 2.9 21 11.3a2 2 0 0 1 0 2.8l-6.9 6.9a2 2 0 0 1-2.8 0L2.9 12.6A2 2 0 0 1 2.3 11.2V4.5A2 2 0 0 1 4.3 2.5h6.7c.5 0 1 .2 1.6.4z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>
    : <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 16 3 6l5.5 4L12 5l3.5 5L21 6l-2 10H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" /></svg>;
}

function CatalogueEditor({ edit, plans, promos, save, onClose }: {
  edit: FormEdit; plans: readonly Plan[]; promos: readonly Promo[];
  save: (kind: "plan" | "promo", command: Record<string, unknown>) => Promise<string>; onClose: () => void;
}) {
  const plan = edit.kind === "plan" ? edit.item : undefined;
  const promo = edit.kind === "promo" ? edit.item : undefined;
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [features, setFeatures] = useState([...(plan?.features ?? [])]);
  const [feature, setFeature] = useState("");
  const drag = useRef<number | null>(null);
  const [scope, setScope] = useState(promo?.scope ?? "all");
  const [discount, setDiscount] = useState(promo?.type ?? "percent");
  const [tagColor, setTagColor] = useState(plan?.tagColor ?? "orange");
  const [tag, setTag] = useState(plan?.tag ?? "");
  const form = useRef<HTMLFormElement>(null);
  const generatedKey = useRef("");
  const steps = edit.kind === "plan" ? planSteps : promoSteps;
  const title = (edit.item ? "Edit " : "Add ") + (edit.kind === "plan" ? (edit.item ? "plan" : "a plan") : (edit.item ? "promo code" : "a promo code"));
  function go(next: number) {
    if (next > step) {
      const inputs = form.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("fieldset:not([hidden]) input, fieldset:not([hidden]) select");
      if (inputs && Array.from(inputs).some((input) => !input.reportValidity())) return;
    }
    setError(""); setStep(next);
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= features.length || from === to) return;
    const next = [...features];
    next.splice(to, 0, ...next.splice(from, 1));
    setFeatures(next);
  }
  function addFeature() {
    const value = feature.trim();
    if (value && features.length < 24) { setFeatures([...features, value]); setFeature(""); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step < 2) { go(step + 1); return; }
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "").trim();
    let command: Record<string, unknown>;
    if (edit.kind === "plan") {
      generatedKey.current ||= "plan-" + crypto.randomUUID().replaceAll("-", "");
      if (feature.trim() && features.length === 24) { setError("A plan supports up to 24 features."); return; }
      command = { action: "save", key: plan?.key ?? generatedKey.current, name: read("name"), price: Number(read("price")),
        period: read("period"), limit: read("limit"), desc: read("desc"), tag, tagColor, features: feature.trim() ? [...features, feature.trim()] : features };
    } else {
      const code = read("code").toUpperCase();
      if (!promo && promos.some((item) => item.code === code)) { setStep(0); setError("That promo code already exists."); return; }
      command = { action: "save", createOnly: !promo, code, type: discount, value: read("value"), desc: read("desc"), startsAt: read("startsAt"),
        expiresAt: read("expiresAt"), scope, scopePlans: scope === "all" ? [] : data.getAll("scopePlans"), maxUses: read("maxUses"), active: promo?.active ?? true };
    }
    setBusy(true);
    const message = await save(edit.kind, command);
    setBusy(false);
    if (message) setError(message); else onClose();
  }
  return <AdminDialog title={title} busy={busy} onClose={onClose}>
    <form ref={form} className={styles.form} noValidate onSubmit={(event) => void submit(event)}>
      <div className={styles.steps} aria-label={edit.kind + " form steps"} role="group">{steps.map((label, i) =>
        <button key={label} type="button" disabled={busy || i > step + 1} aria-current={step === i ? "step" : undefined} onClick={() => go(i)}><b>{i + 1}</b>{label}</button>)}</div>
      {edit.kind === "plan" ? <>
        <fieldset hidden={step !== 0}><legend>Basics</legend>
          <label>Plan name<input name="name" maxLength={500} defaultValue={plan?.name} required /></label>
          <div className={styles.pair}><label>Price (₹)<input name="price" type="number" min="0" max="1000000000" step="1" defaultValue={plan?.price ?? 0} required /></label>
            <label>Billing period<select name="period" defaultValue={plan?.period ?? "month"}>{Array.from(new Set(["month","year","forever",...(plan ? [plan.period] : [])])).map((value) => <option key={value} value={value}>{value}</option>)}</select></label></div>
          <label>Contract limit<input name="limit" maxLength={500} defaultValue={plan?.limit} placeholder="Unlimited contracts" required /></label>
        </fieldset>
        <fieldset hidden={step !== 1}><legend>Tag & details</legend>
          <label>Description<textarea name="desc" maxLength={4000} defaultValue={plan?.desc} /></label>
          <label>Tag label<input value={tag} maxLength={80} onChange={(e) => setTag(e.target.value)} placeholder="Recommended" /></label>
          <div role="group" aria-label="Tag colour" className={styles.swatches}>{TAG_COLORS.map((color) =>
            <button title={color.label} aria-label={color.label} aria-pressed={tagColor === color.key} type="button" key={color.key}
              style={{ background: tagHex(color.key) }} onClick={() => setTagColor(color.key)}>{tagColor === color.key ? "✓" : ""}</button>)}</div>
          {tag && <span className={styles.colorTag} style={{ borderColor: tagHex(tagColor) }}>{tag}</span>}
        </fieldset>
        <fieldset hidden={step !== 2}><legend>Features</legend>
          <label>Feature<div className={styles.toolbar}><input value={feature} maxLength={500} onChange={(e) => setFeature(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFeature(); } }} placeholder="e.g. Priority support" />
            <button className={styles.control} disabled={!feature.trim() || features.length >= 24} type="button" onClick={addFeature}>Add</button></div></label>
          {features.length ? <ol className={styles.featureList}>{features.map((text, index) => <li key={index} draggable
            onDragStart={() => { drag.current = index; }} onDragEnd={() => { drag.current = null; }} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (drag.current !== null) move(drag.current, index); drag.current = null; }}>
            <span>{text}</span><button type="button" aria-label={"Move feature " + (index+1) + " up"} disabled={!index} onClick={() => move(index,index-1)}>↑</button>
            <button type="button" aria-label={"Move feature " + (index+1) + " down"} disabled={index === features.length - 1} onClick={() => move(index,index+1)}>↓</button>
            <button type="button" aria-label={"Remove feature " + (index+1)} onClick={() => setFeatures(features.filter((_, i) => i !== index))}>×</button></li>)}</ol> : <p>No features added yet.</p>}
        </fieldset>
      </> : <>
        <fieldset hidden={step !== 0}><legend>Code & discount</legend>
          <label>Promo code<input name="code" minLength={3} maxLength={20} required readOnly={!!promo} defaultValue={promo?.code} autoCapitalize="characters" /></label>
          <div className={styles.pair}><label>Discount type<select value={discount} onChange={(e) => setDiscount(e.target.value)}>
            <option value="percent">Percentage</option><option value="flat">Flat amount (₹)</option></select></label>
            <label>Discount value<input name="value" type="number" min="1" max={discount === "percent" ? 90 : undefined} step="1" defaultValue={promo?.value} required /></label></div>
          <label>Description<textarea name="desc" defaultValue={promo?.desc} maxLength={4000} /></label>
        </fieldset>
        <fieldset hidden={step !== 1}><legend>Schedule</legend>
          <div className={styles.pair}><label>Start date<input name="startsAt" type="date" defaultValue={promo?.startsAt} /></label>
            <label>Expiry date<input name="expiresAt" type="date" defaultValue={promo?.expiresAt} /></label></div><p>Leave dates blank to start immediately with no expiry.</p>
        </fieldset>
        <fieldset hidden={step !== 2}><legend>Plans & limits</legend>
          <label>Eligible plans<select value={scope} onChange={(e) => setScope(e.target.value)}><option value="all">All plans</option>
            <option value="include">Only selected plans</option><option value="exclude">All except selected plans</option></select></label>
          {scope !== "all" && <div className={styles.checks}>{plans.map((p) => <label key={p.key}><input type="checkbox" name="scopePlans" value={p.key} defaultChecked={promo?.scopePlans.includes(p.key)} />{p.name}</label>)}</div>}
          <label>Maximum uses<input name="maxUses" type="number" min={Math.max(1, promo?.uses ?? 1)} defaultValue={promo?.maxUses || ""} placeholder="Unlimited" /></label>
        </fieldset>
      </>}
      {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
      <footer className={styles.actions}><button type="button" className={styles.control} disabled={!step || busy} onClick={() => go(step-1)}>Back</button>
        <button className={styles.primary} disabled={busy} type="submit">{busy ? "Saving…" : step < 2 ? "Next" : edit.item ? "Save changes" : edit.kind === "plan" ? "Add plan" : "Add promo code"}</button></footer>
    </form>
  </AdminDialog>;
}

export function AdminCatalogue({ plans, promos, usage, onPlans, onPromos, onToast, promoTab, onTab, refresh }: {
  plans: readonly Plan[]; promos: readonly Promo[]; usage: readonly { key: string; users: number }[]; onPlans: (plans: Plan[]) => void;
  onPromos: (promos: Promo[]) => void; onToast: (message: string) => void; promoTab: boolean; onTab: (value: boolean) => void; refresh: () => void;
}) {
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState<FormEdit | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0,10);
  const shown = plans.filter((plan) => [plan.name, plan.tag, plan.desc, plan.limit, ...plan.features].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  async function save(kind: "plan" | "promo", command: Record<string, unknown>): Promise<string> {
    const options = { method: "POST", body: JSON.stringify(command) };
    if (kind === "plan") {
      const result = await apiJson<{ plans: Plan[] }>("/api/v1/admin/plans", options);
      if (!result.ok) return errorText(result.data, "The plan could not be updated.");
      onPlans(result.data.plans);
    } else {
      const result = await apiJson<{ promos: Promo[] }>("/api/v1/admin/promos", options);
      if (!result.ok) return Object.values(result.data.errors ?? {}).join(" ") || errorText(result.data, "The promo code could not be updated.");
      onPromos(result.data.promos);
    }
    onToast((kind === "plan" ? "Plan" : "Promo code") + (command.action === "delete" ? " deleted." : " saved."));
    refresh();
    return "";
  }
  function request(action: Confirm) { setError(""); setConfirm(action); }
  async function perform() {
    if (!confirm || busy) return;
    setBusy(true);
    let message: string;
    if (confirm.kind === "delete-plan") message = await save("plan", { action: "delete", key: confirm.item.key });
    else if (confirm.kind === "delete-promo") message = await save("promo", { action: "delete", code: confirm.item.code });
    else message = await save("promo", { ...confirm.item, action: "save", active: !confirm.item.active, maxUses: confirm.item.maxUses || "" });
    setBusy(false);
    if (message) setError(message); else setConfirm(null);
  }
  function keyTabs(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "End" || (event.key !== "Home" && !promoTab);
    onTab(next); document.getElementById(next ? "promo-tab" : "plan-tab")?.focus();
  }
  return <>
    <div role="tablist" aria-label="Plans or promo codes" className={styles.tabs}>
      {(["Plans","Promo codes"] as const).map((label, idx) => {
        const flag = !!idx;
        return <button type="button" key={label} role="tab" aria-selected={promoTab === flag} aria-controls={flag ? "promos-box" : "plans-box"}
          tabIndex={promoTab === flag ? 0 : -1} id={flag ? "promo-tab" : "plan-tab"} onKeyDown={keyTabs} onClick={() => onTab(flag)}><PlanIcon free={flag} />{label}<span>{flag ? promos.length : plans.length}</span></button>;
      })}
    </div>
    <section role="tabpanel" aria-labelledby="plan-tab" id="plans-box" hidden={promoTab}>
      <header className={`${styles.head} ${styles.planHead}`}><div><h2>Plans</h2><p>Every plan available on the platform — price, contract limit, features and how many users are on each. Tap Edit plan on any plan to change its details, reorder its features or set a coloured tag label.</p></div>
        <button type="button" className={styles.addPlan} onClick={() => setEdit({ kind: "plan" })}><Icon name="plus" />Add plan</button></header>
      <div className={styles.toolbar}><Search label="Search plans" hint="Search plans by name, tag or feature…" value={query} onChange={setQuery} /><Count n={shown.length} noun="plan" /></div>
      <div className={styles.rows}>{shown.map((plan) => <article key={plan.key} className={styles.planRow}>
        <span className={styles.planIcon} data-plan={plan.key}><PlanIcon free={plan.key === "free"} /></span>
        <div className={styles.description}><h3>{plan.name} {plan.tag && <span className={styles.colorTag} style={{ backgroundColor: tagHex(plan.tagColor), borderColor: tagHex(plan.tagColor), color: plan.tagColor === "amber" ? "#141416" : "#fff" }}>{plan.tag}</span>}</h3>
          <p>{plan.desc}</p>{plan.features.length ? <ul className={styles.features}>{plan.features.map((text,i) => <li key={i}>{text}</li>)}</ul> : <small>No features listed yet.</small>}</div>
        <div className={styles.price}><b>{planPriceText(plan)}</b><small>{plan.limit}</small></div>
        <Count n={usage.find((row) => row.key === plan.key)?.users ?? 0} noun="user" />
        <div className={styles.rowActions}><button type="button" className={styles.control} aria-label={"Edit plan " + plan.name} onClick={() => setEdit({ kind:"plan", item:plan })}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" /></svg>Edit plan</button>
          {!plan.builtin && <button type="button" className={styles.danger} aria-label={"Delete plan " + plan.name} onClick={() => request({ kind:"delete-plan", item:plan })}>Delete</button>}</div>
      </article>)}</div>
      {!shown.length && <Empty title="No plans match">Try a different name, tag or feature word.</Empty>}
    </section>
    <section role="tabpanel" aria-labelledby="promo-tab" id="promos-box" hidden={!promoTab}>
      <header className={styles.head}><div><h2>Promo codes</h2><p>Schedule discount codes, choose eligible plans and cap the number of redemptions.</p></div>
        <button type="button" className={styles.primary} onClick={() => setEdit({ kind:"promo" })}>＋ Add promo code</button></header>
      <div className={styles.rows}>{promos.map((promo) => <article className={styles.promoRow} key={promo.code}>
        <b className={styles.code}>{promo.code}</b><div className={styles.description}><strong>{promoDiscountText(promo)}</strong><p>{promo.desc || "No description"}</p>
          <small>{promoScheduleText(promo)} · {promoScopeText(promo, plans)}</small></div><span className={styles.chip} data-state={promoStatus(promo, today).key}>{promoStatus(promo,today).label}</span>
        <small>{promo.uses}{promo.maxUses ? " / " + promo.maxUses : ""} uses</small>
        <div className={styles.actions}><button className={styles.iconBtn} title="Edit promo code" type="button" aria-label={"Edit promo code " + promo.code} onClick={() => setEdit({ kind:"promo", item:promo })}>✎</button>
          <button className={styles.iconBtn} title={promo.active ? "Switch off" : "Switch on"} type="button" aria-label={(promo.active ? "Switch off " : "Switch on ") + promo.code} onClick={() => request({ kind:"toggle", item:promo })}>⏻</button>
          {!promo.builtin && <button type="button" className={styles.iconBtn} title="Delete" aria-label={"Delete promo code " + promo.code} onClick={() => request({ kind:"delete-promo", item:promo })}>×</button>}</div>
      </article>)}</div>{!promos.length && <Empty title="No promo codes yet">Add a promo code to create the first one.</Empty>}
    </section>
    {edit && <CatalogueEditor edit={edit} plans={plans} promos={promos} save={save} onClose={() => setEdit(null)} />}
    {confirm && <AdminDialog title={confirm.kind === "toggle" ? (confirm.item.active ? "Switch off" : "Switch on") + " this code?" : "Delete " + (confirm.kind === "delete-plan" ? "plan?" : "promo code?")}
      onClose={() => setConfirm(null)} busy={busy}>
      <p>{confirm.kind === "delete-plan" ? confirm.item.name : confirm.item.code} {confirm.kind === "toggle" ? (confirm.item.active ? "will stop accepting new redemptions." : "will be available within its schedule and limits.") : "will be removed from the catalogue."}</p>
      {error && <p role="alert">{error}</p>}<footer className={styles.actions}><button disabled={busy} type="button" className={styles.control} onClick={() => setConfirm(null)}>Cancel</button>
        <button disabled={busy} type="button" className={styles.primary} onClick={() => void perform()}>{busy ? "Saving…" : confirm.kind === "toggle" ? (confirm.item.active ? "Switch off" : "Switch on") : "Delete"}</button></footer>
    </AdminDialog>}
  </>;
}
