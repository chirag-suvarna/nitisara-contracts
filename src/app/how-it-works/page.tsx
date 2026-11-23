import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";

import { absolutePublicUrl } from "@/lib/seo/public-pages";
import { publicShowcaseItems } from "@/lib/seo/showcase";
import { loadPublicProductContent } from "@/lib/seo/product-content";

import { PublicSite } from "@/components/seo/public-site";
import { ProductShowcase } from "@/components/seo/product-showcase";
import styles from "@/components/seo/public-site.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const { riskReviewAvailable } = await loadPublicProductContent();
  const title = "How the service agreement works";
  const description = riskReviewAvailable
    ? "Describe your service deal in one paragraph, answer relevant quick taps, confirm the terms, and inspect a preliminary rule-based risk review."
    : "Preview the service agreement and see how its guided intake is being prepared for production legal sign-off.";
  return {
    title,
    description,
    alternates: { canonical: "/how-it-works" },
    openGraph: { title, description, url: absolutePublicUrl("/how-it-works", process.env.NEXT_PUBLIC_SITE_URL), type: "website" },
  };
}

const steps = [
  {
    title: "Tell us who the deal is between.",
    description: "Choose whether you provide or receive the service, then enter the two business names. This intake does not ask for contact details.",
  },
  {
    title: "Describe the deal in one paragraph.",
    description: "Fill nine editable blanks for the work, exclusions, place, fees, payment, term, and notice. You can answer them in any order.",
  },
  {
    title: "Check the terms and risk review.",
    description: "Answer the relevant quick taps, confirm stated and suggested terms separately, then read the three highest ranked other-side risks. The result is preliminary while optional follow-ups remain unavailable.",
  },
] as const;

export default async function HowItWorksPage() {
  const content = await loadPublicProductContent();
  const riskReviewAvailable = content.riskReviewAvailable;
  const showcaseItems = publicShowcaseItems(content.catalog);
  return (
    <PublicSite active="how-it-works">
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>A thoughtful service agreement</p>
          <h1 className={styles.title}>{riskReviewAvailable ? "From the deal in your words to a clearer review." : "Preview the agreement while review is prepared."}</h1>
          <p className={styles.lede}>{riskReviewAvailable
            ? "One guided SLA intake keeps the work, commercial terms, and preliminary risk review in a clear sequence."
            : "Preview the agreement and see how the paragraph-first intake is being prepared for production."}</p>
          <div className={styles.actions}>
            <Link className={styles.action} href="/contracts">Explore the agreement <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/faq">Read common questions</Link>
          </div>
        </div>
      </section>

      <ProductShowcase items={showcaseItems} riskReviewAvailable={riskReviewAvailable} />

      <section className={styles.section} aria-label="How contract drafting works">
        <div className={styles.stepGrid}>
          {steps.map((step, index) => (
            <article className={styles.step} key={step.title}>
              <span className={styles.stepNumber}>STEP 0{index + 1}</span>
              <h2>{index === 2 && !riskReviewAvailable ? "Production review is in preparation." : step.title}</h2>
              <p>{index === 2 && !riskReviewAvailable
                ? "The production intake is paused while the supplied risk pack awaits legal sign-off. The agreement remains available to preview."
                : step.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.textColumns}>
        <div>
          <p className={styles.eyebrow}>The document stays clear</p>
          <h2>Read the agreement and check its terms.</h2>
        </div>
        <div>
          <p>{riskReviewAvailable
            ? "The preview shows the agreement layout, while the preliminary risk review is calculated from the facts you confirm. The intake keeps terms you stated separate from standard terms you accepted."
            : "The agreement preview is available. Production risk review is paused while the supplied rule pack awaits legal sign-off."}</p>
          <p>The preview is a starting point, not legal advice. SLA draft generation and delivery are not active yet; review every name, amount, date, and service level with an advocate before signing.</p>
          <div className={styles.actions}>
            <Link className={styles.action} href="/pricing">Compare plans <span aria-hidden="true">↗</span></Link>
            <Link className={styles.quietAction} href="/faq">Questions and answers</Link>
          </div>
        </div>
      </section>

      <section className={styles.documentMoment} aria-labelledby="document-moment-title">
        <div className={styles.documentMomentImage}>
          <Image
            src="/media/contract-drafting.webp"
            alt="A printed agreement and fountain pen on a desk"
            fill
            sizes="(max-width: 720px) 100vw, 48vw"
            loading="lazy"
          />
          <span>Designed to be read on screen and on paper</span>
        </div>
        <div className={styles.documentMomentCopy}>
          <p className={styles.eyebrow}>The document stays the focus</p>
          <h2 id="document-moment-title">Preview the agreement before you begin.</h2>
          <p>{riskReviewAvailable
            ? "Read the supplied agreement, then confirm your deal details and inspect the preliminary risks raised by your answers. SLA draft generation and delivery are not active yet."
            : "Read the supplied agreement and review its terms. Production risk review, drafting, and delivery remain unavailable until legal sign-off."}</p>
          <Link className={styles.action} href="/contracts">Explore the service agreement <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
    </PublicSite>
  );
}
