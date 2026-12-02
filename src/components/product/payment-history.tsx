"use client";

import { useEffect, useState } from "react";

import { REVERSAL_LABELS } from "@/lib/billing/reversal";
import { paymentAmount, PROVIDER_LABELS, type PaymentReceipt } from "@/lib/billing/terms";
import { CYCLE_META } from "@/lib/contracts/checkout";
import { fmtMemberSince } from "@/lib/contracts/dates";

import { apiJson, errorText } from "./client-api";
import styles from "./payment-history.module.css";
import settings from "./settings-dialog.module.css";

type Page = { receipts: PaymentReceipt[]; next: string | null };

export function PaymentHistory({ emptyText = "There are no receipts to download yet." }: {
  emptyText?: string;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    void apiJson<Page>("/api/v1/billing/checkout?history=1", { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setBusy(false);
      if (result.ok) setPage(result.data);
      else setError(errorText(result.data, "Payment history could not be loaded."));
    });
    return () => controller.abort();
  }, []);

  async function load() {
    setBusy(true);
    setError("");
    const before = page?.next ? `&before=${encodeURIComponent(page.next)}` : "";
    const result = await apiJson<Page>(`/api/v1/billing/checkout?history=1${before}`);
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result.data, "Payment history could not be loaded."));
      return;
    }
    setPage({ receipts: [...(page?.receipts ?? []), ...result.data.receipts], next: result.data.next });
  }

  return (
    <section aria-labelledby="payment-history-heading" className={settings.block}>
      <h3 id="payment-history-heading">Payments &amp; monthly deductions</h3>
      <p>Every completed payment for your plan includes a downloadable receipt.</p>
      {page && !page.receipts.length && <div className={styles.emptyPay} role="status">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M3 10.5h18" stroke="currentColor" strokeWidth="1.8" /></svg>
        <span><b>No payments yet.</b> {emptyText}</span>
      </div>}
      {page?.receipts.map((receipt) => (
        <div key={receipt.id} className={styles.payment}>
          <div>
            <p className={styles.label}>{CYCLE_META[receipt.cycle].billName}</p>
            <p className="note">{PROVIDER_LABELS[receipt.provider]} · {receipt.paidAt ? "Paid" : "Checkout created"} {fmtMemberSince(receipt.paidAt ?? receipt.createdAt)}</p>
            {receipt.reversal && <p className="note">{REVERSAL_LABELS[receipt.reversal.reason]}</p>}
          </div>
          <p className={styles.amount}>{paymentAmount(receipt.amountMinor, receipt.currency)}</p>
          <a className={styles.download} href={`/api/v1/billing/checkout?receipt=${encodeURIComponent(receipt.id)}`} download>
            Download sandbox receipt
          </a>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      {(!page || page.next) && (
        <button className="btn secondary" type="button" onClick={() => void load()} disabled={busy}>
          {busy ? "Loading…" : page ? "Load older payments" : "Retry payment history"}
        </button>
      )}
    </section>
  );
}
