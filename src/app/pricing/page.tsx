import type { Metadata } from "next";
import Link from "next/link";

import { CYCLE_META, fmtINR } from "@/lib/contracts/checkout";
import { planByKey } from "@/lib/contracts/plans";
import { absolutePublicUrl } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { PublicSite } from "@/components/seo/public-site";
import styles from "@/components/seo/public-site.module.css";

export function generateMetadata(): Metadata {
  const title = "Plans and pricing";
  const description = "Compare the Free, Pro monthly, and Pro yearly plans for documents made from uploaded templates, PDF and Word downloads, and advisor review.";
  return {
    title,
    description,
    alternates: { canonical: "/pricing" },
    openGraph: { title, description, url: absolutePublicUrl("/pricing", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

export default async function PricingPage() {
  const content = await loadPublicProductContent();
  const free = planByKey(content.plans, "free");
  const monthly = planByKey(content.plans, "pro");
  const annual = planByKey(content.plans, "yearly");
  const templateId = content.catalog[0]?.id;
  const options = [
    free ? { key: free.key, plan: free, amount: fmtINR(free.price), cadence: free.period, href: templateId ? `/?template=${encodeURIComponent(templateId)}` : "/contracts", label: "Fill in deal details", featured: false } : null,
    monthly ? { key: monthly.key, plan: monthly, amount: fmtINR(monthly.price), cadence: `per ${CYCLE_META.monthly.periodWord}`, href: "/?plans=1", label: "View Pro options", featured: true } : null,
    annual ? { key: annual.key, plan: annual, amount: fmtINR(annual.price), cadence: `per ${CYCLE_META.annual.periodWord}`, href: "/?plans=1", label: "View yearly options", featured: false } : null,
  ].filter((option): option is NonNullable<typeof option> => option !== null);

  return (
    <PublicSite active="pricing">
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Plans and pricing</p>
          <h1 className={styles.title}>Choose a plan for the documents you prepare.</h1>
          <p className={styles.lede}>Plans cover documents made from templates you upload, PDF and Word-compatible downloads, and eligible advisor review. {content.riskReviewAvailable ? "The local SLA intake returns a preliminary risk review; draft generation and delivery are not active yet." : "The SLA risk review, draft generation, and delivery are awaiting legal sign-off."}</p>
          <div className={styles.actions}>
            <Link className={styles.action} href={templateId ? `/?template=${encodeURIComponent(templateId)}` : "/contracts"}>Fill in deal details <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/contracts">Explore the agreement</Link>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="plans-title">
        <div className={styles.sectionHead}>
          <div>
            <p className={styles.eyebrow}>Compare plans</p>
            <h2 id="plans-title">A simple way to get started.</h2>
          </div>
          <p>Prices are supplied by the active product release. Eligible promotions are reflected in the quote before checkout.</p>
        </div>
        {!content.ok && <p role="status" className={styles.priceNote}>Plan pricing is temporarily unavailable while the product catalogue is unavailable.</p>}
        <div className={styles.pricingGrid}>
          {options.map(({ key, plan, amount, cadence, href, label, featured }) => (
            <article className={styles.pricePlan} data-featured={featured} key={key}>
              <h2>{plan.name}</h2>
              <p>{plan.desc}</p>
              <div className={styles.price}><strong>{amount}</strong><span>{cadence}</span></div>
              <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
              <Link className={featured ? styles.action : styles.quietAction} href={href}>{label} <span aria-hidden="true">↗</span></Link>
            </article>
          ))}
        </div>
        <p className={styles.priceNote}>To generate from an uploaded template, sign in, complete your profile, and have plan quota available. Checkout options are shown in the app before you continue.</p>
      </section>

      <section className={styles.closing}>
        <div>
          <h2>Preview the service agreement before you decide.</h2>
          <p>{content.riskReviewAvailable ? "Read the agreement and start its preliminary risk review without signing in." : "Read the agreement while the risk review awaits legal sign-off."}</p>
        </div>
        <Link className={styles.quietAction} href="/contracts">Explore the contract library</Link>
      </section>
    </PublicSite>
  );
}
