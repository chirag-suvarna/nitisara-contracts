"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { baseKeymap, setBlockType, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { liftListItem, splitListItem, wrapInList } from "prosemirror-schema-list";
import { EditorState, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

import { LIMITS } from "@/lib/contracts/input";
import type { PublicContract } from "@/lib/contracts/records";
import { initialReviewDocument, reviewSchema } from "@/lib/contracts/review-document";
import { apiJson, errorText } from "./client-api";
import { Icon } from "./icons";
import { when } from "./review-date";
import { useModal } from "./use-dialog";
import styles from "./library-views.module.css";

const { nodes, marks } = reviewSchema;

function align(value: "left" | "center" | "right"): Command {
  return (state, dispatch) => {
    const transaction = state.tr;
    state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
      if (node.isTextblock) transaction.setNodeMarkup(pos, undefined, { ...node.attrs, align: value });
    });
    if (transaction.docChanged) dispatch?.(transaction);
    return transaction.docChanged;
  };
}

function list(kind: "bullet_list" | "ordered_list"): Command {
  return (state, dispatch) => {
    const { $from } = state.selection;
    for (let depth = $from.depth; depth > 0; depth--) {
      const ancestor = $from.node(depth);
      if (ancestor.type === nodes[kind]) return liftListItem(nodes.list_item)(state, dispatch);
      if (ancestor.type === nodes.bullet_list || ancestor.type === nodes.ordered_list) {
        dispatch?.(state.tr.setNodeMarkup($from.before(depth), nodes[kind]));
        return true;
      }
    }
    return wrapInList(nodes[kind])(state, dispatch);
  };
}

const clearMarks: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  dispatch?.(empty ? state.tr.setStoredMarks([]) : state.tr.removeMark(from, to));
  return true;
};

const REVIEW_STEPS = ["Overview", "Edit agreement", "Note & publish"] as const;

function toolIcon(path: string) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

type Control = readonly [label: string, glyph: ReactNode, command: Command];
const controlGroups: readonly (readonly Control[])[] = [[
  ["Bold", "B", toggleMark(marks.bold)], ["Italic", "I", toggleMark(marks.italic)],
  ["Underline", "U", toggleMark(marks.underline)], ["Strikethrough", "S", toggleMark(marks.strike)],
], [
  ["Clause heading", "H", setBlockType(nodes.heading)], ["Normal text", "¶", setBlockType(nodes.paragraph)],
], [
  ["Bullet list", toolIcon("M9 6h11M9 12h11M9 18h11 M4.4 6h.2M4.4 12h.2M4.4 18h.2"), list("bullet_list")],
  ["Numbered list", toolIcon("M10 6h10M10 12h10M10 18h10 M4 6h1v4M4 14h2l-2 3h2.5"), list("ordered_list")],
], [
  ["Align left", toolIcon("M4 6h16M4 11h10M4 16h16M4 21h10"), align("left")],
  ["Align centre", toolIcon("M4 6h16M7 11h10M4 16h16M7 21h10"), align("center")],
  ["Align right", toolIcon("M4 6h16M10 11h10M4 16h16M10 21h10"), align("right")],
], [
  ["Undo", toolIcon("M8 5 4 9l4 4 M4 9h9a7 7 0 0 1 0 14h-3"), undo],
  ["Redo", toolIcon("m16 5 4 4-4 4 M20 9h-9a7 7 0 0 0 0 14h3"), redo],
  ["Clear formatting", toolIcon("m5 5 14 14 M6 20h13 M10 4h9M12.5 4 9 20"), clearMarks],
]];

