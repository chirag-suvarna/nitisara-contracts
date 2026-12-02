import assert from "node:assert/strict";
import test from "node:test";

import { storageChoice } from "../../src/lib/contracts/access";
import { documentFromInput } from "../../src/lib/contracts/assemble";
import { builtinCatalog, applyReview, checkoutRefusal, generationGate, generationStatus, quoteFromCatalog, planCommandDecision, promoCommandDecision, renderFile, renderSavedFile, templateDecision } from "../../src/lib/contracts/flows";
import { sections } from "../../src/lib/contracts/document";
import { documentForSavedContract, inputForContract } from "../../src/lib/contracts/saved-input";
import { EMPTY_PROMO_REASON } from "../../src/lib/contracts/checkout";
import { clauseAnswerError, LIMITS, readGenerateInput, readSavedFileRequest } from "../../src/lib/contracts/input";
import { reanchorClauseFields } from "../../src/lib/contracts/parse-template";
import { BUILTIN_PLANS } from "../../src/lib/contracts/plans";
import { blankReview } from "../../src/lib/contracts/review";
import type { PublicContract } from "../../src/lib/contracts/records";
import type { ClauseField, Section } from "../../src/lib/contracts/types";

const TODAY = "2026-11-16";
const FREE = BUILTIN_PLANS[0] ?? null;

test("uploaded questions replace only the marked occurrence in previews and files", () => {
  const text = "Mumbai is our registered office. The meeting is in Mumbai. Contact {{Party A}}.\n\nNotify the other party.";
  const start = text.lastIndexOf("Mumbai");
  const result = templateDecision({
    name: "Meeting Agreement",
    text,
    fields: [{ id: "place", text: "Mumbai", para: 0, start, end: start + 6, question: "Where is the meeting?", type: "text", required: true }],
    settings: { cat: "Business", pa: "Organizer" },
  });
  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  const payload = { templateId: "guest-123", pa: "Alice", custom: { place: "Pune {{City}}" }, city: "Delhi", uploaded: result.template };
  const input = readGenerateInput(payload);
  assert.ok(input);
  const model = documentFromInput(input);
  assert.equal(model.tpl.pa, "Organizer");
  assert.equal(sections(model)[0]?.p, "Mumbai is our registered office. The meeting is in Pune {{City}}. Contact Alice.");
  for (const format of ["pdf", "rtf"] as const) {
    const file = renderFile({ ...payload, format });
    assert.ok(file.ok);
    if (format === "rtf") assert.match(new TextDecoder().decode(file.bytes), /meeting is in Pune/);
  }
  assert.deepEqual(renderFile({ ...payload, custom: {} }), { ok: false, error: "invalid_body" });
});

test("edited wording preserves unique anchors and drops ambiguous repeated wording", () => {
  const base: ClauseField = { id: "where", text: "Mumbai", para: 0, start: 0, end: 6, question: "Where?", type: "text" };
  assert.deepEqual(reanchorClauseFields([base], ["Mumbai."], ["Intro.", "The venue is Mumbai."]), [
    { ...base, para: 1, start: 13, end: 19 },
  ]);
  assert.deepEqual(reanchorClauseFields([base], ["Mumbai."], ["Mumbai and Mumbai."]), []);
  assert.deepEqual(reanchorClauseFields([base], ["Mumbai is listed twice: Mumbai."], ["Intro.", "Mumbai is listed twice: Mumbai."]), [
    { ...base, para: 1 },
  ]);
});

