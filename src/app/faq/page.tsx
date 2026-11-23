import type { Metadata } from "next";
import Link from "next/link";

import { absolutePublicUrl, publicFaqForRiskReviewAvailability } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { JsonLd, PublicSite } from "@/components/seo/public-site";
import styles from "@/components/seo/public-site.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { riskReviewAvailable } = await loadPublicProductContent();
  const title = "Service agreement questions";
  const description = riskReviewAvailable
    ? "Answers about the SLA intake, proposed terms, risk notes, saving drafts, and advisor review."
    : "Answers about the agreement preview, the legal sign-off release gate, uploaded-template plans, and advisor review.";
  return {
    title,
    description,
    alternates: { canonical: "/faq" },
    openGraph: { title, description, url: absolutePublicUrl("/faq", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default async function FaqPage() {
  const { riskReviewAvailable } = await loadPublicProductContent();
  const faq = publicFaqForRiskReviewAvailability(riskReviewAvailable);
  return (
    <PublicSite active="faq">
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Questions and answers</p>
          <h1 className={styles.title}>A few useful things to know before you begin.</h1>
          <p className={styles.lede}>{riskReviewAvailable
            ? "Find out how the guided service agreement, standard terms, risk review, and advisor review work."
            : "Find out how to preview the agreement and why the risk review is waiting for legal sign-off."}</p>
          <div className={styles.actions}>
            <Link className={styles.action} href="/contracts">Explore the agreement <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/how-it-works">How it works</Link>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-label="Contract drafting frequently asked questions">
        <div className={styles.faqList}>
          {faq.map((item) => (
            <details className={styles.faqItem} key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={styles.closing}>
        <div>
          <h2>Start with the terms of your deal.</h2>
          <p>{riskReviewAvailable
            ? "Preview the service agreement, then describe the work and confirm each term before the preliminary review."
            : "Preview the service agreement while production risk review and drafting await legal sign-off."}</p>
        </div>
        <Link className={styles.action} href="/contracts">Explore the agreement <span aria-hidden="true">↗</span></Link>
      </section>
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      }} />
    </PublicSite>
  );
}
