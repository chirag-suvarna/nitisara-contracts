import { sections } from "./document";
import { niceDate } from "./dates";
import type { DocumentModel } from "./types";

function rtfEscape(value: string): string {
  let out = "";
  const text = value.replace(/\r\n?/g, "\n");
  for (let index = 0; index < text.length; index += 1) {
    const ch = text.charAt(index);
    if (ch === "\\") {
      out += "\\\\";
      continue;
    }
    if (ch === "{") {
      out += "\\{";
      continue;
    }
    if (ch === "}") {
      out += "\\}";
      continue;
    }
    if (ch === "\n") {
      out += "\\line ";
      continue;
    }
    const code = text.charCodeAt(index);
    if (code > 127) {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    } else {
      out += ch;
    }
  }
  return out;
}

function paragraph(text: string, bold = false): string {
  const body = rtfEscape(text);
  return bold ? `\\b ${body}\\b0\\par ` : `${body}\\par `;
}

/** Word download is real RTF, not an HTML file renamed to .doc. */
export function buildRtf(model: DocumentModel): Uint8Array {
  const reviewed = !!(model.reviewedParsed && model.reviewedParsed.length);
  const parts: string[] = [
    "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Georgia;}}\\paperw11906\\paperh16838\\fs24 ",
    paragraph(`${model.tpl.cat} · AGREEMENT`),
    paragraph(model.title.toUpperCase(), true),
  ];
  if (!reviewed) {
    parts.push(
      paragraph(
        `This Agreement is entered into on ${niceDate(model.date) || "__________"} at ${model.city || "__________"}.`,
      ),
    );
    parts.push(paragraph(`BETWEEN: ${model.pa || "[Party A]"} (“Party A”)`, true));
    parts.push(paragraph(`AND: ${model.pb || "[Party B]"} (“Party B”)`, true));
  }
  for (const section of sections(model)) {
    if (section.h) parts.push(paragraph(section.h, true));
    if (section.p) parts.push(paragraph(section.p));
  }
  parts.push(
    paragraph("__________________________"),
    paragraph(model.pa || "Party A"),
    paragraph("Signature & date"),
    paragraph("__________________________"),
    paragraph(model.pb || "Party B"),
    paragraph("Signature & date"),
    "}",
  );
  return new TextEncoder().encode(parts.join(""));
}
