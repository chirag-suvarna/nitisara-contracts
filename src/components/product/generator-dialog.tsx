"use client";

import { useEffect, useRef, useState } from "react";

import { documentFromInput } from "@/lib/contracts/assemble";

import { layoutPdf, UnsupportedPdfTextError } from "@/lib/contracts/pdf";

import { risksFor } from "@/lib/contracts/risks";

import { todayStr } from "@/lib/contracts/dates";

import { clauseAnswerError, invalidClauseAnswers, LIMITS, type GenerateInput } from "@/lib/contracts/input";

import type { PublicContract } from "@/lib/contracts/records";

import type { ContractTemplate, DocOptions, DocumentModel } from "@/lib/contracts/types";

import { apiJson, errorText } from "./client-api";

import { ClauseAnswer } from "./clause-answer";

import { DocumentPreview, RiskNotes } from "./document-preview";

import { downloadGenerated } from "./files";

import { Icon } from "./icons";

import { useModal } from "./use-dialog";

import styles from "./generator-dialog.module.css";

const TERMS = [

  "12 months",

  "6 months",

  "24 months",

  "36 months",

  "One-time / until completion",

  "Until terminated",

];

const STEPS = ["Parties", "Details", "Clauses"] as const;

const GENERATION_STEPS = [
  "Drafting your clauses",
  "Checking risks & missing details",
  "Formatting your document",
] as const;

type GenerationStep = 0 | 1 | 2;
type PdfPages = ReturnType<typeof layoutPdf>;
type ContractRisks = ReturnType<typeof risksFor>;

const OPTIONS = [

  { key: "conf", name: "Confidentiality clause", detail: "Keeps shared information private" },

  { key: "term", name: "Termination clause", detail: "30-day written notice to end early" },

  { key: "disp", name: "Dispute resolution", detail: "Courts of the chosen city decide" },

] as const;

type Draft = {

  title: string;

  pa: string;

  pb: string;

  date: string;

  term: string;

  amount: string;

  city: string;

  extra: string;

  notes: string;

  opts: DocOptions;

  custom: Record<string, string>;

};

function blankDraft(template: ContractTemplate): Draft {

  return {

    title: template.id === "custom" ? "" : template.name,

    pa: "",

    pb: "",

    date: todayStr(),

    term: "12 months",

    amount: "",

    city: "",

    extra: "",

    notes: "",

    opts: { conf: true, term: true, disp: true },

    custom: {},

  };

}

function toInput(template: ContractTemplate, draft: Draft): GenerateInput {

  const uploaded = template.uploaded

    ? {

      name: template.name,

      intro: template.intro,

      clauses: template.clauses.slice(),

      fields: template.fields,

      settings: { cat: template.cat, pa: template.pa, pb: template.pb, amt: template.amt, extra: template.extra },

    }

    : null;

  return {

    templateId: template.id,

    title: draft.title,

    pa: draft.pa,

    pb: draft.pb,

    date: draft.date,

    term: draft.term,

    amount: draft.amount,

    city: draft.city,

    extra: draft.extra,

    notes: draft.notes,

    custom: draft.custom,

    opts: draft.opts,

    reviewed: null,

    uploaded,

  };

}