test("answer validation applies to optional typed values and required choice fields", () => {
  const base: ClauseField = { id: "answer", text: "placeholder", para: 0, start: 0, end: 11, question: "Answer?", type: "text" };
  assert.equal(clauseAnswerError({ ...base, type: "number" }, "-.3"), "");
  assert.match(clauseAnswerError({ ...base, type: "number" }, "three"), /number/);
  assert.equal(clauseAnswerError({ ...base, type: "amount" }, "₹1,000.50"), "");
  assert.equal(clauseAnswerError({ ...base, type: "date" }, "2028-02-29"), "");
  assert.match(clauseAnswerError({ ...base, type: "date" }, "2025-02-29"), /date/);
  assert.match(clauseAnswerError({ ...base, type: "email" }, "wrong"), /email/);
  assert.equal(clauseAnswerError({ ...base, type: "phone" }, "+91 12345678"), "");
  assert.equal(clauseAnswerError({ ...base, type: "yesno" }, "No"), "");
  assert.match(clauseAnswerError({ ...base, type: "radio", options: ["One", "Two"], required: true }, ""), /Answer/);
  assert.match(clauseAnswerError({ ...base, type: "dropdown", options: ["One", "Two"] }, "Three"), /listed/);
});

test("the generator and saved-copy download bodies accept explicit null options", () => {
  const input = inputForContract(contract());
  const body: unknown = JSON.parse(JSON.stringify(input));
  assert.deepEqual(readGenerateInput(body)?.reviewed, null);
  assert.deepEqual(readGenerateInput(body)?.uploaded, null);
  assert.equal(renderFile(body).ok, true);
  assert.equal(renderFile({ ...input, format: "rtf" }).ok, true);
  assert.equal(readGenerateInput({ ...input, reviewed: false }), null);
  assert.equal(readGenerateInput({ ...input, uploaded: [] }), null);
});

function contract(overrides: Partial<PublicContract> = {}): PublicContract {
  return {
    id: "c1",
    title: "Service Level Agreement",
    templateId: "service-level-agreement",
    templateName: "Service Level Agreement",
    createdAt: "2026-11-16T00:00:00.000Z",
    pa: "",
    pb: "",
    date: "",
    term: "12 months",
    amount: "",
    city: "",
    extra: "",
    notes: "",
    opts: { conf: true, term: true, disp: true },
    custom: {},
    sections: [{ h: "1. Duties", p: "The parties keep the information private." }],
    reviewed: null,
    review: blankReview(),
    fileStored: false,
    ...overrides,
  };
}

test("saved downloads select original wording or advisor wording explicitly", () => {
  const source = contract({ reviewed: [{ h: "Advisor review", p: "Approved wording." }] });
  const originalPreview = documentForSavedContract(source, "original");
  const reviewedPreview = documentForSavedContract(source, "reviewed");
  assert.ok(originalPreview && reviewedPreview);
  assert.deepEqual(sections(originalPreview), source.sections);
  assert.deepEqual(sections(reviewedPreview), source.reviewed);
  const original = renderSavedFile(source, "pdf", "original");
  assert.ok(original.ok);
  const originalText = new TextDecoder().decode(original.bytes);
  assert.match(originalText, /The parties keep the information private\./);
  assert.match(originalText, /This Agreement is entered into on/);
  assert.doesNotMatch(originalText, /Approved wording/);
  const reviewed = renderSavedFile(source, "rtf", "reviewed");
  assert.ok(reviewed.ok);
  const reviewedText = new TextDecoder().decode(reviewed.bytes);
  assert.match(reviewedText, /Approved wording/);
  assert.doesNotMatch(reviewedText, /The parties keep the information private\./);
  assert.deepEqual(renderSavedFile(contract(), "pdf", "reviewed"), { ok: false, error: "not_found" });
});

test("saved file request requires a safe ID, format, and explicit version", () => {
  const selected = { contractId: "c1", format: "pdf", version: "original" };
  assert.deepEqual(readSavedFileRequest(selected), selected);
  assert.equal(readSavedFileRequest({ templateId: "nda" }), undefined);
  assert.equal(readSavedFileRequest({ ...selected, contractId: "" }), null);
  assert.equal(readSavedFileRequest({ ...selected, contractId: "c1/another" }), null);
  assert.equal(readSavedFileRequest({ ...selected, format: "zip" }), null);
  assert.equal(readSavedFileRequest({ ...selected, version: undefined }), null);
});

