import assert from "node:assert/strict";
import test from "node:test";

import { hasChosenSlaRole, nextSlaIntakeStep, previousSlaIntakeStep, requiresSlaAdvisorReview, SLA_INITIAL_ROLE, SLA_INTAKE_STEPS, SLA_ROLE_OPTIONS } from "../../src/lib/contracts/sla-intake/flow";
import {
  composeSlaHoursRange,
  SLA_HOUR_OPTIONS,
  SLA_WEEKDAYS,
} from "../../src/lib/contracts/sla-intake/service-levels";

test("SLA intake follows the four modal panels through service hours", () => {
  assert.deepEqual(SLA_INTAKE_STEPS.map(({ id }) => id), ["details", "match", "money", "hours"]);
  assert.deepEqual(SLA_INTAKE_STEPS.map(({ heading }) => heading), [
    "Deal details",
    "Quick questions",
    "Money & contact",
    "Days & hours",
  ]);
  assert.equal(nextSlaIntakeStep("details"), "match");
  assert.equal(nextSlaIntakeStep("match"), "money");
  assert.equal(nextSlaIntakeStep("money"), "hours");
  assert.equal(nextSlaIntakeStep("hours"), null);
  assert.equal(previousSlaIntakeStep("money"), "match");
  assert.equal(previousSlaIntakeStep("hours"), "money");
  assert.equal(previousSlaIntakeStep("details"), null);
  assert.deepEqual(SLA_ROLE_OPTIONS.map(({ label }) => label), ["I provide the service", "I receive the service"]);
  assert.equal(SLA_INITIAL_ROLE, null);
  assert.equal(hasChosenSlaRole(SLA_INITIAL_ROLE), false);
  assert.equal(hasChosenSlaRole("provider"), true);
  assert.equal(requiresSlaAdvisorReview("none"), false);
  assert.equal(requiresSlaAdvisorReview(""), false);
  for (const customerType of ["bank_nbfc", "insurer", "sebi", "telecom", "government", "abroad", "consumer"] as const) {
    assert.equal(requiresSlaAdvisorReview(customerType), true, customerType);
  }
});

test("SLA hours panel composes explicit day and time dropdown selections without defaults", () => {
  assert.equal(SLA_WEEKDAYS.length, 7);
  assert.equal(SLA_HOUR_OPTIONS.length, 24);
  assert.equal(composeSlaHoursRange({ dayFrom: "", dayTo: "Friday", timeFrom: "9", timeTo: "18" }), "");
  assert.equal(composeSlaHoursRange({ dayFrom: "Monday", dayTo: "Friday", timeFrom: "9", timeTo: "18" }), "Mon–Fri, 9 am–6 pm IST");
  assert.equal(composeSlaHoursRange({ dayFrom: "Sunday", dayTo: "Sunday", timeFrom: "12", timeTo: "24" }), "Sun, 12 noon–12 midnight IST");
  assert.equal(composeSlaHoursRange({ dayFrom: "Monday", dayTo: "Friday", timeFrom: "0", timeTo: "18" }), "");
});
