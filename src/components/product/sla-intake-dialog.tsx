"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  SLA_BLANK_IDS,
  parseINR,
  readSlaParagraph,
  type BlankAnswer,
  type ParsedParagraph,
  type SlaBlankId,
  type SlaRole,
} from "@/lib/contracts/sla-intake/paragraph";
import {
  readD1Selection,
  selectQuickTaps,
  type D1Choice,
  type QuickTapId,
  type QuickTapRow,
  type SlaCategory,
} from "@/lib/contracts/sla-intake/probes";
import { classifyScope, scopeLineFlags, splitPlainScope, type ScopeAssessment, type ScopeLine } from "@/lib/contracts/sla-intake/scope";

import { useModal } from "./use-dialog";
import styles from "./sla-intake-dialog.module.css";

export type SlaIntakeSubmission = {
  preChat: { role: SlaRole; userName: string; otherName: string };
  answers: Record<SlaBlankId, BlankAnswer>;
  paragraph: ParsedParagraph;
  category: SlaCategory;
  customerType: "none" | "bank_nbfc" | "insurer" | "sebi" | "telecom" | "government" | "abroad" | "consumer";
  scope: ScopeAssessment;
  scopeLines: ScopeLine[];
  clarification: { question: string; answer: string } | null;
  quickTaps: Partial<Record<QuickTapId, string | boolean | readonly D1Choice[]>>;
  standardTerms: {
    billing: { value: string; provenance: "stated" | "proposed" };
    courtCity: { value: string; provenance: "stated" | "proposed" };
    support: { value: string; provenance: "stated" | "proposed" };
  };
  draftTerms: {
    supportHours: string;
    serviceHours: string;
    responseTimes: { p1Response: string; p1Resolution: string; p2Response: string; p2Resolution: string };
    uptimeTarget: "none" | "99" | "99.5" | "99.9";
  };
  milestonesPerYear: number | null;
  confirmedScope: true;
  acceptedStandards: true;
};

export type SlaIntakeResult = {
  freeThree: readonly { id: string; title: string; text: string }[];
  otherRisks?: readonly { id: string; title: string }[];
  reviewRequired?: boolean;
  draftPdfBase64?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (submission: SlaIntakeSubmission) => Promise<SlaIntakeResult>;
};

type Stage = "details" | "review" | "result";
type PreChat = { role: SlaRole; userName: string; otherName: string };
type QuickAnswer = string | boolean | readonly D1Choice[];
type Standards = { billing: string; courtCity: string; support: string };
type StandardKey = keyof Standards;
type CustomerType = SlaIntakeSubmission["customerType"];

const CATEGORY_OPTIONS: readonly { value: SlaCategory; label: string }[] = [
  { value: "it_support", label: "IT support" },
  { value: "saas", label: "Software subscription" },
  { value: "software", label: "Software development" },
  { value: "bpo", label: "Business process work" },
  { value: "facility", label: "Facility services" },
  { value: "logistics", label: "Logistics" },
  { value: "agency", label: "Creative or marketing agency" },
  { value: "consulting", label: "Consulting" },
  { value: "staffing", label: "Staffing" },
];

const LABELS: Record<SlaBlankId, string> = {
  user_city: "Based in",
  service_description: "The work",
  exclusions: "Not included",
  onsite: "Where the work happens",
  fee_amount: "Fee before GST",
  fee_unit: "Fee period",
  payment_days: "Payment due",
  initial_term_months: "Deal term",
  termination_notice_days: "Notice to end",
};

const BLANK_LABELS: Record<SlaBlankId, string> = {
  user_city: "city",
  service_description: "scope",
  exclusions: "exclusions",
  onsite: "where",
  fee_amount: "amount",
  fee_unit: "period",
  payment_days: "days",
  initial_term_months: "duration",
  termination_notice_days: "notice",
};

const CUSTOMER_TYPES: readonly { value: CustomerType; label: string }[] = [
  { value: "none", label: "None of these" },
  { value: "bank_nbfc", label: "Bank or NBFC" },
  { value: "insurer", label: "Insurer" },
  { value: "sebi", label: "SEBI-registered business" },
  { value: "telecom", label: "Telecom business" },
  { value: "government", label: "Government or PSU" },
  { value: "abroad", label: "Customer outside India" },
  { value: "consumer", label: "Individual consumer" },
];

function blankQuestion(id: SlaBlankId, role: SlaRole): string {
  switch (id) {
    case "user_city": return "Which city do you work from?";
    case "service_description": return role === "provider" ? "What will you do for them?" : "What will they do for you?";
    case "exclusions": return "Is anything left out of this deal?";
    case "onsite": return "Where does the work happen?";
    case "fee_amount": return role === "provider" ? "How much do they pay you, before GST?" : "How much do you pay them, before GST?";
    case "fee_unit": return "Per what?";
    case "payment_days": return "How soon after the invoice is payment due?";
    case "initial_term_months": return "How long does the deal run?";
    case "termination_notice_days": return "How much notice to end it?";
  }
}

function blankHint(id: SlaBlankId): string {
  switch (id) {
    case "service_description": return "Say what, how many and how often. Example: 12 posts and 4 reels a month.";
    case "fee_amount": return "You can type 75000, 75k or 1.5 lakh.";
    case "termination_notice_days": return "This decides how quickly either side can end the deal.";
    default: return "You can type your own answer or choose an option.";
  }
}

