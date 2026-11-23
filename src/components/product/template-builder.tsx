"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";

import { CATEGORIES } from "@/lib/contracts/catalog";
import { formatFieldAnswer } from "@/lib/contracts/document";
import { templateDecision } from "@/lib/contracts/flows";
import { choiceField, LIMITS, readClauseFields } from "@/lib/contracts/input";
import { occurrences, parseTemplateText, reanchorClauseFields } from "@/lib/contracts/parse-template";
import type { PublicTemplate, ServiceState } from "@/lib/contracts/records";
import { CLAUSE_FIELD_TYPES, type ClauseField, type TemplateContent } from "@/lib/contracts/types";
import { API_BODY_LIMIT_BYTES } from "@/lib/http/limits";

import { apiJson, errorText } from "./client-api";
import { ClauseAnswer } from "./clause-answer";
import styles from "./template-builder.module.css";

const STEPS = ["Upload document", "Highlight & questions", "Details & add"] as const;
const DEFAULT_SETTINGS = { cat: "Business", pa: "First party", pb: "Second party", amt: "Value / amount (₹)", extra: "Subject of the contract" };
const LABELS = { pa: "Party A is called", pb: "Party B is called", amt: "Amount field label", extra: "Key detail field label" };

type Anchor = Pick<ClauseField, "para" | "start" | "end" | "text">;
type DraftField = ClauseField & { choices: string };


function Paper({ paragraphs, fields, answers, documentRef }: {
  paragraphs: readonly string[];
  fields: readonly DraftField[];
  answers?: Readonly<Record<string, string>>;
  documentRef?: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className={styles.paper} ref={documentRef} aria-label="Template wording" tabIndex={documentRef ? 0 : undefined}>
      {paragraphs.map((paragraph, para) => {
        let cursor = 0;
        const highlights = fields.filter((field) => field.para === para).sort((a, b) => a.start - b.start);
        return (
          <p key={para} data-paragraph={para}>
            {highlights.map((field) => {
              const before = paragraph.slice(cursor, field.start);
              cursor = field.end;
              const answer = formatFieldAnswer(field.type, answers?.[field.id] ?? "");
              return <Fragment key={field.id}>{before}<mark data-answered={Boolean(answer)}>{answer || field.text}</mark></Fragment>;
            })}
            {paragraph.slice(cursor)}
          </p>
        );
      })}
    </div>
  );
}

function chosenText(doc: HTMLDivElement): Anchor | "multiple" | null {
  const selected = document.getSelection();
  if (!selected?.rangeCount || selected.isCollapsed || !doc.contains(selected.anchorNode) || !doc.contains(selected.focusNode)) return null;
  const range = selected.getRangeAt(0);
  const startElement = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
  const endElement = range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
  const paragraph = startElement?.closest<HTMLParagraphElement>("[data-paragraph]");
  if (!paragraph || paragraph !== endElement?.closest("[data-paragraph]")) return "multiple";
  const before = document.createRange();
  before.selectNodeContents(paragraph);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const text = range.toString();
  return text.trim() ? { para: Number(paragraph.dataset.paragraph), start, end: start + text.length, text } : null;
}

function readDraftFields(fields: readonly DraftField[]): ClauseField[] {
  return fields.map(({ choices, ...field }) => ({
    ...field,
    options: choiceField(field.type) ? choices.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [],
  }));
}

