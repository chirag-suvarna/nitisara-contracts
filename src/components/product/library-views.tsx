"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { templateById } from "@/lib/contracts/catalog";
import { contractListItem, type CollectionPageInfo, type ContractListItem, type PublicContract } from "@/lib/contracts/records";
import type { ContractTemplate } from "@/lib/contracts/types";
import { ownerReview } from "@/lib/contracts/review";
import { documentForSavedContract } from "@/lib/contracts/saved-input";
import { filterDoneContracts, filterReviewContracts, type DoneSort, type ReviewFilter, type ReviewSort } from "./library-filters";
import { apiJson } from "./client-api";
import { ContractThumbnail } from "./contract-thumbnail";
import { DocumentPreview, RiskNotes } from "./document-preview";
import { downloadGenerated } from "./files";
import { Icon } from "./icons";
import { when } from "./review-date";
import { closeMenu } from "./shell-effects";
import { EditorLoadingSkeleton, ReviewLoadingSkeleton } from "./workspace-skeletons";
import { useModal } from "./use-dialog";
import catalogue from "./templates-view.module.css";
import styles from "./library-views.module.css";

const AdvisorEditor = dynamic(() => import("./advisor-editor").then((module) => module.AdvisorEditor), {
  loading: () => <EditorLoadingSkeleton label="Opening the document editor" />,
});
type Version = "original" | "reviewed";
const parties = (contract: Pick<ContractListItem, "pa" | "pb">) => (contract.pa || "Party A") + " ↔ " + (contract.pb || "Party B");

function Download({ contract, version = "original", menu = false, generatorStyle = false, compact = false }: { contract: Pick<PublicContract, "id" | "title">; version?: Version; menu?: boolean; generatorStyle?: boolean; compact?: boolean }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(format: "pdf" | "rtf") {
    setBusy(true);
    setError("");
    if (menu) closeMenu(id);
    try {
      setError(await downloadGenerated({ contractId: contract.id, version }, format) ?? "");
    } finally { setBusy(false); }
  }
  return (
    <div className={menu ? styles.menuWrap : undefined}>
      {menu && <button className={compact ? `${styles.iconButton} ${styles.iconPrimary}` : generatorStyle ? "btn " + styles.generatorDownload : styles.dark}
        type="button" popoverTarget={id} data-menu-button disabled={busy}
        aria-label={compact ? `Download ${contract.title}` : `Download ${version} version`} title={compact ? "Download" : undefined}>
        <Icon name="download" />{compact ? null : <>Download {generatorStyle ? <Icon name="chevron" /> : <span aria-hidden="true">⌄</span>}</>}
      </button>}
      <div className={menu ? `menu ${styles.downloadMenu}` : styles.formats} id={menu ? id : undefined} popover={menu ? "auto" : undefined} role={menu ? "menu" : "group"} aria-label={menu ? "Download formats" : `Download ${version} version`}>
        {(["pdf", "rtf"] as const).map((format) => (
          <button type="button" key={format} role={menu ? "menuitem" : undefined} onClick={() => void run(format)} disabled={busy} aria-label={`Download ${version} version as ${format === "pdf" ? "PDF" : "Word"}`}>
            {menu ? <><b data-format={format}>{format === "pdf" ? "PDF" : "DOC"}</b><span>{format === "pdf" ? "PDF document" : "Word document"}
              <small>{format === "pdf" ? "Best for printing & sharing" : "Editable in Word & Docs"}</small></span></> : format === "pdf" ? "PDF" : "Word"}
          </button>
        ))}
      </div>
      {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
    </div>
  );
}

function EmptyState({ review, onAction }: { review?: boolean; onAction: () => void }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon}><Icon name={review ? "review" : "file-done"} /></span>
      <h3>{review ? "Nothing to review yet" : "Nothing generated yet"}</h3>
      <p>{review ? "Open Done and choose “Request advisor review” on a contract card. It will appear here for the advisor." : "Pick any template, fill in the details, and your finished contract will be saved here."}</p>
      <button type="button" className={styles.dark} onClick={onAction}>{review ? "Go to Done" : "Browse templates"}</button>
    </div>
  );
}

function initials(contract: ContractListItem): string {
  const sender = contract.review.sender;
  const name = [sender?.first, sender?.last].filter((part) => part?.trim()).join(" ") || contract.pa;
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
}

