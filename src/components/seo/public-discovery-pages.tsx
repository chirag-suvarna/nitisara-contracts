import Image from "next/image";
import Link from "next/link";

import { CYCLE_META, fmtINR } from "@/lib/contracts/checkout";
import { planByKey } from "@/lib/contracts/plans";
import { absolutePublicUrl, categoryPath, publicFaqForRiskReviewAvailability, seoCategories } from "@/lib/seo/public-pages";
import { loadPublicProductContent } from "@/lib/seo/product-content";
import { publicShowcaseItems } from "@/lib/seo/showcase";

import { ProductShowcase } from "./product-showcase";
import { Breadcrumbs, JsonLd, PublicSite, TemplateList } from "./public-site";
import siteStyles from "./public-site.module.css";
import storyStyles from "./public-story.module.css";

export async function PublicContractsPage() {
  const content = await loadPublicProductContent();
  const categories = seoCategories(content.catalog);

  return (
    <PublicSite active="contracts">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Contracts" }]} />
      <section className={`${siteStyles.hero} ${siteStyles.heroSingle}`}>
        <div className={siteStyles.heroCopy}>
          <p className={siteStyles.eyebrow}>Contract library</p>
          <h1 className={siteStyles.title}>Explore the agreement before you start.</h1>
          <p className={siteStyles.lede}>Browse the active product catalogue, read its wording, and open the guided intake when it is available.</p>
        </div>
      </section>
      {!content.ok ? <p role="status">The contract catalogue is temporarily unavailable. Try again shortly.</p> : null}
      {categories.map((category) => {
        const templates = content.catalog.filter((template) => template.cat === category);
        return (
          <section className={siteStyles.section} aria-labelledby={`category-${category}`} key={category}>
            <div className={siteStyles.sectionHead}>
              <div><p className={siteStyles.eyebrow}>{category}</p><h2 id={`category-${category}`}>Templates for {category.toLowerCase()} work.</h2></div>
              <Link className={siteStyles.quietAction} href={categoryPath(category)}>View category</Link>
            </div>
            <TemplateList templates={templates} />
          </section>
        );
      })}
      {content.ok ? <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Contract templates",
        description: "Browse the active contract catalogue and read each template before starting the intake.",
        url: absolutePublicUrl("/contracts", process.env.NEXT_PUBLIC_SITE_URL),
        mainEntity: {
          "@type": "ItemList",
          itemListElement: content.catalog.map((template, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: template.name,
            url: absolutePublicUrl(`/contracts/${encodeURIComponent(template.id)}`, process.env.NEXT_PUBLIC_SITE_URL),
          })),
        },
      }} /> : null}
    </PublicSite>
  );
}

export async function PublicHowItWorksPage() {
  const content = await loadPublicProductContent();
  const items = publicShowcaseItems(content.catalog);

  return (
    <PublicSite active="how-it-works">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "How it works" }]} />
      <section className={`${siteStyles.hero} ${siteStyles.heroSingle}`}>
        <div className={siteStyles.heroCopy}>
          <p className={siteStyles.eyebrow}>A guided agreement workflow</p>
          <h1 className={siteStyles.title}>From deal details to a reviewable agreement.</h1>
          <p className={siteStyles.lede}>Read the source wording, provide the terms you know, and review a clearly labeled result. Production drafting follows legal sign-off.</p>
        </div>
      </section>
      {content.ok
        ? <ProductShowcase items={items} riskReviewAvailable={content.riskReviewAvailable} />
        : <p role="status">The contract preview is temporarily unavailable because the active product release could not be loaded.</p>}
      <section className={siteStyles.section} aria-labelledby="workflow-title">
        <div className={siteStyles.sectionHead}><div><p className={siteStyles.eyebrow}>The process</p><h2 id="workflow-title">Each step keeps your terms visible.</h2></div></div>
        <div className={storyStyles.method}>
          <ol>
            <li><h3>Choose your side.</h3><p>Identify who provides the service and enter both business names.</p></li>
            <li><h3>Describe the deal.</h3><p>Fill in the work, exclusions, location, fees, payment, term, and notice in the agreement paragraph.</p></li>
            <li><h3>Review the result.</h3><p>Eligible local previews show the supplied wording and deterministic preliminary risks. Production generation remains gated until legal sign-off.</p></li>
          </ol>
          <figure><Image src="/media/contract-drafting.webp" alt="A printed agreement and fountain pen on a desk" fill sizes="(max-width: 720px) 100vw, 42vw" /></figure>
        </div>
      </section>
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: "How contract drafting works",
        description: "See how the guided agreement workflow uses the terms you provide.",
        url: absolutePublicUrl("/how-it-works", process.env.NEXT_PUBLIC_SITE_URL),
      }} />
    </PublicSite>
  );
}

