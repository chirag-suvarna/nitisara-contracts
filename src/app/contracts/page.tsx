import type { Metadata } from "next";
import Link from "next/link";

import { categoryPath, seoCategories, absolutePublicUrl } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";
import { publicShowcaseItems } from "@/lib/seo/showcase";

import { JsonLd, PublicSite, TemplateList } from "@/components/seo/public-site";
import { ProductShowcase } from "@/components/seo/product-showcase";
import styles from "@/components/seo/public-site.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { riskReviewAvailable } = await loadPublicProductContent();
  const title = "Service Level Agreement";
  const description = riskReviewAvailable
    ? "Explore the service level agreement and use a guided intake to review preliminary, rule-based risks in your deal."
    : "Explore the service level agreement. Production risk review and drafting await legal sign-off on the supplied rule pack.";
  return {
    title,
    description,
    alternates: { canonical: "/contracts" },
    openGraph: { title, description, url: absolutePublicUrl("/contracts", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default async function ContractsPage() {
  const content = await loadPublicProductContent();
  const templates = content.catalog;
  const showcaseItems = publicShowcaseItems(templates);
  const riskReviewAvailable = content.riskReviewAvailable;
  const categories = seoCategories(templates);
  const counts = new Map(categories.map((category) => [category, templates.filter((template) => template.cat === category).length]));

  return (
    <PublicSite active="contracts">
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>{riskReviewAvailable ? "Service agreement · guided risk review" : "Service agreement · preview"}</p>
          <h1 className={styles.title}>Make the terms of the work clear.</h1>
          <p className={styles.lede}>
            {riskReviewAvailable
              ? "Read the supplied service level agreement, then describe the work, fees, timing, and support to see a preliminary risk review."
              : "Read the supplied service level agreement. The production risk review and draft flow are waiting for legal sign-off."}
          </p>
          <div className={styles.actions}>
            <Link className={styles.action} href="/?template=service-level-agreement">Fill in deal details <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/how-it-works">See how it works</Link>
          </div>
          <ul className={styles.statsLine} aria-label="Template library details">
            <li><strong>9</strong><span> paragraph details</span></li>
            <li><strong>4</strong><span> quick-tap rows at most</span></li>
            <li><strong>{riskReviewAvailable ? "3" : "—"}</strong><span>{riskReviewAvailable ? " priority risks" : " review pending"}</span></li>
          </ul>
        </div>
      </section>

      <ProductShowcase items={showcaseItems} riskReviewAvailable={riskReviewAvailable} />

      <section className={styles.section} aria-labelledby="categories-title">
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.eyebrow}>Agreement category</p>
            <h2 id="categories-title">Business service agreements.</h2>
          </div>
          <p>Explore the agreement and its working sections before you enter your deal.</p>
        </div>
        <div className={styles.categoryGrid}>
          {categories.map((category) => (
            <Link className={styles.categoryLink} href={categoryPath(category)} key={category}>
              <strong>{category}</strong>
              <span>{counts.get(category) ?? 0} templates <b aria-hidden="true">↗</b></span>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="all-contracts-title">
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.eyebrow}>The agreement</p>
            <h2 id="all-contracts-title">Explore the service level agreement.</h2>
          </div>
          <Link href="/faq">Common questions ↗</Link>
        </div>
        <TemplateList templates={templates} />
      </section>

      <section className={styles.closing}>
        <div>
          <h2>Start with the details of your deal.</h2>
          <p>{riskReviewAvailable
            ? "Describe the work, fee, and timing in the guided intake. It returns a preliminary risk review; SLA draft generation and delivery remain inactive."
            : "The guided intake and production risk review are waiting for legal sign-off. Draft generation and delivery remain inactive."}</p>
        </div>
        <Link className={styles.action} href="/?template=service-level-agreement">Fill in deal details <span aria-hidden="true">↗</span></Link>
      </section>
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Service Level Agreement",
        description: "Explore the service level agreement and its guided intake.",
        url: absolutePublicUrl("/contracts", process.env.NEXT_PUBLIC_SITE_URL),
        mainEntity: {
          "@type": "ItemList",
          itemListElement: templates.map((template, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: template.name,
            url: absolutePublicUrl(`/contracts/${template.id}`, process.env.NEXT_PUBLIC_SITE_URL),
          })),
        },
      }} />
    </PublicSite>
  );
}
