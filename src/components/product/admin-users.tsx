"use client";

import { useEffect, useRef, useState } from "react";
import { fmtMemberSince } from "@/lib/contracts/dates";
import type { CollectionPageInfo } from "@/lib/contracts/records";
import { displayName, initialsOf, subInfo, type OverviewUser } from "@/lib/contracts/overview";
import { planByKey } from "@/lib/contracts/plans";
import type { AccountState, Plan } from "@/lib/contracts/types";
import { AdminDialog, Count, CsvButton, Empty, Search } from "./admin-ui";
import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import styles from "./admin.module.css";

const nameOf = (user: OverviewUser) => displayName(user.first, user.last, true);
const acctLabel: Record<AccountState, string> = { active: "Active", suspended: "Suspended", blocked: "Blocked" };

function Details({ user, plans }: { user: OverviewUser; plans: readonly Plan[] }) {
  const subscription = subInfo(user, plans, new Date());
  const groups = [
    ["Account", [["First name", user.first], ["Last name", user.last], ["Member since", fmtMemberSince(user.memberSince)],
      ["Plan", planByKey(plans, user.plan)?.name ?? user.plan], ["Subscription", subscription?.state ?? (user.subState || "None")],
      ...(user.paidThrough ? [["Paid through", fmtMemberSince(user.paidThrough)]] : []), ["Status", acctLabel[user.acct]]]],
    ["Contact", [["Email", user.email], ["Phone", user.phone]]],
    ["Activity", [["Contracts generated", user.contracts], ["Last active", fmtMemberSince(user.lastActive)], ["Activity", user.status]]],
  ] as const;
  return <div className={styles.userDetails}>{groups.map(([title, fields]) => <section key={title}><h3>{title}</h3>
    <dl>{fields.map(([key, value]) => <div className={styles.detail} key={key}><dt>{key}</dt><dd>{value || (value === 0 ? "0" : "—")}</dd></div>)}</dl>
  </section>)}</div>;
}

