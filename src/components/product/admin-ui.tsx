"use client";

import { useId, type ReactNode } from "react";

import { usersCsv, type OverviewUser } from "@/lib/contracts/overview";
import type { Plan } from "@/lib/contracts/types";
import { Icon } from "./icons";
import { useModal } from "./use-dialog";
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

export function CsvButton({ users, plans, short = false }: { users: readonly OverviewUser[]; plans: readonly Plan[]; short?: boolean }) {
  function download() {
    const url = URL.createObjectURL(new Blob(["\uFEFF", usersCsv(users, plans)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "contract-platform-users.csv";
    try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  return <button type="button" className={styles.control} onClick={download}><span aria-hidden="true">↓</span>{short ? "Export CSV" : "Export users CSV"}</button>;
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
