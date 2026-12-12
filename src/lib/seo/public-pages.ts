import { CATEGORIES, catalogTemplates } from "../contracts/catalog";
import { siteOrigin } from "../config/env";

export const SEO_CATEGORIES = CATEGORIES.filter((category) => category !== "All" && catalogTemplates().some((item) => item.cat === category));
export type SeoCategory = (typeof SEO_CATEGORIES)[number];

export function seoCategories(templates: readonly { cat: string }[] = catalogTemplates()): string[] {
  return [...new Set(templates.map((template) => template.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export const PUBLIC_FAQ = [
  {
    question: "Can I inspect the service agreement before signing in?",
    answer: "You can read the Service Level Agreement before you sign in. Drafting the deal and its preliminary risk review start only after you log in. Saving, email, and WhatsApp delivery are not active yet.",
  },
  {
    question: "What information does the SLA intake ask for?",
    answer: "It asks who is providing the service, the two business names, and the terms of the work. You fill nine details in one paragraph, answer relevant quick taps, and check the terms before a preliminary risk review is calculated.",
  },
  {
    question: "What if I am not sure about a term?",
    answer: "The intake keeps the term open. Standard values for payment, term, and notice are suggestions that you accept separately; they are never recorded as terms you stated.",
  },
  {
    question: "Where do the risk explanations come from?",
    answer: "The supplied rule pack ranks fixed risk explanations against the facts you confirm. A model does not write or decide the risk text. The result is preliminary because optional follow-up questions are not active yet, and it is not legal advice.",
  },
  {
    question: "Can an advisor review my saved agreement?",
    answer: "Eligible paid accounts can request advisor review from the Done workspace. The original draft stays available alongside a reviewed version when the review is complete.",
  },
] as const;

export function publicFaqForRiskReviewAvailability(available: boolean) {
  if (available) return PUBLIC_FAQ;
  return PUBLIC_FAQ.map((item) => {
    if (item.question === "Can I inspect the service agreement before signing in?") {
      return { ...item, answer: "You can read the Service Level Agreement before you sign in. Drafting and the risk review are not active in production while the supplied rule pack awaits legal sign-off." };
    }
    if (item.question === "What information does the SLA intake ask for?") {
      return { ...item, answer: "The paragraph intake is available for local development review only. Production will not process party names or deal terms until the risk pack receives legal sign-off." };
    }
    if (item.question === "Where do the risk explanations come from?") {
      return { ...item, answer: "The proposed review uses fixed rule-pack text rather than model-written legal statements. The pack is unsigned, so production does not return those explanations until legal sign-off." };
    }
    return item;
  });
}

export function categorySlug(category: string): string {
  return category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function categoryForSlug(slug: string, templates?: readonly { cat: string }[]): string | null {
  return (templates ? seoCategories(templates) : SEO_CATEGORIES).find((category) => categorySlug(category) === slug) ?? null;
}

export type CatalogueRouteLookup<T> =
  | { kind: "unavailable" }
  | { kind: "not-found" }
  | { kind: "found"; value: T };

export function lookupPublicCategory<T extends { cat: string }>(
  content: { ok: boolean; catalog: readonly T[] },
  slug: string,
): CatalogueRouteLookup<string> {
  if (!content.ok) return { kind: "unavailable" };
  const category = categoryForSlug(slug, content.catalog);
  return category ? { kind: "found", value: category } : { kind: "not-found" };
}

export function lookupPublicTemplate<T extends { id: string }>(
  content: { ok: boolean; catalog: readonly T[] },
  id: string,
): CatalogueRouteLookup<T> {
  if (!content.ok) return { kind: "unavailable" };
  const template = content.catalog.find((item) => item.id === id);
  return template ? { kind: "found", value: template } : { kind: "not-found" };
}

export function templatePath(id: string): string {
  return `/contracts/${encodeURIComponent(id)}`;
}

export function categoryPath(category: string): string {
  return `/contracts/category/${encodeURIComponent(categorySlug(category))}`;
}

export function publicPagePaths(templates: readonly { id: string; cat: string }[] = catalogTemplates()): string[] {
  return [
    "/",
    "/contracts",
    "/how-it-works",
    "/pricing",
    "/faq",
    ...seoCategories(templates).map(categoryPath),
    ...templates.map((template) => templatePath(template.id)),
  ];
}

export function publicSitemapPaths(content: {
  ok: boolean;
  catalog: readonly { id: string; cat: string }[];
}): string[] | null {
  return content.ok ? publicPagePaths(content.catalog) : null;
}

export function publicSiteOrigin(configured: string | undefined): string {
  return siteOrigin({ NEXT_PUBLIC_SITE_URL: configured }) ?? "https://nitisara.in";
}

export function absolutePublicUrl(path: string, configured: string | undefined): string {
  const origin = publicSiteOrigin(configured);
  const relativePath = path.replace(/^\/+/, "");
  return new URL(relativePath, `${origin}/`).toString();
}

export function jsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
