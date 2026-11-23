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
import styles from "./library-views.module.css";

const { nodes, marks } = reviewSchema;

function align(value: "left" | "center"): Command {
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
], [
  ["Undo", toolIcon("M8 5 4 9l4 4 M4 9h9a7 7 0 0 1 0 14h-3"), undo],
  ["Redo", toolIcon("m16 5 4 4-4 4 M20 9h-9a7 7 0 0 0 0 14h3"), redo],
  ["Clear formatting", toolIcon("m5 5 14 14 M6 20h13 M10 4h9M12.5 4 9 20"), clearMarks],
]];

export function AdvisorEditor({ contract, onUpdated, onToast, onDirty }: {
  contract: PublicContract;
  onUpdated: (value: PublicContract) => void;
  onToast: (message: string) => void;
  onDirty: (value: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const lastTextSelection = useRef<{ from: number; to: number; text: string } | null>(null);
  const rightClickPending = useRef(false);
  const [note, setNote] = useState(contract.review.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; from: number; to: number; text: string } | null>(null);
  const [editSelection, setEditSelection] = useState<{ x: number; y: number; from: number; to: number } | null>(null);
  const [replacement, setReplacement] = useState("");
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const selectionEditRef = useRef<HTMLFormElement>(null);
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
    if (action === "reopen" && dirty && !window.confirm("Reopen the published version and discard these unsaved edits?")) return;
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
    <article className={styles.editor}>
      <header className={styles.editorHead}>
        <div className={styles.editorTitle}><span className={styles.kicker}>DOCUMENT UNDER REVIEW</span><h3>{contract.title}</h3>
          <p>{contract.pa || "Party A"} ↔ {contract.pb || "Party B"} · Sent {when(contract.review.requestedAt)}</p></div>
        <span className={styles.badge} data-status={contract.review.status}>{reviewed ? "Reviewed · " + when(contract.review.reviewedAt) : "Awaiting review"}</span>
      </header>
      <dl className={styles.sender} aria-label="User who sent this contract for review">
        {([["First name", sender?.first], ["Last name", sender?.last], ["Email ID", sender?.email], ["Contact number", sender?.phone]] as const).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>
        ))}
      </dl>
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
        <span>Select wording · right-click for quick edits</span>
      </div>
      <div ref={host} onMouseDownCapture={rememberRightClickSelection} onContextMenu={showContextMenu} />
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
      <label className={styles.note}>Note for the user (optional) — what you changed and why
        <textarea value={note} maxLength={LIMITS.notes} disabled={busy} placeholder="e.g. Tightened the notice period to 30 days, added a late-payment cap, and fixed the jurisdiction clause."
          onChange={(event) => { setNote(event.target.value); setDirty(true); onDirty(true); }} />
      </label>
      {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
      <div className={styles.editorActions}>
        <button className="btn secondary" type="button" disabled={busy} onClick={() => void send("save")}>Save edits</button>
        <button className="btn" type="button" disabled={busy} onClick={() => void send("mark")}><Icon name="done" />{reviewed ? "Save as reviewed again" : "Mark as reviewed"}</button>
        {reviewed && <button className="btn secondary" type="button" disabled={busy} onClick={() => void send("reopen")}>Reopen review</button>}
        {dirty && <span role="status">Unsaved edits</span>}
      </div>
      <p className={styles.footnote}>Your edits are saved as the reviewed version. Done shows both versions, with the original marked “Generated first”.</p>
    </article>
  );
}

