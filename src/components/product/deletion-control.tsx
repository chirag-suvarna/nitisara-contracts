"use client";

import { useState } from "react";

import { apiJson, errorText } from "./client-api";
import styles from "./settings-dialog.module.css";
import { useModal } from "./use-dialog";

export function DeleteAccountControl({ onDeleted, onToast }: { onDeleted: () => void; onToast: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useModal(open);
  async function remove() {
    if (busy || value !== "DELETE") return;
    setBusy(true);
    const result = await apiJson<{ completed: boolean }>("/api/v1/profile", {
      method: "DELETE", body: JSON.stringify({ confirmation: value }),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.data.error === "open_billing" ? "Finish open checkouts and close your subscription before deleting your account."
        : result.data.error === "recent_login_required" ? "Log out and sign in again, then confirm deletion within ten minutes."
        : errorText(result.data, "Your deletion request could not be accepted."));
      return;
    }
    onToast(result.data.completed
      ? "Your account has been deleted."
      : "Your account is blocked. Data cleanup is queued and will retry automatically.");
    onDeleted();
  }
  return <>
    <button type="button" className="btn secondary" onClick={() => { setValue(""); setError(""); setOpen(true); }}>Delete account</button>
    <dialog ref={ref} aria-labelledby="delete-heading" aria-describedby="delete-description" onClose={() => setOpen(false)}
      onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <div className={`${styles.confirmIcon} ${styles.confirmDanger}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7m3 0-.8 12.2a2 2 0 0 1-2 1.8H8.8a2 2 0 0 1-2-1.8L6 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <h2 id="delete-heading">Delete your account?</h2>
      <p id="delete-description">Access ends as soon as you confirm. We remove your account, contracts, templates, receipts and archived PDFs. Cleanup retries automatically if a provider is temporarily unavailable.</p>
      <label>Type DELETE to confirm<input autoComplete="off" value={value} disabled={busy} onChange={(event) => setValue(event.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="actions"><button type="button" className="btn secondary" disabled={busy} onClick={() => setOpen(false)}>Keep account</button>
        <button type="button" className="btn" disabled={busy || value !== "DELETE"} onClick={() => void remove()}>Delete permanently</button></div>
    </dialog>
  </>;
}
