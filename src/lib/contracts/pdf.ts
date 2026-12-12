import { Encodings, Font, FontNames } from "@pdf-lib/standard-fonts";

import { niceDate } from "./dates.ts";
import { previewOpening, sections, slugify } from "./document.ts";
import type { DocumentModel } from "./types.ts";

export const PDF_PAGE = { width: 595.28, height: 841.89 } as const;
const MARGIN = 56;
const CONTENT_WIDTH = PDF_PAGE.width - MARGIN * 2;
const REGULAR = Font.load(FontNames.TimesRoman);
const BOLD = Font.load(FontNames.TimesRomanBold);
const ACCENT = "#ff4d0d";

export class UnsupportedPdfTextError extends Error {}

type PdfText = {
  kind: "text";
  text: string;
  pdf: string;
  width: number;
  size: number;
  bold: boolean;
  color: number;
  x: number;
  y: number;
};

type PdfRect = { kind: "rect"; x: number; y: number; width: number; height: number };
type PdfLine = { kind: "line"; x1: number; y: number; x2: number };
export type PdfInstruction = PdfText | PdfRect | PdfLine;
type PdfSourceLine = { t: string; size: number; bold?: boolean };

type GlyphMetrics = { code: number; width: number };
const glyphMetricsByFont = new Map<Font, Map<number, GlyphMetrics>>();

function glyphMetrics(character: string, font: Font): GlyphMetrics {
  const point = character.codePointAt(0) ?? 0;
  let byPoint = glyphMetricsByFont.get(font);
  if (!byPoint) {
    byPoint = new Map();
    glyphMetricsByFont.set(font, byPoint);
  }
  const cached = byPoint.get(point);
  if (cached) return cached;
  if (!Encodings.WinAnsi.canEncodeUnicodeCodePoint(point)) throw new UnsupportedPdfTextError("pdf_unsupported_text");
  const glyph = Encodings.WinAnsi.encodeUnicodeCodePoint(point);
  const width = font.getWidthOfGlyph(glyph.name);
  if (typeof width !== "number") throw new UnsupportedPdfTextError("pdf_unsupported_text");
  const metrics = { code: glyph.code, width };
  byPoint.set(point, metrics);
  return metrics;
}

function pdfGlyph(character: string, font: Font) {
  const glyph = glyphMetrics(character, font);
  let text = character;
  if (glyph.code >= 0x7f) text = `\\${glyph.code.toString(8).padStart(3, "0")}`;
  else if (character === "\\" || character === "(" || character === ")") text = `\\${character}`;
  return text;
}

function fitLine(value: string, font: Font, size: number) {
  const words = value.normalize("NFC").replaceAll("₹", "Rs. ").match(/\S+/g) ?? [];
  const limit = CONTENT_WIDTH * 1000 / size;
  const space = glyphMetrics(" ", font).width;
  const lines: { text: string; pdf: string; width: number }[] = [];
  let text = "";
  let pdf = "";
  let width = 0;
  const finish = () => {
    lines.push({ text, pdf, width: width * size / 1000 });
    text = "";
    pdf = "";
    width = 0;
  };
  for (const word of words) {
    const glyphWidths = new Float64Array(word.length);
    let wordWidth = 0;
    let glyphIndex = 0;
    for (const character of word) {
      const glyphWidth = glyphMetrics(character, font).width;
      glyphWidths[glyphIndex++] = glyphWidth;
      wordWidth += glyphWidth;
    }
    if (text && width + space + wordWidth > limit) finish();
    if (text) {
      text += " ";
      pdf += " ";
      width += space;
    }
    glyphIndex = 0;
    for (const character of word) {
      const glyphWidth = glyphWidths[glyphIndex++];
      if (width + glyphWidth > limit) finish();
      text += character;
      pdf += pdfGlyph(character, font);
      width += glyphWidth;
    }
  }
  finish();
  return lines;
}

export function fileBase(title: string): string {
  const slug = slugify(title);
  return slug || "contract";
}

