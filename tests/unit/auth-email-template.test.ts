import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const confirmationTemplate = readFileSync(
  new URL("../../supabase/templates/confirm-sign-up.html", import.meta.url),
  "utf8",
);

test("signup confirmation email contains one code and no confirmation link", () => {
  assert.equal((confirmationTemplate.match(/{{\s*\.Token\s*}}/g) ?? []).length, 1);
  assert.doesNotMatch(confirmationTemplate, /{{\s*\.ConfirmationURL\s*}}/);
  assert.doesNotMatch(confirmationTemplate, /<a\b/i);
  assert.equal((confirmationTemplate.match(/<h1\b/gi) ?? []).length, 1);
  assert.match(confirmationTemplate, /single-use/);
  assert.match(confirmationTemplate, /expires in 10 minutes/);
});
