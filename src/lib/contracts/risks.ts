import { docOptions } from "./document";
import type { DocumentModel, Risk } from "./types";

const TPL_RISKS: Readonly<Record<string, readonly (readonly [Risk["level"], string, string])[]>> = {
  nda: [
    ["Medium", "Two-year survival limit", "Confidentiality duties end two years after the term — information shared near the end gets less protection than you may expect."],
    ["Medium", "Verbal disclosures are hard to prove", "Information shared verbally counts only if it was identified as confidential at the time — keep a written record of what was shared."],
    ["Low", "No return-of-materials duty", "This draft does not require the receiving party to return or destroy confidential material when the agreement ends."],
  ],
  freelance: [
    ["Medium", "Payment depends on invoicing", "Fees are due 15 days after invoice, and late-payment interest is capped at 1% per month, which may not cover long delays."],
    ["Medium", "IP transfers only on full payment", "Until the fee is paid in full, ownership of the deliverables stays with the freelancer — do not publish the work early."],
    ["Low", "Only two revision rounds included", "Extra revisions beyond the two included rounds are not priced in this draft and need a written change note."],
  ],
  employment: [
    ["High", "Post-employment restriction may not hold", "Indian courts rarely enforce non-compete clauses after employment ends, so the six-month restriction may be unenforceable."],
    ["Medium", "Notice terms sit outside this draft", "The notice period is taken from the offer terms — if those are silent, either side could claim a different period."],
    ["Low", "Policies change over time", "The employee agrees to follow company policies as updated — keep signed acknowledgements of major policy changes."],
  ],
  rent: [
    ["High", "Stamp duty & registration", "An unregistered or under-stamped rental agreement may not be accepted as evidence in court — stamp it, and register it for terms over 11 months."],
    ["Medium", "Deposit deductions are not itemised", "The deposit is refundable less “lawful deductions”, which are not listed here — record the property's condition with photos at handover."],
    ["Medium", "Lock-in period is not fixed in numbers", "The exit right depends on a lock-in period that is not stated exactly in this draft — write the number of months before signing."],
  ],
  sale: [
    ["Medium", "7-day inspection window", "Goods not rejected within 7 days of delivery are treated as accepted, even if a defect appears later."],
    ["Medium", "Risk passes on delivery", "Damage after delivery is the buyer's risk — arrange insurance for high-value shipments."],
    ["Low", "Title waits for full payment", "Ownership passes only on full payment, so part-paid goods cannot be resold by the buyer until then."],
  ],
  partnership: [
    ["High", "No dissolution roadmap", "This deed does not spell out valuation and payout when a partner exits or dies — add an exit clause before investing heavily."],
    ["Medium", "Profit share follows capital, not effort", "Shares track capital contributed — partners doing unequal work may find this unfair later."],
    ["Medium", "Joint account threshold is blank", "The amount above which joint signatures are needed is not fixed here — set it in writing."],
  ],
  consultancy: [
    ["Medium", "Independent-contractor status can be challenged", "Tax and labour authorities look at actual control, not labels — if the consultant works like an employee, reclassification risk remains."],
    ["Medium", "Fees run to the last working day", "On early exit, fees are payable up to the last working day — keep timesheets to avoid disputes."],
    ["Low", "Advice is limited to the stated area", "Relying on the advice for other matters falls outside this agreement."],
  ],
  loan: [
    ["High", "No security or collateral", "This is an unsecured loan — if the borrower defaults, recovery depends on a court process, not on any pledged asset."],
    ["Medium", "Late fee may be challenged", "The 2% late fee can be reduced by a court if it is seen as a penalty rather than a genuine estimate of loss."],
    ["Low", "Keep repayment proof", "Cash repayments without receipts are hard to prove — pay by bank transfer and note the loan reference."],
  ],
  saas: [
    ["Medium", "Auto-renewal", "The subscription renews on its own unless cancelled 30 days before the renewal date — diarize it."],
    ["Medium", "99% uptime excludes maintenance", "Scheduled maintenance does not count toward the uptime promise, so actual availability can be lower."],
    ["Low", "Export format is not named", "Data is exportable in a “standard format” that is not specified here — confirm the format before you rely on it."],
  ],
  ip: [
    ["High", "Assignment is permanent", "Once signed and paid, the creator cannot reuse the work — including in a portfolio — unless you add a licence-back."],
    ["Medium", "Originality is a promise, not a search", "The assignor confirms the work is original, but no trademark or registry search is recorded in this draft."],
    ["Low", "Moral rights waiver has limits", "Moral rights can only be waived as far as the law allows, so attribution claims may still arise."],
  ],
  internship: [
    ["Medium", "Stipend & tax are not addressed", "The stipend may be taxable in the intern's hands — this draft does not cover TDS or payslips."],
    ["Low", "Not an employment offer", "Completing the internship does not guarantee a job, and the certificate depends on completing the full term."],
    ["Low", "Confidentiality has no end date", "The intern's confidentiality duty is open-ended in this draft — wider than for most employees."],
  ],
  will: [
    ["High", "Witnesses decide validity", "The will is valid only if signed before two witnesses who also sign — an unwitnessed draft has no legal effect."],
    ["High", "Assets are not itemised here", "This draft does not list properties, accounts or nominees — an unclear asset list is the most common cause of family disputes."],
    ["Medium", "Executor must accept the role", "The named executor can refuse — confirm they agree before executing the will."],
  ],
  custom: [
    ["Medium", "Generic wording", "This custom draft uses general clauses — terms specific to your industry or state may be missing."],
    ["Low", "Amendments need signatures", "Verbal changes do not count; any side understanding must be written and signed to be enforceable."],
  ],
};

