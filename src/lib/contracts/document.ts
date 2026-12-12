import { niceDate } from "./dates.ts";
import { DEFAULT_DOC_OPTIONS, type DocumentModel, type Section } from "./types.ts";

const CLAUSE_TITLES: Readonly<Record<string, string>> = {
  "The Freelancer will": "Delivery & Revisions",
  "Payment is due": "Payment Terms",
  "All intellectual property": "Ownership of Work",
  "Rent is payable": "Rent & Deposit",
  "The Tenant will": "Use of Property",
  "Either party may": "Notice & Exit",
  "Delivery will be": "Delivery & Inspection",
  "The Buyer may": "Inspection & Rejection",
  "Title to the goods": "Title & Payment",
  "Profits and losses": "Profit Sharing",
  "No partner may": "Partner Restrictions",
  "The partnership bank": "Banking & Accounts",
  "The Consultant acts": "Independent Status",
  "Advice will be": "How Advice Is Given",
  "The Borrower will": "Repayment",
  "If an instalment": "Late Payment",
  "The Borrower may": "Prepayment",
  "The subscription renews": "Renewal",
  "The Provider will": "Service Levels",
  "Customer data remains": "Customer Data",
  "The assignment covers": "Scope of Assignment",
  "The Assignor confirms": "Originality",
  "Moral rights are": "Moral Rights",
  "The internship is": "Nature of Internship",
  "The Intern will": "Confidentiality",
  "A certificate of": "Certificate",
  "All earlier wills": "Revocation",
  "The Executor named": "Role of the Executor",
  "This draft must": "Execution & Witnesses",
  "Each party agrees": "Non-Disclosure",
  "Confidential information may": "Permitted Use",
  "This obligation survives": "Survival",
  "The Employee will": "Duties",
  "Either side may": "Notice Period",
  "The Employee will not": "Post-Employment",
  "Both parties agree": "Good Faith",
  "Any change to": "Amendments",
};

function lettersAndSpaces(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || ch === " ") out += ch;
  }
  return out;
}

export function clauseTitle(clause: string): string {
  const words = lettersAndSpaces(clause.split(" ").slice(0, 3).join(" "));
  return CLAUSE_TITLES[words] || "Key Term";
}

export function slugify(value: string): string {
  let out = "";
  let dash = false;
  for (const ch of value.toLowerCase()) {
    const code = ch.charCodeAt(0);
    const ok = (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (ok) {
      out += ch;
      dash = false;
    } else if (!dash && out) {
      out += "-";
      dash = true;
    }
  }
  if (out.endsWith("-")) out = out.slice(0, -1);
  return out;
}

export function fillTplText(text: string, model: DocumentModel): string {
  const values: Record<string, string> = {
    "party a": model.pa || "Party A",
    "party b": model.pb || "Party B",
    date: niceDate(model.date) || "",
    amount: model.amount ? `₹${model.amount}` : "the agreed amount",
    city: model.city || "",
    term: model.term || "12 months",
    subject: model.extra || "",
  };
  return text.replace(/\{\{\s*(party a|party b|date|amount|city|term|subject)\s*\}\}/gi, (_, label: string) => values[label.toLowerCase()] ?? "");
}

export function formatFieldAnswer(type: string, answer: string): string {
  let value = String(answer == null ? "" : answer).trim();
  if (!value) return value;
  if (type === "amount" && value.charAt(0) !== "₹") value = `₹${value}`;
  if (type === "date") {
    const printed = niceDate(value);
    if (printed) value = printed;
  }
  return value;
}

function paragraph(text: string, model: DocumentModel, paraIdx: number): string {
  if (!model.tpl.uploaded) return text;
  const fields = model.tpl.fields?.filter((field) => field.para === paraIdx)
    .sort((a, b) => a.start - b.start) ?? [];
  let out = "";
  let cursor = 0;
  for (const field of fields) {
    const answer = formatFieldAnswer(field.type, model.custom?.[field.id] ?? "");
    if (!answer || field.start < cursor || text.slice(field.start, field.end) !== field.text) continue;
    out += fillTplText(text.slice(cursor, field.start), model) + answer;
    cursor = field.end;
  }
  return out + fillTplText(text.slice(cursor), model);
}

export function docOptions(model: DocumentModel) {
  return model.opts ?? DEFAULT_DOC_OPTIONS;
}

/** Screen preview opening. Reviewed text skips it. The file writer has its own preamble. */
export function previewOpening(model: DocumentModel): string | null {
  if (model.reviewedParsed && model.reviewedParsed.length) return null;
  return `This Agreement is entered into on ${niceDate(model.date) || "__________"} at ${model.city || "__________"}.`;
}

export function sections(model: DocumentModel): Section[] {
  const snapshot = model.reviewedParsed?.length ? model.reviewedParsed : model.savedSections;
  if (snapshot?.length) return snapshot.map((section) => ({ h: section.h, p: section.p }));
  const opts = docOptions(model);
  const out: Section[] = [];
  out.push({ h: "1. The Agreement", p: paragraph(model.tpl.intro, model, 0) });
  let parties =
    `This ${model.title} is made on ${niceDate(model.date) || "the date written below"} between ${model.pa || "[Party A]"} (“Party A”) and ${model.pb || "[Party B]"} (“Party B”), together the “Parties”.`;
  if (model.extra) parties += ` Subject: ${model.extra}.`;
  if (model.amount && model.tpl.id !== "will") {
    parties += ` The agreed value under this Agreement is ₹${model.amount}.`;
  }
  parties += ` The term of this Agreement is ${model.term || "12 months"} from the effective date.`;
  out.push({ h: "2. Parties, Subject & Term", p: parties });
  model.tpl.clauses.forEach((clause, index) => {
    out.push({ h: `${index + 3}. ${clauseTitle(clause)}`, p: paragraph(clause, model, index + 1) });
  });
  let n = model.tpl.clauses.length + 3;
  if (opts.conf) {
    out.push({
      h: `${n}. Confidentiality`,
      p: "Each party will keep confidential all non-public information received from the other party under this Agreement and will not disclose it except as required by law.",
    });
    n += 1;
  }
  if (opts.term) {
    out.push({
      h: `${n}. Termination`,
      p: "Either party may terminate this Agreement early by giving 30 days' written notice to the other party. Amounts due for work already done remain payable.",
    });
    n += 1;
  }
  if (opts.disp) {
    out.push({
      h: `${n}. Governing Law & Disputes`,
      p: `This Agreement is governed by the laws of India. Any dispute will first be discussed in good faith, and if unresolved, decided by the competent courts of ${model.city || "the agreed jurisdiction"}.`,
    });
    n += 1;
  }
  if (model.notes) out.push({ h: `${n}. Additional Terms`, p: model.notes });
  return out;
}

