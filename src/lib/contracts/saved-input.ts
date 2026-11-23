import { documentFromInput } from "./assemble";
import { catalogTemplates } from "./catalog";
import type { GenerateInput, SavedFileVersion } from "./input";
import type { PublicContract } from "./records";
import type { ContractTemplate } from "./types";

/** Rebuild a download body. Unknown templates keep their saved sections. */
export function inputForContract(
  contract: PublicContract,
  uploaded: GenerateInput["uploaded"] = null,
  templates: readonly ContractTemplate[] = catalogTemplates(),
): GenerateInput {
  const known =
    contract.templateId === "custom" || templates.some((item) => item.id === contract.templateId);
  const reviewed =
    contract.reviewed && contract.reviewed.length > 0
      ? contract.reviewed.map((section) => ({ h: section.h, p: section.p }))
      : !known && !uploaded
        ? contract.sections.map((section) => ({ h: section.h, p: section.p }))
        : null;
  return {
    templateId: contract.templateId,
    title: contract.title,
    pa: contract.pa,
    pb: contract.pb,
    date: contract.date,
    term: contract.term,
    amount: contract.amount,
    city: contract.city,
    extra: contract.extra,
    notes: contract.notes,
    custom: { ...contract.custom },
    opts: { conf: contract.opts.conf, term: contract.opts.term, disp: contract.opts.disp },
    reviewed,
    uploaded,
  };
}

export function documentForSavedContract(
  contract: PublicContract,
  version: SavedFileVersion,
  templates: readonly ContractTemplate[] = catalogTemplates(),
) {
  const reviewed = version === "reviewed" ? contract.reviewed : null;
  if (version === "reviewed" && !reviewed?.length) return null;
  const model = documentFromInput({ ...inputForContract(contract, null, templates), reviewed }, templates);
  return { ...model, title: reviewed && contract.review.publishedTitle || model.title, savedSections: contract.sections };
}