export function TemplateBuilder({ store, templates, onUploaded, onRemoved, onGenerate, onToast }: {
  store: ServiceState;
  templates: readonly PublicTemplate[];
  onUploaded: (template: PublicTemplate) => void;
  onRemoved: (id: string) => void;
  onGenerate: (template: PublicTemplate) => void;
  onToast: (message: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [fields, setFields] = useState<DraftField[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<NonNullable<TemplateContent["settings"]>>(DEFAULT_SETTINGS);
  const [selection, setSelection] = useState<ReturnType<typeof chosenText>>(null);
  const [exact, setExact] = useState("");
  const [confirm, setConfirm] = useState<PublicTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [notice, setNotice] = useState("");
  const source = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = useRef<HTMLInputElement>(null);
  const fileRead = useRef(0);
  const paragraphs = parseTemplateText(text).slice(0, LIMITS.sections + 1);
  const clauseFields = readDraftFields(fields);

  useEffect(() => {
    heading.current?.focus();
    if (step !== 1) return;
    function select() {
      if (source.current) setSelection(chosenText(source.current));
    }
    document.addEventListener("selectionchange", select);
    return () => document.removeEventListener("selectionchange", select);
  }, [step]);

  function changeText(next: string, file = "") {
    fileRead.current++;
    const anchored = reanchorClauseFields(fields, paragraphs, parseTemplateText(next).slice(0, LIMITS.sections + 1));
    const previous = new Map(fields.map((field) => [field.id, field.choices]));
    setFields(anchored.map((field) => ({ ...field, choices: previous.get(field.id) ?? "" })));
    const dropped = fields.length - anchored.length;
    setNotice(dropped ? `${dropped} ${dropped === 1 ? "question was" : "questions were"} removed because the highlight could no longer be located.` : "");
    setText(next);
    setFileName(file);
    setSelection(null);
    setError("");
  }

  async function importFile(file: File | undefined) {
    if (!file || busy || reading) return;
    const read = ++fileRead.current;
    if (!/\.(txt|md)$/i.test(file.name) || file.size > API_BODY_LIMIT_BYTES) {
      setError("Choose a .txt or .md file under 64 KiB.");
      return;
    }
    setReading(true);
    try {
      const next = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (read !== fileRead.current) return;
      if (next.length > LIMITS.templateText || next.includes("\0")) {
        setError("Choose a UTF-8 text file with no more than 50,000 characters.");
        return;
      }
      changeText(next, file.name);
      setName((current) => current || file.name.replace(/\.(txt|md)$/i, "").slice(0, LIMITS.name));
    } catch {
      if (read === fileRead.current) setError("The file could not be read as UTF-8 text.");
    } finally {
      setReading(false);
    }
  }

  function intersects(anchor: Pick<Anchor, "para" | "start" | "end">): boolean {
    return fields.some((field) => field.para === anchor.para && anchor.start < field.end && anchor.end > field.start);
  }

  function addQuestion(anchor: Anchor | null) {
    if (!anchor) return;
    if (anchor.text.length > LIMITS.name || intersects(anchor) || fields.length >= LIMITS.custom) {
      setError(`Select up to ${LIMITS.name} characters outside existing questions. A template can have ${LIMITS.custom} questions.`);
      return;
    }
    setFields([...fields, { ...anchor, id: crypto.randomUUID(), question: "", type: "text", choices: "", required: false }]);
    setError("");
    setSelection(null);
    setExact("");
    requestAnimationFrame(() => question.current?.focus());
  }

  function addExact() {
    const phrase = exact.trim();
    for (const anchor of occurrences(paragraphs, phrase)) {
      if (intersects(anchor)) continue;
      addQuestion({ ...anchor, text: phrase });
      return;
    }
    setError("Enter an exact phrase that has no question yet, or select it in the document.");
  }

  function updateQuestion(id: string, changes: Partial<DraftField>) {
    setFields((current) => current.map((field) => field.id === id ? { ...field, ...changes } : field));
    if (changes.type) setAnswers((current) => ({ ...current, [id]: "" }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || reading) return;
    setError("");
    if (step === 0) {
      const result = templateDecision({ name: "Draft", text });
      if (result.status !== 200) {
        setError("Add an introduction and at least one clause. Keep each paragraph under 4,000 characters.");
        return;
      }
      setStep(1);
      return;
    }
    if (!readClauseFields(clauseFields, paragraphs)) {
      setStep(1);
      setError("Write each question and enter at least two distinct options for each drop-down or choice question.");
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }
    const payload = { name, text, fields: clauseFields, settings };
    const result = templateDecision(payload);
    if (result.status !== 200) {
      setError(errorText(result.body, "Enter a name and valid questions before saving."));
      return;
    }
    const body = JSON.stringify(payload);
    if (new TextEncoder().encode(body).length > API_BODY_LIMIT_BYTES) {
      setError("The template and question settings exceed 64 KiB. Shorten the wording or options.");
      return;
    }
    if (store !== "ready") {
      setError("The document store is unavailable. Your template is still open here.");
      return;
    }
    setBusy(true);
    const saved = await apiJson<{ template: PublicTemplate }>("/api/v1/templates", { method: "POST", body });
    setBusy(false);
    if (!saved.ok) {
      setError(errorText(saved.data, "The template could not be saved."));
      return;
    }
    onUploaded(saved.data.template);
    onToast("Template saved to your account.");
    setFields([]);
    setAnswers({});
    setText("");
    setFileName("");
    setNotice("");
    setName("");
    setSettings(DEFAULT_SETTINGS);
    setStep(0);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function remove() {
    if (!confirm) return;
    setBusy(true);
    const removed = await apiJson<{ ok: true }>(`/api/v1/templates?id=${encodeURIComponent(confirm.id)}`, { method: "DELETE" });
      if (!removed.ok) {
        setBusy(false);
        setRemoveError(errorText(removed.data, "The template could not be removed."));
        return;
      }
    onRemoved(confirm.id);
    setBusy(false);
    setConfirm(null);
    onToast("Template removed.");
  }

  return (
    <section aria-labelledby="upload-heading" className={styles.builder}>
      <h1 id="upload-heading">Contract template builder</h1>
      <p className="lede">Turn highlighted wording into questions people answer when generating a contract.</p>
      <form className="fields" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset className={styles.controls} disabled={busy || reading}>
        <ol className={styles.steps} aria-label="Template builder steps">
          {STEPS.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined}>{label}</li>)}
        </ol>
        <h2 ref={heading} tabIndex={-1}>{STEPS[step]}</h2>
        {step === 0 && <>
          <label className={styles.drop} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault();
            void importFile(event.dataTransfer.files[0]);
          }}>
            Drop a template file here or browse
            <small>Plain text or Markdown (.txt or .md)</small>
            <input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={(event) => {
              void importFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }} />
            {fileName && <small>{fileName}</small>}
          </label>
          <label>
            Template text
            <textarea rows={9} maxLength={LIMITS.templateText} value={text} onChange={(event) => changeText(event.target.value)}
              placeholder="Paste the introduction and clauses, separated by blank lines." />
          </label>
          {text && <div className="actions"><span>{paragraphs.length} paragraphs</span><button type="button" className="btn-quiet" onClick={() => changeText("")}>Clear wording</button></div>}
        </>}
        {step === 1 && <>
          <p className="note">Select words in one paragraph. The answer will replace the exact occurrence you highlight.</p>
          <Paper paragraphs={paragraphs} fields={fields} documentRef={source} />
          <div className="actions">
            <button type="button" className="btn secondary" disabled={!selection || selection === "multiple"}
              onMouseDown={(event) => event.preventDefault()} onClick={() => addQuestion(typeof selection === "object" ? selection : null)}>
              Make question from selection
            </button>
            <span className="note" aria-live="polite">{selection === "multiple" ? "Select text within one paragraph." : selection?.text}</span>
          </div>
          <div className={styles.split}>
            <label>Exact text to replace<input value={exact} maxLength={LIMITS.name} onChange={(event) => setExact(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addExact(); }
            }} /></label>
            <button type="button" className="btn secondary" onClick={addExact} disabled={!exact.trim()}>Make question from text</button>
          </div>
          {fields.map((field, index) => (
            <fieldset key={field.id} className={`fields ${styles.question}`}>
              <legend>Question {index + 1}</legend>
              <p className="note">Replaces <mark>{field.text}</mark> in paragraph {field.para + 1}.</p>
              <label>Question text<input ref={index === fields.length - 1 ? question : undefined} maxLength={LIMITS.name} value={field.question} onChange={(event) => updateQuestion(field.id, { question: event.target.value })} /></label>
              <label>Answer type<select value={field.type} onChange={(event) => {
                const type = event.target.value;
                if (Object.hasOwn(CLAUSE_FIELD_TYPES, type)) updateQuestion(field.id, { type: type as ClauseField["type"] });
              }}>
                {Object.entries(CLAUSE_FIELD_TYPES).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select></label>
              {choiceField(field.type) ? (
                <label>Options, one per line<textarea rows={3} maxLength={20 * (LIMITS.name + 1)} value={field.choices} onChange={(event) => updateQuestion(field.id, { choices: event.target.value })} /></label>
              ) : field.type !== "yesno" && field.type !== "date" ? (
                <label>Answer hint<input maxLength={LIMITS.name} value={field.placeholder ?? ""} onChange={(event) => updateQuestion(field.id, { placeholder: event.target.value })} /></label>
              ) : null}
              <div className="actions">
                <label className="switch"><input type="checkbox" checked={field.required ?? false} onChange={(event) => updateQuestion(field.id, { required: event.target.checked })} /> Must answer</label>
                <button type="button" className="btn-quiet" onClick={() => setFields(fields.filter((item) => item.id !== field.id))}>Remove question {index + 1}</button>
              </div>
            </fieldset>
          ))}
        </>}
        {step > 0 && <div className={styles.preview}>
          <div className="fields">
            <h3>{step === 1 ? "Test your questions" : "Questions at a glance"}</h3>
            {clauseFields.length ? clauseFields.map((field) => step === 1 ? (
              <ClauseAnswer key={field.id} field={field} value={answers[field.id] ?? ""}
                onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))} />
            ) : <p key={field.id}>{field.question}{field.required ? " (required)" : ""}</p>) : <p className="note">No custom questions added.</p>}
          </div>
          <div className="fields">
            <h3>Draft with test answers</h3>
            <Paper paragraphs={paragraphs} fields={fields} answers={answers} />
          </div>
        </div>}
        {step === 2 && <>
          <div className={styles.preview}>
            <label>Template name<input maxLength={LIMITS.name} value={name} onChange={(event) => setName(event.target.value)} required /></label>
            <label>Category<select value={settings.cat} onChange={(event) => setSettings({ ...settings, cat: event.target.value })}>
              {CATEGORIES.filter((category) => category !== "All").map((category) => <option key={category}>{category}</option>)}
            </select></label>
            {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((key) => <label key={key}>{LABELS[key]}
              <input maxLength={LIMITS.name} value={settings[key]} onChange={(event) => setSettings({ ...settings, [key]: event.target.value })} />
            </label>)}
          </div>
          <p className="note">Standard placeholders include {"{{Party A}}"}, {"{{Party B}}"}, {"{{Date}}"}, {"{{Amount}}"}, {"{{City}}"}, {"{{Term}}"}, and {"{{Subject}}"}. Test answers are cleared when you add the template.</p>
        </>}
        {notice && <p className="banner" role="status">{notice}</p>}
        {error && <p className="banner" data-tone="bad" role="alert">{error}</p>}
        <div className="actions">
          {step > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => { setStep(step - 1); setError(""); setSelection(null); }}>Back</button>}
          <button type="submit" className="btn" disabled={busy || reading || (step === 2 && !name.trim())}>{reading ? "Reading file…" : busy ? "Saving…" : step === 2 ? "Add template for generation" : "Next"}</button>
        </div>
        </fieldset>
      </form>
      <section className={styles.library} aria-labelledby="uploaded-heading">
        <h2 id="uploaded-heading">Uploaded templates</h2>
        {templates.length === 0 && <p className="note">Your uploaded templates will appear here.</p>}
        {templates.map((template) => <article className={styles.template} key={template.id}>
          <div>
            <h3>{template.name}</h3>
            <p className="note">{template.clauses.length} clauses · {template.fields?.length ?? 0} questions</p>
          </div>
          <div className="actions">
            <button type="button" className="btn" aria-label={`Generate from ${template.name}`} onClick={() => onGenerate(template)}>Generate</button>
            <button type="button" className="btn secondary" aria-label={`Remove ${template.name}`} onClick={() => {
              setConfirm(template);
              setRemoveError("");
            }}>Remove</button>
          </div>
          {confirm?.id === template.id && <div className={styles.confirm} role="group" aria-label={`Remove ${template.name}`}>
            <p>Remove this template? Generated contracts stay in Done.</p>
            {removeError && <p className="banner" data-tone="bad" role="alert">{removeError}</p>}
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={() => void remove()}>Confirm removal</button>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => setConfirm(null)}>Keep template</button>
            </div>
          </div>}
        </article>)}
      </section>
    </section>
  );
}