function documentFromSavedContract(template: ContractTemplate, contract: PublicContract): DocumentModel {
  return {
    tpl: template,
    title: contract.title,
    pa: contract.pa,
    pb: contract.pb,
    date: contract.date,
    term: contract.term,
    amount: contract.amount,
    city: contract.city,
    extra: contract.extra,
    notes: contract.notes,
    custom: contract.custom,
    opts: contract.opts,
    savedSections: contract.sections,
  };
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

type WizardProps = {

  template: ContractTemplate;

  plain: boolean;

  previewOnly: boolean;

  onClose: () => void;

  onUse: () => void;

  onDone: () => void;

  onSaved: (contract: PublicContract) => void;

  onToast: (message: string) => void;

  busy: boolean;

  setBusy: (value: boolean) => void;

};

export function GeneratorDialog({ open, template, ...props }: Omit<WizardProps, "template" | "busy" | "setBusy"> & {

  open: boolean;

  template: ContractTemplate | null;

}) {

  const ref = useModal(open);

  const [busy, setBusy] = useState(false);

  return (

    <dialog ref={ref} className={styles.dialog} aria-labelledby="generator-title" closedby="any"

      data-dismiss="any" onClose={() => { if (open) props.onClose(); }}>

      {open && template && <GeneratorWizard key={template.id} template={template} {...props} busy={busy} setBusy={setBusy} />}

    </dialog>

  );

}

function GeneratorWizard({ template, plain, previewOnly, onClose, onUse, onDone, onSaved, onToast, busy, setBusy }: WizardProps) {

  const [draft, setDraft] = useState(() => blankDraft(template));

  const [step, setStep] = useState(0);

  const [generated, setGenerated] = useState<PublicContract | null>(null);

  const [generatedModel, setGeneratedModel] = useState<DocumentModel | null>(null);

  const [generatedPages, setGeneratedPages] = useState<PdfPages | null>(null);

  const [generatedRisks, setGeneratedRisks] = useState<ContractRisks | null>(null);

  const [generationStep, setGenerationStep] = useState<GenerationStep>(0);

  const [isGenerating, setIsGenerating] = useState(false);

  const [partyErrors, setPartyErrors] = useState({ pa: "", pb: "" });

  const [titleError, setTitleError] = useState("");

  const [downloadOpen, setDownloadOpen] = useState(false);

  const pending = useRef(false);

  const idempotencyAttempt = useRef<{ body: string; key: string } | null>(null);

  const [error, setError] = useState("");

  const [showAnswerErrors, setShowAnswerErrors] = useState(false);

  const heading = useRef<HTMLHeadingElement>(null);

  const downloadRef = useRef<HTMLDivElement>(null);

  const showPreview = previewOnly || Boolean(generated);

  const model = showPreview
    ? previewOnly ? documentFromInput(toInput(template, blankDraft(template)), [template]) : generatedModel
    : null;

  useEffect(() => {

    heading.current?.focus();

  }, [step, showPreview]);

  useEffect(() => {

    if (!downloadOpen) return;

    function onPointerDown(event: PointerEvent) {

      if (event.target instanceof Node && !downloadRef.current?.contains(event.target)) setDownloadOpen(false);

    }

    function onKeyDown(event: KeyboardEvent) {

      if (event.key === "Escape") setDownloadOpen(false);

    }

    document.addEventListener("pointerdown", onPointerDown);

    document.addEventListener("keydown", onKeyDown);

    return () => {

      document.removeEventListener("pointerdown", onPointerDown);

      document.removeEventListener("keydown", onKeyDown);

    };

  }, [downloadOpen]);

  function patch(partial: Partial<Draft>) {

    setDraft((current) => ({ ...current, ...partial }));

    if (partial.pa?.trim()) setPartyErrors((current) => ({ ...current, pa: "" }));

    if (partial.pb?.trim()) setPartyErrors((current) => ({ ...current, pb: "" }));

    if (partial.title?.trim()) setTitleError("");

  }

  function goTo(next: number) {

    setStep(next);

    setError("");

    setPartyErrors({ pa: "", pb: "" });

    setTitleError("");

    setShowAnswerErrors(false);

    document.querySelector<HTMLElement>(`.${styles.draftControls}`)?.scrollTo({ top: 0 });

  }

  function validateParties(): boolean {

    const errors = {
      pa: draft.pa.trim() ? "" : "Please enter the first party's name.",
      pb: draft.pb.trim() ? "" : "Please enter the second party's name.",
    };

    setPartyErrors(errors);

    if (errors.pa || errors.pb) {

      onToast("Add both party names to continue");

      document.getElementById(errors.pa ? "f-pa" : "f-pb")?.focus();

      return false;

    }

    return true;

  }

  function validateTitle(): boolean {

    if (template.id !== "custom" || draft.title.trim()) {

      setTitleError("");

      return true;

    }

    setTitleError("Please enter a contract title.");

    onToast("Give your custom contract a title first");

    document.getElementById("f-title")?.focus();

    return false;

  }

  async function download(format: "pdf" | "rtf") {

    if (!generated) return;

    setBusy(true);

    try {

      setError(await downloadGenerated({ contractId: generated.id, version: "original" }, format) ?? "");

    } finally {

      setBusy(false);

      setDownloadOpen(false);

    }

  }

  async function generate() {

    if (previewOnly || pending.current || generated) return;

    pending.current = true;

    setBusy(true);

    setIsGenerating(true);

    setGenerationStep(0);

    setError("");

    const submitted = toInput(template, draft);

    const body = JSON.stringify(submitted);

    if (idempotencyAttempt.current?.body !== body) {

      idempotencyAttempt.current = { body, key: crypto.randomUUID() };

    }

    let persisted = false;

    try {

      await nextPaint();

      const result = await apiJson<{ contract: PublicContract }>("/api/v1/contracts", {

        method: "POST", body,

        headers: { "Idempotency-Key": idempotencyAttempt.current.key },

      });

      if (!result.ok) {

        setError(errorText(result.data, "The contract could not be generated."));

        setIsGenerating(false);

        return;

      }

      persisted = true;

      onSaved(result.data.contract);

      setGenerationStep(1);

      await nextPaint();

      const savedModel = documentFromSavedContract(template, result.data.contract);

      setGeneratedRisks(risksFor(savedModel));

      setGenerationStep(2);

      await nextPaint();

      let pages: PdfPages | null;

      try {

        pages = layoutPdf(savedModel);

      } catch (error) {

        if (!(error instanceof UnsupportedPdfTextError)) throw error;

        pages = null;

      }

      setGeneratedPages(pages);

      setGeneratedModel(savedModel);

      setGenerated(result.data.contract);

      setIsGenerating(false);

      goTo(STEPS.length);

    } catch {

      setError(persisted
        ? "The contract was saved, but its preview could not be prepared. Open Done to view it."
        : "The contract could not be generated. Please try again.");

      setIsGenerating(false);

    } finally {

      pending.current = false;

      setBusy(false);

    }

  }

  return (

    <>

      <header className={styles.header}>

        <button type="button" className={`${styles.back} ${isGenerating ? styles.backHidden : ""}`} aria-label={step > 0 && !showPreview ? "Back to previous step" : "Back to templates"}

          disabled={busy} onClick={() => step > 0 && !showPreview ? goTo(step - 1) : onClose()}><Icon name="back" /></button>

        <div>

          <h2 id="generator-title">{template.id === "custom" ? "Create a custom contract" : template.name}</h2>

          <p>{template.id === "custom" ? "Name it, add your parties and terms — we will format it into a clean document." : `${template.cat} · ${template.pages} pages · about ${template.mins} minutes to fill`}</p>

        </div>

        <button type="button" className={styles.close} aria-label="Close generator" onClick={onClose}>

          <Icon name="close" />

        </button>

      </header>

      {!showPreview && !isGenerating && (

        <ol className={styles.steps} aria-label="Generator progress" data-step={step}>

          {STEPS.map((name, index) => (

            <li key={name} aria-current={index === step ? "step" : undefined} data-done={index < step}>

              <span aria-hidden="true">{index < step ? <Icon name="done" /> : index + 1}</span>

              {name}

            </li>

          ))}

        </ol>

      )}

      {model ? (

        <>

          <div className={styles.result}>

            <div className={styles.resultBar}>
              <div><h3 ref={heading} tabIndex={-1}>{previewOnly ? "Template preview" : "Final document"}</h3><span>{previewOnly ? "See the agreement wording and risks before filling in the details." : "Shown exactly as it will print in the downloaded PDF, page for page — check the risks beside it, then download."}</span></div>
              {!previewOnly && <div className={styles.download} ref={downloadRef}>
                <button type="button" className="btn" disabled={busy} aria-haspopup="menu" aria-controls="generator-download-menu" aria-expanded={downloadOpen}
                  onClick={() => setDownloadOpen((value) => !value)}><Icon name="download" />Download<Icon name="chevron" /></button>
                <div id="generator-download-menu" className={styles.downloadMenu} role="menu" aria-label="Download formats" hidden={!downloadOpen}>
                  <button type="button" role="menuitem" disabled={busy} onClick={() => { setDownloadOpen(false); void download("pdf"); }}><span className={`${styles.format} ${styles.pdf}`}>PDF</span><span>PDF document<small>Best for printing &amp; sharing</small></span></button>
                  <button type="button" role="menuitem" disabled={busy} onClick={() => { setDownloadOpen(false); void download("rtf"); }}><span className={`${styles.format} ${styles.doc}`}>DOC</span><span>Word document<small>Editable in Word &amp; Docs</small></span></button>
                </div>
              </div>}
            </div>

            <div className={styles.resultGrid}>

              <DocumentPreview model={model} plain={plain} pages={previewOnly ? undefined : generatedPages} />

              <RiskNotes model={model} plain={plain} risks={previewOnly ? undefined : generatedRisks ?? undefined} />

            </div>

          </div>

          <div className={`actions ${styles.footer}`}>

            {error && <p className={styles.error} role="alert">{error}</p>}

            {previewOnly ? <button type="button" className="btn" onClick={onUse}>Fill in details</button> : <>

              <button type="button" className="btn" onClick={onDone}>Done</button>

            </>}

          </div>

        </>

      ) : (

        <form

          className={`${styles.form} ${isGenerating ? styles.isGenerating : ""}`}

          noValidate

          onSubmit={(event) => {

            event.preventDefault();

            if (isGenerating) return;

            if (step === 0 && (!validateTitle() || !validateParties())) return;

            if (step === 1 && invalidClauseAnswers(template.fields, draft.custom)) {

              setShowAnswerErrors(true);

              setError("Check the marked answers before continuing.");

              heading.current?.focus();

              return;

            }

            if (step === STEPS.length - 1) void generate();

            else goTo(step + 1);

          }}

        >

          <fieldset className={styles.draftControls} disabled={busy}>
          <div className={styles.body}>

            <div className={styles.panel}>

              {isGenerating ? (

                <div className={styles.generating} role="status" aria-live="polite">

                  <span className={styles.spinner} aria-hidden="true" />

                  <h3>Generating your contract…</h3>

                  <p>Hold on while we draft the document, check it for risks and format it for download.</p>

                  <div className={styles.progress} role="progressbar" aria-label="Contract generation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={(generationStep + 1) * 30 + 4}>

                    <span style={{ width: `${(generationStep + 1) * 30 + 4}%` }} />

                  </div>

                  <ol className={styles.generationSteps}>

                    {GENERATION_STEPS.map((name, index) => (

                      <li key={name} data-state={index < generationStep ? "done" : index === generationStep ? "active" : "pending"} aria-current={index === generationStep ? "step" : undefined}>{name}</li>

                    ))}

                  </ol>

                </div>

              ) : (

              <>

              {step === 0 && (

                <>

                  <h3 ref={heading} tabIndex={-1}>Who is this contract between?</h3>

                  <p>Answer a few questions, step by step — only the two party names are required.</p>

                  <div className={styles.fields}>

                    {template.id === "custom" && <label className={styles.span}>

                      Contract title

                      <input id="f-title" aria-invalid={Boolean(titleError) || undefined} aria-describedby={titleError ? "f-title-error" : undefined} maxLength={LIMITS.name} value={draft.title} onChange={(event) => patch({ title: event.target.value })} />

                      {titleError && <span className={styles.fieldError} id="f-title-error">{titleError}</span>}

                    </label>}

                    <label>

                      {template.pa || "First party"} (Party A)

                      <input aria-invalid={Boolean(partyErrors.pa) || undefined} aria-describedby={partyErrors.pa ? "f-pa-error" : undefined} autoComplete="section-party-a name" id="f-pa" maxLength={LIMITS.name} placeholder="Full legal name" value={draft.pa} onChange={(event) => patch({ pa: event.target.value })} />

                      {partyErrors.pa && <span className={styles.fieldError} id="f-pa-error">{partyErrors.pa}</span>}

                    </label>

                    <label>

                      {template.pb || "Second party"} (Party B)

                      <input aria-invalid={Boolean(partyErrors.pb) || undefined} aria-describedby={partyErrors.pb ? "f-pb-error" : undefined} id="f-pb" maxLength={LIMITS.name} placeholder="Full legal name" value={draft.pb} onChange={(event) => patch({ pb: event.target.value })} />

                      {partyErrors.pb && <span className={styles.fieldError} id="f-pb-error">{partyErrors.pb}</span>}

                    </label>

                  </div>

                </>

              )}

              {step === 1 && (

                <>

                  <h3 ref={heading} tabIndex={-1}>Dates, value &amp; subject</h3>

                  <p>The key commercial details of the agreement.</p>

                  <div className={styles.fields}>

                    <label>

                      Effective date

                      <input id="f-date" type="date" value={draft.date} onChange={(event) => patch({ date: event.target.value })} />

                    </label>

                    <label>

                      Term / duration

                      <select id="f-term" value={draft.term} onChange={(event) => patch({ term: event.target.value })}>

                        {TERMS.map((term) => <option key={term}>{term}</option>)}

                      </select>

                    </label>

                    <label>

                      {template.amt || "Amount"}

                      <input placeholder="e.g. 1,50,000" id="f-amount" maxLength={LIMITS.name} value={draft.amount} onChange={(event) => patch({ amount: event.target.value })} />

                    </label>

                    <label>

                      City / jurisdiction

                      <input placeholder="e.g. Mumbai" id="f-city" maxLength={LIMITS.name} value={draft.city} onChange={(event) => patch({ city: event.target.value })} />

                    </label>

                    <label className={styles.span}>

                      {template.extra || "Subject"}

                      <input id="f-extra" maxLength={LIMITS.name} value={draft.extra} placeholder={template.extraPh || undefined} onChange={(event) => patch({ extra: event.target.value })} />

                    </label>

                    {template.fields?.map((field) => (

                      <div key={field.id} className={styles.span}>

                        <ClauseAnswer

                          field={field}

                          value={draft.custom[field.id] ?? ""}

                          error={showAnswerErrors ? clauseAnswerError(field, draft.custom[field.id] ?? "") : undefined}

                          onChange={(answer) => patch({ custom: { ...draft.custom, [field.id]: answer } })}

                        />

                      </div>

                    ))}

                  </div>

                </>

              )}

              {step === 2 && (

                <>

                  <h3 ref={heading} tabIndex={-1}>Clauses &amp; extras</h3>

                  <p>Add anything specific, and switch on the protections you want included.</p>

                  <div className={styles.fields}>

                    <label className={styles.span}>

                      Anything specific? (optional)

                      <textarea placeholder="Special terms, milestones, notice period, payment schedule…" id="f-notes" maxLength={LIMITS.notes} value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />

                    </label>

                  </div>

                  {OPTIONS.map(({ key, name, detail }) => (

                    <label className={styles.option} key={key}>

                      <span><strong>{name}</strong><small>{detail}</small></span>

                      <input

                        type="checkbox"

                        role="switch"

                        aria-label={name}

                        checked={draft.opts[key]}

                        onChange={(event) => patch({ opts: { ...draft.opts, [key]: event.target.checked } })}

                      />

                    </label>

                  ))}

                </>

              )}

              </>

              )}

            </div>
          </div>
          </fieldset>

          <div className={styles.footer}>

            {error && <p className={styles.error} role="alert">{error}</p>}

            <button type="submit" className="btn" disabled={busy}>{step === STEPS.length - 1 ? <><Icon name="download" />Generate Contract</> : "Continue"}</button>

          </div>

        </form>

      )}

    </>

  );

}

