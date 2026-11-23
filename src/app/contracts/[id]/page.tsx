import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { absolutePublicUrl, categoryPath, templatePath } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { Breadcrumbs, JsonLd, PublicSite } from "@/components/seo/public-site";
import styles from "@/components/seo/public-site.module.css";

type RouteProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { id } = await params;
  const content = await loadPublicProductContent();
  const template = content.catalog.find((item) => item.id === id);
  if (!template) return { title: "Contract template not found" };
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
  const template = content.catalog.find((item) => item.id === id);
  if (!template) notFound();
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
            <Link className={styles.action} href={`/?template=${encodeURIComponent(template.id)}`}>{riskReviewAvailable ? "Fill in deal details" : "Intake awaiting sign-off"} <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/contracts">Browse all templates</Link>
          </div>
          <p className={styles.finePrint}>{riskReviewAvailable
            ? "The guided intake asks about the deal and returns a preliminary risk review. Draft generation and delivery are not active yet."
            : "The production risk intake, drafting, and delivery await legal sign-off."}</p>
          <p className={styles.detailMeta}>
            <span>Guided intake</span>
            <span>Preliminary risk review</span>
          </p>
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

      <section className={styles.textColumns} aria-labelledby="template-purpose-title">
        <div>
          <p className={styles.eyebrow}>About this draft</p>
          <h2 id="template-purpose-title">A starting point for {template.name.toLowerCase()} details.</h2>
        </div>
        <div>
          <p>{template.intro}</p>
          <p>{riskReviewAvailable
            ? "The paragraph intake asks about the deal and calculates a preliminary, rule-based risk review."
            : "The paragraph intake remains unavailable in production until the risk pack is signed off."}</p>
          <div className={styles.notice}>
            This is a starting draft, not legal advice. Check the final wording for your circumstances and have an advocate review it before signing.
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="included-title">
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.eyebrow}>Document wording</p>
            <h2 id="included-title">Sections in this template.</h2>
          </div>
          <p>These sample clauses come from the built-in template. Use the guided intake to describe the deal.</p>
        </div>
        <ol className={styles.clauseList}>
          {template.clauses.map((clause, index) => <li key={`${index}-${clause}`}>{clause}</li>)}
        </ol>
      </section>

      <section className={styles.closing}>
        <div>
          <h2>Ready to describe your deal?</h2>
          <p>{riskReviewAvailable
            ? "The preliminary risk review is available without an account. SLA draft generation, saving, and delivery are not active yet."
            : "Risk review, drafting, saving, and delivery await legal sign-off."}</p>
        </div>
        <Link className={styles.action} href={`/?template=${encodeURIComponent(template.id)}`}>{riskReviewAvailable ? "Fill in deal details" : "Intake awaiting sign-off"} <span aria-hidden="true">↗</span></Link>
      </section>
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: `${template.name} template`,
        description: template.desc,
        url: absolutePublicUrl(path, process.env.NEXT_PUBLIC_SITE_URL),
        isPartOf: { "@type": "CollectionPage", name: "Contract templates", url: absolutePublicUrl("/contracts", process.env.NEXT_PUBLIC_SITE_URL) },
      }} />
    </PublicSite>
  );
}