type Preview = { id: string } | null;
export function DoneView({ contracts, catalog, plain, accountKnown, canOpenReview, hasNextPage, loadingMore, onLoadMore, onRequestReview, onBrowse, onOpenReview }: {
  contracts: readonly ContractListItem[];
  catalog: readonly ContractTemplate[];
  plain: boolean;
  accountKnown: boolean;
  canOpenReview: boolean;
  hasNextPage: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRequestReview: (contract: ContractListItem) => void;
  onBrowse: () => void;
  onOpenReview: (id: string) => void;
}) {
  const [preview, setPreview] = useState<Preview>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<DoneSort>("newest");
  const search = useRef<HTMLInputElement>(null);
  const awaitingReview = contracts.filter((contract) => contract.review.status === "pending").length;
  const reviewed = contracts.filter((contract) => contract.review.status === "reviewed").length;
  const visibleContracts = useMemo(() => filterDoneContracts(contracts, query, sort), [contracts, query, sort]);
  return (
    <section className={styles.library} aria-labelledby="done-heading">
      <h1 id="done-heading" className={styles.srOnly}>My generated contracts</h1>
      {!accountKnown && <p className="banner" role="alert">The document store is unavailable. Saved contracts cannot be listed.</p>}
      {accountKnown && <>
        <div className={styles.libraryToolbar} role="search" aria-label="Search saved contracts">
          <label className={styles.librarySearch}>
            <Icon name="search" />
            <input ref={search} type="search" value={query} aria-label="Search contracts"
              placeholder="Search contracts — title, name, category…" onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" className={styles.searchClear} aria-label="Clear contract search"
              onClick={() => { setQuery(""); search.current?.focus(); }}><Icon name="close" /></button>}
          </label>
          <label className={styles.sortBox}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3 8 4-4 4 4M7 4v16m14-4-4 4-4-4m4 4V4" />
            </svg>
            <select value={sort} aria-label="Sort contracts" onChange={(event) => setSort(event.target.value as DoneSort)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="awaiting">Awaiting review first</option>
              <option value="reviewed">Reviewed first</option>
              <option value="az">Name · A to Z</option>
              <option value="za">Name · Z to A</option>
            </select>
          </label>
        </div>
        <div className={styles.overview} role="group" aria-label="Contract overview">
        <div className={styles.stat}><span className={styles.statIcon}><Icon name="file-done" /></span><span><small>Saved contracts</small><strong>{contracts.length}</strong></span></div>
        <div className={styles.stat} data-status="pending"><span className={styles.statIcon}><Icon name="clock" /></span><span><small>Awaiting review</small><strong>{awaitingReview}</strong></span></div>
        <div className={styles.stat} data-status="reviewed"><span className={styles.statIcon}><Icon name="done" /></span><span><small>Reviewed</small><strong>{reviewed}</strong></span></div>
        </div>
      </>}
      {accountKnown && !contracts.length && <EmptyState onAction={onBrowse} />}
      {accountKnown && contracts.length > 0 && visibleContracts.length === 0 && <div className={styles.empty}>
        <h3>No contracts match that.</h3><p>Try a shorter word, or clear the search.</p>
        <button className={styles.dark} type="button" onClick={() => { setQuery(""); search.current?.focus(); }}>Clear search</button>
      </div>}
      {hasNextPage && contracts.length > 0 && <p className="note">Search and sorting cover {contracts.length.toLocaleString("en-IN")} loaded contracts. Load more to include older saved contracts.</p>}
      <div className={styles.cards}>
        {visibleContracts.map((contract) => {
          const template = templateById(contract.templateId, catalog);
          const review = contract.review;
          return (
            <article className={styles.card} key={contract.id}>
              <button className={catalogue.preview} style={{ backgroundColor: template.bg }} type="button"
                onClick={() => setPreview({ id: contract.id })} aria-label={`Preview ${contract.title}`}>
                <ContractThumbnail template={template} title={contract.title} />
              </button>
              <div className={catalogue.cardBody}>
                <div className={catalogue.tags}><span>{template.cat}</span></div>
                <h2>{contract.title}</h2><p className={catalogue.description}>{parties(contract)}</p>
                <div className={catalogue.details}><span><Icon name="clock" />{when(contract.createdAt)}</span>{contract.city && <span>{contract.city}</span>}</div>
                <div className={styles.cardActions}>
                  <Download contract={contract} menu compact />
                  <span className={styles.actionSpacer} aria-hidden="true" />
                  {contract.hasReviewed ? <button className={styles.iconButton} type="button" title="Compare versions"
                    aria-label={`Compare versions of ${contract.title}`} onClick={() => setPreview({ id: contract.id })}><Icon name="compare" /></button> : null}
                  {review.status === "none" ? <button className={styles.iconButton} type="button" title="Request advisor review"
                    aria-label={`Request advisor review for ${contract.title}`} onClick={() => onRequestReview(contract)}><Icon name="send" /></button> : null}
                  {review.status !== "none" && canOpenReview ? <button className={styles.iconButton} type="button" title="Open advisor panel"
                    aria-label={`Open advisor panel for ${contract.title}`} onClick={() => onOpenReview(contract.id)}><Icon name="user" /></button> : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {hasNextPage && <button type="button" className="btn secondary" onClick={onLoadMore} disabled={loadingMore}>
        {loadingMore ? "Loading…" : "Load more saved contracts"}
      </button>}
      <SavedPreview contractId={preview?.id} catalog={catalog} plain={plain} onClose={() => setPreview(null)} />
    </section>
  );
}

function SavedPreview({ contractId, catalog, plain, onClose }: { contractId?: string; catalog: readonly ContractTemplate[]; plain: boolean; onClose: () => void }) {
  const ref = useModal(Boolean(contractId));
  const [contract, setContract] = useState<PublicContract | null>(null);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState<Version>("original");
  useEffect(() => {
    setContract(null);
    setLoadError("");
    setVersion("original");
    if (!contractId) return;
    const controller = new AbortController();
    void apiJson<{ contract: PublicContract }>(`/api/v1/contracts?contractId=${encodeURIComponent(contractId)}`, { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setContract(result.data.contract);
      else setLoadError("This saved contract could not be opened. Close the preview and try again.");
    });
    return () => controller.abort();
  }, [contractId]);
  const original = contract && documentForSavedContract(contract, "original", catalog);
  const reviewed = contract?.reviewed?.length ? documentForSavedContract(contract, "reviewed", catalog) : null;
  const activeVersion: Version = version === "reviewed" && reviewed ? "reviewed" : "original";
  const activeDocument = activeVersion === "reviewed" ? reviewed : original;
  return (
    <dialog ref={ref} className={"sheet " + styles.dialog} aria-labelledby="saved-preview-title" closedby="any" data-dismiss="any" onClose={onClose}>
      {contractId && !contract && !loadError && <p role="status">Loading saved contract…</p>}
      {loadError && <p role="alert" className="banner" data-tone="bad">{loadError}</p>}
      {contract && original && <>
        <header className={styles.previewHead}><div><h2 id="saved-preview-title">{contract.title}</h2><p>{parties(contract)} · {original.tpl.cat}</p></div>
          <button type="button" className={styles.close} onClick={() => ref.current?.close()} aria-label="Close preview"><Icon name="close" /></button></header>
        <div className={styles.previewBody}>
        {reviewed && <>
          <div className={styles.timeline} aria-label="Order of versions"><div><b>1</b><strong>Generated first — Original</strong><small>{when(contract.createdAt)}</small></div>
            <span aria-hidden="true" /><div><b><Icon name="done" /></b><strong>Reviewed — Lawyer advisor</strong><small>{when(contract.review.publishedAt ?? contract.review.reviewedAt)}</small></div></div>
          {contract.review.note && <p className={styles.advisorNote}><b>Advisor’s note</b>{contract.review.note}</p>}
        </>}
        <div className={styles.previewToolbar}>
          <label className={styles.versionSelect}>
            <select aria-label="Show different versions" value={activeVersion} disabled={!reviewed}
              onChange={(event) => setVersion(event.currentTarget.value as Version)}>
              <option value="original">Original version · generated first</option>
              {reviewed && <option value="reviewed">Reviewed version · lawyer advisor</option>}
            </select>
            <Icon name="chevron" />
          </label>
          <div className={styles.previewDownload}><Download contract={contract} version={activeVersion} menu generatorStyle /></div>
        </div>
        {activeDocument && <div className={styles.previewColumns}>
          <section className={styles.previewVersion} aria-label={activeVersion === "original" ? "Original version" : "Reviewed version"}>
            <DocumentPreview model={activeDocument} plain={plain} />
          </section>
          <RiskNotes model={activeDocument} plain={plain} />
        </div>}
        </div>
      </>}
    </dialog>
  );
}

export function ReviewView({ onUpdated, onToast, onDone, initialSelection, onDirtyChange, onPendingChange, catalog }: {
  onUpdated: (contract: PublicContract) => void;
  onToast: (text: string) => void; onDone: () => void; initialSelection: string | null;
  catalog: readonly ContractTemplate[];
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: number) => void;
}) {
  const [remote, setRemote] = useState<ContractListItem[] | null>(null);
  const [active, setActive] = useState<PublicContract | null>(null);
  const [activeError, setActiveError] = useState("");
  const [activeGeneration, setActiveGeneration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [pageInfo, setPageInfo] = useState<CollectionPageInfo | null>(null);
  const [serverPendingCount, setServerPendingCount] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [selected, setSelected] = useState(initialSelection);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<ReviewSort>("pending");
  const search = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);
  const onDirty = useCallback((value: boolean) => {
    dirty.current = value;
    onDirtyChange?.(value);
  }, [onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const mayLeave = () => !dirty.current || window.confirm("Discard unsaved review edits?");
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty.current) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void apiJson<{ items?: ContractListItem[]; contracts: ContractListItem[]; pageInfo: CollectionPageInfo; pendingCount?: number }>("/api/v1/contracts/review?limit=25", { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      setFailed(!result.ok);
      if (result.ok) {
        setRemote(result.data.items ?? result.data.contracts);
        setPageInfo(result.data.pageInfo);
        setServerPendingCount(typeof result.data.pendingCount === "number" ? result.data.pendingCount : null);
      }
    });
    return () => controller.abort();
  }, [refresh]);

  async function loadMore() {
    const cursor = pageInfo?.nextCursor;
    if (!cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadError("");
    const query = new URLSearchParams({ limit: String(pageInfo.limit), cursor });
    const result = await apiJson<{ items?: ContractListItem[]; contracts: ContractListItem[]; pageInfo: CollectionPageInfo }>(`/api/v1/contracts/review?${query}`, { cache: "no-store" });
    loadingMoreRef.current = false;
    setLoadingMore(false);
    if (!result.ok) { setLoadError("More submissions could not be loaded. Try again."); return; }
    const next = result.data.items ?? result.data.contracts;
    setRemote((current) => {
      const seen = new Set((current ?? []).map((item) => item.id));
      return [...(current ?? []), ...next.filter((item) => !seen.has(item.id))];
    });
    setPageInfo(result.data.pageInfo);
  }

  const queue = useMemo(() => filterReviewContracts(remote ?? [], "", "all", "pending"), [remote]);
  const visibleQueue = useMemo(() => filterReviewContracts(queue, query, filter, sort), [queue, query, filter, sort]);
  const pending = queue.filter((item) => item.review.status === "pending").length;
  useEffect(() => { onPendingChange?.(serverPendingCount ?? pending); }, [onPendingChange, pending, serverPendingCount]);
  useEffect(() => {
    if (!remote) return;
    if (queue.length === 0) { setSelected(null); return; }
    if (selected && queue.some((item) => item.id === selected)) return;
    setSelected(queue[0]?.id ?? null);
  }, [remote, queue, selected]);
  const activeSummary = queue.find((item) => item.id === selected);
  useEffect(() => {
    setActive(null);
    setActiveError("");
    if (!activeSummary) return;
    const controller = new AbortController();
    void apiJson<{ contract: PublicContract }>(`/api/v1/contracts/review?contractId=${encodeURIComponent(activeSummary.id)}`, { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setActive(result.data.contract);
      else setActiveError("The selected submission could not be opened. Choose it again to retry.");
    });
    return () => controller.abort();
  }, [activeSummary?.id, activeGeneration]);
  const loading = !remote && !failed;
  const unavailable = failed;
  const reviewedCount = queue.length - pending;
  if (loading) return <ReviewLoadingSkeleton />;
  return (
    <section className={styles.library} aria-labelledby="review-heading">
      <h1 id="review-heading" className={styles.srOnly}>Reviews</h1>
      <div className={styles.reviewLayout}>
        <section className={styles.queue} aria-label="Contracts for review" aria-busy={loading}>
          <div className={styles.queueHeading}><h2>Submissions</h2><span className={styles.queueCount}>{queue.length}</span></div>
          <label className={styles.queueSearch}><Icon name="search" /><input ref={search} type="search" value={query}
            aria-label="Search submissions" placeholder="Search name, email, agreement…" onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" className={styles.searchClear} aria-label="Clear submission search"
              onClick={() => { setQuery(""); search.current?.focus(); }}><Icon name="close" /></button>}
          </label>
          <label className={styles.queueSort}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3 8 4-4 4 4M7 4v16m14-4-4 4-4-4m4 4V4" />
            </svg>
            <span>Sort</span>
            <select value={sort} aria-label="Sort submissions" onChange={(event) => setSort(event.target.value as ReviewSort)}>
              <option value="pending">Pending first</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name-az">Name · A to Z</option>
              <option value="name-za">Name · Z to A</option>
              <option value="title-az">Agreement · A to Z</option>
              <option value="email-az">Email · A to Z</option>
            </select>
          </label>
          <div className={styles.queueFilters} role="group" aria-label="Filter by review status">
            {(["all", "pending", "reviewed"] as const).map((value) => {
              const count = value === "all" ? queue.length : value === "pending" ? pending : reviewedCount;
              const label = value === "all" ? "All" : value === "pending" ? "Awaiting" : "Reviewed";
              return <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {label}<span className={styles.filterCount}>{count}</span>
              </button>;
            })}
          </div>
          {unavailable && <p className="banner" role="alert">The review queue could not be loaded.</p>}
          {!loading && !unavailable && !queue.length && <EmptyState review onAction={onDone} />}
          {pageInfo?.hasNextPage && <p className={styles.queueHint}>Search covers loaded submissions. Load more to include older requests.</p>}
          {loadError && <p className="banner" data-tone="bad" role="alert">{loadError}</p>}
          {!loading && !unavailable && queue.length > 0 && visibleQueue.length === 0 && <div className={styles.queueEmpty}>
            <strong>No matches</strong><span>Nothing matches {query.trim() ? `“${query.trim()}”` : "in this filter"}.</span>
            <button type="button" className="btn secondary" onClick={() => { setQuery(""); setFilter("all"); search.current?.focus(); }}>Clear search and filter</button>
          </div>}
          <div className={styles.queueList}>
            {visibleQueue.map((item, index) => {
              const sender = item.review.sender;
              const senderName = [sender?.first, sender?.last].filter((part) => part?.trim()).join(" ") || item.pa || "Party A";
              return <button type="button" className={styles.queueItem} key={item.id} aria-pressed={selected === item.id}
                onClick={() => { if (item.id !== selected && mayLeave()) { onDirty(false); setSelected(item.id); } }}>
                <span className={styles.queueItemHead}><span className={styles.queueIndex} aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.queueAvatar} aria-hidden="true">{initials(item)}</span>
                  <span className={styles.queueItemTitles}><strong>{item.title}</strong><small>{senderName}</small></span>
                  <span className={styles.badge} data-status={item.review.status}>{item.review.status === "pending" ? "Awaiting" : "Reviewed"}</span>
                </span>
              </button>;
            })}
          </div>
          {pageInfo?.hasNextPage && <button type="button" className={"btn secondary " + styles.refresh} onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Load more submissions"}
          </button>}
          {queue.length > 0 && <p className={styles.queueShowing} aria-live="polite">Showing {visibleQueue.length} of {queue.length}</p>}
          {failed && <button type="button" className={"btn secondary " + styles.refresh} onClick={() => {
            if (mayLeave()) { onDirty(false); setFailed(false); setRemote(null); setRefresh((n) => n + 1); }
          }}>Refresh queue</button>}
        </section>
        {active ? <AdvisorEditor key={active.id} contract={active} category={templateById(active.templateId, catalog).cat} onDirty={onDirty} onToast={onToast}
          onUpdated={(next) => { setRemote((items) => (items ?? []).map((item) => item.id === next.id ? contractListItem(next) : item)); setActive(next); onUpdated({ ...next, review: ownerReview(next.review) }); }} /> :
          activeSummary && !activeError ? <EditorLoadingSkeleton label="Opening the submission" /> :
          activeError ? <div className={styles.pick} role="alert"><span>{activeError}</span><button className="btn secondary" type="button" onClick={() => setActiveGeneration((value) => value + 1)}>Retry</button></div> :
          queue.length > 0 && <div className={styles.pick}><span className={styles.pickIcon}><Icon name="review" /></span><strong>Choose a contract to review</strong><span>Select a request from the inbox to read the document and start editing.</span></div>}
      </div>
    </section>
  );
}
