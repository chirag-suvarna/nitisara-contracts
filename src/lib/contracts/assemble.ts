import { catalogTemplates, customTemplate, templateById } from "./catalog";
import type { GenerateInput } from "./input";
import type { ContractTemplate, DocumentModel } from "./types";

export function documentFromInput(
  input: GenerateInput,
  templates: readonly ContractTemplate[] = catalogTemplates(),
): DocumentModel {
  const uploaded = input.uploaded;
  const tpl: ContractTemplate = uploaded
    ? uploadedTemplate(uploaded, input.templateId || "uploaded", templates)
    : templateById(input.templateId, templates);
  return {
    tpl,
    title: input.title.trim() || uploaded?.name || tpl.name,
    pa: input.pa,
    pb: input.pb,
    date: input.date,
    term: input.term,
    amount: input.amount,
    city: input.city,
    extra: input.extra,
    notes: input.notes,
    custom: input.custom,
    opts: input.opts,
    ...(input.reviewed && input.reviewed.length ? { reviewedParsed: input.reviewed } : {}),
  };
}

export function uploadedTemplate(
  content: NonNullable<GenerateInput["uploaded"]>, id: string,
  templates: readonly ContractTemplate[] = catalogTemplates(),
): ContractTemplate {
  const base = customTemplate();
  const settings = content.settings;
  const category = settings?.cat ? templates.find((item) => item.cat === settings.cat) : null;
  return {
    ...base,
    id,
    name: content.name,
    intro: content.intro,
    clauses: content.clauses,
    fields: content.fields,
    uploaded: true,
    desc: "Uploaded template",
    cat: settings?.cat || base.cat,
    bg: category?.bg ?? base.bg,
    color: category?.color ?? base.color,
    pa: settings?.pa || base.pa,
    pb: settings?.pb || base.pb,
    amt: settings?.amt || base.amt,
    extra: settings?.extra || base.extra,
  };
}
