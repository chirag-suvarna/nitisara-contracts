import Link from "next/link";

import type { ContractTemplate } from "@/lib/contracts/types";
import styles from "./workspace-hero.module.css";

export function WorkspaceHero({ templates, loading = false }: {
  templates: readonly ContractTemplate[];
  loading?: boolean;
}) {
  const categories = new Set(templates.map((template) => template.cat)).size;

  return (
    <section className={styles.hero} aria-labelledby="workspace-hero-title">
      <div className={styles.grid}>
        <div className={styles.copy}>
          <h1 className={styles.title} id="workspace-hero-title">Describe<br />the <em>deal.</em></h1>
          <p className={styles.subtitle}>Pick a template, set out the work and terms in one paragraph, and read the preliminary risk review — the draft is built from what you write.</p>
          <div className={styles.stats} aria-label="Workspace at a glance">
            <div><strong>{loading ? "—" : templates.length}</strong><span>Templates ready to fill in</span></div>
            <div><strong>{loading ? "—" : categories}</strong><span>Categories available</span></div>
            <div><strong>4</strong><span>Steps from a blank page to a draft</span></div>
          </div>
        </div>

        <div className={styles.panelWrap}>
          <div className={styles.panel} role="img" aria-label={loading ? "Loading agreement preview" : "Agreement preview: Service Level Agreement"}>
            <div className={`${styles.document} ${loading ? styles.documentLoading : ""}`}>
              {loading ? <>
                <span className={`${styles.previewSkeletonLabel} ${styles.shimmer}`} aria-hidden="true" />
                <span className={`${styles.previewSkeletonTitle} ${styles.shimmer}`} aria-hidden="true" />
              </> : <>
                <strong>Business</strong>
                <h2>Service Level Agreement</h2>
              </>}
              <i className={styles.line80} aria-hidden="true" />
              <i className={styles.line100} aria-hidden="true" />
              <i className={styles.line60} aria-hidden="true" />
              <i className={styles.line80} aria-hidden="true" />
              <i className={styles.line45} aria-hidden="true" />
              <div className={styles.signature}><em>Signature</em><span>§</span></div>
            </div>
          </div>
          <Link className={styles.arrow} href="#workspace" aria-label="Browse templates">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 18 18 6M9 6h9v9" />
            </svg>
          </Link>
        </div>
      </div>
    </section>
  );
}
