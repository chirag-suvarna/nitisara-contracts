"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { templateById } from "@/lib/contracts/catalog";
import type { PublicContract } from "@/lib/contracts/records";
import type { ContractTemplate } from "@/lib/contracts/types";
import { ownerReview, reviewBadge } from "@/lib/contracts/review";
import { documentForSavedContract } from "@/lib/contracts/saved-input";
import { apiJson } from "./client-api";
import { ContractThumbnail } from "./contract-thumbnail";
import { DocumentPreview, RiskNotes } from "./document-preview";
import { downloadGenerated } from "./files";
import { Icon } from "./icons";
import { when } from "./review-date";
import { closeMenu } from "./shell-effects";
import { useModal } from "./use-dialog";
import catalogue from "./templates-view.module.css";
import styles from "./library-views.module.css";

const AdvisorEditor = dynamic(() => import("./advisor-editor").then((module) => module.AdvisorEditor), {
  loading: () => <p role="status">Opening document editor…</p>,
});
type Version = "original" | "reviewed";
const parties = (contract: PublicContract) => (contract.pa || "Party A") + " ↔ " + (contract.pb || "Party B");

function Download({ contract, version = "original", menu = false, generatorStyle = false }: { contract: PublicContract; version?: Version; menu?: boolean; generatorStyle?: boolean }) {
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
      {menu && <button className={generatorStyle ? "btn " + styles.generatorDownload : styles.dark} type="button" popoverTarget={id} data-menu-button disabled={busy} aria-label={`Download ${version} version`}>
        <Icon name="download" />Download {generatorStyle ? <Icon name="chevron" /> : <span aria-hidden="true">⌄</span>}
      </button>}
      <div className={menu ? "menu " + styles.menu : styles.formats} id={menu ? id : undefined} popover={menu ? "auto" : undefined} role={menu ? "menu" : "group"} aria-label={menu ? "Download formats" : `Download ${version} version`}>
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

type Preview = { id: string } | null;
export function DoneView({ contracts, catalog, plain, accountKnown, canOpenReview, onRequestReview, onBrowse, onOpenReview }: {
  contracts: readonly PublicContract[];
  catalog: readonly ContractTemplate[];
  plain: boolean;
  accountKnown: boolean;
  canOpenReview: boolean;
  onRequestReview: (contract: PublicContract) => void;
  onBrowse: () => void;
  onOpenReview: (id: string) => void;
}) {
  const [preview, setPreview] = useState<Preview>(null);
  const awaitingReview = contracts.filter((contract) => contract.review.status === "pending").length;
  const reviewed = contracts.filter((contract) => contract.review.status === "reviewed").length;
  return (
    <section className={styles.library} aria-labelledby="done-heading">
      <header className={styles.header}>
        <div className={styles.headerIntro}><span className={styles.kicker}>CONTRACT LIBRARY</span><h1 id="done-heading">My generated contracts</h1>
          <p>Preview and download your saved contracts, or request an advisor review from a contract card. Reviewed contracts include both the original and advisor version.</p></div>
        <button className="btn" type="button" onClick={onBrowse}><Icon name="plus" />New contract</button>
      </header>
      {!accountKnown && <p className="banner" role="alert">The document store is unavailable. Saved contracts cannot be listed.</p>}
      {accountKnown && contracts.length > 0 && <div className={styles.overview} role="group" aria-label="Contract overview">
        <div className={styles.stat}><span className={styles.statIcon}><Icon name="file-done" /></span><span><small>Saved contracts</small><strong>{contracts.length}</strong></span></div>
        <div className={styles.stat} data-status="pending"><span className={styles.statIcon}><Icon name="clock" /></span><span><small>Awaiting review</small><strong>{awaitingReview}</strong></span></div>
        <div className={styles.stat} data-status="reviewed"><span className={styles.statIcon}><Icon name="done" /></span><span><small>Reviewed</small><strong>{reviewed}</strong></span></div>
      </div>}
      {accountKnown && !contracts.length && <EmptyState onAction={onBrowse} />}
      <div className={styles.cards}>
        {contracts.map((contract) => {
          const template = templateById(contract.templateId, catalog);
          const review = contract.review;
          return (
            <article className={styles.card} key={contract.id}>
              <div className={catalogue.preview} style={{ backgroundColor: template.bg }} aria-hidden="true"><ContractThumbnail template={template} title={contract.title} /></div>
              <div className={catalogue.cardBody}>
                <div className={catalogue.tags}><span>{template.cat}</span></div>
                <h2>{contract.title}</h2><p className={catalogue.description}>{parties(contract)}</p>
                <div className={catalogue.details}><span><Icon name="clock" />{when(contract.createdAt)}</span>{contract.city && <span>{contract.city}</span>}</div>
                <button className={styles.previewLink} type="button" onClick={() => setPreview({ id: contract.id })} aria-label={"Tap to preview PDF: " + contract.title}><Icon name="review" />Tap to preview PDF</button>
                <Download contract={contract} menu />
                {review.status === "pending" && <div className={styles.statusPanel} data-status="pending"><span className={styles.badge} data-status="pending">Awaiting lawyer review</span><p className={styles.statusLine}>Sent {when(review.requestedAt)}. Your advisor can now review this contract.</p></div>}
                {review.status === "reviewed" && <div className={styles.statusPanel} data-status="reviewed"><span className={styles.badge} data-status="reviewed">Reviewed by lawyer advisor</span>
                  <p className={styles.statusLine}>Reviewed {when(review.reviewedAt)}. Compare the original with the published version below.</p></div>}
                <div className={styles.actions}>
                  {contract.reviewed?.length ? <button className="btn" type="button" onClick={() => setPreview({ id: contract.id })}>Compare versions</button> : null}
                  {review.status === "none" ? <div className={styles.reviewPrompt}>
                    <span className={styles.promptIcon}><Icon name="review" /></span>
                    <span className={styles.promptCopy}><strong>Want an advisor’s review?</strong><small>Send this contract to your lawyer advisor.</small></span>
                    <button className={styles.reviewAction} type="button" onClick={() => onRequestReview(contract)}><Icon name="review" />Request advisor review</button>
                  </div> :
                    canOpenReview ? <button className="btn secondary" type="button" onClick={() => onOpenReview(contract.id)}>{review.status === "pending" ? "Open advisor panel" : "Advisor panel"}</button> : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <SavedPreview contract={contracts.find((item) => item.id === preview?.id)} catalog={catalog} plain={plain} onClose={() => setPreview(null)} />
    </section>
  );
}

function SavedPreview({ contract, catalog, plain, onClose }: { contract?: PublicContract; catalog: readonly ContractTemplate[]; plain: boolean; onClose: () => void }) {
  const ref = useModal(Boolean(contract));
  const [version, setVersion] = useState<Version>("original");
  useEffect(() => { setVersion("original"); }, [contract?.id]);
  const original = contract && documentForSavedContract(contract, "original", catalog);
  const reviewed = contract?.reviewed?.length ? documentForSavedContract(contract, "reviewed", catalog) : null;
  const activeVersion: Version = version === "reviewed" && reviewed ? "reviewed" : "original";
  const activeDocument = activeVersion === "reviewed" ? reviewed : original;
  return (
    <dialog ref={ref} className={"sheet " + styles.dialog} aria-labelledby="saved-preview-title" closedby="any" data-dismiss="any" onClose={onClose}>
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

export function ReviewView({ onUpdated, onToast, onDone, initialSelection, onDirtyChange, onPendingChange }: {
  onUpdated: (contract: PublicContract) => void;
  onToast: (text: string) => void; onDone: () => void; initialSelection: string | null;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: number) => void;
}) {
  const [remote, setRemote] = useState<PublicContract[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState(initialSelection);
  const [refresh, setRefresh] = useState(0);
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
    void apiJson<{ contracts: PublicContract[]; truncated: boolean }>("/api/v1/contracts/review", { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      setFailed(!result.ok);
      if (result.ok) { setRemote(result.data.contracts); setTruncated(result.data.truncated); }
    });
    return () => controller.abort();
  }, [refresh]);

  const queue = (remote ?? []).filter((item) => item.review.status !== "none").sort((a, b) =>
    Number(a.review.status !== "pending") - Number(b.review.status !== "pending") || (b.review.requestedAt ?? "").localeCompare(a.review.requestedAt ?? ""));
  const pending = queue.filter((item) => item.review.status === "pending").length;
  useEffect(() => { onPendingChange?.(pending); }, [onPendingChange, pending]);
  const active = queue.find((item) => item.id === selected);
  const loading = !remote && !failed;
  const unavailable = failed;
  return (
    <section className={styles.library} aria-labelledby="review-heading">
      <header className={`${styles.header} ${styles.reviewHeader}`}><div className={styles.headerIntro}><span className={styles.kicker}>LEGAL REVIEW · CASEWORK</span><h1 id="review-heading">Review desk</h1>
        <p>Read each submitted agreement, make focused edits, and publish the reviewed wording for its owner.</p></div>
        {!loading && (!unavailable || queue.length > 0) && <div className={styles.reviewStats} role="group" aria-label="Review queue summary">
          <div className={styles.reviewStat} data-status="pending"><span className={styles.statIcon}><Icon name="clock" /></span><span><strong>{pending}</strong><small>Open requests</small></span></div>
          <div className={styles.reviewStat} data-status="reviewed"><span className={styles.statIcon}><Icon name="done" /></span><span><strong>{queue.length - pending}</strong><small>Completed</small></span></div>
        </div>}
      </header>
      <div className={styles.reviewLayout}>
        <section className={styles.queue} aria-label="Contracts for review" aria-busy={loading}><div className={styles.queueHeading}><div><span className={styles.kicker}>INBOX</span><h2>Submissions</h2></div><span className={styles.queueCount}>{queue.length}</span></div>
          <p className={styles.queueHint}>Pending requests first · Select a contract to review.</p>
          {loading && <p role="status">Loading the review queue…</p>}
          {unavailable && <p className="banner" role="alert">The review queue could not be loaded.</p>}
          {!loading && !unavailable && !queue.length && <EmptyState review onAction={onDone} />}
          {truncated && <p className={styles.queueHint}>Showing the 200 most recent submissions.</p>}
          {queue.map((item) => (
            <button type="button" className={styles.queueItem} key={item.id} aria-pressed={selected === item.id} onClick={() => { if (item.id !== selected && mayLeave()) { onDirty(false); setSelected(item.id); } }}>
              <span className={styles.queueTitle}><strong>{item.title}</strong><span className={styles.badge} data-status={item.review.status}>{reviewBadge(item.review.status)}</span></span>
              <span className={styles.queueParties}>{parties(item)}</span>
              {item.review.sender && <span className={styles.queueSender}>Submitted by {[item.review.sender.first, item.review.sender.last].filter(Boolean).join(" ") || item.review.sender.email}</span>}
              <small className={styles.queueDate}>{item.review.status === "pending" ? "Requested " + when(item.review.requestedAt) : "Completed " + when(item.review.reviewedAt)}</small>
            </button>
          ))}
          {(failed || queue.length > 0) && <button type="button" className={"btn secondary " + styles.refresh} onClick={() => {
            if (mayLeave()) { onDirty(false); setFailed(false); setRemote(null); setRefresh((n) => n + 1); }
          }}>Refresh queue</button>}
        </section>
        {active ? <AdvisorEditor key={active.id + (active.reviewRevision ?? "")} contract={active} onDirty={onDirty} onToast={onToast}
          onUpdated={(next) => { setRemote((items) => (items ?? []).map((item) => item.id === next.id ? next : item)); onUpdated({ ...next, review: ownerReview(next.review) }); }} /> :
          queue.length > 0 && <div className={styles.pick}><span className={styles.pickIcon}><Icon name="review" /></span><strong>Choose a contract to review</strong><span>Select a request from the inbox to read the document and start editing.</span></div>}
      </div>
    </section>
  );
}
