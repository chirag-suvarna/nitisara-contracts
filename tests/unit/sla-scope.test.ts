import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { detectGuards } from "../../src/lib/contracts/sla-intake/guards";
import { classifyScope, replaceSlaClarification, splitPlainScope, type ScopeLine } from "../../src/lib/contracts/sla-intake/scope";
import { isRecordCard, verifyRecordCard } from "../../src/lib/contracts/sla-intake/verify";

function jsonLines<T>(name: string): T[] {
  return readFileSync(new URL(`../../handover/eval/${name}`, import.meta.url), "utf8")
    .split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as T);
}

type GuardFixture = { id: string; text: string; expect: "yes" | "no" | "not_established"; pending?: boolean };
type ScopeFixture = {
  id: string;
  text: string;
  expect: "specific" | "vague";
  fee_unit?: string;
  category?: string;
  deliverables?: ScopeLine[];
};
type VerifierFixture = {
  id: string;
  messages: string[];
  card: { slots?: Record<string, unknown>; [key: string]: unknown };
  expect: "pass" | "reject";
  rules: string[];
};

for (const fixture of jsonLines<GuardFixture>("guards_cases.jsonl")) {
  test(`SLA guard detector ${fixture.id}`, () => {
    const result = detectGuards(fixture.text);
    assert.equal(result.state, fixture.expect);
    assert.equal(result.pending_term, fixture.pending ?? false);
  });
}

for (const fixture of jsonLines<ScopeFixture>("scope_state_cases.jsonl")) {
  test(`SLA scope classifier ${fixture.id}`, () => {
    const deliverables = fixture.deliverables?.length ? fixture.deliverables : splitPlainScope(fixture.text);
    assert.equal(classifyScope(deliverables, fixture.fee_unit ?? "month", fixture.category ?? null).state, fixture.expect);
  });
}

for (const fixture of jsonLines<VerifierFixture>("verifier_cases.jsonl")) {
  test(`SLA card verifier ${fixture.id}`, () => {
    const { slots, ...v3ToolCard } = fixture.card;
    assert.equal(isRecordCard(v3ToolCard), true);
    const result = verifyRecordCard(fixture.messages, v3ToolCard, slots);
    assert.equal(result.ok, fixture.expect === "pass", result.errors.join("; "));
    for (const rule of fixture.rules) {
      assert.equal([...result.errors, ...result.warnings].some((item) => item.startsWith(rule)), true, rule);
    }
  });
}

test("SLA record_card rejects model-supplied slots and unknown fields", () => {
  assert.equal(isRecordCard({ deliverables: [], slots: { payment_days: 30 } }), false);
  assert.equal(isRecordCard(JSON.parse('{"deliverables":[],"__proto__":{"approved":true}}')), false);
  assert.equal(isRecordCard({ deliverables: [{ src: "12 posts", text: "12 posts", kind: "video", extra: "invented" }] }), false);
  assert.equal(isRecordCard(Object.create({ deliverables: [] }) as unknown), false);
});

test("SLA verifier does not stitch a quote from two separate user messages", () => {
  const result = verifyRecordCard(["twelve posts", "every month"], {
    deliverables: [{ src: "twelve posts every month", text: "publish twelve posts every month", kind: "copy" }],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /V1/);
});

test("SLA pending guard wording never confirms deployment", () => {
  assert.deepEqual(detectGuards("We supply bouncers for events").state, "not_established");
  assert.equal(detectGuards("We supply bouncers for events").pending_term, true);
});

test("SLA clarification replaces its prior text when revisiting the quick-questions step", () => {
  const base = "12 social media posts each month";
  const first = replaceSlaClarification(base, "", "and a monthly report");
  assert.equal(first, "12 social media posts each month, and a monthly report");
  assert.equal(replaceSlaClarification(first, "and a monthly report", "and a monthly report"), first);
  assert.equal(replaceSlaClarification(first, "and a monthly report", "and 4 reels"), "12 social media posts each month, and 4 reels");
  assert.equal(replaceSlaClarification(first, "and a monthly report", ""), base);
});