test("quote uses builtins when the store is off and refuses when the catalog is down", () => {
  const invalid = quoteFromCatalog({ cycle: "weekly", code: "" }, TODAY, "down");
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body, { error: "invalid_body" });

  const down = quoteFromCatalog({ cycle: "monthly", code: "" }, TODAY, "down");
  assert.equal(down.status, 503);
  assert.deepEqual(down.body, { error: "store_unavailable" });

  const empty = quoteFromCatalog({ cycle: "monthly", code: "" }, TODAY, builtinCatalog());
  assert.equal(empty.status, 200);
  if (empty.status !== 200) return;
  assert.equal(empty.body.ok, false);
  assert.equal(empty.body.reason, EMPTY_PROMO_REASON);
  assert.equal(empty.body.stored, false);
  assert.equal(empty.body.planKey, "pro");
  assert.equal(empty.body.due, 499);
  assert.equal(empty.body.discount, 0);
});

test("checkout refusal never returns a plan", () => {
  const refused = checkoutRefusal({ cycle: "monthly", code: "" });
  assert.equal(refused.status, 503);
  assert.deepEqual(refused.body, { error: "payments_unavailable" });
  assert.equal(Object.hasOwn(refused.body, "plan"), false);
});

test("plan and promo commands keep builtins and accept unknown deletes", () => {
  const builtin = planCommandDecision({ action: "delete", key: "free" });
  assert.equal(builtin.status, 403);
  if (builtin.status === 403) assert.deepEqual(builtin.body, { error: "builtin_plan" });

  const extra = planCommandDecision({ action: "delete", key: "team" });
  assert.equal(extra.status, 200);
  if (extra.status === 200) assert.deepEqual(extra.command, { action: "delete", key: "team" });

  const bad = planCommandDecision({ action: "rename", key: "team" });
  assert.equal(bad.status, 400);

  const welcome = promoCommandDecision({ action: "delete", code: "WELCOME10" }, []);
  assert.equal(welcome.status, 403);
  if (welcome.status === 403) assert.deepEqual(welcome.body, { error: "builtin_promo" });

  const custom = promoCommandDecision({ action: "delete", code: "SAVE20" }, []);
  assert.equal(custom.status, 200);
  if (custom.status === 200) assert.deepEqual(custom.command, { action: "delete", code: "SAVE20" });
});

test("generation asks for a profile before account or storage checks", () => {
  assert.equal(
    generationGate({
      profileComplete: false,
      acct: "blocked",
      plan: FREE,
      used: 5,
      storage: storageChoice(true, false),
    }),
    "profile_required",
  );
  assert.equal(generationStatus("account_inactive"), 403);
  assert.equal(generationStatus("storage_unavailable"), 503);
  assert.equal(generationStatus("quota"), 409);
  assert.equal(generationStatus("profile_required"), 409);
});

