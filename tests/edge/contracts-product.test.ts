import assert from "node:assert/strict";
import test from "node:test";

import { checkoutRefusal, planCommandDecision, promoCommandDecision, quoteFromCatalog, templateDecision } from "../../src/lib/contracts/flows";
import { inputForContract } from "../../src/lib/contracts/saved-input";
import { LIMITS } from "../../src/lib/contracts/input";
import { blankReview } from "../../src/lib/contracts/review";
import type { PublicContract } from "../../src/lib/contracts/records";

test("product commands reject polluted objects before any catalog work", () => {
  const polluted = JSON.parse('{"__proto__":{"admin":true},"cycle":"monthly","code":""}') as unknown;
  assert.equal(quoteFromCatalog(polluted, "2026-11-16", "down").status, 400);
  assert.equal(checkoutRefusal(polluted).status, 400);

  const plan = JSON.parse('{"__proto__":{"admin":true},"action":"delete","key":"free"}') as unknown;
  assert.equal(planCommandDecision(plan).status, 400);

  const promo = JSON.parse('{"__proto__":{"admin":true},"action":"delete","code":"WELCOME10"}') as unknown;
  assert.equal(promoCommandDecision(promo, []).status, 400);

  const upload = JSON.parse('{"__proto__":{"admin":true},"name":"Upload","text":"Intro\\n\\nOne\\n\\nTwo"}') as unknown;
  const decided = templateDecision(upload);
  assert.equal(decided.status, 400);
  if (decided.status === 400) assert.equal(decided.body.error, "invalid_body");
});

test("a dollar key cannot delete a plan, and a blank promo code is refused", () => {
  assert.equal(planCommandDecision({ action: "delete", key: "$where" }).status, 400);
  assert.equal(planCommandDecision({ action: "delete", key: "team.admin" }).status, 400);
  assert.equal(promoCommandDecision({ action: "delete", code: "   " }, []).status, 400);
});

test("extra clauses past the cap are dropped before a later oversized clause is judged", () => {
  const blocks = ["Short introduction."];
  for (let index = 0; index < LIMITS.sections; index += 1) blocks.push(`Clause ${index} stays short.`);
  blocks.push("x".repeat(LIMITS.notes + 1));
  const decided = templateDecision({ name: "Upload", text: blocks.join("\n\n") });
  assert.equal(decided.status, 200);
  if (decided.status === 200) {
    assert.equal(decided.template.clauses.length, LIMITS.sections);
    assert.equal(decided.template.clauses.some((clause) => clause.length > LIMITS.notes), false);
  }
});

test("uploaded question definitions refuse ambiguous anchors and invalid choices", () => {
  const build = { name: "Draft", text: "Deliver to Mumbai.\n\nComplete the work on time." };
  const field = { id: "city", text: "Mumbai", para: 0, start: 11, end: 17, question: "Where should we deliver?", type: "text" };
  assert.equal(templateDecision({ ...build, fields: [field] }).status, 200);
  for (const fields of [
    [{ ...field, start: 0 }],
    [{ ...field, para: 1 }],
    [{ ...field, question: " " }],
    [{ ...field, id: "city.name" }],
    [{ ...field, type: "markdown" }],
    [{ ...field, type: "dropdown", options: ["Mumbai", " Mumbai "] }],
    [field, { ...field, id: "destination" }],
  ]) {
    assert.deepEqual(templateDecision({ ...build, fields }), { status: 400, body: { error: "invalid_template_fields" } });
  }
});

test("advisor sections win over an uploaded payload", () => {
  const reviewed = [{ h: "Advisor", p: "Use this wording." }];
  const source: PublicContract = {
    id: "c1",
    title: "Uploaded",
    templateId: "missing-template",
    templateName: "Uploaded",
    createdAt: "2026-11-16T00:00:00.000Z",
    pa: "A",
    pb: "B",
    date: "",
    term: "",
    amount: "",
    city: "",
    extra: "",
    notes: "",
    opts: { conf: true, term: true, disp: true },
    custom: { note: "kept" },
    sections: [{ h: "Original", p: "Draft" }],
    reviewed,
    review: blankReview(),
    fileStored: false,
  };
  const input = inputForContract(source, { name: "Uploaded", intro: "Intro", clauses: ["One", "Two"] });
  assert.deepEqual(input.reviewed, reviewed);
  assert.equal(input.custom.note, "kept");
});