export function AdvisorEditor({ contract, category, onUpdated, onToast, onDirty }: {
  contract: PublicContract;
  category: string;
  onUpdated: (value: PublicContract) => void;
  onToast: (message: string) => void;
  onDirty: (value: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const lastTextSelection = useRef<{ from: number; to: number; text: string } | null>(null);
  const rightClickPending = useRef(false);
  const [note, setNote] = useState(contract.review.note);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; from: number; to: number; text: string } | null>(null);
  const [editSelection, setEditSelection] = useState<{ x: number; y: number; from: number; to: number } | null>(null);
  const [replacement, setReplacement] = useState("");
  const [confirmAction, setConfirmAction] = useState<"mark" | "reopen" | null>(null);
  const confirmation = useModal(Boolean(confirmAction));
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const selectionEditRef = useRef<HTMLFormElement>(null);
  const article = useRef<HTMLElement>(null);
  const reviewed = contract.review.status === "reviewed";
  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView(host.current, {
      state: EditorState.create({
        doc: initialReviewDocument(contract),
        plugins: [history(), keymap({
          "Mod-b": toggleMark(marks.bold), "Mod-i": toggleMark(marks.italic), "Mod-u": toggleMark(marks.underline),
          "Mod-z": undo, "Mod-y": redo, "Shift-Mod-z": redo, Enter: splitListItem(nodes.list_item),
        }), keymap(baseKeymap)],
      }),
      attributes: {
        class: styles.paper, role: "textbox", "aria-multiline": "true",
        "aria-label": "Editable contract document", spellcheck: "true",
      },
      dispatchTransaction(transaction) {
        const next = view.state.apply(transaction);
        if (transaction.docChanged) lastTextSelection.current = null;
        else if (!next.selection.empty) {
          lastTextSelection.current = {
            from: next.selection.from,
            to: next.selection.to,
            text: next.doc.textBetween(next.selection.from, next.selection.to, "\n"),
          };
        } else if (!rightClickPending.current) lastTextSelection.current = null;
        view.updateState(next);
        if (transaction.docChanged) {
          setDirty(true);
          onDirty(true);
        }
      },
    });
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, [contract, onDirty]);

  useEffect(() => {
    if (contextMenu) contextMenuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [contextMenu]);

  useEffect(() => {
    if (editSelection) selectionEditRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  }, [editSelection]);

  useEffect(() => {
    if (step !== 2) { setContextMenu(null); setEditSelection(null); }
    const heading = article.current?.querySelector<HTMLElement>("[data-step-heading]");
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "nearest" });
  }, [step]);

  useEffect(() => {
    if (!contextMenu && !editSelection) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || contextMenuRef.current?.contains(target) || selectionEditRef.current?.contains(target)) return;
      setContextMenu(null);
      setEditSelection(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setContextMenu(null); setEditSelection(null); editor.current?.focus(); }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu, editSelection]);

  function runCommand(command: Command) {
    const view = editor.current;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
    setContextMenu(null);
  }

  function showContextMenu(event: MouseEvent<HTMLDivElement>) {
    const view = editor.current;
    if (!view) return;
    event.preventDefault();
    const selection = view.state.selection;
    const saved = selection.empty ? lastTextSelection.current : {
      from: selection.from,
      to: selection.to,
      text: view.state.doc.textBetween(selection.from, selection.to, "\n"),
    };
    rightClickPending.current = false;
    setContextMenu({
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 252)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - (window.innerWidth <= 620 ? 370 : 304))),
      from: saved?.from ?? selection.from,
      to: saved?.to ?? selection.to,
      text: saved?.text ?? "",
    });
  }

  function rememberRightClickSelection(event: MouseEvent<HTMLDivElement>) {
    rightClickPending.current = event.button === 2;
    if (event.button !== 2) { lastTextSelection.current = null; return; }
    const view = editor.current;
    const selection = view?.state.selection;
    if (!view || !selection || selection.empty) return;
    lastTextSelection.current = {
      from: selection.from,
      to: selection.to,
      text: view.state.doc.textBetween(selection.from, selection.to, "\n"),
    };
  }

  function beginSelectionEdit() {
    if (!contextMenu || contextMenu.from === contextMenu.to) return;
    setReplacement(contextMenu.text);
    setEditSelection(contextMenu);
    setContextMenu(null);
  }

  function replaceSelection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const view = editor.current;
    if (!view || !editSelection) return;
    view.dispatch(view.state.tr.insertText(replacement, editSelection.from, editSelection.to));
    view.focus();
    setEditSelection(null);
  }

  async function send(action: "mark" | "save" | "reopen") {
    const view = editor.current;
    if (!view || busy) return;
    setBusy(true);
    setError("");
    view.setProps({ editable: () => false });
    try {
      const result = await apiJson<{ contract: PublicContract }>("/api/v1/contracts/review", {
        method: "POST", body: JSON.stringify({
          action, contractId: contract.id, revision: contract.reviewRevision ?? "",
          ...(action === "reopen" ? {} : { document: JSON.stringify(view.state.doc.toJSON()), note }),
        }),
      });
      if (view.isDestroyed) return;
      if (!result.ok) { setError(errorText(result.data, "The review could not be saved.")); return; }
      setDirty(false);
      onDirty(false);
      onUpdated(result.data.contract);
      onToast(action === "save" ? "Edits saved. Publish the review to share it with the user." : action === "mark" ? "Marked as reviewed. Both versions are available in Done." : "Review reopened.");
    } catch {
      setError("The review could not be saved. Try again.");
    } finally {
      if (!view.isDestroyed) view.setProps({ editable: () => true });
      if (!view.isDestroyed) setBusy(false);
    }
  }

  const sender = contract.review.sender;
  return (
    <article ref={article} className={styles.editor}>
      <header className={styles.editorHead}>
        <div className={styles.editorTitle}><h3>{contract.title}</h3>
        </div>
        <span className={styles.badge} data-status={contract.review.status}>{reviewed ? "Reviewed" : "Awaiting review"}</span>
      </header>
      <div className={styles.reviewSteps} role="group" aria-label="Review steps">
        {REVIEW_STEPS.map((label, index) => {
          const number = index + 1;
          return <span key={label} className={styles.reviewStep} data-state={number === step ? "current" : number < step ? "done" : "upcoming"}
            aria-current={number === step ? "step" : undefined}>
            <b aria-hidden="true">{number < step ? "✓" : number}</b>{label}
          </span>;
        })}
      </div>
      <section className={styles.stepPanel} hidden={step !== 1} aria-labelledby="review-overview-title">
        <p className={styles.panelLede}>Who sent this, and when — the whole submission at a glance.</p>
        <h4 className={styles.srOnly} id="review-overview-title" data-step-heading tabIndex={-1}>Overview</h4>
        <dl className={styles.detailGrid} aria-label="Review submission details">
          {([
            ["First name", sender?.first], ["Last name", sender?.last], ["Email", sender?.email],
            ["Contact", sender?.phone], ["Other party", contract.pb], ["Category", category],
            ...(contract.extra ? [["Reference", contract.extra] as const] : []),
            ["Generated", when(contract.createdAt)],
            [reviewed ? "Sent" : "Requested", when(contract.review.requestedAt)],
            ...(reviewed ? [["Reviewed", when(contract.review.reviewedAt)] as const] : []),
          ] as const).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>
          ))}
        </dl>
        <div className={styles.wizardActions}>
          <span className={styles.stepHint}>Step 1 of 3</span>
          <button className="btn" type="button" onClick={() => setStep(2)}>Start editing →</button>
        </div>
      </section>
      <section className={styles.stepPanel} hidden={step !== 2} aria-labelledby="review-edit-title">
        <h4 className={styles.srOnly} id="review-edit-title" data-step-heading tabIndex={-1}>Edit agreement</h4>
        <div className={styles.reviewSheet}>
          <div className={styles.toolbar} role="toolbar" aria-label="Document formatting">
            {controlGroups.map((group, index) => (
              <Fragment key={group[0][0]}>
                {index > 0 && <i className={styles.toolbarDivider} aria-hidden="true" />}
                {group.map(([label, glyph, command]) => (
                  <button key={label} type="button" aria-label={label} title={label} disabled={busy}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => {
                      const view = editor.current;
                      if (view) { command(view.state, view.dispatch, view); view.focus(); }
                    }}>{glyph}</button>
                ))}
              </Fragment>
            ))}
          </div>
          <div className={styles.paperWrap} ref={host} onMouseDownCapture={rememberRightClickSelection} onContextMenu={showContextMenu} />
        </div>
        {contextMenu && <div ref={contextMenuRef} className={styles.contextMenu} role="menu" aria-label="Text editing options"
          style={{ left: contextMenu.x, top: contextMenu.y }} onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
            const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
            if (!items.length) return;
            const current = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
              : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
            event.preventDefault();
            items[next]?.focus();
          }}>
          {contextMenu.from !== contextMenu.to && <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={beginSelectionEdit}>Edit selected text…</button>}
          <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(toggleMark(marks.bold))}>Bold</button>
          <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(toggleMark(marks.italic))}>Italic</button>
          <span className={styles.contextDivider} aria-hidden="true" />
          <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(setBlockType(nodes.heading))}>Make clause heading</button>
          <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(setBlockType(nodes.paragraph))}>Use normal text</button>
          <button type="button" role="menuitem" onMouseDown={(event) => event.preventDefault()} onClick={() => runCommand(undo)}>Undo last edit</button>
        </div>}
        {editSelection && <form ref={selectionEditRef} className={styles.selectionEdit} aria-label="Edit selected text"
          style={{ left: Math.max(8, Math.min(editSelection.x, window.innerWidth - 332)), top: Math.max(8, Math.min(editSelection.y, window.innerHeight - (window.innerWidth <= 620 ? 330 : 252))) }}
          onSubmit={replaceSelection} onContextMenu={(event) => event.preventDefault()}>
          <label>Replace selected wording<textarea aria-label="Replacement wording" value={replacement} maxLength={60_000} rows={4} onChange={(event) => setReplacement(event.target.value)} /></label>
          <div><button type="button" className="btn secondary" onClick={() => { setEditSelection(null); editor.current?.focus(); }}>Cancel</button>
            <button type="submit" className="btn">Apply edit</button></div>
        </form>}
        <div className={styles.wizardActions}>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => setStep(1)}>← Details</button>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => void send("save")}>Save edits</button>
          <button className="btn" type="button" disabled={busy} onClick={() => setStep(3)}>Note &amp; publish →</button>
          {dirty && <span role="status">Unsaved edits</span>}
        </div>
      </section>
      <section className={styles.stepPanel} hidden={step !== 3} aria-labelledby="review-publish-title">
        <h4 className={styles.srOnly} id="review-publish-title" data-step-heading tabIndex={-1}>Note and publish</h4>
        <label className={styles.note}>Note for the user (optional)
          <textarea value={note} maxLength={LIMITS.notes} disabled={busy} placeholder="What you changed and why — e.g. tightened the notice period to 30 days."
            onChange={(event) => { setNote(event.target.value); setDirty(true); onDirty(true); }} />
        </label>
        <p className={styles.publishLine}>{reviewed
          ? "Already published as reviewed — publishing again updates the advisor version in Done."
          : "Publishing sends your edited wording to Done as the advisor version, next to the original."}</p>
        <div className={styles.wizardActions}>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => setStep(2)}>← Back to editing</button>
          <button className="btn secondary" type="button" disabled={busy} onClick={() => void send("save")}>Save edits</button>
          {reviewed && <button className="btn secondary" type="button" disabled={busy} onClick={() => setConfirmAction("reopen")}>Reopen review</button>}
          <button className="btn" type="button" disabled={busy} onClick={() => setConfirmAction("mark")}><Icon name="done" />{busy ? "Publishing…" : reviewed ? "Publish again" : "Publish reviewed version"}</button>
          {dirty && <span role="status">Unsaved edits</span>}
        </div>
        <p className={styles.footnote}>Your edits are saved as the reviewed version. Done shows both versions, with the original marked “Generated first”.</p>
      </section>
      <dialog ref={confirmation} className={`sheet ${styles.confirmSheet}`} aria-labelledby="review-confirm-title"
        closedby="any" onClose={() => setConfirmAction(null)}>
        {confirmAction && <>
          <header className={styles.confirmHead}>
            <div>
              <h3 id="review-confirm-title">{confirmAction === "reopen" ? "Reopen this review?" : reviewed ? "Publish again?" : "Publish reviewed version?"}</h3>
              <p>{contract.title}</p>
            </div>
            <button type="button" className={styles.confirmClose} aria-label="Close confirmation" onClick={() => confirmation.current?.close()}><Icon name="close" /></button>
          </header>
          <div className={styles.confirmBody}>
            <p>{confirmAction === "reopen"
              ? "The contract returns to the queue as Awaiting review, ready to be edited and published again."
              : reviewed
                ? "This replaces the advisor version in Done with the wording you have edited here."
                : "Your edited wording becomes the advisor version in Done, shown next to the original."}</p>
            {confirmAction === "reopen" && dirty && <p className={styles.confirmNoNote}>Your unsaved edits will be discarded.</p>}
            {confirmAction === "mark" && (note.trim()
              ? <><strong>Note for the user</strong><blockquote>{note.trim()}</blockquote></>
              : <p className={styles.confirmNoNote}>No note added — go back to add one, or publish without it.</p>)}
            <div className={styles.confirmActions}>
              <button type="button" className="btn secondary" onClick={() => confirmation.current?.close()}>
                {confirmAction === "reopen" ? "Keep reviewed" : "Back"}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => {
                const action = confirmAction;
                confirmation.current?.close();
                if (action) void send(action);
              }}>
                {confirmAction === "reopen" ? "Reopen review" : reviewed ? "Publish again" : "Publish reviewed version"}
              </button>
            </div>
          </div>
        </>}
      </dialog>
      {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
    </article>
  );
}

