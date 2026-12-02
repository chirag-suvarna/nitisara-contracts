import assert from "node:assert/strict";
import test from "node:test";

import { nameDraftState } from "../../src/lib/contracts/settings";

test("a trimmed unchanged account name stays clean", () => {
  assert.deepEqual(nameDraftState("Chirag", "Suvarna", " Chirag ", "Suvarna "), {
    first: "Chirag",
    last: "Suvarna",
    isDirty: false,
    isValid: true,
  });
});

test("editing an account name enables saving with normalized values", () => {
  assert.deepEqual(nameDraftState("Chirag", "Suvarna", " Chirag R. ", "Suvarna "), {
    first: "Chirag R.",
    last: "Suvarna",
    isDirty: true,
    isValid: true,
  });
});

test("a blank account name cannot be saved", () => {
  assert.deepEqual(nameDraftState("Chirag", "Suvarna", " ", "Suvarna"), {
    first: "",
    last: "Suvarna",
    isDirty: true,
    isValid: false,
  });
});