export async function PublicPricingPage() {
  const content = await loadPublicProductContent();
  const templateId = content.catalog[0]?.id;
  const free = planByKey(content.plans, "free");
  const monthly = planByKey(content.plans, "pro");
  const annual = planByKey(content.plans, "yearly");
  const plans = [
    free ? { plan: free, amount: fmtINR(free.price), cadence: free.period, href: templateId ? `/?template=${encodeURIComponent(templateId)}` : "/", label: "Open the intake", featured: false } : null,
    monthly ? { plan: monthly, amount: fmtINR(monthly.price), cadence: `per ${CYCLE_META.monthly.periodWord}`, href: "/?plans=1", label: "View Pro options", featured: true } : null,
    annual ? { plan: annual, amount: fmtINR(annual.price), cadence: `per ${CYCLE_META.annual.periodWord}`, href: "/?plans=1", label: "View yearly options", featured: false } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <PublicSite active="pricing">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Pricing" }]} />
      <section className={`${siteStyles.hero} ${siteStyles.heroSingle}`}>
        <div className={siteStyles.heroCopy}>
          <p className={siteStyles.eyebrow}>Plans</p>
          <h1 className={siteStyles.title}>Choose a plan for the documents you prepare.</h1>
          <p className={siteStyles.lede}>Plan details come from the active product release. Checkout remains a sandbox flow and requires a complete signed-in account.</p>
        </div>
      </section>
      {!content.ok ? <p role="status">Plan pricing is temporarily unavailable while the product catalogue is unavailable.</p> : null}
      {content.ok ? (
        <section className={siteStyles.section} aria-label="Available plans">
          <div className={storyStyles.plans}>
            {plans.map(({ plan, amount, cadence, href, label, featured }) => (
              <article key={plan.key} data-featured={featured}>
                <h2>{plan.name}</h2>
                <p>{plan.desc}</p>
                <p className={storyStyles.price}><strong>{amount}</strong> <span>{cadence}</span></p>
                <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
                <Link href={href}>{label}</Link>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <JsonLd value={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: "Contract plans and pricing",
        description: "Compare plans for preparing contract documents.",
        url: absolutePublicUrl("/pricing", process.env.NEXT_PUBLIC_SITE_URL),
      }} />
    </PublicSite>
  );
}

export async function PublicFaqPage() {
  const content = await loadPublicProductContent();
  const faq = publicFaqForRiskReviewAvailability(content.riskReviewAvailable);

  return (
    <PublicSite active="faq">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "FAQ" }]} />
      <section className={`${siteStyles.hero} ${siteStyles.heroSingle}`}>
        <div className={siteStyles.heroCopy}>
          <p className={siteStyles.eyebrow}>Common questions</p>
          <h1 className={siteStyles.title}>Know what the agreement flow does before you begin.</h1>
          <p className={siteStyles.lede}>Answers reflect the active catalogue and its release gates.</p>
        </div>
      </section>
      {!content.ok ? <p role="status">The product catalogue is temporarily unavailable. Some answers may be incomplete.</p> : null}
      <section className={siteStyles.section} aria-label="Frequently asked questions">
        <div className={storyStyles.faq}>
          {faq.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
        </div>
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
