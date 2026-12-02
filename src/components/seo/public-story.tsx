import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { CYCLE_META, fmtINR } from "@/lib/contracts/checkout";
import { planByKey } from "@/lib/contracts/plans";
import { absolutePublicUrl, categoryPath, publicFaqForRiskReviewAvailability, seoCategories } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";
import { publicShowcaseItems } from "@/lib/seo/showcase";

import { AgreementSlides } from "./agreement-slides";
import { JsonLd } from "./public-site";
import { ProductShowcase } from "./product-showcase";
import { WorkspaceField } from "./workspace-field";
import styles from "./public-story.module.css";

const steps = [
  {
    title: "Tell us who the deal is between.",
    description: "Choose whether you provide or receive the service, then enter the two business names.",
  },
  {
    title: "Describe the deal in one paragraph.",
    description: "Fill the work, exclusions, place, fees, payment, term, and notice. Any order is fine.",
  },
  {
    title: "Check the terms and the risk review.",
    description: "Confirm what you stated, then read the highest ranked other-side risks. The result is preliminary.",
  },
] as const;

export async function PublicStory({ signIn, authFailed = false }: { signIn: ReactNode; authFailed?: boolean }) {
  const content = await loadPublicProductContent();
  const riskReviewAvailable = content.riskReviewAvailable;
  const templates = content.catalog;
  const showcaseItems = publicShowcaseItems(templates);
  const categories = seoCategories(templates);
  const counts = new Map(categories.map((category) => [category, templates.filter((template) => template.cat === category).length]));
  const faq = publicFaqForRiskReviewAvailability(riskReviewAvailable);
  const templateId = templates[0]?.id;
  const free = planByKey(content.plans, "free");
  const monthly = planByKey(content.plans, "pro");
  const annual = planByKey(content.plans, "yearly");
  const options = [
    free ? { key: free.key, plan: free, amount: fmtINR(free.price), cadence: free.period, href: templateId ? `/?template=${encodeURIComponent(templateId)}` : "#agreement", label: "Log in to draft", featured: false } : null,
    monthly ? { key: monthly.key, plan: monthly, amount: fmtINR(monthly.price), cadence: `per ${CYCLE_META.monthly.periodWord}`, href: "/?plans=1", label: "View Pro options", featured: true } : null,
    annual ? { key: annual.key, plan: annual, amount: fmtINR(annual.price), cadence: `per ${CYCLE_META.annual.periodWord}`, href: "/?plans=1", label: "View yearly options", featured: false } : null,
  ].filter((option): option is NonNullable<typeof option> => option !== null);

  return (
    <div className={styles.story} data-story-scroll="">
      <div className={styles.wallpaper} aria-hidden="true">
        <WorkspaceField caption="" />
      </div>
      <section className={styles.scene} id="open">
        <div className={styles.hero}>
          <AgreementSlides />
          <div className={styles.signIn}>
            <h1>Service Level Agreement</h1>
            {authFailed ? <p className={styles.authNote} role="alert">Sign-in did not finish. Try again.</p> : null}
            {signIn}
          </div>
        </div>
      </section>

      <section className={styles.scene} id="agreement" data-surface="paper" aria-labelledby="product-showcase-title">
        <ProductShowcase items={showcaseItems} riskReviewAvailable={riskReviewAvailable} />
        <div className={styles.categories}>
          {categories.map((category) => (
            <Link className={styles.category} href={categoryPath(category)} key={category}>
              <strong>{category}</strong>
              <span>{counts.get(category) ?? 0} templates</span>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.scene} id="method" aria-label="How contract drafting works">
        <div className={styles.method}>
          <ol>
            {steps.map((step, index) => (
              <li key={step.title}>
                <h2>{index === 2 && !riskReviewAvailable ? "Production review is in preparation." : step.title}</h2>
                <p>{index === 2 && !riskReviewAvailable
                  ? "The production intake is paused while the supplied risk pack awaits legal sign-off. The agreement remains available to preview."
                  : step.description}</p>
              </li>
            ))}
          </ol>
          <figure>
            <Image
              src="/media/contract-drafting.webp"
              alt="A printed agreement and fountain pen on a desk"
              fill
              sizes="(max-width: 720px) 100vw, 42vw"
            />
          </figure>
        </div>
      </section>

      <section className={styles.scene} id="plans" data-surface="paper" aria-labelledby="plans-title">
        <h2 id="plans-title">Choose a plan for the documents you prepare.</h2>
        {!content.ok && <p role="status">Plan pricing is temporarily unavailable while the product catalogue is unavailable.</p>}
        <div className={styles.plans}>
          {options.map(({ key, plan, amount, cadence, href, label, featured }) => (
            <article key={key} data-featured={featured}>
              <h3>{plan.name}</h3>
              <p>{plan.desc}</p>
              <p className={styles.price}><strong>{amount}</strong> <span>{cadence}</span></p>
              <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
              <Link href={href}>{label}</Link>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.scene} id="questions" aria-label="Contract drafting frequently asked questions">
        <div className={styles.faq}>
          {faq.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Service Level Agreement",
        description: "Explore the service level agreement and its guided intake.",
        url: absolutePublicUrl("/", process.env.NEXT_PUBLIC_SITE_URL),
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
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      }} />
    </div>
  );
}
