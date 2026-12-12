import Link from "next/link";
import type { ReactNode } from "react";

import { projectSlugLabel } from "@/lib/config/slug";
import type { ContractTemplate } from "@/lib/contracts/types";
import { jsonLd, templatePath } from "@/lib/seo/public-pages";
import { publicSocialLinks } from "@/lib/seo/social-links";

import styles from "./public-site.module.css";

export type PublicSection = "contracts" | "how-it-works" | "pricing" | "faq";

export function PublicSite({ children, active, story = false }: { children: ReactNode; active?: PublicSection; story?: boolean }) {
  const brand = projectSlugLabel(process.env.PROJECT_SLUG);
  const socialLinks = publicSocialLinks();

  return (
    <div className={styles.site} data-story={story ? "true" : undefined}>
      <a className={styles.skip} href="#public-main">Skip to content</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href="/" aria-label={`${brand} contract workspace`}>
            <img className={styles.brandMark} src="/mark.svg" alt="" width={30} height={30} />
            <span>{brand}</span>
          </Link>
          <nav className={styles.nav} aria-label="Main navigation">
            <Link href={story ? "#agreement" : "/contracts"} aria-current={active === "contracts" ? "page" : undefined}>Contracts</Link>
            <Link href={story ? "#method" : "/how-it-works"} aria-current={active === "how-it-works" ? "page" : undefined}>How it works</Link>
            <Link href={story ? "#plans" : "/pricing"} aria-current={active === "pricing" ? "page" : undefined}>Pricing</Link>
            <Link href={story ? "#questions" : "/faq"} aria-current={active === "faq" ? "page" : undefined}>FAQ</Link>
          </nav>
          <Link className={styles.headerAction} href={story ? "#open" : "/"}>Log in</Link>
        </div>
      </header>
      <main id="public-main" className={styles.main}>{children}</main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerIntro}>
            <Link className={styles.brand} href="/">
              <img className={styles.brandMark} src="/mark.svg" alt="" width={30} height={30} />
              <span>{brand}</span>
            </Link>
            <p>A clearer service agreement, built from your deal.</p>
          </div>
          <nav className={styles.footerNav} aria-label="Footer navigation">
            <Link href={story ? "#agreement" : "/contracts"}>Service agreement</Link>
            <Link href={story ? "#method" : "/how-it-works"}>How it works</Link>
            <Link href={story ? "#plans" : "/pricing"}>Plans</Link>
            <Link href={story ? "#questions" : "/faq"}>Questions</Link>
          </nav>
          {socialLinks.length > 0 && (
            <nav className={styles.socialNav} aria-label="Social media">
              {socialLinks.map((item) => (
                <a key={item.platform} href={item.href} target="_blank" rel="noopener noreferrer" aria-label={`${item.platform} profile (opens in a new tab)`}>
                  {item.platform}<span aria-hidden="true">↗</span>
                </a>
              ))}
            </nav>
          )}
          <p className={styles.disclaimer}>
            The service level agreement is a starting draft, not legal advice. Check every term and have an advocate review it before signing.
          </p>
          <p className={styles.copyright}>© {new Date().getFullYear()} {brand}</p>
        </div>
      </footer>
    </div>
  );
}

export function PublicContentUnavailable({ active = "contracts" }: { active?: PublicSection }) {
  return (
    <PublicSite active={active}>
      <section className={`${styles.hero} ${styles.heroSingle}`}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Product catalogue</p>
          <h1 className={styles.title}>Contract information is temporarily unavailable.</h1>
          <p className={styles.lede} role="status">
            The active product release could not be loaded. Please try again shortly.
          </p>
          <Link className={styles.quietAction} href="/contracts">Return to contracts</Link>
        </div>
      </section>
    </PublicSite>
  );
}

export function Breadcrumbs({ items }: { items: readonly { label: string; href?: string }[] }) {
  return (
    <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
      <ol>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {item.href ? <Link href={item.href}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function JsonLd({ value }: { value: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(value) }} />;
}

export function TemplateList({ templates }: { templates: readonly ContractTemplate[] }) {
  return (
    <ul className={styles.templateList}>
      {templates.map((template) => (
        <li key={template.id}>
          <Link className={styles.templateRow} href={templatePath(template.id)}>
            <span className={styles.rowMain}>
              <span className={styles.rowMeta}>
                <span>{template.cat}</span>
                {template.pages > 0 ? <span>{template.pages} pages</span> : null}
                <span>About {template.mins} minutes</span>
              </span>
              <strong>{template.name}</strong>
              <span className={styles.rowDescription}>{template.desc}</span>
            </span>
            <span className={styles.rowArrow} aria-hidden="true">↗</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
