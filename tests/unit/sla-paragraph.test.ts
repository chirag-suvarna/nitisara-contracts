import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeWhatsApp,
  numDays,
  numMonths,
  onsiteRead,
  parseINR,
  readSlaParagraph,
  termRead,
  unitRead,
  type BlankAnswer,
  type SlaBlankId,
} from "../../src/lib/contracts/sla-intake/paragraph";

function typed(raw: string): BlankAnswer { return { raw, method: "typed" }; }
function chip(raw: string): BlankAnswer { return { raw, method: "chip" }; }
function unsure(raw = "Not sure"): BlankAnswer { return { raw, method: "not_sure" }; }

function paragraph(): Record<SlaBlankId, BlankAnswer> {
  return {
    user_city: typed("  Navi Mumbai  "),
    service_description: typed("12 posts and 4 reels a month"),
    exclusions: typed("Advertising spend"),
    onsite: chip("at their premises"),
    fee_amount: typed("₹ 1.5 lakh"),
    fee_unit: chip("month"),
    payment_days: chip("within 30 days of invoice"),
    initial_term_months: chip("12 months"),
    termination_notice_days: chip("60 days' notice"),
  };
}

test("the handover's amount, duration, period and place readers preserve their conversions", () => {
  assert.equal(parseINR("₹ 1.5 lakh"), 150_000);
  assert.equal(parseINR("Rs.75,000"), 75_000);
  assert.equal(parseINR("2cr"), 20_000_000);
  assert.equal(parseINR("75000"), 75_000);
  assert.equal(parseINR("1e5"), null);
  assert.equal(parseINR("0"), null);
  assert.equal(parseINR("-75k"), null);
  assert.equal(numDays("within 2 weeks of invoice"), 14);
  assert.equal(numDays("1 month notice"), 30);
  assert.equal(numDays("whenever both agree"), null);
  assert.equal(numMonths("2 years"), 24);
  assert.equal(termRead("Until ended by notice"), "until_terminated");
  assert.equal(numMonths("1.5 yr"), 18);
  assert.equal(numMonths("whenever both agree"), null);
  assert.deepEqual(unitRead("each quarter"), { unit: "year", factor: 4 });
  assert.deepEqual(unitRead("per week"), { unit: "year", factor: 52 });
  assert.deepEqual(unitRead("per video"), { unit: "milestone", factor: 1 });
  assert.equal(unitRead("when we agree"), null);
  assert.equal(onsiteRead("at their premises", "provider"), true);
  assert.equal(onsiteRead("at our premises", "customer"), true);
  assert.equal(onsiteRead("at our own place", "provider"), false);
  assert.equal(onsiteRead("at their site", "customer"), false);
  assert.equal(onsiteRead("at provider site", "provider"), false);
  assert.equal(onsiteRead("at our site", "customer"), true);
  assert.equal(onsiteRead("both at our premises and on-site", "provider"), true);
  assert.equal(onsiteRead("at our premises and on-site", "provider"), true);
  assert.equal(onsiteRead("on-site at our premises", "provider"), false);
  assert.equal(onsiteRead("at our premises", "provider"), false);
  assert.equal(onsiteRead("online", "customer"), false);
  assert.equal(onsiteRead("whenever we agree", "provider"), null);
  assert.equal(onsiteRead("website build", "provider"), null);
});

test("all nine blanks retain raw text and explicitly stated values", () => {
  const result = readSlaParagraph(paragraph(), "provider");
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const { slots, openTerms, unreadable, normalizedFeeAmount } = result.paragraph;
  assert.deepEqual(Object.keys(slots), [
    "user_city", "service_description", "exclusions", "onsite", "fee_amount", "fee_unit",
    "payment_days", "initial_term_months", "termination_notice_days",
  ]);
  assert.equal(slots.user_city.raw, "  Navi Mumbai  ");
  assert.equal(slots.user_city.value, "  Navi Mumbai  ");
  assert.equal(slots.service_description.value, "12 posts and 4 reels a month");
  assert.equal(slots.exclusions.value, "Advertising spend");
  assert.equal(slots.onsite.value, true);
  assert.equal(slots.fee_amount.raw, "₹ 1.5 lakh");
  assert.equal(slots.fee_amount.value, 150_000);
  assert.equal(slots.fee_unit.value, "month");
  assert.equal(slots.payment_days.value, 30);
  assert.equal(slots.initial_term_months.value, 12);
  assert.equal(slots.termination_notice_days.value, 60);
  assert.ok(Object.values(slots).every((slot) => slot.provenance === "stated"));
  assert.equal(normalizedFeeAmount, 150_000);
  assert.deepEqual(openTerms, []);
  assert.deepEqual(unreadable, []);
});

