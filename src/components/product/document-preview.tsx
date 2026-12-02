"use client";

import { useState } from "react";

import { previewOpening, sections } from "@/lib/contracts/document";
import { layoutPdf, PDF_PAGE, UnsupportedPdfTextError } from "@/lib/contracts/pdf";
import { risksFor } from "@/lib/contracts/risks";
import type { DocumentModel } from "@/lib/contracts/types";

import styles from "./document-preview.module.css";

export function DocumentPreview({ model, plain, pages: savedPages }: { model: DocumentModel; plain: boolean; pages?: ReturnType<typeof layoutPdf> | null }) {
  let pages = savedPages ?? null;
  if (savedPages === undefined) {
    try {
      pages = layoutPdf(model);
    } catch (error) {
      if (!(error instanceof UnsupportedPdfTextError)) throw error;
    }
  }

  const opening = previewOpening(model);
  return (
    <article className={styles.preview} aria-label={model.title}>
      {!pages && <p className="note">The PDF font cannot display some characters. Download the Word file to keep all text.</p>}
      {pages && !plain ? (
        <div className={styles.pages}>
          {pages.map((page, index) => (
            <svg
              key={index}
              role="img"
              aria-label={`PDF page ${index + 1} of ${pages.length}`}
              viewBox={`0 0 ${PDF_PAGE.width} ${PDF_PAGE.height}`}
              className={styles.page}
            >
              {page.map((instruction, row) => {
                if (instruction.kind === "rect") {
                  return <rect key={row} x={instruction.x} y={instruction.y} width={instruction.width} height={instruction.height} fill="#ff4d0d" />;
                }
                if (instruction.kind === "line") {
                  return <line key={row} x1={instruction.x1} y1={instruction.y} x2={instruction.x2} y2={instruction.y} stroke="#1c1c1e" strokeWidth="0.75" />;
                }
                return (
                  <text
                    key={row}
                    x={instruction.x}
                    y={instruction.y}
                    fontSize={instruction.size}
                    fontWeight={instruction.bold ? 700 : 400}
                    fill={`rgb(${instruction.color}, ${instruction.color}, ${instruction.color})`}
                  >{instruction.text}</text>
                );
              })}
            </svg>
          ))}
        </div>
      ) : (
        <div className={styles.readable}>
          <p>{model.tpl.cat} · Agreement</p>
          {opening && (
            <>
              <p>{opening}</p>
              <p><strong>Between</strong> {model.pa || "[Party A]"} (“Party A”)</p>
              <p><strong>And</strong> {model.pb || "[Party B]"} (“Party B”)</p>
            </>
          )}
          {sections(model).map((section, index) => (
            <section key={index}>
              {section.h && <h4>{section.h}</h4>}
              <p>{section.p}</p>
            </section>
          ))}
          <p>{model.pa || "Party A"} · Signature &amp; date</p>
          <p>{model.pb || "Party B"} · Signature &amp; date</p>
        </div>
      )}
    </article>
  );
}

export function RiskNotes({ model, plain, risks, heading, description }: { model: DocumentModel; plain: boolean; risks?: ReturnType<typeof risksFor>; heading?: string; description?: string }) {
  const items = risks ?? risksFor(model);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  return (
    <aside className={styles.risks} aria-label="Risks to check before signing">
      <h4>{heading ?? "Risks & things to check before signing"}</h4>
      <p>{description ?? "Every risk we spotted in this draft — tap a risk to read what it means."}</p>
      <ul>
        {items.map((risk, index) => {
          const isOpen = expanded[index] ?? plain;
          const descriptionId = `risk-description-${index}`;
          return (
            <li key={`${risk.title}-${index}`} className={styles.riskItem} data-open={isOpen}>
              <button type="button" className={styles.riskButton} aria-expanded={isOpen} aria-controls={descriptionId}
                onClick={() => setExpanded((current) => ({ ...current, [index]: !isOpen }))}>
                <span className={styles.riskLevel} data-level={risk.level}>{risk.level}</span>
                <span className={styles.riskTitle}>{risk.title}</span>
                <span className={styles.riskChevron} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
              </button>
              <div id={descriptionId} className={styles.riskDescription} hidden={!isOpen}><p>{risk.text}</p></div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
