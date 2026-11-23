function collapseWhitespace(value: string): string {
  let out = "";
  let space = false;
  for (const ch of value) {
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
      space = true;
    } else {
      if (space && out) out += " ";
      space = false;
      out += ch;
    }
  }
  return out.trim();
}

function stripMarker(line: string): string {
  let index = 0;
  while (index < line.length && (line[index] === " " || line[index] === "\t")) index += 1;
  const rest = line.slice(index);
  if (rest.startsWith("-") || rest.startsWith("*") || rest.startsWith("•")) {
    return rest.slice(1).trim();
  }
  let digits = 0;
  while (digits < rest.length && rest.charCodeAt(digits) >= 48 && rest.charCodeAt(digits) <= 57) digits += 1;
  if (digits > 0 && (rest[digits] === "." || rest[digits] === ")")) {
    return rest.slice(digits + 1).trim();
  }
  return rest.trim();
}

export function parseTemplateText(text: string): string[] {
  const normalized = String(text || "").replace(/\r\n?/g, "\n");
  const blocks = normalized
    .split(/\n\s*\n/)
    .map((block) => collapseWhitespace(block))
    .filter(Boolean);
  if (blocks.length < 2) {
    const lines = normalized
      .split("\n")
      .map((line) => stripMarker(line))
      .filter(Boolean);
    if (lines.length > blocks.length) return lines;
  }
  return blocks;
}

export function templateFromText(
  _name: string,
  text: string,
): { intro: string; clauses: string[] } | null {
  const blocks = parseTemplateText(text);
  if (blocks.length < 2) return null;
  return { intro: blocks[0] ?? "", clauses: blocks.slice(1) };
}
import type { ClauseField } from "./types";


export function reanchorClauseFields(
  fields: readonly ClauseField[],
  previous: readonly string[],
  next: readonly string[],
): ClauseField[] {
  if (previous.length === next.length && previous.every((text, index) => next[index] === text)) return [...fields];
  const moved: ClauseField[] = [];
  for (const field of fields) {
    const paragraph = previous[field.para];
    const para = next.indexOf(paragraph);
    if (para >= 0 && next.lastIndexOf(paragraph) === para && previous.indexOf(paragraph) === previous.lastIndexOf(paragraph)) {
      moved.push({ ...field, para });
      continue;
    }
    const oldMatches = occurrences(previous, field.text);
    const newMatches = occurrences(next, field.text);
    const oldMatch = oldMatches.next().value;
    const newMatch = newMatches.next().value;
    if (oldMatch && newMatch && oldMatches.next().done && newMatches.next().done) moved.push({ ...field, ...newMatch });
  }
  return moved.filter((field) => !moved.some((other) => other.id !== field.id && other.para === field.para
    && field.start < other.end && field.end > other.start));
}

export function* occurrences(paragraphs: readonly string[], text: string): Generator<Pick<ClauseField, "para" | "start" | "end">, void> {
  if (!text) return;
  for (const [para, paragraph] of paragraphs.entries()) {
    for (let start = paragraph.indexOf(text); start >= 0; start = paragraph.indexOf(text, start + 1)) {
      yield { para, start, end: start + text.length };
    }
  }
}