test("quarterly and weekly typed fees normalize only when the period is readable", () => {
  const quarterly = paragraph();
  quarterly.fee_amount = typed("75k");
  quarterly.fee_unit = typed("every quarter");
  const first = readSlaParagraph(quarterly, "provider");
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.paragraph.slots.fee_unit.value, "year");
    assert.equal(first.paragraph.slots.fee_unit.raw, "every quarter");
    assert.equal(first.paragraph.feeMultiplier, 4);
    assert.equal(first.paragraph.normalizedFeeAmount, 300_000);
  }
  quarterly.fee_unit = typed("per week");
  const second = readSlaParagraph(quarterly, "provider");
  assert.equal(second.ok, true);
  if (second.ok) assert.equal(second.paragraph.normalizedFeeAmount, 3_900_000);
  quarterly.fee_unit = typed("whenever agreed");
  const third = readSlaParagraph(quarterly, "provider");
  assert.equal(third.ok, true);
  if (third.ok) {
    assert.equal(third.paragraph.normalizedFeeAmount, null);
    assert.equal(third.paragraph.slots.fee_unit.provenance, "open");
    assert.deepEqual(third.paragraph.openTerms, ["fee_unit"]);
    assert.deepEqual(third.paragraph.unreadable, ["fee_unit"]);
  }
});

test("not-sure terms remain open until the second card tick accepts only three proposals", () => {
  const answers = paragraph();
  answers.exclusions = unsure("Not sure yet");
  answers.payment_days = unsure();
  answers.initial_term_months = unsure();
  answers.termination_notice_days = unsure();
  const before = readSlaParagraph(answers, "provider");
  assert.equal(before.ok, true);
  if (!before.ok) return;
  assert.deepEqual(before.paragraph.openTerms, [
    "exclusions", "payment_days", "initial_term_months", "termination_notice_days",
  ]);
  assert.equal(before.paragraph.slots.payment_days.provenance, "open");
  assert.equal(before.paragraph.slots.payment_days.value, null);
  assert.equal(before.paragraph.slots.payment_days.proposedValue, 30);
  assert.equal(before.paragraph.slots.initial_term_months.proposedValue, 12);
  assert.equal(before.paragraph.slots.termination_notice_days.proposedValue, 60);
  const accepted = readSlaParagraph(answers, "provider", true);
  assert.equal(accepted.ok, true);
  if (!accepted.ok) return;
  assert.deepEqual(accepted.paragraph.openTerms, ["exclusions"]);
  assert.equal(accepted.paragraph.slots.exclusions.provenance, "open");
  assert.equal(accepted.paragraph.slots.exclusions.value, null);
  for (const [id, expected] of [
    ["payment_days", 30], ["initial_term_months", 12], ["termination_notice_days", 60],
  ] as const) {
    assert.equal(accepted.paragraph.slots[id].raw, "Not sure");
    assert.equal(accepted.paragraph.slots[id].value, expected);
    assert.equal(accepted.paragraph.slots[id].provenance, "proposed");
  }
});

test("unreadable typed answers stay open even after accepting standard proposals", () => {
  const answers = paragraph();
  answers.onsite = typed("somewhere we decide later");
  answers.payment_days = typed("on a date we agree");
  answers.termination_notice_days = typed("whenever we both agree");
  const result = readSlaParagraph(answers, "customer", true);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.paragraph.slots.onsite.provenance, "open");
  assert.equal(result.paragraph.slots.onsite.raw, "somewhere we decide later");
  assert.equal(result.paragraph.slots.payment_days.value, null);
  assert.equal(result.paragraph.slots.payment_days.proposedValue, undefined);
  assert.equal(result.paragraph.slots.termination_notice_days.raw, "whenever we both agree");
  assert.deepEqual(result.paragraph.openTerms, ["onsite", "payment_days", "termination_notice_days"]);
  assert.deepEqual(result.paragraph.unreadable, ["onsite", "payment_days", "termination_notice_days"]);
});

test("invalid or incomplete paragraph data is refused before it can become an amount or a fact", () => {
  const answers = paragraph();
  answers.fee_amount = typed("around a lakh maybe");
  assert.deepEqual(readSlaParagraph(answers, "provider"), { ok: false, field: "fee_amount", error: "invalid_amount" });
  answers.fee_amount = typed("75k");
  answers.service_description = typed(" ");
  assert.deepEqual(readSlaParagraph(answers, "provider"), { ok: false, field: "service_description", error: "incomplete" });
  answers.service_description = typed("x".repeat(601));
  assert.deepEqual(readSlaParagraph(answers, "provider"), { ok: false, field: "service_description", error: "invalid_input" });
  answers.service_description = typed("12 posts monthly");
  answers.onsite = unsure();
  assert.deepEqual(readSlaParagraph(answers, "provider"), { ok: false, field: "onsite", error: "invalid_input" });
  answers.onsite = chip("online");
  assert.deepEqual(readSlaParagraph(answers, "unknown"), { ok: false, field: null, error: "invalid_input" });
  const polluted = JSON.parse(JSON.stringify(answers)) as Record<string, unknown>;
  polluted.__proto__ = { admin: true };
  assert.deepEqual(readSlaParagraph(polluted, "provider"), { ok: false, field: null, error: "invalid_input" });
});

test("WhatsApp normalization accepts Indian forms without trimming a valid ten-digit 91 prefix", () => {
  assert.equal(normalizeWhatsApp("+91-98765 43210"), "9876543210");
  assert.equal(normalizeWhatsApp("09876543210"), "9876543210");
  assert.equal(normalizeWhatsApp("9198765432"), "9198765432");
  assert.equal(normalizeWhatsApp("5987654321"), null);
  assert.equal(normalizeWhatsApp("++91 9876543210"), null);
  assert.equal(normalizeWhatsApp("91 09876543210"), null);
});
