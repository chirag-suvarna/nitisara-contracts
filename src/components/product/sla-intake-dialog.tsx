"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  SLA_BLANK_IDS,
  numDays,
  onsiteRead,
  parseINR,
  readSlaParagraph,
  termRead,
  unitRead,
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
import { hasChosenSlaRole, nextSlaIntakeStep, previousSlaIntakeStep, requiresSlaAdvisorReview, SLA_INITIAL_ROLE, SLA_INTAKE_STEPS, SLA_ROLE_OPTIONS, type SlaIntakeStep } from "@/lib/contracts/sla-intake/flow";
import {
  composeSlaHoursRange,
  SLA_HOUR_OPTIONS,
  SLA_BILLING_OPTIONS,
  SLA_SUPPORT_OPTIONS,
  SLA_WEEKDAYS,
  type SlaHoursRange,
} from "@/lib/contracts/sla-intake/service-levels";
import { decodeDraftPdf } from "@/lib/contracts/sla-intake/pdf-preview";
import { slaDraftPreviewModel } from "@/lib/contracts/sla-intake/preview-model";
import { cityAnswer, countryFlag, countryName, readCityIndex, searchCityIndex, type CityIndexRow } from "@/lib/contracts/sla-intake/cities";
import { classifyScope, replaceSlaClarification, scopeLineFlags, splitPlainScope, type ScopeAssessment, type ScopeLine } from "@/lib/contracts/sla-intake/scope";

import { DocumentPreview, RiskNotes } from "./document-preview";
import { Icon } from "./icons";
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
    serviceHours: string;
  };
  milestonesPerYear: number | null;
  confirmedScope: true;
  acceptedStandards: true;
};

export type SlaIntakeResult = {
  freeThree: readonly { id: string; level: "High" | "Medium" | "Low"; title: string; text: string }[];
  otherRisks?: readonly { id: string; level: "High" | "Medium" | "Low"; title: string; text: string }[];
  reviewRequired?: boolean;
  draftSections?: readonly { h: string; p: string }[];
  draftPdfBase64?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (submission: SlaIntakeSubmission) => Promise<SlaIntakeResult>;
};

type Stage = SlaIntakeStep | "result";
type PreChat = { role: SlaRole | null; userName: string; otherName: string };
type PartyField = "userName" | "otherName";
type QuickAnswer = string | boolean | readonly D1Choice[];
type Standards = { billing: string; courtCity: string; support: string };
type StandardKey = keyof Standards;
type CustomerType = SlaIntakeSubmission["customerType"];
type DraftTerms = SlaIntakeSubmission["draftTerms"];
type HoursRangeField = keyof SlaHoursRange;