export function AdminUsers({ plans, refresh, refreshVersion, onToast }: { plans: readonly Plan[]; refresh: () => void; refreshVersion: number; onToast: (message: string) => void }) {
  const [users, setUsers] = useState<OverviewUser[]>([]);
  const [pageInfo, setPageInfo] = useState<CollectionPageInfo | null>(null);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [query, setQuery] = useState("");
  const [plan, setPlan] = useState("all");
  const [sort, setSort] = useState("newest");
  const [open, setOpen] = useState<string[]>([]);
  const [pending, setPending] = useState<
    | { kind: "account"; user: OverviewUser; acct: AccountState; label: string }
    | { kind: "plan"; user: OverviewUser; plan: string; label: string }
    | { kind: "delete"; user: OverviewUser; label: string }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [menuPosition, setMenuPosition] = useState({ left: 0, top: 0 });
  useEffect(() => {
    let cancelled = false;
    setLoadingPage(true);
    setUsers([]);
    setPageInfo(null);
    setError("");
    void apiJson<{ items?: OverviewUser[]; users: OverviewUser[]; pageInfo: CollectionPageInfo }>("/api/v1/admin/users?limit=25", { cache: "no-store" }).then((result) => {
      if (cancelled) return;
      setLoadingPage(false);
      if (!result.ok) { setError(errorText(result.data, "The user list could not be loaded.")); return; }
      setUsers(result.data.items ?? result.data.users);
      setPageInfo(result.data.pageInfo);
      setError("");
    });
    return () => { cancelled = true; };
  }, [refreshVersion]);
  const needle = query.trim().toLowerCase();
  const shown = users.filter((user) => (plan === "all" || user.plan === plan) && (nameOf(user) + " " + user.email).toLowerCase().includes(needle))
    .sort((a,b) => sort === "az" ? nameOf(a).localeCompare(nameOf(b)) : sort === "oldest" ? a.memberSince.localeCompare(b.memberSince) : b.memberSince.localeCompare(a.memberSince));

  async function update() {
    if (!pending || busy) return;
    setBusy(true);
    if (pending.kind === "delete") {
      const result = await apiJson<{ completed: boolean }>("/api/v1/admin/users", { method: "DELETE", body: JSON.stringify({ userId: pending.user.id, confirmation: "DELETE" }) });
      setBusy(false);
      if (!result.ok) { setError(errorText(result.data, "The account could not be deleted.")); return; }
      onToast(result.data.completed ? `${nameOf(pending.user)} was deleted.` : `Deletion of ${nameOf(pending.user)} is queued for secure cleanup.`);
    } else {
      const result = await apiJson("/api/v1/admin/users", { method: "PATCH", body: JSON.stringify(pending.kind === "plan"
        ? { userId: pending.user.id, plan: pending.plan }
        : { userId: pending.user.id, acct: pending.acct }) });
      setBusy(false);
      if (!result.ok) { setError(errorText(result.data, "The account could not be updated.")); return; }
      onToast(pending.kind === "plan"
        ? `${nameOf(pending.user)} is now on ${planByKey(plans, pending.plan)?.name ?? pending.plan}.`
        : `${nameOf(pending.user)}’s account was updated.`);
    }
    setPending(null);
    refresh();
  }

  async function loadMore() {
    if (!pageInfo?.hasNextPage || loadingMoreRef.current || !pageInfo.nextCursor) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError("");
    const query = new URLSearchParams({ limit: String(pageInfo.limit), cursor: pageInfo.nextCursor });
    const result = await apiJson<{ items?: OverviewUser[]; users: OverviewUser[]; pageInfo: CollectionPageInfo }>(`/api/v1/admin/users?${query}`, { cache: "no-store" });
    loadingMoreRef.current = false;
    setLoadingMore(false);
    if (!result.ok) { setError(errorText(result.data, "More users could not be loaded.")); return; }
    const next = result.data.items ?? result.data.users;
    setUsers((current) => {
      const seen = new Set(current.map((user) => user.id));
      return [...current, ...next.filter((user) => !seen.has(user.id))];
    });
    setPageInfo(result.data.pageInfo);
  }

  function confirmAccount(user: OverviewUser, acct: AccountState, label: string) {
    hideMenuFor(user.id); setError(""); setPending({ kind: "account", user, acct, label });
  }

  function hideMenuFor(id: string) { document.getElementById("account-actions-" + id)?.hidePopover(); }

  return <>
    <header className={styles.head + " " + styles.userHead}><div><h2>Users</h2><p>First &amp; last name, member since and plan for every user. Change a plan right in the list, manage the account from the ⋯ menu, or tap a row for the full preview.</p></div>
      <div className={styles.actions}><CsvButton users={users} plans={plans} short /><Count n={shown.length} noun="user" /></div></header>
    {pageInfo?.hasNextPage && <p className="note">Search, sorting and export cover the {users.length.toLocaleString("en-IN")} loaded accounts. Load more to include older accounts.</p>}
    {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
    {loadingPage && <p role="status">Loading users…</p>}
    {!loadingPage && !users.length && !error && <p className="note">No accounts found.</p>}
    <div className={styles.toolbar}><Search label="Search users" hint="Search users by name or email…" value={query} onChange={setQuery} />
      <label className={styles.select}>Plan<select aria-label="Filter users by plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
        <option value="all">All plans</option>{plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
      <label className={styles.select}>Sort<select aria-label="Sort users" value={sort} onChange={(e) => setSort(e.target.value)}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="az">Name · A to Z</option></select></label>
    </div>
    <div className={styles.tableHead} aria-hidden="true"><span>User</span><span>Member since</span><span>Plan</span><span>Status</span></div>
    {shown.map((user) => {
      const expanded = open.includes(user.id);
      const detailsId = "details-" + user.id;
      const menuId = "account-actions-" + user.id;
      function toggle() { setOpen((current) => expanded ? current.filter((id) => id !== user.id) : [...current, user.id]); }
      function hideMenu() { document.getElementById(menuId)?.hidePopover(); }
      return <div key={user.id} className={styles.userBox}>
        <div className={styles.userRow} onClick={(event) => {
          if (!(event.target instanceof Element) || !event.target.closest("button, select, [popover]")) toggle();
        }}>
          <button type="button" className={styles.person} aria-controls={detailsId} aria-expanded={expanded}
            onClick={(event) => { event.stopPropagation(); toggle(); }}>
            <span className={styles.initials}>{initialsOf(nameOf(user))}</span><span><span className={styles.personTitle}><strong>{nameOf(user)}</strong>{user.isYou && <small className={styles.you}>You</small>}</span><small>{user.email || "Guest session — no email"}</small></span></button>
          <span className={styles.date} data-label="Member since">{fmtMemberSince(user.memberSince)}</span>
          <div className={styles.planCell} data-label="Plan"><select className={styles.userPlan} data-plan={user.plan} aria-label={"Plan for " + nameOf(user)} value={user.plan} onClick={(event) => event.stopPropagation()} onChange={(event) => {
              const next = event.currentTarget.value;
              if (next !== user.plan) { setError(""); setPending({ kind: "plan", user, plan: next, label: "Change plan" }); }
            }}>
            {plans.map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
          </select></div>
          <span className={styles.chip} data-label="Status" data-state={user.acct}>{acctLabel[user.acct]}</span>
          <button type="button" className={styles.iconBtn} popoverTarget={menuId} aria-label={"Manage " + nameOf(user)}
            onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); setMenuPosition({
              left: Math.max(8, Math.min(window.innerWidth - 232, rect.right - 224)),
              top: Math.max(8, rect.bottom + 206 > window.innerHeight ? rect.top - 198 : rect.bottom + 6),
            }); }}><Icon name="more" /></button>
          <button type="button" className={styles.chevron} aria-controls={detailsId} aria-expanded={expanded}
            aria-label={(expanded ? "Hide" : "View") + " details for " + nameOf(user)}
            onClick={(event) => { event.stopPropagation(); toggle(); }}><Icon name="chevron" /></button>
        </div>
        <div id={detailsId} hidden={!expanded}>{expanded && <Details user={user} plans={plans} />}</div>
        <div className={styles.userMenu} popover="auto" id={menuId} role="group" aria-label={"Manage " + nameOf(user)} style={menuPosition}>
          <b>{nameOf(user)}</b><small>{user.email}</small>
          <button type="button" onClick={() => { hideMenu(); setOpen((ids) => ids.includes(user.id) ? ids : [...ids, user.id]); }}>View details</button>
          {user.acct === "active" && <button type="button" onClick={() => confirmAccount(user, "suspended", "Suspend account")}>Suspend account</button>}
          {user.acct !== "active" && <button type="button" onClick={() => confirmAccount(user, "active", user.acct === "blocked" ? "Unblock account" : "Reactivate account")}>{user.acct === "blocked" ? "Unblock account" : "Reactivate account"}</button>}
          {user.acct !== "blocked" && <button type="button" className={styles.danger} onClick={() => confirmAccount(user, "blocked", "Block account")}>Block account</button>}
          <button type="button" className={styles.danger} onClick={() => {
            hideMenu(); setError(""); setPending({ kind: "delete", user, label: "Delete account" });
          }}>Delete account</button>
        </div>
      </div>;
    })}
    {pageInfo?.hasNextPage && <button type="button" className="btn secondary" onClick={() => void loadMore()} disabled={loadingMore}>
      {loadingMore ? "Loading…" : "Load more users"}
    </button>}
    {!shown.length && <Empty title={users.length ? "No users match" : "No accounts yet"}>{users.length ? "Try a different name, email or plan filter." : "People appear here after they save a profile."}</Empty>}
    {pending && <AdminDialog title={pending.label + "?"} busy={busy} onClose={() => setPending(null)}>
      <p>{pending.kind === "delete"
        ? `${nameOf(pending.user)} (${pending.user.email}) and their contracts and templates will be permanently removed. Active subscriptions and open checkouts must be closed first.`
        : pending.kind === "plan"
          ? `Change ${nameOf(pending.user)}’s plan from ${planByKey(plans, pending.user.plan)?.name ?? pending.user.plan} to ${planByKey(plans, pending.plan)?.name ?? pending.plan}? Existing billing or open checkouts must be closed first. This is an administrator grant and does not record revenue.`
          : `${nameOf(pending.user)} (${pending.user.email}) will be ${acctLabel[pending.acct].toLowerCase()}. ${pending.acct !== "active" ? "Contract generation will be disabled." : "Contract generation will follow their plan limits."}`}</p>
      {error && <p role="alert">{error}</p>}
      <footer className={styles.actions}><button className={styles.control} disabled={busy} type="button" onClick={() => setPending(null)}>Cancel</button>
        <button className={styles.primary} disabled={busy} type="button" onClick={() => void update()}>{busy ? "Saving…" : pending.label}</button></footer>
    </AdminDialog>}
  </>;
}
