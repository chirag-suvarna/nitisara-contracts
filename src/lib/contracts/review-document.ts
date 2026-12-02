import { Schema, type MarkSpec, type Node, type NodeSpec } from "prosemirror-model";

import { niceDate } from "./dates";
import type { PublicContract } from "./records";
import type { Section } from "./types";

const block = (tag: string): NodeSpec => ({
  content: "text*",
  attrs: {
    align: { default: "left", validate(value: unknown) {
      if (value !== "left" && value !== "center" && value !== "right") throw new RangeError("Invalid alignment");
    } },
  },
  parseDOM: [{ tag, getAttrs: (element) => ({ align: element.style.textAlign === "center" || element.style.textAlign === "right" ? element.style.textAlign : "left" }) }],
  toDOM: (node) => [tag, node.attrs.align === "left" ? {} : { style: `text-align:${node.attrs.align}` }, 0],
});

const mark = (tag: string, alternate?: string): MarkSpec => ({
  parseDOM: [{ tag }, ...(alternate ? [{ tag: alternate }] : [])],
  toDOM: () => [tag, 0],
});

export const reviewSchema = new Schema({
  nodes: {
    doc: { content: "title block+" },
    title: block("h4"),
    paragraph: { ...block("p"), group: "block" },
    heading: { ...block("h5"), group: "block" },
    bullet_list: { group: "block", content: "list_item+", parseDOM: [{ tag: "ul" }], toDOM: () => ["ul", 0] },
    ordered_list: { group: "block", content: "list_item+", parseDOM: [{ tag: "ol" }], toDOM: () => ["ol", 0] },
    list_item: { content: "paragraph+", parseDOM: [{ tag: "li" }], toDOM: () => ["li", 0] },
    text: { group: "inline" },
  },
  marks: { bold: mark("strong", "b"), italic: mark("em", "i"), underline: mark("u"), strike: mark("s", "del") },
});

export const REVIEW_DOCUMENT_LIMIT = 60_000;

export function readReviewDocument(value: unknown): { json: string; title: string; sections: Section[] } | null {
  if (typeof value !== "string" || value.length > REVIEW_DOCUMENT_LIMIT) return null;
  try {
    const doc = reviewSchema.nodeFromJSON(JSON.parse(value));
    doc.check();
    if (doc.type !== reviewSchema.topNodeType) return null;
    const title = doc.firstChild!.textContent.trim();
    if (!title || title.length > 500) return null;
    const sections: Section[] = [];
    function paragraph(text: string) {
      const last = sections.at(-1);
      if (last?.h && !last.p) last.p = text;
      else sections.push({ h: "", p: text });
    }
    doc.forEach((node, _offset, index) => {
      if (!index) return;
      const text = node.textContent.trim();
      if (!text) return;
      if (node.type.name === "heading") sections.push({ h: text, p: "" });
      else if (node.type.name === "paragraph") paragraph(text);
      else node.forEach((item, _offset, i) => paragraph(
        (node.type.name === "ordered_list" ? `${i + 1}. ` : "• ") + item.textBetween(0, item.content.size, " "),
      ));
    });
    if (!sections.length || sections.length > 120 || sections.some(({ h, p }) => h.length > 4000 || p.length > 4000)) return null;
    const json = JSON.stringify(doc.toJSON());
    return json.length <= REVIEW_DOCUMENT_LIMIT ? { json, title, sections } : null;
  } catch {
    return null;
  }
}

export function initialReviewDocument(contract: PublicContract): Node {
  const stored = contract.review.draftDocument ?? contract.review.publishedDocument;
  if (stored) return reviewSchema.nodeFromJSON(JSON.parse(stored));
  const make = (type: string, text: string) => reviewSchema.node(type, null, text ? reviewSchema.text(text) : undefined);
  const nodes = [make("title", contract.title)];
  const clauses = contract.review.draft.length ? contract.review.draft : contract.sections;
  if (!contract.reviewed && clauses.every((section, i) => section.p === contract.sections[i]?.p && section.h === contract.sections[i]?.h)) {
    nodes.push(make("paragraph", `This Agreement is entered into on ${niceDate(contract.date) || "__________"} at ${contract.city || "__________"}.`));
    nodes.push(make("paragraph", `BETWEEN: ${contract.pa || "[Party A]"} (“Party A”)`));
    nodes.push(make("paragraph", `AND: ${contract.pb || "[Party B]"} (“Party B”)`));
  }
  for (const section of clauses) {
    if (section.h) nodes.push(make("heading", section.h));
    if (section.p) nodes.push(make("paragraph", section.p));
  }
  if (nodes.length === 1) nodes.push(make("paragraph", ""));
  return reviewSchema.node("doc", null, nodes);
}