function blankChips(id: SlaBlankId, role: SlaRole): readonly string[] {
  switch (id) {
    case "exclusions": return ["Nothing specific"];
    case "onsite": return role === "provider"
      ? ["at their premises", "at our own place", "online"]
      : ["at our premises", "at their own place", "online"];
    case "fee_unit": return ["month", "year", "milestone"];
    case "payment_days": return ["15 days", "30 days", "45 days"];
    case "initial_term_months": return ["6 months", "12 months", "24 months", "36 months"];
    case "termination_notice_days": return ["30 days", "60 days", "90 days"];
    default: return [];
  }
}

function canBeUnsure(id: SlaBlankId): boolean {
  return id === "exclusions" || id === "payment_days" || id === "initial_term_months" || id === "termination_notice_days";
}

function nextBlank(answers: Partial<Record<SlaBlankId, BlankAnswer>>, current: SlaBlankId): SlaBlankId | null {
  const start = SLA_BLANK_IDS.indexOf(current);
  for (let offset = 1; offset <= SLA_BLANK_IDS.length; offset += 1) {
    const id = SLA_BLANK_IDS[(start + offset) % SLA_BLANK_IDS.length];
    if (!answers[id]) return id;
  }
  return null;
}

function codeQuestion(lines: readonly ScopeLine[]): string {
  const unclear = lines.find((line) => !scopeLineFlags(line).concrete);
  if (unclear) return `You wrote “${unclear.src}”. What exactly will be delivered under that?`;
  const unmeasured = lines.find((line) => !scopeLineFlags(line).measurable);
  if (unmeasured) return `For “${unmeasured.src}”, how many will there be, or how often?`;
  return "Could you tell us a little more about exactly what will be delivered?";
}

function asCompleteAnswers(answers: Partial<Record<SlaBlankId, BlankAnswer>>): Record<SlaBlankId, BlankAnswer> | null {
  for (const id of SLA_BLANK_IDS) if (!answers[id]) return null;
  return answers as Record<SlaBlankId, BlankAnswer>;
}

function readableValue(id: SlaBlankId, answer: BlankAnswer): string {
  if (answer.method === "not_sure") return "Not sure";
  return id === "fee_amount" ? `₹${answer.raw}` : answer.raw;
}

export function SlaIntakeDialog({ open, onClose, onSubmit }: Props) {
  const ref = useModal(open);
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="sla-intake-title" closedby="any"
      onClose={() => { if (open) onClose(); }}>
      {open && <SlaIntakeFlow onClose={onClose} onSubmit={onSubmit} />}
    </dialog>
  );
}

