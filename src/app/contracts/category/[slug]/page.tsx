import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { absolutePublicUrl, categoryPath, lookupPublicCategory, templatePath } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { Breadcrumbs, JsonLd, PublicContentUnavailable, PublicSite, TemplateList } from "@/components/seo/public-site";
import styles from "@/components/seo/public-site.module.css";

type RouteProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  const content = await loadPublicProductContent();
  const lookup = lookupPublicCategory(content, slug);
  if (lookup.kind === "unavailable") {
    return { title: "Contract catalogue temporarily unavailable", robots: { index: false, follow: false } };
  }
  if (lookup.kind === "not-found") return { title: "Contract category not found" };
  const category = lookup.value;
  const templates = content.catalog.filter((template) => template.cat === category);
  const title = `${category} service agreement`;
  const description = `Explore the ${category.toLowerCase()} service level agreement and its core sections before you begin the intake.`;
  return {
    title,
    description,
    alternates: { canonical: categoryPath(category) },
    openGraph: { title, description, url: absolutePublicUrl(categoryPath(category), process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default async function ContractCategoryPage({ params }: RouteProps) {
  const { slug } = await params;
  const content = await loadPublicProductContent();
  const lookup = lookupPublicCategory(content, slug);
  if (lookup.kind === "unavailable") return <PublicContentUnavailable active="contracts" />;
  if (lookup.kind === "not-found") notFound();
  const category = lookup.value;
  const templates = content.catalog.filter((template) => template.cat === category);
  const names = templates.map((template) => template.name).join(", ");
  const canonicalPath = categoryPath(category);

  return (
    <PublicSite active="contracts">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Contracts", href: "/contracts" }, { label: category }]} />
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{category} · service agreement</p>
          <h1 className={styles.title}>A service agreement for the work you do.</h1>
          <p className={styles.lede}>
            {names}. Log in to describe the deal. Saving and delivery stay off.
          </p>
          <div className={styles.actions}>
            {templates[0] ? <Link className={styles.action} href={`/?template=${encodeURIComponent(templates[0].id)}`}>Open guided intake</Link> : null}
            <Link className={styles.quietAction} href="/contracts">All templates</Link>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="category-templates-title">
        <div className={styles.sectionHead}>
          <div>
            <h2 id="category-templates-title">Read the starting draft.</h2>
          </div>
        </div>
        <TemplateList templates={templates} />
      </section>

      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: `${category} service agreement`,
        description: `Explore the ${category.toLowerCase()} service level agreement.`,
        url: absolutePublicUrl(canonicalPath, process.env.NEXT_PUBLIC_SITE_URL),
        mainEntity: {
          "@type": "ItemList",
          itemListElement: templates.map((template, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: template.name,
            url: absolutePublicUrl(templatePath(template.id), process.env.NEXT_PUBLIC_SITE_URL),
          })),
        },
      }} />
    </PublicSite>
  );
}
