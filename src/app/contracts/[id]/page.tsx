import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { absolutePublicUrl, categoryPath, lookupPublicTemplate, templatePath } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { Breadcrumbs, JsonLd, PublicContentUnavailable, PublicSite } from "@/components/seo/public-site";
import styles from "@/components/seo/public-site.module.css";

type RouteProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { id } = await params;
  const content = await loadPublicProductContent();
  const lookup = lookupPublicTemplate(content, id);
  if (lookup.kind === "unavailable") {
    return { title: "Contract catalogue temporarily unavailable", robots: { index: false, follow: false } };
  }
  if (lookup.kind === "not-found") return { title: "Contract template not found" };
  const template = lookup.value;
  const title = `${template.name} template`;
  const description = content.riskReviewAvailable
    ? `${template.desc} Preview the agreement wording and use the guided intake for a preliminary risk review.`
    : `${template.desc} Preview the agreement wording; production risk review and drafting await legal sign-off.`;
  const path = templatePath(template.id);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: absolutePublicUrl(path, process.env.NEXT_PUBLIC_SITE_URL), type: "article" },
  };
}

export default async function ContractTemplatePage({ params }: RouteProps) {
  const { id } = await params;
  const content = await loadPublicProductContent();
  const lookup = lookupPublicTemplate(content, id);
  if (lookup.kind === "unavailable") return <PublicContentUnavailable active="contracts" />;
  if (lookup.kind === "not-found") notFound();
  const template = lookup.value;
  const path = templatePath(template.id);
  const riskReviewAvailable = content.riskReviewAvailable;

  return (
    <PublicSite active="contracts">
      <Breadcrumbs items={[
        { label: "Home", href: "/" },
        { label: "Contracts", href: "/contracts" },
        { label: template.cat, href: categoryPath(template.cat) },
        { label: template.name },
      ]} />
      <section className={styles.detailHero}>
        <div className={styles.heroCopy}>
          <span className={styles.categoryPill}>{template.cat} · about {template.mins} minutes</span>
          <h1 className={styles.title}>{template.name} template.</h1>
          <p className={styles.lede}>{template.desc}</p>
          <div className={styles.detailActions}>
            <Link className={styles.action} href={`/?template=${encodeURIComponent(template.id)}`}>{riskReviewAvailable ? "Open guided intake" : "Intake awaiting sign-off"}</Link>
            <Link className={styles.quietAction} href="/contracts">Browse all templates</Link>
          </div>
        </div>
        <div className={`${styles.paperFrame} ${styles.detailArtwork}`} role="img" aria-label={`Sample document layout for ${template.name}`}>
          <div className={styles.paper}>
            <p className={styles.paperLabel}>{template.cat} · Agreement</p>
            <h2 className={styles.paperTitle}>{template.name}</h2>
            <div className={styles.paperRule} />
            <p className={styles.paperText}>{template.intro}</p>
            <div className={styles.paperLines} aria-hidden="true"><span /><span /><span /><span /><span /><span /></div>
            <div className={styles.signatureLine} aria-hidden="true"><span>{template.pa}</span><span>{template.pb}</span></div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="included-title">
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.eyebrow}>Document wording</p>
            <h2 id="included-title">Sections in this template.</h2>
          </div>
          <p>Sample clauses from the built-in template.</p>
        </div>
        <ol className={styles.clauseList}>
          {template.clauses.map((clause, index) => <li key={`${index}-${clause}`}>{clause}</li>)}
        </ol>
      </section>

      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: `${template.name} template`,
        description: template.desc,
        url: absolutePublicUrl(path, process.env.NEXT_PUBLIC_SITE_URL),
        isPartOf: { "@type": "CollectionPage", name: "Contract templates", url: absolutePublicUrl("/", process.env.NEXT_PUBLIC_SITE_URL) },
      }} />
    </PublicSite>
  );
}