export function layoutPdf(model: DocumentModel): PdfInstruction[][] {
  const pages: PdfInstruction[][] = [[]];
  let y = 64;

  function newPage() {
    pages.push([]);
    y = 64;
  }

  function need(height: number) {
    if (y + height > 780) newPage();
  }

  function addTextRow(
    row: { text: string; pdf: string; width: number },
    size: number,
    bold: boolean,
    align: "left" | "center" = "left",
    color = 20,
    baseline = y,
    fixedX?: number,
  ) {
    const x = fixedX ?? (align === "center" ? (PDF_PAGE.width - row.width) / 2 : MARGIN);
    pages[pages.length - 1]?.push({ kind: "text", ...row, size, bold, color, x, y: baseline });
  }

  function addBlock(value: string, size: number, bold: boolean, lineHeight: number, align: "left" | "center" = "left", color = 20) {
    const font = bold ? BOLD : REGULAR;
    for (const row of fitLine(value, font, size)) {
      need(lineHeight);
      addTextRow(row, size, bold, align, color);
      y += lineHeight;
    }
  }

  function addParagraph(value: string, bold = false) {
    addBlock(value, 12, bold, 17);
    y += 7;
  }

  addBlock(`${model.tpl.cat} · AGREEMENT`.toUpperCase(), 9, false, 13, "center", 140);
  y += 9;
  const titleRows = fitLine(model.title.toUpperCase(), BOLD, 19);
  for (const row of titleRows) {
    need(24);
    addTextRow(row, 19, true, "center");
    y += 24;
  }
  pages[pages.length - 1]?.push({ kind: "rect", x: PDF_PAGE.width / 2 - 22, y: y - 8, width: 44, height: 2.6 });
  y += 18;

  const opening = previewOpening(model);
  if (opening) {
    addParagraph(opening);
    addParagraph(`BETWEEN: ${model.pa || "[Party A]"} (“Party A”)`, true);
    addParagraph(`AND: ${model.pb || "[Party B]"} (“Party B”)`, true);
  }

  for (const section of sections(model)) {
    if (section.h) {
      need(30);
      addBlock(section.h, 12.5, true, 19);
    }
    if (section.p) addParagraph(section.p);
  }

  if (model.showSignatureLines !== false) {
    y += 20;
    need(90);
    const signatureY = y;
    const right = PDF_PAGE.width - MARGIN - 190;
    pages[pages.length - 1]?.push(
      { kind: "line", x1: MARGIN, y: signatureY, x2: MARGIN + 190 },
      { kind: "line", x1: right, y: signatureY, x2: right + 190 },
    );
    const firstParty = fitLine(model.pa || "Party A", REGULAR, 11.5)[0];
    const secondParty = fitLine(model.pb || "Party B", REGULAR, 11.5)[0];
    const signatureLabel = fitLine("Signature & date", REGULAR, 9.5)[0];
    if (firstParty) addTextRow(firstParty, 11.5, false, "left", 20, signatureY + 16, MARGIN);
    if (secondParty) addTextRow(secondParty, 11.5, false, "left", 20, signatureY + 16, right);
    if (signatureLabel) {
      const firstX = MARGIN;
      const secondX = right;
      pages[pages.length - 1]?.push(
        { kind: "text", ...signatureLabel, size: 9.5, bold: false, color: 140, x: firstX, y: signatureY + 30 },
        { kind: "text", ...signatureLabel, size: 9.5, bold: false, color: 140, x: secondX, y: signatureY + 30 },
      );
    }
  }

  const total = pages.length;
  pages.forEach((page, index) => {
    const text = `${model.title}  ·  Page ${index + 1} of ${total}`;
    const row = fitLine(text, REGULAR, 8.5)[0];
    if (row) page.push({ kind: "text", ...row, size: 8.5, bold: false, color: 150, x: (PDF_PAGE.width - row.width) / 2, y: 812 });
  });
  return pages;
}

export function buildPdf(model: DocumentModel): Uint8Array {
  return buildPdfInstructions(layoutPdf(model));
}

export function buildPdfLines(input: readonly PdfSourceLine[]): Uint8Array {
  const pages: PdfInstruction[][] = [[]];
  let y = 64;
  for (const source of input) {
    const bold = Boolean(source.bold);
    const font = bold ? BOLD : REGULAR;
    for (const row of fitLine(source.t, font, source.size)) {
      if (y + source.size > 780) {
        pages.push([]);
        y = 64;
      }
      if (row.text) pages[pages.length - 1]?.push({ kind: "text", ...row, size: source.size, bold, color: 20, x: MARGIN, y });
      y += 15.5;
    }
  }
  return buildPdfInstructions(pages);
}

function buildPdfInstructions(pages: PdfInstruction[][]): Uint8Array {
  const streams = pages.map((page) => page.map((instruction) => {
    if (instruction.kind === "rect") {
      const bottom = PDF_PAGE.height - instruction.y - instruction.height;
      return `q 1 0.302 0.051 rg ${instruction.x} ${bottom} ${instruction.width} ${instruction.height} re f Q\n`;
    }
    if (instruction.kind === "line") {
      const bottom = PDF_PAGE.height - instruction.y;
      return `q 0 G 0.75 w ${instruction.x1} ${bottom} m ${instruction.x2} ${bottom} l S Q\n`;
    }
    const font = instruction.bold ? "F2" : "F1";
    const gray = instruction.color / 255;
    const bottom = PDF_PAGE.height - instruction.y;
    return `q ${gray.toFixed(3)} g BT /${font} ${instruction.size} Tf ${instruction.x.toFixed(2)} ${bottom.toFixed(2)} Td (${instruction.pdf}) Tj ET Q\n`;
  }).join(""));
  const boldObject = 3 + streams.length * 2 + 1;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  const object = (number: number, body: string) => {
    offsets[number] = out.length;
    out += `${number} 0 obj\n${body}\nendobj\n`;
  };
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  const kids = streams.map((_, index) => `${4 + index * 2} 0 R`).join(" ");
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${streams.length} >>`);
  object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>");
  streams.forEach((content, index) => {
    const pageObject = 4 + index * 2;
    const contentObject = 5 + index * 2;
    object(
      pageObject,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE.width} ${PDF_PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 ${boldObject} 0 R >> >> /Contents ${contentObject} 0 R >>`,
    );
    offsets[contentObject] = out.length;
    out += `${contentObject} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`;
  });
  object(boldObject, "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>");
  const crossReferencePosition = out.length;
  const count = boldObject + 1;
  out += `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let number = 1; number < count; number += 1) {
    const offset = offsets[number] || 0;
    out += `${`0000000000${offset}`.slice(-10)} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${crossReferencePosition}\n%%EOF`;
  return new TextEncoder().encode(out);
}