function CitySuggestions({
  open,
  query,
  onSelect,
  onUseTyped,
}: {
  open: boolean;
  query: string;
  onSelect: (row: CityIndexRow) => void;
  onUseTyped: () => void;
}) {
  const [cities, setCities] = useState<readonly CityIndexRow[]>([]);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");

  useEffect(() => {
    if (!open || loadState !== "idle") return;
    setLoadState("loading");
    void fetch("/data/geonames-cities500.json", { headers: { Accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("city index unavailable");
        const index = readCityIndex(await response.json());
        if (!index) throw new Error("city index invalid");
        setCities(index);
        setLoadState("ready");
      })
      .catch(() => setLoadState("error"));
  }, [open, loadState]);

  const matches = useMemo(() => searchCityIndex(cities, query), [cities, query]);
  const typed = query.trim();

  return (
    <div className={styles.cityPicker} data-testid="city-picker" data-state={loadState}>
      {loadState === "loading" ? (
        <div className={styles.cityLoading} role="status" aria-label="Loading city options">
          {["first", "second", "third"].map((row) => <i key={row} />)}
        </div>
      ) : null}
      {loadState === "error" ? (
        <p className={styles.cityMessage} role="status">City suggestions could not load. You can still enter your own answer.</p>
      ) : null}
      {loadState === "ready" ? (
        <div className={styles.citySuggestions}>
          <p className={styles.cityListTitle}>{typed ? "Matching cities" : "Popular cities worldwide"}</p>
          {matches.length > 0 ? (
            <div className={styles.cityList} role="group" aria-label="City options">
              {matches.map((row) => {
                const value = cityAnswer(row);
                return (
                  <button className={styles.cityOption} type="button" key={`${row[0]}-${row[1]}-${row[2]}`}
                    aria-pressed={value === typed} onMouseDown={(event) => event.preventDefault()} onClick={() => onSelect(row)}>
                    <span className={styles.cityFlag} aria-hidden="true">{countryFlag(row[1])}</span>
                    <span className={styles.cityOptionText}><strong>{row[0]}</strong><small>{[row[2], countryName(row[1])].filter(Boolean).join(" · ")}</small></span>
                  </button>
                );
              })}
            </div>
          ) : <p className={styles.cityMessage}>No cities match. Keep typing or use your answer below.</p>}
          {typed.length >= 2 ? (
            <button className={styles.cityUseTyped} type="button" onMouseDown={(event) => event.preventDefault()} onClick={onUseTyped}>
              Use “{typed}” as entered
            </button>
          ) : null}
          <small className={styles.cityAttribution}>Place data: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></small>
        </div>
      ) : null}
    </div>
  );
}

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
  service_description: "the work",
  exclusions: "what's left out",
  onsite: "where",
  fee_amount: "amount",
  fee_unit: "month",
  payment_days: "days",
  initial_term_months: "how long",
  termination_notice_days: "notice time",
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

function blankQuestion(id: SlaBlankId, role: SlaRole | null): string {
  switch (id) {
    case "user_city": return "Which city do you work from?";
    case "service_description": return role === "customer" ? "What work will they do for you?" : "What work will you do for them?";
    case "exclusions": return "Is anything left out of this deal?";
    case "onsite": return "Where does the work happen?";
    case "fee_amount": return role === null ? "What is the agreed fee before GST?" : role === "provider" ? "How much do they pay you, before GST?" : "How much do you pay them, before GST?";
    case "fee_unit": return "Charged per";
    case "payment_days": return "How many days do they get to pay?";
    case "initial_term_months": return "How long does the deal run?";
    case "termination_notice_days": return "How much notice to end it?";
  }
}

function blankHint(id: SlaBlankId): string {
  switch (id) {
    case "fee_amount": return "You can type 75000, 75k or 1.5 lakh.";
    case "payment_days": return "Choose a common payment period or adjust the number of days.";
    default: return "Type your own answer, or tap an option.";
  }
}

function blankChips(id: SlaBlankId, role: SlaRole | null): readonly { label: string; value: string }[] {
  switch (id) {
    case "service_description": return ["Software support & maintenance", "IT helpdesk services", "Cloud hosting & upkeep", "Consulting & advisory"].map((value) => ({ label: value, value }));
    case "exclusions": return ["Nothing specific", "Not sure"].map((value) => ({ label: value, value }));
    case "onsite": return (role === "customer"
      ? [{ label: "At our premises", value: "at our premises" }, { label: "Remotely", value: "online" }, { label: "At their office", value: "at their own place" }, { label: "A mix of both", value: "hybrid" }]
      : [{ label: "At their premises", value: "at their premises" }, { label: "Remotely", value: "online" }, { label: "At our office", value: "at our own place" }, { label: "A mix of both", value: "hybrid" }]);
    case "fee_unit": return ["month", "quarter", "year"].map((value) => ({ label: `per ${value}`, value }));
    case "initial_term_months": return ["3 months", "6 months", "12 months", "2 years", "Until ended by notice"].map((value) => ({ label: value, value }));
    case "termination_notice_days": return ["15 days", "30 days", "60 days", "90 days"].map((value) => ({ label: value, value }));
    default: return [];
  }
}

function nextBlank(answers: Partial<Record<SlaBlankId, BlankAnswer>>, current: SlaBlankId): SlaBlankId | null {
  const start = SLA_BLANK_IDS.indexOf(current);
  for (let offset = 1; offset <= SLA_BLANK_IDS.length; offset += 1) {
    const id = SLA_BLANK_IDS[(start + offset) % SLA_BLANK_IDS.length];
    if (!answers[id]) return id;
  }
  return null;
}

function placeFocus(node: HTMLElement | null | undefined, showRing = false, scroll = true): boolean {
  if (!node || node.hasAttribute("disabled")) return false;
  node.focus({ preventScroll: true, focusVisible: showRing });
  if (document.activeElement !== node) return false;
  if (scroll) node.scrollIntoView({ block: "nearest" });
  return true;
}

function codeQuestion(lines: readonly ScopeLine[]): string {
  const unclear = lines.find((line) => !scopeLineFlags(line).concrete);
  if (unclear) return `You wrote “${unclear.src}”. What exactly will be delivered under that?`;
  const unmeasured = lines.find((line) => !scopeLineFlags(line).measurable);
  if (unmeasured) return `For “${unmeasured.src}”, how many will there be, or how often?`;
  return "Could you tell us a little more about exactly what will be delivered?";
}

function intakeErrorText(code: string): string {
  switch (code) {
    case "quota":
      return "This plan has no contracts left. A draft is created only while credit remains.";
    case "account_inactive":
      return "This account cannot generate contracts.";
    case "store_unavailable":
      return "The document store is unavailable, so the plan credit could not be checked.";
    case "service_too_short":
      return "Describe the work in a little more detail, then try again.";
    case "place_too_short":
      return "Enter the city you work from, then try again.";
    case "term_out_of_range":
      return "Payment due must be within 180 days, the deal term within 10 years, and notice within 365 days.";
    case "invalid_body":
      return "Some of these answers could not be used. Check the party names, the work, and the deal checks, then try again.";
    case "sla_draft_incomplete":
      return "The PDF could not be built safely from these terms. Resolve any open answer and check the service hours, then try again.";
    case "unsupported_pdf_text":
      return "The PDF font cannot display one of these characters. Use Latin text for the party names and terms, then try again.";
    case "sla_review_unavailable":
    case "sla_draft_unavailable":
      return "PDF generation is currently unavailable. Your entries are still here.";
    default:
      return "We could not calculate the review and generate the PDF. Your answers are still here; please try again.";
  }
}

function asCompleteAnswers(answers: Partial<Record<SlaBlankId, BlankAnswer>>): Record<SlaBlankId, BlankAnswer> | null {
  for (const id of SLA_BLANK_IDS) if (!answers[id]) return null;
  return answers as Record<SlaBlankId, BlankAnswer>;
}

function readableValue(id: SlaBlankId, answer: BlankAnswer): string {
  if (answer.method === "not_sure") return "Not sure";
  return id === "fee_amount" ? `₹${answer.raw}` : answer.raw;
}

function unreadableMessage(id: SlaBlankId, raw: string): string {
  const quoted = raw.trim() ? `“${raw.trim()}”` : "This answer";
  switch (id) {
    case "initial_term_months":
      return `${quoted} is not a length we can use for ${LABELS[id]}. Enter a number of months or years, such as 12 months or 2 years.`;
    case "payment_days":
    case "termination_notice_days":
      return `${quoted} is not a period we can use for ${LABELS[id]}. Enter a number of days, weeks, or months.`;
    case "onsite":
      return `${quoted} does not say where the work happens. Choose a place option, or say whether it is at a premises or online.`;
    case "fee_unit":
      return `${quoted} is not a fee period we can use. Choose month, year, or milestone.`;
    default:
      return `${quoted} needs clearer wording for ${LABELS[id]}.`;
  }
}

export function SlaIntakeDialog({ open, onClose, onSubmit }: Props) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const ref = useModal(open);
  const confirmRef = useModal(confirmOpen);
  const requestClose = () => setConfirmOpen(true);
  const keepEditing = () => setConfirmOpen(false);
  const discardAnswers = () => {
    setConfirmOpen(false);
    onClose();
  };

  return (
    <>
      <dialog ref={ref} className={styles.dialog} aria-labelledby="sla-intake-title" closedby="closerequest"
        onCancel={(event) => { event.preventDefault(); if (open) requestClose(); }}>
        {open && <SlaIntakeFlow onClose={onClose} onCloseAttempt={requestClose} onSubmit={onSubmit} />}
      </dialog>
      <dialog ref={confirmRef} className={styles.closeConfirm} aria-labelledby="sla-close-title"
        aria-describedby="sla-close-description" role="alertdialog" closedby="closerequest"
        onCancel={(event) => { event.preventDefault(); keepEditing(); }}>
        {confirmOpen ? (
          <>
            <h2 id="sla-close-title">Leave this intake?</h2>
            <p id="sla-close-description">Your answers aren’t saved in browser storage. Leaving closes this intake and clears them.</p>
            <div className={styles.closeConfirmActions}>
              <button type="button" className={styles.keepEditing} autoFocus onClick={keepEditing}>Keep editing</button>
              <button type="button" className={styles.discardAnswers} onClick={discardAnswers}>Discard answers</button>
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}

function SlaIntakeFlow({ onClose, onCloseAttempt, onSubmit }: Pick<Props, "onClose" | "onSubmit"> & { onCloseAttempt: () => void }) {
  const [stage, setStage] = useState<Stage>("details");
  const [preChat, setPreChat] = useState<PreChat>({ role: SLA_INITIAL_ROLE, userName: "", otherName: "" });
  const [answers, setAnswers] = useState<Partial<Record<SlaBlankId, BlankAnswer>>>({ fee_unit: { raw: "month", method: "chip" } });
  const [paymentDaysValue, setPaymentDaysValue] = useState(15);
  const [activeBlank, setActiveBlank] = useState<SlaBlankId | null>(null);
  const [activeParty, setActiveParty] = useState<PartyField | null>(null);
  const [editorText, setEditorText] = useState("");
  const [editorChanged, setEditorChanged] = useState(false);
  const [category, setCategory] = useState<SlaCategory | null>(null);
  const [customerType, setCustomerType] = useState<CustomerType | "">("");
  const [scope, setScope] = useState<ScopeAssessment | null>(null);
  const [scopeLines, setScopeLines] = useState<ScopeLine[]>([]);
  const [clarification, setClarification] = useState<{ question: string; answer: string } | null>(null);
  const [clarifyText, setClarifyText] = useState("");
  const [quickAnswers, setQuickAnswers] = useState<Partial<Record<QuickTapId, QuickAnswer>>>({});
  const [milestonesPerYear, setMilestonesPerYear] = useState("");
  const [standards, setStandards] = useState<Standards>({ billing: "Monthly, after each month", courtCity: "", support: "Email and phone" });
  const [draftTerms, setDraftTerms] = useState<DraftTerms>({ serviceHours: "" });
  const [serviceHourRange, setServiceHourRange] = useState<SlaHoursRange>({ dayFrom: "", dayTo: "", timeFrom: "", timeTo: "" });
  const [editedStandards, setEditedStandards] = useState<StandardKey[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SlaIntakeResult | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfPreviewError, setPdfPreviewError] = useState("");

  useEffect(() => {
    setMilestonesPerYear("");
  }, [answers.fee_unit?.raw]);
  const roleChosen = hasChosenSlaRole(preChat.role);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editorRef = useRef<HTMLInputElement>(null);
  const partyNameRef = useRef<HTMLInputElement>(null);
  const otherNameRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLButtonElement>(null);
  const customerTypeRef = useRef<HTMLButtonElement>(null);
  const courtCityRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const dockStatusRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const enteredParagraph = useRef(false);
  const focusCategory = useRef(false);
  const focusContinue = useRef(false);

  const parsed = useMemo(() => readSlaParagraph(answers, preChat.role ?? "provider", false), [answers, preChat.role]);
  const userEntityAnswer = quickAnswers.P1;
  const quickPlan = useMemo(() => category && preChat.role ? selectQuickTaps({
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
    if (stage === "details") {
      if (!roleChosen) return;
      const frame = requestAnimationFrame(() => {
        if (!enteredParagraph.current) {
          enteredParagraph.current = true;
          placeFocus(partyNameRef.current, false, false);
        } else if (activeParty === "userName") {
          placeFocus(partyNameRef.current, false, false);
        } else if (activeParty === "otherName") {
          placeFocus(otherNameRef.current, false, false);
        } else if (activeBlank) {
          placeFocus(editorRef.current);
        }
      });
      return () => cancelAnimationFrame(frame);
    }
    if (stage !== "match" || !focusCategory.current) return;
    focusCategory.current = false;
    const frame = requestAnimationFrame(() => placeFocus(categoryRef.current, true));
    return () => cancelAnimationFrame(frame);
  }, [stage, activeBlank, activeParty, roleChosen]);

  useEffect(() => {
    if (!focusContinue.current) return;
    focusContinue.current = false;
    const frame = requestAnimationFrame(() => {
      placeFocus(continueRef.current, true);
    });
    return () => cancelAnimationFrame(frame);
  }, [answers, quickAnswers]);

  useEffect(() => {
    const encoded = result?.draftPdfBase64;
    if (stage !== "result" || !encoded) {
      setPdfUrl(null);
      setPdfPreviewError("");
      return;
    }
    const decoded = decodeDraftPdf(encoded);
    if ("error" in decoded) {
      setPdfUrl(null);
      setPdfPreviewError(decoded.error);
      return;
    }
    const copy = new ArrayBuffer(decoded.bytes.byteLength);
    new Uint8Array(copy).set(decoded.bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: "application/pdf" }));
    setPdfUrl(url);
    setPdfPreviewError("");
    return () => {
      URL.revokeObjectURL(url);
    };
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

  function selectParty(field: PartyField) {
    const nextAnswers = draftAnswers();
    if (!nextAnswers) return;
    if (nextAnswers !== answers) {
      setAnswers(nextAnswers);

    }
    setActiveBlank(null);
    setActiveParty(field);
    setEditorText(preChat[field]);
    setEditorChanged(false);
    setError("");
  }

  function advanceParty() {
    if (!activeParty) return;
    const value = preChat[activeParty].trim();
    if (value.length < 2) {
      setError("Enter at least two characters for the business name.");
      (activeParty === "userName" ? partyNameRef.current : otherNameRef.current)?.focus({ preventScroll: true });
      return;
    }
    setPreChat((current) => ({ ...current, [activeParty]: value }));
    if (activeParty === "userName") {
      setActiveParty("otherName");
      setEditorText(preChat.otherName);
    } else {
      setActiveParty(null);
      setActiveBlank("user_city");
      setEditorText(answers.user_city?.method === "not_sure" ? "" : answers.user_city?.raw ?? "");
    }
    setEditorChanged(false);
    setError("");
  }

  function selectBlank(id: SlaBlankId) {
    const nextAnswers = draftAnswers();
    if (!nextAnswers) return;
    if (nextAnswers !== answers) {
      setAnswers(nextAnswers);

    }
    setActiveParty(null);
    setActiveBlank(id);
    setEditorText(nextAnswers[id]?.method === "not_sure" ? "" : nextAnswers[id]?.raw ?? "");
    if (id === "payment_days") setPaymentDaysValue(numDays(nextAnswers.payment_days?.raw ?? "") ?? 15);
    setEditorChanged(false);
    setError("");
  }

  function blankError(id: SlaBlankId, text: string, method: BlankAnswer["method"] = "typed"): string | null {
    if (!text || text.length > (id === "service_description" ? 600 : 160)) {
      return id === "service_description" ? "Describe the work in 600 characters or fewer." : "Enter a shorter answer before continuing.";
    }
    if (id === "service_description" && text.trim().length < 2) return "Describe the work in a little more detail.";
    if (id === "user_city" && text.trim().length < 2) return "Enter the city you work from.";
    if (method === "not_sure") return null;
    if (id === "fee_amount" && parseINR(text) === null) {
      return "Enter an amount such as 75000, 75k or 1.5 lakh.";
    }
    if (id === "initial_term_months") {
      const months = termRead(text);
      if (months === null) return unreadableMessage(id, text);
      if (months !== "until_terminated" && (months < 1 || months > 120)) return "The deal term must be between 1 month and 10 years.";
    }
    if (id === "payment_days" || id === "termination_notice_days") {
      const days = numDays(text);
      if (days === null) return unreadableMessage(id, text);
      if (id === "payment_days" && (days < 0 || days > 180)) return "Payment due must be between 0 and 180 days.";
      if (id === "termination_notice_days" && (days < 0 || days > 365)) return "Notice to end the deal must be between 0 and 365 days.";
    }
    if (id === "fee_unit" && unitRead(text) === null) return unreadableMessage(id, text);
    if (id === "onsite" && onsiteRead(text, preChat.role ?? "provider") === null) return unreadableMessage(id, text);
    return null;
  }

  function commitBlank(id: SlaBlankId, raw: string, method: BlankAnswer["method"]) {
    const text = raw.trim();
    const validation = blankError(id, text, method);
    if (validation) {
      setError(validation);
      return;
    }
    const next = { ...answers, [id]: { raw: text, method } };
    const following = nextBlank(next, id);
    if (!following) focusContinue.current = true;
    setAnswers(next);
    setActiveParty(null);
    setActiveBlank(following);
    setEditorText("");
    setEditorChanged(false);

    setError("");
  }

  function advanceDetails() {
    const role = preChat.role;
    if (!role) {
      setError("Choose the side you’re on before continuing.");
      return;
    }
    const nextAnswers = draftAnswers();
    if (!nextAnswers) return;
    if (nextAnswers !== answers) {
      setAnswers(nextAnswers);
      setActiveBlank(null);
      setActiveParty(null);
      setEditorText("");
      setEditorChanged(false);

    }
    const nextParsed = readSlaParagraph(nextAnswers, role, false);
    const nextReady = SLA_BLANK_IDS.every((id) => Boolean(nextAnswers[id]));
    if (preChat.userName.trim().length < 2 || preChat.otherName.trim().length < 2) {
      setError("Enter both party names to continue.");
      const field = preChat.userName.trim().length < 2 ? "userName" : "otherName";
      setActiveBlank(null);
      setActiveParty(field);
      setEditorText(preChat[field]);
      (field === "userName" ? partyNameRef.current : otherNameRef.current)?.focus({ preventScroll: true });
      return;
    }
    if (!nextReady || !nextParsed.ok) {
      setError("Complete all nine deal details before continuing.");
      if (nextParsed.ok === false && nextParsed.field) selectBlank(nextParsed.field);
      return;
    }
    if (nextParsed.paragraph.unreadable.length > 0) {
      const field = nextParsed.paragraph.unreadable[0];
      setError(unreadableMessage(field, nextAnswers[field]?.raw ?? ""));
      setActiveParty(null);
      setActiveBlank(field);
      setEditorText(nextAnswers[field]?.method === "not_sure" ? "" : nextAnswers[field]?.raw ?? "");
      setEditorChanged(false);
      return;
    }
    setStandards((current) => ({ ...current, courtCity: editedStandards.includes("courtCity") ? current.courtCity : nextParsed.paragraph.slots.user_city.raw }));
    setError("");
    focusCategory.current = true;
    const nextStage = nextSlaIntakeStep("details");
    if (nextStage) setStage(nextStage);
  }

  function advanceMatch() {
    if (!category || !scope || customerType === "") {
      setError("Choose a work category and customer type to continue.");
      placeFocus(!category ? categoryRef.current : customerTypeRef.current, true);
      return;
    }
    if (requiresSlaAdvisorReview(customerType)) {
      setResult({ reviewRequired: true, freeThree: [], otherRisks: [] });
      setStage("result");
      return;
    }
    if (!quickComplete()) {
      setError("Answer each relevant deal check to continue.");
      return;
    }
    const answer = clarifyText.trim();
    if (clarification) {
      const original = answers.service_description?.raw ?? "";
      const combined = replaceSlaClarification(original, clarification.answer, answer);
      if (answer.length > 600) { setError("Keep the extra detail within 600 characters."); return; }
      if (combined.length > 600) { setError("The work description must stay within 600 characters."); return; }
      if (combined !== original) {
        const next = { ...answers, service_description: { raw: combined, method: "typed" as const } };
        const lines = splitPlainScope(combined);
        setAnswers(next);
        setScopeLines(lines);
        setScope(classifyScope(lines, parsed.ok ? parsed.paragraph.slots.fee_unit.value ?? "month" : "month", category));
      }
      setClarification({ ...clarification, answer });
    }
    setError("");
    const nextStage = nextSlaIntakeStep("match");
    if (nextStage) setStage(nextStage);
  }

  function advanceMoney() {
    const courtCity = standards.courtCity.trim();
    if (courtCity.length < 2 || courtCity.length > 160) {
      setError("Enter the city whose courts will decide a dispute.");
      courtCityRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!standards.billing.trim() || !standards.support.trim()) {
      setError("Choose a billing schedule and support channel to continue.");
      return;
    }
    setError("");
    const nextStage = nextSlaIntakeStep("money");
    if (nextStage) setStage(nextStage);
  }

  function advanceHours() {
    if (!serviceHoursReady) {
      setError("Choose the agreed days and hours for the service.");
      return;
    }
    void submit();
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

  function chooseCustomerType(value: CustomerType) {
    setCustomerType(value);
    setError("");
    setResult(null);
    if (requiresSlaAdvisorReview(value)) {
      setResult({ reviewRequired: true, freeThree: [], otherRisks: [] });
      setStage("result");
    }
  }

  function changeRole(role: SlaRole) {
    if (role === preChat.role) {
      setError("");
      return;
    }
    const nextAnswers = { ...answers };
    const roleDependentBlank = activeBlank === "service_description" || activeBlank === "onsite" || activeBlank === "fee_amount";
    if (activeBlank && !roleDependentBlank) {
      const text = editorText.trim();
      const current = nextAnswers[activeBlank];
      if (!text && (editorChanged || current?.method !== "not_sure")) delete nextAnswers[activeBlank];
      else {
        if (text) {
          const validation = blankError(activeBlank, text);
          if (validation) {
            setError(validation);
            return;
          }
          nextAnswers[activeBlank] = { raw: text, method: "typed" };
        }
      }
    }
    delete nextAnswers.service_description;
    delete nextAnswers.onsite;
    delete nextAnswers.fee_amount;
    setAnswers(nextAnswers);
    setActiveBlank(null);
    setActiveParty("userName");
    setEditorText(preChat.userName);
    setEditorChanged(false);
    setCategory(null);
    setScope(null);
    setScopeLines([]);
    setClarification(null);
    setClarifyText("");
    setQuickAnswers({});
    setCustomerType("");
    setPreChat((current) => ({ ...current, role }));

    setError("");
  }

  function chooseQuick(row: QuickTapRow, value: string | boolean) {
    const nextAnswers = { ...quickAnswers };
    if (row.id === "D1") {
      const choice = value as D1Choice;
      const current = Array.isArray(quickAnswers.D1) ? quickAnswers.D1 : [];
      nextAnswers.D1 = choice === "none" || choice === "contact_only"
        ? (current.includes(choice) ? [] : [choice])
        : current.includes(choice)
          ? current.filter((item) => item !== choice)
          : [...current.filter((item) => item !== "none" && item !== "contact_only"), choice];
    } else {
      nextAnswers[row.id] = value;
    }
    if (quickPlan && [...quickPlan.quick, ...quickPlan.inline].every((item) => {
      const answer = nextAnswers[item.id];
      return item.id === "D1" ? readD1Selection(answer) !== null : answer !== undefined;
    })) focusContinue.current = true;
    setQuickAnswers(nextAnswers);

    setError("");
  }

  function quickComplete(): boolean {
    if (!quickPlan) return false;
    return [...quickPlan.quick, ...quickPlan.inline].every((row) => {
      const answer = quickAnswers[row.id];
      return row.id === "D1" ? readD1Selection(answer) !== null : answer !== undefined;
    });
  }

  async function submit(answerSource: Partial<Record<SlaBlankId, BlankAnswer>> = answers) {
    if (pending || !category || !scope || !quickPlan || customerType === "") {
      setError("Choose a work category and customer type before continuing.");
      return;
    }
    const role = preChat.role;
    if (!role) {
      setError("Choose the side you’re on before continuing.");
      return;
    }
    const complete = asCompleteAnswers(answerSource);
    const reading = readSlaParagraph(complete, role, true);
    if (complete) {
      for (const id of SLA_BLANK_IDS) {
        const answer = complete[id];
        if (answer.method === "not_sure") continue;
        const problem = blankError(id, answer.raw, answer.method);
        if (problem) {
          setError(problem);
          return;
        }
      }
    }
    if (!complete || !reading.ok || !quickComplete() || !serviceHoursReady || !Object.values(standards).every((value) => value.trim() && value.length <= 160) ||
        draftTerms.serviceHours.trim().length < 2 || draftTerms.serviceHours.length > 120) {
      setError("Complete the deal and service hours before generating the PDF.");
      return;
    }
    if (reading.paragraph.unreadable.length) {
      const field = reading.paragraph.unreadable[0];
      setActiveParty(null);
      setActiveBlank(field);
      setEditorText(answerSource[field]?.method === "not_sure" ? "" : answerSource[field]?.raw ?? "");
      setStage("details");
      setError("One answer needs clearer wording. Edit the marked blank before continuing.");
      return;
    }
    const milestoneCount = milestonesPerYear === "" ? null : Number(milestonesPerYear);
    if (reading.paragraph.slots.fee_unit.value === "milestone" &&
        (milestoneCount === null || !Number.isInteger(milestoneCount) || milestoneCount < 1 || milestoneCount > 52)) {
      setError("Enter an expected milestone count from 1 to 52 per year so the risk values can be calculated.");
      return;
    }
    const selected = new Set([...quickPlan.quick, ...quickPlan.inline].map((row) => row.id));
    const chosen = Object.fromEntries(Object.entries(quickAnswers).filter(([id]) => selected.has(id as QuickTapId))) as SlaIntakeSubmission["quickTaps"];
    const submission: SlaIntakeSubmission = {
      preChat: { ...preChat, role, userName: preChat.userName.trim(), otherName: preChat.otherName.trim() },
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
        serviceHours: draftTerms.serviceHours.trim(),
      },
      milestonesPerYear: milestoneCount,
      confirmedScope: true,
      acceptedStandards: true,
    };
    setPending(true);
    setError("");
    try {
      const next = await onSubmit(submission);
      const validRisk = (risk: SlaIntakeResult["freeThree"][number]) => Boolean(risk &&
        typeof risk.id === "string" && typeof risk.title === "string" && typeof risk.text === "string" &&
        (risk.level === "High" || risk.level === "Medium" || risk.level === "Low"));
      const draftSectionsValid = Array.isArray(next?.draftSections) && next.draftSections.length > 0 &&
        next.draftSections.every((section) => section && typeof section.h === "string" && typeof section.p === "string");
      const hasDraftPdf = typeof next?.draftPdfBase64 === "string" && next.draftPdfBase64.length > 0;
      if (!next || !Array.isArray(next.freeThree) || next.freeThree.some((risk) => !validRisk(risk)) ||
        (next.otherRisks !== undefined && (!Array.isArray(next.otherRisks) || next.otherRisks.some((risk) => !validRisk(risk)))) ||
        (hasDraftPdf && !draftSectionsValid) || (next.draftSections !== undefined && !draftSectionsValid)) {
        throw new Error("invalid_result");
      }
      setResult(next);
      setStage("result");
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setError(intakeErrorText(code));
    } finally {
      setPending(false);
    }
  }

  function editUnreadable(field: SlaBlankId) {
    setStage("details");
    setActiveParty(null);
    setActiveBlank(field);
    setEditorText(answers[field]?.method === "not_sure" ? "" : answers[field]?.raw ?? "");
    setEditorChanged(false);
    setError(unreadableMessage(field, answers[field]?.raw ?? ""));
  }

  function changeStandard(key: StandardKey, value: string) {
    setStandards((current) => ({ ...current, [key]: value }));
    setEditedStandards((current) => current.includes(key) ? current : [...current, key]);

  }

  function changeHoursRange(field: HoursRangeField, value: string) {
    const range = { ...serviceHourRange, [field]: value };
    setServiceHourRange(range);
    setDraftTerms({ serviceHours: composeSlaHoursRange(range) });
    setError("");
  }

  function goBack() {
    if (stage === "details" || stage === "result") return;
    const previous = previousSlaIntakeStep(stage);
    if (previous) {
      setError("");
      setStage(previous);
    }
  }

  const partyBlankButton = (field: PartyField, label: string, placeholder: string, beforePunctuation = false) => {
    const value = preChat[field].trim();
    return <button type="button" className={`${styles.blank}${beforePunctuation ? ` ${styles.blankBeforePunctuation}` : ""}`} data-filled={Boolean(value)} data-active={activeParty === field}
      aria-label={`${label}${value ? `: ${value}` : ""}`} disabled={!roleChosen} onClick={() => selectParty(field)}>
      {value || placeholder}
    </button>;
  };

  const blankButton = (id: SlaBlankId, beforePunctuation = false) => (
    <button key={id} type="button" className={`${styles.blank}${beforePunctuation ? ` ${styles.blankBeforePunctuation}` : ""}`} data-testid="sla-answer-blank" data-filled={Boolean(answers[id])}
      data-open={answers[id]?.method === "not_sure"} data-active={activeBlank === id}
      aria-label={`${blankQuestion(id, preChat.role)}${answers[id] ? ` Current answer: ${readableValue(id, answers[id])}` : ""}`}
      disabled={!roleChosen} onClick={() => selectBlank(id)}>
      {answers[id] ? readableValue(id, answers[id]) : BLANK_LABELS[id]}
    </button>
  );

  const punctuationJoin = (blank: ReactNode, mark: "," | ".") => (
    <span className={styles.punctuationJoin} data-testid="sla-punctuation-join">
      {blank}<span className={styles.paragraphWords}>{mark}</span>
    </span>
  );

  const selectedRows = quickPlan ? [...quickPlan.quick, ...quickPlan.inline] : [];
  const answeredCount = Number(preChat.userName.trim().length > 0) + Number(preChat.otherName.trim().length > 0) +
    (["user_city", "exclusions", "onsite", "fee_amount", "payment_days", "initial_term_months", "termination_notice_days"] as const)
      .filter((id) => Boolean(answers[id])).length;
  const currentStepIndex = stage === "result" ? SLA_INTAKE_STEPS.length : SLA_INTAKE_STEPS.findIndex((step) => step.id === stage);
  const currentStep = stage === "result" ? null : SLA_INTAKE_STEPS[currentStepIndex];
  const stageTitle = currentStep?.heading ?? (result?.reviewRequired ? "Advisor review needed" : "Your draft");
  const activeDraftError = activeBlank && editorText.trim() ? blankError(activeBlank, editorText.trim()) : null;
  const activeBlankHasTextInput = activeBlank !== null && ["user_city", "service_description", "exclusions", "fee_amount"].includes(activeBlank);
  const partiesReady = preChat.userName.trim().length >= 2 && preChat.otherName.trim().length >= 2;
  const selectedCustomerType = CUSTOMER_TYPES.find((item) => item.value === customerType)?.label ?? "the selected customer type";
  const unreadableFields = parsed.ok ? parsed.paragraph.unreadable : [];
  const hasOpenTerms = Boolean(parsed.ok && parsed.paragraph.openTerms.length > 0);
  const serviceHoursReady = Boolean(composeSlaHoursRange(serviceHourRange));
  const moneyReady = standards.courtCity.trim().length >= 2 && standards.courtCity.trim().length <= 160 &&
    Boolean(standards.billing.trim() && standards.support.trim());
  const paragraphReady = partiesReady && SLA_BLANK_IDS.every((id) => Boolean(answers[id]));
  const canContinueDetails = Boolean(roleChosen && paragraphReady && parsed.ok);
  const canContinueMatch = Boolean(category && scope && customerType !== "" && quickComplete());
  const canCreateDraft = serviceHoursReady && unreadableFields.length === 0 && !hasOpenTerms;
  const progressDetail = stage === "details" ? `${answeredCount} of 9 details filled`
      : stage === "match" ? "Six quick taps"
      : stage === "money" ? "Your deal & the money side"
        : "Pick days and hours";
  const detailsHint = !roleChosen ? "Choose the side you’re on above."
    : !partiesReady ? "Start with the two names — yours and theirs."
      : !paragraphReady ? "Fill the remaining deal details above."
        : "Your deal details are ready.";
  const detailsAction = pending ? "Continuing…" : "Continue";
  const matchHint = !category ? "Choose a work category."
    : customerType === "" ? "Choose a customer type."
      : quickComplete() ? "Your relevant checks are complete." : "Answer the relevant checks below.";
  const matchAction = pending ? "Continuing…" : "Continue";
  const moneyHint = !standards.courtCity.trim() ? "Add the court city to continue."
    : moneyReady ? "Money side done — next, pick your days and hours." : "Choose the agreed billing and support terms.";
  const hoursHint = !serviceHoursReady ? "Choose the days and hours when the service is available."
    : unreadableFields.length > 0 ? `Edit ${LABELS[unreadableFields[0]]} before generating.`
      : hasOpenTerms ? "Resolve the open terms in deal details."
        : "Everything’s set — create your draft.";
  const resultModel = slaDraftPreviewModel(result?.draftSections ?? []);
  const displayedRisks = [...(result?.freeThree ?? []), ...(result?.otherRisks ?? [])];

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div><span className={styles.eyebrow}>Service level agreement</span><h2 id="sla-intake-title" ref={headingRef} tabIndex={-1}>{stageTitle}</h2></div>
        <button type="button" className={styles.close} aria-label="Close SLA intake" onClick={onCloseAttempt}><Icon name="close" /></button>
      </header>
      {stage !== "result" && <div className={styles.progressText}>
        <ol className={styles.stepper} aria-label="SLA intake steps">
          {SLA_INTAKE_STEPS.map((step, index) => <li key={step.id} aria-current={step.id === stage ? "step" : undefined} data-done={currentStepIndex > index}>
            <span className={styles.stepDot} aria-hidden="true">{currentStepIndex > index ? "✓" : String(index + 1)}</span>
            <span className={styles.stepLabel}>{step.label}</span>
          </li>)}
        </ol>
        <p className={styles.progressMeta} aria-live="polite">{progressDetail}</p>
      </div>}
      <div ref={contentRef} data-testid="sla-stage-content" className={`${styles.content} ${stage === "details" ? styles.paragraphContent : ""}`} aria-busy={pending} inert={pending || undefined}>
        {stage === "details" && <section className={styles.paragraphStage}>
          <div className={styles.paragraphScroll}>
            <RoleSwitch role={preChat.role} disabled={pending} legend="Choose the side you’re on" onChange={changeRole} />
            <fieldset className={styles.paragraphFields} data-testid="sla-deal-fields" data-locked={!roleChosen}
              disabled={!roleChosen} aria-label="Deal details">
              <p className={styles.paragraph} data-testid="sla-deal-paragraph">
                <span className={styles.paragraphWords}>My business is</span>{" "}{punctuationJoin(partyBlankButton("userName", "Your business name", "your business name", true), ",")}{" "}<span className={styles.paragraphWords}>based in</span>{" "}{punctuationJoin(blankButton("user_city", true), ".")}{" "}
                {preChat.role !== "customer"
                  ? <><span className={styles.paragraphWords}>The work we do for</span>{" "}{partyBlankButton("otherName", "The other side’s name", "their business name")}{" "}<span className={styles.paragraphWords}>is</span>{" "}{punctuationJoin(blankButton("service_description", true), ".")}{" "}</>
                  : <><span className={styles.paragraphWords}>The work</span>{" "}{partyBlankButton("otherName", "The other side’s name", "their business name")}{" "}<span className={styles.paragraphWords}>does for us is</span>{" "}{punctuationJoin(blankButton("service_description", true), ".")}{" "}</>}
                <span className={styles.paragraphWords}>Not included:</span>{" "}{punctuationJoin(blankButton("exclusions", true), ".")}{" "}
                <span className={styles.paragraphWords}>The work happens</span>{" "}{punctuationJoin(blankButton("onsite", true), ".")}{" "}
                <span className={styles.paragraphWords}>{preChat.role === "customer" ? "We pay them Rs" : "They pay us Rs"}</span>{" "}{blankButton("fee_amount")}
                {" "}<span className={styles.paragraphWords}>per</span>{" "}{punctuationJoin(blankButton("fee_unit", true), ",")}{" "}<span className={styles.paragraphWords}>due in</span>{" "}{punctuationJoin(blankButton("payment_days", true), ".")}{" "}
                <span className={styles.paragraphWords}>The deal runs for</span>{" "}{punctuationJoin(blankButton("initial_term_months", true), ",")}{" "}
                <span className={styles.paragraphWords}>and either side can end it with</span>{" "}{punctuationJoin(blankButton("termination_notice_days", true), ".")}
              </p>
            </fieldset>
            <div className={styles.answerDock} data-testid="sla-answer-options">
              {!roleChosen ? <div className={styles.dockDone} role="status">Choose whether you provide or receive the service above to unlock these details.</div> : activeParty ? <>
                <label htmlFor="sla-party-answer" className={styles.answerLabel}>
                  {activeParty === "userName" ? "What is your business called?" : "Who is the other party?"}
                </label>
                <p className={styles.answerHint}>Type your own answer, or tap an option.</p>
                <input id="sla-party-answer" ref={activeParty === "userName" ? partyNameRef : otherNameRef} className={styles.answerInput}
                  aria-label={activeParty === "userName" ? "Your business name" : "The other side’s name"} autoComplete="organization"
                  placeholder={activeParty === "userName" ? "e.g. Acme Services" : "e.g. Rohan Traders"} maxLength={160}
                  value={preChat[activeParty]} onChange={(event) => {
                    const value = event.target.value;
                    setPreChat((current) => ({ ...current, [activeParty]: value }));
                    setEditorText(value);
                    setError("");
                  }}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); advanceParty(); } }} />
                <div className={styles.answerActions}>
                  <button type="button" className={styles.answerNext} onClick={advanceParty}>Continue <span aria-hidden="true">→</span></button>
                </div>
              </> : activeBlank ? <>
                {activeBlankHasTextInput
                  ? <label htmlFor="sla-blank-answer" className={styles.answerLabel}>{blankQuestion(activeBlank, preChat.role)}</label>
                  : <p className={styles.answerLabel}>{blankQuestion(activeBlank, preChat.role)}</p>}
                <p className={styles.answerHint} id={activeBlank === "user_city" ? "sla-city-answer-hint" : undefined}>{blankHint(activeBlank)}</p>
                {["user_city", "service_description", "exclusions", "fee_amount"].includes(activeBlank) && <input id="sla-blank-answer" ref={editorRef} className={styles.answerInput} data-testid="sla-answer-input"
                  type={activeBlank === "user_city" ? "search" : "text"} aria-label={blankQuestion(activeBlank, preChat.role)}
                  aria-describedby={activeBlank === "user_city" ? "sla-city-answer-hint" : undefined}
                  placeholder={activeBlank === "user_city" ? "Start typing a city…" : activeBlank === "service_description" ? "Describe the work…" : activeBlank === "exclusions" ? "e.g. Hardware supply, travel…" : "75000"}
                  autoComplete="off" inputMode={activeBlank === "fee_amount" ? "decimal" : "text"}
                  maxLength={activeBlank === "service_description" ? 600 : 160} value={editorText}
                  onChange={(event) => { setEditorText(event.target.value); setEditorChanged(true); setError(""); }}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commitBlank(activeBlank, editorText, "typed"); } }} />}
                {activeBlank === "user_city" ? <CitySuggestions
                  open={stage === "details" && roleChosen}
                  query={editorText}
                  onSelect={(row) => commitBlank("user_city", cityAnswer(row), "chip")}
                  onUseTyped={() => commitBlank("user_city", editorText, "typed")}
                /> : null}
                {activeBlank === "payment_days" && <div className={styles.paymentStepper}>
                  <div className={styles.dayControl}>
                    <button type="button" aria-label="Fewer days" onClick={() => setPaymentDaysValue((value) => Math.max(1, value - 1))}>−</button>
                    <div className={styles.dayValue}><span>{paymentDaysValue}</span><small>days to pay</small></div>
                    <button type="button" aria-label="More days" onClick={() => setPaymentDaysValue((value) => Math.min(120, value + 1))}>+</button>
                  </div>
                  <div className={styles.chips} aria-label="Common payment periods">
                    {[7, 15, 30, 45].map((days) => <button key={days} type="button" aria-pressed={paymentDaysValue === days} onClick={() => setPaymentDaysValue(days)}>{days} days</button>)}
                  </div>
                </div>}
                {blankChips(activeBlank, preChat.role).length > 0 && activeBlank !== "fee_amount" && <div className={styles.chips} aria-label="Suggested answers">
                  {blankChips(activeBlank, preChat.role).map((chip) => <button key={chip.value} type="button" onMouseDown={(event) => event.preventDefault()}
                    onClick={() => commitBlank(activeBlank, chip.value, activeBlank === "exclusions" && chip.value === "Not sure" ? "not_sure" : "chip")}>{chip.label}</button>)}
                </div>}
                {activeBlank === "fee_amount" && <>
                  <div className={styles.chips} aria-label="Suggested fee amounts">
                    {["25000", "50000", "75000", "100000", "150000"].map((amount) => <button key={amount} type="button" aria-pressed={editorText === amount}
                      onClick={() => { setEditorText(amount); setEditorChanged(true); editorRef.current?.focus({ preventScroll: true }); }}>Rs {Number(amount).toLocaleString("en-IN")}</button>)}
                  </div>
                  <p className={styles.answerHint}>Charged per</p>
                  <div className={styles.chips} aria-label="Fee period">
                    {blankChips("fee_unit", preChat.role).map((period) => <button key={period.value} type="button" aria-pressed={answers.fee_unit?.raw === period.value}
                      onClick={() => setAnswers((current) => ({ ...current, fee_unit: { raw: period.value, method: "chip" } }))}>{period.label}</button>)}
                  </div>
                </>}
                {(activeBlank === "payment_days" || ["user_city", "service_description", "exclusions", "fee_amount"].includes(activeBlank)) && <div className={styles.answerActions}>
                  <button type="button" className={styles.answerNext} disabled={activeBlank === "payment_days" ? false : !editorText.trim()}
                    onClick={() => activeBlank === "payment_days" ? commitBlank("payment_days", `${paymentDaysValue} days`, "chip") : commitBlank(activeBlank, editorText, "typed")}>
                    {activeBlank === "payment_days" ? "Done" : "Continue"} <span aria-hidden="true">→</span>
                  </button>
                </div>}
              </> : <div ref={dockStatusRef} tabIndex={-1} className={styles.dockDone}>All nine details are filled. Select any answer above to change it.</div>}
            </div>
            <p className={styles.paragraphTip}>Answer one question at a time in the card — the paragraph fills in as you go. Tap any <strong>underlined word</strong> to change it.</p>
          </div>
        </section>}

        {stage === "match" && <section className={`${styles.stage} ${styles.matchStage}`}>
          <div className={styles.checkHeading}><h3>A few quick questions</h3><p>Just tap your answers — nothing technical.</p></div>
          {!parsed.ok && <p className={styles.fieldNote}>Complete all nine details above to unlock the category and eligibility checks.</p>}
          <div className={styles.probes}>
            <fieldset className={styles.probe} data-testid="sla-question-card" aria-label="Work category" disabled={!parsed.ok}>
              <legend>What kind of work is this?</legend>
              <div className={styles.chips}>
                {CATEGORY_OPTIONS.map((item, index) => <button key={item.value} type="button" ref={index === 0 ? categoryRef : undefined}
                  aria-pressed={category === item.value} onClick={() => chooseCategory(item.value)}>{item.label}</button>)}
              </div>
            </fieldset>
            <fieldset className={styles.probe} data-testid="sla-question-card" aria-label="Customer type" disabled={!parsed.ok}>
              <legend>Who is the customer?</legend>
              <div className={styles.chips}>
            {CUSTOMER_TYPES.map((item, index) => <button key={item.value} type="button" ref={index === 0 ? customerTypeRef : undefined}
                  aria-pressed={customerType === item.value} onClick={() => chooseCustomerType(item.value)}>{item.label}</button>)}
              </div>
            </fieldset>
          </div>
          {parsed.ok && customerType === "" && <p className={styles.fieldNote}>Choose “None of these” if no listed type applies.</p>}
          {category && customerType !== "" && <>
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

        {stage === "money" && parsed.ok && <section className={styles.stage}>
          <p className={styles.stageIntro}>Here is your deal in one place. Check it and set the money side — then choose the service hours.</p>
          <div className={styles.summarySection}>
            <h3 className={styles.sectionTitle}>Your deal</h3>
            <div className={styles.summaryGrid}>
              <div><span>Parties</span><strong>{preChat.role === "provider" ? preChat.userName + " → " + preChat.otherName : preChat.otherName + " → " + preChat.userName}</strong></div>
              <div><span>Work category</span><strong>{CATEGORY_OPTIONS.find((item) => item.value === category)?.label}</strong></div>
              <div><span>Customer type</span><strong>{selectedCustomerType}</strong></div>
              <div><span>Scope</span><strong>{scopeLines.map((line) => line.src).join(" · ")}</strong></div>
              <div><span>Fee</span><strong>{readableValue("fee_amount", answers.fee_amount!)} per {readableValue("fee_unit", answers.fee_unit!)}</strong></div>
              <div><span>Payment due</span><strong>{readableValue("payment_days", answers.payment_days!)}</strong></div>
              <div><span>Term</span><strong>{readableValue("initial_term_months", answers.initial_term_months!)} · {readableValue("termination_notice_days", answers.termination_notice_days!)} notice</strong></div>
              <div><span>Location</span><strong>{readableValue("user_city", answers.user_city!)} · {readableValue("onsite", answers.onsite!)}</strong></div>
              <div><span>Exclusions</span><strong>{readableValue("exclusions", answers.exclusions!)}</strong></div>
            </div>
          </div>
          <div className={styles.moneyBlock}>
            <h3 className={styles.sectionTitle}>Money &amp; contact</h3>
            <div className={styles.cardSection} data-testid="sla-money-card">
            <p className={styles.helper}>Editable terms are marked as proposed in the draft.</p>
            <div className={styles.standardFields}>
              <fieldset className={styles.choiceField}>
                <legend>When do you send the bill?</legend>
                <div className={styles.chips}>
                  {SLA_BILLING_OPTIONS.map((option) => <button key={option} type="button" aria-pressed={standards.billing === option} onClick={() => changeStandard("billing", option)}>{option}</button>)}
                </div>
              </fieldset>
              <label className={styles.cityField}>If there’s a dispute, which city’s courts decide?
                <input ref={courtCityRef} aria-label="Court city" placeholder="City name" value={standards.courtCity} maxLength={160} onChange={(event) => changeStandard("courtCity", event.target.value)} />
              </label>
              <fieldset className={styles.choiceField}>
                <legend>How can they reach you for help?</legend>
                <div className={styles.chips}>
                  {SLA_SUPPORT_OPTIONS.map((option) => <button key={option} type="button" aria-pressed={standards.support === option} onClick={() => changeStandard("support", option)}>{option}</button>)}
                </div>
              </fieldset>
            </div>
            </div>
          </div>
          {parsed.paragraph.slots.fee_unit.value === "milestone" && <div className={styles.cardSection} data-testid="sla-money-card">
            <h4>Milestone count</h4>
            <p className={styles.helper}>Used to calculate the annual fee and risk estimates.</p>
            <label className={styles.wideField}>Expected milestones per year
              <input type="number" min={1} max={52} step={1} value={milestonesPerYear} onChange={(event) => { setMilestonesPerYear(event.target.value);  }} />
            </label>
          </div>}
          {unreadableFields.length > 0 && <div className={styles.unresolvedNote} role="alert"><strong>{unreadableMessage(unreadableFields[0], answers[unreadableFields[0]]?.raw ?? "")}</strong><button type="button" className={styles.noteAction} onClick={() => editUnreadable(unreadableFields[0])}>Edit {LABELS[unreadableFields[0]]}</button></div>}
          {unreadableFields.length === 0 && hasOpenTerms && <div className={styles.unresolvedNote} role="alert"><strong>Resolve open terms before creating a draft.</strong><span>Return to deal details and replace each “Not sure” answer.</span></div>}
        </section>}

        {stage === "hours" && <section className={`${styles.stage} ${styles.hoursStage}`}>
          <div className={styles.checkHeading}><h3>Days &amp; hours</h3><p>Choose when the service is available.</p></div>
          <HoursScheduleCard title="When does the service run?" value={serviceHourRange}
            summary={draftTerms.serviceHours} onChange={changeHoursRange} />
        </section>}

        {stage === "result" && result && <section className={`${styles.stage} ${styles.resultStage}`}>
          <div className={styles.resultBar}>
            <div><h3>{result.reviewRequired ? "Advisor review needed" : result.draftPdfBase64 ? "Your draft" : result.freeThree.length === 3 ? "Your three biggest risks" : "Risk review"}</h3>
            {result.reviewRequired
              ? <p>This customer type needs advisor review before a draft can be prepared. No PDF was created, and your answers have not been saved or sent.</p>
              : result.draftPdfBase64 && <p>Preliminary and not reviewed by a lawyer. This local preview is not saved to Done. Shown page by page as it will print.</p>}</div>
            {result.draftPdfBase64 && pdfUrl && <a className={styles.resultDownload} href={pdfUrl} download="sla-draft.pdf">Download PDF</a>}
          </div>
          {result.reviewRequired && <div className={styles.unresolvedNote}>
            <button type="button" className={styles.noteAction} onClick={() => { setResult(null); setCustomerType(""); setStage("match"); }}>
              Change customer type
            </button>
          </div>}
          {pdfPreviewError && <p className={styles.pdfError} role="alert">{pdfPreviewError} The page preview is still available below.</p>}
          {!result.reviewRequired && <div className={styles.resultGrid}>
              {result.draftPdfBase64 && result.draftSections && <DocumentPreview model={resultModel} plain={false} />}
              <RiskNotes model={resultModel} plain={false} risks={displayedRisks}
                heading="Things to check before you sign"
                description="Based on your answers. Tap one to read it in plain words." />
            </div>}
        </section>}
      </div>
      <footer className={styles.footer} data-stage={stage}>
        {stage === "details" && <div className={styles.footerActions}>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{detailsHint}</span>}</div>
          <button ref={continueRef} type="button" className={styles.primary} disabled={pending || !canContinueDetails}
            onClick={advanceDetails}>{detailsAction}</button>
        </div>}
        {stage === "match" && <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} disabled={pending} onClick={goBack}>Back</button>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{matchHint}</span>}</div>
          <button type="button" className={styles.primary} disabled={pending || !canContinueMatch}
            onClick={advanceMatch}>{matchAction}</button>
        </div>}
        {stage === "money" && <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} disabled={pending} onClick={goBack}>Back</button>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{moneyHint}</span>}</div>
          <button type="button" className={styles.primary} disabled={pending || !moneyReady} onClick={advanceMoney}>{pending ? "Continuing…" : "Continue"}</button>
        </div>}
        {stage === "hours" && <div className={styles.footerActions}>
          <button type="button" className={styles.secondary} disabled={pending} onClick={goBack}>Back</button>
          <div>{error ? <p className={styles.error} role="alert">{error}</p> : <span className={styles.footerHint}>{hoursHint}</span>}</div>
          <button type="button" className={styles.primary} disabled={pending || !canCreateDraft} onClick={advanceHours}>{pending ? "Creating your draft…" : "Create my draft"}</button>
        </div>}
        {stage === "result" && <div className={styles.footerActions}>
          <button type="button" className={styles.primary} onClick={onClose}>Done</button></div>}
      </footer>
      {pending && <span className={styles.pending} role="status">Generating the PDF and checking the risk rules…</span>}
    </div>
  );
}

