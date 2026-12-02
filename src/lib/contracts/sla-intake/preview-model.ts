import { templateById } from "../catalog";
import type { DocumentModel, Section } from "../types";

/** Adapts server-rendered SLA wording to the shared contract preview/export layout. */
export function slaDraftPreviewModel(draftSections: readonly Section[]): DocumentModel {
  const sections = draftSections.map(({ h, p }) => ({ h, p }));
  const template = templateById("service-level-agreement");
  return {
    tpl: template,
    title: "Preliminary Service Level Agreement",
    pa: template.pa,
    pb: template.pb,
    date: "",
    term: "",
    amount: "",
    city: "",
    extra: "",
    notes: "",
    savedSections: sections,
    reviewedParsed: sections,
    showSignatureLines: false,
  };
}
