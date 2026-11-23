"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { normalizeStaffEmail, STAFF_EMAIL_LIMIT } from "@/lib/contracts/staff-access";
import { apiJson, errorText } from "./client-api";
import styles from "./admin.module.css";

type AccessData = { admins: string[]; lawyers: string[]; revision: string; currentEmail: string };
type Role = "admins" | "lawyers";

export function AdminAccess() {
  const [data, setData] = useState<AccessData | null>(null);
  const [draft, setDraft] = useState<{ admins: string[]; lawyers: string[] }>({ admins: [], lawyers: [] });
  const [inputs, setInputs] = useState<Record<Role, string>>({ admins: "", lawyers: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiJson<AccessData>("/api/v1/admin/access", { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!result.ok) { setError(errorText(result.data, "Could not load team access.")); return; }
      setData(result.data);
      setDraft({ admins: result.data.admins, lawyers: result.data.lawyers });
      setError("");
    });
    return () => controller.abort();
  }, [generation]);

  const addEmail = (role: Role, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = normalizeStaffEmail(inputs[role]);
    if (!email) { setError("Enter a valid email address."); return; }
    if (draft[role].includes(email)) { setError("That email is already in this list."); return; }
    if (draft[role].length >= STAFF_EMAIL_LIMIT) { setError(`Each list can contain up to ${STAFF_EMAIL_LIMIT} email addresses.`); return; }
    setDraft((current) => ({ ...current, [role]: [...current[role], email] }));
    setInputs((current) => ({ ...current, [role]: "" }));
    setError("");
    setNotice("");
  };

  const removeEmail = (role: Role, email: string) => {
    if (role === "admins" && email === data?.currentEmail.trim().toLowerCase()) return;
    setDraft((current) => ({ ...current, [role]: current[role].filter((item) => item !== email) }));
    setError("");
    setNotice("");
  };

  const reload = useCallback(() => {
    setLoading(true);
    setError("");
    setGeneration((value) => value + 1);
  }, []);

  async function save() {
    if (!data) return;
    setSaving(true);
    setError("");
    setNotice("");
    const result = await apiJson<AccessData>("/api/v1/admin/access", {
      method: "PUT",
      body: JSON.stringify({ ...draft, revision: data.revision }),
    });
    setSaving(false);
    if (!result.ok) { setError(errorText(result.data, "Could not save team access.")); return; }
    setData(result.data);
    setDraft({ admins: result.data.admins, lawyers: result.data.lawyers });
    setNotice("Team access saved.");
  }

  const changed = !!data && (draft.admins.join("\n") !== data.admins.join("\n") || draft.lawyers.join("\n") !== data.lawyers.join("\n"));

  return (
    <section aria-labelledby="access-heading">
      <header className={styles.head + " " + styles.accessHead}>
        <div><h2 id="access-heading">Team access</h2>
          <p>Manage administrator and lawyer reviewer email addresses here. Changes take effect on the next request. Administrators can manage the platform; lawyer reviewers can work only on contracts their owners submitted for review.</p></div>
        {data && <span className={styles.chip}>{draft.admins.length} {draft.admins.length === 1 ? "administrator" : "administrators"} · {draft.lawyers.length} {draft.lawyers.length === 1 ? "lawyer" : "lawyers"}</span>}
      </header>
      {error && <p className="banner" role="alert">{error} {error.includes("Another administrator changed") && <button type="button" onClick={reload}>Reload access</button>}</p>}
      {notice && <p className="banner" role="status">{notice}</p>}
      {loading && <p role="status">Loading team access…</p>}
      {!loading && !data && <div className={styles.empty}><strong>Team access is unavailable.</strong><p>Check the document store connection, then try again.</p><button className={styles.control} type="button" onClick={reload}>Try again</button></div>}
      {data && <div className={styles.accessGrid}>
        <AccessRole title="Administrators" description="Can manage users, plans, uploaded templates, team access, and the lawyer review queue." role="admins"
          emails={draft.admins} currentEmail={data.currentEmail} input={inputs.admins} onInput={(value) => setInputs((current) => ({ ...current, admins: value }))}
          onAdd={addEmail} onRemove={removeEmail} />
        <AccessRole title="Lawyer reviewers" description="Can review and publish wording only for contracts the owner sent for review. This role does not grant admin dashboard access." role="lawyers"
          emails={draft.lawyers} currentEmail={data.currentEmail} input={inputs.lawyers} onInput={(value) => setInputs((current) => ({ ...current, lawyers: value }))}
          onAdd={addEmail} onRemove={removeEmail} />
      </div>}
      {data && <footer className={styles.accessFooter}>
        <p>At least one administrator must remain. Your own administrator access is protected; another administrator can remove it.</p>
        <button className={styles.primary} type="button" onClick={() => void save()} disabled={!changed || saving}>
          {saving ? "Saving access…" : "Save team access"}
        </button>
      </footer>}
    </section>
  );
}

function AccessRole({ title, description, role, emails, currentEmail, input, onInput, onAdd, onRemove }: {
  title: string;
  description: string;
  role: Role;
  emails: string[];
  currentEmail: string;
  input: string;
  onInput: (value: string) => void;
  onAdd: (role: Role, event: FormEvent<HTMLFormElement>) => void;
  onRemove: (role: Role, email: string) => void;
}) {
  return <section className={styles.accessCard} aria-labelledby={`access-${role}-heading`}>
    <header><div><h3 id={`access-${role}-heading`}>{title}</h3><p>{description}</p></div><span className={styles.chip}>{emails.length} / {STAFF_EMAIL_LIMIT}</span></header>
    <form className={styles.accessAdd} onSubmit={(event) => onAdd(role, event)}>
      <label className={styles.srOnly} htmlFor={`access-${role}-email`}>Email address for {title.toLowerCase()}</label>
      <input id={`access-${role}-email`} type="email" autoComplete="off" maxLength={254} placeholder="name@example.com" value={input}
        onChange={(event) => onInput(event.target.value)} />
      <button className={styles.control} type="submit" disabled={emails.length >= STAFF_EMAIL_LIMIT}>Add email</button>
    </form>
    {emails.length ? <ul className={styles.accessList}>{emails.map((email) => {
      const isSelf = role === "admins" && email === currentEmail.trim().toLowerCase();
      return <li key={email}><span>{email}{isSelf && <small>Signed-in admin</small>}</span>
        <button className={styles.control} type="button" aria-label={`Remove ${email} from ${title.toLowerCase()}`} disabled={isSelf} onClick={() => onRemove(role, email)}>Remove</button>
      </li>;
    })}</ul> : <p className={styles.accessEmpty}>No {title.toLowerCase()} added.</p>}
  </section>;
}