function QuickTap({ row, answer, onChoose }: { row: QuickTapRow; answer: QuickAnswer | undefined; onChoose: (value: string | boolean) => void }) {
  const selected = Array.isArray(answer) ? answer : null;
  return <fieldset className={styles.probe} data-testid="sla-question-card"><legend>{row.question}</legend>
    {row.helper && <p>{row.helper}</p>}
    <div className={styles.chips}>{row.options.map((option) => {
      const pressed = selected ? selected.includes(option.value as D1Choice) : answer === option.value;
      return <button key={String(option.value)} type="button" aria-pressed={pressed} onClick={() => onChoose(option.value)}>{option.label}</button>;
    })}</div>
  </fieldset>;
}

function HoursScheduleCard({
  title,
  value,
  summary,
  onChange,
}: {
  title: string;
  value: SlaHoursRange;
  summary: string;
  onChange: (field: HoursRangeField, value: string) => void;
}) {
  return <fieldset className={styles.scheduleCard} data-testid="sla-service-hours-card">
    <legend>{title}</legend>
    <p className={styles.pickLabel}>Days — from → to</p>
    <div className={styles.pickGrid}>
      <label className={styles.pickField}>From day
        <select aria-label="Service hours: from day" required value={value.dayFrom} onChange={(event) => onChange("dayFrom", event.target.value)}>
          <option value="" disabled>Pick a day</option>
          {SLA_WEEKDAYS.map((day) => <option key={day} value={day}>{day}</option>)}
        </select>
      </label>
      <span className={styles.pickArrow} aria-hidden="true">→</span>
      <label className={styles.pickField}>To day
        <select aria-label="Service hours: to day" required value={value.dayTo} onChange={(event) => onChange("dayTo", event.target.value)}>
          <option value="" disabled>Pick a day</option>
          {SLA_WEEKDAYS.map((day) => <option key={day} value={day}>{day}</option>)}
        </select>
      </label>
    </div>
    <p className={styles.pickLabel}>Time — from → to</p>
    <div className={styles.pickGrid}>
      <label className={styles.pickField}>From time
        <select aria-label="Service hours: from time" required value={value.timeFrom} onChange={(event) => onChange("timeFrom", event.target.value)}>
          <option value="" disabled>Pick hour</option>
          {SLA_HOUR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <span className={styles.pickArrow} aria-hidden="true">→</span>
      <label className={styles.pickField}>To time
        <select aria-label="Service hours: to time" required value={value.timeTo} onChange={(event) => onChange("timeTo", event.target.value)}>
          <option value="" disabled>Pick hour</option>
          {SLA_HOUR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </div>
    {summary && <p className={styles.pickSummary} aria-live="polite">Service runs: {summary}</p>}
  </fieldset>;
}

function RoleSwitch({ role, disabled, legend, onChange }: {
  role: SlaRole | null;
  disabled: boolean;
  legend: string;
  onChange: (role: SlaRole) => void;
}) {
  return <fieldset className={styles.roleField}>
    <legend>{legend}</legend>
    <div className={styles.roleOptions}>
      {SLA_ROLE_OPTIONS.map((option) => <button key={option.value} type="button" className={styles.roleOption}
        aria-pressed={role === option.value} disabled={disabled} onClick={() => onChange(option.value)}>
        {option.label}
      </button>)}
    </div>
  </fieldset>;
}
