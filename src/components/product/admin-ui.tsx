"use client";

import { useId, useState, type ReactNode } from "react";

import { usersCsv, type OverviewUser } from "@/lib/contracts/overview";
import type { Plan } from "@/lib/contracts/types";
import { Icon } from "./icons";
import { useModal } from "./use-dialog";
import { apiJson } from "./client-api";
import styles from "./admin.module.css";

export function AdminDialog({ title, onClose, children, busy = false }: {
  title: string; onClose: () => void; children: ReactNode; busy?: boolean;
}) {
  const ref = useModal(true);
  const titleId = useId();
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header className={styles.head}><h2 id={titleId}>{title}</h2>
        <button type="button" className={styles.iconBtn} disabled={busy} aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      {children}
    </dialog>
  );
}

export function CsvButton({ users, plans, short = false, allUsers = false }: { users?: readonly OverviewUser[]; plans: readonly Plan[]; short?: boolean; allUsers?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const chunks = [usersCsv(users ?? [], plans)];
      if (allUsers) {
        let cursor: string | null = null;
        do {
          const query = new URLSearchParams({ limit: "100" });
          if (cursor) query.set("cursor", cursor);
          const result = await apiJson<{ users: OverviewUser[]; pageInfo: { hasNextPage: boolean; nextCursor: string | null } }>(`/api/v1/admin/users?${query}`, { cache: "no-store" });
          if (!result.ok) throw new Error("admin_user_export_failed");
          const rows = usersCsv(result.data.users, plans).split("\r\n").slice(1);
          if (rows.length) chunks.push(rows.join("\r\n"));
          cursor = result.data.pageInfo.hasNextPage ? result.data.pageInfo.nextCursor : null;
          if (result.data.pageInfo.hasNextPage && !cursor) throw new Error("admin_user_export_cursor_missing");
        } while (cursor);
      }
      const url = URL.createObjectURL(new Blob(["\uFEFF", chunks.filter(Boolean).join("\r\n")], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "contract-platform-users.csv";
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch {
      setError("The account export could not be completed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <><button type="button" className={styles.control} onClick={() => void download()} disabled={busy}><span aria-hidden="true">↓</span>{busy ? "Preparing export…" : short ? "Export CSV" : "Export users CSV"}</button>
    {error && <span role="alert" className="banner" data-tone="bad">{error}</span>}</>;
}

export function Search({ value, onChange, label, hint }: { value: string; onChange: (value: string) => void; label: string; hint: string }) {
  return <label className={styles.search}><Icon name="search" /><input type="search" aria-label={label} placeholder={hint}
    value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

export function Count({ n, noun }: { n: number; noun: string }) {
  return <span className={styles.chip}>{n.toLocaleString("en-IN")} {noun}{n === 1 ? "" : "s"}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className={styles.empty}><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}
