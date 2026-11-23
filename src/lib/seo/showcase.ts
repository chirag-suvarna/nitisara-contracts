import type { ContractTemplate, Risk } from "../contracts/types";

const SHOWCASE_IDS = ["service-level-agreement"] as const;

export type PublicShowcaseItem = {
  template: Pick<ContractTemplate, "id" | "name" | "cat" | "desc" | "pages" | "mins" | "intro" | "clauses">;
  risk: Pick<Risk, "level" | "title" | "text"> | null;
};

export function publicShowcaseItems(templates: readonly ContractTemplate[]): PublicShowcaseItem[] {
  const byId = new Map(templates.map((template) => [template.id, template]));

  return SHOWCASE_IDS.flatMap((id) => {
    const template = byId.get(id);
    if (!template) return [];

    return [{
      template,
      risk: null,
    }];
  });
}
