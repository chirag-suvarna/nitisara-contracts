import { CATALOG, CUSTOM_TEMPLATE } from "./catalog-data";
import type { ContractTemplate } from "./types";

export const CATEGORIES = [
  "All",
  "Business",
  "Employment",
  "Real Estate",
  "Finance",
  "Intellectual Property",
  "Personal",
] as const;

export type CatalogSort = "recommended" | "popular" | "az" | "za" | "quick" | "pages-asc" | "pages-desc" | "newest";

export function asTemplate(value: ContractTemplate | object): ContractTemplate {
  return value as ContractTemplate;
}

export function catalogTemplates(): ContractTemplate[] {
  return CATALOG.map((item) => ({ ...item, clauses: item.clauses.slice() }));
}

export function customTemplate(): ContractTemplate {
  return { ...CUSTOM_TEMPLATE, clauses: CUSTOM_TEMPLATE.clauses.slice() };
}

export function templateById(
  id: string,
  templates: readonly ContractTemplate[] = catalogTemplates(),
  custom: ContractTemplate = customTemplate(),
): ContractTemplate {
  for (const template of templates) {
    if (template.id === id) return template;
  }
  return custom;
}

export function formatUses(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(count);
}

export function filterTemplates(
  templates: readonly ContractTemplate[],
  input: { cat?: string; q?: string; sort?: string },
): ContractTemplate[] {
  let list = templates.slice();
  if (input.cat && input.cat !== "All") list = list.filter((item) => item.cat === input.cat);
  const query = input.q?.trim().toLowerCase();
  if (query) {
    list = list.filter((item) => (!item.uploaded && item.id === query)
      || `${item.name} ${item.cat} ${item.desc}`.toLowerCase().includes(query));
  }
  const sort = input.sort || "popular";
  if (sort === "recommended") return list;
  if (sort === "az") list.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === "za") list.sort((a, b) => b.name.localeCompare(a.name));
  else if (sort === "quick") list.sort((a, b) => a.mins - b.mins);
  else if (sort === "pages-asc") list.sort((a, b) => a.pages - b.pages);
  else if (sort === "pages-desc") list.sort((a, b) => b.pages - a.pages);
  else if (sort === "newest") {
    list.sort((a, b) => {
      if (Boolean(a.uploaded) !== Boolean(b.uploaded)) return a.uploaded ? -1 : 1;
      const difference = (a.added ?? 0) - (b.added ?? 0);
      return a.uploaded ? -difference : difference;
    });
  } else list.sort((a, b) => b.uses - a.uses);
  return list;
}

export function countLine(shown: number, total: number, cat: string, query: string): string {
  const category = cat && cat !== "All" ? ` in ${cat}` : "";
  const term = query.trim();
  const match = term ? ` matching “${term}”` : "";
  return `Showing ${shown} of ${total} templates${category}${match}`;
}

export function tagLabel(tag: string | undefined): "Popular" | "New" | "" {
  if (tag === "pop") return "Popular";
  if (tag === "new") return "New";
  return "";
}