test("an unpaid review request stays locked", () => {
  const result = applyReview({
    action: "request",
    isOwner: true,
    isAdmin: false,
    paid: false,
    state: blankReview(),
    sections: null,
    note: "",
    nowIso: "2026-11-16T00:00:00.000Z",
    fallback: [{ h: "1. Duties", p: "Keep it private." }],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 403);
  assert.equal(result.error, "advisor_locked");
});

test("only a requested review can be published with the advisor's latest changes", () => {
  const nowIso = "2026-11-16T00:00:00.000Z";
  const fallback = [{ h: "Terms", p: "Original wording" }];
  const sections = [{ h: "Terms", p: "Advisor wording" }];
  const action = { action: "mark" as const, isOwner: false, isAdmin: true, paid: false, sections, note: "Updated", nowIso, fallback };
  assert.deepEqual(applyReview({ ...action, state: blankReview() }), { ok: false, status: 409, error: "review_state" });
  const requested = applyReview({ ...action, action: "request", isOwner: true, paid: true, state: blankReview() });
  assert.equal(requested.ok, true);
  if (!requested.ok) return;
  const published = applyReview({ ...action, state: requested.state });
  assert.equal(published.ok, true);
  if (!published.ok) return;
  assert.equal(published.state.status, "reviewed");
  assert.deepEqual(published.state.reviewed, sections);
  assert.equal(published.state.note, "Updated");
  assert.deepEqual(fallback, [{ h: "Terms", p: "Original wording" }]);
});

test("publishing a saved advisor draft uses its edited title in the export and after reopen", () => {
  const source = contract();
  const context = {
    isOwner: false,
    isAdmin: true,
    paid: false,
    sections: null,
    note: "Reviewed",
    nowIso: "2026-11-16T00:00:00.000Z",
    fallback: source.sections,
  };
  const document = JSON.stringify({
    type: "doc",
    content: [
      { type: "title", content: [{ type: "text", text: "Updated Agreement" }] },
      { type: "paragraph", content: [{ type: "text", text: "Updated obligations." }] },
    ],
  });
  const saved = applyReview({
    ...context,
    action: "save",
    document,
    state: { ...source.review, status: "pending", requestedAt: context.nowIso },
  });
  assert.ok(saved.ok);
  const published = applyReview({ ...context, action: "mark", state: saved.state });
  assert.ok(published.ok);
  assert.equal(published.state.publishedTitle, "Updated Agreement");
  assert.deepEqual(published.state.reviewed, [{ h: "", p: "Updated obligations." }]);

  const file = renderSavedFile(
    { ...source, review: published.state, reviewed: published.state.reviewed },
    "rtf",
    "reviewed",
  );
  assert.ok(file.ok);
  assert.match(new TextDecoder().decode(file.bytes), /UPDATED AGREEMENT/);

  const reopened = applyReview({ ...context, action: "reopen", state: published.state });
  assert.ok(reopened.ok);
  assert.equal(reopened.state.draftDocument, saved.state.draftDocument);
});

test("template upload slices past 80 clauses and still rejects an oversized clause", () => {
  const blocks = ["Short introduction."];
  for (let index = 0; index < 81; index += 1) blocks.push(`Clause ${index} stays short.`);
  const sliced = templateDecision({ name: "Upload", text: blocks.join("\n\n") });
  assert.equal(sliced.status, 200);
  if (sliced.status === 200) assert.equal(sliced.template.clauses.length, LIMITS.sections);

  const oversized = templateDecision({
    name: "Upload",
    text: `Short introduction.\n\n${"x".repeat(LIMITS.notes + 1)}`,
  });
  assert.equal(oversized.status, 400);
  if (oversized.status === 400) assert.equal(oversized.body.error, "invalid_template");
});

test("saved contracts rebuild a download without putting risks in the file", () => {
  const known = inputForContract(contract());
  assert.equal(known.reviewed, null);
  assert.equal(known.templateId, "service-level-agreement");

  const custom = inputForContract(contract({ templateId: "custom" }));
  assert.equal(custom.reviewed, null);

  const reviewed: Section[] = [{ h: "Reviewed", p: "Advisor text" }];
  const advisor = inputForContract(contract({ templateId: "missing-template", reviewed }));
  assert.deepEqual(advisor.reviewed, reviewed);

  const unknown = inputForContract(contract({ templateId: "missing-template" }));
  assert.deepEqual(unknown.reviewed, contract().sections);

  const uploaded = inputForContract(contract({ templateId: "missing-template" }), {
    name: "Uploaded",
    intro: "Intro",
    clauses: ["One", "Two"],
  });
  assert.equal(uploaded.reviewed, null);
  assert.equal(uploaded.uploaded?.name, "Uploaded");

  const pdf = renderFile({ format: "pdf", templateId: "nda", title: "Mutual NDA" });
  assert.equal(pdf.ok, true);
  if (!pdf.ok) return;
  const pdfText = new TextDecoder().decode(pdf.bytes);
  assert.equal(pdfText.includes("not legal advice"), false);
  assert.equal(pdfText.startsWith("%PDF-1.4"), true);

  const rtf = renderFile({ format: "rtf", templateId: "nda", title: "Mutual NDA" });
  assert.equal(rtf.ok, true);
  if (!rtf.ok) return;
  const rtfText = new TextDecoder().decode(rtf.bytes);
  assert.equal(rtfText.includes("not legal advice"), false);
  assert.equal(rtfText.startsWith("{\\rtf1"), true);
  assert.equal(rtf.filename.endsWith(".rtf"), true);
});
