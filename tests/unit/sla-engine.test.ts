import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  deriveSlaFacts,
  evaluateSlaEngine,
  readSlaEngineAnswers,
  SLA_RISK_COUNT,
  slaInr,
  type SlaEngineAnswers,
  type SlaRisk,
} from "../../src/lib/contracts/sla-intake/engine";

type Golden = { answers: SlaEngineAnswers; free_three: string[]; ranked: SlaRisk[] };
function golden(name: string): Golden {
  const file = path.join(process.cwd(), "buildpack", "fixtures", "golden", `free_screen_${name}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as Golden;
}

test("all 38 pack risks and the three Python golden screens match exactly", () => {
  assert.equal(SLA_RISK_COUNT, 38);
  for (const name of ["agency", "facility", "saas"]) {
    const fixture = golden(name);
    const result = evaluateSlaEngine(fixture.answers);
    assert.ok(result, name);
    assert.deepEqual(result.free_three, fixture.free_three, `${name} free three`);
    // The golden screens predate conduct-slot metadata; compare the stable ranked risk contract.
    const stable = (risk: SlaRisk) => {
      const { slot: _slot, slot_state: _slotState, ...entry } = risk;
      return entry;
    };
    assert.deepEqual(result.ranked.map(stable), fixture.ranked.map(stable), `${name} full ranked wording`);
  }
});

test("the v3 RL2-13 scope-state change is explicit and off by default", () => {
  const answers = { ...golden("agency").answers, scope_state: "specific" as const };
  const legacy = evaluateSlaEngine(answers);
  const v3 = evaluateSlaEngine(answers, {}, { enableV3ScopeState: true });
  assert.ok(legacy && v3);
  assert.equal(legacy.facts.scope_short, true);
  assert.equal(v3.facts.scope_short, false);
  assert.ok(legacy.ranked.some((risk) => risk.id === "RL2-13"));
  assert.ok(!v3.ranked.some((risk) => risk.id === "RL2-13"));
  assert.deepEqual(v3.free_three, legacy.free_three);
  assert.equal(deriveSlaFacts(answers).scope_short, true);
});

test("conduct answers change only slot state and authored wording", () => {
  const base = golden("agency").answers;
  const unknown = evaluateSlaEngine(base);
  const confirmed = evaluateSlaEngine(base, { extra_work_agreed_how: "call_whatsapp" });
  const contradicted = evaluateSlaEngine(base, { extra_work_agreed_how: "email_with_price" });
  assert.ok(unknown && confirmed && contradicted);
  const find = (items: SlaRisk[]) => items.find((risk) => risk.id === "RL2-13");
  assert.equal(find(unknown.ranked)?.slot_state, "unknown");
  assert.equal(find(confirmed.ranked)?.slot_state, "confirmed");
  assert.equal(find(contradicted.ranked)?.slot_state, "contradicted");
  assert.notEqual(find(confirmed.ranked)?.text, find(unknown.ranked)?.text);
  assert.notEqual(find(contradicted.ranked)?.text, find(unknown.ranked)?.text);
  assert.deepEqual(confirmed.free_three, unknown.free_three);
});

test("untrusted answer shapes and unsupported slot values are refused before rule evaluation", () => {
  const base = golden("agency").answers;
  assert.equal(readSlaEngineAnswers({ ...base, role: "admin" }), null);
  assert.equal(readSlaEngineAnswers({ ...base, fee_amount: "75000" }), null);
  assert.equal(readSlaEngineAnswers({ ...base, fee_amount: Number.POSITIVE_INFINITY }), null);
  assert.equal(readSlaEngineAnswers({ ...base, user_entity_answer: "$where" }), null);
  assert.equal(readSlaEngineAnswers({ ...base, sensitive_categories: ["health", "health"] }), null);
  assert.equal(readSlaEngineAnswers({ ...base, open_terms: ["__proto__"] }), null);
  assert.equal(evaluateSlaEngine(base, { extra_work_agreed_how: "not_an_option" }), null);
  assert.equal(evaluateSlaEngine(base, {}, { enableV3ScopeState: "yes" as unknown as boolean }), null);
  const polluted = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  Object.defineProperty(polluted, "__proto__", { value: { role: "admin" }, enumerable: true });
  assert.equal(evaluateSlaEngine(polluted), null);
});

test("reference Indian money display and user names remain data, not executable rule code", () => {
  assert.equal(slaInr(1_234_567.5), "12,34,568");
  const answers = { ...golden("agency").answers, other_name: "Example <script>alert(1)</script> Ltd" };
  const result = evaluateSlaEngine(answers);
  assert.ok(result);
  assert.ok(result.ranked.some((risk) => risk.title.includes("<script>alert(1)</script>")));
});
