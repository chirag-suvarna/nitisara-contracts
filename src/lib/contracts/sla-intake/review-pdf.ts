import { buildPdfLines } from "../pdf";
import type { SlaDraftSection } from "./render";

type RiskResult = {
  freeThree: readonly { title: string; text: string }[];
  otherRisks?: readonly { title: string }[];
};

/** Creates a local, unreviewed draft PDF followed by the same risk review shown on screen. */
export function buildSlaReviewPdf(sections: readonly SlaDraftSection[], risks: RiskResult): Uint8Array {
  const lines: { t: string; size: number; bold?: boolean }[] = [
    { t: "PRELIMINARY SLA DRAFT", size: 10, bold: true },
    { t: "Generated from the details you entered. Not reviewed by a lawyer. Check every term before signing.", size: 10 },
    { t: "", size: 6 },
  ];
  for (const section of sections) {
    if (section.h) lines.push({ t: section.h, size: 12, bold: true });
    for (const paragraph of section.p.split(/\r?\n/)) {
      if (paragraph.trim()) lines.push({ t: paragraph, size: 10 });
    }
    lines.push({ t: "", size: 6 });
  }
  lines.push({ t: "RISK REVIEW", size: 14, bold: true });
  lines.push({ t: "Preliminary ranking from the fixed rules and the answers you confirmed. This is not legal advice.", size: 10 });
  risks.freeThree.forEach((risk, index) => {
    lines.push({ t: `${index + 1}. ${risk.title}`, size: 11, bold: true });
    lines.push({ t: risk.text, size: 10 });
  });
  if (risks.otherRisks?.length) {
    lines.push({ t: "More risks in the full report", size: 11, bold: true });
    risks.otherRisks.forEach((risk) => lines.push({ t: risk.title, size: 10 }));
  }
  return buildPdfLines(lines);
}