function SlaIntakeFlow({ onClose, onSubmit }: Pick<Props, "onClose" | "onSubmit">) {
  const [stage, setStage] = useState<Stage>("details");
  const [preChat, setPreChat] = useState<PreChat>({ role: "provider", userName: "", otherName: "" });
  const [answers, setAnswers] = useState<Partial<Record<SlaBlankId, BlankAnswer>>>({ fee_unit: { raw: "month", method: "chip" } });
  const [activeBlank, setActiveBlank] = useState<SlaBlankId | null>("user_city");
  const [editorText, setEditorText] = useState("");
  const [category, setCategory] = useState<SlaCategory | null>(null);
  const [customerType, setCustomerType] = useState<CustomerType | "">("");
  const [scope, setScope] = useState<ScopeAssessment | null>(null);
  const [scopeLines, setScopeLines] = useState<ScopeLine[]>([]);
  const [clarification, setClarification] = useState<{ question: string; answer: string } | null>(null);
  const [clarifyText, setClarifyText] = useState("");
  const [quickAnswers, setQuickAnswers] = useState<Partial<Record<QuickTapId, QuickAnswer>>>({});
  const [confirmReview, setConfirmReview] = useState(false);
  const [milestonesPerYear, setMilestonesPerYear] = useState("");
  const [standards, setStandards] = useState<Standards>({ billing: "Monthly, after each month", courtCity: "", support: "Email and phone" });
  const [draftTerms, setDraftTerms] = useState<SlaIntakeSubmission["draftTerms"]>({
    supportHours: "",
    serviceHours: "",
    responseTimes: { p1Response: "", p1Resolution: "", p2Response: "", p2Resolution: "" },
    uptimeTarget: "none",
  });
  const [editedStandards, setEditedStandards] = useState<StandardKey[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SlaIntakeResult | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editorRef = useRef<HTMLInputElement>(null);
  const partyNameRef = useRef<HTMLInputElement>(null);
  const otherNameRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const enteredParagraph = useRef(false);

  const parsed = useMemo(() => readSlaParagraph(answers, preChat.role, false), [answers, preChat.role]);
  const userEntityAnswer = quickAnswers.P1;
  const quickPlan = useMemo(() => category ? selectQuickTaps({
    role: preChat.role, category, userName: preChat.userName, otherName: preChat.otherName,
    userEntityAnswer: typeof userEntityAnswer === "string" &&
      (userEntityAnswer === "partnership" || userEntityAnswer === "proprietorship" || userEntityAnswer === "company" || userEntityAnswer === "trust_society")
      ? userEntityAnswer : undefined,
  }) : null, [category, preChat.role, preChat.userName, preChat.otherName, userEntityAnswer]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [stage]);
  useEffect(() => {
    if (stage !== "details") return;
    if (!enteredParagraph.current) {
      enteredParagraph.current = true;
      partyNameRef.current?.focus({ preventScroll: true });
      return;
    }
    if (activeBlank) editorRef.current?.focus({ preventScroll: true });
  }, [stage, activeBlank]);

  useEffect(() => {
    const encoded = result?.draftPdfBase64;
    if (stage !== "result" || !encoded || encoded.length > 1_500_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      setPdfUrl(null);
      return;
    }
    let url: string;
    try {
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: "application/pdf" }));
      setPdfUrl(url);
    } catch {
      setPdfUrl(null);
      return;
    }
    return () => { URL.revokeObjectURL(url); setPdfUrl(null); };
  }, [result?.draftPdfBase64, stage]);

  function draftAnswers(): Partial<Record<SlaBlankId, BlankAnswer>> | null {
    if (!activeBlank) return answers;
    const text = editorText.trim();
    const current = answers[activeBlank];
    const currentText = current?.method === "not_sure" ? "" : current?.raw ?? "";
    if (!text || text === currentText) return answers;

    const validation = blankError(activeBlank, text);
    if (validation) {
      setError(validation);
      return null;
    }
    return { ...answers, [activeBlank]: { raw: text, method: "typed" } };
  }

  function selectBlank(id: SlaBlankId) {
    const nextAnswers = draftAnswers();
    if (!nextAnswers) return;
    if (nextAnswers !== answers) {
      setAnswers(nextAnswers);
      setConfirmReview(false);
    }
    setActiveBlank(id);
    setEditorText(nextAnswers[id]?.method === "not_sure" ? "" : nextAnswers[id]?.raw ?? "");
    setError("");
  }

  function blankError(id: SlaBlankId, text: string): string | null {
    if (!text || text.length > (id === "service_description" ? 600 : 160)) {
      return id === "service_description" ? "Describe the work in 600 characters or fewer." : "Enter a shorter answer before continuing.";
    }
    if (id === "fee_amount" && parseINR(text) === null) {
      return "Enter an amount such as 75000, 75k or 1.5 lakh.";
    }
    return null;
  }

  function commitBlank(id: SlaBlankId, raw: string, method: BlankAnswer["method"]) {
    const text = raw.trim();
    const validation = blankError(id, text);
    if (validation) {
      setError(validation);
      return;
    }
    const next = { ...answers, [id]: { raw: text, method } };
    setAnswers(next);
    setActiveBlank(nextBlank(next, id));
    setEditorText("");
    setConfirmReview(false);
    setError("");
  }

  function advanceDetails() {
    if (preChat.userName.trim().length < 2 || preChat.otherName.trim().length < 2) {
      setError("Enter both party names to continue.");
      (preChat.userName.trim().length < 2 ? partyNameRef.current : otherNameRef.current)?.focus({ preventScroll: true });
      return;
    }
    if (!paragraphReady || !parsed.ok) {
      setError("Complete all nine deal details before continuing.");
      if (parsed.ok === false && parsed.field) selectBlank(parsed.field);
      return;
    }
    if (!category || !scope || customerType === "") {
      setError("Choose a work category and customer type to continue.");
      return;
    }
    setStandards((current) => ({ ...current, courtCity: editedStandards.includes("courtCity") ? current.courtCity : parsed.paragraph.slots.user_city.raw }));
    setError("");
    if (customerType !== "none") {
      void submit();
      return;
    }
    if (!quickComplete()) {
      setError("Answer each relevant deal check to continue.");
      return;
    }
    const answer = clarifyText.trim();
    if (clarification && answer) {
      if (answer.length > 600) { setError("Keep the extra detail within 600 characters."); return; }
      const original = answers.service_description?.raw ?? "";
      const combined = `${original}, ${answer}`;
      if (combined.length > 600) { setError("The work description must stay within 600 characters."); return; }
      const next = { ...answers, service_description: { raw: combined, method: "typed" as const } };
      const lines = splitPlainScope(combined);
      setAnswers(next);
      setScopeLines(lines);
      setScope(classifyScope(lines, parsed.paragraph.slots.fee_unit.value ?? "month", category));
      setClarification({ ...clarification, answer });
    }
    setStage("review");
  }

  function chooseCategory(value: SlaCategory) {
    if (!parsed.ok) return;
    const lines = splitPlainScope(parsed.paragraph.slots.service_description.raw);
    const assessment = classifyScope(lines, parsed.paragraph.slots.fee_unit.value ?? "month", value);
    setCategory(value);
    setScopeLines(lines);
    setScope(assessment);
    setClarification(assessment.state === "vague" ? { question: codeQuestion(lines), answer: "" } : null);
    setClarifyText("");
    if (value !== category) setQuickAnswers({});
    setError("");
  }

  function chooseQuick(row: QuickTapRow, value: string | boolean) {
    if (row.id === "D1") {
      const choice = value as D1Choice;
      const current = Array.isArray(quickAnswers.D1) ? quickAnswers.D1 : [];
      const next = choice === "none" || choice === "contact_only"
        ? (current.includes(choice) ? [] : [choice])
        : current.includes(choice)
          ? current.filter((item) => item !== choice)
          : [...current.filter((item) => item !== "none" && item !== "contact_only"), choice];
      setQuickAnswers((all) => ({ ...all, D1: next }));
    } else {
      setQuickAnswers((all) => ({ ...all, [row.id]: value }));
    }
    setConfirmReview(false);
    setError("");
  }

  function quickComplete(): boolean {
    if (!quickPlan) return false;
    return [...quickPlan.quick, ...quickPlan.inline].every((row) => {
      const answer = quickAnswers[row.id];
      return row.id === "D1" ? readD1Selection(answer) !== null : answer !== undefined;
    });
  }

  async function submit() {
    const advisorRequired = customerType !== "none";
    if (pending || !category || !scope || !quickPlan || customerType === "") {
      setError("Choose a work category and customer type before continuing.");
      return;
    }
    if (!advisorRequired && !confirmReview) {
      setError("Confirm the details and suggested terms before generating the PDF.");
      return;
    }
    const complete = asCompleteAnswers(answers);
    const reading = readSlaParagraph(complete, preChat.role, true);
    const responseInputs = Object.values(draftTerms.responseTimes);
    if (!complete || !reading.ok || (!advisorRequired && (!quickComplete() || !Object.values(standards).every((value) => value.trim() && value.length <= 160) ||
        draftTerms.supportHours.trim().length < 2 || draftTerms.supportHours.length > 120 ||
        draftTerms.serviceHours.trim().length < 2 || draftTerms.serviceHours.length > 120 ||
        responseInputs.some((value) => value.trim().length < 2 || value.length > 120)))) {
      setError(advisorRequired ? "Check the deal details before continuing." : "Complete the terms and service levels before generating the PDF.");
      return;
    }
    if (reading.paragraph.unreadable.length) {
      const field = reading.paragraph.unreadable[0];
      setActiveBlank(field);
      setEditorText(answers[field]?.method === "not_sure" ? "" : answers[field]?.raw ?? "");
      setStage("details");
      setError("One answer needs clearer wording. Edit the marked blank before continuing.");
      return;
    }
    const milestoneCount = milestonesPerYear === "" ? null : Number(milestonesPerYear);
    if (!advisorRequired && reading.paragraph.slots.fee_unit.value === "milestone" &&
        (milestoneCount === null || !Number.isInteger(milestoneCount) || milestoneCount < 1 || milestoneCount > 52)) {
      setError("Enter an expected milestone count from 1 to 52 per year so the risk values can be calculated.");
      return;
    }
    const selected = new Set([...quickPlan.quick, ...quickPlan.inline].map((row) => row.id));
    const chosen = Object.fromEntries(Object.entries(quickAnswers).filter(([id]) => selected.has(id as QuickTapId))) as SlaIntakeSubmission["quickTaps"];
    const submission: SlaIntakeSubmission = {
      preChat: { ...preChat, userName: preChat.userName.trim(), otherName: preChat.otherName.trim() },
      answers: complete,
      paragraph: reading.paragraph,
      category,
      customerType,
      scope,
      scopeLines,
      clarification: clarification?.answer ? clarification : null,
      quickTaps: chosen,
      standardTerms: {
        billing: { value: standards.billing.trim(), provenance: editedStandards.includes("billing") ? "stated" : "proposed" },
        courtCity: { value: standards.courtCity.trim(), provenance: editedStandards.includes("courtCity") ? "stated" : "proposed" },
        support: { value: standards.support.trim(), provenance: editedStandards.includes("support") ? "stated" : "proposed" },
      },
      draftTerms: {
        ...draftTerms,
        supportHours: draftTerms.supportHours.trim(),
        serviceHours: draftTerms.serviceHours.trim(),
        responseTimes: Object.fromEntries(Object.entries(draftTerms.responseTimes).map(([key, value]) => [key, value.trim()])) as SlaIntakeSubmission["draftTerms"]["responseTimes"],
      },
      milestonesPerYear: milestoneCount,
      confirmedScope: true,
      acceptedStandards: true,
    };
    setPending(true);
    setError("");
    try {
      const next = await onSubmit(submission);
      if (!next || !Array.isArray(next.freeThree) || next.freeThree.some((risk) => !risk || typeof risk.id !== "string" || typeof risk.title !== "string" || typeof risk.text !== "string")) {
        throw new Error("invalid_result");
      }
      setResult(next);
      setStage("result");
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setError(code === "sla_review_unavailable"
        ? "PDF generation is currently unavailable. Your entries are still here."
        : code === "sla_draft_incomplete"
          ? "The PDF could not be built safely from these terms. Resolve any open answer and check the service levels, then try again."
          : code === "unsupported_pdf_text"
            ? "The PDF font cannot display one of these characters. Use Latin text for the party names and terms, then try again."
          : code === "sla_draft_unavailable"
            ? "PDF generation is currently unavailable. Your entries are still here."
            : "We could not calculate the review and generate the PDF. Your answers are still here; please try again.");
    } finally {
      setPending(false);
    }
  }

  function changeStandard(key: StandardKey, value: string) {
    setStandards((current) => ({ ...current, [key]: value }));
    setEditedStandards((current) => current.includes(key) ? current : [...current, key]);
    setConfirmReview(false);
  }

  function changeDraftTerm(key: "supportHours" | "serviceHours", value: string) {
    setDraftTerms((current) => ({ ...current, [key]: value }));
    setConfirmReview(false);
  }

  function changeResponseTime(key: keyof SlaIntakeSubmission["draftTerms"]["responseTimes"], value: string) {
    setDraftTerms((current) => ({ ...current, responseTimes: { ...current.responseTimes, [key]: value } }));
    setConfirmReview(false);
  }

  const blankButton = (id: SlaBlankId) => activeBlank === id ? (
    <input key={id} id="sla-blank-answer" ref={editorRef} className={styles.inlineAnswer} data-filled={Boolean(answers[id])}
      data-open={answers[id]?.method === "not_sure"} aria-label={blankQuestion(id, preChat.role)}
      placeholder={BLANK_LABELS[id]}
      autoComplete="off" inputMode={id === "fee_amount" ? "decimal" : "text"}
      maxLength={id === "service_description" ? 600 : 160} value={editorText}
      onChange={(event) => setEditorText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commitBlank(id, editorText, "typed");
        }
      }} />
  ) : (
    <button key={id} type="button" className={styles.blank} data-filled={Boolean(answers[id])}
      data-open={answers[id]?.method === "not_sure"} aria-label={`${blankQuestion(id, preChat.role)}${answers[id] ? ` Current answer: ${readableValue(id, answers[id])}` : ""}`}
      onClick={() => selectBlank(id)}>{answers[id] ? readableValue(id, answers[id]) : BLANK_LABELS[id]}</button>
  );

  const selectedRows = quickPlan ? [...quickPlan.quick, ...quickPlan.inline] : [];
  const answeredCount = SLA_BLANK_IDS.filter((id) => Boolean(answers[id])).length;
  const stageIndex = stage === "details" ? 1 : 2;
  const stageTitle = stage === "details" ? "Your role"
    : stage === "review" ? "Review and generate" : result?.reviewRequired ? "Advisor review" : "Draft and risk review";
  const progressDetail = stage === "details" ? `${answeredCount} of 9 details filled` : "Terms and service levels";
  const activeDraftError = activeBlank && editorText.trim() ? blankError(activeBlank, editorText.trim()) : null;
  const partiesReady = preChat.userName.trim().length >= 2 && preChat.otherName.trim().length >= 2;
  const draftTermsReady = draftTerms.supportHours.trim().length >= 2 && draftTerms.supportHours.length <= 120 &&
    draftTerms.serviceHours.trim().length >= 2 && draftTerms.serviceHours.length <= 120 &&
    Object.values(draftTerms.responseTimes).every((value) => value.trim().length >= 2 && value.length <= 120);
  const selectedCustomerType = CUSTOMER_TYPES.find((item) => item.value === customerType)?.label ?? "the selected customer type";
  const hasOpenTerms = Boolean(parsed.ok && parsed.paragraph.openTerms.length > 0);
  const paragraphReady = answeredCount === SLA_BLANK_IDS.length;
  const canContinueDetails = Boolean(paragraphReady && partiesReady && parsed.ok && category && scope && customerType !== "" &&
    (customerType !== "none" || quickComplete()));
  const detailsHint = !partiesReady ? "Enter both party names above."
    : !paragraphReady ? "Fill all nine deal details above."
      : !category || customerType === "" ? "Choose a category and customer type below."
        : customerType !== "none" ? "This case needs advisor review."
          : quickComplete() ? "Your relevant checks are complete." : "Answer the relevant checks below.";
  const detailsAction = pending ? "Checking eligibility…"
    : !partiesReady || !paragraphReady ? "Complete deal details"
      : !category || customerType === "" ? "Choose category and customer type"
        : customerType !== "none" ? "Check advisor route"
          : quickComplete() ? "Review terms" : "Complete deal checks";

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div><span className={styles.eyebrow}>Service level agreement</span><h2 id="sla-intake-title" ref={headingRef} tabIndex={-1}>{stageTitle}</h2></div>
        <button type="button" className={styles.close} aria-label="Close SLA intake" onClick={onClose}>×</button>
      </header>
      {stage !== "result" && <div className={styles.progressText} aria-live="polite">
        <div className={styles.progressMeta}><span>Step {stageIndex} of 2</span><span>{progressDetail}</span></div>
        <div className={styles.progressTrack} role="progressbar" aria-label="SLA intake progress" aria-valuemin={1} aria-valuemax={2} aria-valuenow={stageIndex}>
          <span style={{ width: `${stageIndex / 2 * 100}%` }} />
        </div>
      </div>}
      <div ref={contentRef} className={`${styles.content} ${stage === "details" ? styles.paragraphContent : ""}`}>
        {stage === "details" && <section className={styles.paragraphStage}>
          <div className={styles.paragraphScroll}>
            <fieldset className={`${styles.roleField} ${styles.paragraphRole}`}>
              <legend>Choose the side you’re on</legend>
              <div className={styles.segment}>
                {(["provider", "customer"] as const).map((role) => <button key={role} type="button" aria-pressed={preChat.role === role}
                  onClick={() => { if (preChat.role !== role) setQuickAnswers({}); setPreChat((current) => ({ ...current, role })); setConfirmReview(false); setError(""); }}>{role === "provider" ? "I provide the service" : "I receive the service"}</button>)}
              </div>
            </fieldset>
            <p className={styles.paragraph} data-testid="sla-deal-paragraph">
              My business is <input className={styles.partyInput} data-filled={preChat.userName.trim().length > 0} ref={partyNameRef} aria-label="Your business name" autoComplete="organization"
                placeholder="your business name" size={16} maxLength={160} value={preChat.userName}
                onChange={(event) => { setPreChat((current) => ({ ...current, userName: event.target.value })); setQuickAnswers({}); setConfirmReview(false); setError(""); }} />,
              based in {blankButton("user_city")}. {preChat.role === "provider"
                ? <>The work we do for <input className={styles.partyInput} data-filled={preChat.otherName.trim().length > 0} ref={otherNameRef} aria-label="The other side’s name" autoComplete="organization"
                  placeholder="their business name" size={16} maxLength={160} value={preChat.otherName}
                  onChange={(event) => { setPreChat((current) => ({ ...current, otherName: event.target.value })); setQuickAnswers({}); setConfirmReview(false); setError(""); }} /> is {blankButton("service_description")}.</>
                : <>The work <input className={styles.partyInput} data-filled={preChat.otherName.trim().length > 0} ref={otherNameRef} aria-label="The other side’s name" autoComplete="organization"
                  placeholder="their business name" size={16} maxLength={160} value={preChat.otherName}
                  onChange={(event) => { setPreChat((current) => ({ ...current, otherName: event.target.value })); setQuickAnswers({}); setConfirmReview(false); setError(""); }} /> does for us is {blankButton("service_description")}.</>}
              {" "}Not included: {blankButton("exclusions")}. The work happens {blankButton("onsite")}. {preChat.role === "provider" ? "They pay us" : "We pay them"} Rs {blankButton("fee_amount")} per {blankButton("fee_unit")}, due {blankButton("payment_days")}. The deal runs for {blankButton("initial_term_months")}, and either side can end it with {blankButton("termination_notice_days")}.
            </p>
            <div className={styles.dots} role="progressbar" aria-label="Paragraph blanks filled" aria-valuenow={answeredCount} aria-valuemin={0} aria-valuemax={9}>
              {SLA_BLANK_IDS.map((id) => <span key={id} data-filled={Boolean(answers[id])} data-open={answers[id]?.method === "not_sure"} />)}
            </div>
          </div>
        </section>}

        {stage === "details" && <section className={`${styles.stage} ${styles.detailsChecks}`}>
          <div className={styles.checkHeading}><h3>Match the deal</h3><p>We’ll ask only what applies.</p></div>
          {!parsed.ok && <p className={styles.fieldNote}>Complete all nine details above to unlock the category and eligibility checks.</p>}
          <div className={styles.selectionFields}>
            <label className={styles.selectField}>Work category
              <select disabled={!parsed.ok} value={category ?? ""} onChange={(event) => { const value = event.target.value as SlaCategory | ""; if (value) chooseCategory(value); }}>
                <option value="">Choose a category</option>
                {CATEGORY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className={styles.selectField}>Customer type
              <select disabled={!parsed.ok} value={customerType} onChange={(event) => { setCustomerType(event.target.value as CustomerType | ""); setError(""); }}>
                <option value="">Choose a customer type</option>
                {CUSTOMER_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
          </div>
          {parsed.ok && customerType === "" && <p className={styles.fieldNote}>Choose “None of these” if no listed type applies.</p>}
          {customerType !== "" && customerType !== "none" && <div className={styles.advisorNote} role="status">
            <strong>Advisor review required</strong>
            <span>{selectedCustomerType} is outside the free review. We’ll confirm this route without asking for draft-only terms.</span>
          </div>}
          {category && customerType === "none" && <>
            {clarification && <div className={styles.clarification}>
              <div><strong>One detail could make the scope clearer</strong><span>{clarification.question}</span></div>
              <label className={styles.wideField}>Optional detail
                <input value={clarifyText} maxLength={600} placeholder="Add a short detail, or leave blank" onChange={(event) => setClarifyText(event.target.value)} />
              </label>
            </div>}
            <div className={styles.checkHeading}><h3>Deal checks</h3><p>Answer the questions relevant to this category.</p></div>
            <div className={styles.probes}>
              {quickPlan?.quick.map((row) => <div key={row.id} className={styles.probeGroup}>
                <QuickTap row={row} answer={quickAnswers[row.id]} onChoose={(value) => chooseQuick(row, value)} />
                {row.id === "P1" && quickPlan.inline.map((inline) => <div key={inline.id} className={styles.inlineProbe}><QuickTap row={inline} answer={quickAnswers[inline.id]} onChoose={(value) => chooseQuick(inline, value)} /></div>)}
              </div>)}
              {!quickPlan?.quick.some((row) => row.id === "P1") && quickPlan?.inline.map((row) => <QuickTap key={row.id} row={row} answer={quickAnswers[row.id]} onChoose={(value) => chooseQuick(row, value)} />)}
              {selectedRows.length === 0 && <p className={styles.fieldNote}>No additional checks are needed for this category.</p>}
            </div>
          </>}
        </section>}

        {stage === "review" && parsed.ok && <section className={styles.stage}>
          <p className={styles.stageIntro}>Check the proposed terms and service levels before creating your PDF.</p>
          <div className={styles.cardSection}><h4>Agreement summary</h4>
            <div className={styles.summaryGrid}>
              <div><span>Parties</span><strong>{preChat.role === "provider" ? preChat.userName + " → " + preChat.otherName : preChat.otherName + " → " + preChat.userName}</strong></div>
              <div><span>Work category</span><strong>{CATEGORY_OPTIONS.find((item) => item.value === category)?.label}</strong></div>
              <div><span>Scope</span><strong>{scopeLines.map((line) => line.src).join(" · ")}</strong></div>
              <div><span>Fee</span><strong>{readableValue("fee_amount", answers.fee_amount!)} per {readableValue("fee_unit", answers.fee_unit!)}</strong></div>
              <div><span>Payment due</span><strong>{readableValue("payment_days", answers.payment_days!)}</strong></div>
              <div><span>Term</span><strong>{readableValue("initial_term_months", answers.initial_term_months!)} · {readableValue("termination_notice_days", answers.termination_notice_days!)} notice</strong></div>
              <div><span>Location</span><strong>{readableValue("user_city", answers.user_city!)} · {readableValue("onsite", answers.onsite!)}</strong></div>
              <div><span>Exclusions</span><strong>{readableValue("exclusions", answers.exclusions!)}</strong></div>
            </div>
          </div>
          <div className={styles.cardSection}><h4>Commercial terms</h4>
            <p className={styles.helper}>Editable terms are marked as proposed in the draft.</p>
            <div className={styles.standardFields}>
              <label>Billing schedule<select value={standards.billing} onChange={(event) => changeStandard("billing", event.target.value)}>
                {["Monthly, after each month", "Monthly, in advance", "Quarterly, after each quarter", "Quarterly, in advance"].map((option) => <option key={option}>{option}</option>)}
              </select></label>
              <label>Court city<input value={standards.courtCity} maxLength={160} onChange={(event) => changeStandard("courtCity", event.target.value)} /></label>
              <label>Support channel<select value={standards.support} onChange={(event) => changeStandard("support", event.target.value)}>
                {["Email and phone", "Email and a ticket portal", "WhatsApp only"].map((option) => <option key={option}>{option}</option>)}
              </select></label>
            </div>
          </div>
          <div className={styles.cardSection}>
            <h4>Service levels</h4>
            <p className={styles.helper}>Enter the agreed hours and response targets. We won’t assume these values.</p>
            <div className={styles.standardFields + " " + styles.serviceFields}>
              <label>Support hours<input aria-label="Support hours" required value={draftTerms.supportHours} maxLength={120} placeholder="Mon–Fri, 9 am–6 pm IST" onChange={(event) => changeDraftTerm("supportHours", event.target.value)} /></label>
              <label>Service hours<input aria-label="Service hours" required value={draftTerms.serviceHours} maxLength={120} placeholder="24 hours a day, every day" onChange={(event) => changeDraftTerm("serviceHours", event.target.value)} /></label>
              <label>P1 response<input aria-label="P1 response time" required value={draftTerms.responseTimes.p1Response} maxLength={120} placeholder="1 hour" onChange={(event) => changeResponseTime("p1Response", event.target.value)} /></label>
              <label>P1 resolution<input aria-label="P1 resolution time" required value={draftTerms.responseTimes.p1Resolution} maxLength={120} placeholder="4 hours" onChange={(event) => changeResponseTime("p1Resolution", event.target.value)} /></label>
              <label>P2 response<input aria-label="P2 response time" required value={draftTerms.responseTimes.p2Response} maxLength={120} placeholder="4 business hours" onChange={(event) => changeResponseTime("p2Response", event.target.value)} /></label>
              <label>P2 resolution<input aria-label="P2 resolution time" required value={draftTerms.responseTimes.p2Resolution} maxLength={120} placeholder="2 business days" onChange={(event) => changeResponseTime("p2Resolution", event.target.value)} /></label>
              <label>Monthly uptime commitment<select aria-label="Monthly uptime commitment" value={draftTerms.uptimeTarget} onChange={(event) => { setDraftTerms((current) => ({ ...current, uptimeTarget: event.target.value as SlaIntakeSubmission["draftTerms"]["uptimeTarget"] })); setConfirmReview(false); }}>
                <option value="none">No commitment</option><option value="99">99%</option><option value="99.5">99.5%</option><option value="99.9">99.9%</option>
              </select></label>
            </div>
          </div>
          {hasOpenTerms && <div className={styles.unresolvedNote} role="alert"><strong>Resolve open terms before generating.</strong><span>Return to deal details and replace each “Not sure” answer.</span></div>}
          {parsed.paragraph.slots.fee_unit.value === "milestone" && <div className={styles.cardSection}>
            <h4>Milestone count</h4>
            <p className={styles.helper}>Used to calculate the annual fee and risk estimates.</p>
            <label className={styles.wideField}>Expected milestones per year
              <input type="number" min={1} max={52} step={1} value={milestonesPerYear} onChange={(event) => { setMilestonesPerYear(event.target.value); setConfirmReview(false); }} />
            </label>
          </div>}
          <div className={styles.confirmations}>
            <label><input type="checkbox" checked={confirmReview} onChange={(event) => setConfirmReview(event.target.checked)} /><span>I’ve reviewed these details and want to use the proposed terms.</span></label>
          </div>
        </section>}

        {stage === "result" && result && <section className={styles.stage}>
          <h3>{result.reviewRequired ? "Advisor review required" : result.draftPdfBase64 ? "Your draft and risk review" : result.freeThree.length === 3 ? "Your three biggest risks" : "Risk review"}</h3>
          {result.reviewRequired ? <p className={styles.resultIntro}><strong>{selectedCustomerType}</strong> is outside the free review. No draft was created. If you chose this by mistake, change the customer type and try again.</p> : <>
            <div className={styles.resultGrid}>
              {result.draftPdfBase64 && <div className={styles.pdfResult}>
                <div className={styles.pdfHeading}><div><strong>Draft PDF</strong></div>{pdfUrl && <a href={pdfUrl} download="sla-draft-review.pdf">Download PDF</a>}</div>
                {pdfUrl ? <iframe title="Generated SLA draft and risk review PDF" src={pdfUrl} /> : <div className={styles.pdfLoading} role="status">Preparing your PDF preview…</div>}
              </div>}
              <div className={styles.resultRisks}>
                <h4>Risk review</h4>
                <ol className={styles.riskList}>{result.freeThree.map((risk) => <li key={risk.id}><h5>{risk.title}</h5><p>{risk.text}</p></li>)}</ol>
                {result.otherRisks && result.otherRisks.length > 0 && <div className={styles.otherRiskBlock}><strong>Additional risks</strong><ul className={styles.otherRisks}>{result.otherRisks.map((risk) => <li key={risk.id}>{risk.title}</li>)}</ul></div>}
              </div>
            </div>
          </>}
        </section>}
      </div>
      <footer className={`${styles.footer} ${stage === "details" ? styles.paragraphFooter : ""}`} data-stage={stage}>
        {stage === "details" && <div className={styles.answerDock} data-testid="sla-answer-options">
          {activeBlank ? <>
            <label htmlFor="sla-blank-answer" className={styles.answerLabel}>{blankQuestion(activeBlank, preChat.role)}</label>
            <p className={styles.answerHint}>{blankHint(activeBlank)}</p>
            {blankChips(activeBlank, preChat.role).length > 0 && <div className={styles.chips} aria-label="Suggested answers">
              {blankChips(activeBlank, preChat.role).map((chip) => <button key={chip} type="button" onClick={() => commitBlank(activeBlank, chip, "chip")}>{chip}</button>)}
              {canBeUnsure(activeBlank) && <button type="button" className={styles.unsure} onClick={() => commitBlank(activeBlank, "Not sure", "not_sure")}>Not sure</button>}
            </div>}
            {blankChips(activeBlank, preChat.role).length === 0 && canBeUnsure(activeBlank) && <div className={styles.chips}><button type="button" className={styles.unsure} onClick={() => commitBlank(activeBlank, "Not sure", "not_sure")}>Not sure</button></div>}
          </> : <div className={styles.dockDone}>All nine details are filled. Select any answer above to change it.</div>}
        </div>}
        {stage === "details" && <div className={styles.footerActions}>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{detailsHint}</span>}</div>
          <button type="button" className={styles.primary} disabled={pending || !canContinueDetails}
            onClick={advanceDetails}>{detailsAction}</button>
        </div>}
        {stage === "review" && <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} onClick={() => setStage("details")}>Back</button>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{hasOpenTerms ? "Resolve the open terms in deal details." : !draftTermsReady ? "Complete all six service-level values." : !confirmReview ? "Confirm the draft terms to continue." : "Ready to generate."}</span>}</div>
          <button type="button" className={styles.primary} disabled={pending || !confirmReview || !draftTermsReady || hasOpenTerms}
            onClick={() => void submit()}>{pending ? "Generating PDF and reviewing risks…" : "Generate PDF and review risks"}</button>
        </div>}
        {stage === "result" && <div className={styles.footerActions}>
          {result?.reviewRequired && <button type="button" className={styles.secondary} onClick={() => { setError(""); setStage("details"); }}>Change customer type</button>}
          <button type="button" className={styles.primary} onClick={onClose}>Done</button></div>}
      </footer>
      {pending && <span className={styles.pending} role="status">Generating the PDF and checking the risk rules…</span>}
    </div>
  );
}

function QuickTap({ row, answer, onChoose }: { row: QuickTapRow; answer: QuickAnswer | undefined; onChoose: (value: string | boolean) => void }) {
  const selected = Array.isArray(answer) ? answer : null;
  return <fieldset className={styles.probe}><legend>{row.question}</legend>
    {row.helper && <p>{row.helper}</p>}
    <div className={styles.chips}>{row.options.map((option) => {
      const pressed = selected ? selected.includes(option.value as D1Choice) : answer === option.value;
      return <button key={String(option.value)} type="button" aria-pressed={pressed} onClick={() => onChoose(option.value)}>{option.label}</button>;
    })}</div>
  </fieldset>;
}