export function risksFor(model: DocumentModel): Risk[] {
  const opts = docOptions(model);
  const out: Risk[] = [];
  if (!opts.disp) {
    out.push({
      level: "High",
      title: "No dispute-resolution clause",
      text: "You switched off dispute resolution — if a disagreement arises, the forum and process will themselves be disputed first.",
    });
  }
  if (!opts.term) {
    out.push({
      level: "Medium",
      title: "No termination clause",
      text: "You switched off the termination clause — ending this contract early may need the other party's consent or a court order.",
    });
  }
  if (!opts.conf) {
    out.push({
      level: "Medium",
      title: "No confidentiality clause",
      text: "You switched off confidentiality — anything shared under this contract has no contractual privacy protection.",
    });
  }
  if (!model.city) {
    out.push({
      level: "Medium",
      title: "Jurisdiction left blank",
      text: "No city or jurisdiction was entered, so which courts decide a dispute is unclear.",
    });
  }
  if (!model.amount && model.tpl.id !== "will") {
    out.push({
      level: "Low",
      title: "Value / amount left blank",
      text: "No amount was entered — payment obligations may have to be argued from invoices or custom instead of the contract.",
    });
  }
  if (!model.extra) {
    out.push({
      level: "Low",
      title: "Key detail left blank",
      text: "The key detail field was left empty, so the subject of the contract is described only in general terms.",
    });
  }
  if (model.tpl.fields && model.custom) {
    for (const field of model.tpl.fields) {
      if (field.required && !model.custom[field.id]) {
        const shown = field.text.length > 60 ? `${field.text.slice(0, 60)}…` : field.text;
        out.push({
          level: "Medium",
          title: `Unanswered question: ${field.question || field.text}`,
          text: `This question was marked “must answer” when the template was built, so the highlighted text (“${shown}”) is still in the document unchanged.`,
        });
      }
    }
  }
  const rows = TPL_RISKS[model.tpl.id] ?? TPL_RISKS.custom;
  for (const row of rows) out.push({ level: row[0], title: row[1], text: row[2] });
  out.push({
    level: "Low",
    title: "Get it reviewed for high-value matters",
    text: "This is a template draft, not legal advice — for high-value or regulated matters, have an advocate review it before signing.",
  });
  return out;
}
