"use client";

import { useState } from "react";
import Link from "next/link";

import type { PublicShowcaseItem } from "@/lib/seo/showcase";

import styles from "./product-showcase.module.css";
import { WorkspaceField } from "./workspace-field";

function templateCopy(value: string) {
  return value.split(/(\{\{\s*[^}]+\}\})/g).map((part, index) =>
    part.startsWith("{{")
      ? <mark key={`${part}-${index}`}>{part.slice(2, -2).trim()}</mark>
      : part,
  );
}

export function ProductShowcase({ items, riskReviewAvailable }: { items: readonly PublicShowcaseItem[]; riskReviewAvailable: boolean }) {
  const [selectedId, setSelectedId] = useState(() => items[0]?.template.id ?? "");
  const [view, setView] = useState<"document" | "risks">("document");
  const selected = items.find((item) => item.template.id === selectedId) ?? items[0];

  if (!selected) return null;

  const { template, risk } = selected;
  const clauses = template.clauses.slice(0, 2);

  return (
    <section className={styles.section} aria-labelledby="product-showcase-title" data-testid="product-showcase">
      <div className={styles.sectionIntro}>
        <h2 id="product-showcase-title">Read the agreement before you make it yours.</h2>
        <p>{riskReviewAvailable
          ? "Inspect the supplied SLA wording, then see how your answers produce a preliminary, rule-based risk review."
          : "Inspect the supplied SLA wording. The risk review and draft flow are waiting for legal sign-off."}</p>
      </div>

      <div className={styles.window}>
        <div className={styles.windowBar}>
          <span className={styles.windowBrand}><img src="/mark.svg" alt="" width={24} height={24} /> Workspace</span>
          <span className={styles.windowContext}>Service level agreement <i aria-hidden="true" /> Guided intake</span>
          <span className={styles.windowDot} aria-hidden="true"><i /><i /><i /></span>
        </div>

        <div className={styles.workspace}>
          <aside className={styles.library} aria-label="Choose a contract to preview">
            <div className={styles.libraryHead}>
              <div><span className={styles.microLabel}>Service agreement</span><strong>Contract library</strong></div>
              <span className={styles.count}>{items.length}</span>
            </div>
            <div className={styles.templateChoices}>
              {items.map(({ template: item }) => (
                <button
                  type="button"
                  key={item.id}
                  className={styles.templateChoice}
                  aria-pressed={item.id === template.id}
                  onClick={() => { setSelectedId(item.id); setView("document"); }}
                >
                  <img className={styles.templateIcon} src="/mark.svg" alt="" width={28} height={28} />
                  <span className={styles.choiceCopy}>
                    <span>{item.cat}</span>
                    <strong>{item.name}</strong>
                  </span>
                  <span className={styles.choiceArrow} aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
            <Link className={styles.libraryLink} href="#agreement">Explore the agreement <span aria-hidden="true">↗</span></Link>
          </aside>

          <div className={styles.previewPane}>
            <WorkspaceField caption="Read the supplied wording, then open the guided intake." />
            <div className={styles.previewHeader}>
              <div>
                <span className={styles.microLabel}>Template preview</span>
                <strong>{template.name}</strong>
              </div>
              <div className={styles.previewStats} aria-label={`About ${template.mins} minutes to complete`}>
                <span>~{template.mins} min</span>
              </div>
            </div>

            <div className={styles.contentSwitch} role="group" aria-label="Preview content">
              <button type="button" aria-pressed={view === "document"} onClick={() => setView("document")}>Agreement</button>
              <button type="button" aria-pressed={view === "risks"} onClick={() => setView("risks")}>Risk review</button>
            </div>

            {view === "document" ? (
              <article className={styles.document} aria-label={`${template.name} document preview`} aria-live="polite">
                <div className={styles.documentTop}>
                  <span>{template.cat} · AGREEMENT</span>
                  <img className={styles.documentSeal} src="/mark.svg" alt="" width={28} height={28} />
                </div>
                <h3>{template.name}</h3>
                <div className={styles.documentRule} />
                <p className={styles.intro}>{templateCopy(template.intro)}</p>
                <div className={styles.clauses}>
                  {clauses.map((clause, index) => (
                    <section key={`${template.id}-${index}`}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <p>{templateCopy(clause)}</p>
                    </section>
                  ))}
                </div>
                <div className={styles.documentFoot}><span>Preview of the built-in wording</span><span>Service level agreement</span></div>
              </article>
            ) : (
              <article className={styles.riskPanel} aria-label={`${template.name} risk note`} aria-live="polite">
                <div className={styles.riskGlyph} aria-hidden="true">↗</div>
                <span className={styles.microLabel}>A POINT TO REVIEW</span>
                {risk ? <>
                  <span className={styles.riskLevel} data-level={risk.level}>{risk.level} priority</span>
                  <h3>{risk.title}</h3>
                  <p>{risk.text}</p>
                </> : <>
                  <h3>{riskReviewAvailable ? "Your answers drive the risk review." : "Risk review is awaiting legal sign-off."}</h3>
                  <p>{riskReviewAvailable
                    ? "The SLA intake checks your deal against the versioned risk rules. Your three highest ranked other-side risks appear in the result. Drafting and delivery are not active yet."
                    : "The supplied risk pack is unsigned, so the production review is not active. You can still preview the agreement wording here."}</p>
                </>}
                <p className={styles.riskFoot}>Risk notes are a starting point for review, not legal advice.</p>
              </article>
            )}

            <div className={styles.previewFooter}>
              <span><i aria-hidden="true" /> Reading is open. Intake answers are not saved or sent.</span>
              <Link href={`/?template=${encodeURIComponent(template.id)}`}>Open guided intake</Link>
            </div>
          </div>
        </div>
      </div>
      <p className={styles.caption}>{riskReviewAvailable
        ? "The agreement wording comes from the supplied SLA template. Risk results are preliminary and depend on the terms you enter and confirm."
        : "The agreement wording comes from the supplied SLA template. Production risk review remains unavailable until the rule pack receives legal sign-off."}</p>
    </section>
  );
}
